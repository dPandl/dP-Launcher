// Controller-Belegung als Text, einheitlich für alle Controlify-Versionen (Hauptprozess und Oberfläche).
//
// Text im Launcher (und im Manifest):
//   "empty"                          nicht belegt
//   "controlify:button/south"        eine einfache Taste (so waren alle Vorgaben bisher)
//   "[{\"input\":\"controlify:button/dpad_down\",\"gesture\":\"long_press\"}]"   alles andere (Geste, mehrere Tasten, Kombination)
//
// Controlify 4.x (schema_version >= 15) speichert je Aktion eine Liste. Ein Eintrag ist ein Text ("controlify:button/south"),
// {"input": ..., "gesture": ...} oder eine Kombination {"modifiers": [...], "trigger": "..."}.
// Controlify 3.x (schema_version < 15) kennt nur {"button": ...}, {"axis": ...} oder {"type": "empty"}.

export const EMPTY = 'empty';
// Gesten laut Controlify 4.1 (Enum Gesture). Ohne Angabe gilt die Vorgabe der Aktion.
export const GESTURES = ['press', 'release', 'tap', 'long_press', 'gui_press', 'hold', 'long_hold'];
// Ab dieser schema_version stehen die Belegungen als Liste im Profil (BindingListsFix)
export const LIST_SCHEMA = 15;
// Ab dieser schema_version gibt es toggle_sprint/toggle_sneak als eigene Aktionen (ToggleActionsFix)
export const TOGGLE_SCHEMA = 17;

const INPUT_RE = /^controlify:(button|axis)\/[a-z0-9_]+$/;
const LOOSE_RE = /^[a-z0-9_.-]+:[a-z0-9_./-]+$/;
// Gelesen wird großzügig (was in der Datei steht, soll sichtbar bleiben), geschrieben nur, was sicher gültig ist
const isInput = (value, strict) => typeof value === 'string' && (strict ? INPUT_RE : LOOSE_RE).test(value);
const isChord = (value, strict) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
  && Array.isArray(value.modifiers) && value.modifiers.length > 0 && value.modifiers.every(m => isInput(m, strict)) && isInput(value.trigger, strict);

export class PadInputError extends Error {}

// Ein Eintrag aus der Datei oder dem Text -> { input, gesture? } oder null (ungültig)
function entryOf(raw, strict) {
  let input = raw;
  let gesture;
  if (raw && typeof raw === 'object' && !Array.isArray(raw) && 'input' in raw) {
    input = raw.input;
    gesture = raw.gesture;
    if (gesture !== undefined && !GESTURES.includes(gesture)) return null;
  }
  if (isChord(input, strict)) input = { modifiers: [...input.modifiers], trigger: input.trigger };
  else if (!isInput(input, strict)) return null;
  return gesture === undefined ? { input } : { input, gesture };
}

// Einträge aus dem Wert in der Profil-Datei (Liste von Controlify 4 oder altes Objekt von Controlify 3). null = nicht lesbar
export function entriesFromValue(value) {
  if (Array.isArray(value)) {
    const out = value.map(e => entryOf(e, false));
    return out.every(Boolean) ? out : null;
  }
  if (value && typeof value === 'object') {
    if (value.type === EMPTY && !value.button && !value.axis) return [];
    const input = value.button || value.axis;
    return isInput(input, false) ? [{ input }] : null;
  }
  return null;
}

// Einträge -> Text im Launcher
export function textFromEntries(entries) {
  if (!entries.length) return EMPTY;
  if (entries.length === 1 && typeof entries[0].input === 'string' && entries[0].gesture === undefined) return entries[0].input;
  return JSON.stringify(entries.map(e => (e.gesture === undefined && typeof e.input === 'string' ? e.input : e.gesture === undefined ? { ...e.input } : { input: e.input, gesture: e.gesture })));
}

// Wert aus der Profil-Datei -> Text im Launcher. Nicht lesbares zählt als nicht belegt (nur für die Anzeige).
export function textFromValue(value) {
  const entries = entriesFromValue(value);
  return entries ? textFromEntries(entries) : EMPTY;
}

// Text im Launcher -> Einträge. Wirft einen verständlichen Fehler bei allem, was Controlify nicht lesen könnte.
export function entriesFromText(text) {
  const value = String(text ?? '').trim();
  if (value === EMPTY) return [];
  if (!value.startsWith('[')) {
    if (INPUT_RE.test(value)) return [{ input: value }];
    throw new PadInputError(`Unbekannte Controller-Taste: ${value}`);
  }
  let list;
  try { list = JSON.parse(value); } catch { throw new PadInputError('Die Controller-Belegung ist kein gültiger Text.'); }
  if (!Array.isArray(list)) throw new PadInputError('Die Controller-Belegung ist keine Liste.');
  const out = list.map(e => entryOf(e, true));
  if (out.some(e => !e)) throw new PadInputError('Die Controller-Belegung enthält eine unbekannte Taste oder Geste.');
  // Doppelte Einträge bringen nichts
  return out.filter((e, i) => out.findIndex(o => JSON.stringify(o) === JSON.stringify(e)) === i);
}

