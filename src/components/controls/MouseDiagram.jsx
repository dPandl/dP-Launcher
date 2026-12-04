import React from 'react';

// Maus als Bild: linke und rechte Taste, Mausrad und die zwei Seitentasten sind anklickbar.
const BUTTONS = [
  { id: 'key.mouse.left', label: 'Links', d: 'M72 10 C32 12 10 46 10 102 L72 102 Z' },
  { id: 'key.mouse.right', label: 'Rechts', d: 'M78 10 C118 12 140 46 140 102 L78 102 Z' },
  { id: 'key.mouse.middle', label: 'Mitte', knob: true, d: 'M66 36 a9 9 0 0 1 18 0 v26 a9 9 0 0 1 -18 0 Z' },
  { id: 'key.mouse.5', label: 'Taste 5', knob: true, d: 'M4 118 h10 v28 h-10 a4 4 0 0 1 -4 -4 v-20 a4 4 0 0 1 4 -4 Z' },
  { id: 'key.mouse.4', label: 'Taste 4', knob: true, d: 'M4 152 h10 v28 h-10 a4 4 0 0 1 -4 -4 v-20 a4 4 0 0 1 4 -4 Z' }
];
const BODY = 'M75 8 C126 8 142 46 142 102 L142 164 C142 212 112 234 75 234 C38 234 8 212 8 164 L8 102 C8 46 24 8 75 8 Z';

export default function MouseDiagram({ byKey, selected, onSelect, nameOf }) {
  const cls = (id) => `md-hit ${(byKey[id] || []).length ? 'used' : ''} ${selected === id ? 'selected' : ''}`;
  const first = (id) => {
    const used = byKey[id] || [];
    return used.length ? `${nameOf(used[0])}${used.length > 1 ? ` +${used.length - 1}` : ''}` : 'frei';
  };
  return (
    <div className="md">
      <svg viewBox="0 0 150 242" role="group" aria-label="Maus">
        <path d={BODY} className="md-body" />
        <line x1={75} y1={10} x2={75} y2={102} className="md-split" />
        <line x1={10} y1={102} x2={140} y2={102} className="md-split" />
        {BUTTONS.map(b => (
          <g key={b.id}>
            <path d={b.d} className={`${cls(b.id)} ${b.knob ? 'knob' : ''}`} onClick={() => onSelect(selected === b.id ? null : b.id)} role="button" aria-label={`Maus ${b.label}`}>
              <title>{`${b.label}: ${(byKey[b.id] || []).map(nameOf).join(', ') || 'Nicht belegt'}`}</title>
            </path>
          </g>
        ))}
      </svg>
      <div className="md-legend">
        {BUTTONS.map(b => (
          <button key={b.id} type="button" className={`md-row ${selected === b.id ? 'selected' : ''} ${(byKey[b.id] || []).length ? 'used' : ''}`} onClick={() => onSelect(selected === b.id ? null : b.id)}>
            <strong>{b.label}</strong><span>{first(b.id)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
