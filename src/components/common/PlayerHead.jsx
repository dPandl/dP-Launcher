import React, { useEffect, useState } from 'react';
import { User } from 'lucide-react';

// Minecraft-Kopf eines Spielers. Bedrock-Spieler (Punkt vor dem Namen) haben dort keinen Skin
// und bekommen wie bei einem Ladefehler ein neutrales Symbol. Der Name steht immer daneben oder im Hinweis.
export default function PlayerHead({ name, size = 28 }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [name]);

  return (
    <span className="player-head" style={{ width: size, height: size }} aria-hidden="true">
      {failed || name.startsWith('.')
        ? <User size={Math.round(size * 0.62)} />
        : <img src={`https://crafthead.net/helm/${encodeURIComponent(name)}`} alt="" draggable={false} onError={() => setFailed(true)} />}
    </span>
  );
}
