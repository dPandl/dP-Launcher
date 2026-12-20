import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Ban, Box, Check, Circle, CircleDot, Gamepad2, Keyboard, RefreshCw, Repeat, RotateCcw, Search, Share2, UploadCloud, X } from 'lucide-react';
import Dropdown from './common/Dropdown';
import { detectPlatform, getInputGlyph } from '../utils/controllerPrompts';
import { appAlert, appConfirm } from '../utils/appDialog';
import { countPresets, diffPresets, findStale, isStale, staleSummary } from '../utils/controlsPresets.js';
import { createPortal } from 'react-dom';
import BackButton from './common/BackButton';
import { registerBackHandler } from '../utils/navigation';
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

import { BLOCKS, MOUSE, PAD_NAMES, ROWS, UNBOUND, k, keyLabel, padLabel } from '../utils/keyNames.js';
import { padInputsOf } from '../utils/padInput.js';
export { keyLabel };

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
// current: die jetzt eingestellte Taste; staleLabel: Name der abweichenden Vorgabe
function PresetButton({ preset, current, area, staleLabel, disabled, onChange }) {
  const stale = isStale(area, preset, current);
  const [Icon, label, cls, title] = stale
    ? [AlertTriangle, staleLabel, 'stale', 'Die Vorgabe passt nicht mehr zur eingestellten Taste. Klicken: die jetzt eingestellte Taste vorgeben (Immer/Beim ersten Start bleibt).']
    : !preset
    ? [Circle, 'Nicht vorgeben', '', 'Die Spieler behalten ihre Taste. Klicken: beim ersten Start vorgeben.']
    : preset.force
      ? [Repeat, 'Immer', 'force', 'Wird bei jedem Start gesetzt. Klicken: nicht mehr vorgeben.']
      : [Share2, 'Vorgeben', 'on', 'Gilt beim ersten Start, danach gehört die Taste dem Spieler. Klicken: immer überschreiben.'];
  return (
    <button type="button" className={`btn-secondary ctl-preset ${cls}`} title={title} disabled={disabled} onClick={() => onChange(stale ? Boolean(preset.force) : !preset ? false : preset.force ? null : true)}>
      <Icon size={12} /><span>{label}</span>
    </button>
  );
}

// Am Handy gibt es keine Tastatur zum Drücken, die neue Taste tippt man hier an
function KeyChooser({ action, onPick, onClose }) {
  const keys = [...ROWS.flat(), ...BLOCKS.flat(2)].filter(item => item.id);
  return createPortal(
    <div className="modal-overlay ctl-chooser" data-capture-control onClick={onClose}>
      <div className="modal-content" role="dialog" aria-label="Taste wählen" onClick={(e) => e.stopPropagation()}>
        <div className="ctl-chooser-head">
          <strong>{action.name}</strong>
          <button type="button" className="ai-icon-btn" onClick={onClose} aria-label="Schließen"><X size={16} /></button>
        </div>
        <h5>Maus</h5>
        <div className="ctl-chooser-keys">{MOUSE.map(([id, name]) => <button key={id} type="button" className={`ctl-key ${action.key === id ? 'selected' : ''}`} onClick={() => onPick(id)}>{name}</button>)}</div>
        <h5>Tastatur</h5>
        <div className="ctl-chooser-keys">{keys.map(item => <button key={item.id} type="button" className={`ctl-key ${action.key === item.id ? 'selected' : ''}`} onClick={() => onPick(item.id)}>{keyLabel(item.id)}</button>)}</div>
      </div>
    </div>,
    document.body
  );
}

