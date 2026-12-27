import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Box, Check, CircleDot, Gamepad2, Hand, Info, Plus, RefreshCw, RotateCcw, Search, X } from 'lucide-react';
import Dropdown from '../common/Dropdown';
import SvgPadDiagram from './SvgPadDiagram';
import RadialEditor from './RadialEditor';
import { getInputGlyph } from '../../utils/controllerPrompts';
import { registerBackHandler } from '../../utils/navigation';
import { appConfirm } from '../../utils/appDialog';
import { inputsOnPad, padLabel } from '../../utils/keyNames.js';
import { BUTTONS, EXTRA_BUTTONS, STICKS } from '../../utils/padInput.js';
import { presetsIn } from '../../utils/controlsPresets.js';
import steamdeckSvg from '../../assets/controller/steamdeck.svg?raw';
import steamControllerSvg from '../../assets/controller/steamcontroller.svg?raw';
import xboxSvg from '../../assets/controller/xbox.svg?raw';
import playstationSvg from '../../assets/controller/playstation.svg?raw';
import switchSvg from '../../assets/controller/switch.svg?raw';

// Controller-Belegung der Mod dPController: fertige Belegungen, Tasten je Ebene und Auswahlräder.
// Gespeichert wird im Hauptprozess (dpController.js); er prüft jede Änderung und fragt nach, wenn etwas verdrängt würde.

// Selbst gezeichnete Controller je Familie
const PAD_ART = { xbox: xboxSvg, ps: playstationSvg, switch: switchSvg, steamdeck: steamdeckSvg, steamcontroller: steamControllerSvg };
const STORE_ORDER = ['bindings', 'flyBindings', 'modBindings'];

// Was gerade eingestellt ist, zum Abgleich mit den Vorgaben des Modpacks
export function padValues(controller) {
  const out = { layout: {}, bindings: {}, flyBindings: {}, modBindings: {}, wheels: {}, currentLayout: controller?.layout };
  if (!controller || controller.missing) return out;
  if (controller.layouts?.length) out.layout.preset = controller.layout;
  controller.actions.forEach(a => { out[a.store][a.id] = a.inputs.join(','); });
  controller.wheels.forEach(w => { out.wheels[w.id] = w.entries; });
  return out;
}

// Von welcher Mod eine Aktion kommt, mit deren Icon
export function ModTag({ name, icons }) {
  return (
    <span className="ctl-mod">
      {icons[name] ? <img src={icons[name]} alt="" draggable={false} /> : <Box size={12} />}
      <span>{name}</span>
    </span>
  );
}

function PadGlyph({ platform, input }) {
  const src = getInputGlyph(platform, input);
  return src ? <img src={src} alt="" className="ctl-glyph" draggable={false} /> : <Gamepad2 size={18} aria-hidden="true" />;
}

const Note = ({ warn, children }) => (
  <div className={warn ? 'ai-error' : 'ctl-note'}>{warn ? <AlertTriangle size={14} /> : <Info size={14} />}<span>{children}</span></div>
);

// Taste aussuchen: zeigt gleich, was schon darauf liegt
function PadChooser({ action, title, platform, occupant, reserved, onPick, onClose }) {
  useEffect(() => registerBackHandler(onClose, 'Schließen'), []);
  const known = [...BUTTONS, ...(action.allowStick ? STICKS : [])];
  return createPortal(
    <div className="modal-overlay pad-chooser" onClick={onClose}>
      <div className="modal-content" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="pad-chooser-head">
          <div><strong>{action.name}</strong><small>{title}</small></div>
          <button type="button" className="ai-icon-btn" onClick={onClose} aria-label="Schließen"><X size={16} /></button>
        </div>
        <div className="pad-chooser-keys">
          {known.map(input => {
            const blocked = reserved[input];
            const used = occupant(input);
            const own = action.inputs.includes(input);
            return (
              <button key={input} type="button" className={`ctl-pad-key ${own ? 'selected' : used ? 'used' : ''}`} disabled={Boolean(blocked) && !own} title={blocked || undefined} onClick={() => onPick(input)}>
                <PadGlyph platform={platform} input={input} />
                <span><strong>{padLabel(input, platform)}</strong><small>{blocked && !own ? blocked : own ? 'Liegt schon hier' : used || 'frei'}</small></span>
              </button>
            );
          })}
        </div>
      </div>
    </div>,
    document.body
  );
}

