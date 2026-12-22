import React from 'react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { OnlinePlayerHeads } from './OnlinePlayers';

// Abzeichen „Online (2/20)“ oder „Offline“ und daneben die Köpfe der Spieler.
// status kommt aus useServerStatus, solange er fehlt, steht hier nichts.
export default function ServerLiveStatus({ status, showNames = false }) {
  if (!status) return null;
  const { online, players } = status;

  return (
    <>
      <span
        className="badge"
        style={{
          background: online ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
          color: online ? '#10b981' : '#ef4444',
          border: `1px solid ${online ? 'rgba(16, 185, 129, 0.4)' : 'rgba(239, 68, 68, 0.4)'}`
        }}
      >
        {online
          ? <><CheckCircle2 size={13} /> Online{players ? ` (${players.online}/${players.max})` : ''}</>
          : <><AlertCircle size={13} /> Offline</>}
      </span>
      {online && <OnlinePlayerHeads players={players} showNames={showNames} />}
    </>
  );
}
