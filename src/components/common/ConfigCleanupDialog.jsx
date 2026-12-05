import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { BrushCleaning, FileText, Folder, RefreshCw, Trash2, X } from 'lucide-react';

// "Aufräumen": zeigt die Configs, die sich keiner Mod zuordnen lassen. Nichts ist vorausgewählt,
// gelöscht wird nur, was man selbst anhakt.
// scan()          -> { success, orphans: [{ name, isDir }], error }
// remove(items)   -> { success, deleted, error }
// deleteHint      wohin Gelöschtes geht
export default function ConfigCleanupDialog({ scan, remove, deleteHint, onClose, onDone }) {
  const [orphans, setOrphans] = useState(null);
  const [picked, setPicked] = useState({});
  const [error, setError] = useState(null);
  const [unchecked, setUnchecked] = useState([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    Promise.resolve(scan())
      .then(res => {
        if (!alive) return;
        if (!res?.success) setError(res?.error || 'Die Prüfung ist fehlgeschlagen.');
        setOrphans(res?.orphans || []);
        setUnchecked(res?.unchecked || []);
      })
      .catch(err => { if (alive) { setError(err.message); setOrphans([]); } });
    return () => { alive = false; };
  }, []);

  const chosen = (orphans || []).filter(o => picked[o.name]);
  const allPicked = Boolean(orphans?.length) && chosen.length === orphans.length;

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await remove(chosen);
      if (!res?.success) throw new Error(res?.error || 'Löschen fehlgeschlagen.');
      onDone?.(res.deleted);
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return createPortal(
    <div className="cleanup-overlay" onClick={() => !busy && onClose()}>
      <div className="cleanup-box" role="dialog" aria-label="Configs aufräumen" onClick={(e) => e.stopPropagation()}>
        <div className="cleanup-head">
          <BrushCleaning size={18} />
          <h3>Configs aufräumen</h3>
          <button type="button" className="ai-icon-btn" onClick={onClose} disabled={busy} aria-label="Schließen"><X size={16} /></button>
        </div>
        {orphans === null ? (
          <div className="cleanup-state"><RefreshCw size={22} className="spin" /><span>Prüfe alle Mods, das dauert ein paar Sekunden ...</span></div>
        ) : (
          <>
            {orphans.length > 0 ? (
              <>
                <p>{orphans.length === 1 ? 'Diese Config' : `Diese ${orphans.length} Configs`} konnte ich keiner Mod zuordnen. Hake an, was gelöscht werden soll. Alles andere bleibt. {deleteHint}</p>
                <label className="cleanup-item all">
                  <input type="checkbox" checked={allPicked} onChange={(e) => setPicked(e.target.checked ? Object.fromEntries(orphans.map(o => [o.name, true])) : {})} />
                  <span>Alle auswählen</span>
                </label>
                <div className="cleanup-list">
                  {orphans.map(o => (
                    <label key={o.name} className={`cleanup-item ${picked[o.name] ? 'picked' : ''}`}>
                      <input type="checkbox" checked={Boolean(picked[o.name])} onChange={(e) => setPicked(prev => ({ ...prev, [o.name]: e.target.checked }))} />
                      {o.isDir ? <Folder size={14} /> : <FileText size={14} />}
                      <span>{o.name}</span>
                    </label>
                  ))}
                </div>
              </>
            ) : !error && <div className="cleanup-state"><span>Alle Configs gehören zu einer Mod. Nichts aufzuräumen.</span></div>}
            {unchecked.length > 0 && (
              <details className="cleanup-unchecked">
                <summary>{unchecked.length === 1 ? 'Eine Mod ließ' : `${unchecked.length} Mods ließen`} sich nicht prüfen. Ihre Configs können fälschlich in der Liste stehen.</summary>
                <ul>{unchecked.map(name => <li key={name}>{name}</li>)}</ul>
              </details>
            )}
            {error && <div className="ai-error"><span>{error}</span></div>}
            <div className="cleanup-actions">
              <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>{orphans.length ? 'Abbrechen' : 'Schließen'}</button>
              {orphans.length > 0 && (
                <button type="button" className="btn-primary cleanup-delete" onClick={run} disabled={busy || !chosen.length}>
                  {busy ? <RefreshCw size={14} className="spin" /> : <Trash2 size={14} />}
                  <span>{chosen.length} löschen</span>
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}
