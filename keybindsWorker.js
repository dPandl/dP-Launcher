// Liest die Sprachdateien aller Mods in einem eigenen Thread, damit das Fenster nicht stehen bleibt
import { parentPort, workerData } from 'worker_threads';
import path from 'path';
import { describeBindings } from './keybinds.js';
import { describeController } from './controllerBinds.js';

const result = describeBindings(workerData);
let controller = null;
try { controller = describeController(path.dirname(workerData.optionsFile)); } catch (err) { console.warn('Controller:', err.message); }
// Auswahlrad: Controlify erlaubt dort auch jede Taste anderer Mods ("controlify_modded:<Tastenname>").
// Mods mit eigener Controller-Belegung lässt Controlify weg, die Aktionen gibt es dann schon direkt.
if (controller?.radial && Array.isArray(result.bindings)) {
  const native = new Set(controller.actions.map(a => a.mod));
  for (const b of result.bindings) {
    if (b.group === 'Minecraft' || native.has(b.group)) continue;
    const id = `controlify_modded:${String(b.id).toLowerCase().replace(/[^a-z0-9/._-]/g, '_').trim()}`;
    if (!controller.radial.candidates.includes(id)) controller.radial.candidates.push(id);
    controller.radial.names[id] = b.name;
    controller.radial.mods[id] = b.group;
  }
}
parentPort.postMessage({ ...result, controller, icons: { ...result.icons, ...controller?.icons } });
