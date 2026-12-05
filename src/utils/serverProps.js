// Einzelne Werte in der server.properties lesen und schreiben, alle anderen Zeilen bleiben unverändert.
// Geschrieben wird im Java-Format: Zeilenumbruch als \n, Sonderzeichen (auch Umlaute und §) als \uXXXX.
const lineOf = (key) => new RegExp(`^${key.replace(/[.\-]/g, '\\$&')}[ \\t]*[=:][ \\t]*([^\\r\\n]*)`, 'm');

const decode = (value) => value.replace(/\\(u[0-9a-fA-F]{4}|.)/g, (_, c) => (
  c.length > 1 ? String.fromCharCode(parseInt(c.slice(1), 16)) : c === 'n' ? '\n' : c === 't' ? '\t' : c
));

const encode = (value) => value
  .replace(/\\/g, '\\\\')
  .replace(/\r?\n/g, '\\n')
  .replace(/^ /, '\\ ')
  .replace(/[=:#!]/g, '\\$&')
  .replace(/[^\x20-\x7e]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0').toUpperCase()}`);

export function readProperty(text, key) {
  const match = lineOf(key).exec(text);
  return match ? decode(match[1]) : '';
}

export function writeProperty(text, key, value) {
  const line = `${key}=${encode(value)}`;
  if (lineOf(key).test(text)) return text.replace(lineOf(key), () => line);
  return `${text}${text && !text.endsWith('\n') ? '\n' : ''}${line}\n`;
}
