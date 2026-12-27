// Tasten-Vorgaben des Modpacks beim Spieler anwenden. Geändert werden nur die betroffenen Belegungen.
//
// manifest.controls = {
//   optionsVersion: "4440",                       // "version:" aus der options.txt des Admins
//   keys:       { "<aktion>": { value, force } }, // Tastatur/Maus (options.txt)
//   dpcontroller: {                               // Controller-Mod dPController, siehe dpController.js
//     layout:      { preset: { value: "MODERN", force } },            // fertige Belegung
//     bindings:    { "<aktion>": { value: "SOUTH,WEST", force, layout } },  // "" = keine Taste
//     flyBindings: wie bindings                   // layout: gehört zu dieser fertigen Belegung
//     modBindings: { "mod:<Mod>:<Name>": { value, force } },
//     wheels:      { main: { value: ["key.chat", ...], force } }
//   }
// }
// Frühere Schlüssel "controller" und "radial" (Controlify) werden nicht mehr gelesen.
// force: bei jedem Start setzen. Sonst nur einmal; danach gehört die Taste dem Spieler.
// Was schon gesetzt wurde, merkt sich .dp-controls.json im Spielordner. Die Datei von dPController darf der
// Launcher selbst anlegen, darum gelten die Vorgaben bei neuen Spielern schon beim ersten Start.

import fs from 'fs';
import path from 'path';
import { readBindings, writeBindings } from './keybinds.js';
import { ID_RE, findAction, hasOwnKeys, inputsOf, isLayout, layoutKnown, layoutOf, loadConfig, lostRequired, mergeEntries, putInputs, putWheel, readInfo, reservedKeys, saveConfig, scanMods, storedWheel, switchLayout, wheelEntries } from './dpController.js';
import { STICKS, strictInputs } from './src/utils/padInput.js';

const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

// Merker in .dp-controls.json ("k:" gehört der Tastatur; "c:" und "r:" waren Controlify und bleiben unbenutzt liegen)
const PREFIX = { layout: 'dl:', bindings: 'db:', flyBindings: 'df:', modBindings: 'dm:', wheels: 'dw:' };

// Vorgaben auf cfg anwenden, ohne etwas zu speichern. Ergebnis: neues cfg und die neuen Merker.
export function preparePad(info, before, pad, done, dpMod) {
  let cfg = structuredClone(before);
  done = { ...done };
  let count = 0;
  const due = (area) => Object.entries(isObject(pad[area]) ? pad[area] : {}).filter(([id, p]) => isObject(p) && ID_RE.test(id) && (p.force === true || !(PREFIX[area] + id in done)));
  const mark = (area, id, value) => { done[PREFIX[area] + id] = value; count++; };

  // 1. Fertige Belegung. Umschalten leert die eigenen Tasten, darum nur wenn wirklich eine andere gewählt ist.
  for (const [id, p] of due('layout')) {
    if (id !== 'preset' || !isLayout(info, dpMod, p.value)) continue;
    // Wer schon eigene Tasten hat, behält sie; eine einmalige Vorgabe ist damit erledigt
    if ((p.force === true || !hasOwnKeys(cfg)) && switchLayout(info, cfg, p.value)) {
      // Die Einzeltasten sind jetzt leer, also dürfen die einmaligen Vorgaben dafür noch einmal kommen
      Object.keys(done).filter(k => k.startsWith(PREFIX.bindings) || k.startsWith(PREFIX.flyBindings)).forEach(k => delete done[k]);
    }
    mark('layout', id, p.value);
  }

  // 2. Einzelne Tasten. Sie gehören zu der Belegung, für die sie festgelegt wurden, sonst passen die Nachbartasten nicht.
  const layout = layoutOf(info, cfg);
  for (const store of ['bindings', 'flyBindings', 'modBindings']) {
    if (store !== 'modBindings' && !layoutKnown(info, cfg)) continue; // Standardtasten noch unbekannt: beim nächsten Start
    let items = [];
    for (const [id, p] of due(store)) {
      if (store !== 'modBindings' && p.layout && p.layout !== layout) continue;
      if (typeof p.value !== 'string' || (store === 'modBindings') !== (id.startsWith('mod:') && !findAction(info, 'bindings', id))) continue;
      try {
        const inputs = strictInputs(p.value);
        const action = findAction(info, store, id);
        const reserved = reservedKeys(info, cfg, store, action);
        if (inputs.some(i => i in reserved || (STICKS.includes(i) && (store !== 'modBindings' || action?.allowStick === false)))) continue;
        if (action && !action.rebindable) continue;
        items.push({ id, value: p.value, inputs });
      } catch (err) { console.warn(`[Controls] Controller-Vorgabe ${id}: ${err.message}`); }
    }
    // Alle zusammen, denn zwei Vorgaben können Tasten tauschen. Verlöre dabei eine Pflicht-Aktion ihre letzte Taste,
    // fallen genau die Vorgaben weg, die daran schuld sind.
    while (items.length) {
      const next = structuredClone(cfg);
      for (const item of items) putInputs(info, next, store, item.id, item.inputs);
      const lost = lostRequired(info, cfg, next, store);
      if (!lost.length) {
        items.forEach(item => mark(store, item.id, item.value));
        if (JSON.stringify(next) !== JSON.stringify(cfg)) cfg = next;
        break;
      }
      const keys = lost.flatMap(id => inputsOf(info, cfg, store, id));
      const left = items.filter(item => !lost.includes(item.id) && !item.inputs.some(i => keys.includes(i)));
      items = left.length < items.length ? left : [];
    }
  }

  // 3. Auswahlräder
  for (const [id, p] of due('wheels')) {
    const wheel = info.wheels.find(w => w.id === id) || (info.source === 'file' ? null : { id, store: id === 'main' ? 'radialEntries' : 'radialWheels', editable: true, defaults: [], candidates: [], known: null });
    if (!wheel?.editable || !Array.isArray(p.value) || p.value.length > 200 || p.value.some(e => typeof e !== 'string' || !ID_RE.test(e))) continue;
    const names = new Set([...info.actions.map(a => a.id), ...wheel.candidates.map(c => c.id), ...wheel.defaults, ...p.value]);
    const stored = storedWheel(cfg, wheel);
    putWheel(cfg, wheel, mergeEntries(stored ? wheelEntries(cfg, wheel) : [], [...new Set(p.value)], (e) => names.has(e)));
    mark('wheels', id, p.value);
  }
  return { cfg, done, count };
}

