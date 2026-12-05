// Tasten-Vorgaben des Modpacks beim Spieler anwenden. Geändert werden nur die betroffenen Belegungen.
//
// manifest.controls = {
//   optionsVersion: "4440",                       // "version:" aus der options.txt des Admins
//   keys:       { "<aktion>": { value, force } }, // Tastatur/Maus (options.txt)
//   controller: { "<aktion>": { value, force } }  // Controlify
//   radial:     { menu: { value, force } }         // Auswahlrad, value: Aktionsliste als JSON-Text
// }
// force: bei jedem Start setzen. Sonst nur einmal; danach gehört die Taste dem Spieler.
// Was schon gesetzt wurde, merkt sich .dp-controls.json im Spielordner. Fehlt die Zieldatei noch
// (Controlify legt sie beim ersten Spielstart an), kommt die Vorgabe beim nächsten Start.

import fs from 'fs';
import path from 'path';
import { readBindings, writeBindings } from './keybinds.js';
import { writeControllerBindings, writeRadialActions, profileFiles } from './controllerBinds.js';

export function applyControlPresets(controls, dir) {
  const keys = Object.entries(controls?.keys || {});
  const pad = Object.entries(controls?.controller || {});
  const radial = controls?.radial?.menu;
  if (!keys.length && !pad.length && !radial) return { applied: 0 };
  const stateFile = path.join(dir, '.dp-controls.json');
  let done = {};
  try { done = JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch { /* erster Start */ }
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

  // Controller
  const padDue = pad.filter(e => due(e, 'c:') && /^[a-z0-9_-]+:[a-z0-9_./-]+$/.test(e[0]) && /^(empty|controlify:(button|axis)\/[a-z0-9_]+)$/.test(e[1].value));
  if (padDue.length && profileFiles(dir).length) {
    writeControllerBindings(dir, Object.fromEntries(padDue.map(([id, p]) => [id, p.value])));
    mark('c:', padDue);
  }

  // Auswahlrad, wie die Belegungen erst, wenn Controlify sein Profil angelegt hat
  if (radial && due(['menu', radial], 'r:') && profileFiles(dir).length) {
    try {
      writeRadialActions(dir, JSON.parse(radial.value));
      mark('r:', [['menu', radial]]);
    } catch (err) { console.warn('[Controls] Auswahlrad:', err.message); }
  }

  if (applied) fs.writeFileSync(stateFile, JSON.stringify(done, null, 2));
  return { applied };
}
