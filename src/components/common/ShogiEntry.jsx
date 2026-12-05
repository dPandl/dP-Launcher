import React, { useState } from 'react';
import { Code, X } from 'lucide-react';
import { explainRule, parseVariable, variableName } from '../../utils/shogiRules';

// Eine Zeile aus warpRequirements oder warpSettings: verständlich dargestellt, nur die Werte sind Felder.
// Über den Quelltext-Knopf lässt sich die ganze Zeile bearbeiten.
export default function ShogiEntry({ line, number, label, onChange, onRemove }) {
  const [raw, setRaw] = useState(false);
  const variable = parseVariable(line);
  const parts = variable ? null : explainRule(line);
  const known = Boolean(variable || parts);

  return (
    <div className="lce-rule">
      <div className="lce-rule-main">
        {raw || !known ? (
          <textarea
            className="lce-list-entry"
            rows={1}
            value={line}
            spellCheck={false}
            onChange={(e) => onChange(e.target.value.replace(/[\r\n]+/g, ' '))}
            onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }}
            aria-label={`${label}, Eintrag ${number}`}
          />
        ) : variable ? (
          <label className="lce-rule-variable">
            <span>{variableName(variable.id)}</span>
            <input className="lce-rule-value" value={variable.value} onChange={(e) => onChange(variable.set(e.target.value))} />
          </label>
        ) : (
          <div className="lce-rule-text">
            {parts.map((part, i) => {
              if (typeof part === 'string') return <span key={i}>{part}</span>;
              if (part.variable) return <strong key={i} title="Wert aus den Warp settings">{part.variable}</strong>;
              return <input key={i} className="lce-rule-value" value={part.value} onChange={(e) => onChange(part.set(e.target.value))} aria-label={`${label}, Wert in Eintrag ${number}`} />;
            })}
          </div>
        )}
      </div>
      {known && (
        <button type="button" className={`btn-secondary ${raw ? 'active' : ''}`} onClick={() => setRaw(!raw)} aria-pressed={raw} title={raw ? 'Zurück zur einfachen Ansicht' : 'Ganze Zeile bearbeiten'} aria-label="Ganze Zeile bearbeiten">
          <Code size={13} />
        </button>
      )}
      <button type="button" className="btn-secondary" onClick={onRemove} title="Entfernen" aria-label={`Eintrag ${number} entfernen`}>
        <X size={13} />
      </button>
    </div>
  );
}
