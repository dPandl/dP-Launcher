import { useEffect, useState } from 'react';
import { getServers } from './serverAddress.js';

const EVENT = 'dp-ai-config';

// Eigene Server und Instanzen für den KI-Assistenten, Schlüssel wie auf der Mods-Seite
export function aiOwners(settings) {
  return [
    ...getServers(settings).map(s => ({ key: `server:${s.id}`, name: s.name || 'Server' })),
    ...(Array.isArray(settings?.instances) ? settings.instances : []).map(i => ({ key: `instance:${i.id}`, name: i.name || 'Instanz' }))
  ];
}

// Ist ein Key eingetragen? refresh: neu fragen, wenn sich der Wert ändert (am Handy die Einstellungen)
export function useHasAiKey(refresh) {
  const [hasKey, setHasKey] = useState(false);
  useEffect(() => {
    const load = () => window.electronAPI?.aiGetConfig?.().then(c => setHasKey(Boolean(c?.hasKey))).catch(() => {});
    load();
    window.addEventListener(EVENT, load);
    return () => window.removeEventListener(EVENT, load);
  }, [refresh]);
  return hasKey;
}
