import React from 'react';
import { ChevronLeft } from 'lucide-react';

export function TopBar({ title, onBack, right }) {
  return (
    <div className="top">
      {onBack && <button className="back" onClick={onBack} aria-label="Zurück"><ChevronLeft size={22} /></button>}
      <h1>{title}</h1>
      {right}
    </div>
  );
}

// Umschalter wie im Launcher (segmented-control): die gleitende Pille setzt src/utils/segmented.js
export function Segmented({ value, onChange, options }) {
  return (
    <div className="segmented-control seg" role="tablist">
      {options.map(({ id, label, Icon }) => (
        <button key={id} type="button" role="tab" aria-selected={value === id} className={value === id ? 'active' : ''} onClick={() => onChange(id)}>
          {Icon && <Icon size={17} />}{label}
        </button>
      ))}
    </div>
  );
}

export function Switch({ on, onChange, label }) {
  return <button className={`switch ${on ? 'on' : ''}`} role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} />;
}

export function Skeletons({ count = 4 }) {
  return <div className="list">{Array.from({ length: count }, (_, i) => <div key={i} className="skeleton" />)}</div>;
}

export function Empty({ Icon, text }) {
  return (
    <div className="empty">
      {Icon && <Icon size={36} />}
      <div>{text}</div>
    </div>
  );
}
