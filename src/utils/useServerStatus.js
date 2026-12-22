import { useEffect, useState } from 'react';

const REFRESH_MS = 30000;

// Fragt den Server, ob er erreichbar ist und wer gerade spielt: sofort, dann alle 30 Sekunden.
// Bei verstecktem Fenster ruht die Abfrage. address null heißt: gar nicht fragen
// (eine leere Adresse beantwortet der Hauptprozess mit dem aktiven Server).
export function useServerStatus(address) {
  const [status, setStatus] = useState(null);

  useEffect(() => {
    setStatus(null); // Der Stand des vorigen Servers gilt nicht mehr
    if (address === null || !window.electronAPI?.checkServerStatus) return undefined;
    let cancelled = false;

    const refresh = async () => {
      if (document.hidden) return; // Im Hintergrund pausieren
      try {
        const res = await window.electronAPI.checkServerStatus(address);
        if (!cancelled) setStatus(res);
      } catch (e) {}
    };

    refresh();
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener('visibilitychange', refresh);

    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [address]);

  return status;
}
