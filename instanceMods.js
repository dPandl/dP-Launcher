// Mods in eigenen Instanzen hinzufügen und ersetzen. Dieselbe Mod wird an ihrer Kennung (id in fabric.mod.json)
// erkannt, nicht am Dateinamen. Es zählt nur die Mod selbst (erster Eintrag von inspectJar), nie eingebettete Mods.
// Die Funktionen fragen nie selbst: Muss etwas ersetzt werden, kommt `needsConfirm` zurück. Der Aufruf mit genau
// dieser Liste als `confirmed` führt es aus; hat sich der Ordner inzwischen geändert, wird noch einmal gefragt.
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { compareModVersions, inspectJar, resolveModInstall } from './modResolver.js';
import { isAllowedModUrl, isSafeModFilename } from './modpackUtils.js';

const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();
const sha1Of = (bytes) => crypto.createHash('sha1').update(bytes).digest('hex');
const isLockError = (err) => ['EBUSY', 'EPERM', 'EACCES'].includes(err?.code);

function readFileMods(file) {
  try {
    return inspectJar(fs.readFileSync(file));
  } catch {
    return [];
  }
}

// base: Name ohne .disabled; main ist null, wenn die Angaben nicht lesbar sind
function scan(modsDir, readMods) {
  return (fs.existsSync(modsDir) ? fs.readdirSync(modsDir) : [])
    // Dateien mit Punkt am Anfang lädt Fabric nicht
    .filter(name => /\.jar(\.disabled)?$/i.test(name) && !name.startsWith('.'))
    .map(name => {
      const file = path.join(modsDir, name);
      const mods = readMods(file);
      return { file, name, base: name.replace(/\.disabled$/i, ''), disabled: /\.disabled$/i.test(name), mods, main: mods[0] || null };
    });
}

/** Mods, von denen mehrere aktive Dateien im Ordner liegen: [{ name, files }] */
export function findDuplicateMods(modsDir, readMods = readFileMods) {
  const byId = new Map();
  for (const item of scan(modsDir, readMods)) {
    // Reine Server-Mods lädt Fabric im Client nicht
    if (item.disabled || !item.main || item.main.environment === 'server') continue;
    if (!byId.has(item.main.id)) byId.set(item.main.id, { name: item.main.name, files: [] });
    byId.get(item.main.id).files.push(item.name);
  }
  return [...byId.values()].filter(entry => entry.files.length > 1);
}

// Was der neuen Datei weichen muss. keep: Genau diese Datei liegt schon aktiv da
function findOld(folder, { filename, main, sha1 }) {
  const hits = folder.filter(item => (main && item.main?.id === main.id) || sameName(item.base, filename));
  const unreadable = hits.find(item => !item.main);
  if (unreadable) {
    throw new Error(`Im Mods-Ordner liegt schon „${unreadable.name}“, und die Angaben darin sind nicht lesbar. Bitte lösche diese Datei zuerst.`);
  }
  const same = hits.find(item => !item.disabled && item.base === filename && sha1Of(fs.readFileSync(item.file)) === sha1);
  return { olds: hits.filter(item => item !== same), keep: Boolean(same) };
}

function describe({ filename, main }, olds) {
  return {
    name: main.name,
    newFile: filename,
    newVersion: main.version,
    old: olds.map(item => ({
      file: item.base,
      version: item.main.version,
      disabled: item.disabled,
      // Nur der Dateiname ist gleich, es ist eine andere Mod
      otherMod: item.main.id === main.id ? null : item.main.name,
      newer: item.main.id === main.id && compareModVersions(main.version, item.main.version) < 0
    }))
  };
}

const isConfirmed = (asked, confirmed) => JSON.stringify(asked) === JSON.stringify(confirmed);

/**
 * Legt neue Dateien ab und nimmt alte weg, ganz oder gar nicht. Die neuen Dateien liegen erst vollständig unter
 * einem Zwischennamen im Ordner; alte werden bis commit() nur umbenannt und sind bei einem Fehler wieder da.
 * @param {{ source: string, filename: string, olds: Object[], keep?: boolean }[]} items
 */
function swapFiles(modsDir, items) {
  const tag = `${process.pid}-${Date.now()}`;
  const parts = [];
  const parked = [];
  const undo = [];
  const removeQuietly = (file) => {
    try { fs.rmSync(file, { force: true }); } catch (err) { console.warn(`${path.basename(file)} nicht gelöscht:`, err.message); }
  };
  const park = (file) => {
    const to = `${file}.${tag}.alt`;
    fs.renameSync(file, to);
    parked.push(to);
    undo.push(() => fs.renameSync(to, file));
  };
  const rollback = () => {
    for (const step of undo.splice(0).reverse()) {
      try { step(); } catch (err) { console.error('Mod-Tausch nicht ganz zurückgenommen:', err.message); }
    }
    parts.forEach(removeQuietly);
  };

  try {
    fs.mkdirSync(modsDir, { recursive: true });
    for (const item of items.filter(entry => !entry.keep)) {
      item.part = path.join(modsDir, `${item.filename}.${tag}.part`);
      parts.push(item.part);
      fs.copyFileSync(item.source, item.part);
    }
    for (const item of items) {
      const target = path.join(modsDir, item.filename);
      const inTheWay = item.keep ? [] : item.olds.filter(old => sameName(old.name, item.filename));
      inTheWay.forEach(old => park(old.file));
      if (!item.keep) {
        if (fs.existsSync(target)) throw new Error(`„${item.filename}“ liegt schon im Ordner.`);
        fs.renameSync(item.part, target);
        undo.push(() => fs.rmSync(target, { force: true }));
      }
      item.olds.filter(old => !inTheWay.includes(old)).forEach(old => park(old.file));
    }
  } catch (err) {
    rollback();
    throw err;
  }
  return { rollback, commit: () => parked.forEach(removeQuietly) };
}

