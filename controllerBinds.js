// Controller-Belegung (Mod "Controlify").
// Standardwerte: assets/<mod>/controller/default_bind/default.json (Controlify 4; in 3.x hieß der Ordner "controllers").
// Geänderte Belegungen: config/controlify/profile-*.json unter input.bindings. Die Form hängt an der schema_version des Profils:
//   ab 15 (Controlify 4):  "controlify:jump": ["controlify:button/south"]   oder []   oder [{ "input": "...", "gesture": "long_press" }]
//   bis 14 (Controlify 3): "controlify:jump": { "button": "controlify:button/south" }   oder { "type": "empty" }
// Im Launcher steht eine Belegung als Text, siehe src/utils/padInput.js.

import fs from 'fs';
import path from 'path';
import { unzipSync, strFromU8 } from 'fflate';
import { modIcon } from './keybinds.js';
import { explainControllerAction, forcedName, germanName } from './controllerHelp.js';
import { EMPTY, LIST_SCHEMA, TOGGLE_PAIRS, TOGGLE_SCHEMA, entriesFromText, listifyBindings, padInputsOf, textFromValue, valueForProfile } from './src/utils/padInput.js';

const OTHER_MODS = { voicechat: 'Simple Voice Chat' };

// Aktionen, die es nur im Auswahlrad gibt (keine eigene Taste, also ohne Übersetzung bei den Belegungen)
const RADIAL_NAMES = {
  'controlify:debug_reload_chunks': 'Chunks neu laden',
  'controlify:debug_toggle_chunk_borders': 'Chunk-Grenzen ein/aus',
  'controlify:debug_toggle_advanced_tooltips': 'Erweiterte Tooltips ein/aus',
  'controlify:debug_toggle_entity_hitboxes': 'Hitboxen ein/aus',
  'controlify:debug_reload_resource_packs': 'Resourcepacks neu laden',
  'controlify:debug_clear_chat': 'Chat leeren',
  'controlify:debug_start_stop_profiling': 'Profiler starten/stoppen',
  'voicechat:ptt_toggle': 'Sprechen ein/aus',
  'voicechat:whisper_toggle': 'Flüstern ein/aus',
  'voicechat:mute_microphone': 'Mikrofon stummschalten'
};

// Was die Mods im Spiel wirklich anmelden, weicht von den Sprachdateien ab (geprüft an Controlify 3.5.3):
// Diese Texte und Standardwerte gibt es, eine Aktion dazu aber nicht
const NOT_REGISTERED = new Set(['controlify:gyro', 'controlify:vmouse_escape', 'controlify:clear_binding']);
// Aktionen ohne eigenen Belegungstext
const DEBUG_ACTIONS = Object.keys(RADIAL_NAMES).filter(id => id.startsWith('controlify:debug_'));
const VOICECHAT_EXTRA = { 'voicechat:whisper_hold': 'Flüstern (halten)', 'voicechat:whisper_toggle': 'Flüstern ein/aus' };
// Für diese Tasten hat Controlify eigene Aktionen, es legt sie nicht zusätzlich als Mod-Taste an
const COVERED_KEYS = new Set(['key.push_to_talk', 'key.whisper', 'key.mute_microphone']);

// Text der Belegung (siehe padInput.js) aus dem Wert in einer Datei: Liste (Controlify 4) oder Objekt (Controlify 3)
export const inputOf = textFromValue;

const json = (bytes) => { try { return JSON.parse(strFromU8(bytes).replace(/^﻿/, '')); } catch { return null; } };

export const profileFiles = (dir) => {
  const folder = path.join(dir, 'config', 'controlify');
  try { return fs.readdirSync(folder).filter(f => /^profile-\d+\.json$/.test(f)).sort().map(f => path.join(folder, f)); } catch { return []; }
};

