// Tastenbelegungen eines Spielordners: stehen für Minecraft und die Mods in options.txt ("key_<Aktion>:<Taste>").
// Die lesbaren Namen kommen aus den Sprachdateien der Mods und von Minecraft selbst.

import fs from 'fs';
import path from 'path';
import { unzipSync, strFromU8 } from 'fflate';

const LINE = /^key_([^:]+):([^:\r\n]+)(:[^\r\n]*)?$/;

export function readBindings(optionsText) {
  const list = [];
  for (const line of String(optionsText).split(/\r?\n/)) {
    const m = line.match(LINE);
    if (m) list.push({ id: m[1], key: m[2] });
  }
  return list;
}

// Ersetzt nur die Taste der genannten Aktionen, alles andere bleibt Zeichen für Zeichen gleich
export function writeBindings(optionsText, changes) {
  const eol = optionsText.includes('\r\n') ? '\r\n' : '\n';
  return optionsText.split(/\r?\n/).map(line => {
    const m = line.match(LINE);
    if (!m || !Object.prototype.hasOwnProperty.call(changes, m[1])) return line;
    const key = String(changes[m[1]]);
    if (!/^key\.(keyboard|mouse)\.[a-z0-9.]+$|^scancode\.\d+$/.test(key)) throw new Error(`Unbekannte Taste: ${key}`);
    return `key_${m[1]}:${key}${m[3] || ''}`;
  }).join(eol);
}

function parseLang(bytes) {
  try { return JSON.parse(strFromU8(bytes).replace(/^﻿/, '')); } catch { return {}; }
}

