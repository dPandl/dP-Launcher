// Findet Configs, die sich keiner installierten Mod zuordnen lassen. Es wird nur ermittelt, nie etwas verändert:
// Der Nutzer sieht die Liste und wählt selbst aus, was weg soll.
//
// Eine Config (Datei oder Ordner direkt in config/) gilt als benutzt, wenn
//   1. ihr Name zu einer Mod passt (Mod-ID, "provides", eingebettete Mods, Modliste), oder
//   2. ihr Name irgendwo im Inhalt einer Mod-Datei vorkommt (viele Mods nennen ihre Config anders als sich selbst).
// Abgeschaltete Mods (.jar.disabled) zählen mit. Im Zweifel gilt eine Config als benutzt.
//
// Das Prüfen aller Mod-Dateien dauert einige Sekunden, deshalb läuft es in einem eigenen Thread (configScanWorker.js).

import fs from 'fs';
import path from 'path';
import { unzipSync } from 'fflate';
import { inspectJar } from './modResolver.js';

// Gehören zum Spiel, zum Loader oder zum Launcher selbst
const ALWAYS_KEEP = /^(fabric|quilt|minecraft|options|iris|optifine|shader|wover|dp[-_]?launcher|\.)/i;
const SUFFIXES = /([-_. ](client|common|server|config|configs|options|settings|mixins?|properties|general|v\d+))+$/i;

// Ordner, die sich mehrere Mods eines Entwicklers teilen: Dort wird jeder Eintrag einzeln geprüft
export const SHARED_CONFIG_FOLDERS = ['serilum'];