function controllerType(dir) {
  try {
    const devices = Object.values(JSON.parse(fs.readFileSync(path.join(dir, 'config', 'controlify', 'controlify.json'), 'utf8')).devices || {});
    const type = devices.sort((a, b) => (b.last_seen || 0) - (a.last_seen || 0))[0]?.controller_type || '';
    if (/dualsense|dualshock|ps[345]/i.test(type)) return 'ps';
    if (/switch|joycon|pro_controller/i.test(type)) return 'switch';
    if (/steam.?deck/i.test(type)) return 'steamdeck';
    if (/steam/i.test(type)) return 'steamcontroller';
  } catch { /* Standard */ }
  return 'xbox';
}

function scanJar(bytes, out, modName, depth = 0) {
  const entries = unzipSync(bytes, { filter: f => f.name === 'fabric.mod.json' || /^assets\/[^/]+\/(lang\/(de_de|en_us)\.json|(controllers?\/)?default_bind\/default\.json|(controllers?\/)?radial_icons\.json)$/.test(f.name) || (depth < 2 && /^META-INF\/jars\/.+\.jar$/.test(f.name)) });
  const meta = entries['fabric.mod.json'] ? json(entries['fabric.mod.json']) : null;
  const name = meta?.name || modName;
  if (meta && depth === 0) { const icon = modIcon(bytes, meta); if (icon) out.icons[name] = icon; }
  for (const [file, data] of Object.entries(entries)) {
    if (file.endsWith('.jar')) { scanJar(data, out, name, depth + 1); continue; }
    if (file.endsWith('default_bind/default.json')) {
      Object.entries(json(data)?.defaults || {}).forEach(([id, value]) => { out.defaults[id] = inputOf(value); out.mods[id] ||= name; });
      continue;
    }
    // Aktionen mit Symbol fürs Auswahlrad (nur die darf Controlify ins Rad legen)
    if (file.endsWith('radial_icons.json')) {
      Object.keys(json(data) || {}).forEach(id => out.radial.add(id));
      continue;
    }
    const lang = file.endsWith('de_de.json') ? 'de' : file.endsWith('en_us.json') ? 'en' : null;
    if (!lang) continue;
    for (const [key, text] of Object.entries(json(data) || {})) {
      // controlify.action.<namensraum>.<aktion> (Controlify 4), früher controlify.binding.<namensraum>.<aktion>
      const m = key.match(/^controlify\.(?:action|binding)\.([a-z0-9_-]+)\.([a-z0-9_./-]+)$/);
      if (!m || typeof text !== 'string') continue;
      const desc = m[2].match(/^(.*)\.(desc|description|tooltip)$/);
      if (desc) {
        const target = `${m[1]}:${desc[1]}`;
        out.descs[target] ||= {};
        out.descs[target][lang] ||= text;
        continue;
      }
      const id = `${m[1]}:${m[2]}`;
      out.names[id] ||= {};
      out.names[id][lang] ||= text;
      out.mods[id] ||= name;
    }
  }
}

