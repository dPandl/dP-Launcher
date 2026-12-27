// Controller-Mod dPController: Belegungen und Auswahlräder lesen, ändern und sicher speichern.
//
// Was es gibt (Aktionen, Räder, Sperren) steht in einer Lesedatei, die die Mod bei jedem Spielstart schreibt:
//   <Spielordner>/.dpcontroller/launcher-info.json, notfalls assets/dpcontroller/launcher-info.json in der Mod-Datei,
//   notfalls der kleine Grundbestand unten.
// Was eingestellt ist, steht in config/dpcontroller.json, und zwar nur die Abweichungen vom Standard:
//   bindings, flyBindings   Taste -> Aktion, "" = frei. Abweichungen von der gewählten fertigen Belegung (bindingsPreset)
//   modBindings             Aktion -> Tasten mit Komma, "" = keine Taste
//   radialEntries / radialKnown, radialWheels.<id> = { entries, known }
// Alle Funktionen mit cfg ändern nur dieses Objekt; auf die Festplatte schreibt allein saveConfig.

import fs from 'fs';
import path from 'path';
import { unzipSync } from 'fflate';
import { peekZip } from './zipPeek.js';
import { STICKS, isPadInput, padInputsOf, sameInputs, strictInputs } from './src/utils/padInput.js';

export const MOD_ID = 'dpcontroller';
export const STORES = ['bindings', 'flyBindings', 'modBindings'];
const MAP_STORES = ['bindings', 'flyBindings'];
const DEFAULT_LAYOUT = 'LEGACY';
const LAYOUTS_SINCE = [0, 1, 216]; // ab dieser Mod-Version gibt es mehrere fertige Belegungen
const BINDINGS_VERSION = 3;
const FRESH = { bindingsVersion: BINDINGS_VERSION, radialBindingAdded: true, radialTidied: true, sensitivityLowered: true, padAttackAdded: true, clickPressureLowered: true };
// Ohne diese beiden käme man nicht mehr aus dem Spiel heraus
const ALWAYS_REQUIRED = ['dpc:pause', 'key.inventory'];
export const ID_RE = /^[\w.:\-/+ ]{1,200}$/;
const PLATFORMS = { xbox: 'xbox', playstation: 'ps', switch: 'switch', steam_deck: 'steamdeck', steam_controller: 'steamcontroller' };

