// Eigene Dateiauswahl für TV-Modus und Steam-Gaming-Mode (dort lässt sich das Systemfenster nicht bedienen).
// Reine Logik ohne Electron: Ordner auflisten, filtern, Auswahl prüfen, freie Dateinamen finden.

import fs from 'fs';
import os from 'os';
import path from 'path';

const MAX_ENTRIES = 1500; // mehr wird zu träge, die neuesten stehen ohnehin oben
const HIDDEN_NAMES = new Set(['$recycle.bin', 'system volume information', 'desktop.ini', 'thumbs.db', 'lost+found']);

// Läuft der Launcher in Steams Gaming Mode (gamescope)? SteamDeck=1 allein reicht nicht, das gilt auch am Desktop.
export function isGamingModeSession(env = process.env, platform = process.platform) {
  if (platform !== 'linux') return false;
  if (env.GAMESCOPE_WAYLAND_DISPLAY || env.SteamGamepadUI === '1') return true;
  return [env.XDG_CURRENT_DESKTOP, env.ORIGINAL_XDG_CURRENT_DESKTOP, env.XDG_SESSION_DESKTOP, env.DESKTOP_SESSION]
    .some(value => /gamescope/i.test(value || ''));
}

// Erlaubte Endungen aus den Optionen von dialog.showOpenDialog. null = alles
export function allowedExtensions(filters) {
  const list = (filters || []).flatMap(f => f.extensions || []).map(e => String(e).toLowerCase());
  return list.length && !list.includes('*') ? list : null;
}

export const matchesExtensions = (name, extensions) =>
  !extensions || extensions.some(ext => name.toLowerCase().endsWith(`.${ext}`));

function folderError(err) {
  if (err.code === 'EACCES' || err.code === 'EPERM') return 'Auf diesen Ordner darfst du nicht zugreifen.';
  if (err.code === 'ENOENT' || err.code === 'ENOTDIR') return 'Diesen Ordner gibt es nicht mehr.';
  return 'Der Ordner lässt sich nicht öffnen.';
}

async function statOrNull(target) {
  try { return await fs.promises.stat(target); } catch { return null; }
}

// Ordner zuerst, darin jeweils das Neueste oben
async function readFolder(dir, extensions) {
  const dirents = await fs.promises.readdir(dir, { withFileTypes: true });
  const visible = dirents.filter(d => !d.name.startsWith('.') && !HIDDEN_NAMES.has(d.name.toLowerCase())
    && (d.isDirectory() || d.isSymbolicLink() || matchesExtensions(d.name, extensions)));
  const entries = [];
  for (let i = 0; i < visible.length; i += 64) {
    const part = await Promise.all(visible.slice(i, i + 64).map(async d => {
      const full = path.join(dir, d.name);
      const stat = await statOrNull(full);
      if (!stat || !(stat.isDirectory() || (stat.isFile() && matchesExtensions(d.name, extensions)))) return null;
      return { name: d.name, path: full, isDir: stat.isDirectory(), size: stat.size, mtime: stat.mtimeMs };
    }));
    entries.push(...part.filter(Boolean));
  }
  return entries.sort((a, b) => (Number(b.isDir) - Number(a.isDir)) || (b.mtime - a.mtime) || a.name.localeCompare(b.name, 'de'));
}

// Eingehängte SD-Karten und USB-Sticks unter Linux (/run/media/<Name> oder /run/media/<Nutzer>/<Name>)
export async function linuxMounts(roots = ['/run/media', '/media']) {
  const found = new Map();
  const walk = async (dir, parentDev, depth) => {
    let dirents;
    try { dirents = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const d of dirents) {
      if (d.name.startsWith('.')) continue;
      const full = path.join(dir, d.name);
      const stat = await statOrNull(full);
      if (!stat?.isDirectory()) continue;
      if (stat.dev !== parentDev) {
        const real = await fs.promises.realpath(full).catch(() => full);
        if (!found.has(real)) found.set(real, { name: d.name, path: full });
      } else if (depth > 1) {
        await walk(full, stat.dev, depth - 1);
      }
    }
  };
  for (const root of roots) {
    const stat = await statOrNull(root);
    if (stat) await walk(root, stat.dev, 2);
  }
  return [...found.values()];
}