export function describeController(dir) {
  const modsDir = path.join(dir, 'mods');
  let jars = [];
  try { jars = fs.readdirSync(modsDir).filter(f => f.endsWith('.jar')); } catch { /* keine Mods */ }
  if (!jars.some(f => /^controlify/i.test(f))) return null;
  const out = { defaults: {}, names: {}, mods: {}, descs: {}, icons: {}, radial: new Set() };
  for (const jar of jars) {
    try { scanJar(fs.readFileSync(path.join(modsDir, jar)), out, jar.replace(/\.jar$/, '')); } catch { /* Jar überspringen */ }
  }
  const profiles = profileFiles(dir);
  let custom = {};
  let radialActions = null;
  try {
    const input = JSON.parse(fs.readFileSync(profiles[0], 'utf8')).input || {};
    custom = Object.fromEntries(Object.entries(input.bindings || {}).map(([id, value]) => [id, inputOf(value)]));
    if (Array.isArray(input.radial_menu?.actions)) radialActions = input.radial_menu.actions.filter(a => typeof a === 'string');
  } catch { /* noch kein Profil */ }
  // Die Texte für Simple Voice Chat bringt Controlify selbst mit, auch wenn die Mod fehlt
  const voicechat = jars.some(f => /^voicechat/i.test(f));
  const exists = (id) => !NOT_REGISTERED.has(id) && !id.endsWith(':category') && (voicechat || !id.startsWith('voicechat:'));
  for (const id of DEBUG_ACTIONS) { out.names[id] ||= { de: RADIAL_NAMES[id] }; }
  if (voicechat) for (const [id, de] of Object.entries(VOICECHAT_EXTRA)) { out.names[id] ||= { de }; out.mods[id] ||= 'Simple Voice Chat'; }
  const ids = [...new Set([...Object.keys(out.defaults), ...Object.keys(out.names), ...Object.keys(custom)])].filter(exists);
  const actions = ids.map(id => {
    const value = custom[id] ?? out.defaults[id];
    const help = explainControllerAction(id);
    const namespace = id.split(':')[0];
    const mod = namespace === 'controlify' ? 'Controlify' : OTHER_MODS[namespace] || out.mods[id] || namespace;
    return {
      id,
      mod,
      hint: help?.hint || out.descs[id]?.de || out.descs[id]?.en || '',
      name: forcedName(id) || out.names[id]?.de || germanName(id) || out.names[id]?.en || id.split(/[:/]/).pop().replace(/_/g, ' '),
      // Controlify selbst nach Zweck sortiert, andere Mods nach ihrem Namen
      group: help ? help.section : mod,
      // null: Die Mod legt ihren Standard erst im Spiel fest. Controlifys eigene Aktionen ohne Standard sind frei.
      input: value ?? (['controlify', 'voicechat'].includes(namespace) ? EMPTY : null),
      // Controlify schreibt auch unveränderte Belegungen ins Profil: geändert ist nur, was vom Standard abweicht
      changed: id in custom && custom[id] !== out.defaults[id]
    };
  });
  const used = new Set(actions.map(a => a.mod));
  // Auswahlrad: Liste in Spielreihenfolge, Controlify teilt sie in Seiten zu je RADIAL_PAGE_SIZE
  const radial = {
    actions: radialActions,
    // Fahrzeug-Aktionen und die Karte melden sich im Code fürs Rad an, ohne Eintrag in radial_icons.json
    candidates: [...new Set([...out.radial, ...ids.filter(id => id.startsWith('automobility:') || id === 'journeymap:radial_menu_open_map'), ...(radialActions || [])])].filter(exists),
    names: {},
    mods: {}
  };
  for (const id of radial.candidates) {
    const known = actions.find(a => a.id === id);
    const namespace = id.split(':')[0];
    radial.mods[id] = known?.mod || (namespace === 'controlify' ? 'Controlify' : OTHER_MODS[namespace] || namespace);
    if (known && known.name !== id.split(/[:/]/).pop().replace(/_/g, ' ') && !RADIAL_NAMES[id]) continue;
    radial.names[id] = RADIAL_NAMES[id] || out.names[id]?.de || out.names[id]?.en || id.split(/[:/]/).pop().replace(/_/g, ' ');
  }
  return { platform: controllerType(dir), hasProfile: profiles.length > 0, actions, radial, icons: Object.fromEntries(Object.entries(out.icons).filter(([name]) => used.has(name))) };
}

// Für jede Tastatur-Taste einer Mod legt Controlify zusätzlich eine eigene Aktion an
// ("controlify_modded:<Tastenname>"), ohne Standardbelegung und auch fürs Auswahlrad.
export function addModdedBindings(controller, bindings) {
  for (const b of bindings) {
    // "Andere": ohne Text in einer Mod, meist Reste entfernter Mods in options.txt
    if (b.group === 'Minecraft' || b.group === 'Andere' || COVERED_KEYS.has(b.id)) continue;
    const id = `controlify_modded:${String(b.id).toLowerCase().replace(/[^a-z0-9/._-]/g, '_').trim()}`;
    const known = controller.actions.find(a => a.id === id);
    const action = { id, mod: b.group, group: b.group, name: b.name, hint: 'Löst die Tastatur-Taste dieser Mod aus.', input: known?.input || EMPTY, changed: Boolean(known?.changed) };
    if (known) Object.assign(known, action);
    else controller.actions.push(action);
    if (!controller.radial.candidates.includes(id)) controller.radial.candidates.push(id);
    controller.radial.names[id] = b.name;
    controller.radial.mods[id] = b.group;
  }
  return controller;
}

