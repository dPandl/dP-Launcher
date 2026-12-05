import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Search, X } from 'lucide-react';
import Dropdown from './Dropdown';
import KeyCap from './KeyCap.jsx';
import { autoPadAction, refreshGuideKeys, useGuideKeys } from '../../utils/guideKeys.js';

// Aktion aussuchen, deren Taste in der Anleitung stehen soll
export default function KeyPickerDialog({ onPick, onClose }) {
  const data = useGuideKeys();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(null); // { key, pad }
  useEffect(() => { refreshGuideKeys(true); }, []);

  const actions = useMemo(() => {
    const keys = (data?.bindings || []).map(b => ({ id: b.id, key: b.id, pad: '', name: b.name, group: b.group }));
    const covered = new Set(keys.map(a => autoPadAction(a.key)));
    // Aktionen, die es nur am Controller gibt (z. B. Gas geben im Auto)
    const pads = (data?.controller?.actions || []).filter(a => !covered.has(a.id))
      .map(a => ({ id: a.id, key: '', pad: a.id, name: a.name, group: `${a.mod} (nur Controller)` }));
    return [...keys, ...pads];
  }, [data]);
  const needle = query.trim().toLowerCase();
  const shown = actions.filter(a => !needle || `${a.name} ${a.group} ${a.id}`.toLowerCase().includes(needle));
  const padActions = data?.controller?.actions || [];

  return createPortal(
    <div className="modal-overlay guide-key-overlay" onClick={onClose}>
      <div className="modal-content guide-key-dialog" role="dialog" aria-label="Taste einfügen" onClick={(e) => e.stopPropagation()}>
        <div className="guide-key-head">
          <strong>Taste einfügen</strong>
          <button type="button" className="guide-rich-tool" onClick={onClose} aria-label="Schließen"><X size={16} /></button>
        </div>
        <label className="guide-key-search">
          <Search size={14} />
          <input autoFocus type="text" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Aktion oder Mod suchen" aria-label="Aktion suchen" />
        </label>
        <div className="guide-key-list">
          {!data && <div className="guide-key-empty">Tastenbelegung wird gelesen ...</div>}
          {data && shown.length === 0 && <div className="guide-key-empty">{actions.length ? 'Nichts gefunden.' : 'Keine Tastenbelegung gefunden. Starte das Spiel einmal.'}</div>}
          {shown.map(a => (
            <button type="button" key={a.id} className={`guide-key-row ${selected?.id === a.id ? 'active' : ''}`} onClick={() => setSelected(a)}>
              <span className="guide-key-name"><span>{a.name}</span><small>{a.group}</small></span>
              <KeyCap keyId={a.key} padId={a.pad} />
            </button>
          ))}
        </div>
        {selected && (
          <div className="guide-key-foot">
            {selected.key && padActions.length > 0 && (
              <Dropdown value={selected.pad} onChange={(e) => setSelected({ ...selected, pad: e.target.value })} aria-label="Controller-Aktion" style={{ minWidth: 0, flex: 1 }}>
                <option value="">Controller: automatisch</option>
                <option value="-">Controller: nicht anzeigen</option>
                {padActions.map(a => <option key={a.id} value={a.id}>{`${a.name} (${a.mod})`}</option>)}
              </Dropdown>
            )}
            <KeyCap keyId={selected.key} padId={selected.pad} />
            <button type="button" className="btn-primary" onClick={() => onPick({ key: selected.key, pad: selected.pad })}>Einfügen</button>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
