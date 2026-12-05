import React, { useEffect, useState } from 'react';
import { Check, ChevronRight, Globe, RefreshCw, Terminal, Users } from 'lucide-react';
import { api } from '../api/index.js';
import { getActiveServer, getServers } from '../../../src/utils/serverAddress.js';
import { Empty } from '../components/Common.jsx';
import GameDock from '../components/GameDock.jsx';
import ConsoleScreen from './ConsoleScreen.jsx';

// Wie "Server" im Launcher: Server wählen (wird der aktive Server), abgleichen, spielen, Konsole
export default function ServerScreen(props) {
  const { settings, manifest, status, sync, startSync, toast, logs } = props;
  const servers = getServers(settings);
  const active = getActiveServer(settings);
  const [statuses, setStatuses] = useState({});
  const [showConsole, setShowConsole] = useState(false);
  const busy = status.status !== 'idle' || sync.running;

  // Erreichbarkeit wie im Launcher: check-server-status liefert players als { online, max }
  useEffect(() => {
    let cancelled = false;
    servers.forEach(server => {
      api.checkServerStatus(server.address)
        .then(res => { if (!cancelled) setStatuses(prev => ({ ...prev, [server.id]: res })); })
        .catch(() => {});
    });
    return () => { cancelled = true; };
  }, [servers.map(s => `${s.id}:${s.address}`).join('|')]); // eslint-disable-line react-hooks/exhaustive-deps

  async function choose(id) {
    if (id === active?.id) return;
    const res = await api.setActiveServer(id).catch(err => ({ success: false, error: err.message }));
    if (res?.success === false) toast(res.error || 'Server konnte nicht gewählt werden');
  }

  async function start() {
    const res = await api.companion.launchServer(active.id).catch(err => ({ success: false, error: err.message }));
    if (!res?.success) toast(res?.error || 'Start fehlgeschlagen');
  }

  if (showConsole) return <ConsoleScreen {...props} onBack={() => setShowConsole(false)} />;

  const lastLines = logs.slice(-3);

  return (
    <>
      <div className="screen">
        <div className="top">
          <h1>Server</h1>
          <span className="conn"><span className="dot" />{api.companion.pcName}</span>
        </div>

        {servers.length === 0 && <Empty Icon={Globe} text="Auf dem PC ist noch kein Server angelegt." />}

        <div className="list">
          {servers.map(server => {
            const sel = server.id === active?.id;
            const st = statuses[server.id];
            const players = st?.players && typeof st.players === 'object' ? st.players : null;
            return (
              <button key={server.id} className={`card row ${sel ? 'sel' : ''}`} disabled={busy} onClick={() => choose(server.id)} aria-pressed={sel}>
                <span className="ico"><Globe size={22} /></span>
                <span className="grow">
                  <div className="title">{sel && manifest?.serverName ? manifest.serverName : server.name}</div>
                  <div className="sub">
                    {server.address}{sel && manifest?.modpackVersion ? ` · Modpack ${manifest.modpackVersion}` : ''}
                  </div>
                  {players?.names?.length > 0 && (
                    <div className="sub" style={{ whiteSpace: 'normal' }}>
                      Online: {players.names.join(', ')}{players.online > players.names.length ? ` und ${players.online - players.names.length} weitere` : ''}
                    </div>
                  )}
                </span>
                {st && (
                  <span className={`chip ${st.online ? 'ok' : 'off'}`}>
                    {st.online
                      ? <><Users size={11} style={{ verticalAlign: '-1px' }} /> {Number(players?.online) || 0}/{Number(players?.max) || 0}</>
                      : 'Offline'}
                  </span>
                )}
                <span className="radio">{sel && <Check size={14} strokeWidth={3} />}</span>
              </button>
            );
          })}
        </div>

        {active && (
          <>
            {active.description && <p className="hint" style={{ margin: '12px 4px 0' }}>{active.description}</p>}

            <div className="card row" style={{ marginTop: 12 }}>
              <span className="ico"><RefreshCw size={20} className={sync.running ? 'spin' : ''} /></span>
              <span className="grow">
                <div className="title">Mods synchronisieren</div>
                <div className="sub">
                  {sync.running ? `${sync.current}/${sync.total || '…'} ${sync.modName}` : 'Gleicht die Mods mit der Modliste des Servers ab'}
                </div>
              </span>
              <button className="btn-primary" style={{ width: 'auto', padding: '0 16px', minHeight: 40 }} disabled={busy} onClick={() => startSync(active.id)}>
                {sync.running ? 'Läuft' : 'Start'}
              </button>
            </div>

            <button className="card row" style={{ marginTop: 10 }} onClick={() => setShowConsole(true)}>
              <span className="ico"><Terminal size={20} /></span>
              <span className="grow">
                <div className="title">Konsole</div>
                <div className="sub mono">{lastLines.length ? lastLines[lastLines.length - 1].text : 'Noch keine Ausgabe'}</div>
              </span>
              <ChevronRight size={18} color="var(--muted)" />
            </button>
          </>
        )}
      </div>

      <GameDock status={status} sync={sync} canStart={Boolean(active)} onStart={start} toast={toast} startLabel="Server auf dem PC starten" />
    </>
  );
}
