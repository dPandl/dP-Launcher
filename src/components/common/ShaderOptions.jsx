import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Save, Info, AlertCircle, Gauge, ChevronLeft, ChevronRight, RotateCcw, Check } from 'lucide-react';
import Dropdown from './Dropdown';
import GraphicsSend from './GraphicsSend';

// Optionen des aktiven Shaderpakets (Iris): Menüseiten wie im Spiel, Profile oben, geschätzte Last pro Option.
const PERF_TEXT = { h: 'stark', m: 'mittel', l: 'kaum' };
const PERF_CLASS = { h: 'high', m: 'medium', l: 'low' };
const LOAD_TEXT = { h: 'schwer', m: 'mittel', l: 'leicht' };
const LOAD_CLASS = { h: 'high', m: 'medium', l: 'low' };
const RANK = { l: 0, m: 1, h: 2 };

const same = (a, b) => {
  if (String(a) === String(b)) return true;
  const x = Number(a), y = Number(b);
  return String(a).trim() !== '' && Number.isFinite(x) && Number.isFinite(y) && x === y;
};

// Chip für den gerade gewählten Wert samt Hinweis, was leichter wäre
function loadOf(option, value) {
  const loads = option.loads;
  if (!loads) return null;
  const level = loads[String(value)] ?? Object.entries(loads).find(([k]) => same(k, value))?.[1];
  if (!level) return null;
  const lighter = option.type === 'bool'
    ? (RANK[loads[String(!value)]] < RANK[level] ? [value ? 'ausschalten' : 'einschalten'] : [])
    : option.values.filter(v => RANK[loads[v.v] ?? 'm'] < RANK[level]).map(v => v.label);
  const shown = lighter.slice(0, 4).join(' oder ');
  return { cls: LOAD_CLASS[level], text: LOAD_TEXT[level], title: `${lighter.length ? `Leichter: ${shown}${lighter.length > 4 ? ' …' : ''}` : 'Das ist schon die leichteste Wahl.'} (geschätzt)` };
}

