import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, CircleDot, Plus, Search, Trash2, X } from 'lucide-react';
import { getInputGlyph } from '../../utils/controllerPrompts';

// Auswahlrad von Controlify: eine geordnete Liste von Aktionen, die das Spiel in Seiten zu 8 Plätzen teilt.
// Platz 1 liegt oben, weiter geht es im Uhrzeigersinn.
const PAGE = 8;
const R_OUT = 112;
const R_IN = 40;
const C = 120;

function segment(i) {
  const a0 = (-90 - 22.5 + i * 45 + 1.5) * Math.PI / 180;
  const a1 = (-90 + 22.5 + i * 45 - 1.5) * Math.PI / 180;
  const p = (r, a) => `${(C + r * Math.cos(a)).toFixed(1)} ${(C + r * Math.sin(a)).toFixed(1)}`;
  return `M${p(R_OUT, a0)} A${R_OUT} ${R_OUT} 0 0 1 ${p(R_OUT, a1)} L${p(R_IN, a1)} A${R_IN} ${R_IN} 0 0 0 ${p(R_IN, a0)} Z`;
}
function center(i) {
  const a = (-90 + i * 45) * Math.PI / 180;
  const r = (R_OUT + R_IN) / 2 + 4;
  return [C + r * Math.cos(a), C + r * Math.sin(a)];
}

