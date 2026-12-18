import React, { useEffect, useState } from 'react';
import { Share2, Repeat, Repeat1, X, RefreshCw, Check, AlertCircle } from 'lucide-react';
import { appConfirm } from '../../utils/appDialog';

// Testinstanz: nur die Grafikwerte eines Reiters an die Spieler senden, ohne ganze Dateien
const MODES = [
  ['first', 'Beim ersten Mal', Share2, 'wo Spieler noch nichts Eigenes haben'],
  ['once', 'Einmal überschreiben', Repeat1, 'überschreibt bei allen einmal'],
  ['always', 'Immer überschreiben', Repeat, 'überschreibt bei jedem Start']
];
export default function GraphicsSend({ tab, name, groups, unsaved, setNote }) {
  const [published, setPublished] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    window.electronAPI?.getPublishedGraphics?.().then(res => { if (alive) setPublished(res?.success ? res.tabs : {}); }).catch(() => { if (alive) setPublished({}); });
    return () => { alive = false; };
  }, []);

  const entry = published?.[tab];
  const differing = entry ? groups.flatMap(g => g.settings).filter(s => s.id in (entry.values || {}) && entry.values[s.id] !== s.value).length : 0;
  const changed = differing > 0;

  const send = async (mode) => {
    const text = {
      first: `Die gespeicherten Werte aus „${name}“ bekommt nur, wer dafür noch keine eigenen Einstellungen hat, also vor allem neue Spieler.`,
      once: `Die gespeicherten Werte aus „${name}“ ersetzen beim nächsten Start bei jedem Spieler einmal seine eigenen. Danach kann er sie wieder ändern. Tasten, Sprache und alles andere bleiben.`,
      always: `Die gespeicherten Werte aus „${name}“ werden bei jedem Spieler bei jedem Start gesetzt. Eigene Änderungen daran gehen dabei verloren.`,
      off: `„${name}“ wird nicht mehr vorgegeben. Was die Spieler schon haben, bleibt.`
    }[mode];
    const sure = await appConfirm(`${text} Das wird sofort hochgeladen.`, { title: mode === 'off' ? 'Nicht mehr senden?' : 'An Spieler senden?', confirmLabel: 'Hochladen', cancelLabel: 'Abbrechen' });
    if (!sure) return;
    setBusy(true);
    try {
      const res = await window.electronAPI.publishGraphics(tab, mode);
      if (!res?.success) { setNote({ text: res?.error || 'Das Hochladen hat nicht geklappt.', error: true }); return; }
      setPublished(res.tabs);
      setNote({ text: 'Hochgeladen. Wirkt bei den Spielern beim nächsten Start.' });
    } catch (err) {
      setNote({ text: err.message, error: true });
    } finally {
      setBusy(false);
    }
  };

  const blocked = busy || !published || unsaved;
  return (
    <div className="gfx-send">
      <div className="gfx-send-text">
        <b>Nur diesen Reiter an Spieler senden</b>
        <small>
          {!published ? 'Stand wird gelesen …'
            : entry ? `Gesendet am ${new Date(entry.stamp).toLocaleDateString('de-DE')}: ${MODES.find(m => m[0] === entry.mode)?.[3] || ''}.`
            : 'Noch nicht gesendet.'}
        </small>
        {unsaved && <small className="gfx-warn"><AlertCircle size={12} />Speichere zuerst, gesendet wird der gespeicherte Stand.</small>}
        {entry && !changed && <small><Check size={12} /> Veröffentlicht · Testinstanz stimmt überein.</small>}
        {entry && changed && <small className="gfx-warn"><AlertCircle size={12} />Veröffentlicht · weicht ab ({differing} {differing === 1 ? 'Wert' : 'Werte'}).</small>}
      </div>
      {MODES.map(([mode, label, Icon]) => (
        <button key={mode} type="button" aria-pressed={entry?.mode === mode} className={entry?.mode === mode ? 'btn-primary' : 'btn-secondary'} disabled={blocked} onClick={() => send(mode)}>
          {busy ? <RefreshCw size={14} className="spin" /> : entry?.mode === mode ? <Check size={14} /> : <Icon size={14} />} {label}
        </button>
      ))}
      {entry && <button type="button" className="btn-secondary" disabled={busy} onClick={() => send('off')}><X size={14} /> Nicht mehr senden</button>}
    </div>
  );
}