const norm = (text) => String(text || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const stemOf = (name, isDir) => (isDir ? name : name.replace(/(\.(json5?|jsonc|toml|ya?ml|properties|txt|cfg|conf|ini|bak|old|dat|nbt))+$/i, ''));

const jarCache = new Map(); // Pfad|Größe|Zeit -> { ids }

function readJarIds(file) {
  const stat = fs.statSync(file);
  const key = `${file}|${stat.size}|${stat.mtimeMs}`;
  if (!jarCache.has(key)) {
    const ids = [];
    for (const mod of inspectJar(fs.readFileSync(file))) ids.push(mod.id, mod.name, ...(mod.provides || []));
    jarCache.set(key, ids.filter(Boolean));
  }
  return jarCache.get(key);
}

// Anfangsbuchstaben eines Namens mit mindestens drei Wörtern ("Voxy Server Side" -> "vss")
function acronymOf(text) {
  const words = String(text).replace(/.jar(.disabled)?$/i, '').replace(/([a-z])([A-Z])/g, '$1 $2').split(/[^A-Za-z]+/).filter(Boolean);
  return words.length >= 3 ? words.map(w => w[0]).join('').toLowerCase() : '';
}

function nameMatches(stem, tokens, acronyms) {
  if (acronyms.has(norm(String(stem).split(/[-_. ]/)[0]))) return true;
  const full = norm(stem);
  const short = norm(String(stem).replace(SUFFIXES, ''));
  const first = norm(String(stem).split(/[-_. ]/)[0]);
  for (const token of tokens) {
    if (token === full || token === short) return true;
    if (token.length >= 4 && (full.startsWith(token) || short.startsWith(token))) return true;
    if (short.length >= 5 && token.startsWith(short)) return true;
    if (first.length >= 4 && token === first) return true;
  }
  return false;
}

// Sucht die Namen im Inhalt der Mod-Dateien (auch in eingebetteten). Liefert die gefundenen.
function findMentions(jarFiles, needles) {
  const open = new Map(needles.map(n => [n, Buffer.from(n.toLowerCase(), 'utf8')]));
  const found = new Set();
  const scan = (bytes, depth) => {
    const entries = unzipSync(bytes, { filter: f => /\.(class|json|json5|toml|properties|jar)$/i.test(f.name) && !/^(assets\/[^/]+\/(lang|models|blockstates)|data)\//.test(f.name) });
    for (const [name, data] of Object.entries(entries)) {
      if (!open.size) return;
      if (name.endsWith('.jar')) { if (depth < 3) scan(data, depth + 1); continue; }
      const text = Buffer.from(Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString('latin1').toLowerCase(), 'latin1');
      for (const [needle, bytesNeedle] of open) {
        if (text.includes(bytesNeedle)) { found.add(needle); open.delete(needle); }
      }
    }
  };
  for (const file of jarFiles) {
    if (!open.size) break;
    scan(fs.readFileSync(file), 0);
  }
  return found;
}

const list = (dir) => { try { return fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; } };

/**
 * @param {object} options
 * @param {string} options.modsDir Mods, deren Inhalt geprüft werden kann
 * @param {{name: string, isDir: boolean}[]} [options.units] Einträge in config/ (sonst aus configDir gelesen)
 * @param {string} [options.configDir]
 * @param {string[]} [options.knownMods] weitere Mod-Namen oder Dateinamen, deren Configs als benutzt gelten
 * @param {string[]} [options.onlyJars] nur diese Mod-Dateien aus modsDir zählen (für den Server)
 * @param {string[]} [options.extraJars] weitere Mod-Dateien mit vollem Pfad (reine Server-Mods)
 * @returns {{ orphans: {name: string, isDir: boolean}[], error?: string }}
 */
export function findOrphanConfigs({ modsDir, configDir, units, knownMods = [], onlyJars = null, extraJars = [] }) {
  const jarFiles = list(modsDir)
    .filter(e => e.isFile() && /\.jar(\.disabled)?$/i.test(e.name) && (!onlyJars || onlyJars.includes(e.name)))
    .map(e => path.join(modsDir, e.name))
    .concat(extraJars);
  if (!jarFiles.length && !knownMods.length) return { orphans: [], error: 'Es sind keine Mods installiert, deshalb lässt sich nichts zuordnen.' };
  const readUnits = () => list(configDir).flatMap(e => (e.isDirectory() && SHARED_CONFIG_FOLDERS.includes(e.name)
    ? list(path.join(configDir, e.name)).map(c => ({ name: `${e.name}/${c.name}`, isDir: c.isDirectory() }))
    : [{ name: e.name, isDir: e.isDirectory() }]));
  const entries = (units || readUnits()).map(u => ({ name: u.name, isDir: Boolean(u.isDir) }));

  const tokens = new Set();
  const acronyms = new Set();
  const addName = (text) => { tokens.add(norm(text)); acronyms.add(acronymOf(text)); };
  try {
    for (const file of jarFiles) {
      acronyms.add(acronymOf(path.basename(file)));
      readJarIds(file).forEach(addName);
    }
    // "sodium-fabric-0.9.2.jar" -> "sodium"
    knownMods.forEach(name => addName(String(name).replace(/\.jar(\.disabled)?$/i, '').replace(/[-_+ ](fabric|quilt|neoforge|forge|mc)?[-_+ ]?v?\d.*$/i, '').replace(/[-_](fabric|quilt)$/i, '')));
    tokens.delete('');
    acronyms.delete('');

    const unsure = [];
    const shared = [];
    for (const unit of entries) {
      // Im gemeinsamen Ordner zählt nur der genaue Mod-Name: Die Bibliothek dort nennt auch fehlende Mods
      if (unit.name.includes('/')) {
        if (!tokens.has(norm(stemOf(unit.name.split('/').pop(), unit.isDir)))) shared.push(unit);
        continue;
      }
      const stem = stemOf(unit.name, unit.isDir);
      if (ALWAYS_KEEP.test(unit.name) || nameMatches(stem, tokens, acronyms)) continue;
      const needles = [...new Set([unit.name, stem, stem.replace(SUFFIXES, '')].map(s => s.toLowerCase()).filter(s => s.length >= 5))];
      if (needles.length) unsure.push({ ...unit, needles });
    }
    const found = unsure.length ? findMentions(jarFiles, [...new Set(unsure.flatMap(u => u.needles))]) : new Set();
    const orphans = unsure.filter(u => !u.needles.some(n => found.has(n))).concat(shared).map(({ name, isDir }) => ({ name, isDir }));
    return { orphans: orphans.sort((a, b) => a.name.localeCompare(b.name, 'de')) };
  } catch (err) {
    return { orphans: [], error: `Eine Mod-Datei ist nicht lesbar (${err.message}).` };
  }
}

// ─── Zu welcher Mod gehört eine Config? ─────────────────────────────────────
// Gleiche Regeln wie oben, aber je Mod: erst der Name, dann ein Treffer im Inhalt der Mod-Datei.
// Eine eingebettete Bibliothek wird mit der Mod genannt, die sie mitbringt ("PlayerAbilityLib (in Origins)").

const ownerCache = new Map(); // Datei|Größe|Zeit -> [{ label, names }]

function jarOwners(file) {
  const stat = fs.statSync(file);
  const key = `${file}|${stat.size}|${stat.mtimeMs}`;
  if (!ownerCache.has(key)) {
    const mods = inspectJar(fs.readFileSync(file));
    const top = mods[0]?.name || path.basename(file).replace(/\.jar(\.disabled)?$/i, '');
    const owners = mods.length
      ? mods.map((mod, i) => ({ label: i === 0 ? top : `${mod.name} (in ${top})`, names: [mod.id, mod.name, ...(mod.provides || [])].filter(Boolean) }))
      : [{ label: top, names: [path.basename(file)] }];
    owners[0].names.push(path.basename(file));
    ownerCache.set(key, owners);
  }
  return ownerCache.get(key);
}

function mentionsByJar(jarFiles, needles) {
  const open = new Map(needles.map(n => [n, Buffer.from(n.toLowerCase(), 'utf8')]));
  const found = new Map();
  const scan = (bytes, depth, file) => {
    const entries = unzipSync(bytes, { filter: f => /\.(class|json|json5|toml|properties|jar)$/i.test(f.name) && !/^(assets\/[^/]+\/(lang|models|blockstates)|data)\//.test(f.name) });
    for (const [name, data] of Object.entries(entries)) {
      if (!open.size) return;
      if (name.endsWith('.jar')) { if (depth < 3) scan(data, depth + 1, file); continue; }
      const text = Buffer.from(Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString('latin1').toLowerCase(), 'latin1');
      for (const [needle, bytesNeedle] of open) {
        if (text.includes(bytesNeedle)) { found.set(needle, file); open.delete(needle); }
      }
    }
  };
  for (const file of jarFiles) {
    if (!open.size) break;
    try { scan(fs.readFileSync(file), 0, file); } catch { /* unlesbare Datei überspringen */ }
  }
  return found;
}

/**
 * @param {object} options wie bei findOrphanConfigs
 * @returns {{ owners: Object<string, string>, files: Object<string, string> }} Name in config/ -> Mod und deren Datei
 */
export function findConfigOwners({ modsDir, configDir, units, knownMods = [], onlyJars = null }) {
  const jarFiles = list(modsDir)
    .filter(e => e.isFile() && /\.jar(\.disabled)?$/i.test(e.name) && (!onlyJars || onlyJars.includes(e.name)))
    .map(e => path.join(modsDir, e.name));
  const entries = (units || list(configDir).map(e => ({ name: e.name, isDir: e.isDirectory() }))).map(u => ({ name: u.name, isDir: Boolean(u.isDir) }));

  const candidates = []; // { label, tokens, acronyms, file }
  const add = (label, names, file = null) => {
    const tokens = new Set(names.map(norm).filter(Boolean));
    const acronyms = new Set(names.map(acronymOf).filter(Boolean));
    candidates.push({ label, tokens, acronyms, file });
  };
  for (const file of jarFiles) {
    try {
      // Die Mod selbst zuerst, damit eine Config nicht der eingebetteten Bibliothek zugeschrieben wird
      jarOwners(file).forEach(o => add(o.label, o.names, file));
    } catch { /* unlesbare Datei überspringen */ }
  }
  // Mods aus der Modliste ohne Datei hier (zum Beispiel reine Server-Mods)
  knownMods.forEach(name => {
    const short = String(name).replace(/\.jar(\.disabled)?$/i, '').replace(/[-_+ ](fabric|quilt|neoforge|forge|mc)?[-_+ ]?v?\d.*$/i, '').replace(/[-_](fabric|quilt)$/i, '');
    if (short) add(short, [short]);
  });

  const owners = {};
  const files = {};
  const unsure = [];
  for (const unit of entries) {
    const stem = stemOf(unit.name, unit.isDir);
    if (/^(fabric|quilt)/i.test(unit.name)) { owners[unit.name] = 'Fabric'; continue; }
    if (/^(options|minecraft)/i.test(unit.name)) { owners[unit.name] = 'Minecraft'; continue; }
    // Genaue Treffer zuerst ("create" gehört zu Create, nicht zu Create Fly)
    const exact = [norm(stem), norm(String(stem).replace(SUFFIXES, ''))];
    const hit = candidates.find(c => exact.some(e => c.tokens.has(e))) || candidates.find(c => nameMatches(stem, c.tokens, c.acronyms));
    if (hit) { owners[unit.name] = hit.label; if (hit.file) files[unit.name] = path.basename(hit.file); continue; }
    const needles = [...new Set([unit.name, stem, stem.replace(SUFFIXES, '')].map(s => s.toLowerCase()).filter(s => s.length >= 5))];
    if (needles.length) unsure.push({ unit, needles });
  }
  if (unsure.length) {
    const found = mentionsByJar(jarFiles, [...new Set(unsure.flatMap(u => u.needles))]);
    for (const { unit, needles } of unsure) {
      const file = needles.map(n => found.get(n)).find(Boolean);
      if (file) { owners[unit.name] = candidates.find(c => c.file === file)?.label || path.basename(file); files[unit.name] = path.basename(file); }
    }
  }
  return { owners, files };
}
