// Aufbereitung von Zeilen der Server-Konsole (Panel). Gemeinsam für den Launcher und die Handy-Seite.

// Bereinigt ANSI-Farbcodes aus Konsolenausgaben
export function cleanAnsi(text) {
  if (typeof text !== 'string') return String(text ?? '');
  return text.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '').replace(/[\x00-\x09\x0B-\x1F\x7F]/g, '');
}

// Analysiert eine Logzeile für Syntax-Highlighting
export function parseLogLine(rawText) {
  let text = cleanAnsi(rawText).trim();
  let type = 'info';
  let badge = null;

  // Befehl (entweder mit '> ' Prefix oder Wings-Echo ohne Zeitstempel wie 'op Spieler', 'whitelist on', etc.)
  if (text.startsWith('> ') || text.startsWith('Befehl gesendet:') || (!text.startsWith('[') && !text.includes('INFO') && !text.includes('WARN') && !text.includes('ERROR') && !text.includes(':') && text.length < 80)) {
    type = 'command';
    if (!text.startsWith('> ')) {
      text = `> ${text}`;
    }
  } else if (/\[.*?\b(ERROR|FATAL|EXCEPTION|CRITICAL)\b.*?\]/i.test(text) || text.startsWith('[FEHLER]') || /Exception in thread/i.test(text)) {
    type = 'error';
    badge = 'ERROR';
  } else if (/\[.*?\b(WARN|WARNING)\b.*?\]/i.test(text)) {
    type = 'warn';
    badge = 'WARN';
  } else if (/joined the game|left the game/i.test(text)) {
    type = 'player';
  }

  return { text, type, badge };
}
