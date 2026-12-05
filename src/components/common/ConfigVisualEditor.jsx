import React, { useEffect, useMemo, useState } from 'react';
import { Code, Info, Plus, Sparkles, X } from 'lucide-react';
import Dropdown from './Dropdown';
import ShogiEntry from './ShogiEntry';
import { parseVariable } from '../../utils/shogiRules';
import { parseConfig, applyConfigEdit, prettifyConfigKey } from '../../utils/configParser';

// Grafischer Config-Editor: Gruppen, Schalter, Zahlen, Auswahl, Listen. Gemeinsam für die eigenen Configs,
// die Testinstanz (Modpack) und die Configs auf dem Server (BisectHosting).
//
// fileName        Dateiname (bestimmt das Format)
// content         Inhalt der Datei
// onChange        bekommt den neuen Inhalt; geändert wird nur der eine Wert an seiner Stelle
// focus           vom KI-Assistenten gezeigte Einstellung { id, value, reason, seq } oder null
// onDismissFocus  Hinweis schließen
// onSwitchToCode  in den Quelltext wechseln
export default function ConfigVisualEditor({ fileName, content, onChange, focus, onDismissFocus, onSwitchToCode }) {
  const parsedConfig = useMemo(() => parseConfig(fileName || '', content || ''), [fileName, content]);
  const visualConfigItems = parsedConfig.items;
  const hasSettingsInVisual = visualConfigItems.some(i => i.type === 'setting');
  const handleVisualChange = (item, newValue) => onChange(applyConfigEdit(content, { ...item, format: parsedConfig.format }, newValue));

  // Zum gezeigten Feld scrollen
  useEffect(() => {
    if (!focus?.id) return undefined;
    const timer = setTimeout(() => {
      const el = document.querySelector(`.lce-setting[data-setting-id="${CSS.escape(focus.id)}"]`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
    return () => clearTimeout(timer);
  }, [focus?.id, focus?.seq, fileName]);

  return (
    <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '4px' }}>
        Hier kannst du alle Einstellungen per Schalter und Eingabefeld direkt ändern. Die Datei wird im Hintergrund formatiert.
      </div>

      {!hasSettingsInVisual && (
        <div
          style={{
            padding: '16px',
            borderRadius: '12px',
            background: 'var(--bg-well)',
            border: '1px dashed var(--border-card)',
            textAlign: 'center',
            color: 'var(--text-muted)',
            fontSize: '13px'
          }}
        >
          <p style={{ margin: '0 0 8px 0', fontWeight: 600 }}>
            {parsedConfig.error ? 'Die Datei hat einen Fehler und lässt sich nur im Quelltext bearbeiten.' : 'In dieser Datei gibt es keine Einstellungen zum Anklicken.'}
          </p>
          {parsedConfig.error && <p style={{ margin: '0 0 8px 0', fontSize: '12px', fontFamily: 'monospace' }}>{parsedConfig.error}</p>}
          <button
            type="button"
            className="btn-secondary"
            onClick={() => onSwitchToCode?.()}
            style={{ fontSize: '12px', padding: '6px 14px' }}
          >
            <Code size={13} />
            <span>In den Quelltext-Modus wechseln</span>
          </button>
        </div>
      )}

      {visualConfigItems.map((item, i) => {
        // Untergruppen leicht einrücken (z. B. "quality" in sodium-options.json)
        const indent = Math.min(item.depth || 0, 4) * 14;
        if (item.type === 'note') {
          return (
            <div key={i} className="lce-note" style={{ marginLeft: `${indent}px` }}>
              <Info size={14} style={{ flexShrink: 0, marginTop: '1px' }} />
              <span>{item.text}</span>
            </div>
          );
        }
        if (item.type === 'section') {
          return (
            <div
              key={i}
              className="lce-section"
              style={{
                marginTop: item.depth > 0 ? '8px' : '16px',
                marginLeft: `${indent}px`,
                paddingBottom: '6px',
                borderBottom: `${item.depth > 0 ? 1 : 2}px solid var(--color-primary-border, rgba(234, 88, 12, 0.2))`
              }}
            >
              <span style={{ fontSize: item.depth > 0 ? '13.5px' : '15px', fontWeight: 800, color: 'var(--color-primary)', wordBreak: 'break-word' }}>
                {item.title.split(' › ').map(prettifyConfigKey).join(' › ')}
              </span>
              {item.description && (
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px', whiteSpace: 'pre-line' }}>
                  {item.description}
                </div>
              )}
            </div>
          );
        }

        const isOn = String(item.value).toLowerCase() === 'true';
        const settingKey = item.path.join(' / ');
        const isFocused = Boolean(focus && focus.id === settingKey);
        const wideList = item.valType === 'list' && item.list.some(l => String(l.value).length > LONG_ENTRY || parseVariable(String(l.value)));
        return (
          <div
            key={i}
            data-setting-id={settingKey}
            className={`lce-setting ${isFocused ? 'lce-ai-highlight' : ''}`}
            style={{
              display: 'flex',
              alignItems: item.valType === 'list' ? 'flex-start' : 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '10px',
              marginLeft: `${indent}px`,
              padding: '10px 14px',
              background: item.key === 'enabled' ? 'var(--color-primary-soft)' : 'var(--bg-well)',
              border: `1px solid ${item.key === 'enabled' ? 'var(--color-primary-border)' : 'var(--border-card)'}`,
              borderRadius: '12px'
            }}
          >
            <div className="lce-setting-label">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-main)', wordBreak: 'break-word' }}>
                  {prettifyConfigKey(item.key)}
                </span>
                {item.key === 'enabled' && (
                  <span style={{ fontSize: '10.5px', background: 'var(--color-primary)', color: '#ffffff', padding: '1px 6px', borderRadius: '6px', fontWeight: 700 }}>
                    Hauptschalter
                  </span>
                )}
              </div>
              {/* Der echte Name in der Datei, klein darunter (zum Wiederfinden im Quelltext) */}
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'monospace', opacity: 0.75, wordBreak: 'break-all' }}>{item.key}</div>
              {item.description && (
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px', lineHeight: 1.4, whiteSpace: 'pre-line' }}>
                  {item.description}
                </div>
              )}
            </div>

            <div className="lce-setting-control" style={{ display: 'flex', alignItems: 'center', gap: '8px', maxWidth: '100%', ...(wideList ? { flexBasis: '100%' } : null) }}>
              {item.valType === 'boolean' ? (
                <label style={{ position: 'relative', display: 'inline-block', width: '48px', height: '26px', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={isOn}
                    onChange={(e) => handleVisualChange(item, e.target.checked ? 'true' : 'false')}
                    aria-label={item.key}
                    style={{ opacity: 0, width: 0, height: 0 }}
                  />
                  <span style={{ position: 'absolute', inset: 0, background: isOn ? '#10b981' : '#cbd5e1', borderRadius: '999px', transition: '0.2s ease', boxShadow: 'inset 0 1px 3px rgba(0,0,0,0.1)' }}>
                    <span style={{ position: 'absolute', height: '20px', width: '20px', left: isOn ? '25px' : '3px', bottom: '3px', background: '#ffffff', borderRadius: '50%', transition: '0.2s ease', boxShadow: '0 2px 4px rgba(0,0,0,0.2)' }} />
                  </span>
                </label>
              ) : item.valType === 'list' ? (
                <ConfigListEditor values={item.list.map(l => String(l.value))} onChange={(next) => handleVisualChange(item, next)} label={item.key} wide={wideList} />
              ) : item.options ? (
                <Dropdown value={item.value} onChange={(e) => handleVisualChange(item, e.target.value)} aria-label={item.key} style={{ minWidth: '160px', height: '32px', fontSize: '12.5px' }}>
                  {(item.options.includes(item.value) ? item.options : [item.value, ...item.options]).map(opt => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </Dropdown>
              ) : item.valType === 'number' ? (
                <input
                  type="text"
                  inputMode="decimal"
                  value={item.value}
                  onChange={(e) => handleVisualChange(item, e.target.value.replace(',', '.'))}
                  aria-label={item.key}
                  style={{ width: '120px', padding: '6px 10px', borderRadius: '8px', border: '1px solid var(--border-card)', fontSize: '13px', fontFamily: 'monospace', textAlign: 'right', background: 'var(--bg-input)', color: 'var(--text-main)' }}
                />
              ) : (
                <input
                  type="text"
                  value={item.value}
                  onChange={(e) => handleVisualChange(item, e.target.value)}
                  aria-label={item.key}
                  style={{ width: '240px', maxWidth: '100%', padding: '6px 10px', borderRadius: '8px', border: '1px solid var(--border-card)', fontSize: '13px', fontFamily: 'monospace', background: 'var(--bg-input)', color: 'var(--text-main)' }}
                />
              )}
            </div>
            {isFocused && (
              <div className="lce-ai-hint">
                <Sparkles size={14} />
                <span>
                  Vorschlag: auf <code>{focus.value}</code> stellen{focus.reason ? `. ${focus.reason}` : ''}
                  {String(item.valType === 'list' ? JSON.stringify(item.list.map(l => l.value)) : item.value) === String(focus.value) ? ' (ist schon so eingestellt)' : ''}
                </span>
                <button type="button" className="ai-icon-btn" onClick={() => onDismissFocus?.()} aria-label="Hinweis schließen" title="Hinweis schließen" style={{ width: 22, height: 22, marginLeft: 'auto' }}><X size={12} /></button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// Ab dieser Länge passt ein Listeneintrag nicht mehr in einen Chip
const LONG_ENTRY = 34;

// Liste aus einfachen Werten (z. B. gesperrte Blöcke): Einträge entfernen oder neue hinzufügen
function ConfigListEditor({ values, onChange, label, wide }) {
  const [draft, setDraft] = useState('');
  const add = () => {
    const v = draft.trim();
    if (!v) return;
    onChange([...values, v]);
    setDraft('');
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', width: wide ? '100%' : '320px', maxWidth: '100%' }}>
      {wide ? (
        // Lange Einträge und Regeln: je eine Zeile, bekannte Regeln verständlich dargestellt
        values.map((v, k) => (
          <ShogiEntry
            key={k}
            line={v}
            number={k + 1}
            label={label}
            onChange={(next) => onChange(values.map((old, j) => (j === k ? next : old)))}
            onRemove={() => onChange(values.filter((_, j) => j !== k))}
          />
        ))
      ) : values.length > 0 ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          {values.map((v, k) => (
            <span key={`${k}-${v}`} className="lce-chip" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', maxWidth: '100%', padding: '3px 4px 3px 9px', borderRadius: '999px', background: 'var(--bg-card)', border: '1px solid var(--border-card)', fontSize: '12px', fontFamily: 'monospace' }}>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={v}>{v}</span>
              <button
                type="button"
                onClick={() => onChange(values.filter((_, j) => j !== k))}
                aria-label={`${v} entfernen`}
                title="Entfernen"
                style={{ display: 'flex', border: 'none', background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer', padding: '2px', borderRadius: '999px' }}
              >
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      ) : (
        <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Leer</span>
      )}
      <div style={{ display: 'flex', gap: '6px' }}>
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
          placeholder="Neuer Eintrag"
          aria-label={`Eintrag zu ${label} hinzufügen`}
          style={{ flex: 1, minWidth: 0, padding: '6px 10px', borderRadius: '8px', border: '1px solid var(--border-card)', fontSize: '12.5px', fontFamily: 'monospace', background: 'var(--bg-input)', color: 'var(--text-main)' }}
        />
        <button type="button" className="btn-secondary" onClick={add} disabled={!draft.trim()} title="Hinzufügen" aria-label="Hinzufügen" style={{ padding: '6px 10px' }}>
          <Plus size={13} />
        </button>
      </div>
    </div>
  );
}
