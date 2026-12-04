import { spawn, spawnSync } from 'child_process';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';

// --fresh: Erststart-Test. Der Launcher läuft mit einem eigenen, leeren Datenordner, so wie ihn ein neuer
// Spieler beim ersten Start sieht (kein Server, keine Anmeldung, Tour noch nicht gesehen). Deine echten Daten
// bleiben unberührt, und er kann gleichzeitig mit dem normalen "npm run dev" laufen.
// --reset: den Erststart-Ordner vorher leeren, damit es wieder wie beim allerersten Start ist.
const args = process.argv.slice(2);
const fresh = args.includes('--fresh');
const reset = args.includes('--reset');
const port = fresh ? 5180 : 5173;
const devUrl = `http://localhost:${port}`;

const appData = process.env.APPDATA || (process.platform === 'darwin' ? path.join(os.homedir(), 'Library', 'Application Support') : path.join(os.homedir(), '.config'));
const freshRoot = path.join(appData, 'dP-Launcher-Erststart-Test');
if (fresh) {
  if (reset && fs.existsSync(freshRoot)) {
    fs.rmSync(freshRoot, { recursive: true, force: true });
    console.log('[Dev] Erststart-Test zurückgesetzt.');
  }
  fs.mkdirSync(freshRoot, { recursive: true });
  console.log(`[Dev] Erststart-Test, Daten in: ${freshRoot}`);
}

console.log('[Dev] Starte Vite Dev Server...');

const isWin = process.platform === 'win32';
const npxCmd = isWin ? 'npx.cmd' : 'npx';

// Vite darf nicht aus dem Terminal lesen, sonst fehlen dem Terminal Tastendrücke
const vite = spawn(npxCmd, ['vite', '--mode', 'electron', '--port', String(port), '--strictPort'], {
  stdio: ['ignore', 'inherit', 'inherit'],
  shell: isWin
});

// Unter Windows beendet vite.kill() nur die Shell, Vite selbst liefe weiter
function stopVite() {
  if (isWin) {
    spawnSync('taskkill', ['/pid', String(vite.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    vite.kill();
  }
}

function waitForVite(url, timeout = 30000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      http.get(url, (res) => {
        resolve();
      }).on('error', () => {
        if (Date.now() - start > timeout) {
          reject(new Error('Vite Dev Server Timeout'));
        } else {
          setTimeout(check, 300);
        }
      });
    };
    check();
  });
}

waitForVite(devUrl)
  .then(() => {
    console.log('[Dev] Vite läuft! Starte Electron...');
    const electron = spawn(npxCmd, ['electron', '.'], {
      stdio: 'inherit',
      shell: isWin,
      env: { ...process.env, DP_DEV_URL: devUrl, ...(fresh ? { DP_LAUNCHER_TEST_ROOT: freshRoot } : {}) }
    });

    electron.on('close', (code) => {
      console.log(`[Dev] Electron beendet (${code}). Stoppe Vite...`);
      stopVite();
      process.exit(code || 0);
    });
  })
  .catch(err => {
    console.error('[Dev] Fehler:', err.message);
    stopVite();
    process.exit(1);
  });
