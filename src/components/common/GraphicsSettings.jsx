import React, { useEffect, useState } from 'react';
import { RefreshCw, Save, AlertCircle, Check, Info, RotateCcw, MonitorOff, Download, Gauge } from 'lucide-react';
import { appConfirm } from '../../utils/appDialog';
import PackPresets from './PackPresets';
import GraphicsSend from './GraphicsSend';
import GraphicsPresets from './GraphicsPresets';
import ShaderOptions from './ShaderOptions';
import { ConfigShareToggles } from '../admin/ConfigSyncCard';
import Dropdown from './Dropdown';

// Grafikeinstellungen eines Spielordners. ownerKey: "server:<id>" oder "instance:<id>".
// Jede Gruppe ist ein eigener Reiter, welche es gibt, hängt von den installierten Mods ab.
const TAB_NAMES = { iris: 'Iris', shaderopts: 'Shader', vanilla: 'Minecraft', voxy: 'Fernsicht', renderscale: 'Auflösung', sodium: 'Sodium', lambdynlights: 'Licht', dpmods: 'dP-Mods' };
// canShare: nur am PC, dort liegt die Auswahl, was ins Modpack geht
const PERF_TEXT = { high: 'stark', medium: 'mittel', low: 'kaum' };
const LOAD_TEXT = { h: 'schwer', m: 'mittel', l: 'leicht' };
const LOAD_CLASS = { h: 'high', m: 'medium', l: 'low' };
const RANK = { l: 0, m: 1, h: 2 };

// Last des gerade eingestellten Werts samt Richtung, was schneller wäre. Ohne Regel: null.
function loadOf(setting, value) {
  const { load } = setting;
  if (!load || value == null) return null;
  let level;
  let faster = '';
  if (load.type === 'num') {
    const [a, b] = load.t;
    const unit = setting.unit ? ` ${setting.unit}` : '';
    level = load.inv ? (value >= a ? 'l' : value >= b ? 'm' : 'h') : (value <= a ? 'l' : value <= b ? 'm' : 'h');
    faster = level === 'l' ? '' : `Schneller: ${a}${unit} ${load.inv ? 'oder mehr' : 'oder weniger'}`;
  } else if (load.type === 'map') {
    level = load.m[value] ?? 'm';
    const better = setting.options.filter(([id]) => RANK[load.m[id] ?? 'm'] < RANK[level]).map(([, label]) => label);
    faster = better.length ? `Schneller: ${better.join(' oder ')}` : '';
  } else {
    level = value ? load.on : load.off;
    const other = value ? load.off : load.on;
    faster = RANK[other] < RANK[level] ? `Schneller: ${value ? 'ausschalten' : 'einschalten'}` : '';
  }
  return { cls: LOAD_CLASS[level], text: LOAD_TEXT[level], title: faster || 'Das ist schon die schnellste Wahl.' };
}

// Spur des Reglers: grün bis rot passend zu den Schwellen der Regel (wie beim RAM-Regler)
function loadTrack(setting) {
  const { load, min, max } = setting;
  if (load?.type !== 'num' || !(max > min)) return null;
  const at = (v) => Math.round(Math.min(1, Math.max(0, (v - min) / (max - min))) * 1000) / 10;
  const [a, b] = load.t;
  const [first, second] = load.inv ? [b, a] : [a, b];
  const colors = load.inv ? ['#ef4444', '#f59e0b', '#22c55e'] : ['#22c55e', '#f59e0b', '#ef4444'];
  const x = at(first), y = at(second);
  return `linear-gradient(90deg, ${colors[0]} 0 ${x}%, ${colors[1]} ${x}% ${y}%, ${colors[2]} ${y}% 100%)`;
}

