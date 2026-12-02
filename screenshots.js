// Screenshots aller Server und Instanzen (Ordner "screenshots" im jeweiligen Spielordner).
//
// Eine ID enthält Besitzer und Dateinamen (base64url), es gibt also keine Tabelle, die veralten kann.
// Beim Auflösen wird geprüft, dass die Datei wirklich im Screenshot-Ordner dieses Besitzers liegt.

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

export const SCREENSHOT_RE = /\.(png|jpe?g|webp)$/i;
const OWNER_RE = /^(server|instance):[\w-]+$/;
const THUMB_WIDTH = 480;

export function encodeScreenshotId(ownerKey, filename) {
  return Buffer.from(`${ownerKey}\n${filename}`, 'utf8').toString('base64url');
}

export function decodeScreenshotId(id) {
  try {
    const text = Buffer.from(String(id || ''), 'base64url').toString('utf8');
    const [ownerKey, filename, extra] = text.split('\n');
    if (extra !== undefined || !OWNER_RE.test(ownerKey || '')) return null;
    if (!filename || filename !== path.basename(filename) || filename.startsWith('.') || !SCREENSHOT_RE.test(filename)) return null;
    return { ownerKey, filename };
  } catch {
    return null;
  }
}

export function contentTypeFor(filename) {
  const ext = path.extname(filename).toLowerCase();
  return ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
}

/**
 * @param {object} deps
 * @param {() => {key: string, kind: 'server'|'instance', name: string, dir: string}[]} deps.owners Spielordner aller Server und Instanzen
 * @param {string} deps.thumbDir Ordner für verkleinerte Vorschauen
 * @param {(file: string, width: number) => Promise<Buffer>} deps.makeThumbnail JPEG-Vorschau erzeugen
 * @param {(file: string) => Promise<void>} deps.trash Datei in den Papierkorb
 */
export function createScreenshotStore({ owners, thumbDir, makeThumbnail, trash }) {
  const shotDir = (owner) => path.join(owner.dir, 'screenshots');
  const ownerByKey = (key) => owners().find(o => o.key === key) || null;

  function resolve(id) {
    const parsed = decodeScreenshotId(id);
    if (!parsed) return null;
    const owner = ownerByKey(parsed.ownerKey);
    if (!owner) return null;
    const dir = path.resolve(shotDir(owner));
    const file = path.resolve(dir, parsed.filename);
    if (path.dirname(file) !== dir || !fs.existsSync(file)) return null;
    return { file, owner, filename: parsed.filename };
  }

  function list() {
    const items = [];
    const ownerList = [];
    for (const owner of owners()) {
      const dir = shotDir(owner);
      let count = 0;
      let names = [];
      try { names = fs.readdirSync(dir); } catch { names = []; }
      for (const name of names) {
        if (!SCREENSHOT_RE.test(name)) continue;
        let stat;
        try { stat = fs.statSync(path.join(dir, name)); } catch { continue; }
        if (!stat.isFile()) continue;
        count++;
        items.push({
          id: encodeScreenshotId(owner.key, name),
          name,
          ownerKey: owner.key,
          ownerKind: owner.kind,
          ownerName: owner.name,
          size: stat.size,
          mtime: Math.round(stat.mtimeMs)
        });
      }
      ownerList.push({ key: owner.key, kind: owner.kind, name: owner.name, count });
    }
    items.sort((a, b) => b.mtime - a.mtime);
    return { items, owners: ownerList };
  }

  // Vorschau einmal erzeugen und zwischenspeichern (Schlüssel: Pfad, Größe, Änderungszeit)
  const pending = new Map();
  async function thumbnail(id) {
    const hit = resolve(id);
    if (!hit) return null;
    const stat = fs.statSync(hit.file);
    const key = crypto.createHash('sha1').update(`${hit.file}|${stat.size}|${stat.mtimeMs}|${THUMB_WIDTH}`).digest('hex');
    const cached = path.join(thumbDir, `${key}.jpg`);
    if (fs.existsSync(cached)) return fs.promises.readFile(cached);
    if (!pending.has(key)) {
      pending.set(key, (async () => {
        const buffer = await makeThumbnail(hit.file, THUMB_WIDTH);
        await fs.promises.mkdir(thumbDir, { recursive: true });
        await fs.promises.writeFile(cached, buffer);
        return buffer;
      })().finally(() => pending.delete(key)));
    }
    return pending.get(key);
  }

  async function remove(ids) {
    let deleted = 0;
    for (const id of ids) {
      const hit = resolve(id);
      if (!hit) continue;
      await trash(hit.file);
      deleted++;
    }
    return deleted;
  }

  function folderOf(ownerKey) {
    const owner = ownerByKey(ownerKey);
    return owner ? shotDir(owner) : null;
  }

  // Neue Screenshots (F2 im Spiel) sofort zeigen: Ordner beobachten, Meldungen bündeln
  let watchers = [];
  let timer = null;
  function watch(onChange) {
    watchers.forEach(w => { try { w.close(); } catch { /* schon zu */ } });
    watchers = [];
    for (const owner of owners()) {
      const dir = shotDir(owner);
      if (!fs.existsSync(dir)) continue;
      try {
        watchers.push(fs.watch(dir, () => {
          clearTimeout(timer);
          timer = setTimeout(onChange, 600);
        }));
      } catch { /* Ordner nicht beobachtbar */ }
    }
  }

  return { list, resolve, thumbnail, remove, folderOf, watch };
}
