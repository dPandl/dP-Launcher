// Findet für eine Mod die neueste Version, die zu einer festen Modliste passt.
// Modrinth nennt Abhängigkeiten meist ohne Version, die echten Grenzen stehen im fabric.mod.json der Datei.
import crypto from 'crypto';
import { unzipSync, strFromU8 } from 'fflate';
import { getModSha1 } from './modpackUtils.js';

const MODRINTH_API_BASE = 'https://api.modrinth.com/v2';
const MAX_CANDIDATES = 12;
const MAX_NESTED_DEPTH = 4;

// Spielversion und Loader sind schon durch die Modrinth-Filter und den Launcher festgelegt
const IGNORED_DEPENDENCY_IDS = new Set(['minecraft', 'java', 'fabricloader', 'fabric-loader', 'quilt_loader']);

/** Ob ein Modrinth-Projekt auf dem Loader laufen kann; Quilt lädt auch Fabric-Mods. Ohne Angaben: ja. */
export function projectSupportsLoader(project, loader) {
  const loaders = project?.loaders;
  if (!loader || !Array.isArray(loaders) || loaders.length === 0) return true;
  const wanted = String(loader).toLowerCase();
  const accepted = wanted === 'quilt' ? ['quilt', 'fabric'] : [wanted];
  return loaders.some(l => accepted.includes(String(l).toLowerCase()));
}

// Loader, deren Versionen Modrinth für eine Instanz liefern soll; Quilt lädt auch Fabric-Mods
function loadersFor(loader) {
  return String(loader).toLowerCase() === 'quilt' ? ['quilt', 'fabric'] : [loader];
}

// fabric.mod.json gilt nur auf Fabric und Quilt. Auf NeoForge/Forge würden ihre Angaben
// (z. B. in Universal-JARs) Abhängigkeiten verlangen, die es dort gar nicht gibt.
function withLoaderMetadata(io, loader) {
  if (['fabric', 'quilt'].includes(String(loader).toLowerCase())) return io;
  return { ...io, inspect: async () => [] };
}

// ─── Versionen und Fabric-Versionsangaben ───────────────────────────────────
function parseVersion(text) {
  const clean = String(text).trim().replace(/^v(?=\d)/, '').split('+')[0];
  const dash = clean.indexOf('-');
  const core = dash === -1 ? clean : clean.slice(0, dash);
  const parts = core.split('.');
  if (parts.length === 0 || !parts.every(part => /^(\d+|[xX*])$/.test(part))) return null;
  return {
    numbers: parts.map(part => (/^\d+$/.test(part) ? parseInt(part, 10) : null)),
    prerelease: dash === -1 ? null : clean.slice(dash + 1)
  };
}

function comparePrerelease(a, b) {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  const left = a.split('.');
  const right = b.split('.');
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    if (left[i] === undefined) return -1;
    if (right[i] === undefined) return 1;
    if (left[i] === right[i]) continue;
    const bothNumeric = /^\d+$/.test(left[i]) && /^\d+$/.test(right[i]);
    if (bothNumeric) return parseInt(left[i], 10) - parseInt(right[i], 10);
    return left[i] < right[i] ? -1 : 1;
  }
  return 0;
}

function compareParsed(a, b) {
  const length = Math.max(a.numbers.length, b.numbers.length);
  for (let i = 0; i < length; i++) {
    const diff = (a.numbers[i] || 0) - (b.numbers[i] || 0);
    if (diff !== 0) return diff;
  }
  return comparePrerelease(a.prerelease, b.prerelease);
}

/** < 0: a ist älter als b, > 0: a ist neuer, null: die Versionsangaben lassen sich nicht vergleichen */
export function compareModVersions(a, b) {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left || !right || [...left.numbers, ...right.numbers].includes(null)) return null;
  return compareParsed(left, right);
}