const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const text = (v, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const parse = (raw) => JSON.parse(String(raw).replace(/^\uFEFF/, ''));
// "unknown" schreibt die Mod, wenn sie eine Aktion keiner Mod zuordnen kann: Das zählt wie leer, nicht wie eine fehlende Mod
const modText = (v) => (text(v) === 'unknown' ? '' : text(v));

// ─── Grundbestand, falls es noch keine Lesedatei gibt ───────────────────────
const SECTION_GAME = 'Im Spiel';
const base = (id, name, defaults = [], extra = {}) => ({ id, name, section: SECTION_GAME, layer: 'in_game', store: 'bindings', defaultInputs: defaults, inWheel: true, ...extra });
const NO_WHEEL = { inWheel: false };
const FLY = { section: 'Kreativ (nur im Flug)', layer: 'fly', store: 'flyBindings', inWheel: false };
const BUILTIN = {
  format: 1,
  actions: [
    base('key.jump', 'Springen', ['SOUTH'], NO_WHEEL),
    base('key.sneak', 'Schleichen', ['RIGHT_STICK'], NO_WHEEL),
    base('key.sprint', 'Sprinten', [], NO_WHEEL),
    base('key.attack', 'Angreifen/Abbauen', ['RIGHT_TRIGGER', 'RIGHT_TOUCHPAD'], NO_WHEEL),
    base('key.use', 'Benutzen/Platzieren', ['LEFT_TRIGGER'], NO_WHEEL),
    base('key.inventory', 'Inventar öffnen/schließen', ['NORTH']),
    base('dpc:crafting', 'Handwerk', ['WEST']),
    base('key.drop', 'Gegenstand fallen lassen', ['EAST']),
    base('dpc:hotbar_prev', 'Hotbar zurück', ['LEFT_SHOULDER'], NO_WHEEL),
    base('dpc:hotbar_next', 'Hotbar weiter', ['RIGHT_SHOULDER'], NO_WHEEL),
    base('dpc:radial', 'Aktionsrad', ['DPAD_LEFT'], NO_WHEEL),
    base('dpc:pause', 'Pause-Menü', ['START']),
    base('dpc:host_options', 'Host-Optionen', ['BACK']),
    base('key.togglePerspective', 'Perspektive wechseln', ['LEFT_STICK']),
    base('key.pickItem', 'Block auswählen'),
    base('key.swapOffhand', 'Gegenstand mit Zweithand tauschen'),
    base('key.chat', 'Chat öffnen'),
    base('key.command', 'Befehlszeile öffnen'),
    base('key.playerlist', 'Spieler auflisten', [], NO_WHEEL),
    base('key.advancements', 'Fortschritte'),
    base('key.socialInteractions', 'Soziale Interaktionen'),
    base('key.screenshot', 'Screenshot aufnehmen'),
    base('key.toggleGui', 'Anzeigen ein-/ausblenden'),
    base('dpc:fly_left', 'Nach links fliegen', ['DPAD_LEFT'], FLY),
    base('dpc:fly_right', 'Nach rechts fliegen', ['DPAD_RIGHT'], FLY),
    base('dpc:fly_up', 'Nach oben fliegen', ['DPAD_UP'], FLY),
    base('dpc:fly_down', 'Nach unten fliegen', ['DPAD_DOWN'], FLY)
  ].map(a => ({ modId: a.id.startsWith('dpc:') ? MOD_ID : 'minecraft', modName: a.id.startsWith('dpc:') ? 'dPController' : 'Minecraft', layerName: a.section, rebindable: true, allowStick: false, ...a })),
  wheels: [{ id: 'main', name: 'Normal', situation: 'Im Spiel', modId: MOD_ID, modName: 'dPController', store: 'radialEntries', editable: true, defaultEntries: ['key.pickItem', 'key.swapOffhand', 'key.chat', 'key.advancements', 'key.socialInteractions', 'key.screenshot'] }]
};

// ─── Lesedatei ──────────────────────────────────────────────────────────────
const inputList = (value, allowStick) => (Array.isArray(value) || typeof value === 'string' ? padInputsOf(value).filter(i => allowStick || !STICKS.includes(i)) : []);

// Zeichenkette oder Objekt mit id -> { id, name, mod, modId }
function entryInfo(raw) {
  if (typeof raw === 'string') return ID_RE.test(raw) ? { id: raw } : null;
  const id = isObject(raw) && (raw.id ?? raw.action);
  if (typeof id !== 'string' || !ID_RE.test(id)) return null;
  const unassigned = [raw.modId, raw.modName].some(v => text(v) === 'unknown');
  return { id, name: text(raw.name), mod: modText(raw.modName) || (unassigned ? 'Sonstiges' : ''), modId: modText(raw.modId) };
}
const entryIds = (list) => [...new Set((Array.isArray(list) ? list : []).map(entryInfo).filter(Boolean).map(e => e.id))];

const byLayout = (value, allowStick) => (isObject(value) ? Object.fromEntries(Object.entries(value).filter(([, v]) => Array.isArray(v) || typeof v === 'string').map(([k, v]) => [k, inputList(v, allowStick)])) : null);

function normalizeAction(raw) {
  if (!isObject(raw) || typeof raw.id !== 'string' || !ID_RE.test(raw.id)) return null;
  const store = STORES.includes(raw.store) ? raw.store : raw.store === undefined && !raw.id.startsWith('mod:') ? 'bindings' : null;
  if (!store) return null;
  const allowStick = store === 'modBindings' && raw.allowStick !== false;
  const layer = text(raw.layer) || (store === 'modBindings' ? `${modText(raw.modId)}/${text(raw.section)}` : store);
  const layerName = text(raw.layerName) || text(raw.section) || (store === 'bindings' ? SECTION_GAME : store === 'flyBindings' ? FLY.section : 'Sonstiges');
  // "layers" nennt alle Ebenen der Aktion, "layer"/"layerName" nur die erste
  const listed = (Array.isArray(raw.layers) ? raw.layers : []).filter(l => isObject(l) && text(l.id)).slice(0, 32);
  const layers = listed.length ? listed : [{ id: layer, name: layerName }];
  return {
    id: raw.id,
    store,
    name: text(raw.name) || raw.id.split(/[:.]/).filter(Boolean).pop().replace(/_/g, ' '),
    description: text(raw.description, 600),
    modId: modText(raw.modId),
    mod: modText(raw.modName) || 'Sonstiges',
    section: text(raw.section),
    layers: [...new Set(layers.map(l => text(l.id)))],
    layerName,
    layerNames: [...new Set([layerName, ...layers.map(l => text(l.name) || layerName)])],
    coversGame: raw.coversGame === true,
    defaults: inputList(raw.defaultInputs, allowStick),
    defaultsBy: byLayout(raw.defaultInputsByPreset, allowStick),
    holdBy: isObject(raw.holdInputsByPreset) ? Object.fromEntries(Object.entries(raw.holdInputsByPreset).map(([k, v]) => [k, (Array.isArray(v) ? v : [v]).filter(x => typeof x === 'string').slice(0, 4)])) : null,
    rebindable: raw.rebindable !== false,
    allowStick,
    inWheel: raw.inWheel === true,
    required: raw.required === true || ALWAYS_REQUIRED.includes(raw.id)
  };
}

function normalizeWheel(raw) {
  if (!isObject(raw) || typeof raw.id !== 'string' || !ID_RE.test(raw.id)) return null;
  const store = raw.id === 'main' ? 'radialEntries' : 'radialWheels';
  if (raw.store !== undefined && raw.store !== store) return null;
  return {
    id: raw.id,
    store,
    name: text(raw.name) || (raw.id === 'main' ? 'Normal' : raw.id),
    situation: text(raw.situation),
    modId: modText(raw.modId),
    mod: modText(raw.modName) || 'Sonstiges',
    editable: raw.editable === true,
    pageSize: Number.isInteger(raw.pageSize) && raw.pageSize > 1 && raw.pageSize <= 16 ? raw.pageSize : 8,
    maxEntries: Number.isInteger(raw.maxEntries) && raw.maxEntries > 0 ? raw.maxEntries : null,
    defaults: entryIds(raw.defaultEntries),
    candidates: (Array.isArray(raw.candidates) ? raw.candidates : []).map(entryInfo).filter(Boolean),
    entryNames: isObject(raw.entryNames) ? Object.fromEntries(Object.entries(raw.entryNames).map(([k, v]) => [k, text(v, 120)]).filter(([k, v]) => ID_RE.test(k) && v)) : {},
    known: Array.isArray(raw.known) ? entryIds(raw.known) : null
  };
}

// Gesperrte Tasten je Speicherart: { TASTE: Grund }. Erlaubt sind { store: { TASTE: Grund } }, { store: [..] }, { TASTE: Grund } und Listen mit { input, store, reason }.
function normalizeReserved(raw) {
  const out = Object.fromEntries(STORES.map(s => [s, {}]));
  const add = (stores, input, reason) => { if (isPadInput(input)) stores.forEach(s => { out[s][input] = text(reason) || 'Diese Taste ist fest vergeben.'; }); };
  const read = (value, stores) => {
    if (Array.isArray(value)) {
      value.forEach(e => (typeof e === 'string' ? add(stores, e) : isObject(e) && add(STORES.includes(e.store) ? [e.store] : Array.isArray(e.stores) ? e.stores.filter(s => STORES.includes(s)) : stores, e.input ?? e.id ?? e.button, e.reason ?? e.name)));
    } else if (isObject(value)) {
      Object.entries(value).forEach(([k, v]) => { if (isPadInput(k)) add(stores, k, isObject(v) ? v.reason : v); });
    }
  };
  if (isObject(raw)) STORES.forEach(s => read(raw[s], [s]));
  read(raw, STORES);
  return out;
}

export function normalizeInfo(raw, source = 'file') {
  if (!isObject(raw) || !Array.isArray(raw.actions)) return null;
  const actions = new Map();
  for (const a of raw.actions.map(normalizeAction).filter(Boolean)) {
    const key = `${a.store} ${a.id}`;
    // Dieselbe Aktion in mehreren Ebenen: ein Eintrag, der in allen gilt
    if (actions.has(key)) {
      const first = actions.get(key);
      first.layers = [...new Set([...first.layers, ...a.layers])];
      first.layerNames = [...new Set([...first.layerNames, ...a.layerNames])];
      first.coversGame ||= a.coversGame;
    }
    else actions.set(key, a);
  }
  if (!actions.size) return null;
  const wheels = new Map((Array.isArray(raw.wheels) ? raw.wheels : []).map(normalizeWheel).filter(Boolean).map(w => [w.id, w]));
  const layouts = (Array.isArray(raw.bindingsPresets) ? raw.bindingsPresets : [])
    .filter(p => isObject(p) && /^\w{1,40}$/.test(p.id || ''))
    .map(p => ({ id: p.id, name: text(p.name) || p.id, description: text(p.description, 600) }));
  return {
    source,
    newer: Number(raw.format) > 1,
    modVersion: text(raw.modVersion, 40),
    startLayout: typeof raw.bindingsPreset === 'string' ? raw.bindingsPreset : null,
    layouts,
    controllerType: text(raw.controllerType, 40) || null,
    actions: [...actions.values()],
    wheels: [...wheels.values()],
    reserved: normalizeReserved(raw.reservedInputs),
    // Die Pause-Taste ist für Mod-Aktionen nur gesperrt, wenn diese das Spiel selbst verdecken
    pauseOnlyCovers: Object.values(raw.reservedInputs?.modBindings ?? {}).some(e => e?.onlyCoversGame === true)
  };
}
export const builtinInfo = () => normalizeInfo(BUILTIN, 'builtin');

// ─── Mods im Ordner ─────────────────────────────────────────────────────────
const readMeta = (buffers) => { try { return JSON.parse(buffers['fabric.mod.json'].toString('utf8').replace(/^\uFEFF/, '').replace(/[\r\n\t]+/g, ' ')); } catch { return null; } };

// Welche Mods liegen im Ordner? Nur die Mod-ID der Datei selbst zählt: Die in dPController eingebettete kleine
// Mod "controlify" ist eine Brücke für andere Mods und nicht das echte Controlify.
export function scanMods(modsDir) {
  let files = [];
  try { files = fs.readdirSync(modsDir).filter(f => /\.jar$/i.test(f)); } catch { /* kein Ordner */ }
  const mods = [];
  for (const file of files) {
    const full = path.join(modsDir, file);
    const found = peekZip(full, ['fabric.mod.json']);
    const meta = found && readMeta(found);
    if (meta?.id) mods.push({ file, path: full, id: String(meta.id), name: text(meta.name) || String(meta.id), version: text(meta.version, 60), icon: meta.icon, bridge: meta.custom?.['dpcontroller:bridge'] === true, provides: Array.isArray(meta.provides) ? meta.provides.map(String) : [] });
  }
  return { mods, dp: mods.find(m => m.id === MOD_ID) || null, controlify: mods.find(m => m.id === 'controlify' && !m.bridge) || null };
}

// "both", "controlify" (echtes Controlify ohne dPController), "dpcontroller" oder null
export function controllerModsIn(modsDir) {
  const { dp, controlify } = scanMods(modsDir);
  return dp && controlify ? 'both' : dp ? 'dpcontroller' : controlify ? 'controlify' : null;
}

export function readInfo(dir, dpMod) {
  const file = path.join(dir, '.dpcontroller', 'launcher-info.json');
  try {
    if (fs.statSync(file).size < 16 * 1024 * 1024) {
      const info = normalizeInfo(parse(fs.readFileSync(file, 'utf8')), 'file');
      if (info) return info;
    }
  } catch { /* noch nicht da oder nicht lesbar */ }
  try {
    const inJar = dpMod && peekZip(dpMod.path, ['assets/dpcontroller/launcher-info.json'])?.['assets/dpcontroller/launcher-info.json'];
    const info = inJar && normalizeInfo(parse(inJar.toString('utf8')), 'jar');
    if (info) return info;
  } catch { /* dann der Grundbestand */ }
  return builtinInfo();
}

// Nimmt heraus, was zu inzwischen entfernten Mods gehört (die Lesedatei ist so alt wie der letzte Spielstart)
function dropMissingMods(info, scan) {
  const ids = new Set(['', 'minecraft', 'java', 'fabricloader', MOD_ID, ...scan.mods.flatMap(m => [m.id, ...m.provides])]);
  const wanted = new Set([...info.actions, ...info.wheels, ...info.wheels.flatMap(w => w.candidates)].map(x => x.modId || '').filter(id => !ids.has(id)));
  // Manche Mods stecken in einer anderen Mod-Datei: nur dann auch dort nachsehen
  for (const mod of wanted.size ? scan.mods : []) {
    const nested = peekZip(mod.path, (name) => /^META-INF\/jars\/[^/]+\.jar$/.test(name)) || {};
    for (const [name, data] of Object.entries(nested)) {
      const hit = [...wanted].filter(id => !ids.has(id));
      if (!hit.length) return info;
      const meta = nestedMeta(data);
      if (meta?.id) ids.add(String(meta.id));
      else if (!meta) console.warn('[Controller] Eingebettete Mod nicht lesbar:', name);
    }
  }
  const here = (x) => ids.has(x.modId || '');
  return { ...info, actions: info.actions.filter(here), wheels: info.wheels.filter(here).map(w => ({ ...w, candidates: w.candidates.filter(here) })) };
}
function nestedMeta(data) {
  try { return readMeta({ 'fabric.mod.json': Buffer.from(unzipSync(data, { filter: f => f.name === 'fabric.mod.json' })['fabric.mod.json']) }) || {}; } catch { return null; }
}

// ─── config/dpcontroller.json ───────────────────────────────────────────────
export const configPath = (dir) => path.join(dir, 'config', 'dpcontroller.json');

// broken: Die Datei ist da, aber nicht lesbar (saveConfig hebt sie dann auf)
export function loadConfig(dir) {
  let raw;
  try { raw = fs.readFileSync(configPath(dir), 'utf8'); } catch (err) {
    if (err.code === 'ENOENT') return { exists: false, broken: false, cfg: { ...FRESH } };
    throw new Error('Die Einstellungen von dPController sind gerade nicht lesbar.');
  }
  try {
    const cfg = parse(raw);
    if (cfg === null) return { exists: true, broken: false, cfg: { ...FRESH } };
    if (isObject(cfg)) return { exists: true, broken: false, cfg };
  } catch { /* beschädigt */ }
  return { exists: true, broken: true, cfg: { ...FRESH } };
}

// Erst in eine Zwischendatei, dann umbenennen: Bricht etwas ab, bleibt die alte Datei ganz
export function saveConfig(dir, state) {
  const file = configPath(dir);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (state.broken) {
    // Der Name "….kaputt" kommt von der Mod. Eine ältere Sicherung bleibt liegen.
    const first = `${file}.kaputt`;
    fs.copyFileSync(file, fs.existsSync(first) ? `${first}-${Date.now()}` : first, fs.constants.COPYFILE_EXCL);
  } else if (state.exists && !fs.existsSync(`${file}.dp-backup`)) {
    fs.copyFileSync(file, `${file}.dp-backup`);
  }
  const temp = `${file}.dp-tmp`;
  try {
    fs.writeFileSync(temp, `${JSON.stringify(state.cfg, null, 2)}\n`, 'utf8');
    fs.renameSync(temp, file);
  } catch (err) {
    try { fs.unlinkSync(temp); } catch { /* egal */ }
    throw err;
  }
}

// Belegungen von vor Stand 3 verwirft die Mod beim nächsten Start, sie zählen also nicht mehr
const outdated = (cfg) => !(Number(cfg.bindingsVersion) >= BINDINGS_VERSION);
const mapOf = (cfg, store) => {
  if (MAP_STORES.includes(store) && outdated(cfg)) return {};
  return isObject(cfg[store]) ? Object.fromEntries(Object.entries(cfg[store]).filter(([, v]) => typeof v === 'string')) : {};
};
function writable(cfg, store) {
  if (outdated(cfg)) { cfg.bindingsVersion = BINDINGS_VERSION; cfg.bindings = {}; cfg.flyBindings = {}; }
  if (!isObject(cfg[store])) cfg[store] = {};
  return cfg[store];
}
export const hasOwnKeys = (cfg) => MAP_STORES.some(s => Object.keys(mapOf(cfg, s)).length > 0);

// ─── Fertige Belegungen (Legacy, Modern) ────────────────────────────────────
export function layoutOf(info, cfg) {
  const id = typeof cfg.bindingsPreset === 'string' && cfg.bindingsPreset ? cfg.bindingsPreset : DEFAULT_LAYOUT;
  if (info.layouts.some(l => l.id === id)) return id;
  // Kennt die Lesedatei die Belegungen, gilt ein fremder Wert wie in der Mod als Vorgabe
  return info.layouts.length ? DEFAULT_LAYOUT : id;
}
// false: Es ist eine Belegung gewählt, deren Standardtasten noch niemand kennt (Spiel noch nicht gestartet)
export const layoutKnown = (info, cfg) => info.layouts.length > 0 || layoutOf(info, cfg) === DEFAULT_LAYOUT;

function supportsLayouts(info, dpMod) {
  if (info.layouts.length > 1) return true;
  if (info.source !== 'builtin') return false;
  const v = String(dpMod?.version || '').split(/[^\d]+/).map(Number);
  for (let i = 0; i < 3; i++) if ((v[i] || 0) !== LAYOUTS_SINCE[i]) return (v[i] || 0) > LAYOUTS_SINCE[i];
  return true;
}
// true, wenn dieser Wert für die Mod im Ordner gültig ist
export const isLayout = (info, dpMod, id) => supportsLayouts(info, dpMod) && (info.layouts.length ? info.layouts.some(l => l.id === id) : ['LEGACY', 'MODERN'].includes(id));

// Umschalten leert die eigenen Tasten, denn sie sind Abweichungen von der bisherigen Belegung
export function switchLayout(info, cfg, id) {
  if (layoutOf(info, cfg) === id) return false;
  cfg.bindingsPreset = id;
  cfg.bindingsVersion = Math.max(BINDINGS_VERSION, Number(cfg.bindingsVersion) || 0);
  cfg.bindings = {};
  cfg.flyBindings = {};
  return true;
}

// ─── Wer liegt auf welcher Taste ────────────────────────────────────────────
export const findAction = (info, store, id) => info.actions.find(a => a.store === store && a.id === id) || null;
export function defaultsOf(info, cfg, action) {
  if (!action) return [];
  const layout = layoutOf(info, cfg);
  if (action.defaultsBy) {
    if (own(action.defaultsBy, layout)) return action.defaultsBy[layout];
    if (info.startLayout && info.startLayout !== layout) return [];
  }
  return action.defaults;
}
// Tasten, die eine Mod nur vorschlägt: Sie gelten, solange die Taste frei und unberührt ist
const isSuggestion = (id) => id.startsWith('mod:');

function defaultKeys(info, cfg, store, suggestions = false) {
  const out = {};
  for (const a of info.actions) {
    if (a.store !== store || isSuggestion(a.id) !== suggestions) continue;
    for (const key of defaultsOf(info, cfg, a)) if (!own(out, key)) out[key] = a.id;
  }
  return out;
}
// Taste -> Aktion, so wie es im Spiel gilt
export function effectiveKeys(info, cfg, store) {
  const custom = mapOf(cfg, store);
  const out = { ...defaultKeys(info, cfg, store) };
  for (const [key, id] of Object.entries(custom)) { if (!isPadInput(key)) continue; if (id) out[key] = id; else delete out[key]; }
  const placed = new Set(Object.values(out));
  for (const [key, id] of Object.entries(defaultKeys(info, cfg, store, true))) if (!placed.has(id) && !own(custom, key) && !own(out, key)) out[key] = id;
  return out;
}
export function inputsOf(info, cfg, store, id) {
  if (store === 'modBindings') {
    const custom = mapOf(cfg, store);
    return own(custom, id) ? padInputsOf(custom[id]) : defaultsOf(info, cfg, findAction(info, store, id));
  }
  const map = effectiveKeys(info, cfg, store);
  const order = defaultsOf(info, cfg, findAction(info, store, id));
  const rank = (k) => { const i = order.indexOf(k); return i < 0 ? 99 : i; };
  return Object.keys(map).filter(k => map[k] === id).sort((a, b) => rank(a) - rank(b));
}

// Gesperrte Tasten für die jetzt eingestellte Belegung. Die Lesedatei kennt nur den Stand beim Spielstart,
// darum werden die Tasten von Pause und Inventar hier selbst ausgerechnet.
// Ohne action gilt für modBindings die vorsichtige Sperre.
export function reservedKeys(info, cfg, store, action) {
  const out = { GUIDE: 'Diese Taste gehört dem Controller selbst (Steam oder Konsole).' };
  Object.assign(out, info.reserved.bindings);
  if (own(info.reserved[store], 'GUIDE')) out.GUIDE = info.reserved[store].GUIDE;
  const free = info.pauseOnlyCovers && action && !action.coversGame;
  const guard = store === 'flyBindings' ? ALWAYS_REQUIRED : store === 'modBindings' && !free ? ['dpc:pause'] : [];
  for (const id of guard) {
    const name = findAction(info, 'bindings', id)?.name || id;
    for (const key of inputsOf(info, cfg, 'bindings', id)) out[key] = `Diese Taste brauchst du immer für „${name}“.`;
  }
  return out;
}

const shareLayer = (a, b) => a.layers.some(l => b.layers.includes(l));

// Tasten einer Aktion setzen (vollständige Liste). Andere Aktionen derselben Ebene verlieren diese Tasten.
export function putInputs(info, cfg, store, id, inputs) {
  const before = inputsOf(info, cfg, store, id);
  const action = findAction(info, store, id);
  if (store === 'modBindings') {
    for (const other of action ? info.actions : []) {
      if (other === action || other.store !== store || !shareLayer(other, action)) continue;
      const theirs = inputsOf(info, cfg, store, other.id);
      const left = theirs.filter(i => !inputs.includes(i) || before.includes(i));
      if (left.length !== theirs.length) writable(cfg, store)[other.id] = left.join(',');
    }
    const map = writable(cfg, store);
    if (action && sameInputs(inputs, defaultsOf(info, cfg, action))) delete map[id];
    else map[id] = inputs.join(',');
    return;
  }
  const map = writable(cfg, store);
  const fixed = defaultKeys(info, cfg, store);
  const suggested = defaultKeys(info, cfg, store, true);
  for (const key of before) if (!inputs.includes(key)) { if (own(fixed, key) || own(suggested, key)) map[key] = ''; else delete map[key]; }
  for (const key of inputs) if (!before.includes(key)) { if (fixed[key] === id) delete map[key]; else map[key] = id; }
}

// Zurück auf Standard: Die Einträge verschwinden wieder aus der Datei
export function clearInputs(info, cfg, store, id) {
  const action = findAction(info, store, id);
  const defaults = defaultsOf(info, cfg, action);
  if (store === 'modBindings') {
    putInputs(info, cfg, store, id, defaults);
    return;
  }
  const map = writable(cfg, store);
  const fixed = defaultKeys(info, cfg, store);
  for (const key of defaults) delete map[key];
  for (const key of Object.keys(map).filter(k => map[k] === id)) {
    delete map[key];
    // Der Standard dieser Taste kommt zurück, aber nur wenn die Aktion nicht längst woanders liegt
    const back = fixed[key];
    if (back && back !== id && inputsOf(info, cfg, store, back).some(k => k !== key)) map[key] = '';
  }
}

const requiredIds = (info, store) => [...new Set([...info.actions.filter(a => a.store === store && a.required).map(a => a.id), ...(store === 'bindings' ? ALWAYS_REQUIRED : [])])];
// Pflicht-Aktionen, die in `after` keine Taste mehr haben, vorher aber eine hatten
export const lostRequired = (info, before, after, store) => requiredIds(info, store).filter(id => inputsOf(info, before, store, id).length > 0 && !inputsOf(info, after, store, id).length);

export class ControllerError extends Error {}

// Eine Änderung aus der Oberfläche prüfen und ausführen. inputs = null setzt auf Standard zurück.
// Ergebnis: { conflicts } (nichts geändert, erst fragen) oder { cfg, changed: [{ store, id, inputs }] }
export function changeInputs(info, cfg, { store, id, inputs, confirm }) {
  const action = findAction(info, store, id);
  if (!action) throw new ControllerError('Diese Aktion gibt es nicht (mehr). Lade die Ansicht neu.');
  if (!action.rebindable) throw new ControllerError(`„${action.name}“ hat eine feste Taste.`);
  if (MAP_STORES.includes(store) && !layoutKnown(info, cfg)) throw new ControllerError('Starte das Spiel einmal, dann kennt der Launcher die gewählte Belegung.');
  const reset = inputs === null || inputs === undefined;
  const list = reset ? defaultsOf(info, cfg, action) : strictInputs(inputs);
  if (!reset && !action.allowStick && list.some(i => STICKS.includes(i))) throw new ControllerError('Stickrichtungen gehen bei dieser Aktion nicht.');
  const before = inputsOf(info, cfg, store, id);
  const reserved = reservedKeys(info, cfg, store, action);
  const blocked = list.find(i => own(reserved, i) && (reset || !before.includes(i)));
  if (blocked) throw new ControllerError(reserved[blocked]);
  if (!list.length && action.required) throw new ControllerError(`„${action.name}“ braucht immer eine Taste.`);

  const added = list.filter(i => !before.includes(i));
  const conflicts = [];
  const conflict = (input, other, kind) => conflicts.push({ input, id: other.id, name: other.name, layerName: other.layerName, kind });
  if (store === 'modBindings') {
    for (const other of info.actions) if (other !== action && other.store === store && shareLayer(other, action)) inputsOf(info, cfg, store, other.id).filter(i => added.includes(i)).forEach(i => conflict(i, other, 'moves'));
  } else {
    const map = effectiveKeys(info, cfg, store);
    for (const i of added) if (map[i] && map[i] !== id) conflict(i, findAction(info, store, map[i]) || { id: map[i], name: map[i], layerName: 'Mod fehlt gerade' }, 'moves');
    // Pause und Inventar gelten auch im Flug und beim Fahren: Was dort auf der neuen Taste liegt, wirkt dann nicht mehr
    if (store === 'bindings' && ALWAYS_REQUIRED.includes(id)) {
      for (const other of info.actions) if (other.store === 'flyBindings' || (other.store === 'modBindings' && id === 'dpc:pause' && (other.coversGame || !info.pauseOnlyCovers))) inputsOf(info, cfg, other.store, other.id).filter(i => added.includes(i)).forEach(i => conflict(i, other, 'blocks'));
    }
  }

  const next = structuredClone(cfg);
  if (reset) clearInputs(info, next, store, id); else putInputs(info, next, store, id, list);
  const lost = lostRequired(info, cfg, next, store).filter(x => x !== id);
  if (lost.length) throw new ControllerError(`Auf dieser Taste liegt „${findAction(info, store, lost[0])?.name || lost[0]}“, und das braucht immer eine Taste. Leg es zuerst auf eine andere.`);
  if (conflicts.length && !confirm) return { conflicts };
  const changed = info.actions.filter(a => a.store === store && (a === action || !sameInputs(inputsOf(info, cfg, store, a.id), inputsOf(info, next, store, a.id))))
    .map(a => ({ store, id: a.id, inputs: inputsOf(info, next, store, a.id) }));
  return { cfg: next, changed };
}

// ─── Auswahlräder ───────────────────────────────────────────────────────────
const strings = (list) => list.filter(e => typeof e === 'string');
// Einträge aus der Datei, null = das Rad steht noch nicht darin
export function storedWheel(cfg, wheel) {
  if (wheel.store === 'radialEntries') return Array.isArray(cfg.radialEntries) ? strings(cfg.radialEntries) : null;
  const entry = isObject(cfg.radialWheels) && isObject(cfg.radialWheels[wheel.id]) ? cfg.radialWheels[wheel.id] : null;
  return Array.isArray(entry?.entries) ? strings(entry.entries) : null;
}
export const wheelEntries = (cfg, wheel) => storedWheel(cfg, wheel) ?? wheel.defaults;

// Name und Mod zu jedem Eintrag, den man gerade zeigen kann
function wheelNames(info, wheel) {
  const names = {};
  for (const a of info.actions) names[a.id] ||= { name: a.name, mod: a.mod };
  for (const c of wheel.candidates) names[c.id] = { name: c.name || names[c.id]?.name || (c.id === 'wheel:items' ? 'Wechselnde Einträge der Mod' : ''), mod: c.mod || names[c.id]?.mod || wheel.mod || 'Sonstiges' };
  if (names['wheel:items'] === undefined && wheel.defaults.includes('wheel:items')) names['wheel:items'] = { name: 'Wechselnde Einträge der Mod', mod: wheel.mod };
  for (const [id, name] of Object.entries(wheel.entryNames || {})) names[id] = { name, mod: names[id]?.mod || wheel.mod || 'Sonstiges' };
  for (const n of Object.keys(names)) if (!names[n].name) names[n].name = n.split(/[:.]/).filter(Boolean).pop().replace(/_/g, ' ');
  return names;
}
const candidatesOf = (info, wheel) => [...new Set([...(wheel.candidates.length ? wheel.candidates.map(c => c.id) : wheel.id === 'main' ? info.actions.filter(a => a.inWheel).map(a => a.id) : []), ...wheel.defaults])];

// Sichtbare Einträge ersetzen; was man gerade nicht zeigen kann (Mod fehlt), bleibt an seinem Platz
export function mergeEntries(current, visible, isVisible) {
  const rest = [...visible];
  const out = [];
  for (const id of current) {
    if (!isVisible(id)) out.push(id);
    else if (rest.length) out.push(rest.shift());
  }
  return [...out, ...rest].filter((id, i, all) => all.indexOf(id) === i);
}

export function putWheel(cfg, wheel, entries) {
  const stored = storedWheel(cfg, wheel);
  if (stored && JSON.stringify(stored) === JSON.stringify(entries)) return false;
  if (wheel.store === 'radialEntries') {
    // Steht das Rad noch nicht in der Datei, gehört dazu, was die Mods schon einmal hineingelegt haben
    if (!stored) { if (wheel.known) cfg.radialKnown = [...wheel.known]; else delete cfg.radialKnown; }
    cfg.radialEntries = entries;
  } else {
    if (!isObject(cfg.radialWheels)) cfg.radialWheels = {};
    const old = isObject(cfg.radialWheels[wheel.id]) ? { ...cfg.radialWheels[wheel.id] } : {};
    if (!stored) { if (wheel.known) old.known = [...wheel.known]; else delete old.known; }
    cfg.radialWheels[wheel.id] = { ...old, entries };
  }
  return true;
}

// entries = null setzt das Rad auf den Standard zurück
export function changeWheel(info, cfg, { wheel: id, entries }) {
  const wheel = info.wheels.find(w => w.id === id);
  if (!wheel?.editable) throw new ControllerError('Dieses Auswahlrad lässt sich nicht ändern.');
  const next = structuredClone(cfg);
  if (entries === null || entries === undefined) {
    if (wheel.store === 'radialEntries') { delete next.radialEntries; delete next.radialKnown; }
    else if (isObject(next.radialWheels)) delete next.radialWheels[id];
    return { cfg: next };
  }
  if (!Array.isArray(entries) || entries.some(e => typeof e !== 'string')) throw new ControllerError('Die Einträge des Rads sind nicht lesbar.');
  const current = wheelEntries(cfg, wheel);
  const names = wheelNames(info, wheel);
  const allowed = new Set([...candidatesOf(info, wheel), ...current]);
  if (new Set(entries).size !== entries.length) throw new ControllerError('Eine Aktion kann nur einmal im Rad liegen.');
  if (entries.some(e => !allowed.has(e))) throw new ControllerError('Diese Aktion gibt es für das Rad nicht.');
  const merged = mergeEntries(current, entries, (e) => own(names, e));
  if (wheel.maxEntries && merged.length > wheel.maxEntries) throw new ControllerError(`In dieses Rad passen höchstens ${wheel.maxEntries} Aktionen.`);
  putWheel(next, wheel, merged);
  return { cfg: next };
}

// ─── Ansicht für die Oberfläche ─────────────────────────────────────────────
// Modern: Inventartaste halten = Handwerk. Nur zum Anzeigen, und nur solange die Aktion keine eigene Taste hat.
function holdOf(info, cfg, action, inputs) {
  const list = !inputs.length && action.holdBy?.[layoutOf(info, cfg)];
  if (!list?.length) return null;
  const inventory = findAction(info, 'bindings', 'key.inventory');
  const viaInventory = list.some(i => i === 'key.inventory' || defaultsOf(info, cfg, inventory).includes(i));
  const keys = viaInventory ? inputsOf(info, cfg, 'bindings', 'key.inventory') : padInputsOf(list);
  return keys.length ? { inputs: keys, name: viaInventory ? 'Inventartaste' : '' } : null;
}

export function describe(info, cfg) {
  const changedOf = (a, inputs) => !sameInputs(inputs, defaultsOf(info, cfg, a));
  const known = layoutKnown(info, cfg);
  return {
    platform: PLATFORMS[info.controllerType] || null,
    source: info.source,
    newer: info.newer,
    layout: layoutOf(info, cfg),
    layoutKnown: known,
    layouts: info.layouts.length > 1 ? info.layouts : [],
    ownKeys: hasOwnKeys(cfg),
    actions: info.actions.map(a => {
      const inputs = inputsOf(info, cfg, a.store, a.id);
      // Eigene Sperren nur, wo sie von denen der Speicherart abweichen
      const reserved = a.store === 'modBindings' && info.pauseOnlyCovers && !a.coversGame ? { reserved: reservedKeys(info, cfg, a.store, a) } : {};
      return { ...reserved, id: a.id, store: a.store, name: a.name, hint: a.description, mod: a.mod, section: a.section, layers: a.layers, group: a.layerName, groups: a.layerNames, inputs, defaults: defaultsOf(info, cfg, a), hold: holdOf(info, cfg, a, inputs), changed: changedOf(a, inputs), rebindable: a.rebindable && (known || a.store === 'modBindings'), allowStick: a.allowStick, required: a.required };
    }),
    reserved: Object.fromEntries(STORES.map(s => [s, reservedKeys(info, cfg, s)])),
    wheels: info.wheels.filter(w => w.editable).map(w => {
      const names = wheelNames(info, w);
      const entries = wheelEntries(cfg, w);
      const candidates = candidatesOf(info, w);
      return {
        id: w.id, name: w.name, situation: w.situation, mod: w.mod, pageSize: w.pageSize, maxEntries: w.maxEntries,
        entries: entries.filter(e => own(names, e)), hidden: entries.filter(e => !own(names, e)).length,
        defaults: w.defaults, changed: storedWheel(cfg, w) !== null && JSON.stringify(entries) !== JSON.stringify(w.defaults), candidates,
        names: Object.fromEntries([...new Set([...candidates, ...entries])].filter(e => own(names, e)).map(e => [e, names[e]]))
      };
    })
  };
}

// Icon einer Mod als Data-URL, nur kleine Bilder
function modIcon(mod) {
  const icon = typeof mod.icon === 'string' ? mod.icon : isObject(mod.icon) ? Object.entries(mod.icon).sort((a, b) => Number(a[0]) - Number(b[0]))[0]?.[1] : null;
  const file = icon && String(icon).replace(/^\.?\//, '');
  const data = file && peekZip(mod.path, [file])?.[file];
  return data && data.length < 120000 ? `data:image/png;base64,${data.toString('base64')}` : null;
}

// Alles für einen Spielordner. fallback: Mod liegt noch nicht im Ordner, gehört aber zum Modpack (für Anleitungen)
export function describeDpController(dir, { fallback = false, prepare } = {}) {
  const scan = scanMods(path.join(dir, 'mods'));
  if (!scan.dp && !fallback) return { missing: true, controlify: Boolean(scan.controlify) };
  const info = dropMissingMods(readInfo(dir, scan.dp), scan);
  const state = loadConfig(dir);
  let cfg = state.cfg;
  // Noch nie gespielt: So sehen die Tasten mit den Vorgaben des Modpacks aus
  if (!state.exists && prepare) { try { cfg = prepare(info, cfg, scan.dp) || cfg; } catch (err) { console.warn('[Controller] Vorgaben:', err.message); } }
  const result = { ...describe(info, cfg), controlify: Boolean(scan.controlify), broken: state.broken, icons: {} };
  const used = new Set(result.actions.map(a => a.mod));
  for (const mod of scan.mods) if (used.has(mod.name)) { const icon = modIcon(mod); if (icon) result.icons[mod.name] = icon; }
  return result;
}

// Ändern: lesen, prüfen, sicher speichern
function edit(dir, change) {
  const scan = scanMods(path.join(dir, 'mods'));
  if (!scan.dp) throw new ControllerError('Hier ist die Mod dPController nicht installiert.');
  const info = dropMissingMods(readInfo(dir, scan.dp), scan);
  const state = loadConfig(dir);
  const result = change(info, state.cfg, scan.dp);
  if (!result.cfg) return result;
  saveConfig(dir, { ...state, cfg: result.cfg });
  // Die neue Ansicht gleich mitgeben: Sperren, Standards und Nachbartasten hängen voneinander ab
  return { changed: result.changed, controller: { ...describe(info, result.cfg), broken: false } };
}
export function setControllerInputs(dir, change) {
  return edit(dir, (info, cfg) => {
    const result = changeInputs(info, cfg, change);
    return result.conflicts ? { needsConfirm: true, conflicts: result.conflicts } : result;
  });
}
export function setControllerWheel(dir, change) {
  return edit(dir, (info, cfg) => changeWheel(info, cfg, change));
}
export function setControllerLayout(dir, { layout, confirm }) {
  return edit(dir, (info, cfg, dp) => {
    if (!isLayout(info, dp, layout)) throw new ControllerError('Diese Belegung kennt die installierte Mod nicht.');
    if (hasOwnKeys(cfg) && !confirm && layoutOf(info, cfg) !== layout) return { needsConfirm: true };
    const next = structuredClone(cfg);
    switchLayout(info, next, layout);
    return { cfg: next };
  });
}