function swapError(err) {
  if (isLockError(err)) return 'Die Dateien ließen sich nicht austauschen. Ist das Spiel noch offen? Es bleibt alles, wie es war.';
  if (err?.code === 'ENOSPC') return 'Auf dem Laufwerk ist kein Platz mehr. Es bleibt alles, wie es war.';
  return `Die Datei ließ sich nicht ablegen: ${err.message} Es bleibt alles, wie es war.`;
}

// Einträge verschwundener Dateien durch den neuen ersetzen. Verweise anderer Mods zeigen danach auf ihn.
function replaceEntries(mods, gone, entry) {
  const goneIds = new Set(gone.map(mod => mod.projectId));
  const kept = mods.filter(mod => !gone.includes(mod)).map(mod => ({
    ...mod,
    dependencies: [...new Set((mod.dependencies || [])
      .map(id => (goneIds.has(id) ? entry?.projectId : id))
      .filter(id => id && id !== mod.projectId))]
  }));
  return entry ? [...kept, entry] : kept;
}

// Eine Mod aus dem Store wurde von Hand ersetzt: Der Eintrag bleibt ihr Modrinth-Projekt samt Abhängigkeiten,
// beschreibt aber die neue Datei (local: Inhalt nur auf diesem PC). Von Hand gewählt ist sie keine Zusatz-Mod mehr.
function entriesAfterManualSwap(mods, item, olds, keep) {
  const entryOf = (file) => mods.find(mod => sameName(mod.filename, file.base));
  const own = keep ? mods.find(mod => sameName(mod.filename, item.filename)) : null;
  const sameMod = olds.filter(old => old.main.id === item.main.id).map(entryOf).filter(Boolean);
  const gone = [...new Set([own, ...olds.map(entryOf)].filter(Boolean))];
  if (!gone.length) return mods;
  const base = own || sameMod[0];
  if (!base) return replaceEntries(mods, gone, null);
  const entry = { ...base, filename: item.filename, autoDependency: false };
  if (base.sha1 !== item.sha1) {
    Object.assign(entry, { local: true, versionId: `local:${item.sha1}`, versionNumber: item.main.version, sha1: item.sha1, size: item.size });
    delete entry.downloadUrl;
  }
  return replaceEntries(mods, gone, entry);
}

/**
 * Fügt von Hand ausgewählte .jar-Dateien einer Instanz hinzu.
 * @param {Object} options
 * @param {string[]} options.files - ausgewählte Dateien
 * @param {Object[]} [options.confirmed] - die Liste aus needsConfirm, der zugestimmt wurde
 * @param {() => { mods: Object[] }} options.loadState - Einträge der Store-Mods dieser Instanz (user-mods.json)
 * @param {(state: Object) => void} options.saveState
 * @returns {{ needsConfirm: Object[] } | { names: string[], errors: { filename: string, error: string }[] }}
 */
export function addModsToInstance({ modsDir, files, confirmed = null, loadState, saveState, readMods = readFileMods }) {
  const errors = [];
  const wanted = [];
  const asked = [];
  const folder = scan(modsDir, readMods);
  for (const source of files) {
    const filename = path.basename(source);
    try {
      if (!isSafeModFilename(filename)) throw new Error('Der Dateiname ist nicht erlaubt. Er muss auf .jar enden.');
      let bytes;
      let main;
      try {
        bytes = fs.readFileSync(source);
        [main] = inspectJar(bytes);
      } catch { /* gleich gemeldet */ }
      if (!main) throw new Error('Die Angaben in der Mod sind nicht lesbar.');
      const twin = wanted.find(item => item.main.id === main.id || sameName(item.filename, filename));
      if (twin) throw new Error(`Dieselbe Mod ist zweimal ausgewählt. Genommen wird „${twin.filename}“.`);
      const item = { source, filename, main, sha1: sha1Of(bytes), size: bytes.length };
      const { olds, keep } = findOld(folder, item);
      if (keep && !olds.length) throw new Error('Ist schon hinzugefügt.');
      if (olds.length) asked.push(describe(item, olds));
      wanted.push(item);
    } catch (err) {
      errors.push({ filename, error: err.message });
    }
  }
  if (asked.length && !isConfirmed(asked, confirmed)) return { needsConfirm: asked };

  const names = [];
  for (const item of wanted) {
    let swap = null;
    try {
      // Frisch nachsehen: Eine zuvor abgelegte Datei kann den Ordner schon geändert haben
      const { olds, keep } = findOld(scan(modsDir, readMods), item);
      const state = loadState();
      const mods = entriesAfterManualSwap(state.mods, item, olds, keep);
      swap = swapFiles(modsDir, [{ ...item, olds, keep }]);
      if (mods !== state.mods) saveState({ ...state, mods });
      swap.commit();
      names.push(item.filename);
    } catch (err) {
      swap?.rollback();
      console.error(`Mod ${item.filename} nicht hinzugefügt:`, err.message);
      errors.push({ filename: item.filename, error: swapError(err) });
    }
  }
  return { names, errors };
}

