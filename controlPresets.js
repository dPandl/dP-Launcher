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
import { writeControllerBindings, writeRadialActions, profileFiles, repairControllerProfiles } from './controllerBinds.js';
import { isValidText } from './src/utils/padInput.js';

export function applyControlPresets(controls, dir) {
  // Zuerst von früheren Versionen beschädigte Controlify-Profile reparieren (das Spiel läuft hier nicht)
  repairControllerProfiles(dir);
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

  // Controller. Der Wert ist "empty", eine einfache Taste oder eine Liste als JSON-Text (Geste, mehrere Tasten).
  // Was in einem alten Profil nicht darstellbar ist, wird nicht geschrieben und auch nicht als erledigt gemerkt.
  // Hat die Vorgabe sprint/sneak ohne eigene Vorgabe fürs Umschalten, räumt die Schreibfunktion Doppelbelegungen
  // Halten/Umschalten mit dem Standard von Controlify 4.1 ab (wie ToggleActionsFix bei alten Profilen: Halten bleibt, Umschalten wird leer).
  const padDue = pad.filter(e => due(e, 'c:') && /^[a-z0-9_-]+:[a-z0-9_./-]+$/.test(e[0]) && typeof e[1].value === 'string' && isValidText(e[1].value));
  if (padDue.length && profileFiles(dir).length) {
    try {
      const result = writeControllerBindings(dir, Object.fromEntries(padDue.map(([id, p]) => [id, p.value])), { keepToggles: new Set(pad.map(e => e[0])) });
      const ok = new Set(result.written);
      mark('c:', padDue.filter(([id]) => ok.has(id)));
      result.skipped.forEach(s => console.warn(`[Controls] Controller-Vorgabe ${s.id} nicht geschrieben (${s.reason === 'schema' ? 'unbekanntes Profilformat' : 'Profil zu alt für Geste/Mehrfachbelegung'}).`));
    } catch (err) { console.warn('[Controls] Controller:', err.message); }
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
