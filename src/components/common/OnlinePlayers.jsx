import React from 'react';
import { User } from 'lucide-react';

// Wer gerade auf dem Server ist. players = { online, max, names } aus check-server-status.
// Der Server nennt höchstens ein Dutzend Namen und kann sie auch ganz verbergen.
export default function OnlinePlayers({ players }) {
  if (!players) return null;
  const names = players.names || [];
  const online = Number(players.online) || 0;
  const more = Math.max(0, online - names.length);

  return (
    <div className="online-players">
      {names.map(name => (
        <span key={name} className="online-player"><User size={12} aria-hidden="true" />{name}</span>
      ))}
      {online === 0 && <span className="online-players-note">Gerade ist niemand online.</span>}
      {online > 0 && names.length === 0 && <span className="online-players-note">Der Server verrät die Namen nicht.</span>}
      {names.length > 0 && more > 0 && <span className="online-players-note">und {more} weitere</span>}
    </div>
  );
}
