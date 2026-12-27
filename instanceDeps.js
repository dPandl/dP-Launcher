// Pflicht-Abhängigkeiten eigener Instanzen: prüfen und Fehlendes von Modrinth nachladen.
// Kennt bewusst weder Modpack-Entwurf noch Server-Manifest und überschreibt oder löscht nie eine Datei.
import fs from 'fs';
import os from 'os';
import path from 'path';
import { inspectJar, versionSatisfies, findInstalledConflicts } from './modResolver.js';
import { isSafeModFilename, isAllowedModUrl } from './modpackUtils.js';

const API = 'https://api.modrinth.com/v2';
const API_TIMEOUT_MS = 15000;
const DOWNLOAD_TIMEOUT_MS = 180000;
const MAX_STEPS = 40;
const MAX_DOWNLOADS_PER_DEP = 4;

// Bringt Minecraft, Java oder der Loader selbst mit
const BUILT_IN_IDS = new Set(['minecraft', 'java', 'fabricloader', 'fabric-loader', 'quilt_loader', 'mixinextras']);

// Mod-Kennungen, deren Modrinth-Projekt anders heißt. Die geladene Datei wird trotzdem geprüft.
const PROJECT_ALIASES = {
  architectury: 'architectury-api',
  'cloth-config2': 'cloth-config',
  yet_another_config_lib_v3: 'yacl',
  owo: 'owo-lib',
  forgeconfigapiport: 'forge-config-api-port',
  'cardinal-components-base': 'cardinal-components-api',
  'cardinal-components-entity': 'cardinal-components-api'
};

const isFabricApiId = (id) => ['fabric', 'fabric-api', 'fabric-api-base', 'fabric-renderer-indigo'].includes(id)
  || /^fabric-[a-z0-9-]+-v\d+$/.test(id);

