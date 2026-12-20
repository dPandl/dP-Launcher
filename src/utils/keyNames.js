// Lesbare Namen für Tasten und Controller-Knöpfe, gemeinsam für Steuerung und Anleitungen

import { describeText } from './padInput.js';

export const UNBOUND = 'key.keyboard.unknown';
export const k = (name) => `key.keyboard.${name}`;
// Deutsche Tastatur. Minecraft benennt Tasten nach ihrer Position auf der US-Tastatur (Z und Y getauscht usw.).
const key = (code, label, w = 1) => ({ id: code ? k(code) : null, label, w });
export const ROWS = [
  [key('escape', 'Esc'), ...Array.from({ length: 12 }, (_, i) => key(`f${i + 1}`, `F${i + 1}`))],
  [key('grave.accent', '^'), ...'1234567890'.split('').map(n => key(n, n)), key('minus', 'ß'), key('equal', '´'), key('backspace', 'Rück', 2)],
  [key('tab', 'Tab', 1.5), ...[['q', 'Q'], ['w', 'W'], ['e', 'E'], ['r', 'R'], ['t', 'T'], ['y', 'Z'], ['u', 'U'], ['i', 'I'], ['o', 'O'], ['p', 'P']].map(([c, l]) => key(c, l)), key('left.bracket', 'Ü'), key('right.bracket', '+'), key('enter', 'Enter', 1.5)],
  [key('caps.lock', 'Feststell', 1.75), ...'asdfghjkl'.split('').map(c => key(c, c.toUpperCase())), key('semicolon', 'Ö'), key('apostrophe', 'Ä'), key('backslash', '#')],
  [key('left.shift', 'Shift', 1.25), key('world.2', '<'), ...[['z', 'Y'], ['x', 'X'], ['c', 'C'], ['v', 'V'], ['b', 'B'], ['n', 'N'], ['m', 'M']].map(([c, l]) => key(c, l)), key('comma', ','), key('period', '.'), key('slash', '-'), key('right.shift', 'Shift', 2.25)],
  [key('left.control', 'Strg', 1.5), key('left.win', 'Win'), key('left.alt', 'Alt', 1.25), key('space', 'Leertaste', 5.5), key('right.alt', 'AltGr', 1.25), key('menu', 'Menü'), key('right.control', 'Strg', 1.5)]
];
export const BLOCKS = [
  [[key('insert', 'Einfg'), key('home', 'Pos1'), key('page.up', 'Bild auf')], [key('delete', 'Entf'), key('end', 'Ende'), key('page.down', 'Bild ab')], [key(null, ''), key('up', 'Hoch'), key(null, '')], [key('left', 'Links'), key('down', 'Runter'), key('right', 'Rechts')]],
  [[key('keypad.divide', 'Num /'), key('keypad.multiply', 'Num *'), key('keypad.subtract', 'Num -')], [key('keypad.7', 'Num 7'), key('keypad.8', 'Num 8'), key('keypad.9', 'Num 9')], [key('keypad.4', 'Num 4'), key('keypad.5', 'Num 5'), key('keypad.6', 'Num 6')], [key('keypad.1', 'Num 1'), key('keypad.2', 'Num 2'), key('keypad.3', 'Num 3')], [key('keypad.0', 'Num 0'), key('keypad.decimal', 'Num ,'), key('keypad.add', 'Num +')]]
];
export const MOUSE = [['key.mouse.left', 'Links'], ['key.mouse.middle', 'Mitte'], ['key.mouse.right', 'Rechts'], ['key.mouse.4', 'Taste 4'], ['key.mouse.5', 'Taste 5']];

const LABELS = Object.fromEntries([...ROWS.flat(), ...BLOCKS.flat(2)].filter(x => x.id).map(x => [x.id, x.label]));
MOUSE.forEach(([id, label]) => { LABELS[id] = `Maus ${label}`; });
export const keyLabel = (id) => (id === UNBOUND ? 'Nicht belegt' : LABELS[id] || id.replace(/^key\.(keyboard|mouse)\./, '').replace(/\./g, ' ').toUpperCase());