async function windowsDrives() {
  const letters = 'CDEFGHIJKLMNOPQRSTUVWXYZAB'.split('');
  const drives = await Promise.all(letters.map(letter => {
    const root = `${letter}:\\`;
    // Getrennte Netzlaufwerke antworten sehr spät, sie werden dann weggelassen
    return Promise.race([
      statOrNull(root).then(stat => (stat ? { name: `Laufwerk ${letter}:`, path: root } : null)),
      new Promise(resolve => setTimeout(() => resolve(null), 1500))
    ]);
  }));
  return drives.filter(Boolean);
}

// folders: { downloads, documents, desktop } aus Electron
export async function shortcutList(folders, platform = process.platform) {
  const base = [
    { kind: 'downloads', name: 'Downloads', path: folders.downloads },
    { kind: 'documents', name: 'Dokumente', path: folders.documents },
    { kind: 'desktop', name: 'Desktop', path: folders.desktop },
    { kind: 'home', name: 'Persönlicher Ordner', path: os.homedir() }
  ];
  const existing = [];
  for (const item of base) {
    if (item.path && (await statOrNull(item.path))?.isDirectory()) existing.push(item);
  }
  const drives = platform === 'win32' ? await windowsDrives() : await linuxMounts();
  return [...existing, ...drives.map(d => ({ kind: 'drive', ...d }))];
}

// Eine offene Auswahl: merkt sich, was gezeigt wurde. Nur das lässt sich wählen.
export function createPickSession({ options = {}, startDir, shortcuts = [] }) {
  const extensions = allowedExtensions(options.filters);
  const multi = (options.properties || []).includes('multiSelections');
  const folders = new Set([startDir, ...shortcuts.map(s => s.path)].map(p => path.resolve(p)));
  const files = new Set();

  const addWithParents = (dir) => {
    for (let current = dir; ; current = path.dirname(current)) {
      folders.add(current);
      if (current === path.dirname(current)) break;
    }
  };
  addWithParents(path.resolve(startDir));

  return {
    multi,
    extensions,
    async list(dir) {
      const target = path.resolve(dir || startDir);
      const parent = path.dirname(target) === target ? null : path.dirname(target);
      const base = { dir: target, parent, entries: [], error: null, more: 0 };
      if (!folders.has(target)) return { ...base, error: 'Diesen Ordner kannst du hier nicht öffnen.' };
      addWithParents(target);
      try {
        const all = await readFolder(target, extensions);
        const entries = all.slice(0, MAX_ENTRIES);
        for (const entry of entries) {
          if (entry.isDir) folders.add(entry.path);
          else files.add(entry.path);
        }
        return { ...base, entries, more: all.length - entries.length };
      } catch (err) {
        return { ...base, error: folderError(err) };
      }
    },
    // null, wenn die Wahl nicht erlaubt ist
    choose(paths) {
      if (!Array.isArray(paths) || !paths.length || (!multi && paths.length > 1)) return null;
      const chosen = [...new Set(paths)];
      const ok = chosen.every(file => {
        if (!files.has(file) || !matchesExtensions(path.basename(file), extensions)) return false;
        try { return fs.statSync(file).isFile(); } catch { return false; }
      });
      return ok ? chosen : null;
    }
  };
}

// Schreibt nach dir/name, ohne je etwas zu überschreiben: sonst "name (2).ext". write bekommt den Pfad und muss
// bei vorhandener Datei mit EEXIST abbrechen. Liefert den benutzten Pfad.
export function writeToFreeName(dir, name, write) {
  fs.mkdirSync(dir, { recursive: true });
  const ext = path.extname(name);
  const base = name.slice(0, name.length - ext.length);
  for (let n = 1; n < 1000; n++) {
    const target = path.join(dir, n === 1 ? name : `${base} (${n})${ext}`);
    if (fs.existsSync(target)) continue;
    try {
      write(target);
      return target;
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
    }
  }
  throw new Error('Es gibt schon zu viele Dateien mit diesem Namen.');
}