// Kurzform für gleichwertige Texte ("[\"x\"]" und "x")
export const normalizeText = (text) => textFromEntries(entriesFromText(text));
export const isValidText = (text) => { try { entriesFromText(text); return true; } catch { return false; } };
export function sameText(a, b) {
  if (a === b) return true;
  try { return normalizeText(a) === normalizeText(b); } catch { return false; }
}

// Alle Tasten, an denen eine Belegung hängt (auch Teile einer Kombination), z. B. ["controlify:button/dpad_down"]
export function padInputsOf(text) {
  if (!text || text === EMPTY) return [];
  let entries;
  try { entries = entriesFromText(text); } catch {
    // Alte oder fremde Schreibweise: Wenigstens eine einfache Taste erkennen
    return LOOSE_RE.test(String(text)) ? [String(text)] : [];
  }
  return [...new Set(entries.flatMap(e => (typeof e.input === 'string' ? [e.input] : [...e.input.modifiers, e.input.trigger])))];
}

// Wert für die Profil-Datei nach der schema_version des Profils. null = in dieser Form nicht darstellbar (Geste, mehrere Tasten, Kombination in altem Profil)
export function valueForProfile(entries, schemaVersion) {
  if (schemaVersion >= LIST_SCHEMA) return entries.map(e => (e.gesture === undefined ? (typeof e.input === 'string' ? e.input : { ...e.input }) : { input: e.input, gesture: e.gesture }));
  if (!entries.length) return { type: EMPTY };
  if (entries.length === 1 && entries[0].gesture === undefined && typeof entries[0].input === 'string') {
    return entries[0].input.includes(':axis/') ? { axis: entries[0].input } : { button: entries[0].input };
  }
  return null;
}

// Alte Objekte in einem Listen-Profil -> Listen. Gibt das Ergebnis und die Zahl der Änderungen zurück.
// Was sich nicht umwandeln lässt, wird entfernt (dann gilt der Standard), denn ein falscher Wert würde das ganze Profil zurücksetzen.
export function listifyBindings(bindings) {
  const out = {};
  let changed = 0;
  for (const [id, value] of Object.entries(bindings || {})) {
    if (Array.isArray(value)) { out[id] = value; continue; }
    changed++;
    const entries = entriesFromValue(value);
    if (entries) out[id] = valueForProfile(entries, LIST_SCHEMA);
  }
  return { bindings: out, changed };
}

// Streng prüfen, ob ein Profil-Wert ein gültiger Listenwert von Controlify 4 ist (für Tests und vorm Schreiben)
export function isListValue(value) {
  return Array.isArray(value) && value.every(e => (typeof e === 'string' ? INPUT_RE.test(e) : Boolean(entryOf(e, true))));
}

// Standard-Belegung des Gegenstücks (Controlify 4.1, default_bind/default.json)
export const TOGGLE_PAIRS = [
  { hold: 'controlify:sprint', toggle: 'controlify:toggle_sprint', toggleDefault: 'controlify:button/left_stick' },
  { hold: 'controlify:sneak', toggle: 'controlify:toggle_sneak', toggleDefault: 'controlify:button/right_stick' }
];

// ─── Anzeige ────────────────────────────────────────────────────────────────
const GESTURE_NAMES = {
  press: 'drücken', release: 'loslassen', tap: 'antippen', long_press: 'lang drücken', gui_press: 'Klick im Menü', hold: 'halten', long_hold: 'lange halten'
};
export const gestureLabel = (gesture) => GESTURE_NAMES[gesture] || gesture;

// Lesbarer Text; nameOf(input) liefert den Namen einer einzelnen Taste (z. B. padLabel)
export function describeText(text, nameOf) {
  if (text === null || text === undefined) return null;
  if (text === EMPTY) return null;
  let entries;
  try { entries = entriesFromText(text); } catch { return nameOf(text); }
  if (!entries.length) return null;
  return entries.map(e => {
    const base = typeof e.input === 'string' ? nameOf(e.input) : [...e.input.modifiers, e.input.trigger].map(nameOf).join(' + ');
    return e.gesture ? `${base} (${gestureLabel(e.gesture)})` : base;
  }).join(' oder ');
}