function applyPad(dir, pad, done) {
  const { dp } = scanMods(path.join(dir, 'mods'));
  if (!dp) return { done, count: 0 }; // ohne die Mod gibt es nichts einzustellen
  const info = readInfo(dir, dp);
  const state = loadConfig(dir);
  const result = preparePad(info, state.cfg, pad, done, dp);
  if (result.count && (state.broken || JSON.stringify(result.cfg) !== JSON.stringify(state.cfg))) saveConfig(dir, { ...state, cfg: result.cfg });
  return result;
}

export function applyControlPresets(controls, dir) {
  const keys = Object.entries(controls?.keys || {});
  const pad = isObject(controls?.dpcontroller) ? controls.dpcontroller : null;
  if (!keys.length && !pad) return { applied: 0 };
  const stateFile = path.join(dir, '.dp-controls.json');
  let done = {};
  try { done = JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch { /* erster Start */ }
  if (!isObject(done)) done = {};
  const due = ([id, p], prefix) => p && (p.force || !(prefix + id in done));
  let applied = 0;
  const mark = (prefix, list) => list.forEach(([id, p]) => { done[prefix + id] = p.value; applied++; });

  // options.txt. Alte Vorgaben "momentum:..." (eigene Fahrtasten von früher) gibt es nicht mehr: dPAutomobility
  // bremst mit Rückwärts und driftet mit Springen, darum werden sie übergangen.
  const options = keys.filter(e => !e[0].startsWith('momentum:') && due(e, 'k:'));
  if (options.length) {
    const file = path.join(dir, 'options.txt');
    const exists = fs.existsSync(file);
    // Ohne options.txt braucht Minecraft die Versionszeile, sonst deutet es die Werte als uraltes Format
    if (exists || /^\d+$/.test(controls.optionsVersion || '')) {
      let text = exists ? fs.readFileSync(file, 'utf8') : `version:${controls.optionsVersion}\n`;
      const eol = text.includes('\r\n') ? '\r\n' : '\n';
      const present = new Set(readBindings(text).map(b => b.id));
      const valid = options.filter(([, p]) => /^key\.(keyboard|mouse)\.[a-z0-9.]+$|^scancode\.\d+$/.test(p.value));
      text = writeBindings(text, Object.fromEntries(valid.filter(([id]) => present.has(id)).map(([id, p]) => [id, p.value])));
      const missing = valid.filter(([id]) => !present.has(id) && /^[\w.:\-/]+$/.test(id));
      if (missing.length) text = `${text.replace(/[\r\n]+$/, '')}${eol}${missing.map(([id, p]) => `key_${id}:${p.value}`).join(eol)}${eol}`;
      fs.writeFileSync(file, text);
      mark('k:', valid);
    }
  }

  // Controller. Eine fehlerhafte Vorgabe darf den Start nie verhindern.
  if (pad) {
    try {
      const result = applyPad(dir, pad, done);
      done = result.done;
      applied += result.count;
    } catch (err) { console.warn('[Controls] Controller:', err.message); }
  }

  if (applied) fs.writeFileSync(stateFile, JSON.stringify(done, null, 2));
  return { applied };
}
