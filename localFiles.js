// Datei-Explorer für die Spielordner auf diesem PC. Alle Pfade sind relativ zum Spielordner.
// Gelöschtes wandert wie beim Server in den Ordner Papierkorb darin, erst was dort gelöscht wird, ist weg.
import fs from 'fs';
import path from 'path';

const TRASH = 'Papierkorb';
const SEPARATOR = '~~';
const TEXT_MAX = 1024 * 1024;

export function cleanRel(value) {
  const parts = String(value || '').split(/[\\/]/).filter(Boolean);
  if (parts.some(p => p === '..' || p === '.' || p.includes(':'))) throw new Error('Ungültiger Pfad.');
  return parts.join('/');
}

export function validName(name) {
  const value = String(name || '');
  if (!value || value === '.' || value === '..' || /[\\/:*?"<>|\r\n]/.test(value)) throw new Error(`Ungültiger Name: ${value}`);
  return value;
}

const resolve = (base, rel) => path.join(base, ...cleanRel(rel).split('/'));

function existing(base, rel) {
  if (!cleanRel(rel)) throw new Error('Der Spielordner selbst lässt sich nicht ändern.');
  const full = resolve(base, rel);
  if (!fs.existsSync(full)) throw new Error(`Nicht gefunden: ${rel}`);
  return full;
}

function move(from, to) {
  if (fs.existsSync(to)) throw new Error(`${path.basename(to)} gibt es dort schon.`);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.renameSync(from, to);
}

export function moveToLocalTrash(base, paths) {
  let stamp = Date.now();
  for (const rel of paths) {
    const from = existing(base, rel);
    const flat = cleanRel(rel).split('/').join(SEPARATOR);
    let to;
    do { to = path.join(base, TRASH, `${stamp++}${SEPARATOR}${flat}`); } while (fs.existsSync(to));
    move(from, to);
  }
}

export function runFileOp(base, { op, dir = '', path: rel = '', paths = [], name, to, text } = {}) {
  if (op === 'list') {
    const folder = resolve(base, dir);
    if (!fs.existsSync(folder)) return { entries: [] };
    const entries = fs.readdirSync(folder, { withFileTypes: true }).map(entry => {
      let stat = null;
      try { stat = fs.statSync(path.join(folder, entry.name)); } catch { /* defekter Verweis */ }
      return { name: entry.name, is_file: !(stat ? stat.isDirectory() : entry.isDirectory()), size: stat?.size, modified_at: stat?.mtime.toISOString() };
    });
    return { entries };
  }
  if (op === 'read') {
    const file = existing(base, rel);
    if (fs.statSync(file).size > TEXT_MAX) return { text: null };
    const buffer = fs.readFileSync(file);
    return { text: buffer.includes(0) ? null : buffer.toString('utf8') };
  }
  if (op === 'write') {
    fs.writeFileSync(existing(base, rel), String(text ?? ''), 'utf8');
    return {};
  }
  if (op === 'mkdir') {
    const folder = path.join(resolve(base, dir), validName(name));
    if (fs.existsSync(folder)) throw new Error(`${name} gibt es hier schon.`);
    fs.mkdirSync(folder, { recursive: true });
    return {};
  }
  if (op === 'rename') {
    move(existing(base, `${cleanRel(dir)}/${validName(name)}`), path.join(resolve(base, dir), validName(to)));
    return {};
  }
  if (op === 'trash') {
    moveToLocalTrash(base, paths);
    return {};
  }
  if (op === 'restore') {
    const parts = validName(name).split(SEPARATOR);
    if (cleanRel(dir) !== TRASH || parts.length < 2 || !/^\d+$/.test(parts[0])) throw new Error('Bei diesem Eintrag ist nicht bekannt, wo er vorher lag.');
    move(existing(base, `${TRASH}/${name}`), resolve(base, parts.slice(1).join('/')));
    return {};
  }
  if (op === 'delete') {
    // Endgültig löschen geht nur im Papierkorb (auch beim alten Ordnernamen)
    for (const item of paths) {
      if (![TRASH, 'config-entfernt'].includes(cleanRel(item).split('/')[0])) throw new Error('Endgültig gelöscht wird nur aus dem Papierkorb.');
      fs.rmSync(existing(base, item), { recursive: true, force: true });
    }
    return {};
  }
  throw new Error('Unbekannte Aktion.');
}
