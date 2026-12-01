import React, { useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, Terminal, Trash2 } from 'lucide-react';
import { Empty, TopBar } from '../components/Common.jsx';

const FILTERS = [
  { id: 'all', label: 'Alle' },
  { id: 'warn', label: 'Warnungen' },
  { id: 'error', label: 'Fehler' }
];

export default function ConsoleScreen({ logs, setLogs, onBack }) {
  const [filter, setFilter] = useState('all');
  const [follow, setFollow] = useState(true);
  const box = useRef(null);

  const visible = filter === 'all' ? logs : logs.filter(l => l.level === filter || (filter === 'warn' && l.level === 'error'));

  useEffect(() => {
    if (follow && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [visible.length, follow]);

  // Wer selbst nach oben scrollt, pausiert das automatische Mitlaufen
  function onScroll() {
    const el = box.current;
    if (!el) return;
    setFollow(el.scrollHeight - el.scrollTop - el.clientHeight < 40);
  }

  return (
    <div className="screen fill">
      <TopBar title="Konsole" onBack={onBack} />

      <div className="filters">
        {FILTERS.map(f => (
          <button key={f.id} className={`pill ${filter === f.id ? 'on' : ''}`} onClick={() => setFilter(f.id)}>{f.label}</button>
        ))}
        <button className="pill" onClick={() => setLogs([])} aria-label="Konsole leeren"><Trash2 size={15} />Leeren</button>
      </div>

      {visible.length === 0 ? (
        <Empty Icon={Terminal} text="Noch keine Ausgabe. Starte Minecraft, dann erscheint das Log hier." />
      ) : (
        <div className="console" ref={box} onScroll={onScroll}>
          {visible.map((l, i) => (
            <div key={i} className={`l ${l.level}`}><span className="t">{l.time}</span>{l.text}</div>
          ))}
        </div>
      )}

      {!follow && visible.length > 0 && (
        <button className="btn-secondary wide" style={{ marginTop: 10 }} onClick={() => setFollow(true)}>
          <ArrowDownToLine size={18} />Zum Ende springen
        </button>
      )}
    </div>
  );
}
