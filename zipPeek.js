// Liest einzelne Einträge aus einer ZIP- oder JAR-Datei, ohne die ganze Datei zu laden.
// Gelesen werden nur das Inhaltsverzeichnis am Dateiende und die gesuchten Einträge. Bei einer 80-MB-Mod
// sind das meist wenige KB statt 80 MB. Kann die Datei so nicht gelesen werden (z. B. ZIP64), kommt null
// zurück und der Aufrufer liest sie wie bisher komplett.
import fs from 'fs';
import zlib from 'zlib';

const EOCD_SIG = 0x06054b50;
const CEN_SIG = 0x02014b50;
const LOC_SIG = 0x04034b50;

function readAt(fd, position, length) {
  const buf = Buffer.alloc(length);
  const read = fs.readSync(fd, buf, 0, length, position);
  return read === length ? buf : buf.subarray(0, read);
}

// Inhaltsverzeichnis: Name → { method, compSize, size, offset }
function readDirectory(fd, fileSize) {
  const tailLen = Math.min(fileSize, 65557); // EOCD (22 Bytes) plus maximaler Kommentar
  const tail = readAt(fd, fileSize - tailLen, tailLen);
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (tail.readUInt32LE(i) === EOCD_SIG) { eocd = i; break; }
  }
  if (eocd < 0) return null;
  const count = tail.readUInt16LE(eocd + 10);
  const cenSize = tail.readUInt32LE(eocd + 12);
  const cenOffset = tail.readUInt32LE(eocd + 16);
  if (count === 0xffff || cenSize === 0xffffffff || cenOffset === 0xffffffff) return null; // ZIP64
  if (cenOffset + cenSize > fileSize) return null;
  const cen = readAt(fd, cenOffset, cenSize);
  const entries = new Map();
  let p = 0;
  for (let n = 0; n < count && p + 46 <= cen.length; n++) {
    if (cen.readUInt32LE(p) !== CEN_SIG) return null;
    const method = cen.readUInt16LE(p + 10);
    const compSize = cen.readUInt32LE(p + 20);
    const size = cen.readUInt32LE(p + 24);
    const nameLen = cen.readUInt16LE(p + 28);
    const extraLen = cen.readUInt16LE(p + 30);
    const commentLen = cen.readUInt16LE(p + 32);
    const offset = cen.readUInt32LE(p + 42);
    const name = cen.toString('utf8', p + 46, p + 46 + nameLen);
    entries.set(name, { method, compSize, size, offset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function readEntry(fd, entry) {
  const loc = readAt(fd, entry.offset, 30);
  if (loc.length < 30 || loc.readUInt32LE(0) !== LOC_SIG) return null;
  const dataStart = entry.offset + 30 + loc.readUInt16LE(26) + loc.readUInt16LE(28);
  const data = readAt(fd, dataStart, entry.compSize);
  if (entry.method === 0) return data;
  if (entry.method === 8) return zlib.inflateRawSync(data);
  return null;
}

// want(name) → true für jeden gesuchten Eintrag, oder ein Array mit Namen.
// Ergebnis: { name: Buffer } nur für gefundene Einträge, null wenn die Datei so nicht lesbar ist.
export function peekZip(filePath, want) {
  const match = Array.isArray(want) ? (name) => want.includes(name) : want;
  let fd;
  try {
    fd = fs.openSync(filePath, 'r');
    const size = fs.fstatSync(fd).size;
    const entries = readDirectory(fd, size);
    if (!entries) return null;
    const out = {};
    for (const [name, entry] of entries) {
      if (!match(name)) continue;
      if (entry.size > 8 * 1024 * 1024) continue; // nichts Riesiges für Name und Icon
      const data = readEntry(fd, entry);
      if (data) out[name] = data;
    }
    return out;
  } catch {
    return null;
  } finally {
    if (fd !== undefined) try { fs.closeSync(fd); } catch { /* egal */ }
  }
}