export default function ShaderOptions({ ownerKey, admin, onlyHigh, setNote }) {
  const [info, setInfo] = useState(null);
  const [changes, setChanges] = useState({});
  const [trail, setTrail] = useState([]); // geöffnete Menüseiten
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await window.electronAPI?.getShaderOptions?.(ownerKey);
      setInfo(res?.success ? res : { state: 'error', message: res?.error || 'Die Shader-Optionen sind nach einem Neustart des Launchers verfügbar.' });
    } catch (err) {
      setInfo({ state: 'error', message: err.message });
    }
  }, [ownerKey]);

  useEffect(() => { setInfo(null); setChanges({}); setTrail([]); load(); }, [load]);

  const eff = useMemo(() => (info?.values ? { ...info.values, ...changes } : {}), [info, changes]);
  const count = Object.keys(changes).length;

  const stage = (name, value) => {
    setNote?.(null);
    setChanges(prev => {
      const next = { ...prev, [name]: value };
      if (same(value, info.values[name])) delete next[name];
      return next;
    });
  };

  const save = async () => {
    setBusy(true);
    try {
      const res = await window.electronAPI.setShaderOptions(ownerKey, info.pack, changes);
      if (!res?.success) { setNote?.({ text: res?.error || 'Das Speichern hat nicht geklappt.', error: true }); return; }
      await load();
      setChanges({});
      setNote?.({ text: 'Gespeichert. Gilt beim nächsten Spielstart.' });
    } finally {
      setBusy(false);
    }
  };

  if (!info) return <div className="gfx-note"><RefreshCw size={13} className="spin" /><span>Wird gelesen …</span></div>;
  if (info.state !== 'ok') {
    return <div className="gfx-note"><AlertCircle size={13} /><span>{info.message || 'Die Shader-Optionen sind hier nicht verfügbar.'}</span></div>;
  }

  const profiles = info.profiles || [];
  const matched = profiles.find(p => Object.entries(p.values).every(([k, v]) => same(eff[k], v)));
  const profileLoad = matched?.load ? { cls: LOAD_CLASS[matched.load], text: LOAD_TEXT[matched.load] } : null;

  const pickProfile = (id) => {
    const profile = profiles.find(p => p.id === id);
    if (!profile) return;
    setNote?.(null);
    setChanges(prev => {
      const next = { ...prev };
      for (const [name, value] of Object.entries(profile.values)) {
        if (same(value, info.values[name])) delete next[name]; else next[name] = value;
      }
      return next;
    });
  };

  const toDefaults = () => {
    const next = {};
    for (const [name, def] of Object.entries(info.defaults)) if (!same(info.values[name], def)) next[name] = def;
    setChanges(next);
    setNote?.(null);
  };

  const screenId = trail[trail.length - 1] ?? '';
  const screen = info.screens[screenId] || info.screens[''];
  const sendSettings = Object.keys(info.options).map(n => ({ id: `shader:${info.pack}:${n}`, value: info.values[n] }));

  const optionRow = (name) => {
    const option = info.options[name];
    if (!option) return null;
    const value = eff[name];
    if (option.info) {
      const shown = option.values.find(v => same(v.v, value))?.label ?? '';
      return <div key={name} className="gfx-row gfx-shader-cell"><div className="gfx-label"><span>{option.label}{shown && shown !== option.label ? `: ${shown}` : ''}</span></div>{option.hint && <small>{option.hint}</small>}</div>;
    }
    const chip = loadOf(option, value);
    const idx = option.type === 'list' ? option.values.findIndex(v => same(v.v, value)) : -1;
    const text = option.type === 'list' ? (option.values[idx]?.label ?? String(value)) : '';
    return (
      <div key={name} className="gfx-row gfx-shader-cell">
        <div className="gfx-label">
          <span>{option.label}
            {option.perf && <em className={`gfx-perf ${PERF_CLASS[option.perf]}`} title="Geschätzter Einfluss auf die Leistung (geschätzt)" tabIndex={-1}><Gauge size={11} />Einfluss: {PERF_TEXT[option.perf]}</em>}
            {chip && <em className={`gfx-load ${chip.cls}`} title={chip.title} tabIndex={-1}>{chip.text}</em>}
            {name in changes && <em className="gfx-perf" tabIndex={-1}>geändert</em>}
          </span>
          {option.type === 'list' && option.slider && <b>{text}</b>}
          {option.type === 'bool' && (
            <button type="button" role="switch" aria-checked={Boolean(value)} aria-label={option.label} className={`gfx-switch ${value ? 'on' : ''}`} onClick={() => stage(name, !value)} />
          )}
        </div>
        {option.type === 'list' && option.slider && (
          <input type="range" min={0} max={option.values.length - 1} step={1} value={Math.max(0, idx)} aria-label={option.label}
            onChange={(e) => stage(name, option.values[Number(e.target.value)].v)} />
        )}
        {option.type === 'list' && !option.slider && (
          <Dropdown value={String(option.values[idx]?.v ?? value)} onChange={(e) => stage(name, e.target.value)} style={{ width: '100%' }}>
            {option.values.map(v => <option key={v.v} value={v.v}>{v.label}</option>)}
          </Dropdown>
        )}
        {option.hint && <small>{option.hint}</small>}
      </div>
    );
  };

  // „Nur starker Einfluss“: alle starken Optionen des ganzen Shaders in einer Liste
  const flat = onlyHigh ? Object.values(info.options).filter(o => o.perf === 'h').map(o => o.name) : null;

  return (
    <>
      {admin && (
        <GraphicsSend tab="shaderopts" name="Shader" groups={[{ settings: sendSettings }]} unsaved={count > 0} setNote={setNote} />
      )}
      <section className="gfx-group">
        <h3>{info.packLabel}</h3>
        {!info.enabled && <div className="gfx-note"><Info size={13} /><span>Der Shader ist ausgeschaltet. Die Werte gelten, sobald du ihn im Reiter „Iris“ einschaltest.</span></div>}
        {profiles.length > 0 && (
          <div className="gfx-row">
            <div className="gfx-label">
              <span>Profil{profileLoad && <em className={`gfx-load ${profileLoad.cls}`} title="Geschätzte Last des Profils (geschätzt)" tabIndex={-1}>{profileLoad.text}</em>}</span>
            </div>
            <Dropdown value={matched?.id ?? '__custom'} onChange={(e) => pickProfile(e.target.value)} style={{ width: '100%' }}>
              {profiles.map(p => <option key={p.id} value={p.id}>{p.name}{p.load ? ` (${LOAD_TEXT[p.load]}, geschätzt)` : ''}</option>)}
              {!matched && <option value="__custom">Eigene</option>}
            </Dropdown>
            <small>Ein Profil setzt mehrere Optionen auf einmal. Danach kannst du einzelne wieder ändern, dann steht hier „Eigene“.</small>
          </div>
        )}

        {!flat && trail.length > 0 && (
          <div className="gfx-shader-head">
            <button type="button" className="btn-secondary" onClick={() => setTrail(t => t.slice(0, -1))}><ChevronLeft size={14} /> Zurück</button>
            <b>{trail.map(id => info.screens[id]?.title || id).join(' › ')}</b>
          </div>
        )}

        <div className="gfx-shader-grid" style={{ '--cols': flat ? 2 : screen.columns || 2 }}>
          {flat ? (flat.length ? flat.map(optionRow) : <div className="gfx-note"><Info size={13} /><span>Dieser Shader hat keine Optionen mit starkem Einfluss.</span></div>)
            : screen.items.map((item, i) => {
              if (item.kind === 'option') return optionRow(item.name);
              if (item.kind === 'screen') {
                return (
                  <div key={`s${item.id}${i}`} className="gfx-row gfx-shader-cell">
                    <button type="button" className="btn-secondary gfx-page" onClick={() => { setTrail(t => [...t, item.id]); setNote?.(null); }}>
                      <span>{item.title}</span><ChevronRight size={16} />
                    </button>
                  </div>
                );
              }
              if (item.kind === 'empty' || item.kind === 'profile') return <div key={`e${i}`} aria-hidden="true" />;
              return null;
            })}
        </div>
        {!flat && !screen.items.some(i => i.kind === 'option' || i.kind === 'screen') && <div className="gfx-note"><Info size={13} /><span>Diese Seite hat keine Optionen.</span></div>}
      </section>

      <div className="gfx-footer">
        <button type="button" className="btn-secondary gfx-reset" onClick={toDefaults} disabled={busy} title="Alle Optionen dieses Shaders auf den Standard des Shaders stellen">
          <RotateCcw size={15} /><span>Auf Shader-Standard</span>
        </button>
        {count === 0 && <div className="gfx-note"><Check size={13} /><span>Keine ungespeicherten Änderungen.</span></div>}
        <button type="button" className="btn-primary" onClick={save} disabled={busy || !count}>
          {busy ? <RefreshCw size={15} className="spin" /> : <Save size={15} />}
          <span>Shader speichern{count ? ` (${count})` : ''}</span>
        </button>
      </div>
    </>
  );
}
