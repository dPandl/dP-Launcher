// Optionen und Profile des aktiven Shaderpakets (Iris): Lesen direkt aus der ZIP oder dem Ordner, ohne Entpacken.
// Aufbau wie bei Iris: shaders/shaders.properties (Menüseiten, Regler, Profile), #define-Zeilen in den Shaderdateien
// (Optionen), shaders/lang/*.lang (Namen). Eingestellte Werte stehen in shaderpacks/<Paket>.txt, dort nur die abweichenden.
import fs from 'fs';
import path from 'path';
import { peekZip } from './zipPeek.js';

const SOURCE_RE = /^shaders\/.+\.(glsl|fsh|vsh|csh|gsh|vert|frag|h|inc)$/i;
const META_RE = /^shaders\/(shaders\.properties|lang\/[^/]+\.lang)$/i;
const MAX_FILE = 8 * 1024 * 1024;

export const shaderId = (pack, name) => `shader:${pack}:${name}`;
export function splitShaderId(id) {
  if (typeof id !== 'string' || !id.startsWith('shader:')) return null;
  const last = id.lastIndexOf(':');
  if (last <= 7) return null;
  return { pack: id.slice(7, last), name: id.slice(last + 1) };
}

// ─── Dateien lesen ────────────────────────────────────────────────────────────
function walk(root, rel, out) {
  let entries;
  try { entries = fs.readdirSync(path.join(root, rel), { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const next = `${rel}/${e.name}`;
    if (out.size > 4000) return;
    if (e.isDirectory()) walk(root, next, out);
    else if (SOURCE_RE.test(next) || META_RE.test(next)) {
      try {
        if (fs.statSync(path.join(root, next)).size <= MAX_FILE) out.set(next, fs.readFileSync(path.join(root, next)));
      } catch { /* egal */ }
    }
  }
}

function readPackFiles(packPath) {
  const stat = fs.statSync(packPath);
  if (stat.isDirectory()) {
    const out = new Map();
    walk(packPath, 'shaders', out);
    return out;
  }
  const files = peekZip(packPath, name => SOURCE_RE.test(name) || META_RE.test(name));
  if (!files) throw new Error('Die ZIP-Datei des Shaders lässt sich nicht lesen.');
  return new Map(Object.entries(files));
}

// ─── Parser ───────────────────────────────────────────────────────────────────
const text = (buf) => buf.toString('utf8').replace(/^\uFEFF/, '');
const clean = (s) => String(s ?? '').replace(/§./g, '').replace(/\\n/g, ' ').trim();

function parseLang(files) {
  const lang = {};
  const by = new Map([...files.keys()].map(k => [k.toLowerCase(), k]));
  for (const code of ['en_us', 'de_de']) { // de überschreibt en
    const key = by.get(`shaders/lang/${code}.lang`);
    if (!key) continue;
    for (const line of text(files.get(key)).split(/\r?\n/)) {
      const m = line.match(/^\s*([^#=\s][^=]*?)\s*=\s*(.*)$/);
      if (m) lang[m[1]] = m[2].trim();
    }
  }
  return lang;
}

// Java-Properties mit Fortsetzungszeilen (\). Zeilen mit # sind Kommentare, auch Vorverarbeitungszeilen.
// Bedingte Abschnitte lassen sich nicht auswerten: Es gilt die erste Angabe je Schlüssel.
function parseProperties(source) {
  const props = new Map();
  const lines = source.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    if (/^\s*(#|!)/.test(line) || !line.trim()) continue;
    while (/\\\s*$/.test(line) && i + 1 < lines.length) line = line.replace(/\\\s*$/, ' ') + lines[++i].trim();
    const m = line.match(/^\s*([^\s=]+)\s*=\s*(.*)$/);
    if (m && !props.has(m[1])) props.set(m[1], m[2].trim());
  }
  return props;
}

const DEFINE = /^\s*(\/\/)?\s*#\s*define\s+([A-Za-z_]\w*)(?![\w(])\s*(.*)$/;
const CONST = /^\s*const\s+(?:int|float|bool)\s+([A-Za-z_]\w*)\s*=\s*([^;]+);\s*(?:\/\/(.*))?$/;
const LIST = /\[([^\]]*)\]/;

function parseOptions(files) {
  const options = new Map();
  const names = [...files.keys()].filter(n => SOURCE_RE.test(n)).sort();
  const add = (name, option) => {
    const known = options.get(name);
    if (!known) { options.set(name, option); return; }
    // Doppelte zusammenführen: die Fassung mit Werteliste gewinnt, sonst die erste
    if (known.type === 'bool' && option.type === 'list') options.set(name, option);
    else if (known.type === 'list' && option.type === 'list') for (const v of option.values) if (!known.values.includes(v)) known.values.push(v);
  };
  for (const file of names) {
    for (const line of text(files.get(file)).split(/\r?\n/)) {
      if (!line.includes('define') && !line.includes('const')) continue;
      const def = line.match(DEFINE);
      if (def) {
        const [, commented, name, rest] = def;
        const cut = rest.indexOf('//');
        const value = (cut >= 0 ? rest.slice(0, cut) : rest).trim();
        const comment = cut >= 0 ? rest.slice(cut + 2) : '';
        if (!value) { add(name, { name, type: 'bool', def: !commented }); continue; }
        if (commented) continue;
        const list = comment.match(LIST);
        if (!list) continue;
        const values = list[1].trim().split(/\s+/).filter(Boolean);
        if (values.length > 1) add(name, { name, type: 'list', def: value, values });
        continue;
      }
      const c = line.match(CONST);
      if (c) {
        const list = (c[3] || '').match(LIST);
        if (!list) continue;
        const values = list[1].trim().split(/\s+/).filter(Boolean);
        if (values.length > 1) add(c[1], { name: c[1], type: 'list', def: c[2].trim(), values });
      }
    }
  }
  // Der Standardwert gehört immer zur Auswahl
  for (const o of options.values()) {
    if (o.type === 'list' && !o.values.some(v => sameValue(v, o.def))) {
      o.values = o.values.every(v => Number.isFinite(Number(v))) && Number.isFinite(Number(o.def))
        ? [...o.values, o.def].sort((a, b) => Number(a) - Number(b)) : [o.def, ...o.values];
    }
  }
  return options;
}

export function sameValue(a, b) {
  if (a === b) return true;
  if (typeof a === 'boolean' || typeof b === 'boolean') return String(a) === String(b);
  const x = Number(a), y = Number(b);
  return String(a).trim() !== '' && Number.isFinite(x) && Number.isFinite(y) && x === y;
}

// ─── Einschätzung der Leistung (Heuristik nach Name und Text) ─────────────────
const NOT_PERF = /\b(COLOU?R|INTENSITY|STRENGTH|BRIGHT\w*|SATURATION|CONTRAST|HUE|TINT|OPACITY|AMOUNT|SCALE|ANGLE|ROTATION|SPEED|HEIGHT|ALTITUDE|DENSITY|MUL\w*|EXPOSURE|WEIGHT|OFFSET|RED|GREEN|BLUE|FACTOR|BIAS|THRESHOLD|CURVE|POWER|SIZE|RADIUS|LIGHTING)\b/;
const RULES = [
  ['h', /\bSHADOWS?\b.*\b(RESOLUTION|QUALITY|DISTANCE|DIST|SAMPLES?|STEPS?|SSRT|PCSS|SOFT)\b/],
  ['h', /\bSHADOW MAP RESOLUTION\b|\bSHADOW DISTANCE\b|^SHADOWS?$|^SHADOW MAP$/],
  ['h', /\b(VOLUMETRIC|VL|LIGHTSHAFTS?|GODRAYS?|CREPUSCULAR)\b|\bLIGHT SHAFTS?\b/],
  ['h', /\b(REFLECTIONS?|REFLECT|SSR|RAYTRACING|RAYTRACED|RT)\b/],
  ['h', /\b(GI|SSGI|VXGI|GLOBAL ILLUMINATION|PATH TRACING)\b/],
  ['h', /\b(SSAO|GTAO|HBAO|AMBIENT OCCLUSION)\b/],
  ['h', /\bDOF\b|\bDEPTH OF FIELD\b|\bPARALLAX\b|\bPOM\b|\bCAUSTICS?\b|\bVOXEL\w*|\bCOLORED LIGHT\w*/],
  ['m', /\bCLOUDS?\b/],
  ['m', /\bMOTION BLUR\w*|\bTAA\b|\bTEMPORAL\b|\bBLOOM\b|\bAO\b|\bPCF\b|\bPENUMBRA\b|\bSSS\b|\bENTITY SHADOWS?\b/],
  ['m', /\bWATER\b.*\b(WAVES?|DETAIL|QUALITY)\b/],
  ['m', /\b(QUALITY|SAMPLES?|STEPS?|RESOLUTION|DETAIL|ITERATIONS?)\b/],
  ['l', /\b(FXAA|LENS FLARE|CHROMATIC\w*|SHARPEN\w*|FILM GRAIN|VIGNETTE|ANISOTROPIC|WAVING \w+)\b/]
];

function impactOf(name, label) {
  const key = `${name.replace(/([a-z])([A-Z])/g, '$1 $2')} ${label || ''}`.toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
  const own = name.replace(/([a-z])([A-Z])/g, '$1 $2').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
  if (NOT_PERF.test(own)) return null;
  for (const [level, re] of RULES) if (re.test(own) || re.test(key)) return level;
  return null;
}

// Last je Wert: bei Schaltern an schwerer, bei Zahlenlisten höher schwerer (begrenzt durch den Einfluss)
function loadsOf(option, impact) {
  if (!impact) return null;
  if (option.type === 'bool') return { true: impact, false: 'l' };
  const nums = option.values.map(Number);
  if (!nums.every(Number.isFinite)) return null;
  const sorted = [...new Set(nums)].sort((a, b) => a - b);
  if (sorted.length < 2) return null;
  const cap = { l: 0, m: 1, h: 2 }[impact];
  const loads = {};
  option.values.forEach((v, i) => {
    const rank = sorted.indexOf(nums[i]) / (sorted.length - 1);
    const level = nums[i] === 0 ? 0 : rank < 0.34 ? 0 : rank < 0.67 ? 1 : 2;
    loads[v] = 'lmh'[Math.min(level, cap)];
  });
  return loads;
}

const PROFILE_LOAD = [
  ['l', /\b(POTATO|VERY ?LOW|LOWEST|LOW|PERFORMANCE|FAST|LIGHT)\b/],
  ['h', /\b(VERY ?HIGH|ULTRA|EXTREME|HIGH|QUALITY|COMPLEMENTARY|MAX)\b/],
  ['m', /\b(MEDIUM|BALANCED|NORMAL|DEFAULT)\b/]
];
function profileLoad(name) {
  const key = name.toUpperCase().replace(/[^A-Z0-9]+/g, ' ');
  for (const [level, re] of PROFILE_LOAD) if (re.test(key)) return level;
  return null;
}

// ─── Gesamtes Paket auswerten ─────────────────────────────────────────────────
function resolveProfile(name, props, seen = new Set()) {
  const out = new Map();
  if (seen.has(name)) return out;
  seen.add(name);
  const body = props.get(`profile.${name}`);
  if (!body) return out;
  for (const token of body.split(/\s+/).filter(Boolean)) {
    if (token.startsWith('profile.')) { for (const [k, v] of resolveProfile(token.slice(8), props, seen)) out.set(k, v); }
    else if (token.startsWith('!')) out.set(token.slice(1), false);
    else if (token.includes('=')) { const i = token.indexOf('='); out.set(token.slice(0, i), token.slice(i + 1)); }
    else out.set(token, true);
  }
  return out;
}

function parsePack(packPath) {
  const files = readPackFiles(packPath);
  const propsFile = [...files.keys()].find(k => k.toLowerCase() === 'shaders/shaders.properties');
  if (!propsFile && ![...files.keys()].some(k => SOURCE_RE.test(k))) throw new Error('In diesem Shader wurden keine Shaderdateien gefunden.');
  const props = propsFile ? parseProperties(text(files.get(propsFile))) : new Map();
  const lang = parseLang(files);
  const all = parseOptions(files);

  const sliders = new Set((props.get('sliders') || '').split(/\s+/).filter(Boolean));

  // Menüseiten: Namen der Seiten und ihre Einträge
  const pageItems = (key) => (props.get(key) || '').split(/\s+/).filter(Boolean);
  const placed = new Set();
  for (const [k, v] of props) if (k === 'screen' || (k.startsWith('screen.') && !k.endsWith('.columns'))) for (const t of v.split(/\s+/)) if (all.has(t)) placed.add(t);

  const named = (name) => lang[`option.${name}`] ? clean(lang[`option.${name}`]) : '';
  const pretty = (s) => s.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2');
  const screens = {};
  const used = new Set();
  const build = (id, key) => {
    if (screens[id]) return;
    const items = [];
    const cols = Number.parseInt(props.get(id ? `screen.${id}.columns` : 'screen.columns'), 10);
    screens[id] = { id, title: id ? clean(lang[`screen.${id}`]) || pretty(id) : 'Alle Einstellungen', columns: cols > 0 ? Math.min(cols, 4) : 2, items };
    const tokens = props.has(key) ? pageItems(key) : (id ? [] : [...all.keys()].filter(n => named(n)).map(n => n));
    for (const t of tokens) {
      if (t === '<empty>') { items.push({ kind: 'empty' }); continue; }
      if (t === '<profile>') { items.push({ kind: 'profile' }); continue; }
      if (t === '*') { for (const n of all.keys()) if (!placed.has(n) && !used.has(`${id}|${n}`)) { used.add(`${id}|${n}`); items.push({ kind: 'option', name: n }); } continue; }
      const page = t.match(/^\[(.+)\]$/);
      if (page) {
        if (!props.has(`screen.${page[1]}`)) continue;
        items.push({ kind: 'screen', id: page[1], title: clean(lang[`screen.${page[1]}`]) || pretty(page[1]) });
        build(page[1], `screen.${page[1]}`);
        continue;
      }
      if (all.has(t)) items.push({ kind: 'option', name: t });
    }
  };
  build('', 'screen');

  const reachable = new Set(Object.values(screens).flatMap(s => s.items.filter(i => i.kind === 'option').map(i => i.name)));
  const options = {};
  for (const name of reachable) {
    const o = all.get(name);
    const label = named(name) || pretty(name);
    const impact = impactOf(name, label);
    const hint = clean(lang[`option.${name}.comment`]);
    options[name] = {
      name, label, ...(hint ? { hint } : {}), type: o.type, def: o.def,
      ...(o.type === 'list' ? {
        // Reine Text-Einträge (Name, Version): alle Werte heißen gleich
        info: new Set(o.values.map(v => clean(lang[`value.${name}.${v}`]) || v)).size <= 1 || undefined,
        values: o.values.map(v => ({ v, label: clean(lang[`value.${name}.${v}`]) || v })),
        slider: sliders.has(name) && o.values.length > 2
      } : {}),
      ...(impact ? { perf: impact, loads: loadsOf(o, impact) } : {})
    };
  }

  // Alle bekannten Optionen (auch versteckte): Standardwerte für Vergleiche und Profile
  const defaults = Object.fromEntries([...all.values()].map(o => [o.name, o.def]));
  const profiles = [];
  for (const key of props.keys()) {
    const m = key.match(/^profile\.([^.]+)$/);
    if (!m) continue;
    const values = {};
    for (const [k, v] of resolveProfile(m[1], props)) if (all.has(k)) values[k] = v;
    if (!Object.keys(values).length) continue;
    const label = clean(lang[`profile.${m[1]}`]) || pretty(m[1]);
    profiles.push({ id: m[1], name: label, load: profileLoad(m[1]) || profileLoad(label), values });
  }
  return { options, screens, profiles, defaults, valid: Object.fromEntries([...all.values()].map(o => [o.name, o.type === 'list' ? o.values : null])) };
}

// ─── Zwischenspeicher nach Änderungsdatum ─────────────────────────────────────
const cache = new Map();
export function parsedPack(packPath) {
  const stat = fs.statSync(packPath);
  const stamp = `${stat.mtimeMs}:${stat.size}`;
  const hit = cache.get(packPath);
  if (hit?.stamp === stamp) return hit.parsed;
  const parsed = parsePack(packPath);
  cache.set(packPath, { stamp, parsed });
  if (cache.size > 20) cache.delete(cache.keys().next().value);
  return parsed;
}

// ─── Aktives Paket und gespeicherte Werte ─────────────────────────────────────
function irisConfig(dir) {
  let source = '';
  try { source = fs.readFileSync(path.join(dir, 'config', 'iris.properties'), 'utf8'); } catch { /* keine Datei */ }
  const get = (key) => source.match(new RegExp(`^${key}=([^\\r\\n]*)`, 'm'))?.[1].trim() || '';
  return { pack: get('shaderPack'), enabled: get('enableShaders') !== 'false' };
}

function packFile(dir, name) {
  if (!name || name === '(internal)' || name !== path.basename(name)) return null;
  for (const candidate of [name, `${name}.zip`]) {
    const full = path.join(dir, 'shaderpacks', candidate);
    if (fs.existsSync(full)) return { file: candidate, full };
  }
  return null;
}

const txtPath = (dir, file) => path.join(dir, 'shaderpacks', `${file}.txt`);

function readTxt(dir, file) {
  const values = {};
  try {
    for (const line of fs.readFileSync(txtPath(dir, file), 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([^#=\s][^=]*?)\s*=\s*(.*)$/);
      if (m) values[m[1]] = m[2].trim();
    }
  } catch { /* noch keine Werte */ }
  return values;
}

// Eingestellter Wert (bool oder Text) aus den abweichenden Werten und dem Standard
const current = (parsed, saved, name) => {
  const def = parsed.defaults[name];
  if (!(name in saved)) return def;
  return typeof def === 'boolean' ? saved[name] === 'true' : saved[name];
};

// Alle installierten Pakete (ZIP oder Ordner mit shaders/), keine .txt
export function listShaderPacks(dir) {
  let entries = [];
  try { entries = fs.readdirSync(path.join(dir, 'shaderpacks'), { withFileTypes: true }); } catch { return []; }
  const out = [];
  for (const e of entries) {
    if (/\.txt$/i.test(e.name)) continue;
    let ok = /\.zip$/i.test(e.name) && e.isFile();
    if (e.isDirectory()) ok = fs.existsSync(path.join(dir, 'shaderpacks', e.name, 'shaders'));
    else if (e.isSymbolicLink()) { try { ok = fs.statSync(path.join(dir, 'shaderpacks', e.name)).isDirectory() && fs.existsSync(path.join(dir, 'shaderpacks', e.name, 'shaders')); } catch { ok = false; } }
    if (ok) out.push(e.name);
  }
  return out.sort((a, b) => a.localeCompare(b));
}

// Für die Anzeige: { state: 'ok' | 'none' | 'missing' | 'error', message?, packs, activePack, ... }
// want: gewünschtes Paket (nur Name, wird gegen den Ordner geprüft). Ohne: aktives, sonst das erste.
export function readShaderOptions(dir, want) {
  const { pack, enabled } = irisConfig(dir);
  const names = listShaderPacks(dir);
  const activeFound = pack && pack !== '(internal)' ? packFile(dir, pack) : null;
  const activePack = activeFound?.file || '';
  const packs = names.map(file => ({ file, label: file.replace(/\.zip$/i, ''), active: file === activePack }));
  const base = { enabled, packs, activePack };
  let found = null;
  if (want) {
    found = packFile(dir, String(want));
    if (!found) return { state: 'missing', message: `Das Shaderpaket „${want}“ liegt nicht im Ordner shaderpacks.`, ...base };
  } else {
    found = activeFound || (names[0] ? packFile(dir, names[0]) : null);
  }
  if (!found) {
    if (pack && pack !== '(internal)') return { state: 'missing', message: `Das Shaderpaket „${pack}“ liegt nicht im Ordner shaderpacks.`, ...base };
    return { state: 'none', message: 'Es ist kein Shaderpaket installiert.', ...base };
  }
  try {
    const parsed = parsedPack(found.full);
    const saved = readTxt(dir, found.file);
    if (!Object.keys(parsed.options).length) return { state: 'error', message: 'In diesem Shader wurden keine einstellbaren Optionen gefunden.', ...base, pack: found.file, packLabel: found.file.replace(/\.zip$/i, '') };
    const values = Object.fromEntries(Object.keys(parsed.defaults).map(n => [n, current(parsed, saved, n)]));
    const options = structuredClone(parsed.options);
    // Werte, die nicht (mehr) zur Auswahl passen, bleiben wählbar
    for (const o of Object.values(options)) {
      if (o.type === 'list' && !o.values.some(x => sameValue(x.v, values[o.name]))) o.values = [...o.values, { v: String(values[o.name]), label: String(values[o.name]) }];
    }
    return {
      state: 'ok', ...base, pack: found.file, packLabel: found.file.replace(/\.zip$/i, ''),
      options, screens: parsed.screens, profiles: parsed.profiles, defaults: parsed.defaults, values
    };
  } catch (err) {
    return { state: 'error', message: `Der Shader konnte nicht gelesen werden: ${err.message}`, ...base, pack: found.file, packLabel: found.file.replace(/\.zip$/i, '') };
  }
}

// Schreibt nur abweichende Werte in shaderpacks/<Paket>.txt, Zeilen mit anderen Werten bleiben
export function writeShaderOptions(dir, pack, changes) {
  const found = packFile(dir, String(pack || ''));
  if (!found) throw new Error('Das Shaderpaket gibt es nicht.');
  const parsed = parsedPack(found.full);
  const saved = readTxt(dir, found.file);
  const next = { ...saved };
  for (const [name, raw] of Object.entries(changes || {})) {
    if (!(name in parsed.defaults)) throw new Error(`Die Option ${name} gibt es in diesem Shader nicht.`);
    const def = parsed.defaults[name];
    let value;
    if (typeof def === 'boolean') {
      if (raw !== true && raw !== false && raw !== 'true' && raw !== 'false') throw new Error(`${name}: erlaubt ist nur an oder aus.`);
      value = String(raw === true || raw === 'true');
    } else {
      const allowed = parsed.valid[name] || [];
      const hit = allowed.find(v => sameValue(v, raw));
      if (hit === undefined) throw new Error(`${name}: Dieser Wert ist nicht erlaubt.`);
      value = hit;
    }
    if (sameValue(value, typeof def === 'boolean' ? String(def) : def)) delete next[name];
    else next[name] = value;
  }
  const file = txtPath(dir, found.file);
  let lines = [];
  try { lines = fs.readFileSync(file, 'utf8').split(/\r?\n/); } catch { /* neu */ }
  const seen = new Set();
  const out = [];
  for (const line of lines) {
    const m = line.match(/^\s*([^#=\s][^=]*?)\s*=/);
    if (!m) { if (line.trim()) out.push(line); continue; }
    if (!(m[1] in next)) continue;
    seen.add(m[1]);
    out.push(`${m[1]}=${next[m[1]]}`);
  }
  for (const [name, value] of Object.entries(next)) if (!seen.has(name)) out.push(`${name}=${value}`);
  if (!out.length && !fs.existsSync(file)) return 0;
  fs.writeFileSync(file, out.length ? `${out.join('\n')}\n` : '');
  return Object.keys(changes || {}).length;
}

// ─── Anbindung an Senden und Voreinstellungen ─────────────────────────────────
// Werte des aktiven Pakets als { "shader:<Paket>:<Option>": wert }. Gelten nur für genau dieses Paket.
export function shaderValues(dir) {
  const info = readShaderOptions(dir);
  if (info.state !== 'ok') return {};
  return Object.fromEntries(Object.keys(info.options).map(n => [shaderId(info.pack, n), info.values[n]]));
}

// Für Voreinstellungen: alle installierten Pakete, je Paket nur die vom Shader-Standard abweichenden Werte
// (inkl. versteckter Optionen aus Profilen). base: { "<Paket>": true } = Paket vollständig erfasst.
export function shaderSnapshot(dir) {
  const values = {};
  const base = {};
  for (const file of listShaderPacks(dir)) {
    try {
      const found = packFile(dir, file);
      const parsed = parsedPack(found.full);
      if (!Object.keys(parsed.defaults).length) continue;
      const saved = readTxt(dir, found.file);
      for (const n of Object.keys(parsed.defaults)) {
        const v = current(parsed, saved, n);
        if (!sameValue(v, parsed.defaults[n])) values[shaderId(found.file, n)] = v;
      }
      base[found.file] = true;
    } catch { /* nicht lesbar: überspringen */ }
  }
  return { values, base };
}

// Ergänzt für vollständig erfasste Pakete die fehlenden Optionen mit dem Standard des Pakets
export function expandShaderBase(dir, flat, base) {
  const out = { ...flat };
  for (const file of Object.keys(base || {})) {
    if (base[file] !== true) continue;
    const found = packFile(dir, file);
    if (!found || found.file !== file) continue;
    let parsed;
    try { parsed = parsedPack(found.full); } catch { continue; }
    for (const [n, def] of Object.entries(parsed.defaults)) {
      const id = shaderId(file, n);
      if (!(id in out)) out[id] = def;
    }
  }
  return out;
}

// Was der Spieler für Shader-Optionen schon selbst eingestellt hat
export function ownShaderIds(dir) {
  const own = new Set();
  let names = [];
  try { names = fs.readdirSync(path.join(dir, 'shaderpacks')).filter(n => /\.txt$/i.test(n)); } catch { return own; }
  for (const n of names) for (const key of Object.keys(readTxt(dir, n.slice(0, -4)))) own.add(shaderId(n.slice(0, -4), key));
  return own;
}

// Von den Werten die, die sich hier setzen lassen und abweichen (Paket muss vorhanden sein)
export function shaderUsable(dir, values) {
  const changes = {};
  const same = [];
  const byPack = new Map();
  for (const [id, value] of Object.entries(values || {})) {
    const s = splitShaderId(id);
    if (!s) continue;
    if (!byPack.has(s.pack)) byPack.set(s.pack, {});
    byPack.get(s.pack)[s.name] = [id, value];
  }
  for (const [pack, entries] of byPack) {
    const found = packFile(dir, pack);
    if (!found || found.file !== pack) continue;
    let parsed;
    try { parsed = parsedPack(found.full); } catch { continue; }
    const saved = readTxt(dir, found.file);
    for (const [name, [id, value]] of Object.entries(entries)) {
      if (!(name in parsed.defaults)) continue;
      const def = parsed.defaults[name];
      if (typeof def === 'boolean' ? typeof value !== 'boolean' : !(parsed.valid[name] || []).some(v => sameValue(v, value))) continue;
      if (sameValue(value, current(parsed, saved, name))) same.push(id);
      else changes[id] = value;
    }
  }
  return { changes, same };
}

export function writeShaderIds(dir, changes) {
  const byPack = new Map();
  for (const [id, value] of Object.entries(changes)) {
    const s = splitShaderId(id);
    if (!s) throw new Error('Diese Einstellung gibt es hier nicht.');
    if (!byPack.has(s.pack)) byPack.set(s.pack, {});
    byPack.get(s.pack)[s.name] = value;
  }
  for (const [pack, values] of byPack) writeShaderOptions(dir, pack, values);
}