// Standard-Auswahlrad von Controlify 4.1 (default_config.json), 19 Aktionen
export const DEFAULT_RADIAL = [
  'controlify:toggle_hud_visibility', 'controlify:change_perspective', 'controlify:drop_stack', 'controlify:open_chat', 'controlify:swap_hands', 'controlify:pick_block',
  'controlify:take_screenshot', 'controlify:show_player_list', 'controlify:toggle_debug_menu', 'controlify:toggle_debug_menu_fps', 'controlify:toggle_debug_menu_net',
  'controlify:toggle_debug_menu_prof', 'controlify:debug_reload_chunks', 'controlify:debug_toggle_chunk_borders', 'controlify:debug_toggle_advanced_tooltips',
  'controlify:debug_toggle_entity_hitboxes', 'controlify:debug_reload_resource_packs', 'controlify:debug_clear_chat', 'controlify:debug_start_stop_profiling'
];

const readProfile = (file) => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const isMap = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const schemaOf = (profile) => (Number.isInteger(profile?.schema_version) ? profile.schema_version : null);
const hasBindings = (profile) => isMap(profile?.input?.bindings) && Object.keys(profile.input.bindings).length > 0;
const hasObjects = (bindings) => Object.values(bindings || {}).some(v => !Array.isArray(v));

function saveProfile(file, profile) {
  if (!fs.existsSync(`${file}.dp-backup`)) fs.copyFileSync(file, `${file}.dp-backup`);
  fs.writeFileSync(file, JSON.stringify(profile, null, 2));
}

// Controlify 4.1 kennt Halten (sprint/sneak) und Umschalten (toggle_sprint/toggle_sneak) getrennt. Liegen beide auf derselben Taste,
// löst die Taste beides aus. Controlifys eigene Umstellung (ToggleActionsFix) lässt bei alten Profilen die Halten-Taste stehen und
// leert das Umschalten. Wir tun dasselbe, aber nur wenn es wirklich kollidiert; sonst bleibt der Standard des Umschaltens.
// holds: Aktionen, deren Halten-Belegung gerade gesetzt wurde. keep: Umschalt-Aktionen, die nicht angefasst werden dürfen.
function resolveToggleConflicts(bindings, holds, keep = new Set()) {
  for (const pair of TOGGLE_PAIRS) {
    if (!holds.has(pair.hold) || keep.has(pair.toggle)) continue;
    const holdInputs = padInputsOf(textFromValue(bindings[pair.hold]));
    if (!holdInputs.length) continue;
    const toggleInputs = pair.toggle in bindings ? padInputsOf(textFromValue(bindings[pair.toggle])) : [pair.toggleDefault];
    if (toggleInputs.some(i => holdInputs.includes(i))) bindings[pair.toggle] = [];
  }
}