function matchesTerm(version, term) {
  if (term === '*') return true;
  const match = term.match(/^(>=|<=|>|<|=|\^|~)?(.+)$/);
  if (!match) return null;
  const [, operator = '=', target] = match;
  const parsedTarget = parseVersion(target);
  const parsedVersion = parseVersion(version);

  if (!parsedTarget || !parsedVersion) {
    // Freie Versionsnamen lassen sich nur auf Gleichheit prüfen
    return operator === '=' ? String(version).trim() === target ? true : null : null;
  }

  const wildcardAt = parsedTarget.numbers.indexOf(null);
  if (wildcardAt !== -1) {
    return parsedTarget.numbers.slice(0, wildcardAt).every((n, i) => (parsedVersion.numbers[i] || 0) === n);
  }

  const diff = compareParsed(parsedVersion, parsedTarget);
  switch (operator) {
    case '>=': return diff >= 0;
    case '<=': return diff <= 0;
    case '>': return diff > 0;
    case '<': return diff < 0;
    case '^': return diff >= 0 && (parsedVersion.numbers[0] || 0) === (parsedTarget.numbers[0] || 0);
    case '~':
      return diff >= 0
        && (parsedVersion.numbers[0] || 0) === (parsedTarget.numbers[0] || 0)
        && (parsedVersion.numbers[1] || 0) === (parsedTarget.numbers[1] || 0);
    default: return diff === 0;
  }
}

// true/false, oder null wenn sich die Angabe nicht auswerten lässt
export function versionSatisfies(version, predicate) {
  const alternatives = Array.isArray(predicate) ? predicate : [predicate];
  let unknown = false;
  for (const alternative of alternatives) {
    const terms = String(alternative).trim().split(/\s+/).filter(Boolean);
    const results = terms.map(term => matchesTerm(version, term));
    if (results.includes(false)) continue;
    if (results.includes(null)) {
      unknown = true;
      continue;
    }
    return true;
  }
  return unknown ? null : false;
}

function formatPredicate(predicate) {
  return Array.isArray(predicate) ? predicate.join(' oder ') : String(predicate);
}

// ─── Mod-Dateien auslesen ───────────────────────────────────────────────────
function normalizeFabricMeta(meta) {
  return {
    id: meta.id,
    name: meta.name || meta.id,
    version: String(meta.version ?? ''),
    provides: Array.isArray(meta.provides) ? meta.provides.filter(p => typeof p === 'string') : [],
    depends: meta.depends && typeof meta.depends === 'object' ? meta.depends : {},
    breaks: meta.breaks && typeof meta.breaks === 'object' ? meta.breaks : {},
    environment: meta.environment || '*'
  };
}

// Liefert die Mod und alle eingebetteten Mods. Der erste Eintrag ist die Mod selbst.
export function inspectJar(bytes, depth = 0) {
  const metaFiles = unzipSync(bytes, { filter: file => file.name === 'fabric.mod.json' });
  if (!metaFiles['fabric.mod.json']) return [];

  let meta;
  try {
    // Fabric erlaubt Zeilenumbrüche in Texten, JSON.parse nicht
    meta = JSON.parse(strFromU8(metaFiles['fabric.mod.json']).replace(/^﻿/, '').replace(/[\r\n\t]+/g, ' '));
  } catch (err) {
    return [];
  }
  if (!meta?.id) return [];

  const mods = [normalizeFabricMeta(meta)];
  const nestedNames = new Set((Array.isArray(meta.jars) ? meta.jars : []).map(jar => jar?.file).filter(Boolean));
  if (nestedNames.size > 0 && depth < MAX_NESTED_DEPTH) {
    const nested = unzipSync(bytes, { filter: file => nestedNames.has(file.name) });
    for (const data of Object.values(nested)) {
      mods.push(...inspectJar(data, depth + 1));
    }
  }
  return mods;
}

