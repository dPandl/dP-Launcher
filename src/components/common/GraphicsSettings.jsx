import React, { useEffect, useState } from 'react';
import { RefreshCw, Save, AlertCircle, Check, Info, RotateCcw, MonitorOff } from 'lucide-react';
import { appConfirm } from '../../utils/appDialog';
import PackPresets from './PackPresets';
import GraphicsSend from './GraphicsSend';
import { ConfigShareToggles } from '../admin/ConfigSyncCard';
import Dropdown from './Dropdown';

// Grafikeinstellungen eines Spielordners. ownerKey: "server:<id>" oder "instance:<id>".
// Jede Gruppe ist ein eigener Reiter, welche es gibt, hängt von den installierten Mods ab.
const TAB_NAMES = { iris: 'Shader', vanilla: 'Minecraft', voxy: 'Fernsicht', renderscale: 'Auflösung', sodium: 'Sodium', lambdynlights: 'Licht' };
// canShare: nur am PC, dort liegt die Auswahl, was ins Modpack geht
export default function GraphicsSettings({ ownerKey, canShare = true }) {
  const admin = ownerKey === 'test';
  const [data, setData] = useState(null); // null: lädt
  const [changes, setChanges] = useState({});
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null); // { text, error }
  const [tab, setTab] = useState('');

  const load = async () => {
    const res = await window.electronAPI?.getGraphics?.(ownerKey);
    if (res?.success) setData(res);
    else {
      setData({ groups: [], waiting: [] });
      setNote({ text: res?.error || 'Die Grafikeinstellungen sind nach einem Neustart des Launchers verfügbar.', error: true });
    }
  };

  useEffect(() => { setData(null); setChanges({}); setNote(null); load(); }, [ownerKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (setting, value) => {
    setNote(null);
    setChanges(prev => {
      const next = { ...prev, [setting.id]: value };
      if (value === setting.value) delete next[setting.id];
      return next;
    });
  };

  const save = async () => {
    setBusy(true);
    try {
      const res = await window.electronAPI.setGraphics(ownerKey, changes);
      if (!res?.success) { setNote({ text: res?.error || 'Das Speichern hat nicht geklappt.', error: true }); return; }
      await load();
      setChanges({});
      setNote({ text: 'Gespeichert. Gilt beim nächsten Spielstart.' });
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
      setChanges({});
      await load();
      setNote({ text: 'Auf die Vorgaben zurückgesetzt. Gilt beim nächsten Spielstart.' });
    } finally {
      setBusy(false);
    }
  };

  if (!data) return <div className="gfx-note"><RefreshCw size={13} className="spin" /><span>Wird gelesen …</span></div>;
  const count = Object.keys(changes).length;
  const names = [...new Set(data.groups.map(g => g.tab || g.id))];
  const tabs = [
    ...names.map(id => ({ id, label: TAB_NAMES[id] || id })),
    ...(data.presets ? [{ id: 'presets', label: 'Packs' }] : [])
  ];
  const current = tabs.some(t => t.id === tab) ? tab : tabs[0]?.id;
  const shown = data.groups.filter(g => (g.tab || g.id) === current);
  const all = data.groups.flatMap(g => g.settings);
  const valueOf = (id) => changes[id] ?? all.find(s => s.id === id)?.value;

  return (
    <div className="gfx">
      {tabs.length > 1 && (
        <div className="gfx-nav" role="tablist">
          {tabs.map(t => <button key={t.id} type="button" role="tab" aria-selected={t.id === current} className={t.id === current ? 'active' : ''} onClick={() => { setTab(t.id); setNote(null); }}>{t.label}</button>)}
        </div>
      )}

      <div className="gfx-body">
      {admin && shown.length > 0 && (
        <GraphicsSend tab={current} name={TAB_NAMES[current] || current} groups={shown} unsaved={shown.some(g => g.settings.some(s => s.id in changes))} setNote={setNote} />
      )}
      {shown.map(group => (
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
          {group.settings.map((setting, index) => {
            const blocked = setting.offWhen && valueOf(setting.offWhen.id) === setting.offWhen.value ? setting.offWhen.text : '';
            const heading = setting.section && setting.section !== group.settings[index - 1]?.section;
            const value = changes[setting.id] ?? setting.value;
            const text = value === setting.max && setting.maxLabel ? setting.maxLabel
              : value === setting.min && setting.minLabel ? setting.minLabel
              : `${value}${setting.unit ? ` ${setting.unit}` : ''}`;
            return (
              <React.Fragment key={setting.id}>
              {heading && <div className="gfx-sub">{setting.section}</div>}
              <div className={`gfx-row ${blocked ? 'blocked' : ''}`}>
                <div className="gfx-label">
                  <span>{setting.label}</span>
                  {setting.type === 'range' && <b>{text}</b>}
                  {setting.type === 'toggle' && (
                    <button type="button" role="switch" disabled={Boolean(blocked)} aria-checked={value} aria-label={setting.label} className={`gfx-switch ${value ? 'on' : ''}`} onClick={() => set(setting, !value)} />
                  )}
                </div>
                {setting.type === 'range' && (
                  <input type="range" disabled={Boolean(blocked)} min={setting.min} max={setting.max} step={setting.step} value={value} aria-label={setting.label} onChange={(e) => set(setting, Number(e.target.value))} />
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

      {current === 'presets' && <PackPresets key={ownerKey} ownerKey={ownerKey} presets={data.presets} choices={data.packs || { available: [], current: [] }} reload={load} setNote={setNote} />}

      {!tabs.length && <div className="gfx-note"><AlertCircle size={13} /><span>Hier gibt es noch nichts einzustellen.</span></div>}
      {data.waiting.length > 0 && (
        <div className="gfx-note"><AlertCircle size={13} /><span>Starte das Spiel einmal, dann erscheinen auch: {data.waiting.join(', ')}.</span></div>
      )}

      </div>

      {(note || count > 0 || current !== 'presets') && <div className="gfx-footer">
        {current !== 'presets' && data.reset != null && (
          <button type="button" className="btn-secondary gfx-reset" onClick={reset} disabled={busy || !data.reset} title={data.reset ? `${data.reset} Werte weichen von den Vorgaben ab` : 'Entspricht den Vorgaben'}>
            <RotateCcw size={15} />
            <span>Auf Vorgaben zurücksetzen</span>
          </button>
        )}
        {note && <div className={`gfx-note ${note.error ? 'error' : ''}`}>{note.error ? <AlertCircle size={13} /> : <Check size={13} />}<span>{note.text}</span></div>}
        {(current !== 'presets' || count > 0) && <button type="button" className="btn-primary" onClick={save} disabled={busy || !count}>
          {busy ? <RefreshCw size={15} className="spin" /> : <Save size={15} />}
          <span>Grafik speichern{count ? ` (${count})` : ''}</span>
        </button>}
      </div>}
    </div>
  );
}