export default function GraphicsSettings({ ownerKey, canShare = true }) {
  const admin = ownerKey === 'test';
  const [data, setData] = useState(null); // null: lädt
  const [changes, setChanges] = useState({});
  const [shader, setShader] = useState({}); // ungespeicherte Shader-Optionen je Paket: { [paket]: changes }
  const [shaderVer, setShaderVer] = useState(0);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null); // { text, error }
  const [tab, setTab] = useState('');
  const [onlyHigh, setOnlyHigh] = useState(false);

  const clearShader = () => { setShader({}); setShaderVer(v => v + 1); };

  const load = async () => {
    const res = await window.electronAPI?.getGraphics?.(ownerKey);
    if (res?.success) setData(res);
    else {
      setData({ groups: [], waiting: [] });
      setNote({ text: res?.error || 'Die Grafikeinstellungen sind nach einem Neustart des Launchers verfügbar.', error: true });
    }
  };

  useEffect(() => { setData(null); setChanges({}); clearShader(); setNote(null); load(); }, [ownerKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (setting, value) => {
    setNote(null);
    setChanges(prev => {
      const next = { ...prev, [setting.id]: value };
      if (value === setting.value) delete next[setting.id];
      return next;
    });
  };

  // Speichert alles Ungespeicherte. Zuerst die Shader-Optionen aller Pakete mit Änderungen, dann die übrigen Werte.
  const saveAll = async () => {
    try {
      for (const [pack, packChanges] of Object.entries(shader)) {
        if (!Object.keys(packChanges).length) continue;
        const res = await window.electronAPI.setShaderOptions(ownerKey, pack, packChanges);
        if (!res?.success) return { success: false, error: res?.error || 'Das Speichern hat nicht geklappt.' };
        setShader(prev => { const { [pack]: _done, ...rest } = prev; return rest; });
      }
      if (Object.keys(changes).length) {
        const res = await window.electronAPI.setGraphics(ownerKey, changes);
        if (!res?.success) return { success: false, error: res?.error || 'Das Speichern hat nicht geklappt.' };
        setChanges({});
      }
      setShaderVer(v => v + 1);
      await load();
      return { success: true };
    } catch (err) {
      return { success: false, error: err.message || 'Das Speichern hat nicht geklappt.' };
    }
  };

  const save = async () => {
    setBusy(true);
    try {
      const res = await saveAll();
      setNote(res.success ? { text: 'Gespeichert. Gilt beim nächsten Spielstart.' } : { text: res.error, error: true });
    } finally {
      setBusy(false);
    }
  };

  const loadPublished = async () => {
    const sure = await appConfirm('Alle auf GitHub veröffentlichten Grafikwerte (alle Reiter) ersetzen die gespeicherten Werte in der Testinstanz. Nicht gespeicherte Änderungen gehen verloren. Werte, die vom Rechner abhängen, bleiben.', { title: 'Von GitHub laden?', confirmLabel: 'Laden', cancelLabel: 'Abbrechen' });
    if (!sure) return;
    setBusy(true);
    try {
      const res = await window.electronAPI.loadPublishedGraphics();
      if (!res?.success) { setNote({ text: res?.error || 'Das Laden hat nicht geklappt.', error: true }); return; }
      await afterLoad();
      setNote({ text: res.count ? `${res.count} Werte geladen. Gilt beim nächsten Spielstart.` : 'Die Testinstanz hatte schon dieselben Werte.' });
    } catch (err) {
      setNote({ text: err.message, error: true });
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    const sure = await appConfirm('Die Grafikwerte hier werden wieder so, wie sie das Modpack vorgibt. Tasten, Sprache, Lautstärke, Resourcepacks und alle anderen Mod-Einstellungen bleiben.', { title: 'Grafik zurücksetzen?', confirmLabel: 'Zurücksetzen', cancelLabel: 'Abbrechen' });
    if (!sure) return;
    setBusy(true);
    try {
      const res = await window.electronAPI.resetGraphics(ownerKey);
      if (!res?.success) { setNote({ text: res?.error || 'Das Zurücksetzen hat nicht geklappt.', error: true }); return; }
      await afterLoad();
      setNote({ text: 'Auf die Vorgaben zurückgesetzt. Gilt beim nächsten Spielstart.' });
    } finally {
      setBusy(false);
    }
  };

  const afterLoad = async () => { setChanges({}); clearShader(); await load(); };

  if (!data) return <div className="gfx-note"><RefreshCw size={13} className="spin" /><span>Wird gelesen …</span></div>;
  const normalCount = Object.keys(changes).length;
  const count = normalCount + Object.values(shader).reduce((n, c) => n + Object.keys(c).length, 0); // alle ungespeicherten Änderungen
  const names = [...new Set(data.groups.map(g => g.tab || g.id))];
  const tabs = [
    { id: 'gfxpresets', label: 'Voreinstellungen' },
    ...names.flatMap(id => (id === 'iris' ? [id, 'shaderopts'] : [id])).map(id => ({ id, label: TAB_NAMES[id] || id })),
    ...(data.presets ? [{ id: 'presets', label: 'Packs' }] : [])
  ];
  const current = tabs.some(t => t.id === tab) ? tab : tabs[0]?.id;
  const isPresets = current === 'gfxpresets';
  const isShader = current === 'shaderopts';
  const noActions = isPresets || isShader || current === 'presets'; // eigene Schaltflächen oder keine
  const shown = isPresets ? [] : data.groups.filter(g => (g.tab || g.id) === current);
  const visible = (group) => onlyHigh ? group.settings.filter(s => s.perf === 'high') : group.settings;
  const all = data.groups.flatMap(g => g.settings);
  const valueOf = (id) => changes[id] ?? all.find(s => s.id === id)?.value;

  return (
    <div className="gfx">
      {admin && (
        <div className="gfx-actions">
          <button type="button" className="btn-secondary" disabled={busy} onClick={loadPublished} title="Alle veröffentlichten Grafikwerte in die Testinstanz übernehmen"><Download size={14} /> Von GitHub laden</button>
        </div>
      )}
      {tabs.length > 1 && (
        <div className="gfx-nav" role="tablist">
          {tabs.map(t => <button key={t.id} type="button" role="tab" aria-selected={t.id === current} className={t.id === current ? 'active' : ''} onClick={() => { setTab(t.id); setNote(null); }}>{t.label}</button>)}
        </div>
      )}

      {!isPresets && current !== 'presets' && (
        <div className="gfx-actions">
          <button type="button" role="switch" aria-checked={onlyHigh} className={`btn-secondary gfx-filter ${onlyHigh ? 'on' : ''}`} onClick={() => setOnlyHigh(v => !v)}>
            <Gauge size={14} /> Nur Einstellungen mit starkem Einfluss
          </button>
        </div>
      )}

      <div className="gfx-body">
      {admin && shown.length > 0 && (
        <GraphicsSend tab={current} name={TAB_NAMES[current] || current} groups={shown} unsaved={shown.some(g => g.settings.some(s => s.id in changes))} setNote={setNote} />
      )}
      {shown.filter(g => visible(g).length).map(group => (
        <section key={group.id} className="gfx-group">
          <h3>{group.title}</h3>
          {group.note && <div className="gfx-note"><Info size={13} /><span>{group.note}</span></div>}
          {admin && canShare && (
            <details className="gfx-file">
              <summary>Ganze Datei teilen</summary>
              <div className="gfx-share">
                <code>{group.file}</code>
                <ConfigShareToggles path={group.file} />
                <small>Geht beim nächsten Hochladen der Configs oder Veröffentlichen mit.</small>
                {group.file === 'options.txt' && <small className="gfx-warn"><AlertCircle size={12} />In dieser Datei stehen auch Tasten, Sprache und Lautstärke. Überschreiben ersetzt beim Spieler alles davon.</small>}
              </div>
            </details>
          )}
          <div className="gfx-grid">
          {visible(group).map((setting, index, list) => {
            const blocked = setting.offWhen && valueOf(setting.offWhen.id) === setting.offWhen.value ? setting.offWhen.text : '';
            const heading = setting.section && setting.section !== list[index - 1]?.section;
            const value = changes[setting.id] ?? setting.value;
            const text = value === setting.max && setting.maxLabel ? setting.maxLabel
              : value === setting.min && setting.minLabel ? setting.minLabel
              : `${value}${setting.unit ? ` ${setting.unit}` : ''}`;
            return (
              <React.Fragment key={setting.id}>
              {heading && <div className="gfx-sub">{setting.section}</div>}
              <div className={`gfx-row ${blocked ? 'blocked' : ''}`}>
                <div className="gfx-label">
                  <span>{setting.label}{setting.perf && <em className={`gfx-perf ${setting.perf}`} title={setting.perfHint} tabIndex={-1}><Gauge size={11} />Einfluss: {PERF_TEXT[setting.perf]}</em>}
                    {(() => { const p = loadOf(setting, value); return p && <em className={`gfx-load ${p.cls}`} title={p.title} tabIndex={-1}>{p.text}</em>; })()}</span>
                  {setting.type === 'range' && <b>{text}</b>}
                  {setting.type === 'toggle' && (
                    <button type="button" role="switch" disabled={Boolean(blocked)} aria-checked={value} aria-label={setting.label} className={`gfx-switch ${value ? 'on' : ''}`} onClick={() => set(setting, !value)} />
                  )}
                </div>
                {setting.type === 'range' && (
                  (() => { const track = loadTrack(setting); const input = <input type="range" disabled={Boolean(blocked)} min={setting.min} max={setting.max} step={setting.step} value={value} aria-label={setting.label} onChange={(e) => set(setting, Number(e.target.value))} />;
                    return track ? <div className="ram-slider"><div className="ram-slider-track gfx-track" style={{ background: track }} />{input}</div> : input; })()
                )}
                {setting.type === 'select' && (
                  <Dropdown disabled={Boolean(blocked)} value={value} onChange={(e) => set(setting, e.target.value)} style={{ width: '100%' }}>
                    {setting.options.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                  </Dropdown>
                )}
                {setting.hint && <small>{setting.hint}</small>}
                {admin && setting.local && <small className="gfx-local"><MonitorOff size={12} />Wird nie mit dem Reiter gesendet, das hängt vom Rechner des Spielers ab.</small>}
                {blocked && <small className="gfx-warn"><AlertCircle size={12} />{blocked}</small>}
              </div>
              </React.Fragment>
            );
          })}
          </div>
        </section>
      ))}

      {isShader && <ShaderOptions key={ownerKey} ownerKey={ownerKey} admin={admin} onlyHigh={onlyHigh} setNote={setNote} staged={shader} setStaged={setShader} version={shaderVer} />}

      {isPresets && <GraphicsPresets key={ownerKey} ownerKey={ownerKey} groups={data.groups} unsaved={count} saveAll={saveAll} discard={afterLoad} setNote={setNote} />}

      {current === 'presets' && <PackPresets key={ownerKey} ownerKey={ownerKey} presets={data.presets} choices={data.packs || { available: [], current: [] }} reload={load} setNote={setNote} />}

      {!tabs.length && <div className="gfx-note"><AlertCircle size={13} /><span>Hier gibt es noch nichts einzustellen.</span></div>}
      {data.waiting.length > 0 && (
        <div className="gfx-note"><AlertCircle size={13} /><span>Starte das Spiel einmal, dann erscheinen auch: {data.waiting.join(', ')}.</span></div>
      )}

      </div>

      {(note || normalCount > 0 || !noActions) && <div className="gfx-footer">
        {!noActions && data.reset != null && (
          <button type="button" className="btn-secondary gfx-reset" onClick={reset} disabled={busy || !data.reset} title={data.reset ? `${data.reset} Werte weichen von den Vorgaben ab` : 'Entspricht den Vorgaben'}>
            <RotateCcw size={15} />
            <span>Auf Vorgaben zurücksetzen</span>
          </button>
        )}
        {note && <div className={`gfx-note ${note.error ? 'error' : ''}`}>{note.error ? <AlertCircle size={13} /> : <Check size={13} />}<span>{note.text}</span></div>}
        {(!noActions || normalCount > 0) && <button type="button" className="btn-primary" onClick={save} disabled={busy || !count}>
          {busy ? <RefreshCw size={15} className="spin" /> : <Save size={15} />}
          <span>Grafik speichern{count ? ` (${count})` : ''}</span>
        </button>}
      </div>}
    </div>
  );
}