export default function RadialEditor({ radial, nameOf, opener, platform, padLabel, disabled, onSave }) {
  const list = radial?.actions || [];
  const [slot, setSlot] = useState(null);
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState('');
  const [modFilter, setModFilter] = useState(null);
  const searchRef = useRef(null);
  // Beim Wechsel des Platzes: Suche leeren und das Suchfeld direkt bereit machen
  useEffect(() => {
    setQuery('');
    if (slot !== null) searchRef.current?.focus();
  }, [slot]);
  const pages = Math.max(1, Math.ceil(list.length / PAGE) + (list.length % PAGE === 0 && list.length ? 1 : 0));
  const free = (radial?.candidates || []).filter(id => !list.includes(id));
  const modOf = (id) => radial?.mods?.[id] || 'Sonstiges';
  // Nach Mod gruppiert, Controlify zuerst
  const freeGroups = [...new Set(free.map(modOf))].sort((a, b) => (a === 'Controlify' ? -1 : b === 'Controlify' ? 1 : a.localeCompare(b, 'de')))
    .map(mod => [mod, free.filter(id => modOf(id) === mod).sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'de'))]);
  const q = query.trim().toLowerCase();
  const shownGroups = freeGroups
    .filter(([mod]) => !modFilter || mod === modFilter)
    .map(([mod, ids]) => [mod, q ? ids.filter(id => `${nameOf(id)} ${mod} ${id}`.toLowerCase().includes(q)) : ids])
    .filter(([, ids]) => ids.length);
  const pick = (id) => {
    const next = [...list];
    if (selectedId) next[slot] = id; else next.push(id);
    save(next, selectedId ? slot : next.length - 1);
  };

  const save = async (next, nextSlot) => {
    setSaving(true);
    const ok = await onSave(next);
    setSaving(false);
    if (ok) setSlot(nextSlot);
  };
  const move = (from, to) => {
    const next = [...list];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    save(next, to);
  };

  const openGlyph = opener?.input && opener.input !== 'empty' ? getInputGlyph(platform, opener.input) : null;
  const selectedId = slot !== null ? list[slot] : null;

  return (
    <div className="rad">
      <div className="rad-head">
        <CircleDot size={16} />
        <span>
          Öffnen mit{' '}
          {openGlyph && <img src={openGlyph} alt="" className="ctl-glyph small" />}
          <strong>{opener?.input && opener.input !== 'empty' ? padLabel(opener.input) : 'nicht belegt'}</strong>
          . Platz 1 liegt oben, weiter im Uhrzeigersinn. Mehr als 8 Aktionen kommen auf weitere Seiten.
        </span>
      </div>

      <div className="rad-pages">
        {Array.from({ length: pages }, (_, p) => (
          <div key={p} className="rad-page">
            <span className="rad-page-title">Seite {p + 1}</span>
            <svg viewBox="0 0 240 240" role="group" aria-label={`Auswahlrad Seite ${p + 1}`}>
              {Array.from({ length: PAGE }, (_, i) => {
                const index = p * PAGE + i;
                const id = list[index];
                const [x, y] = center(i);
                const isFree = !id;
                // Freie Plätze nur am Ende anklickbar, Lücken gibt es im Rad nicht
                const clickable = !isFree || index === list.length;
                return (
                  <g key={i} className={`rad-slot ${isFree ? 'free' : ''} ${slot === index ? 'selected' : ''} ${clickable ? '' : 'off'}`} onClick={() => clickable && !disabled && setSlot(slot === index ? null : index)}>
                    <path d={segment(i)} />
                    <foreignObject x={x - 36} y={y - 20} width={72} height={40} pointerEvents="none">
                      <div className="rad-text">{isFree ? (index === list.length ? <Plus size={14} /> : '') : nameOf(id)}</div>
                    </foreignObject>
                    <title>{isFree ? (index === list.length ? 'Aktion hinzufügen' : 'frei') : `${index + 1}. ${nameOf(id)}`}</title>
                  </g>
                );
              })}
              <circle cx={C} cy={C} r={R_IN - 6} className="rad-hub" />
              <text x={C} y={C} className="rad-hub-text">{p + 1}</text>
            </svg>
          </div>
        ))}
      </div>

      {slot !== null && !disabled && (
        <div className="rad-edit">
          <div className="rad-edit-head">
            <strong>{selectedId ? `Platz ${slot + 1}: ${nameOf(selectedId)}` : 'Neue Aktion am Ende'}</strong>
            {selectedId && (
              <>
                <button type="button" className="btn-secondary shots-icon-btn" disabled={saving || slot === 0} onClick={() => move(slot, slot - 1)} title="Einen Platz nach vorne" aria-label="Einen Platz nach vorne"><ChevronLeft size={15} /></button>
                <button type="button" className="btn-secondary shots-icon-btn" disabled={saving || slot === list.length - 1} onClick={() => move(slot, slot + 1)} title="Einen Platz nach hinten" aria-label="Einen Platz nach hinten"><ChevronRight size={15} /></button>
                <button type="button" className="btn-secondary ctl-chip" disabled={saving} onClick={() => save(list.filter((_, i) => i !== slot), null)}>
                  <Trash2 size={13} /><span>Aus dem Rad nehmen</span>
                </button>
              </>
            )}
            <button type="button" className="btn-secondary shots-icon-btn rad-edit-close" onClick={() => setSlot(null)} title="Schließen" aria-label="Schließen"><X size={15} /></button>
          </div>

          {free.length ? (
            <>
              <div className="rad-pick-bar">
                <label className="shots-search">
                  <Search size={15} />
                  <input ref={searchRef} type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={selectedId ? 'Ersetzen durch ... (suchen)' : 'Aktion suchen'} aria-label="Aktion suchen" />
                </label>
                <div className="rad-mods">
                  <button type="button" className={`rad-mod ${!modFilter ? 'on' : ''}`} onClick={() => setModFilter(null)}>Alle <small>{free.length}</small></button>
                  {freeGroups.map(([mod, ids]) => (
                    <button key={mod} type="button" className={`rad-mod ${modFilter === mod ? 'on' : ''}`} onClick={() => setModFilter(modFilter === mod ? null : mod)}>{mod} <small>{ids.length}</small></button>
                  ))}
                </div>
              </div>
              <div className="rad-pick">
                {shownGroups.length ? shownGroups.map(([mod, ids]) => (
                  <section key={mod}>
                    <h5>{mod}</h5>
                    <div className="rad-pick-grid">
                      {ids.map(id => (
                        <button key={id} type="button" className="rad-pick-item" disabled={saving} onClick={() => pick(id)} title={id}>{nameOf(id)}</button>
                      ))}
                    </div>
                  </section>
                )) : <p className="rad-pick-empty">Keine Aktion passt zur Suche.</p>}
              </div>
            </>
          ) : <p className="rad-pick-empty">Alle Aktionen sind schon im Rad.</p>}
        </div>
      )}
    </div>
  );
}