// Setzt Belegungen in allen Profilen des Spielordners. changes: { aktion: Text }, Text wie in padInput.js.
// Wirft bei ungültigen Werten, bevor irgendetwas geschrieben wird. Gibt zurück, was wirklich geschrieben wurde:
//   { files, written: [id], skipped: [{ id, reason }] }   reason: 'form' (Profil ist zu alt für Gesten/Mehrfachbelegung) oder 'schema'
// keepToggles: Umschalt-Aktionen mit eigener Vorgabe; nur wenn gesetzt, werden Doppelbelegungen Halten/Umschalten aufgelöst.
export function writeControllerBindings(dir, changes, { keepToggles } = {}) {
  const parsed = Object.entries(changes).map(([id, text]) => [id, entriesFromText(text)]);
  const files = profileFiles(dir);
  const written = new Set();
  const reasons = {};
  for (const file of files) {
    const profile = readProfile(file);
    const schema = schemaOf(profile);
    if (schema === null) { parsed.forEach(([id]) => { reasons[id] ||= 'schema'; }); continue; }
    profile.input ||= {};
    let bindings = isMap(profile.input.bindings) ? profile.input.bindings : {};
    // Alte Objekte in einem Listen-Profil würden Controlify das ganze Profil zurücksetzen lassen
    if (schema >= LIST_SCHEMA) bindings = listifyBindings(bindings).bindings;
    const holds = new Set();
    for (const [id, entries] of parsed) {
      const value = valueForProfile(entries, schema);
      if (value === null) { reasons[id] ||= 'form'; continue; }
      bindings[id] = value;
      written.add(id);
      holds.add(id);
    }
    if (keepToggles && schema >= TOGGLE_SCHEMA) resolveToggleConflicts(bindings, holds, keepToggles);
    profile.input.bindings = bindings;
    saveProfile(file, profile);
  }
  return { files: files.length, written: [...written], skipped: parsed.map(([id]) => id).filter(id => !written.has(id)).map(id => ({ id, reason: reasons[id] || 'form' })) };
}

// Verständlicher Text, falls beim direkten Ändern nichts geschrieben werden konnte
export function skippedText(result) {
  const first = result.skipped[0];
  if (!first) return '';
  return first.reason === 'schema'
    ? 'Das Controlify-Profil hat ein unbekanntes Format. Starte das Spiel einmal, damit Controlify es erneuert.'
    : 'Diese Belegung (Geste, mehrere Tasten oder Tastenkombination) kann nur das neue Controlify 4 speichern. Dein Profil ist noch im alten Format: Starte das Spiel einmal mit Controlify 4, danach geht es.';
}

export const RADIAL_PAGE_SIZE = 8;
const ACTION_RE = /^[a-z0-9_.-]+:[a-z0-9_./-]+$/;

// Ersetzt die Aktionen im Auswahlrad (in allen Profilen)
export function writeRadialActions(dir, actions) {
  const list = [...new Set((Array.isArray(actions) ? actions : []).map(String))];
  if (list.some(id => !ACTION_RE.test(id))) throw new Error('Unbekannte Aktion fürs Auswahlrad.');
  const files = profileFiles(dir);
  for (const file of files) {
    const profile = readProfile(file);
    profile.input ||= {};
    profile.input.radial_menu ||= {};
    profile.input.radial_menu.actions = list;
    // Alte Objekte in einem Listen-Profil würden Controlify das ganze Profil zurücksetzen lassen
    if (schemaOf(profile) >= LIST_SCHEMA && isMap(profile.input.bindings) && hasObjects(profile.input.bindings)) profile.input.bindings = listifyBindings(profile.input.bindings).bindings;
    saveProfile(file, profile);
  }
  return files.length;
}

// ─── Reparatur ──────────────────────────────────────────────────────────────
// Frühere Versionen des Launchers haben in Profile von Controlify 4 alte Objekte geschrieben. Controlify meldet dann
// "Failed to decode profile config", legt das Profil als profile-N.json.backup ab und beginnt mit dem Standard (ohne input.bindings).
// Hier holen wir Belegungen und Auswahlrad aus dieser Sicherung zurück. Nur aufrufen, wenn das Spiel nicht läuft.
const REPAIR_STATE = '.dp-controller-repair.json';


// Standard-Profil von Controlify (default_config.json im Mod-Jar des Spielordners), null wenn nicht lesbar
function controlifyDefaults(dir) {
  try {
    const jar = fs.readdirSync(path.join(dir, 'mods')).find(f => /^controlify.*\.jar$/i.test(f));
    if (!jar) return null;
    const entries = unzipSync(fs.readFileSync(path.join(dir, 'mods', jar)), { filter: f => f.name === 'assets/controlify/controller/default_config.json' });
    const data = entries['assets/controlify/controller/default_config.json'];
    return data ? json(data) : null;
  } catch { return null; }
}

