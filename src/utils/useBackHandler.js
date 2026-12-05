import { useEffect, useRef, useState } from 'react';
import { registerBackHandler } from './navigation.js';

// Solange onBack gesetzt ist, führt der schwebende Zurück-Knopf unten links dorthin.
export function useBackHandler(onBack, label = 'Zurück') {
  const handler = useRef(onBack);
  handler.current = onBack;
  const [round, setRound] = useState(0);
  const active = Boolean(onBack);
  useEffect(() => {
    if (!active) return undefined;
    // Danach neu anmelden: bleibt die Ansicht offen (Rückfrage abgebrochen), bleibt auch der Knopf
    return registerBackHandler(() => { handler.current?.(); setRound(r => r + 1); }, label);
  }, [active, label, round]);
}
