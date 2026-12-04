import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Ban, Box, Circle, CircleDot, Gamepad2, Keyboard, RefreshCw, Repeat, RotateCcw, Search, Share2, UploadCloud, X } from 'lucide-react';
import Dropdown from './common/Dropdown';
import { detectPlatform, getInputGlyph } from '../utils/controllerPrompts';
import { appAlert, appConfirm } from '../utils/appDialog';
import { createPortal } from 'react-dom';
import BackButton from './common/BackButton';
import SvgPadDiagram from './controls/SvgPadDiagram';
import steamdeckSvg from '../assets/controller/steamdeck.svg?raw';
import steamControllerSvg from '../assets/controller/steamcontroller.svg?raw';
import xboxSvg from '../assets/controller/xbox.svg?raw';
import playstationSvg from '../assets/controller/playstation.svg?raw';
import switchSvg from '../assets/controller/switch.svg?raw';

// Selbst gezeichnete Controller je Familie
const PAD_ART = { xbox: xboxSvg, ps: playstationSvg, switch: switchSvg, steamdeck: steamdeckSvg, steamcontroller: steamControllerSvg };
import MouseDiagram from './controls/MouseDiagram';
import RadialEditor from './controls/RadialEditor';

// Steuerung: zeigt, was auf Tastatur und Maus liegt, und ändert die Belegung in options.txt.
// ownerKey "server:<id>" / "instance:<id>"; ohne Angabe das Ziel der Mods-Seite.

const UNBOUND = 'key.keyboard.unknown';
const k = (name) => `key.keyboard.${name}`;
// Deutsche Tastatur. Minecraft benennt Tasten nach ihrer Position auf der US-Tastatur (Z und Y getauscht usw.).
const key = (code, label, w = 1) => ({ id: code ? k(code) : null, label, w });
const ROWS = [
  [key('escape', 'Esc'), ...Array.from({ length: 12 }, (_, i) => key(`f${i + 1}`, `F${i + 1}`))],
  [key('grave.accent', '^'), ...'1234567890'.split('').map(n => key(n, n)), key('minus', 'ß'), key('equal', '´'), key('backspace', 'Rück', 2)],
  [key('tab', 'Tab', 1.5), ...[['q', 'Q'], ['w', 'W'], ['e', 'E'], ['r', 'R'], ['t', 'T'], ['y', 'Z'], ['u', 'U'], ['i', 'I'], ['o', 'O'], ['p', 'P']].map(([c, l]) => key(c, l)), key('left.bracket', 'Ü'), key('right.bracket', '+'), key('enter', 'Enter', 1.5)],
  [key('caps.lock', 'Feststell', 1.75), ...'asdfghjkl'.split('').map(c => key(c, c.toUpperCase())), key('semicolon', 'Ö'), key('apostrophe', 'Ä'), key('backslash', '#')],
  [key('left.shift', 'Shift', 1.25), key('world.2', '<'), ...[['z', 'Y'], ['x', 'X'], ['c', 'C'], ['v', 'V'], ['b', 'B'], ['n', 'N'], ['m', 'M']].map(([c, l]) => key(c, l)), key('comma', ','), key('period', '.'), key('slash', '-'), key('right.shift', 'Shift', 2.25)],
  [key('left.control', 'Strg', 1.5), key('left.win', 'Win'), key('left.alt', 'Alt', 1.25), key('space', 'Leertaste', 5.5), key('right.alt', 'AltGr', 1.25), key('menu', 'Menü'), key('right.control', 'Strg', 1.5)]
];
const BLOCKS = [
  [[key('insert', 'Einfg'), key('home', 'Pos1'), key('page.up', 'Bild auf')], [key('delete', 'Entf'), key('end', 'Ende'), key('page.down', 'Bild ab')], [key(null, ''), key('up', 'Hoch'), key(null, '')], [key('left', 'Links'), key('down', 'Runter'), key('right', 'Rechts')]],
  [[key('keypad.divide', 'Num /'), key('keypad.multiply', 'Num *'), key('keypad.subtract', 'Num -')], [key('keypad.7', 'Num 7'), key('keypad.8', 'Num 8'), key('keypad.9', 'Num 9')], [key('keypad.4', 'Num 4'), key('keypad.5', 'Num 5'), key('keypad.6', 'Num 6')], [key('keypad.1', 'Num 1'), key('keypad.2', 'Num 2'), key('keypad.3', 'Num 3')], [key('keypad.0', 'Num 0'), key('keypad.decimal', 'Num ,'), key('keypad.add', 'Num +')]]
];
const MOUSE = [['key.mouse.left', 'Links'], ['key.mouse.middle', 'Mitte'], ['key.mouse.right', 'Rechts'], ['key.mouse.4', 'Taste 4'], ['key.mouse.5', 'Taste 5']];

