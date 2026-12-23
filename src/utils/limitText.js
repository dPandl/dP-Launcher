// Kürzt auf höchstens max UTF-16-Einheiten (so zählen auch Java und die Mods), aber nur an ganzen Zeichen:
// Ein Emoji, auch aus mehreren Teilen, bleibt ganz oder fällt ganz weg.
export function limitText(value, max) {
  const text = String(value ?? '');
  if (text.length <= max) return text;
  const segments = typeof Intl !== 'undefined' && Intl.Segmenter
    ? new Intl.Segmenter('de', { granularity: 'grapheme' }).segment(text)
    : Array.from(text, segment => ({ segment }));
  let end = 0;
  for (const { segment } of segments) {
    if (end + segment.length > max) break;
    end += segment.length;
  }
  return text.slice(0, end);
}

// Wie maxLength im Eingabefeld, nur ohne zerschnittene Zeichen: Gekürzt wird das Eingefügte vor dem Cursor,
// der Text dahinter bleibt. Liefert den neuen Text und die Stelle des Cursors.
export function limitInput(previous, next, caret, max) {
  if (next.length <= max || next.length <= previous.length) return { text: next, caret };
  if (previous.length > max) return { text: previous, caret: Math.max(0, caret - (next.length - previous.length)) };
  const tail = next.slice(caret);
  const head = limitText(next.slice(0, caret), Math.max(0, max - tail.length));
  return { text: head + tail, caret: head.length };
}
