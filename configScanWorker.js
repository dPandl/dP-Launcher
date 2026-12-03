// Eigener Thread für die Suche nach verwaisten Configs, damit das Fenster dabei nicht stehen bleibt
import { parentPort, workerData } from 'worker_threads';
import { findOrphanConfigs } from './configCleanup.js';

parentPort.postMessage(findOrphanConfigs(workerData));
