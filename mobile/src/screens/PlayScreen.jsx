import React, { useState } from 'react';
import { Box, Check, Globe } from 'lucide-react';
import { api } from '../api/index.js';
import { Empty } from '../components/Common.jsx';
import GameDock from '../components/GameDock.jsx';

// Wie "Spielen" im Launcher: die eigenen Instanzen
export default function PlayScreen({ settings, status, sync, toast, goTo }) {
  const instances = Array.isArray(settings.instances) ? settings.instances : [];
  const [pickedId, setPickedId] = useState(null);
  const selected = instances.find(i => i.id === pickedId) || instances[0] || null;
  const busy = status.status !== 'idle' || sync.running;

  async function start() {
    const res = await api.launchInstance(selected.id).catch(err => ({ success: false, error: err.message }));
    if (res?.success === false) toast(res.error || 'Start fehlgeschlagen');
  }

  return (
    <>
      <div className="screen">
        <div className="top">
          <h1>Spielen</h1>
          <span className="conn"><span className="dot" />{api.companion.pcName}</span>
        </div>

        {instances.length === 0 && (
          <>
            <Empty Icon={Box} text="Du hast noch keine eigene Instanz. Lege sie im Launcher am PC unter Spielen an." />
            {(settings.servers || []).length > 0 && (
              <button className="btn-secondary wide" onClick={() => goTo('servers')}><Globe size={18} />Zum Server</button>
            )}
          </>
        )}

        <div className="list">
          {instances.map(item => {
            const sel = item.id === selected?.id;
            return (
              <button key={item.id} className={`card row ${sel ? 'sel' : ''}`} disabled={busy} onClick={() => setPickedId(item.id)} aria-pressed={sel}>
                <span className="ico"><Box size={22} /></span>
                <span className="grow">
                  <div className="title">{item.name}</div>
                  <div className="sub">{item.gameVersion} · {item.loader === 'fabric' ? 'Fabric' : 'Vanilla'}</div>
                </span>
                <span className="radio">{sel && <Check size={14} strokeWidth={3} />}</span>
              </button>
            );
          })}
        </div>
      </div>

      <GameDock status={status} sync={sync} canStart={Boolean(selected)} onStart={start} toast={toast} />
    </>
  );
}
