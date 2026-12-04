import { useEffect, useState } from 'react';

// Ob irgendein Server Chat, Karte oder Anleitungen hat (byServer: dasselbe je Server). Solange es nicht feststeht, gilt beides als vorhanden,
// damit "Chat & Karte" nicht kurz verschwindet und wieder auftaucht.
// refreshKey: neu prüfen, wenn sich Server oder Modliste ändern.
export default function useChatMapAvailability(refreshKey) {
  const [available, setAvailable] = useState({ chat: true, map: true, guides: true, byServer: {}, loaded: !window.electronAPI?.getChatMapAvailability });
  useEffect(() => {
    if (!window.electronAPI?.getChatMapAvailability) return undefined;
    let cancelled = false;
    window.electronAPI.getChatMapAvailability()
      .then(res => { if (!cancelled && res) setAvailable({ chat: Boolean(res.chat), map: Boolean(res.map), guides: res.guides !== false, byServer: res.byServer || {}, loaded: true }); })
      .catch(() => { if (!cancelled) setAvailable(prev => ({ ...prev, loaded: true })); });
    return () => { cancelled = true; };
  }, [refreshKey]);
  return available;
}
