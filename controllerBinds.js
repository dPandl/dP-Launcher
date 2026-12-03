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
    if (/steam/i.test(type)) return 'steamdeck';
  } catch { /* Standard */ }
  return 'xbox';
}

function scanJar(bytes, out, modName, depth = 0) {
  const entries = unzipSync(bytes, { filter: f => f.name === 'fabric.mod.json' || /^assets\/[^/]+\/(lang\/(de_de|en_us)\.json|controllers\/default_bind\/default\.json)$/.test(f.name) || (depth < 2 && /^META-INF\/jars\/.+\.jar$/.test(f.name)) });
  const meta = entries['fabric.mod.json'] ? json(entries['fabric.mod.json']) : null;
  const name = meta?.name || modName;
  if (meta && depth === 0) { const icon = modIcon(bytes, meta); if (icon) out.icons[name] = icon; }
  for (const [file, data] of Object.entries(entries)) {
    if (file.endsWith('.jar')) { scanJar(data, out, name, depth + 1); continue; }
    if (file.endsWith('default_bind/default.json')) {
      Object.entries(json(data)?.defaults || {}).forEach(([id, value]) => { out.defaults[id] = value; out.mods[id] ||= name; });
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
  const out = { defaults: {}, names: {}, mods: {}, descs: {}, icons: {} };
  for (const jar of jars) {
    try { scanJar(fs.readFileSync(path.join(modsDir, jar)), out, jar.replace(/\.jar$/, '')); } catch { /* Jar überspringen */ }
  }
  const profiles = profileFiles(dir);
  let custom = {};
  try { custom = JSON.parse(fs.readFileSync(profiles[0], 'utf8')).input?.bindings || {}; } catch { /* noch kein Profil */ }
  const ids = [...new Set([...Object.keys(out.defaults), ...Object.keys(out.names), ...Object.keys(custom)])];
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
      // null: Die Mod legt ihren Standard erst im Spiel fest
      input: value ? inputOf(value) : null,
      changed: Boolean(custom[id])
    };
  });
  const used = new Set(actions.map(a => a.mod));
  return { platform: controllerType(dir), hasProfile: profiles.length > 0, actions, icons: Object.fromEntries(Object.entries(out.icons).filter(([name]) => used.has(name))) };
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
