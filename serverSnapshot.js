// Kopie der Configs vom Hosting-Server: zum Herunterladen als ZIP und damit die KI sie lesen kann.
// Mitgenommen werden nur Config-Dateien. Konten, Sitzungen, Verläufe und Schlüsseldateien bleiben auf dem Server,
// Passwörter und Tokens in den übrigen Dateien werden ersetzt.

import { isPrivateConfig } from './src/utils/privateConfigs.js';
import fs from 'fs';
import path from 'path';

const CONFIG_FILE = /\.(ya?ml|json5?|jsonc|toml|properties|txt|cfg|conf)$/i;
const PRIVATE_PATH = /(accounts|sessions|vapid|audit|web-push|user-preferences|config-backup|known-display-names|pinned|moderation|history)|(^|\/)(tmp|update|docs|examples)(\/|$)/i;
const SECRET_LINE = /^([ \t]*["']?[\w.\- ]*?(?:token|password|passwd|secret|api[_-]?key|webhook|private[_-]?key)[\w.\- ]*?["']?[ \t]*[:=][ \t]*)([^\r\n]*)/gim;
// Schalter, Zahlen und leere Werte verraten nichts und bleiben stehen
const HARMLESS = /^(true|false|null|-?\d+(\.\d+)?|""|''|\{|\[)?[ \t]*,?[ \t]*(#.*)?$/i;
const MAX_SIZE = 1024 * 1024;
const MAX_DEPTH = 4;

export const redactConfig = (text) => String(text).replace(SECRET_LINE, (line, head, value) => (
  HARMLESS.test(value) ? line : `${head}"[entfernt]"${/,[ \t]*$/.test(value) ? ',' : ''}`
));

async function inParallel(items, limit, run) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) await run(items[next++]);
  }));
}

/**
 * @param {object} options
 * @param {(folder: string) => Promise<object[]>} options.list Einträge eines Ordners [{ name, is_file, size }]
 * @param {(remote: string) => Promise<Buffer>} options.download
 * @param {string} options.dir Zielordner, wird vorher geleert
 * @returns {Promise<{ files: string[], mods: string[], failed: string[] }>}
 */
export async function takeServerSnapshot({ list, download, dir, onProgress = () => {} }) {
  const wanted = [];
  const failed = [];
  let level = ['config'];
  for (let depth = 0; level.length && depth < MAX_DEPTH; depth++) {
    const nextLevel = [];
    await inParallel(level, 3, async (folder) => {
      let entries;
      try { entries = await list(`/${folder}`); } catch (err) {
        if (folder === 'config') throw err;
        failed.push(folder);
        return;
      }
      for (const entry of entries) {
        const relative = `${folder}/${entry.name}`;
        if (/[\\/]|^\.\.?$/.test(entry.name) || PRIVATE_PATH.test(relative) || isPrivateConfig(relative)) continue;
        if (entry.is_file === false) nextLevel.push(relative);
        else if (CONFIG_FILE.test(entry.name) && (entry.size || 0) <= MAX_SIZE) wanted.push(relative);
      }
    });
    level = nextLevel;
  }
  const root = await list('/');
  if (root.some(e => e.name === 'server.properties')) wanted.push('server.properties');
  const mods = (await list('/mods')).map(e => e.name).filter(n => /\.jar(\.disabled)?$/i.test(n)).sort();

  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const files = [];
  await inParallel(wanted, 3, async (relative) => {
    try {
      const target = path.join(dir, ...relative.split('/'));
      const text = redactConfig((await download(`/${relative}`)).toString('utf8'));
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, text);
      files.push(relative);
    } catch { failed.push(relative); }
    onProgress(files.length, wanted.length);
  });
  fs.writeFileSync(path.join(dir, 'mods.txt'), `${mods.join('\n')}\n`);
  return { files: files.sort(), mods, failed };
}
