// Lesbare Namen für Tasten und Controller-Knöpfe, gemeinsam für Steuerung und Anleitungen

import { padInputsOf } from './padInput.js';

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
  SOUTH: 'A / Kreuz (unten)', EAST: 'B / Kreis (rechts)', WEST: 'X / Quadrat (links)', NORTH: 'Y / Dreieck (oben)',
  LEFT_SHOULDER: 'LB / L1', RIGHT_SHOULDER: 'RB / R1', LEFT_TRIGGER: 'LT / L2', RIGHT_TRIGGER: 'RT / R2',
  LEFT_STICK: 'Linken Stick drücken', RIGHT_STICK: 'Rechten Stick drücken', START: 'Start / Menü', BACK: 'Select / Ansicht', GUIDE: 'Guide',
  DPAD_UP: 'Steuerkreuz hoch', DPAD_DOWN: 'Steuerkreuz runter', DPAD_LEFT: 'Steuerkreuz links', DPAD_RIGHT: 'Steuerkreuz rechts',
  'LEFT_Y-': 'Linker Stick hoch', 'LEFT_Y+': 'Linker Stick runter', 'LEFT_X-': 'Linker Stick links', 'LEFT_X+': 'Linker Stick rechts',
  'RIGHT_Y-': 'Rechter Stick hoch', 'RIGHT_Y+': 'Rechter Stick runter', 'RIGHT_X-': 'Rechter Stick links', 'RIGHT_X+': 'Rechter Stick rechts',
  MISC1: 'Zusatztaste', PADDLE_LEFT1: 'Paddle links 1', PADDLE_RIGHT1: 'Paddle rechts 1', PADDLE_LEFT2: 'Paddle links 2', PADDLE_RIGHT2: 'Paddle rechts 2', TOUCHPAD: 'Touchpad drücken', RIGHT_TOUCHPAD: 'Rechtes Trackpad drücken'
};
// Tasten mit dem Namen, der auf dem jeweiligen Controller steht (Sticks und Steuerkreuz sind überall gleich)
const STEAM_NAMES = { SOUTH: 'A (unten)', EAST: 'B (rechts)', WEST: 'X (links)', NORTH: 'Y (oben)', LEFT_SHOULDER: 'L1', RIGHT_SHOULDER: 'R1', LEFT_TRIGGER: 'L2', RIGHT_TRIGGER: 'R2', BACK: 'Ansicht', START: 'Menü', PADDLE_LEFT1: 'L4', PADDLE_LEFT2: 'L5', PADDLE_RIGHT1: 'R4', PADDLE_RIGHT2: 'R5', MISC1: 'Schnellzugriff', GUIDE: 'Steam-Taste', TOUCHPAD: 'Linkes Trackpad drücken' };
const PLATFORM_NAMES = {
  xbox: { SOUTH: 'A (unten)', EAST: 'B (rechts)', WEST: 'X (links)', NORTH: 'Y (oben)', LEFT_SHOULDER: 'LB', RIGHT_SHOULDER: 'RB', LEFT_TRIGGER: 'LT', RIGHT_TRIGGER: 'RT', BACK: 'Ansicht', START: 'Menü', GUIDE: 'Xbox-Taste' },
  ps: { SOUTH: 'Kreuz (unten)', EAST: 'Kreis (rechts)', WEST: 'Quadrat (links)', NORTH: 'Dreieck (oben)', LEFT_SHOULDER: 'L1', RIGHT_SHOULDER: 'R1', LEFT_TRIGGER: 'L2', RIGHT_TRIGGER: 'R2', BACK: 'Create / Share', START: 'Options', LEFT_STICK: 'L3 (linken Stick drücken)', RIGHT_STICK: 'R3 (rechten Stick drücken)', GUIDE: 'PS-Taste' },
  switch: { SOUTH: 'B (unten)', EAST: 'A (rechts)', WEST: 'Y (links)', NORTH: 'X (oben)', LEFT_SHOULDER: 'L', RIGHT_SHOULDER: 'R', LEFT_TRIGGER: 'ZL', RIGHT_TRIGGER: 'ZR', BACK: 'Minus', START: 'Plus', GUIDE: 'Home', MISC1: 'Aufnahme' },
  steamdeck: STEAM_NAMES,
  steamcontroller: STEAM_NAMES
};
const buttonLabel = (input, platform) => PLATFORM_NAMES[platform]?.[input] || PAD_NAMES[input] || input;
// input: Text der Belegung (siehe padInput.js), "" = nicht belegt, mehrere Tasten mit Komma
export const padLabel = (input, platform) => padInputsOf(input).map(i => buttonLabel(i, platform)).join(' oder ') || 'Nicht belegt';

// Nur die Tasten, die es an diesem Controller gibt (zwei Trackpads haben nur Steam Deck und Steam Controller)
export function inputsOnPad(input, platform) {
  const steam = /^steam/.test(platform || '');
  return padInputsOf(input).filter(i => (i === 'RIGHT_TOUCHPAD' ? steam : i === 'TOUCHPAD' ? steam || platform === 'ps' : true));
}
