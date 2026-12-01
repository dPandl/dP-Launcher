import React from 'react';
import { Loader, Play, Square } from 'lucide-react';
import { api } from '../api/index.js';

// Start und Stopp unten am Bildschirm, mit dem Spielstatus des Launchers (game-status)
export default function GameDock({ status, sync, canStart, startLabel = 'Auf dem PC starten', onStart, toast }) {
  const idle = status.status === 'idle';
  const running = status.status === 'running';

  async function stop() {
    const res = await api.killGame().catch(err => ({ success: false, error: err.message }));
    if (res?.success === false && res.error) toast(res.error);
    else toast('Minecraft wird beendet');
  }

  return (
    <div className="dock">
      {sync?.running && sync.total > 0 && (
        <>
          <div className="statusline"><span>Mods werden abgeglichen</span><span>{sync.current}/{sync.total}</span></div>
          <div className="progress"><i style={{ width: `${Math.round((sync.current / sync.total) * 100)}%` }} /></div>
        </>
      )}
      {!idle && (
        <>
          <div className="statusline"><span>{status.message}</span><span>{Number(status.percent) || 0}%</span></div>
          <div className="progress"><i style={{ width: `${Number(status.percent) || 0}%` }} /></div>
        </>
      )}
      {idle && (
        // Derselbe Spielen-Knopf wie im Launcher, samt Jahreszeit-Effekten (Frost im Winter, Glühen im Herbst ...)
        <button className="btn-play-hero wide" disabled={!canStart || sync?.running} onClick={onStart}><Play size={20} fill="currentColor" /><span>{startLabel}</span></button>
      )}
      {!idle && !running && (
        <button className="btn-secondary wide" disabled><Loader size={20} className="spin" />Startet ...</button>
      )}
      {running && (
        <button className="btn-stop-hero wide" onClick={stop}><Square size={18} fill="currentColor" />Minecraft beenden</button>
      )}
    </div>
  );
}
