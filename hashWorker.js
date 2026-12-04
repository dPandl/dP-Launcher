// Berechnet SHA-1 von Dateien in einem eigenen Thread. Der Hauptprozess leitet auch Maus und Scrollen
// an das Fenster weiter; rechnet er selbst, ruckelt der Launcher.
import { parentPort, workerData } from 'worker_threads';
import crypto from 'crypto';
import fs from 'fs';

const hashes = {};
const buf = Buffer.alloc(1024 * 1024);
for (const file of workerData.files || []) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const hash = crypto.createHash('sha1');
    let read;
    while ((read = fs.readSync(fd, buf, 0, buf.length, null)) > 0) hash.update(buf.subarray(0, read));
    hashes[file] = hash.digest('hex');
  } catch {
    hashes[file] = null;
  } finally {
    if (fd !== undefined) try { fs.closeSync(fd); } catch { /* egal */ }
  }
}
parentPort.postMessage(hashes);
