// Eigener Thread für die Suche nach verwaisten Configs und deren Mods, damit das Fenster dabei nicht stehen bleibt
import { parentPort, workerData } from 'worker_threads';
import { findOrphanConfigs, findConfigOwners } from './configCleanup.js';

const { mode, ...data } = workerData;
parentPort.postMessage(mode === 'owners' ? findConfigOwners(data) : findOrphanConfigs(data));