/**
 * Installiert eine Mod aus dem Store samt Abhängigkeiten in eine Instanz.
 * Dateien, die der Store nicht kennt (von Hand hinzugefügt oder vor dem Start nachgeladen), zählen mit:
 * Die gewählte Mod ersetzt sie nach Rückfrage, als Abhängigkeit bleiben sie liegen.
 * @param {(url: string, target: string, sha1: string) => Promise<void>} options.download - Download mit Prüfsumme
 * @returns {Promise<Object>} { needsConfirm }, { ok: false, reason, ... } oder { ok: true, chosen, selected, mods, ... }
 */
export async function installStoreMod({
  modsDir, projectId, versionId = null, gameVersion, loader, confirmed = null,
  io, download, loadState, saveState, readMods = readFileMods
}) {
  const before = loadState();
  const looseFiles = scan(modsDir, readMods)
    .filter(item => item.main && !before.mods.some(mod => sameName(mod.filename, item.base)));
  const loose = looseFiles.map(item => ({
    loose: true,
    off: item.disabled,
    projectId: `local:${item.main.id}`,
    name: item.main.name,
    versionId: `local:${item.name}`,
    versionNumber: item.main.version,
    filename: item.name,
    mods: item.mods
  }));
  const result = await resolveModInstall({
    projectRef: projectId, versionId, existing: [...before.mods, ...loose], gameVersion, loader
  }, {
    ...io,
    inspect: async (mod) => {
      if (mod.loose) return mod.mods;
      if (!mod.local) return io.inspect(mod);
      const file = [mod.filename, `${mod.filename}.disabled`].map(name => path.join(modsDir, name)).find(name => fs.existsSync(name));
      return file ? readMods(file) : [];
    }
  });
  if (!result.ok) return result;

  const looseIds = new Set(loose.map(mod => mod.projectId));
  const selected = result.selected.map(mod => ({ ...mod, dependencies: [...new Set(mod.dependencies)].filter(id => !looseIds.has(id)) }));
  const chosen = selected.find(mod => mod.projectId === result.chosen.projectId);
  const invalid = selected.find(mod => !isSafeModFilename(mod.filename) || !isAllowedModUrl(mod.downloadUrl));
  if (invalid) throw new Error(`${invalid.name}: Ungültige Datei oder Download-Adresse`);

  const mains = new Map();
  for (const mod of selected) mains.set(mod, (await io.inspect(mod))[0] || null);

  // Was im Ordner weichen müsste; nur die gewählte Mod darf dieselbe Mod ersetzen
  const plan = () => {
    const folder = scan(modsDir, readMods);
    return selected.map(mod => {
      const main = mains.get(mod);
      const found = findOld(folder, { filename: mod.filename, main, sha1: mod.sha1 });
      const foreign = found.olds.find(item => mod !== chosen || item.main.id !== main?.id);
      if (foreign) throw new Error(`Im Mods-Ordner liegt schon „${foreign.name}“. Bitte lösche diese Datei zuerst oder benenne sie um.`);
      return { mod, filename: mod.filename, main, ...found };
    });
  };
  const question = (items) => items.filter(item => item.olds.length).map(item => describe(item, item.olds));
  const first = question(plan());
  if (first.length && !isConfirmed(first, confirmed)) return { needsConfirm: first };

  // Erst alles vollständig laden, dann in einem Zug austauschen
  const staging = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-store-mods-'));
  try {
    for (const mod of selected) await download(mod.downloadUrl, path.join(staging, mod.filename), mod.sha1);
    const items = plan().map(item => ({ ...item, source: path.join(staging, item.filename) }));
    const now = question(items);
    if (now.length && !isConfirmed(now, confirmed)) return { needsConfirm: now };

    const state = loadState();
    const goneFiles = items.flatMap(item => item.olds);
    const gone = state.mods.filter(mod => goneFiles.some(old => sameName(old.base, mod.filename))
      || selected.some(item => item.projectId === mod.projectId));
    const mods = [...replaceEntries(state.mods, gone, chosen), ...selected.filter(mod => mod !== chosen)];
    let swap;
    try {
      swap = swapFiles(modsDir, items);
      saveState({ ...state, mods });
    } catch (err) {
      swap?.rollback();
      throw new Error(swapError(err));
    }
    swap.commit();
    return { ...result, selected, chosen, mods };
  } finally {
    try { fs.rmSync(staging, { recursive: true, force: true }); } catch { /* Zwischenordner */ }
  }
}
