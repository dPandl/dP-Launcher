// Handy-Anbindung: ein kleiner Webserver im Hauptprozess des Launchers.
// Er liefert die Handy-Seite (dist-mobile) aus, nimmt Befehle per POST an und schickt Ereignisse
// (Spielstatus, Log, Abgleich ...) als Server-Sent-Events. Ohne Token kommt nichts durch, außer der Seite selbst.
import http from 'http';
import fs from 'fs';
import path from 'path';
import os from 'os';
import crypto from 'crypto';

export const DEFAULT_PORT = 47800;
const PORT_TRIES = 10;
// Anleitungen werden mit allen Bildern (Data-URLs) auf einmal gespeichert, das sind schnell mehrere Megabyte
const MAX_BODY = 125 * 1024 * 1024;
const KEEPALIVE_MS = 20000;
// Nach so vielen falschen Tokens von einer Adresse wird sie kurz gesperrt
const MAX_FAILURES = 10;
const FAILURE_WINDOW_MS = 60 * 1000;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8'
};

export function generateToken() {
  return crypto.randomBytes(24).toString('base64url');
}

// Adressen des PCs im Netzwerk, die private zuerst (Heimnetz vor VPN und Sonstigem)
export function lanAddresses() {
  const found = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const entry of list || []) {
      if (entry.family !== 'IPv4' || entry.internal) continue;
      if (entry.address.startsWith('169.254.')) continue;
      const priv = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(entry.address);
      found.push({ name, address: entry.address, priv });
    }
  }
  return found.sort((a, b) => Number(b.priv) - Number(a.priv));
}

function sameToken(given, expected) {
  if (!given || !expected) return false;
  // Über einen Hash vergleichen, damit Länge und Zeitpunkt nichts verraten
  const a = crypto.createHash('sha256').update(String(given)).digest();
  const b = crypto.createHash('sha256').update(String(expected)).digest();
  return crypto.timingSafeEqual(a, b);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new Error('Anfrage zu groß'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {});
      } catch {
        reject(new Error('Ungültiges JSON'));
      }
    });
    req.on('error', reject);
  });
}

/**
 * @param {object} options
 * @param {string} options.webRoot Ordner mit der gebauten Handy-Seite
 * @param {Record<string, Function>} options.handlers Erlaubte Befehle. Nur diese Namen sind aufrufbar.
 * @param {(query: URLSearchParams) => Promise<{contentType: string, buffer: Buffer} | null>} [options.getFile] Dateien wie Mod-Icons
 * @param {() => void} [options.onClientsChanged]
 */
