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
 * @returns {{ orphans: {name: string, isDir: boolean}[], error?: string }}
 */
export function findOrphanConfigs({ modsDir, configDir, units, knownMods = [], onlyJars = null }) {
  const jarFiles = list(modsDir)
    .filter(e => e.isFile() && /\.jar(\.disabled)?$/i.test(e.name) && (!onlyJars || onlyJars.includes(e.name)))
    .map(e => path.join(modsDir, e.name));
  if (!jarFiles.length && !knownMods.length) return { orphans: [], error: 'Es sind keine Mods installiert, deshalb lässt sich nichts zuordnen.' };
  const entries = (units || list(configDir).map(e => ({ name: e.name, isDir: e.isDirectory() }))).map(u => ({ name: u.name, isDir: Boolean(u.isDir) }));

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
    for (const unit of entries) {
      const stem = stemOf(unit.name, unit.isDir);
      if (ALWAYS_KEEP.test(unit.name) || nameMatches(stem, tokens, acronyms)) continue;
      const needles = [...new Set([unit.name, stem, stem.replace(SUFFIXES, '')].map(s => s.toLowerCase()).filter(s => s.length >= 5))];
      if (needles.length) unsure.push({ ...unit, needles });
    }
    const found = unsure.length ? findMentions(jarFiles, [...new Set(unsure.flatMap(u => u.needles))]) : new Set();
    const orphans = unsure.filter(u => !u.needles.some(n => found.has(n))).map(({ name, isDir }) => ({ name, isDir }));
    return { orphans: orphans.sort((a, b) => a.name.localeCompare(b.name, 'de')) };
  } catch (err) {
    return { orphans: [], error: `Eine Mod-Datei ist nicht lesbar (${err.message}).` };
  }
}