const normalize = (text) => String(text || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const matches = (mod, id) => String(mod.id).toLowerCase() === id || mod.provides.some(p => p.toLowerCase() === id);
const predicateText = (predicate) => (Array.isArray(predicate) ? predicate.join(' oder ') : String(predicate));

class Offline extends Error {}

function readFileMods(file) {
  try {
    return inspectJar(fs.readFileSync(file));
  } catch {
    return [];
  }
}

function scan(modsDir, readMods) {
  const names = fs.existsSync(modsDir) ? fs.readdirSync(modsDir) : [];
  const load = (suffix) => names
    .filter(name => name.toLowerCase().endsWith(suffix))
    .map(name => ({ file: name, mods: readMods(path.join(modsDir, name)) }));
  return { active: load('.jar'), disabled: load('.jar.disabled') };
}

// Fabric lädt reine Server-Mods im Client nicht
const clientMods = (entry) => entry.mods.filter(mod => mod.environment !== 'server');

function providersOf(id, entries) {
  const all = entries.flatMap(entry => clientMods(entry)
    .filter(mod => matches(mod, id))
    .map(mod => ({ mod, entry, nested: mod !== entry.mods[0] })));
  return all.some(p => !p.nested) ? all.filter(p => !p.nested) : all;
}

// Alle Abhängigkeiten, die keine aktive Mod erfüllt, je Kennung mit allen, die sie brauchen.
// `active` darf mehr Mods enthalten als `requirers`: die zählen als vorhanden, werden aber selbst nicht geprüft.
function findMissing(requirers, active) {
  const missing = new Map();
  for (const entry of requirers) {
    for (const mod of clientMods(entry)) {
      for (const [depId, predicate] of Object.entries(mod.depends)) {
        const id = depId.toLowerCase();
        if (BUILT_IN_IDS.has(id) || providersOf(id, active).length > 0) continue;
        if (!missing.has(id)) missing.set(id, { id, requiredBy: [], predicates: [] });
        const item = missing.get(id);
        const owner = entry.mods[0].name;
        if (!item.requiredBy.includes(owner)) item.requiredBy.push(owner);
        item.predicates.push(predicate);
      }
    }
  }
  return missing;
}

// Eine abgeschaltete Datei, die die gesuchte Mod selbst ist (nicht nur nebenbei mitbringt)
function findDisabled(id, disabled) {
  return disabled.find(entry => {
    const root = entry.mods[0];
    if (!root) return false;
    if (matches(root, id)) return true;
    // Ist dPController nur ausgeschaltet, soll nicht das echte Controlify dazukommen: Er bringt die Brücke dafür selbst mit
    if (id === 'controlify' && root.id === 'dpcontroller') return entry.mods.some(mod => matches(mod, id));
    return isFabricApiId(id) && root.id === 'fabric-api' && entry.mods.some(mod => matches(mod, id));
  });
}

function withSignal(promise, signal) {
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(signal.reason);
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

/**
 * @param {Object} options
 * @param {(url: string, target: string, sha1: string) => Promise<void>} options.download - Download mit Prüfsumme
 * @param {AbortSignal} [options.signal] - Abbruch durch den Nutzer
 * @param {{ file: string, mods: Object[] }[]} [options.extraActive] - Mods, die nicht in modsDir liegen, aber mitgeladen werden (Modliste eines Servers)
 * @returns {Promise<{ installed: string[], missing: Object[], conflicts: string[], offline: boolean }>}
 */
export async function checkInstanceDependencies({
  modsDir, gameVersion, loader, download, userAgent,
  signal = new AbortController().signal,
  extraActive = [], onProgress, readMods = readFileMods, fetchImpl = fetch
}) {
  const wantedLoader = String(loader || 'fabric').toLowerCase();
  const result = { installed: [], missing: [], conflicts: [], offline: false };
  // fabric.mod.json gilt nur auf Fabric und Quilt
  if (!['fabric', 'quilt'].includes(wantedLoader)) return result;
  const loaders = wantedLoader === 'quilt' ? ['quilt', 'fabric'] : ['fabric'];

  const getJson = async (url) => {
    try {
      const res = await fetchImpl(`${API}${url}`, {
        headers: { 'User-Agent': userAgent },
        signal: AbortSignal.any([signal, AbortSignal.timeout(API_TIMEOUT_MS)])
      });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      signal.throwIfAborted();
      throw new Offline(err.message);
    }
  };

  // Nur Versionen, die wirklich zu Spielversion und Loader passen; stabile zuerst
  const versionsOf = async (ref) => {
    const params = new URLSearchParams({ game_versions: JSON.stringify([gameVersion]), loaders: JSON.stringify(loaders) });
    const list = (await getJson(`/project/${encodeURIComponent(ref)}/version?${params}`)) || [];
    const fitting = list.filter(v => v.game_versions?.includes(gameVersion) && v.loaders?.some(l => loaders.includes(l)));
    return [...fitting.filter(v => v.version_type === 'release'), ...fitting.filter(v => v.version_type !== 'release')];
  };

  // Projekte, die eindeutig zur Kennung gehören: gleicher Name, sonst ein Suchtreffer mit genau diesem Namen
  async function* projectRefs(id) {
    if (isFabricApiId(id)) { yield 'fabric-api'; return; }
    const direct = [...new Set([PROJECT_ALIASES[id], id, id.replace(/_/g, '-')].filter(Boolean))];
    yield* direct;
    const found = await getJson(`/search?query=${encodeURIComponent(id)}&limit=10`);
    const wanted = normalize(id);
    for (const hit of found?.hits || []) {
      if ([hit.slug, hit.title].some(text => normalize(text) === wanted) && !direct.includes(hit.slug)) yield hit.slug || hit.project_id;
    }
  }

  // Lädt Kandidaten in einen Zwischenordner; nur eine passende Datei kommt in den Mods-Ordner
  async function install(item, { active, disabled }, tempDir) {
    let reason = `Auf Modrinth nicht gefunden für Minecraft ${gameVersion} (${wantedLoader}).`;
    let downloads = 0;
    const fits = (version) => item.predicates.every(p => versionSatisfies(version, p) !== false);
    const before = new Set(findInstalledConflicts(active));

    for await (const ref of projectRefs(item.id)) {
      const versions = await versionsOf(ref);
      // Passende Nummern zuerst; Modrinth-Nummern sind frei, entscheidend ist die Angabe in der Datei
      const ordered = [...versions.filter(v => fits(v.version_number)), ...versions.filter(v => !fits(v.version_number))];
      for (const version of ordered) {
        if (downloads >= MAX_DOWNLOADS_PER_DEP) return { reason };
        const file = version.files?.find(f => f.primary) || version.files?.[0];
        if (!file?.hashes?.sha1 || !isSafeModFilename(file.filename) || !isAllowedModUrl(file.url)) continue;
        const target = path.join(modsDir, file.filename);
        if (fs.existsSync(target) || fs.existsSync(`${target}.disabled`)) {
          return { reason: `Die Datei „${file.filename}“ liegt schon im Ordner, passt aber nicht.` };
        }

        downloads++;
        onProgress?.(isFabricApiId(item.id) ? 'Fabric API' : item.id);
        const temp = path.join(tempDir, `${downloads}-${file.filename}`);
        try {
          await withSignal(
            download(file.url, temp, file.hashes.sha1),
            AbortSignal.any([signal, AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS)])
          );
        } catch (err) {
          signal.throwIfAborted();
          throw new Offline(err.message);
        }

        const candidate = { file: file.filename, mods: readFileMods(temp) };
        const provided = candidate.mods.filter(mod => matches(mod, item.id));
        // Enthält die Datei die Kennung nicht, ist es das falsche Projekt
        if (provided.length === 0) break;
        if (!item.predicates.every(p => provided.some(mod => versionSatisfies(mod.version, p) !== false))) {
          reason = `Keine Version erfüllt die Vorgabe ${[...new Set(item.predicates.map(predicateText))].join(', ')}.`;
          continue;
        }
        const rootId = candidate.mods[0].id;
        const off = disabled.find(entry => entry.mods[0]?.id === rootId);
        if (off) return { disabledFile: off.file };
        const same = active.find(entry => entry.mods[0]?.id === rootId);
        if (same) return { reason: `„${same.file}“ ist schon installiert, passt aber nicht. Bitte aktualisiere diese Mod.` };
        const conflict = findInstalledConflicts([...active, candidate]).find(message => !before.has(message));
        if (conflict) { reason = `Keine Version passt zu den anderen Mods: ${conflict}`; continue; }

        fs.mkdirSync(modsDir, { recursive: true });
        fs.copyFileSync(temp, target, fs.constants.COPYFILE_EXCL);
        return { installed: file.filename };
      }
    }
    return { reason };
  }

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-deps-'));
  const failed = new Map();
  try {
    for (let step = 0; step < MAX_STEPS; step++) {
      signal.throwIfAborted();
      const found = scan(modsDir, readMods);
      const state = { ...found, active: [...found.active, ...extraActive] };
      const item = [...findMissing(found.active, state.active).values()].find(entry => !failed.has(entry.id));
      if (!item) break;

      const off = findDisabled(item.id, state.disabled);
      let outcome;
      if (off) outcome = { disabledFile: off.file };
      else if (result.offline) outcome = { reason: 'Modrinth ist nicht erreichbar.' };
      else {
        try {
          outcome = await install(item, state, tempDir);
        } catch (err) {
          signal.throwIfAborted();
          if (err instanceof Offline) {
            result.offline = true;
            outcome = { reason: 'Modrinth ist nicht erreichbar.' };
          } else {
            outcome = { reason: `Laden fehlgeschlagen: ${err.message}` };
          }
        }
      }

      if (outcome.installed) result.installed.push(outcome.installed);
      else failed.set(item.id, outcome);
    }

    const found = scan(modsDir, readMods);
    const state = { ...found, active: [...found.active, ...extraActive] };
    for (const item of findMissing(found.active, state.active).values()) {
      const outcome = failed.get(item.id) || { reason: 'Wurde nicht geprüft.' };
      result.missing.push({
        id: item.id,
        name: isFabricApiId(item.id) ? 'Fabric API' : item.id,
        requiredBy: item.requiredBy,
        disabledFile: outcome.disabledFile || null,
        reason: outcome.disabledFile
          ? `Ist deaktiviert. Bitte schalte „${outcome.disabledFile}“ ein.`
          : outcome.reason
      });
    }
    // Mehrere Teilmodule derselben Mod nur einmal nennen
    result.missing = [...result.missing.reduce((map, item) => {
      const key = `${item.name}|${item.disabledFile}|${item.reason}`;
      const known = map.get(key);
      if (known) known.requiredBy = [...new Set([...known.requiredBy, ...item.requiredBy])];
      else map.set(key, item);
      return map;
    }, new Map()).values()];
    result.conflicts = findInstalledConflicts(state.active);
    return result;
  } finally {
    try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch {}
  }
}
