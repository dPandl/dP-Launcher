// Controller-Belegung (Mod "Controlify").
// Standardwerte: assets/<mod>/controllers/default_bind/*.json in den Mod-Dateien.
// Geänderte Belegungen: config/controlify/profile-*.json unter input.bindings, z. B.
//   "controlify:jump": { "button": "controlify:button/south" }   oder { "type": "empty" }

import fs from 'fs';
import path from 'path';
import { unzipSync, strFromU8 } from 'fflate';
import { modIcon } from './keybinds.js';
import { explainControllerAction, germanName } from './controllerHelp.js';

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

const EMPTY = 'empty';
const INPUT_RE = /^controlify:(button|axis)\/[a-z0-9_]+$/;

export const inputOf = (value) => value?.button || value?.axis || value?.hat || EMPTY;
export function valueOf(input) {
  if (input === EMPTY) return { type: EMPTY };
  if (!INPUT_RE.test(input)) throw new Error(`Unbekannte Controller-Taste: ${input}`);
  return input.includes(':axis/') ? { axis: input } : { button: input };
}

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
  const entries = unzipSync(bytes, { filter: f => f.name === 'fabric.mod.json' || /^assets\/[^/]+\/(lang\/(de_de|en_us)\.json|controllers\/default_bind\/default\.json|radial_icons\.json)$/.test(f.name) || (depth < 2 && /^META-INF\/jars\/.+\.jar$/.test(f.name)) });
  const meta = entries['fabric.mod.json'] ? json(entries['fabric.mod.json']) : null;
  const name = meta?.name || modName;
  if (meta && depth === 0) { const icon = modIcon(bytes, meta); if (icon) out.icons[name] = icon; }
  for (const [file, data] of Object.entries(entries)) {
    if (file.endsWith('.jar')) { scanJar(data, out, name, depth + 1); continue; }
    if (file.endsWith('default_bind/default.json')) {
      Object.entries(json(data)?.defaults || {}).forEach(([id, value]) => { out.defaults[id] = value; out.mods[id] ||= name; });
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
      // controlify.binding.<namensraum>.<aktion>
      const m = key.match(/^controlify\.binding\.([a-z0-9_-]+)\.([a-z0-9_./-]+)$/);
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
    custom = input.bindings || {};
    if (Array.isArray(input.radial_menu?.actions)) radialActions = input.radial_menu.actions.filter(a => typeof a === 'string');
  } catch { /* noch kein Profil */ }
  // Die Texte für Simple Voice Chat bringt Controlify selbst mit, auch wenn die Mod fehlt
  const voicechat = jars.some(f => /^voicechat/i.test(f));
  const exists = (id) => !NOT_REGISTERED.has(id) && !id.endsWith(':category') && (voicechat || !id.startsWith('voicechat:'));
  for (const id of DEBUG_ACTIONS) { out.names[id] ||= { de: RADIAL_NAMES[id] }; }
  if (voicechat) for (const [id, de] of Object.entries(VOICECHAT_EXTRA)) { out.names[id] ||= { de }; out.mods[id] ||= 'Simple Voice Chat'; }
  const ids = [...new Set([...Object.keys(out.defaults), ...Object.keys(out.names), ...Object.keys(custom)])].filter(exists);
  const actions = ids.map(id => {
    const value = custom[id] || out.defaults[id];
    const help = explainControllerAction(id);
    const namespace = id.split(':')[0];
    const mod = namespace === 'controlify' ? 'Controlify' : OTHER_MODS[namespace] || out.mods[id] || namespace;
    return {
      id,
      mod,
      hint: help?.hint || out.descs[id]?.de || out.descs[id]?.en || '',
      name: out.names[id]?.de || germanName(id) || out.names[id]?.en || id.split(/[:/]/).pop().replace(/_/g, ' '),
      // Controlify selbst nach Zweck sortiert, andere Mods nach ihrem Namen
      group: help ? help.section : mod,
      // null: Die Mod legt ihren Standard erst im Spiel fest. Controlifys eigene Aktionen ohne Standard sind frei.
      input: value ? inputOf(value) : ['controlify', 'voicechat'].includes(namespace) ? EMPTY : null,
      changed: Boolean(custom[id])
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

// Setzt Belegungen in allen Profilen des Spielordners
export function writeControllerBindings(dir, changes) {
  const files = profileFiles(dir);
  if (!files.length) return 0;
  for (const file of files) {
    const profile = JSON.parse(fs.readFileSync(file, 'utf8'));
    profile.input ||= {};
    profile.input.bindings ||= {};
    for (const [id, input] of Object.entries(changes)) profile.input.bindings[id] = valueOf(input);
    if (!fs.existsSync(`${file}.dp-backup`)) fs.copyFileSync(file, `${file}.dp-backup`);
    fs.writeFileSync(file, JSON.stringify(profile, null, 2));
  }
  return files.length;
}

export const RADIAL_PAGE_SIZE = 8;
const ACTION_RE = /^[a-z0-9_.-]+:[a-z0-9_./-]+$/;

// Ersetzt die Aktionen im Auswahlrad (in allen Profilen)
export function writeRadialActions(dir, actions) {
  const list = [...new Set((Array.isArray(actions) ? actions : []).map(String))];
  if (list.some(id => !ACTION_RE.test(id))) throw new Error('Unbekannte Aktion fürs Auswahlrad.');
  const files = profileFiles(dir);
  for (const file of files) {
    const profile = JSON.parse(fs.readFileSync(file, 'utf8'));
    profile.input ||= {};
    profile.input.radial_menu ||= {};
    profile.input.radial_menu.actions = list;
    if (!fs.existsSync(`${file}.dp-backup`)) fs.copyFileSync(file, `${file}.dp-backup`);
    fs.writeFileSync(file, JSON.stringify(profile, null, 2));
  }
  return files.length;
}