const LABELS = Object.fromEntries([...ROWS.flat(), ...BLOCKS.flat(2)].filter(x => x.id).map(x => [x.id, x.label]));
MOUSE.forEach(([id, label]) => { LABELS[id] = `Maus ${label}`; });
export const keyLabel = (id) => (id === UNBOUND ? 'Nicht belegt' : LABELS[id] || id.replace(/^key\.(keyboard|mouse)\./, '').replace(/\./g, ' ').toUpperCase());

// Browser-Taste (Position) -> Minecraft-Name
const CODES = {
  Escape: 'escape', Backquote: 'grave.accent', Minus: 'minus', Equal: 'equal', Backspace: 'backspace', Tab: 'tab', BracketLeft: 'left.bracket', BracketRight: 'right.bracket', Enter: 'enter', CapsLock: 'caps.lock', Semicolon: 'semicolon', Quote: 'apostrophe', Backslash: 'backslash', ShiftLeft: 'left.shift', IntlBackslash: 'world.2', Comma: 'comma', Period: 'period', Slash: 'slash', ShiftRight: 'right.shift', ControlLeft: 'left.control', MetaLeft: 'left.win', AltLeft: 'left.alt', Space: 'space', AltRight: 'right.alt', ContextMenu: 'menu', ControlRight: 'right.control', Insert: 'insert', Home: 'home', PageUp: 'page.up', Delete: 'delete', End: 'end', PageDown: 'page.down', ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', NumpadDivide: 'keypad.divide', NumpadMultiply: 'keypad.multiply', NumpadSubtract: 'keypad.subtract', NumpadAdd: 'keypad.add', NumpadDecimal: 'keypad.decimal', NumpadEnter: 'keypad.enter', NumLock: 'num.lock', ScrollLock: 'scroll.lock', Pause: 'pause', PrintScreen: 'print.screen'
};
function fromCode(code) {
  if (CODES[code]) return k(CODES[code]);
  let m = code.match(/^Key([A-Z])$/); if (m) return k(m[1].toLowerCase());
  m = code.match(/^Digit(\d)$/); if (m) return k(m[1]);
  m = code.match(/^Numpad(\d)$/); if (m) return k(`keypad.${m[1]}`);
  m = code.match(/^F(\d{1,2})$/); if (m) return k(`f${m[1]}`);
  return null;
}
// Bereiche, in denen eine Aktion gilt (siehe contextOf in keybinds.js)
const CONTEXTS = { game: '', vehicle: 'Im Fahrzeug', f3: 'Mit F3', menu: 'Im Inventar/Menü', map: 'In der Karte', spectator: 'Als Zuschauer' };
const mouseId = (button) => ['key.mouse.left', 'key.mouse.middle', 'key.mouse.right', 'key.mouse.4', 'key.mouse.5'][button] || null;