export function createModrinthIo({ userAgent, readInspectCache, writeInspectCache, findLocalFile }) {
  const inspectCache = readInspectCache?.() || {};

  const getJson = async (path) => {
    const res = await fetch(`${MODRINTH_API_BASE}${path}`, {
      headers: { 'User-Agent': userAgent },
      signal: AbortSignal.timeout(20000)
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Modrinth antwortet mit HTTP ${res.status}`);
    return res.json();
  };

  const loadBytes = async (mod, sha1) => {
    const local = findLocalFile?.(mod);
    if (local) {
      const hash = crypto.createHash('sha1').update(local).digest('hex');
      if (hash === sha1) return local;
    }
    const res = await fetch(mod.downloadUrl, {
      headers: { 'User-Agent': userAgent },
      signal: AbortSignal.timeout(120000)
    });
    if (!res.ok) throw new Error(`${mod.filename} konnte nicht geladen werden (HTTP ${res.status})`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (crypto.createHash('sha1').update(bytes).digest('hex') !== sha1) {
      throw new Error(`Prüfsumme von ${mod.filename} stimmt nicht`);
    }
    return bytes;
  };

  return {
    getProject: (ref) => getJson(`/project/${encodeURIComponent(ref)}`),
    getVersion: (id) => getJson(`/version/${encodeURIComponent(id)}`),
    getVersions: async (ref, { gameVersion, loader }) => {
      const params = new URLSearchParams({
        game_versions: JSON.stringify([gameVersion]),
        loaders: JSON.stringify(loadersFor(loader))
      });
      return (await getJson(`/project/${encodeURIComponent(ref)}/version?${params}`)) || [];
    },
    inspect: async (mod) => {
      // Selbst hinzugefügte Dateien gibt es nur auf diesem PC, sie haben keine Download-Adresse
      if (mod.local) {
        const bytes = findLocalFile?.(mod);
        return bytes ? inspectJar(bytes) : [];
      }
      const sha1 = getModSha1(mod);
      if (!sha1) return [];
      if (inspectCache[sha1]) return inspectCache[sha1];
      const mods = inspectJar(await loadBytes(mod, sha1));
      inspectCache[sha1] = mods;
      writeInspectCache?.(inspectCache);
      return mods;
    }
  };
}

// ─── Auflösung ──────────────────────────────────────────────────────────────
function sortCandidates(versions) {
  // Modrinth liefert neu nach alt; stabile Versionen haben Vorrang vor Beta und Alpha
  const stable = versions.filter(v => v.version_type === 'release');
  const others = versions.filter(v => v.version_type !== 'release');
  return [...stable, ...others].slice(0, MAX_CANDIDATES);
}

function providersOf(id, env) {
  const providers = [];
  for (const entry of env) {
    for (const mod of entry.bundle) {
      if (mod.id === id || mod.provides.includes(id)) {
        providers.push({ version: mod.version, owner: entry, nested: mod !== entry.bundle[0] });
      }
    }
  }
  return preferTopLevel(providers);
}

// dPController mit der eingebetteten Mini-Mod „controlify“
const hasControlifyBridge = (entry) => entry.bundle[0]?.id === 'dpcontroller' && entry.bundle.some(mod => mod.id === 'controlify');

// Fabric ersetzt eingebettete Mods (Jar-in-Jar) durch eine richtig installierte Mod mit derselben ID.
// Voxy bringt z. B. einen Platzhalter „sodiumprovider“ (gibt sich als Sodium 0.9.4 aus) mit,
// der nicht zählt, sobald das echte Sodium installiert ist.
function preferTopLevel(providers) {
  return providers.some(p => !p.nested) ? providers.filter(p => !p.nested) : providers;
}

function findBreakConflict(entry, env) {
  for (const other of env) {
    for (const [from, to] of [[entry, other], [other, entry]]) {
      for (const mod of from.bundle) {
        for (const [id, predicate] of Object.entries(mod.breaks)) {
          for (const target of to.bundle) {
            if ((target.id === id || target.provides.includes(id)) && versionSatisfies(target.version, predicate) === true) {
              return { reason: `${from.name} verträgt sich nicht mit ${to.name} ${target.version}`, other: from === entry ? to : from };
            }
          }
        }
      }
    }
  }
  return null;
}

// Eine neue Version darf nicht gegen die Versionsangaben der schon gewählten Mods verstoßen
function findDependentConflict(entry, env) {
  for (const other of env) {
    for (const mod of other.bundle) {
      for (const [id, predicate] of Object.entries(mod.depends)) {
        if (IGNORED_DEPENDENCY_IDS.has(id)) continue;
        const candidates = entry.bundle.filter(target => target.id === id || target.provides.includes(id));
        if (candidates.length === 0) continue;
        const providers = providersOf(id, [...env, entry]);
        if (providers.some(provider => versionSatisfies(provider.version, predicate) !== false)) continue;
        return { reason: `${other.name} braucht ${candidates[0].name} ${formatPredicate(predicate)}, diese Version ist ${candidates[0].version}`, other };
      }
    }
  }
  return null;
}

/**
 * Prüft fertig installierte Mod-Dateien auf dieselben Konflikte, die Fabric beim Start meldet:
 * `breaks` mit passender Version und `depends` mit nicht erfüllter Version.
 * @param {{ file: string, mods: Object[] }[]} entries - je Datei die Mod samt eingebetteten Mods (inspectJar)
 * @returns {{ owner: string, target: string, message: string }[]} owner ist die Datei mit der Angabe, target die betroffene
 */
export function findConflictPairs(entries) {
  const pairs = [];
  const seen = new Set();
  const report = (owner, target, message) => {
    if (seen.has(message)) return;
    seen.add(message);
    pairs.push({ owner, target, message });
  };

  const providersOfId = (id) => preferTopLevel(entries.flatMap(entry => entry.mods
    .filter(mod => mod.id === id || mod.provides.includes(id))
    .map(mod => ({ mod, file: entry.file, nested: mod !== entry.mods[0] }))));

  for (const entry of entries) {
    for (const mod of entry.mods) {
      for (const [id, predicate] of Object.entries(mod.breaks)) {
        if (IGNORED_DEPENDENCY_IDS.has(id)) continue;
        for (const target of providersOfId(id)) {
          if (target.file === entry.file) continue;
          if (versionSatisfies(target.mod.version, predicate) === true) {
            report(entry.file, target.file, `${mod.name} ${mod.version} verträgt sich nicht mit ${target.mod.name} ${target.mod.version} (${entry.file} und ${target.file})`);
          }
        }
      }

      for (const [id, predicate] of Object.entries(mod.depends)) {
        if (IGNORED_DEPENDENCY_IDS.has(id)) continue;
        const providers = providersOfId(id);
        // Fehlende Mods behandelt der Abhängigkeits-Check, hier geht es nur um falsche Versionen
        if (providers.length === 0) continue;
        const results = providers.map(provider => versionSatisfies(provider.mod.version, predicate));
        if (results.every(result => result === false)) {
          const provider = providers[0];
          report(entry.file, provider.file, `${mod.name} ${mod.version} braucht ${provider.mod.name} ${formatPredicate(predicate)}, installiert ist ${provider.mod.version}`);
        }
      }
    }
  }
  return pairs;
}

export function findInstalledConflicts(entries) {
  return findConflictPairs(entries).map(pair => pair.message);
}

function deriveSide(clientSide, serverSide) {
  if (clientSide === 'unsupported') return 'server';
  if (serverSide === 'unsupported') return 'client';
  return 'both';
}

/**
 * Löst Konflikte in einer Modliste, indem betroffene Mods auf eine Version gesetzt werden,
 * die zu allen anderen passt (erst die Mod mit der `breaks`/`depends`-Angabe, dann die betroffene).
 * @returns {{ mods: Object[], changes: string[], unresolved: string[] }}
 */
export async function repairModConflicts({ mods, gameVersion, loader }, io, { onProgress } = {}) {
  io = withLoaderMetadata(io, loader);
  let current = [...mods];
  const changes = [];
  const tried = new Set();
  const MAX_ROUNDS = 12;
  const INSPECT_BATCH = 8;
  let pairs = [];

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const active = current.filter(mod => !mod.disabled);
    const entries = [];
    for (let i = 0; i < active.length; i += INSPECT_BATCH) {
      onProgress?.(i, active.length);
      const batch = active.slice(i, i + INSPECT_BATCH);
      const bundles = await Promise.all(batch.map(async (mod) => {
        try { return await io.inspect(mod); } catch { return []; }
      }));
      batch.forEach((mod, index) => entries.push({ file: mod.filename, mods: bundles[index] }));
    }

    pairs = findConflictPairs(entries);
    if (pairs.length === 0) return { mods: current, changes, unresolved: [] };

    let fixed = false;
    for (const pair of pairs) {
      for (const file of [pair.owner, pair.target]) {
        const candidate = current.find(mod => mod.filename === file);
        const key = candidate && `${candidate.projectId}:${candidate.versionId}`;
        if (!candidate || candidate.custom || tried.has(key)) continue;
        tried.add(key);

        const result = await resolveModInstall({
          projectRef: candidate.projectId,
          existing: active.filter(mod => mod !== candidate),
          gameVersion,
          loader
        }, io);
        if (!result.ok || result.chosen.versionId === candidate.versionId) continue;

        const chosen = result.chosen;
        const updated = {
          ...candidate,
          versionId: chosen.versionId,
          versionNumber: chosen.versionNumber,
          filename: chosen.filename,
          downloadUrl: chosen.downloadUrl,
          sha1: chosen.sha1,
          size: chosen.size,
          dependencies: chosen.dependencies
        };
        const added = [];
        for (const selected of result.selected) {
          if (selected.projectId === candidate.projectId) continue;
          const project = await io.getProject(selected.projectId);
          added.push({
            ...selected,
            iconUrl: project?.icon_url || null,
            side: project ? deriveSide(project.client_side, project.server_side) : 'both',
            addedAt: Date.now()
          });
        }
        current = [...current.map(mod => (mod === candidate ? updated : mod)), ...added];
        changes.push(`${candidate.name}: ${candidate.versionNumber} wurde durch ${chosen.versionNumber} ersetzt (${pair.message})`);
        fixed = true;
        break;
      }
      if (fixed) break;
    }
    if (!fixed) return { mods: current, changes, unresolved: pairs.map(pair => pair.message) };
  }
  return { mods: current, changes, unresolved: pairs.map(pair => pair.message) };
}

/**
 * Sucht die neueste Version von projectRef samt Abhängigkeiten, ohne die vorhandenen Mods zu ändern.
 * @param {Object} options
 * @param {string} options.projectRef - Projekt-ID oder Slug
 * @param {string} [options.versionId] - Nur genau diese Version zulassen
 * @param {Object[]} options.existing - Unveränderliche Mods (Modliste des Servers und andere Spieler-Mods).
 *   Mit `loose: true` (nur Instanzen): Datei im Mods-Ordner, deren Modrinth-Projekt unbekannt ist. Die gesuchte Mod
 *   darf sie ersetzen, als Abhängigkeit bleibt sie. `off: true`: sie ist deaktiviert.
 * @returns {{ ok: boolean, selected?: Object[], chosen?: Object, skipped: Object[], warnings: string[], reason?: string }}
 */
export async function resolveModInstall(options, io) {
  const first = await resolveOnce(options, withLoaderMetadata(io, options.loader), []);
  // Nur sinnvoll, wenn eine vorhandene Mod die neueste Version verhindert hat
  if (!options.findUpgrades || first.blockers.length === 0 || (first.ok && first.skipped.length === 0)) return withoutBlockers(first);
  const { plan, steps } = await findUpgradePlan(options, withLoaderMetadata(io, options.loader), first);
  // Ohne Vorschlag: die Kette, woran es scheitert (A blockiert, A lässt sich wegen B nicht heben, ...)
  return { ...withoutBlockers(first), ...(plan ? { upgradePlan: plan } : { blockChain: steps }) };
}

function withoutBlockers({ blockers, ...rest }) { return rest; }

/**
 * Sucht, welche vorhandenen Mods mitaktualisiert werden müssten, damit eine neuere Version passt.
 * Mods, die dadurch wiederum in Konflikt geraten, kommen Runde für Runde dazu. Ändert nichts,
 * liefert nur den fertig geprüften Vorschlag (oder null).
 */
async function findUpgradePlan(options, io, first) {
  const MAX_ROUNDS = 6;
  const existing = options.existing || [];
  const freed = new Set();
  const modOf = (id) => { const m = existing.find(x => x.projectId === id); return { name: m?.name || m?.slug || id, version: m?.versionNumber || '' }; };
  const reasonOf = (result) => (result.ok ? result.skipped?.[0]?.reason : result.reason) || null;
  // Je Runde: welche Mods mitaktualisiert wurden und woran es dann noch scheitert
  const steps = [{ upgrading: [], blockedBy: first.blockers.map(modOf), reason: reasonOf(first) }];
  let last = first;
  let best = null;
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const fresh = last.blockers.filter(id => !freed.has(id));
    if (fresh.length === 0) break;
    fresh.forEach(id => freed.add(id));
    last = await resolveOnce({ ...options, existing: existing.filter(m => !freed.has(m.projectId)) }, io, [...freed]);
    steps.push({
      // to: die neueste Version, die für die Mod probiert wurde
      upgrading: fresh.map(id => ({ ...modOf(id), to: last.attempted?.[id] || null })),
      blockedBy: last.blockers.filter(id => !freed.has(id)).map(modOf),
      reason: last.ok && last.skipped.length === 0 ? null : reasonOf(last)
    });
    if (!last.ok) continue;
    // Besser als ohne Mitaktualisieren: weniger neuere Versionen übersprungen
    if (!first.ok || last.skipped.length < first.skipped.length) best = last;
    if (last.skipped.length === 0) break;
  }
  if (!best) return { plan: null, steps };
  const upgrades = existing
    .filter(m => freed.has(m.projectId))
    .map(old => {
      const next = best.selected.find(m => m.projectId === old.projectId);
      return next && next.versionId !== old.versionId
        ? { projectId: old.projectId, name: old.name || old.slug, fromVersion: old.versionNumber, toVersion: next.versionNumber }
        : null;
    })
    .filter(Boolean);
  if (upgrades.length === 0) return { plan: null, steps };
  return { plan: { ...withoutBlockers(best), upgrades, freedProjectIds: [...freed] }, steps };
}

async function resolveOnce({ projectRef, versionId = null, existing, gameVersion, loader }, io, upgradeRefs) {
  // Vorhandene (feste) Mods, an denen eine Version gescheitert ist: Kandidaten fürs Mitaktualisieren
  const blockers = new Set();
  const attempted = {};
  const block = (other) => { if (other?.fixed && other.projectId) blockers.add(other.projectId); };
  const warnings = [];
  const env = [];

  for (const mod of existing) {
    env.push({
      fixed: true,
      projectId: mod.projectId,
      slug: mod.slug,
      name: mod.name || mod.slug,
      versionId: mod.versionId,
      versionNumber: mod.versionNumber,
      loose: Boolean(mod.loose),
      off: Boolean(mod.loose && mod.off),
      filename: mod.filename,
      bundle: await io.inspect(mod)
    });
  }

  // Eine deaktivierte Datei zählt nur, wenn keine aktive da ist
  const preferActive = (list, isOff) => (list.some(item => !isOff(item)) ? list.filter(item => !isOff(item)) : list);
  const warnIfOff = (owner, project) => {
    if (!owner.off) return;
    const text = `${owner.name} ist deaktiviert. Bitte schalte „${owner.filename}“ ein, ${project.title} braucht diese Mod.`;
    if (!warnings.includes(text)) warnings.push(text);
  };

  const tryCandidate = async (project, version, autoDependency) => {
    const file = version.files?.find(f => f.primary) || version.files?.[0];
    if (!file?.hashes?.sha1) return { ok: false, reason: 'Keine Datei mit Prüfsumme vorhanden' };

    const mod = {
      projectId: project.id,
      slug: project.slug,
      name: project.title,
      versionId: version.id,
      versionNumber: version.version_number,
      filename: file.filename,
      downloadUrl: file.url,
      sha1: file.hashes.sha1,
      size: file.size,
      autoDependency,
      dependencies: []
    };
    const entry = { ...mod, fixed: false, mod, bundle: await io.inspect(mod) };

    // Gleiche Mod unter anderem Projekt, z. B. ein Fork mit derselben Mod-ID
    const rootId = entry.bundle[0]?.id;
    const same = rootId ? env.filter(other => other.bundle[0]?.id === rootId) : [];
    const duplicate = same.find(other => !other.loose);
    if (duplicate) return { ok: false, reason: `Ist dieselbe Mod wie ${duplicate.name}` };
    if (same.length > 0) {
      if (autoDependency) {
        const [loose] = preferActive(same, other => other.off);
        return { ok: true, loose, sameVersion: loose.bundle[0].version === entry.bundle[0].version };
      }
      env.splice(0, env.length, ...env.filter(other => !same.includes(other)));
    }

    const dependencyIds = new Set(entry.bundle.flatMap(m => Object.keys(m.depends)));
    const declaredByFile = (other) => other.bundle.some(m => dependencyIds.has(m.id) || m.provides.some(p => dependencyIds.has(p)));

    for (const dep of version.dependencies || []) {
      const other = dep.project_id && env.find(e => e.projectId === dep.project_id);
      if (dep.dependency_type === 'incompatible' && other) {
        block(other);
        return { ok: false, reason: `Laut Modrinth nicht kompatibel mit ${other.name}` };
      }
      // Die Angabe in der Datei ist genauer als Modrinths exakte Versionsbindung
      if (dep.dependency_type === 'required' && dep.version_id && other && other.versionId !== dep.version_id && !declaredByFile(other)) {
        block(other);
        return { ok: false, reason: `Braucht eine andere Version von ${other.name}, vorgegeben ist ${other.versionNumber}` };
      }
    }

    const conflict = findBreakConflict(entry, env.filter(other => !other.off))
      || findDependentConflict(entry, env.filter(other => !other.off));
    if (conflict) {
      block(conflict.other);
      return { ok: false, reason: conflict.reason };
    }

    env.push(entry);

    for (const dep of version.dependencies || []) {
      if (dep.dependency_type !== 'required') continue;
      const projectId = dep.project_id || (dep.version_id && (await io.getVersion(dep.version_id))?.project_id);
      if (!projectId) {
        // Eingebettete Abhängigkeiten stehen ohne Projekt im Datei-Inhalt
        if (dep.file_name) return { ok: false, reason: `Braucht ${dep.file_name}, das nicht auf Modrinth liegt` };
        continue;
      }
      // Universal-JARs (z. B. Fabric + NeoForge) listen bei Modrinth die Abhängigkeiten aller Loader.
      // Unterstützt das Projekt den Loader der Instanz gar nicht, gehört es zu einem anderen Loader.
      const depProject = await io.getProject(projectId);
      if (depProject && !projectSupportsLoader(depProject, loader)) continue;
      // dPController bringt für Mods, die Controlify brauchen, eine kleine Brücke mit. Das echte Controlify gehört nicht daneben.
      const bridge = depProject?.slug === 'controlify' && preferActive(env.filter(hasControlifyBridge), other => other.off)[0];
      if (bridge) {
        warnIfOff(bridge, project);
        mod.dependencies.push(bridge.projectId);
        continue;
      }
      const result = await tryProject(projectId, { autoDependency: true, pinVersionId: dep.version_id });
      if (!result.ok) return { ok: false, reason: result.reason };
      if (result.loose && dep.version_id && !result.sameVersion && !declaredByFile(result.loose)) {
        return { ok: false, reason: `Braucht eine andere Version von ${result.loose.name}, installiert ist ${result.loose.versionNumber} („${result.loose.filename}“)` };
      }
      if (result.loose) warnIfOff(result.loose, project);
      mod.dependencies.push(result.projectId);
    }

    for (const bundled of entry.bundle) {
      for (const [id, predicate] of Object.entries(bundled.depends)) {
        if (IGNORED_DEPENDENCY_IDS.has(id)) continue;

        let providers = providersOf(id, env);
        if (providers.length === 0) {
          // Fabric-IDs entsprechen oft dem Modrinth-Slug
          const result = await tryProject(id, { autoDependency: true });
          if (!result.ok) return { ok: false, reason: `Braucht ${id} ${formatPredicate(predicate)}: ${result.reason}` };
          mod.dependencies.push(result.projectId);
          providers = providersOf(id, env);
          if (providers.length === 0) return { ok: false, reason: `Braucht ${id}, das nicht gefunden wurde` };
        }
        providers = preferActive(providers, provider => provider.owner.off);

        const results = providers.map(provider => versionSatisfies(provider.version, predicate));
        if (results.some(ok => ok !== false)) warnIfOff(providers[0].owner, project);
        if (results.includes(true)) continue;
        if (results.includes(null)) {
          warnings.push(`${project.title}: Versionsangabe „${id} ${formatPredicate(predicate)}“ ließ sich nicht prüfen.`);
          continue;
        }
        const provider = providers[0];
        block(provider.owner);
        if (provider.owner.loose) {
          return { ok: false, reason: `Braucht ${provider.owner.name} ${formatPredicate(predicate)}, installiert ist ${provider.version} („${provider.owner.filename}“)` };
        }
        return {
          ok: false,
          reason: `Braucht ${provider.owner.name} ${formatPredicate(predicate)}, ${provider.owner.fixed ? 'vorgegeben' : 'gewählt'} ist ${provider.version}`
        };
      }
    }

    return { ok: true, entry };
  };

  const rootSkipped = [];

  async function tryProject(ref, { autoDependency, pinVersionId = null, collectSkipped = false }) {
    const present = env.find(e => e.projectId === ref || e.slug === ref);
    if (present) return { ok: true, projectId: present.projectId };

    const project = await io.getProject(ref);
    if (!project) return { ok: false, reason: `Projekt ${ref} gibt es nicht auf Modrinth` };

    const presentById = env.find(e => e.projectId === project.id);
    if (presentById) return { ok: true, projectId: presentById.projectId };

    let candidates;
    if (pinVersionId) {
      const pinned = await io.getVersion(pinVersionId);
      candidates = pinned ? [pinned] : [];
    } else {
      candidates = sortCandidates(await io.getVersions(project.id, { gameVersion, loader }));
    }
    if (candidates.length === 0) {
      // Gibt es bei Modrinth nichts Passendes, zählt die Fassung, die schon im Ordner liegt
      const [loose] = autoDependency ? preferActive(env.filter(e => e.loose && e.bundle[0]?.id === project.slug), e => e.off) : [];
      if (loose) return { ok: true, projectId: loose.projectId, loose, sameVersion: false };
      return { ok: false, reason: `${project.title} hat keine Version für ${gameVersion} (${loader})` };
    }

    if (!attempted[project.id]) attempted[project.id] = candidates[0].version_number;
    let firstReason = null;
    for (const version of candidates) {
      const mark = [...env];
      const warningMark = warnings.length;
      const result = await tryCandidate(project, version, autoDependency);
      if (result.loose) return { ok: true, projectId: result.loose.projectId, loose: result.loose, sameVersion: result.sameVersion };
      if (result.ok) return { ok: true, projectId: project.id, entry: result.entry, project };

      env.splice(0, env.length, ...mark);
      warnings.length = warningMark;
      firstReason = firstReason || result.reason;
      if (collectSkipped) rootSkipped.push({ versionNumber: version.version_number, reason: result.reason });
    }
    return { ok: false, reason: `${project.title}: ${firstReason}` };
  }

  const root = await tryProject(projectRef, { autoDependency: false, pinVersionId: versionId, collectSkipped: true });
  if (!root.ok) return { ok: false, reason: root.reason, skipped: rootSkipped, warnings, blockers: [...blockers], attempted };

  if (!root.entry) {
    return { ok: false, alreadyPresent: true, reason: 'Diese Mod ist bereits installiert oder Teil des Modpacks.', skipped: [], warnings, blockers: [] };
  }

  // Freigegebene Mods neu auflösen (neueste passende Version)
  for (const ref of upgradeRefs) {
    const upgraded = await tryProject(ref, { autoDependency: false });
    if (!upgraded.ok) return { ok: false, reason: upgraded.reason, skipped: rootSkipped, warnings, blockers: [...blockers], attempted };
  }

  return {
    ok: true,
    selected: env.filter(entry => !entry.fixed).map(entry => entry.mod),
    chosen: root.entry.mod,
    project: root.project,
    skipped: rootSkipped,
    warnings,
    blockers: [...blockers],
    attempted
  };
}
