// Liest die Sprachdateien aller Mods in einem eigenen Thread, damit das Fenster nicht stehen bleibt
import { parentPort, workerData } from 'worker_threads';
import path from 'path';
import { describeBindings } from './keybinds.js';
import { describeController } from './controllerBinds.js';

const result = describeBindings(workerData);
let controller = null;
try { controller = describeController(path.dirname(workerData.optionsFile)); } catch (err) { console.warn('Controller:', err.message); }
parentPort.postMessage({ ...result, controller, icons: { ...result.icons, ...controller?.icons } });
