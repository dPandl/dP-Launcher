// Tasten der Controller-Mod dPController, gemeinsam für Hauptprozess und Oberfläche.
// Benannt nach ihrer Lage (SOUTH = A bei Xbox, Kreuz bei PlayStation, B bei Nintendo).
//
// Eine Belegung ist im Launcher (und in den Vorgaben des Modpacks) ein Text: "" = keine Taste, "SOUTH",
// oder mehrere Tasten mit Komma: "RIGHT_TRIGGER,RIGHT_TOUCHPAD".

export const BUTTONS = [
  'SOUTH', 'EAST', 'WEST', 'NORTH', 'LEFT_SHOULDER', 'RIGHT_SHOULDER', 'LEFT_TRIGGER', 'RIGHT_TRIGGER', 'LEFT_STICK', 'RIGHT_STICK',
  'DPAD_UP', 'DPAD_DOWN', 'DPAD_LEFT', 'DPAD_RIGHT', 'START', 'BACK', 'GUIDE',
  'PADDLE_LEFT1', 'PADDLE_RIGHT1', 'PADDLE_LEFT2', 'PADDLE_RIGHT2', 'MISC1', 'TOUCHPAD', 'RIGHT_TOUCHPAD'
];
// Stickrichtungen gibt es nur bei Aktionen von Mods mit eigener Ebene (+ = rechts oder unten)
export const STICKS = ['LEFT_Y-', 'LEFT_Y+', 'LEFT_X-', 'LEFT_X+', 'RIGHT_Y-', 'RIGHT_Y+', 'RIGHT_X-', 'RIGHT_X+'];
// Zusatztasten, die nicht jeder Controller hat
export const EXTRA_BUTTONS = ['PADDLE_LEFT1', 'PADDLE_RIGHT1', 'PADDLE_LEFT2', 'PADDLE_RIGHT2', 'MISC1', 'TOUCHPAD', 'RIGHT_TOUCHPAD'];

const KNOWN = new Set([...BUTTONS, ...STICKS]);
export const isPadInput = (input) => KNOWN.has(input);

// Text oder Liste -> Liste ohne Doppelte. Unbekanntes fällt weg (für die Anzeige).
export function padInputsOf(value) {
  const list = Array.isArray(value) ? value : String(value ?? '').split(',');
  return [...new Set(list.map(i => String(i).trim()).filter(isPadInput))];
}
// Wie oben, aber jede unbekannte Taste ist ein Fehler (vor dem Schreiben)
export function strictInputs(value) {
  const list = (Array.isArray(value) ? value : String(value ?? '').split(',')).map(i => String(i).trim()).filter(Boolean);
  const wrong = list.find(i => !isPadInput(i));
  if (wrong !== undefined) throw new Error(`Unbekannte Controller-Taste: ${wrong.slice(0, 40)}`);
  return [...new Set(list)];
}
export const inputsText = (value) => padInputsOf(value).join(',');
// Gleiche Tasten, die Reihenfolge ist egal
export const sameInputs = (a, b) => [...padInputsOf(a)].sort().join() === [...padInputsOf(b)].sort().join();

// Einträge aus Modpack-Entwurf oder Manifest ({ slug, filename }) erkennen
const isMod = (mod, id) => new RegExp(`^(custom-)?${id}$`, 'i').test(mod?.slug || '') || new RegExp(`^${id}[-_+.]\\d`, 'i').test(mod?.filename || '');
export const isDpControllerMod = (mod) => isMod(mod, 'dpcontroller');
export const isControlifyMod = (mod) => isMod(mod, 'controlify');