// Auswahl als Karten: fertige Belegung oder Auswahlrad
function Cards({ label, items, value, disabled, onPick, children }) {
  return (
    <div className="ctl-cards" role="group" aria-label={label}>
      {items.map(item => (
        <button key={item.id} type="button" className={`ctl-card ${value === item.id ? 'on' : ''}`} aria-pressed={value === item.id} disabled={disabled} onClick={() => value !== item.id && onPick(item.id)}>
          <span className="ctl-card-mark">{value === item.id && <Check size={13} />}</span>
          <span><strong>{item.name}</strong>{item.text && <small>{item.text}</small>}</span>
        </button>
      ))}
      {children}
    </div>
  );
}

export default function ControllerControls({ ownerKey, controller, setController, icons, tabs, connectedPad, presets, staleIds, staleFilter, view, setView, badges, notice, setNotice, reload }) {
  const [platform, setPlatform] = useState(null); // null = automatisch
  const [selectedInput, setSelectedInput] = useState(null);
  const [layer, setLayer] = useState('');
  const [query, setQuery] = useState('');
  const [chooser, setChooser] = useState(null); // { store, id, replace }
  const [wheelId, setWheelId] = useState(null);
  const [saving, setSaving] = useState(false);

  if (!controller || controller.missing) {
    return (
      <div className="ctl">
        {tabs}
        <div className="ctl-state">
          <Gamepad2 size={28} />
          <span>{controller?.controlify
            ? 'Hier liegt noch die Mod Controlify. Der Launcher unterstützt jetzt dPController: Mit dieser Mod siehst und änderst du hier deine Controller-Tasten. Nimm Controlify heraus, wenn du dPController einbaust.'
            : 'Hier ist die Mod dPController nicht installiert. Mit ihr siehst und änderst du an dieser Stelle die Controller-Tasten.'}</span>
        </div>
      </div>
    );
  }

  // Selbst gewählt, sonst der angeschlossene Controller, sonst der zuletzt im Spiel benutzte
  const padPlatform = platform || connectedPad || controller.platform || 'xbox';
  const label = (input) => padLabel(input, padPlatform);
  const key = (a) => `${a.store} ${a.id}`;
  const layerRank = (a) => STORE_ORDER.indexOf(a.store);
  const actions = [...controller.actions].sort((a, b) => layerRank(a) - layerRank(b));
  // Eine Aktion kann in mehreren Ebenen gelten; ohne Filter steht sie nur unter der ersten
  const groupsOf = (a) => a.groups || [a.group];
  const layers = [...new Set([...actions.map(a => a.group), ...actions.flatMap(groupsOf)])];
  const inLayer = actions.filter(a => !layer || groupsOf(a).includes(layer));
  const byInput = {};
  inLayer.forEach(a => a.inputs.forEach(i => (byInput[i] ||= []).push(a)));

  const needle = query.trim().toLowerCase();
  const shown = inLayer.filter(a => (!selectedInput || a.inputs.includes(selectedInput))
    && (!staleFilter || staleIds.has(key(a)))
    && (!needle || `${a.name} ${groupsOf(a).join(' ')} ${a.section} ${a.mod} ${a.hint} ${label(a.inputs)}`.toLowerCase().includes(needle)));
  const headingOf = (a) => layer || a.group;
  const shownLayers = layers.filter(l => shown.some(a => headingOf(a) === l));
  const pickInput = (input) => { if (input) setQuery(''); setSelectedInput(input); };

  const run = async (task) => {
    setNotice(null);
    setSaving(true);
    try {
      const res = await task();
      if (!res?.success) { setNotice(res?.error || 'Speichern fehlgeschlagen.'); return null; }
      if (res.controller) setController(c => ({ ...c, ...res.controller }));
      return res;
    } catch (err) {
      setNotice(err?.message || 'Speichern fehlgeschlagen.');
      return null;
    } finally {
      setSaving(false);
    }
  };

  // inputs = null: auf Standard zurück
  const change = async (action, inputs) => {
    setChooser(null);
    const payload = { store: action.store, id: action.id, inputs };
    let res = await run(() => window.electronAPI.setControllerBind(ownerKey, payload));
    if (res?.needsConfirm) {
      const moves = res.conflicts.filter(c => c.kind === 'moves');
      const blocks = res.conflicts.filter(c => c.kind === 'blocks');
      const lines = [
        ...moves.map(c => `Auf „${label(c.input)}“ liegt schon „${c.name}“ und verliert diese Taste.`),
        ...blocks.map(c => `„${c.name}“ (${c.layerName}) liegt auch auf „${label(c.input)}“ und reagiert dort dann nicht mehr.`)
      ];
      if (!(await appConfirm(lines.join('\n'), { title: 'Taste schon belegt', confirmLabel: 'Trotzdem belegen', cancelLabel: 'Abbrechen' }))) return;
      res = await run(() => window.electronAPI.setControllerBind(ownerKey, { ...payload, confirm: true }));
    }
    if (!res?.changed || !presets) return;
    // Im Modpack wird eine geänderte Taste zur Vorgabe; verdrängte Aktionen ziehen mit, wenn sie schon vorgegeben sind
    const has = (c) => Boolean(presetsIn(presets.controls, c.store)[c.id]);
    const follow = res.changed.filter(c => (c.id === action.id ? inputs !== null || has(c) : has(c) || c.store === 'modBindings'));
    if (follow.length) presets.save(follow.map(c => [c.store, c.id, c.inputs.join(',')]), res.controller.layout);
  };

  const switchLayout = async (layout) => {
    let res = await run(() => window.electronAPI.setControllerLayout(ownerKey, layout, false));
    if (res?.needsConfirm) {
      const name = controller.layouts.find(l => l.id === layout)?.name || layout;
      if (!(await appConfirm('Deine selbst geänderten Tasten im Spiel und beim Fliegen gehen dabei verloren. Tasten von Mods mit eigener Ebene und die Auswahlräder bleiben.', { title: `Zu „${name}“ wechseln?`, confirmLabel: 'Wechseln', cancelLabel: 'Abbrechen' }))) return;
      res = await run(() => window.electronAPI.setControllerLayout(ownerKey, layout, true));
    }
    if (res?.controller && presets) presets.save([['layout', 'preset', layout]]);
  };

  const wheel = controller.wheels.find(w => w.id === wheelId) || controller.wheels[0] || null;
  const saveWheel = async (entries) => {
    const res = await run(() => window.electronAPI.setControllerRadial(ownerKey, wheel.id, entries));
    // Eine bestehende Vorgabe folgt dem geänderten Rad
    if (res && presets && presetsIn(presets.controls, 'wheels')[wheel.id]) presets.save([['wheels', wheel.id, res.controller.wheels.find(w => w.id === wheel.id)?.entries || []]]);
    return Boolean(res);
  };

  const active = chooser && controller.actions.find(a => a.store === chooser.store && a.id === chooser.id);
  const occupantOf = (action) => (input) => controller.actions.find(a => a !== action && a.store === action.store && a.inputs.includes(input)
    && (a.store !== 'modBindings' || a.layers.some(l => action.layers.includes(l))))?.name;

  const visiblePresets = [
    ...(controller.layouts.length && !needle && !selectedInput && !layer && !staleFilter ? [['layout', 'preset', controller.layout]] : []),
    ...shown.filter(a => a.rebindable).map(a => [a.store, a.id, a.inputs.join(',')])
  ];
  const extras = EXTRA_BUTTONS.filter(i => byInput[i] || inputsOnPad(i, padPlatform).length);

  const row = (a) => {
    const locked = !a.rebindable;
    return (
      <div key={key(a)} className="ctl-action ctl-padrow">
        <div className="ctl-name">
          <span>{a.name}</span>
          <ModTag name={a.mod} icons={icons} />
          {selectedInput && <em className="ctl-context">{headingOf(a)}</em>}
          {a.changed && <em className="ctl-context">geändert</em>}
          {a.hint && <small className="calm" title={a.hint}>{a.hint}</small>}
          {a.hold && <small className="calm ctl-hold"><Hand size={12} /> {a.hold.name ? `${a.hold.name} halten (${label(a.hold.inputs)})` : `${label(a.hold.inputs)} halten`}</small>}
        </div>
        {!locked && presets?.button(a.store, a.id, a.inputs.join(','))}
        <div className="pad-chips">
          {a.inputs.map(input => (
            <span key={input} className="pad-chip">
              <button type="button" disabled={locked || saving} onClick={() => setChooser({ store: a.store, id: a.id, replace: input })} title={locked ? 'Diese Taste ist fest' : 'Andere Taste wählen'}>
                <PadGlyph platform={padPlatform} input={input} /><span>{label(input)}</span>
              </button>
              {!locked && (
                <button type="button" className="pad-chip-x" disabled={saving || (a.required && a.inputs.length === 1)} onClick={() => change(a, a.inputs.filter(i => i !== input))} title={a.required && a.inputs.length === 1 ? 'Diese Aktion braucht immer eine Taste' : 'Taste entfernen'} aria-label={`${a.name}: ${label(input)} entfernen`}><X size={13} /></button>
              )}
            </span>
          ))}
          {!locked && (
            <button type="button" className="btn-secondary pad-add" disabled={saving} onClick={() => setChooser({ store: a.store, id: a.id, replace: null })} title={a.inputs.length ? 'Weitere Taste dazu' : 'Taste wählen'} aria-label={`${a.name}: ${a.inputs.length ? 'weitere Taste dazu' : 'Taste wählen'}`}>
              <Plus size={13} />{!a.inputs.length && <span>Taste wählen</span>}
            </button>
          )}
          {!locked && <button type="button" className="ai-icon-btn" disabled={!a.changed || saving} onClick={() => change(a, null)} title={`Auf Standard zurücksetzen (${label(a.defaults)})`} aria-label={`${a.name}: auf Standard zurücksetzen`}><RotateCcw size={14} /></button>}
        </div>
      </div>
    );
  };

  return (
    <div className="ctl">
      <div className="ctl-tabrow">
        {tabs}
        <div className="segmented-control ctl-tabs ctl-subtabs">
          {[['binds', 'Tasten', Gamepad2], ['radial', 'Auswahlräder', CircleDot]].map(([id, name, Icon]) => (
            <button key={id} type="button" className={`segmented-control-btn ${view === id ? 'active' : ''}`} onClick={() => setView(id)}>
              <Icon size={13} /><span>{name}</span>{badges[id]}
            </button>
          ))}
        </div>
      </div>
      {controller.controlify && <Note warn>Hier liegen dPController und Controlify zusammen. Nur eine der beiden Mods gehört hinein, am besten nimmst du Controlify heraus.</Note>}
      {controller.broken && <Note warn>Die Einstellungen von dPController sind beschädigt und nicht lesbar. Änderst du hier etwas, wird die alte Datei aufgehoben und eine neue angelegt.</Note>}
      {controller.source !== 'file' && <Note>Starte das Spiel einmal, dann stehen hier auch die Aktionen deiner anderen Mods. Bis dahin siehst du die Grundtasten.</Note>}
      {controller.newer && <Note>Die Mod dPController ist neuer als dieser Launcher. Vielleicht fehlt hier etwas, ein Launcher-Update hilft.</Note>}
      {!controller.layoutKnown && <Note>Die gewählte Belegung kennt der Launcher erst, wenn das Spiel einmal gestartet wurde. Bis dahin lassen sich die Tasten nicht ändern.</Note>}
      {notice && <Note warn>{notice}</Note>}

      {view === 'radial' ? (
        <>
          {controller.wheels.length > 1 && <Cards label="Auswahlrad" items={controller.wheels.map(w => ({ id: w.id, name: w.name, text: w.situation }))} value={wheel?.id} disabled={saving} onPick={setWheelId} />}
          {wheel ? (
            <RadialEditor
              key={wheel.id}
              wheel={wheel}
              opener={controller.actions.find(a => a.id === 'dpc:radial')}
              platform={padPlatform}
              padLabel={label}
              onSave={saveWheel}
              onReset={async () => { if (await appConfirm(`Das Rad „${wheel.name}“ bekommt wieder seine ursprünglichen Einträge.`, { title: 'Rad zurücksetzen?', confirmLabel: 'Zurücksetzen', cancelLabel: 'Abbrechen' })) saveWheel(null); }}
            />
          ) : <div className="ctl-state"><span>Hier gibt es kein Auswahlrad, das sich ändern lässt.</span></div>}
          {presets && wheel && presets.wheelBar(wheel)}
        </>
      ) : (
        <>
          {controller.layouts.length > 1 && (
            <Cards label="Fertige Belegung" items={controller.layouts.map(l => ({ id: l.id, name: l.name, text: l.description }))} value={controller.layout} disabled={saving} onPick={switchLayout}>
              {presets?.button('layout', 'preset', controller.layout)}
            </Cards>
          )}
          <div className="ctl-pad-board">
            <SvgPadDiagram source={PAD_ART[padPlatform] || PAD_ART.xbox} platform={PAD_ART[padPlatform] ? padPlatform : 'xbox'} byInput={byInput} selected={selectedInput} onSelect={pickInput} labelFor={label} showSticks={STICKS.some(i => byInput[i])} />
          </div>
          {extras.length > 0 && (
            <div className="ctl-extras">
              {extras.map(i => (
                <button key={i} type="button" className={`ctl-pad-key ${byInput[i] ? 'used' : ''} ${selectedInput === i ? 'selected' : ''}`} onClick={() => pickInput(selectedInput === i ? null : i)}>
                  <PadGlyph platform={padPlatform} input={i} /><span><strong>{label(i)}</strong><small>{byInput[i]?.map(a => a.name).join(', ') || 'frei'}</small></span>
                </button>
              ))}
            </div>
          )}
        </>
      )}
      <div className="ctl-toolbar">
        {view === 'binds' && layers.length > 1 && (
          <Dropdown value={layer} onChange={(e) => { setLayer(e.target.value); setSelectedInput(null); }} aria-label="Ebene" style={{ width: '210px', height: '36px', fontSize: '12.5px' }}>
            <option value="">Alle Ebenen</option>
            {layers.map(l => <option key={l} value={l}>{l}</option>)}
          </Dropdown>
        )}
        <Dropdown value={padPlatform} onChange={(e) => setPlatform(e.target.value)} aria-label="Symbole für Controller" style={{ width: '150px', height: '36px', fontSize: '12.5px' }}>
          <option value="xbox">Xbox</option>
          <option value="ps">PlayStation</option>
          <option value="switch">Switch</option>
          <option value="steamdeck">Steam Deck</option>
          <option value="steamcontroller">Steam Controller</option>
        </Dropdown>
        {view === 'binds' && selectedInput && (
          <button type="button" className="btn-secondary ctl-chip on" onClick={() => setSelectedInput(null)}>
            <Gamepad2 size={13} /><span>{label(selectedInput)}</span><X size={13} />
          </button>
        )}
        {view === 'binds' && (
          <label className="shots-search">
            <Search size={15} />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Aktion, Mod oder Taste suchen" aria-label="Controller-Belegung suchen" />
          </label>
        )}
        <button type="button" className="btn-secondary shots-icon-btn" onClick={reload} title="Neu laden" aria-label="Neu laden"><RefreshCw size={15} /></button>
      </div>
      {view === 'binds' && presets?.bar(visiblePresets)}
      {view === 'binds' && (
        <div className="ctl-list">
          {shownLayers.map(l => {
            const list = shown.filter(a => headingOf(a) === l);
            const sections = [...new Set(list.map(a => a.section || a.mod))];
            return (
              <div key={l}>
                <h4>{l}</h4>
                {sections.map(s => (
                  <React.Fragment key={s}>
                    {sections.length > 1 && s !== l && <h5>{s}</h5>}
                    {list.filter(a => (a.section || a.mod) === s).map(row)}
                  </React.Fragment>
                ))}
              </div>
            );
          })}
          {!shown.length && <div className="ctl-state"><span>{selectedInput ? `Auf „${label(selectedInput)}“ liegt hier nichts.` : 'Nichts gefunden.'}</span></div>}
        </div>
      )}
      {active && (
        <PadChooser
          action={active}
          title={chooser.replace ? `Neue Taste statt „${label(chooser.replace)}“` : active.inputs.length ? 'Weitere Taste dazu' : 'Taste wählen'}
          platform={padPlatform}
          reserved={active.reserved || controller.reserved[active.store] || {}}
          occupant={occupantOf(active)}
          onClose={() => setChooser(null)}
          onPick={(input) => {
            if (active.inputs.includes(input)) { setChooser(null); return; }
            change(active, chooser.replace ? active.inputs.map(i => (i === chooser.replace ? input : i)) : [...active.inputs, input]);
          }}
        />
      )}
    </div>
  );
}