export const PAD_NAMES = {
  'button/south': 'A / Kreuz (unten)', 'button/east': 'B / Kreis (rechts)', 'button/west': 'X / Quadrat (links)', 'button/north': 'Y / Dreieck (oben)',
  'button/left_shoulder': 'LB / L1', 'button/right_shoulder': 'RB / R1', 'axis/left_trigger': 'LT / L2', 'axis/right_trigger': 'RT / R2',
  'button/left_stick': 'Linken Stick drücken', 'button/right_stick': 'Rechten Stick drücken', 'button/start': 'Start / Menü', 'button/back': 'Select / Ansicht', 'button/guide': 'Guide',
  'button/dpad_up': 'Steuerkreuz hoch', 'button/dpad_down': 'Steuerkreuz runter', 'button/dpad_left': 'Steuerkreuz links', 'button/dpad_right': 'Steuerkreuz rechts',
  'axis/left_stick_up': 'Linker Stick hoch', 'axis/left_stick_down': 'Linker Stick runter', 'axis/left_stick_left': 'Linker Stick links', 'axis/left_stick_right': 'Linker Stick rechts',
  'axis/right_stick_up': 'Rechter Stick hoch', 'axis/right_stick_down': 'Rechter Stick runter', 'axis/right_stick_left': 'Rechter Stick links', 'axis/right_stick_right': 'Rechter Stick rechts',
  'button/misc_1': 'Zusatztaste', 'button/left_paddle_1': 'Paddle links 1', 'button/right_paddle_1': 'Paddle rechts 1', 'button/left_paddle_2': 'Paddle links 2', 'button/right_paddle_2': 'Paddle rechts 2', 'button/touchpad_1': 'Touchpad'
};
// Tasten mit dem Namen, der auf dem jeweiligen Controller steht (Sticks und Steuerkreuz sind überall gleich)
const STEAM_NAMES = { 'button/south': 'A (unten)', 'button/east': 'B (rechts)', 'button/west': 'X (links)', 'button/north': 'Y (oben)', 'button/left_shoulder': 'L1', 'button/right_shoulder': 'R1', 'axis/left_trigger': 'L2', 'axis/right_trigger': 'R2', 'button/back': 'Ansicht', 'button/start': 'Menü' };
const PLATFORM_NAMES = {
  xbox: { 'button/south': 'A (unten)', 'button/east': 'B (rechts)', 'button/west': 'X (links)', 'button/north': 'Y (oben)', 'button/left_shoulder': 'LB', 'button/right_shoulder': 'RB', 'axis/left_trigger': 'LT', 'axis/right_trigger': 'RT', 'button/back': 'Ansicht', 'button/start': 'Menü' },
  ps: { 'button/south': 'Kreuz (unten)', 'button/east': 'Kreis (rechts)', 'button/west': 'Quadrat (links)', 'button/north': 'Dreieck (oben)', 'button/left_shoulder': 'L1', 'button/right_shoulder': 'R1', 'axis/left_trigger': 'L2', 'axis/right_trigger': 'R2', 'button/back': 'Create / Share', 'button/start': 'Options', 'button/left_stick': 'L3 (linken Stick drücken)', 'button/right_stick': 'R3 (rechten Stick drücken)' },
  switch: { 'button/south': 'B (unten)', 'button/east': 'A (rechts)', 'button/west': 'Y (links)', 'button/north': 'X (oben)', 'button/left_shoulder': 'L', 'button/right_shoulder': 'R', 'axis/left_trigger': 'ZL', 'axis/right_trigger': 'ZR', 'button/back': 'Minus', 'button/start': 'Plus' },
  steamdeck: STEAM_NAMES,
  steamcontroller: STEAM_NAMES
};
const buttonLabel = (input, platform) => {
  const key = String(input).replace('controlify:', '');
  return PLATFORM_NAMES[platform]?.[key] || PAD_NAMES[key] || String(input).split('/').pop().replace(/_/g, ' ');
};
// input: Text der Belegung (siehe padInput.js): einfache Taste oder Liste mit Gesten, z. B. "Steuerkreuz runter (lang drücken)"
export const padLabel = (input, platform) => {
  if (input === null) return 'Standard der Mod';
  if (input === 'empty') return 'Nicht belegt';
  if (String(input).startsWith('[')) return describeText(input, (i) => buttonLabel(i, platform)) || 'Nicht belegt';
  return buttonLabel(input, platform);
};