// Sicherung als Grundlage, Werte des aktuellen Profils nur dort, wo sie vom Standard abweichen (oder in der Sicherung fehlen)
function mergeRestore(backup, current, defaults) {
  if (!isMap(backup) || !isMap(current)) return current === undefined ? backup : current;
  const out = { ...backup };
  for (const [key, cur] of Object.entries(current)) {
    if (!(key in backup)) { out[key] = cur; continue; }
    const base = backup[key];
    const def = defaults?.[key];
    if (isMap(base) && isMap(cur)) out[key] = mergeRestore(base, cur, isMap(def) ? def : null);
    else if (defaults && def !== undefined && JSON.stringify(cur) !== JSON.stringify(def)) out[key] = cur;
  }
  return out;
}

function repairProfile(dir, file, state, log) {
  const backupFile = `${file}.backup`;
  let profile;
  try { profile = readProfile(file); } catch { return false; }
  const schema = schemaOf(profile);
  if (schema === null || schema < LIST_SCHEMA) return false;
  let changed = false;

  if (!hasBindings(profile) && fs.existsSync(backupFile)) {
    const stat = fs.statSync(backupFile);
    const stamp = `${stat.size}-${Math.round(stat.mtimeMs)}`;
    let backup = null;
    try { backup = readProfile(backupFile); } catch { /* unlesbar */ }
    const old = backup?.input?.bindings;
    // Von uns verursacht: Listen-Profil mit alten Objekten
    if (state[path.basename(backupFile)] !== stamp && schemaOf(backup) >= LIST_SCHEMA && isMap(old) && hasObjects(old)) {
      const copy = `${file}.dp-vor-reparatur`;
      fs.copyFileSync(file, fs.existsSync(copy) ? `${copy}-${Date.now()}` : copy);
      const { bindings } = listifyBindings(old);
      resolveToggleConflicts(bindings, new Set(Object.keys(old).filter(id => !Array.isArray(old[id]))));
      // Das ganze Profil kommt aus der Sicherung. Was im aktuellen Profil nachweislich vom Standard abweicht
      // (also nach dem Zurücksetzen geändert wurde), bleibt. Ist der Standard nicht bestimmbar, gilt die Sicherung.
      const restored = mergeRestore(backup, profile, controlifyDefaults(dir));
      restored.schema_version = profile.schema_version;
      restored.input ||= {};
      restored.input.bindings = bindings;
      profile = restored;
      state[path.basename(backupFile)] = stamp;
      log.push(`${path.basename(file)}: Belegungen aus der Sicherung wiederhergestellt`);
      changed = true;
    }
  }

  // Das Profil selbst enthält alte Objekte
  if (isMap(profile.input?.bindings) && hasObjects(profile.input.bindings)) {
    const converted = new Set(Object.keys(profile.input.bindings).filter(id => !Array.isArray(profile.input.bindings[id])));
    profile.input.bindings = listifyBindings(profile.input.bindings).bindings;
    resolveToggleConflicts(profile.input.bindings, converted);
    log.push(`${path.basename(file)}: alte Belegungen in das neue Format umgewandelt`);
    changed = true;
  }
  if (changed) saveProfile(file, profile);
  return changed;
}

export function repairControllerProfiles(dir) {
  const log = [];
  try {
    const files = profileFiles(dir);
    if (!files.length) return log;
    const stateFile = path.join(dir, REPAIR_STATE);
    let state = {};
    try { state = JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch { /* noch nichts gemerkt */ }
    const before = JSON.stringify(state);
    for (const file of files) {
      try { repairProfile(dir, file, state, log); } catch (err) { console.warn('[Controller] Reparatur:', path.basename(file), err.message); }
    }
    if (JSON.stringify(state) !== before) fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));
  } catch (err) { console.warn('[Controller] Reparatur:', err.message); }
  log.forEach(line => console.log('[Controller]', line));
  return log;
}


