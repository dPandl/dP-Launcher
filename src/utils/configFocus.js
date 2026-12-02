import { useEffect, useRef } from 'react';

// Der KI-Assistent zeigt eine Einstellung: Seite öffnen, Datei laden, Feld hervorheben.
// Die Seiten werden erst nach dem Wechsel eingehängt, deshalb bleibt die letzte Anfrage gespeichert
// und jede Seite holt sie beim Einhängen ab.
//
// focus: { target: 'test' | 'player', file, id, value, reason, seq }

let current = null;
let seq = 0;
const listeners = new Set();

export function requestConfigFocus(focus) {
  current = { ...focus, seq: ++seq };
  listeners.forEach(fn => fn(current));
}

export function clearConfigFocus() {
  current = null;
  listeners.forEach(fn => fn(null));
}

export function getConfigFocus() {
  return current;
}

// Ruft handler mit jeder neuen Anfrage auf (auch mit einer, die schon vor dem Einhängen kam).
// match(focus) entscheidet, ob die Anfrage diese Seite betrifft.
export function useConfigFocus(handler, match = () => true) {
  const handled = useRef(0);
  const handlerRef = useRef(handler);
  const matchRef = useRef(match);
  handlerRef.current = handler;
  matchRef.current = match;
  useEffect(() => {
    const run = (focus) => {
      if (!focus || focus.seq <= handled.current || !matchRef.current(focus)) return;
      handled.current = focus.seq;
      handlerRef.current(focus);
    };
    run(current);
    listeners.add(run);
    return () => listeners.delete(run);
  }, []);
}