// Icon einer Mod (aus fabric.mod.json) als Data-URL, nur kleine Bilder
export function modIcon(bytes, meta) {
  const icon = typeof meta?.icon === 'string' ? meta.icon : meta?.icon && Object.entries(meta.icon).sort((a, b) => Number(a[0]) - Number(b[0]))[0]?.[1];
  if (!icon) return null;
  const file = String(icon).replace(/^\.?\//, '');
  try {
    const data = unzipSync(bytes, { filter: f => f.name === file && f.originalSize < 120000 })[file];
    return data ? `data:image/png;base64,${Buffer.from(data).toString('base64')}` : null;
  } catch {
    return null;
  }
}

// Sammelt die Übersetzungen der gesuchten Schlüssel aus Jar-Dateien (auch eingebetteten)
function collectFromJar(bytes, wanted, out, modName, icons, depth = 0) {
  const entries = unzipSync(bytes, { filter: f => /^assets\/[^/]+\/lang\/(de_de|en_us)\.json$/.test(f.name) || f.name === 'fabric.mod.json' || (depth < 2 && /^META-INF\/jars\/.+\.jar$/.test(f.name)) });
  let name = modName;
  if (entries['fabric.mod.json']) {
    const meta = parseLang(entries['fabric.mod.json']);
    name = meta.name || modName;
    if (depth === 0) { const icon = modIcon(bytes, meta); if (icon) icons[name] = icon; }
  }
  for (const [file, data] of Object.entries(entries)) {
    if (file.endsWith('.jar')) { collectFromJar(data, wanted, out, name, icons, depth + 1); continue; }
    const lang = file.endsWith('de_de.json') ? 'de' : file.endsWith('en_us.json') ? 'en' : null;
    if (!lang) continue;
    const texts = parseLang(data);
    for (const key of wanted) {
      if (typeof texts[key] !== 'string') continue;
      out[key] ||= { mod: name };
      out[key][lang] ||= texts[key];
    }
  }
}

// Deutsche Texte von Minecraft liegen nicht in der Jar, sondern in den Assets (Index -> objects/<Hash>)
function vanillaGerman(gameDir) {
  try {
    const indexDir = path.join(gameDir, 'assets', 'indexes');
    const indexes = fs.readdirSync(indexDir).filter(f => f.endsWith('.json'))
      .map(f => ({ f, t: fs.statSync(path.join(indexDir, f)).mtimeMs })).sort((a, b) => b.t - a.t);
    for (const { f } of indexes) {
      const hash = JSON.parse(fs.readFileSync(path.join(indexDir, f), 'utf8')).objects?.['minecraft/lang/de_de.json']?.hash;
      const file = hash && path.join(gameDir, 'assets', 'objects', hash.slice(0, 2), hash);
      if (file && fs.existsSync(file)) return parseLang(fs.readFileSync(file));
    }
  } catch { /* dann eben ohne */ }
  return {};
}

// Notlösung, wenn es keine Übersetzung gibt: "key.zoomify.zoom" -> "Zoom"
const fallbackName = (id) => {
  const last = String(id).split(/[.:]/).filter(Boolean).pop() || id;
  const words = last.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
};

// In welchem Zusammenhang eine Aktion gilt. Fabric speichert das nirgends, deshalb Regeln nach dem Namen.
// Nur Aktionen im selben Bereich können sich wirklich in die Quere kommen.
export function contextOf(id) {
  const s = String(id).toLowerCase();
  if (s.startsWith('momentum:') || /automobil|vehicle|momentum/.test(s)) return 'vehicle';
  if (/^key\.debug\./.test(s) && !/\.(modifier|overlay)$/.test(s)) return 'f3';
  if (/spectator/.test(s)) return 'spectator';
  if (/fullscreen[._]/.test(s) && /map|xaero|frontier/.test(s)) return 'map';
  if (/ponder|toolbaractivator|(^|[._])(jei|rei|emi)([._]|$)|recipe|inventorymanagement|(container|screen|gui|inventory)[._]/.test(s)) return 'menu';
  return 'game';
}

// Fahrtasten von Momentum (steckt auch in dPAutomobility): eigene Config mit GLFW-Tastennummern
const MOMENTUM_NAMES = { driftKey: 'Driften', brakeKey: 'Bremsen' };
const GLFW = {
  32: 'space', 39: 'apostrophe', 44: 'comma', 45: 'minus', 46: 'period', 47: 'slash', 59: 'semicolon', 61: 'equal', 91: 'left.bracket', 92: 'backslash', 93: 'right.bracket', 96: 'grave.accent', 162: 'world.2',
  257: 'enter', 258: 'tab', 259: 'backspace', 260: 'insert', 261: 'delete', 262: 'right', 263: 'left', 264: 'down', 265: 'up', 266: 'page.up', 267: 'page.down', 268: 'home', 269: 'end', 280: 'caps.lock',
  340: 'left.shift', 341: 'left.control', 342: 'left.alt', 344: 'right.shift', 345: 'right.control', 346: 'right.alt'
};
for (let c = 65; c <= 90; c++) GLFW[c] = String.fromCharCode(c + 32);
for (let c = 48; c <= 57; c++) GLFW[c] = String.fromCharCode(c);
for (let n = 1; n <= 12; n++) GLFW[289 + n] = `f${n}`;
for (let n = 0; n <= 9; n++) GLFW[320 + n] = `keypad.${n}`;

export const momentumFile = (dir) => path.join(dir, 'config', 'momentum.json');

function momentumBindings(dir, jars) {
  if (!jars.some(j => /automobility|momentum/i.test(j))) return [];
  let text;
  try { text = fs.readFileSync(momentumFile(dir), 'utf8'); } catch { return []; }
  return Object.entries(MOMENTUM_NAMES).flatMap(([field, name]) => {
    const m = text.match(new RegExp(`"${field}"\\s*:\\s*(-?\\d+)`));
    if (!m) return [];
    const key = GLFW[m[1]] ? `key.keyboard.${GLFW[m[1]]}` : 'key.keyboard.unknown';
    return [{ id: `momentum:${field}`, key, name, group: 'Fahren (Momentum)', context: 'vehicle' }];
  });
}

export function writeMomentumKey(text, id, key) {
  const field = String(id).replace(/^momentum:/, '');
  if (!MOMENTUM_NAMES[field]) throw new Error('Unbekannte Fahrtaste.');
  const name = String(key).replace(/^key\.keyboard\./, '');
  const code = key === 'key.keyboard.unknown' ? -1 : Number(Object.keys(GLFW).find(c => GLFW[c] === name) ?? NaN);
  if (!Number.isFinite(code)) throw new Error('Diese Taste kann die Fahrsteuerung nicht verwenden.');
  const re = new RegExp(`("${field}"\\s*:\\s*)-?\\d+`);
  if (!re.test(text)) throw new Error('Die Fahrtaste steht nicht in momentum.json.');
  return text.replace(re, `$1${code}`);
}

export function describeBindings({ optionsFile, modsDir, gameDir }) {
  if (!fs.existsSync(optionsFile)) return { error: 'Hier gibt es noch keine Tastenbelegung. Starte das Spiel einmal, dann legt Minecraft sie an.' };
  const bindings = readBindings(fs.readFileSync(optionsFile, 'utf8'));
  const wanted = bindings.map(b => b.id);
  const found = {};
  const icons = {};
  let jars = [];
  try { jars = fs.readdirSync(modsDir).filter(f => f.endsWith('.jar')); } catch { /* keine Mods */ }
  for (const jar of jars) {
    try { collectFromJar(fs.readFileSync(path.join(modsDir, jar)), wanted, found, jar.replace(/\.jar$/, ''), icons); } catch { /* Jar überspringen */ }
  }
  const german = vanillaGerman(gameDir);
  const list = bindings.map(b => {
      const hit = found[b.id];
      const vanilla = german[b.id];
      return {
        ...b,
        context: contextOf(b.id),
        name: vanilla || hit?.de || hit?.en || fallbackName(b.id),
        group: vanilla ? 'Minecraft' : hit?.mod || (/^key\.(attack|use|forward|left|back|right|jump|sneak|sprint|drop|inventory|chat|hotbar)/.test(b.id) ? 'Minecraft' : 'Andere')
      };
    });
  const used = new Set(list.map(b => b.group));
  return {
    bindings: [...list, ...momentumBindings(path.dirname(optionsFile), jars)],
    icons: Object.fromEntries(Object.entries(icons).filter(([name]) => used.has(name)))
  };
}
