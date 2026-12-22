import React from 'react';
import PlayerHead from './PlayerHead';

// Wer gerade auf dem Server ist. players = { online, max, names } aus check-server-status.
// Der Server nennt höchstens ein Dutzend Namen und kann sie auch ganz verbergen.
export default function OnlinePlayers({ players, limit = Infinity }) {
  if (!players) return null;
  const names = players.names || [];
  const shown = names.slice(0, limit);
  const online = Number(players.online) || 0;
  const more = Math.max(online, names.length) - shown.length;

  return (
    <span className="online-players">
      {shown.map(name => (
        <span key={name} className="online-player"><PlayerHead name={name} size={20} />{name}</span>
      ))}
      {online === 0 && names.length === 0 && <span className="online-players-note">Gerade ist niemand online.</span>}
      {online > 0 && names.length === 0 && <span className="online-players-note">Der Server verrät die Namen nicht.</span>}
      {shown.length > 0 && more > 0 && <span className="online-players-note">und {more} weitere</span>}
    </span>
  );
}

// Kurzfassung: nur Köpfe, der Name erscheint beim Drüberfahren oder mit der Tabulatortaste.
// Im TV-Modus gibt es kein Drüberfahren, dort stehen die Namen gleich dabei.
export function OnlinePlayerHeads({ players, limit = 5, showNames = false }) {
  const names = players?.names || [];
  const online = Number(players?.online) || 0;
  if (online === 0 && names.length === 0) return null;
  if (showNames || names.length === 0) return <OnlinePlayers players={players} limit={limit} />;

  const shown = names.slice(0, limit);
  const hidden = names.slice(limit);
  const more = Math.max(online, names.length) - shown.length;
  const unnamed = more - hidden.length;
  const moreText = [
    hidden.join(', '),
    unnamed > 0 ? `${unnamed} ${hidden.length ? 'weitere' : 'weitere, deren Namen der Server nicht nennt'}` : ''
  ].filter(Boolean).join(' und ');

  return (
    <span className="player-heads" role="group" aria-label="Spieler online">
      {shown.map(name => (
        <span key={name} className="player-heads-item" tabIndex={0} role="img" aria-label={name}>
          <PlayerHead name={name} />
          <span className="player-heads-tip" aria-hidden="true">{name}</span>
        </span>
      ))}
      {more > 0 && (
        <span className="player-heads-item player-heads-more" tabIndex={0} role="img" aria-label={moreText}>
          +{more}
          <span className="player-heads-tip" aria-hidden="true">{moreText}</span>
        </span>
      )}
    </span>
  );
}