export function createCompanionServer({ webRoot, handlers, getFile, onClientsChanged = () => {} }) {
  let server = null;
  let token = '';
  let port = 0;
  const clients = new Set();
  const failures = new Map();
  let keepAlive = null;

  const clientCount = () => clients.size;

  function isLocked(ip) {
    const entry = failures.get(ip);
    if (!entry) return false;
    if (Date.now() - entry.first > FAILURE_WINDOW_MS) {
      failures.delete(ip);
      return false;
    }
    return entry.count >= MAX_FAILURES;
  }

  function noteFailure(ip) {
    const entry = failures.get(ip);
    if (!entry || Date.now() - entry.first > FAILURE_WINDOW_MS) failures.set(ip, { first: Date.now(), count: 1 });
    else entry.count += 1;
  }

  function send(res, status, body, headers = {}) {
    res.writeHead(status, {
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store',
      ...headers
    });
    res.end(body);
  }

  function sendJson(res, status, value) {
    send(res, status, JSON.stringify(value), { 'Content-Type': 'application/json; charset=utf-8' });
  }

  // Token aus dem Header (Befehle) oder der Adresse (Live-Stream und Bilder, die keine Header setzen können)
  function authorized(req, url) {
    const ip = req.socket.remoteAddress || '';
    if (isLocked(ip)) return 'locked';
    const header = String(req.headers.authorization || '');
    const given = header.startsWith('Bearer ') ? header.slice(7) : url.searchParams.get('token');
    if (sameToken(given, token)) return 'ok';
    noteFailure(ip);
    return 'denied';
  }

  function serveStatic(req, res, url) {
    let pathname;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      return send(res, 400, 'Bad Request');
    }
    const root = path.resolve(webRoot);
    let target = path.resolve(root, '.' + pathname);
    // Nie aus dem Ordner der Seite herauslesen
    if (target !== root && !target.startsWith(root + path.sep)) return send(res, 403, 'Forbidden');

    let stat = null;
    try { stat = fs.statSync(target); } catch { /* fällt auf index.html zurück */ }
    if (stat?.isDirectory()) {
      target = path.join(target, 'index.html');
      try { stat = fs.statSync(target); } catch { stat = null; }
    }
    if (!stat) {
      // Dateien mit Endung, die es nicht gibt, sind ein 404; alles andere öffnet die Seite
      if (path.extname(pathname)) return send(res, 404, 'Not Found');
      target = path.join(root, 'index.html');
      try { stat = fs.statSync(target); } catch { return send(res, 503, 'Die Handy-Seite wurde nicht gefunden. Bitte den Launcher neu installieren.'); }
    }

    const ext = path.extname(target).toLowerCase();
    const hashed = pathname.startsWith('/assets/');
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': stat.size,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache'
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(target).pipe(res);
  }

  async function handle(req, res) {
    const url = new URL(req.url, 'http://localhost');

    if (url.pathname === '/api/ping') {
      return sendJson(res, 200, { ok: true, app: 'dp-launcher' });
    }

    if (url.pathname === '/api/rpc') {
      if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'Nur POST' });
      const auth = authorized(req, url);
      if (auth === 'locked') return sendJson(res, 429, { ok: false, error: 'Zu viele Versuche. Warte kurz.' });
      if (auth !== 'ok') return sendJson(res, 401, { ok: false, error: 'Nicht gekoppelt' });
      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message });
      }
      const method = String(body.method || '');
      if (!Object.prototype.hasOwnProperty.call(handlers, method)) {
        return sendJson(res, 404, { ok: false, error: `Unbekannter Befehl: ${method}` });
      }
      try {
        const args = Array.isArray(body.args) ? body.args : [];
        return sendJson(res, 200, { ok: true, data: await handlers[method](...args) });
      } catch (err) {
        return sendJson(res, 200, { ok: false, error: err?.message || String(err) });
      }
    }

    if (url.pathname === '/api/events') {
      const auth = authorized(req, url);
      if (auth === 'locked') return sendJson(res, 429, { ok: false, error: 'Zu viele Versuche. Warte kurz.' });
      if (auth !== 'ok') return sendJson(res, 401, { ok: false, error: 'Nicht gekoppelt' });
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
        'X-Content-Type-Options': 'nosniff'
      });
      res.write('retry: 3000\n\nevent: hello\ndata: {}\n\n');
      clients.add(res);
      onClientsChanged();
      req.on('close', () => {
        clients.delete(res);
        onClientsChanged();
      });
      return undefined;
    }

    if (url.pathname === '/api/file' && getFile) {
      const auth = authorized(req, url);
      if (auth !== 'ok') return sendJson(res, auth === 'locked' ? 429 : 401, { ok: false, error: 'Nicht gekoppelt' });
      try {
        const file = await getFile(url.searchParams);
        if (!file) return send(res, 404, 'Not Found');
        return send(res, 200, file.buffer, { 'Content-Type': file.contentType, 'Cache-Control': 'private, max-age=3600', ...(file.headers || {}) });
      } catch {
        return send(res, 500, 'Fehler');
      }
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method Not Allowed');
    return serveStatic(req, res, url);
  }

  function listen(startPort) {
    return new Promise((resolve, reject) => {
      let attempt = 0;
      const tryPort = (candidate) => {
        const srv = http.createServer((req, res) => {
          handle(req, res).catch(() => {
            if (!res.headersSent) send(res, 500, 'Fehler');
            else res.end();
          });
        });
        srv.on('error', (err) => {
          if (err.code === 'EADDRINUSE' && attempt < PORT_TRIES - 1) {
            attempt += 1;
            tryPort(candidate + 1);
          } else {
            reject(err);
          }
        });
        srv.listen(candidate, '0.0.0.0', () => {
          server = srv;
          resolve(candidate);
        });
      };
      tryPort(startPort);
    });
  }

  return {
    async start({ port: wantedPort = DEFAULT_PORT, token: newToken }) {
      if (server) return port;
      token = newToken;
      port = await listen(wantedPort);
      keepAlive = setInterval(() => {
        for (const res of clients) res.write(': keepalive\n\n');
      }, KEEPALIVE_MS);
      keepAlive.unref?.();
      return port;
    },

    stop() {
      clearInterval(keepAlive);
      for (const res of clients) {
        try { res.end(); } catch { /* schon zu */ }
      }
      clients.clear();
      onClientsChanged();
      const srv = server;
      server = null;
      port = 0;
      return new Promise(resolve => {
        if (!srv) return resolve();
        srv.close(() => resolve());
        srv.closeAllConnections?.();
      });
    },

    // Neues Token: alle gekoppelten Handys fliegen raus und müssen neu scannen
    setToken(newToken) {
      token = newToken;
      for (const res of clients) {
        try { res.end(); } catch { /* schon zu */ }
      }
      clients.clear();
      failures.clear();
      onClientsChanged();
    },

    broadcast(event, data) {
      if (clients.size === 0) return;
      const payload = `event: ${event}\ndata: ${JSON.stringify(data ?? null)}\n\n`;
      for (const res of clients) res.write(payload);
    },

    isRunning: () => Boolean(server),
    getPort: () => port,
    clientCount
  };
}