const PAD_NAMES = {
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
const padLabel = (input, platform) => {
  if (input === null) return 'Standard der Mod';
  if (input === 'empty') return 'Nicht belegt';
  const key = String(input).replace('controlify:', '');
  return PLATFORM_NAMES[platform]?.[key] || PAD_NAMES[key] || String(input).split('/').pop().replace(/_/g, ' ');
};

// Welcher Controller gerade angeschlossen ist (Steam Deck und Steam Controller getrennt)
function padModel(id = '') {
  const text = String(id).toLowerCase();
  if (/28de|valve|steam/.test(text)) return /1205|steam ?deck/.test(text) ? 'steamdeck' : 'steamcontroller';
  return detectPlatform(id);
}
function useConnectedPad() {
  const [model, setModel] = useState(null);
  useEffect(() => {
    // Der Browser meldet Controller erst, nachdem einmal eine Taste darauf gedrückt wurde
    const check = () => {
      const pad = [...(navigator.getGamepads?.() || [])].find(Boolean);
      setModel(pad ? padModel(pad.id) : null);
    };
    check();
    window.addEventListener('gamepadconnected', check);
    window.addEventListener('gamepaddisconnected', check);
    return () => { window.removeEventListener('gamepadconnected', check); window.removeEventListener('gamepaddisconnected', check); };
  }, []);
  return model;
}

// Von welcher Mod eine Aktion kommt, mit deren Icon
function ModTag({ name, icons }) {
  return (
    <span className="ctl-mod">
      {icons[name] ? <img src={icons[name]} alt="" draggable={false} /> : <Box size={12} />}
      <span>{name}</span>
    </span>
  );
}

const SECTION_ORDER = ['Im Spiel', 'In Menüs', 'Im Inventar', 'Virtuelle Maus (Zeiger in Menüs)', 'Radialmenü (Auswahlrad)', 'Fehlersuche (F3)', 'Sonstiges'];
const sectionRank = (name) => { const i = SECTION_ORDER.indexOf(name); return i < 0 ? SECTION_ORDER.length : i; };

function PadGlyph({ platform, input }) {
  const src = input && input !== 'empty' ? getInputGlyph(platform, input) : null;
  return src ? <img src={src} alt="" className="ctl-glyph" draggable={false} /> : null;
}

// Vorgabe fürs Modpack: aus -> beim ersten Start -> immer überschreiben
function PresetButton({ preset, disabled, onChange }) {
  const [Icon, label, cls, title] = !preset
    ? [Circle, 'Nicht vorgeben', '', 'Die Spieler behalten ihre Taste. Klicken: beim ersten Start vorgeben.']
    : preset.force
      ? [Repeat, 'Immer', 'force', 'Wird bei jedem Start gesetzt. Klicken: nicht mehr vorgeben.']
      : [Share2, 'Vorgeben', 'on', 'Gilt beim ersten Start, danach gehört die Taste dem Spieler. Klicken: immer überschreiben.'];
  return (
    <button type="button" className={`btn-secondary ctl-preset ${cls}`} title={title} disabled={disabled} onClick={() => onChange(!preset ? false : preset.force ? null : true)}>
      <Icon size={12} /><span>{label}</span>
    </button>
  );
}

// presets: in der Testinstanz festlegen, was das Modpack den Spielern vorgibt
export default function ControlsView({ ownerKey, presets = false }) {
  const [controller, setController] = useState(null);
  const [icons, setIcons] = useState({});
  const [device, setDevice] = useState('keys');
  const [selectedInput, setSelectedInput] = useState(null);
  const [padView, setPadView] = useState('binds'); // 'binds' oder 'radial'
  const [platform, setPlatform] = useState(null); // null = automatisch
  const connectedPad = useConnectedPad();
  const [controls, setControls] = useState({});
  const [uploading, setUploading] = useState(false);
  const [bindings, setBindings] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [query, setQuery] = useState('');
  const [selectedKey, setSelectedKey] = useState(null);
  const [capture, setCapture] = useState(null); // Aktion, die auf die nächste Taste wartet
  const [onlyConflicts, setOnlyConflicts] = useState(false);

  const load = useCallback(async () => {
    setBindings(null);
    setError(null);
    try {
      const res = await window.electronAPI.getKeybinds(ownerKey);
      if (!res?.success) throw new Error(res?.error || 'Die Steuerung konnte nicht gelesen werden.');
      setBindings(res.bindings);
      setController(res.controller || null);
      setIcons(res.icons || {});
      if (presets) {
        const saved = await window.electronAPI.getControlPresets();
        setControls(saved?.controls || {});
      }
    } catch (err) {
      setError(err.message);
      setBindings([]);
    }
  }, [ownerKey]);
  useEffect(() => { load(); }, [load]);

  const byKey = useMemo(() => {
    const map = {};
    (bindings || []).forEach(b => { if (b.key !== UNBOUND) (map[b.key] ||= []).push(b); });
    return map;
  }, [bindings]);

  const assign = useCallback(async (id, next) => {
    setCapture(null);
    setNotice(null);
    try {
      const res = await window.electronAPI.setKeybind(ownerKey, id, next);
      if (!res?.success) throw new Error(res?.error || 'Speichern fehlgeschlagen.');
      setBindings(list => list.map(b => (b.id === id ? { ...b, key: next } : b)));
      // Im Modpack wird eine geänderte Taste zur Vorgabe (beim ersten Start), eine bestehende folgt ihr
      if (presets) savePresets('keys', { [id]: { value: next, force: Boolean(controls.keys?.[id]?.force) } });
    } catch (err) {
      setNotice(err.message);
    }
  }, [ownerKey, presets, controls]);

  async function savePresets(area, changes) {
    const res = await window.electronAPI.setControlPresets(area, changes);
    if (res?.success) setControls(res.controls);
    else setNotice(res?.error || 'Die Vorgabe konnte nicht gespeichert werden.');
  }

  const assignPad = async (id, input) => {
    setNotice(null);
    const res = await window.electronAPI.setControllerBind(ownerKey, id, input);
    if (!res?.success) { setNotice(res?.error || 'Speichern fehlgeschlagen.'); return; }
    setController(c => ({ ...c, actions: c.actions.map(a => (a.id === id ? { ...a, input, changed: true } : a)) }));
    if (presets) savePresets('controller', { [id]: { value: input, force: Boolean(controls.controller?.[id]?.force) } });
  };

  const saveRadial = async (actions) => {
    setNotice(null);
    const res = await window.electronAPI.setControllerRadial(ownerKey, actions);
    if (!res?.success) { setNotice(res?.error || 'Speichern fehlgeschlagen.'); return false; }
    setController(c => ({ ...c, radial: { ...c.radial, actions } }));
    return true;
  };

  const upload = async () => {
    const count = Object.keys(controls.keys || {}).length + Object.keys(controls.controller || {}).length;
    if (!count) {
      appAlert('Es gibt noch keine Vorgaben. Ändere eine Taste oder markiere Aktionen mit dem Knopf daneben, dann kannst du sie hochladen.', { warning: true });
      return;
    }
    if (!(await appConfirm('Die Vorgaben für Tastatur und Controller direkt ins Modpack hochladen, ohne neue Modpack-Version?', { title: 'Steuerung hochladen?', confirmLabel: 'Hochladen', cancelLabel: 'Abbrechen' }))) return;
    setUploading(true);
    const res = await window.electronAPI.uploadControlPresets();
    setUploading(false);
    appAlert(res?.success ? `${res.count} Vorgaben hochgeladen.` : (res?.error || 'Hochladen fehlgeschlagen.'), { warning: !res?.success });
  };

  // Auf die neue Taste oder Maustaste warten (Esc bricht ab)
  useEffect(() => {
    if (!capture) return undefined;
    const onKey = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') { setCapture(null); return; }
      const next = fromCode(e.code);
      if (next) assign(capture.id, next);
    };
    const onMouse = (e) => {
      if (e.target.closest?.('[data-capture-control]')) return;
      e.preventDefault();
      e.stopPropagation();
      const next = mouseId(e.button);
      if (next) assign(capture.id, next);
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('mousedown', onMouse, true);
    return () => { window.removeEventListener('keydown', onKey, true); window.removeEventListener('mousedown', onMouse, true); };
  }, [capture, assign]);

  if (bindings === null) return <div className="ctl-state"><RefreshCw size={22} className="spin" /><span>Lese die Steuerung aller Mods ...</span></div>;
  if (error) return <div className="ctl-state"><span>{error}</span></div>;

  // Doppelt belegt ist nur, was im selben Bereich auf derselben Taste liegt
  const sameKey = (b) => (b.key === UNBOUND ? [] : (byKey[b.key] || []).filter(o => o.id !== b.id));
  const clashes = (b) => sameKey(b).filter(o => (o.context || 'game') === (b.context || 'game'));
  const conflicts = (b) => clashes(b).length > 0;
  const describe = (o) => (CONTEXTS[o.context] ? `${o.name} (${CONTEXTS[o.context]})` : o.name);
  const needle = query.trim().toLowerCase();
  const shown = bindings.filter(b => (!selectedKey || b.key === selectedKey)
    && (!onlyConflicts || conflicts(b))
    && (!needle || `${b.name} ${b.group} ${keyLabel(b.key)}`.toLowerCase().includes(needle)));
  const groups = [...new Set(shown.map(b => b.group))].sort((a, b) => (a === 'Minecraft' ? -1 : b === 'Minecraft' ? 1 : a.localeCompare(b, 'de')));
  const conflictCount = bindings.filter(conflicts).length;

  const area = device === 'controller' ? 'controller' : 'keys';
  const presetCount = Object.keys(controls.keys || {}).length + Object.keys(controls.controller || {}).length;
  // Selbst gewählt, sonst der angeschlossene Controller, sonst der zuletzt im Spiel benutzte
  const padPlatform = platform || connectedPad || controller?.platform || 'xbox';
  const label = (input) => padLabel(input, padPlatform);
  const byInput = {};
  // Aktionen im Spiel zuerst, damit auf der Übersicht das Wichtigste steht
  [...(controller?.actions || [])].sort((a, b) => sectionRank(a.group) - sectionRank(b.group)).forEach(a => { if (a.input && a.input !== 'empty') (byInput[a.input] ||= []).push(a); });
  const padActions = (controller?.actions || []).filter(a => (!selectedInput || a.input === selectedInput) && (!needle || `${a.name} ${a.group} ${a.mod} ${a.hint} ${label(a.input)}`.toLowerCase().includes(needle)));
  const padGroups = [...new Set(padActions.map(a => a.group))].sort((a, b) => sectionRank(a) - sectionRank(b) || a.localeCompare(b, 'de'));
  const padInputs = Object.keys(PAD_NAMES).map(n => `controlify:${n}`);
  const radialName = (id) => controller?.radial?.names?.[id] || controller?.actions?.find(a => a.id === id)?.name || id.split(/[:/]/).pop().replace(/_/g, ' ');
  const visibleForPreset = device === 'controller' ? padActions.filter(a => a.input !== null).map(a => [a.id, a.input]) : shown.map(b => [b.id, b.key]);
  const presetBar = presets && (
    <div className="ctl-presetbar">
      <span>{presetCount === 1 ? '1 Vorgabe' : `${presetCount} Vorgaben`} fürs Modpack</span>
      <button type="button" className="btn-secondary ctl-chip" disabled={!visibleForPreset.length} onClick={() => savePresets(area, Object.fromEntries(visibleForPreset.map(([id, value]) => [id, { value, force: Boolean(controls[area]?.[id]?.force) }])))}>
        <Share2 size={13} /><span>Alle {visibleForPreset.length} angezeigten vorgeben</span>
      </button>
      <button type="button" className="btn-secondary ctl-chip" disabled={!visibleForPreset.length} onClick={() => savePresets(area, Object.fromEntries(visibleForPreset.map(([id]) => [id, null])))}>
        <RotateCcw size={13} /><span>Angezeigte nicht vorgeben</span>
      </button>
      <button type="button" className="btn-secondary ctl-chip" onClick={upload} disabled={uploading}>
        {uploading ? <RefreshCw size={13} className="spin" /> : <UploadCloud size={13} />}<span>Jetzt hochladen</span>
      </button>
    </div>
  );
  const presetFor = (kind, id, value) => presets && (
    <PresetButton preset={controls[kind]?.[id]} disabled={value === null} onChange={(force) => savePresets(kind, { [id]: force === null ? null : { value, force } })} />
  );
  const tabs = (
    <div className="segmented-control ctl-tabs">
      {[['keys', 'Tastatur & Maus', Keyboard], ['controller', 'Controller', Gamepad2]].map(([id, label, Icon]) => (
        <button key={id} type="button" className={`segmented-control-btn ${device === id ? 'active' : ''}`} onClick={() => { setDevice(id); setCapture(null); setQuery(''); }}>
          <Icon size={14} /><span>{label}</span>
        </button>
      ))}
    </div>
  );

  if (device === 'controller' && !controller) {
    return (
      <div className="ctl">
        {tabs}
        <div className="ctl-state"><Gamepad2 size={28} /><span>Hier ist die Mod Controlify nicht installiert. Mit ihr siehst und änderst du an dieser Stelle die Controller-Belegung.</span></div>
      </div>
    );
  }

  if (device === 'controller') {
    return (
      <div className="ctl">
        <div className="ctl-tabrow">
        {tabs}
        <div className="segmented-control ctl-tabs ctl-subtabs">
          {[['binds', 'Tasten', Gamepad2], ['radial', 'Auswahlrad', CircleDot]].map(([id, label, Icon]) => (
            <button key={id} type="button" className={`segmented-control-btn ${padView === id ? 'active' : ''}`} onClick={() => setPadView(id)}>
              <Icon size={13} /><span>{label}</span>
            </button>
          ))}
        </div>
        </div>
        {padView === 'radial' ? (
          <RadialEditor
            radial={controller.radial}
            nameOf={radialName}
            opener={controller.actions.find(a => a.id === 'controlify:radial_menu')}
            platform={padPlatform}
            padLabel={label}
            disabled={!controller.hasProfile || !controller.radial?.actions}
            onSave={saveRadial}
          />
        ) : (
          <div className="ctl-pad-board">
            <SvgPadDiagram source={PAD_ART[padPlatform] || PAD_ART.xbox} platform={PAD_ART[padPlatform] ? padPlatform : 'xbox'} byInput={byInput} selected={selectedInput} onSelect={setSelectedInput} labelFor={label} />
          </div>
        )}
        <div className="ctl-toolbar">
          <Dropdown value={padPlatform} onChange={(e) => setPlatform(e.target.value)} aria-label="Symbole für Controller" style={{ width: '150px', height: '36px', fontSize: '12.5px' }}>
            <option value="xbox">Xbox</option>
            <option value="ps">PlayStation</option>
            <option value="switch">Switch</option>
            <option value="steamdeck">Steam Deck</option>
            <option value="steamcontroller">Steam Controller</option>
          </Dropdown>
          {padView === 'binds' && selectedInput && (
            <button type="button" className="btn-secondary ctl-chip on" onClick={() => setSelectedInput(null)}>
              <Gamepad2 size={13} /><span>{label(selectedInput)}</span><X size={13} />
            </button>
          )}
          {padView === 'binds' && (
            <label className="shots-search">
              <Search size={15} />
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Aktion, Mod oder Taste suchen" aria-label="Controller-Belegung suchen" />
            </label>
          )}
          <button type="button" className="btn-secondary shots-icon-btn" onClick={load} title="Neu laden" aria-label="Neu laden"><RefreshCw size={15} /></button>
        </div>
        {padView === 'binds' && presetBar}
        {!controller.hasProfile && <div className="ai-error"><AlertTriangle size={14} /><span>Controlify hat hier noch kein Profil. Zum Ändern starte das Spiel einmal mit angeschlossenem Controller.</span></div>}
        {notice && <div className="ai-error"><AlertTriangle size={14} /><span>{notice}</span></div>}
        {padView === 'binds' && <div className="ctl-list">
          {padGroups.map(group => (
            <div key={group}>
              <h4>{group}</h4>
              {padActions.filter(a => a.group === group).map(a => (
                <div key={a.id} className="ctl-action">
                  <div className="ctl-name">
                    <span>{a.name}</span>
                    <ModTag name={a.mod} icons={icons} />
                    {selectedInput && <em className="ctl-context">{a.group}</em>}
                    {a.changed && <em className="ctl-context">geändert</em>}
                    {a.hint && <small className="calm" title={a.hint}>{a.hint}</small>}
                  </div>
                  {presetFor('controller', a.id, a.input)}
                  <PadGlyph platform={padPlatform} input={a.input} />
                  <Dropdown value={a.input || ''} onChange={(e) => e.target.value && assignPad(a.id, e.target.value)} disabled={!controller.hasProfile} aria-label={`Taste für ${a.name}`} style={{ width: '210px', height: '32px', fontSize: '12px' }}>
                    {a.input === null && <option value="">Standard der Mod</option>}
                    <option value="empty">Nicht belegt</option>
                    {(a.input && a.input !== 'empty' && !padInputs.includes(a.input) ? [a.input, ...padInputs] : padInputs).map(input => <option key={input} value={input}>{label(input)}</option>)}
                  </Dropdown>
                </div>
              ))}
            </div>
          ))}
          {!padActions.length && <div className="ctl-state"><span>Nichts gefunden.</span></div>}
        </div>}
      </div>
    );
  }

  const cap = (item, idx) => {
    if (!item.id) return <span key={idx} className="ctl-key empty" style={{ flexGrow: item.w, flexBasis: 0 }} />;
    // Im normalen Spiel zuerst
    const used = [...(byKey[item.id] || [])].sort((a, b) => (a.context === 'game' ? 0 : 1) - (b.context === 'game' ? 0 : 1));
    const clash = used.some(conflicts);
    return (
      <button
        key={item.id}
        type="button"
        className={`ctl-key ${used.length ? 'used' : ''} ${clash ? 'multi' : ''} ${selectedKey === item.id ? 'selected' : ''}`}
        style={{ flexGrow: item.w, flexBasis: 0 }}
        title={used.length ? used.map(b => `${describe(b)} - ${b.group}`).join('\n') : 'Nicht belegt'}
        onClick={() => setSelectedKey(selectedKey === item.id ? null : item.id)}
      >
        <span>{item.label}</span>
        {used.length > 0 && <small>{used.length === 1 ? used[0].name : clash ? `${used.length} Aktionen` : `${used[0].name} +${used.length - 1}`}</small>}
      </button>
    );
  };

  return (
    <div className="ctl">
      {tabs}
      <div className="ctl-board">
        <div className="ctl-keyboard">
          <div className="ctl-main">{ROWS.map((row, i) => <div key={i} className="ctl-row">{row.map(cap)}</div>)}</div>
          {BLOCKS.map((block, b) => <div key={b} className="ctl-block">{block.map((row, i) => <div key={i} className="ctl-row">{row.map(cap)}</div>)}</div>)}
        </div>
        <MouseDiagram byKey={byKey} selected={selectedKey} onSelect={setSelectedKey} nameOf={(b) => b.name} />
      </div>

      <div className="ctl-toolbar">
        <label className="shots-search">
          <Search size={15} />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Aktion, Mod oder Taste suchen" aria-label="Steuerung suchen" />
        </label>
        <button type="button" className={`btn-secondary ctl-chip ${onlyConflicts ? 'on' : ''}`} aria-pressed={onlyConflicts} onClick={() => setOnlyConflicts(v => !v)}>
          <AlertTriangle size={13} /><span>Doppelt belegt ({conflictCount})</span>
        </button>
        {selectedKey && (
          <button type="button" className="btn-secondary ctl-chip on" onClick={() => setSelectedKey(null)}>
            <Keyboard size={13} /><span>{keyLabel(selectedKey)}</span><X size={13} />
          </button>
        )}
        <button type="button" className="btn-secondary shots-icon-btn" onClick={load} title="Neu laden" aria-label="Neu laden"><RefreshCw size={15} /></button>
      </div>
      {presetBar}
      {notice && <div className="ai-error"><AlertTriangle size={14} /><span>{notice}</span></div>}

      <div className="ctl-list">
        {selectedKey && shown.length === 0 && <div className="ctl-state"><span>Auf {keyLabel(selectedKey)} liegt nichts. Wähle bei einer Aktion „Ändern“ und drück die Taste.</span></div>}
        {groups.map(group => (
          <div key={group}>
            <h4>{group}</h4>
            {shown.filter(b => b.group === group).map(b => (
              <div key={b.id} className={`ctl-action ${conflicts(b) ? 'conflict' : ''}`}>
                <div className="ctl-name">
                  <span>{b.name}</span>
                  <ModTag name={b.group} icons={icons} />
                  {CONTEXTS[b.context] && <em className="ctl-context">{CONTEXTS[b.context]}</em>}
                  {conflicts(b) && <small>doppelt mit: {clashes(b).map(o => o.name).slice(0, 3).join(', ')}</small>}
                  {sameKey(b).length > clashes(b).length && <small className="calm">gleiche Taste: {sameKey(b).filter(o => !clashes(b).includes(o)).map(describe).slice(0, 3).join(', ')}</small>}
                </div>
                {presetFor('keys', b.id, b.key)}
                {capture?.id === b.id ? (
                  <button type="button" data-capture-control className="btn-secondary ctl-bind waiting" onClick={() => setCapture(null)}>Taste drücken ... (Esc bricht ab)</button>
                ) : (
                  <button type="button" className={`btn-secondary ctl-bind ${b.key === UNBOUND ? 'none' : ''}`} onClick={() => setCapture(b)} title="Ändern">{keyLabel(b.key)}</button>
                )}
                <button type="button" className="ai-icon-btn" onClick={() => assign(b.id, UNBOUND)} disabled={b.key === UNBOUND} title="Belegung entfernen" aria-label={`${b.name}: Belegung entfernen`}><Ban size={14} /></button>
              </div>
            ))}
          </div>
        ))}
        {!selectedKey && shown.length === 0 && <div className="ctl-state"><span>Nichts gefunden.</span></div>}
      </div>
    </div>
  );
}

// Dieselbe Ansicht als Vollbild-Ebene über dem ganzen Fenster, für die Instanz- und Serverseite.
// Sie wächst beim Öffnen aus der Mitte auf, der Hintergrund verschwimmt; Zurück unten rechts oder Esc schließt.
export function ControlsPage({ ownerKey, name, onClose }) {
  const [closing, setClosing] = useState(false);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const close = useCallback(() => {
    setClosing(true);
    setTimeout(() => closeRef.current(), 220);
  }, []);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !e.defaultPrevented) close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close]);
  return createPortal(
    <div className={`ctl-full ${closing ? 'closing' : ''}`}>
      <div className="ctl-full-panel" role="dialog" aria-label={`Steuerung ${name}`}>
        <div className="ctl-page-head">
          <h1 className="app-page-title" style={{ margin: 0 }}>Steuerung</h1>
          <p className="app-page-subtitle" style={{ margin: '2px 0 0' }}>{name}</p>
        </div>
        <ControlsView ownerKey={ownerKey} />
        <BackButton label="Zurück" onClick={close} className="ctl-full-back" />
      </div>
    </div>,
    document.body
  );
}
