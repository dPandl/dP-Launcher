// Liest die Sprachdateien aller Mods in einem eigenen Thread, damit das Fenster nicht stehen bleibt
import { parentPort, workerData } from 'worker_threads';
import path from 'path';
import { describeBindings } from './keybinds.js';
import { describeDpController } from './dpController.js';
import { preparePad } from './controlPresets.js';

const result = describeBindings(workerData);
let controller = null;
try {
  const pad = workerData.padPresets;
  controller = describeDpController(path.dirname(workerData.optionsFile), {
    fallback: workerData.padFallback === true,
    prepare: pad && typeof pad === 'object' ? (info, cfg, dpMod) => preparePad(info, cfg, pad, {}, dpMod).cfg : undefined
  });
} catch (err) { console.warn('Controller:', err.message); }
parentPort.postMessage({ ...result, controller, icons: { ...result.icons, ...controller?.icons } });