// presets: in der Testinstanz festlegen, was das Modpack den Spielern vorgibt
export default function ControlsView({ ownerKey, presets = false }) {
  const [controller, setController] = useState(null);
  const [icons, setIcons] = useState({});
  const [device, setDevice] = useState('keys');
  const [selectedInput, setSelectedInput] = useState(null);
  const [focusKey, setFocusKey] = useState(null);
  const opened = useRef(false);
  const [padView, setPadView] = useState('binds'); // 'binds' oder 'radial'
  const [platform, setPlatform] = useState(null); // null = automatisch
  const connectedPad = useConnectedPad();
  const [controls, setControls] = useState({});
  const [published, setPublished] = useState(null); // zuletzt bekannter hochgeladener Stand, null = unbekannt
  const [flash, setFlash] = useState(null);
  const controlsRef = useRef({});
  const queue = useRef(Promise.resolve());
  const flashTimer = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [bindings, setBindings] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [query, setQuery] = useState('');
  const [selectedKey, setSelectedKey] = useState(null);
  const [capture, setCapture] = useState(null); // Aktion, die auf die nächste Taste wartet
  const [onlyConflicts, setOnlyConflicts] = useState(false);
  const [onlyStale, setOnlyStale] = useState(false);

  const load = useCallback(async () => {
    setBindings(null);
    setError(null);
    try {
      const res = await window.electronAPI.getKeybinds(ownerKey);
      if (!res?.success) throw new Error(res?.error || 'Die Steuerung konnte nicht gelesen werden.');
      setBindings(res.bindings);
      setController(res.controller || null);
      // Im TV-Modus sitzt man mit dem Controller davor: beim Öffnen gleich dessen Belegung zeigen
      if (!opened.current && res.controller && document.documentElement.classList.contains('tv-mode')) setDevice('controller');
      opened.current = true;
      setIcons(res.icons || {});
      if (presets) {
        const saved = await window.electronAPI.getControlPresets();
        controlsRef.current = saved?.controls || {};
        setControls(controlsRef.current);
        setPublished(saved?.published || null);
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
      if (presets) savePresets('keys', (c) => ({ [id]: { value: next, force: Boolean(c.keys?.[id]?.force) } }));
    } catch (err) {
      setNotice(err.message);
    }
  }, [ownerKey, presets]);

  // Speichert nacheinander (nie zwei gleichzeitig). changes darf eine Funktion sein, die den dann
  // aktuellen Stand bekommt, damit eine schnelle zweite Änderung die erste nicht überschreibt.
  // Gibt true zurück, wenn gespeichert wurde.
  function savePresets(area, changes) {
    const run = async () => {
      try {
        const res = await window.electronAPI.setControlPresets(area, typeof changes === 'function' ? changes(controlsRef.current) : changes);
        if (res?.success) { controlsRef.current = res.controls; setControls(res.controls); return true; }
        setNotice(res?.error || 'Die Vorgabe konnte nicht gespeichert werden.');
      } catch (err) {
        setNotice(err?.message || 'Die Vorgabe konnte nicht gespeichert werden.');
      }
      return false;
    };
    const next = queue.current.then(run);
    queue.current = next;
    return next;
  }
  const showFlash = (text) => {
    setFlash(text);
    clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlash(null), 2500);
  };
  useEffect(() => () => clearTimeout(flashTimer.current), []);

  const assignPad = async (id, input) => {
    setNotice(null);
    const res = await window.electronAPI.setControllerBind(ownerKey, id, input);
    if (!res?.success) { setNotice(res?.error || 'Speichern fehlgeschlagen.'); return; }
    setController(c => ({ ...c, actions: c.actions.map(a => (a.id === id ? { ...a, input, changed: true } : a)) }));
    if (presets) savePresets('controller', (c) => ({ [id]: { value: input, force: Boolean(c.controller?.[id]?.force) } }));
  };

  const saveRadial = async (actions) => {
    setNotice(null);
    const res = await window.electronAPI.setControllerRadial(ownerKey, actions);
    if (!res?.success) { setNotice(res?.error || 'Speichern fehlgeschlagen.'); return false; }
    setController(c => ({ ...c, radial: { ...c.radial, actions } }));
    // Eine bestehende Vorgabe folgt dem geänderten Rad
    if (presets && controlsRef.current.radial?.menu) savePresets('radial', (c) => (c.radial?.menu ? { menu: { value: JSON.stringify(actions), force: Boolean(c.radial.menu.force) } } : {}));
    return true;
  };

  const upload = async () => {
    await queue.current; // erst fertig speichern, dann hochladen
    const draft = controlsRef.current;
    const count = countPresets(draft);
    const diff = diffPresets(draft, published);
    if (!count && !diff?.total) {
      appAlert('Es gibt noch keine Vorgaben. Ändere eine Taste oder markiere Aktionen mit dem Knopf daneben, dann kannst du sie hochladen.', { warning: true });
      return;
    }
    const staleList = findStale(draft, currentValues);
    const staleText = staleSummary(staleList, staleName, staleLabel);
    if (!(await appConfirm(`${staleText ? `${staleText}\n\n` : ''}Die Vorgaben für Tastatur und Controller direkt ins Modpack hochladen, ohne neue Modpack-Version?`, { title: 'Steuerung hochladen?', confirmLabel: 'Hochladen', cancelLabel: 'Abbrechen' }))) return;
    setUploading(true);
    let res;
    try { res = await window.electronAPI.uploadControlPresets(); } catch (err) { res = { success: false, error: err?.message }; }
    setUploading(false);
    if (res?.success && res.controls) setPublished(res.controls);
    const done = diff ? `${diff.total === 1 ? '1 Änderung' : `${diff.total} Änderungen`} hochgeladen (${res?.count ?? count} Vorgaben insgesamt).` : `${res?.count ?? count} Vorgaben hochgeladen.`;
    appAlert(res?.success ? done : (res?.error || 'Hochladen fehlgeschlagen.'), { warning: !res?.success });
  };

  // Auf die neue Taste oder Maustaste warten (Esc bricht ab)
  useEffect(() => {
    if (!capture || window.electronAPI?.companion) return undefined;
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
  // Was gerade eingestellt ist (null = unbekannt), zum Abgleich mit den Vorgaben
  const currentValues = {
    keys: Object.fromEntries(bindings.map(b => [b.id, b.key])),
    controller: Object.fromEntries((controller?.actions || []).filter(a => a.input !== null).map(a => [a.id, a.input])),
    radial: { menu: controller?.radial?.actions ? JSON.stringify(controller.radial.actions) : null }
  };
  const staleList = presets ? findStale(controls, currentValues) : [];
  // Abweichungen zählen nur für den Bereich, der gerade offen ist
  const openArea = device === 'keys' ? 'keys' : padView === 'radial' ? 'radial' : 'controller';
  const staleOpen = staleList.filter(s => s.area === openArea);
  const staleIds = new Set(staleOpen.map(s => s.id));
  const staleKeysN = staleList.filter(s => s.area === 'keys').length;
  const staleRadialN = staleList.filter(s => s.area === 'radial').length;
  const staleBindsN = staleList.length - staleKeysN - staleRadialN;
  if (onlyStale && !staleOpen.length) setOnlyStale(false);
  const staleFilter = onlyStale && staleOpen.length > 0;
  const needle = query.trim().toLowerCase();
  const shown = bindings.filter(b => (!selectedKey || b.key === selectedKey)
    && (!onlyConflicts || conflicts(b))
    && (!staleFilter || staleIds.has(b.id))
    && (!needle || `${b.name} ${b.group} ${keyLabel(b.key)}`.toLowerCase().includes(needle)));
  const groups = [...new Set(shown.map(b => b.group))].sort((a, b) => (a === 'Minecraft' ? -1 : b === 'Minecraft' ? 1 : a.localeCompare(b, 'de')));
  const conflictCount = bindings.filter(conflicts).length;
  const resetFilters = () => { setQuery(''); setOnlyConflicts(false); setOnlyStale(false); };
  // Neue Auswahl zeigt alles auf der Taste; Abwählen (null) lässt die Filter in Ruhe
  const pickKey = (id) => { if (id) resetFilters(); setSelectedKey(id); };
  const pickInput = (id) => { if (id) { setQuery(''); setOnlyStale(false); } setSelectedInput(id); };
  const hiddenOnKey = selectedKey && shown.length === 0 ? (byKey[selectedKey] || []) : [];

  const area = device === 'controller' ? 'controller' : 'keys';
  const presetCount = ['keys', 'controller', 'radial'].reduce((n, a) => n + Object.keys(controls[a] || {}).length, 0);
  // Selbst gewählt, sonst der angeschlossene Controller, sonst der zuletzt im Spiel benutzte
  const padPlatform = platform || connectedPad || controller?.platform || 'xbox';
  const label = (input) => padLabel(input, padPlatform);
  const byInput = {};
  // Aktionen im Spiel zuerst, damit auf der Übersicht das Wichtigste steht
  [...(controller?.actions || [])].sort((a, b) => sectionRank(a.group) - sectionRank(b.group)).forEach(a => { padInputsOf(a.input).forEach(i => (byInput[i] ||= []).push(a)); });
  const padActions = (controller?.actions || []).filter(a => (!selectedInput || padInputsOf(a.input).includes(selectedInput)) && (!staleFilter || openArea !== 'controller' || staleIds.has(a.id)) && (!needle || `${a.name} ${a.group} ${a.mod} ${a.hint} ${label(a.input)}`.toLowerCase().includes(needle)));
  const padGroups = [...new Set(padActions.map(a => a.group))].sort((a, b) => sectionRank(a) - sectionRank(b) || a.localeCompare(b, 'de'));
  const padInputs = Object.keys(PAD_NAMES).map(n => `controlify:${n}`);
  const radialName = (id) => controller?.radial?.names?.[id] || controller?.actions?.find(a => a.id === id)?.name || id.split(/[:/]/).pop().replace(/_/g, ' ');
  const visibleForPreset = device === 'controller' ? padActions.filter(a => a.input !== null).map(a => [a.id, a.input]) : shown.map(b => [b.id, b.key]);
  const diff = presets ? diffPresets(controls, published) : null;
  const staleName = (item) => (item.area === 'keys' ? `Tastatur: ${bindings.find(b => b.id === item.id)?.name || item.id}` : item.area === 'controller' ? `Controller: ${controller?.actions?.find(a => a.id === item.id)?.name || item.id}` : 'Auswahlrad');
  const staleLabel = (item, value) => (item.area === 'keys' ? keyLabel(value) : item.area === 'controller' ? label(value) : 'anderes Rad');
  const adoptStale = async () => {
    let ok = true;
    for (const a of ['keys', 'controller', 'radial']) {
      const items = staleOpen.filter(s => s.area === a);
      if (items.length) ok = (await savePresets(a, (c) => Object.fromEntries(items.map(s => [s.id, { value: s.current, force: Boolean(c[a]?.[s.id]?.force) }])))) && ok;
    }
    if (ok) showFlash(`${staleOpen.length} übernommen`);
  };
  // Kein grünes „Alles hochgeladen“, solange Vorgaben von den eingestellten Tasten abweichen
  const presetStatus = presets && diff && (diff.total > 0 || !staleList.length) && (diff.total === 0
    ? <span className="ctl-chip ok"><Check size={13} /><span>Alles hochgeladen</span></span>
    : <span className="ctl-chip warn"><AlertTriangle size={13} /><span>{diff.total === 1 ? '1 Änderung' : `${diff.total} Änderungen`} noch nicht hochgeladen</span></span>);
  const areaText = { keys: 'Tastatur & Maus', controller: 'Controller-Tasten', radial: 'Auswahlrad' }[openArea];
  const staleButton = presets && staleOpen.length > 0 && (
    <button type="button" className="btn-secondary ctl-chip warn" onClick={adoptStale} title={`Setzt bei den abweichenden Vorgaben im Bereich ${areaText} die jetzt eingestellte Taste. Andere Bereiche bleiben unberührt. Immer/Beim ersten Start bleibt.`}>
      <AlertTriangle size={13} /><span>{staleOpen.length} abweichende übernehmen</span>
    </button>
  );
  const staleToggle = presets && openArea !== 'radial' && staleOpen.length > 0 && (
    <button type="button" className={`btn-secondary ctl-chip ${staleFilter ? 'on' : ''}`} aria-pressed={staleFilter} onClick={() => setOnlyStale(v => !v)}>
      <AlertTriangle size={13} /><span>Nur abweichende zeigen ({staleOpen.length})</span>
    </button>
  );
  const badge = (n, text) => presets && n > 0 && <b className="ctl-badge" title={text} aria-label={text}>{n}</b>;
  const abw = (n) => `${n} ${n === 1 ? 'abweichende Vorgabe' : 'abweichende Vorgaben'}`;
  const presetBar = presets && (
    <div className="ctl-presetbar">
      <span>{presetCount === 1 ? '1 Vorgabe' : `${presetCount} Vorgaben`} fürs Modpack</span>
      {presetStatus}
      {staleButton}
      {staleToggle}
      <button type="button" className={`btn-secondary ctl-chip ${flash ? 'ok' : ''}`} disabled={!visibleForPreset.length} onClick={async () => { const n = visibleForPreset.length; if (await savePresets(area, (c) => Object.fromEntries(visibleForPreset.map(([id, value]) => [id, { value, force: Boolean(c[area]?.[id]?.force) }])))) showFlash(`${n} vorgegeben`); }}>
        {flash ? <Check size={13} /> : <Share2 size={13} />}<span>{flash || `Alle ${visibleForPreset.length} angezeigten vorgeben`}</span>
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
    <PresetButton preset={controls[kind]?.[id]} current={value} area={kind} staleLabel={kind === 'radial' ? 'Vorgabe veraltet' : (controls[kind]?.[id] ? `Vorgabe: ${staleLabel({ area: kind }, controls[kind][id].value)}` : '')} disabled={value === null} onChange={(force) => savePresets(kind, { [id]: force === null ? null : { value, force } })} />
  );
  const tabs = (
    <div className="segmented-control ctl-tabs">
      {[['keys', 'Tastatur & Maus', Keyboard], ['controller', 'Controller', Gamepad2]].map(([id, label, Icon]) => (
        <button key={id} type="button" className={`segmented-control-btn ${device === id ? 'active' : ''}`} onClick={() => { setDevice(id); setCapture(null); setQuery(''); setOnlyStale(false); }}>
          <Icon size={14} /><span>{label}</span>{id === 'keys' ? badge(staleKeysN, abw(staleKeysN)) : badge(staleBindsN + staleRadialN, abw(staleBindsN + staleRadialN))}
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
            <button key={id} type="button" className={`segmented-control-btn ${padView === id ? 'active' : ''}`} onClick={() => { setPadView(id); setOnlyStale(false); }}>
              <Icon size={13} /><span>{label}</span>{id === 'binds' ? badge(staleBindsN, abw(staleBindsN)) : badge(staleRadialN, abw(staleRadialN))}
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
            <SvgPadDiagram source={PAD_ART[padPlatform] || PAD_ART.xbox} platform={PAD_ART[padPlatform] ? padPlatform : 'xbox'} byInput={byInput} selected={selectedInput} onSelect={pickInput} labelFor={label} />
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
        {presets && padView === 'radial' && (
          <div className="ctl-presetbar">
            <span>Auswahlrad fürs Modpack</span>
            {presetStatus}
            {staleButton}
            {presetFor('radial', 'menu', controller.radial?.actions ? JSON.stringify(controller.radial.actions) : null)}
            <button type="button" className="btn-secondary ctl-chip" onClick={upload} disabled={uploading}>
              {uploading ? <RefreshCw size={13} className="spin" /> : <UploadCloud size={13} />}<span>Jetzt hochladen</span>
            </button>
          </div>
        )}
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
        onClick={() => pickKey(selectedKey === item.id ? null : item.id)}
        onFocus={() => setFocusKey(item.id)}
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
        <MouseDiagram byKey={byKey} selected={selectedKey} onSelect={pickKey} nameOf={(b) => b.name} />
      </div>
      {/* Nur im TV-Modus sichtbar: auf den Tasten ist zu wenig Platz, und einen Tooltip gibt es mit dem Controller nicht */}
      <div className="ctl-focusinfo" aria-live="polite">
        {focusKey
          ? <><strong>{keyLabel(focusKey)}</strong><span>{(byKey[focusKey] || []).map(b => `${describe(b)} (${b.group})`).join(', ') || 'Nicht belegt'}</span></>
          : <span>Wähle eine Taste, um zu sehen, was darauf liegt.</span>}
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

      {capture && window.electronAPI?.companion && <KeyChooser action={capture} onPick={(id) => assign(capture.id, id)} onClose={() => setCapture(null)} />}

      <div className="ctl-list">
        {hiddenOnKey.length > 0 && (
          <div className="ctl-state">
            <span>Auf {keyLabel(selectedKey)} liegt: {hiddenOnKey.map(b => b.name).join(', ')}. Die Suche oder der Filter blendet es aus.</span>
            <button type="button" className="btn-secondary ctl-chip" onClick={resetFilters}><RotateCcw size={13} /><span>Filter zurücksetzen</span></button>
          </div>
        )}
        {selectedKey && shown.length === 0 && hiddenOnKey.length === 0 && <div className="ctl-state"><span>Auf {keyLabel(selectedKey)} liegt nichts. Wähle bei einer Aktion „Ändern“ und drück die Taste.</span></div>}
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
                  <button type="button" data-capture-control className="btn-secondary ctl-bind waiting" onClick={() => setCapture(null)}>{window.electronAPI?.companion ? 'Taste wählen ...' : 'Taste drücken ... (Esc bricht ab)'}</button>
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
  // B am Controller schließt diese Ebene, nicht die Seite dahinter
  // Ohne Beschriftung: die Ebene hat ihren eigenen Zurück-Knopf, der globale bleibt weg
  useEffect(() => registerBackHandler(close, null), [close]);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !e.defaultPrevented) close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close]);
  return createPortal(
    <div className={`ctl-full ${closing ? 'closing' : ''}`}>
      <div className="ctl-full-panel" role="dialog" aria-modal="true" aria-label={`Steuerung ${name}`}>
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
