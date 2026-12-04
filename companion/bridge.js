// Brücke Handy -> Launcher: Das Handy ruft dieselben Launcher-Funktionen auf wie die Oberfläche am PC
// (dieselben ipcMain-Kanäle, dieselben Argumente, dieselben Antworten). Hier steht nur, WELCHE Kanäle
// das Handy benutzen darf, wie ihre Eingaben geprüft werden und welche Geheimnisse aus Antworten fliegen.
import path from 'path';

const CATEGORIES = ['mods', 'resourcepacks', 'shaderpacks'];
const MODRINTH_CDN = 'https://cdn.modrinth.com/';

// Einstellungen, die das Handy nie ändern darf (Anmeldung, Schlüssel, Serverliste, die Anbindung selbst)
// Auch den Admin-Modus schaltet nur der PC ein, sonst könnte sich ein Handy die Admin-Rechte selbst geben.
const LOCKED_SETTINGS = ['account', 'bisectConfig', 'githubConfig', 'companion', 'aiConfig', 'servers', 'instances', 'activeServerId', 'adminServer', 'skinHistory', 'customSkins', 'enableAdminMode'];

function safeName(name) {
  const text = String(name ?? '');
  return text && text === path.basename(text) && !text.startsWith('.') && !/[\0<>:"|?*\\/]/.test(text) ? text : null;
}

function requireCategory(category) {
  if (!CATEGORIES.includes(category)) throw new Error('Unbekannte Kategorie.');
}

function requireName(name) {
  if (!safeName(name)) throw new Error('Ungültiger Dateiname.');
}

// Nur Name und Art des Kontos, nie die Anmelde-Token
function publicAccount(account) {
  if (!account) return null;
  return { name: account.name || '', uuid: account.uuid || account.id || '', type: account.type || '' };
}

// Platzhalter statt des echten Panel-Schlüssels: der Admin-Bereich sieht "ist eingerichtet",
// der Schlüssel selbst bleibt am PC. Aufrufe vom Handy nutzen immer den gespeicherten Schlüssel.
export const STORED_SECRET = '••••••••';

export function phoneSettings(settings) {
  if (!settings) return settings;
  const { account, bisectConfig, githubConfig, companion, aiConfig, ...rest } = settings;
  return {
    ...rest,
    account: publicAccount(account),
    bisectConfig: bisectConfig
      ? { panelUrl: bisectConfig.panelUrl || '', serverId: bisectConfig.serverId || '', apiKey: bisectConfig.apiKey ? STORED_SECRET : '' }
      : undefined
  };
}

// Erstes Argument ohne configOverride: Panel-Zugangsdaten kommen nur aus den Einstellungen am PC
function withoutOverride(args) {
  const [options, ...rest] = args;
  if (!options || typeof options !== 'object' || Array.isArray(options)) return args;
  const { configOverride, ...clean } = options;
  return [clean, ...rest];
}

/**
 * @param {object} deps
 * @param {(channel: string, ...args: any[]) => Promise<any>} deps.invokePhone ruft einen ipcMain-Kanal im Handy-Kontext auf
 * @param {(command: object) => Promise<{ok: boolean, error?: string}>} deps.relay Befehl an die Oberfläche am PC
 * @param {() => object} deps.getSettings
 * @param {() => string|null} deps.serverBusyError
 * @param {(notice: object) => void} deps.notify
 * @param {(patch: object) => void} deps.onSettingsSaved
 * @param {() => string} deps.pcName
 * @param {(targetKey: string, category: string, filename: string) => string|null} deps.getItemIcon Data-URL des Icons
 */
export function createCompanionBridge(deps) {
  const { invokePhone, relay, getSettings, serverBusyError, notify, onSettingsSaved, pcName, getItemIcon, currentTargetKey, getScreenshot } = deps;

  // Kanal -> Prüfung der Argumente (wirft bei Unerlaubtem) und Aufbereitung der Antwort
  const CHANNELS = {
    'get-settings': { result: phoneSettings },
    'save-settings': {
      args: ([patch]) => {
        if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('Ungültige Einstellungen.');
        const clean = { ...patch };
        for (const key of LOCKED_SETTINGS) delete clean[key];
        return [clean];
      },
      result: (saved, [clean]) => {
        onSettingsSaved(clean);
        return phoneSettings(saved);
      }
    },
    'get-account': { result: publicAccount },
    'get-system-memory': {},
    'servers-list': {},
    'chat-map-availability': {},
    'servers-set-active': { args: ([id]) => [String(id ?? '')] },
    'check-server-status': { args: ([address]) => [String(address ?? '').slice(0, 260)] },
    'instances-list': {},
    // Der Start dauert. Die Antwort kommt sofort, Fortschritt und Fehler über den Live-Stream.
    'instances-launch': { args: ([id]) => [String(id ?? '')], background: true },
    'mods-target-set': {
      args: ([target]) => [target && target.kind === 'instance' ? { kind: 'instance', id: String(target.id ?? '') } : null]
    },
    'get-installed-items': {
      args: ([category]) => { requireCategory(category); return [category]; },
      // Icons kommen einzeln als Bild, sonst würde die Liste mehrere Megabyte groß
      result: (items, [category]) => (Array.isArray(items) ? items.map(item => ({
        ...item,
        icon: item.icon
          ? `/api/file?kind=icon&target=${encodeURIComponent(currentTargetKey())}&category=${category}&filename=${encodeURIComponent(item.filename)}`
          : null
      })) : items)
    },
    'toggle-mod': { args: ([filename]) => { requireName(filename); return [filename]; } },
    'delete-item': {
      args: ([options]) => {
        requireCategory(options?.category);
        requireName(options?.filename);
        return [{ category: options.category, filename: options.filename }];
      }
    },
    'download-modrinth-file': {
      args: ([options]) => {
        requireCategory(options?.category);
        requireName(options?.filename);
        if (typeof options?.url !== 'string' || !options.url.startsWith(MODRINTH_CDN)) throw new Error('Nur Downloads von Modrinth sind erlaubt.');
        return [{ url: options.url, filename: options.filename, category: options.category }];
      }
    },
    'check-item-updates': {
      args: ([options]) => {
        requireCategory(options?.category);
        return [{ category: options.category, gameVersion: String(options.gameVersion || ''), loader: String(options.loader || '') }];
      }
    },
    'apply-item-update': {
      args: ([options]) => {
        requireCategory(options?.category);
        requireName(options?.filename);
        return [{ category: options.category, filename: options.filename, versionId: String(options.versionId || '') }];
      }
    },
    'resolve-installed-project': {
      args: ([options]) => {
        requireCategory(options?.category);
        requireName(options?.filename);
        return [{ category: options.category, filename: options.filename }];
      }
    },
    'get-game-status': {},
    'kill-game': {},
    'reset-game-status': {},
    'guides-get': { args: ([opts]) => [{ remote: Boolean(opts?.remote) }] },
    'modpack-fetch-published': {},

    // ─── Server-Admin: nur, wenn der Admin-Modus am PC eingeschaltet ist ───
    'guides-save': {
      admin: true,
      args: ([guides]) => {
        if (!Array.isArray(guides) || guides.length > 1000 || !guides.every(g => g && typeof g === 'object' && !Array.isArray(g))) {
          throw new Error('Ungültige Anleitungen.');
        }
        return [guides];
      }
    },
    'guides-publish': { admin: true },
    // Zugangsdaten fürs Server-Panel kommen nur aus den Einstellungen am PC, nie vom Handy (kein configOverride)
    'server-console-connect': { admin: true, args: ([options]) => [{ serverId: String(options?.serverId || '') || undefined }] },

    // Server-Panel (BisectHosting): nur Aufrufe der Client-API, immer mit dem Schlüssel vom PC
    'bisect-api': {
      admin: true,
      args: (args) => {
        const [options] = withoutOverride(args);
        const endpoint = String(options?.endpoint || '');
        if (!endpoint.startsWith('/api/client') || endpoint.includes('..')) throw new Error('Dieser Panel-Aufruf ist nicht erlaubt.');
        return [options];
      }
    },
    // Mods vom Handy kommen als Dateiinhalt, Pfade auf dem PC nimmt die Verbindung nicht an
    'custom-mod-upload': { admin: true, args: ([file]) => [{ fileName: String(file?.fileName || ''), data: String(file?.data || '') }] },
    'bisect-upload-mod-data': { admin: true, args: ([file]) => [{ fileName: String(file?.fileName || ''), data: String(file?.data || ''), serverId: String(file?.serverId || '').replace(/[^\w-]/g, '') }] },
    'bisect-install-modrinth-mod': { admin: true, args: withoutOverride },
    'bisect-get-allocations': { admin: true, args: withoutOverride },
    'bisect-enable-kokoto-webchat': { admin: true, args: withoutOverride },

    // GitHub: das Token bleibt am PC (github-get-config liefert nur "hasToken")
    'github-get-config': { admin: true },
    'github-save-config': { admin: true, pass: true },
    'github-test-connection': { admin: true },

    // Modliste: Entwurf, Testen, Veröffentlichen, Changelog, Server-Abgleich
    'modpack-fetch-published-admin': { admin: true },
    'modpack-get-draft': { admin: true },
    'modpack-save-draft': { admin: true, pass: true },
    'modpack-resolve-mod': { admin: true, pass: true },
    'modpack-publish': { admin: true, pass: true },
    'modpack-update-changelog': { admin: true, pass: true },
    'modpack-update-version': { admin: true, pass: true },
    'modpack-update-presentation': { admin: true, pass: true },
    'modpack-get-available-configs': { admin: true },
    'modpack-update-configs': { admin: true, pass: true },
    'modpack-config-changes': { admin: true, pass: true },
    'modpack-reset-test-configs': { admin: true },
    'modpack-launch-test': { admin: true },
    'modpack-apply-server': { admin: true, pass: true },
    'modpack-get-server-backup-info': { admin: true },
    'modpack-restore-server-backup': { admin: true },
    'user-mods-list': { admin: true },
    'user-mods-install': { admin: true, pass: true },
    'user-mods-remove': { admin: true, pass: true },

    // Admin-Server und Darstellung
    'admin-server-save': { admin: true, pass: true },
    'admin-presentation-save': { admin: true, pass: true },
    'servers-update': { admin: true, pass: true },
    'banner-read': { admin: true, pass: true },
    'server-detect-versions': { admin: true },
    'fabric-loader-versions': { admin: true, pass: true },
    'minecraft-versions': {},

    // Config-Editor (die Pfade prüft der Launcher selbst, siehe safeResolveLocalConfigPath)
    // Eigene Configs darf jeder bearbeiten, die der Testinstanz (target 'test', das Modpack) nur der Admin
    'local-config-list': { admin: ([target]) => target === 'test', pass: true },
    'local-config-read': { admin: ([, target]) => target === 'test', pass: true },
    'local-config-write': { admin: ([options]) => options?.target === 'test', pass: true },
    'local-config-delete': { admin: ([, target]) => target === 'test', pass: true },

    // Screenshots ansehen, speichern und löschen (Bilder kommen einzeln über /api/file)
    'screenshots-list': {
      result: (res) => (res && Array.isArray(res.items) ? {
        ...res,
        items: res.items.map(item => {
          const base = `/api/file?kind=screenshot&id=${encodeURIComponent(item.id)}&v=${item.mtime}`;
          return { ...item, thumbUrl: `${base}&thumb=1`, url: base, downloadUrl: `${base}&download=1` };
        })
      } : res)
    },
    'screenshots-delete': {
      args: ([ids]) => [(Array.isArray(ids) ? ids : []).map(id => String(id ?? '').slice(0, 600)).slice(0, 1000)]
    },

    'config-orphans-scan': { admin: ([target]) => target === 'test', pass: true },
    'config-orphans-delete': { admin: ([options]) => options?.target === 'test', pass: true },
    'config-orphans-server': { admin: true, pass: true },
    'config-owners': { admin: ([target]) => target === 'test', pass: true },
    'config-owners-server': { admin: true, pass: true },

    // KI-Assistent: nur Fragen stellen. Den Key trägt man am PC ein, er geht nie ans Handy.
    // Testinstanz (Modpack) und Anleitungen bleiben dem Admin vorbehalten.
    'ai-get-config': {},
    'ai-list-models': {},
    'ai-log-sources': {},
    'ai-log-assist': {
      args: ([payload]) => [{
        ownerKey: String(payload?.ownerKey || '').slice(0, 100),
        messages: (Array.isArray(payload?.messages) ? payload.messages : []).slice(-12).map(m => ({
          role: m?.role === 'assistant' ? 'assistant' : 'user',
          text: String(m?.text ?? '').slice(0, 4000)
        }))
      }]
    },
    'ai-guide-write': { admin: true, pass: true },
    'ai-config-assist': {
      admin: ([payload]) => payload?.target !== 'player',
      args: ([payload]) => [{
        target: ['test', 'player'].includes(payload?.target) ? payload.target : 'test',
        ownerKey: String(payload?.ownerKey || '').slice(0, 100),
        messages: (Array.isArray(payload?.messages) ? payload.messages : []).slice(-12).map(m => ({
          role: m?.role === 'assistant' ? 'assistant' : 'user',
          text: String(m?.text ?? '').slice(0, 4000)
        }))
      }]
    },
    'server-console-disconnect': { admin: true },
    'server-console-send': {
      admin: true,
      args: ([options]) => {
        const command = String(options?.command || '').slice(0, 500);
        if (!command.trim()) throw new Error('Kein Befehl angegeben.');
        return [{ serverId: String(options?.serverId || '') || undefined, command }];
      }
    }
  };

  const handlers = {
    async getInfo() {
      return { name: pcName() };
    },

    // Ein freigegebener Launcher-Kanal, genau wie window.electronAPI am PC ihn aufruft
    async invoke(channel, ...args) {
      const rule = Object.prototype.hasOwnProperty.call(CHANNELS, channel) ? CHANNELS[channel] : null;
      if (!rule) throw new Error(`Diese Funktion ist am Handy nicht freigegeben: ${channel}`);
      const needsAdmin = typeof rule.admin === 'function' ? rule.admin(args) : rule.admin;
      if (needsAdmin && !getSettings().enableAdminMode) throw new Error('Dafür muss im Launcher am PC der Admin-Modus eingeschaltet sein.');
      // pass: Argumente unverändert wie aus der Oberfläche; args: geprüft und bereinigt; sonst ohne Argumente
      const cleanArgs = rule.args ? rule.args(args) : (rule.pass ? args : []);
      if (rule.background) {
        Promise.resolve(invokePhone(channel, ...cleanArgs)).then(res => {
          if (res && res.success === false) notify({ level: 'error', message: res.error || 'Fehlgeschlagen' });
        }).catch(err => notify({ level: 'error', message: err.message }));
        return { success: true, started: true };
      }
      const result = await invokePhone(channel, ...cleanArgs);
      return rule.result ? rule.result(result, cleanArgs) : result;
    },

    // Server starten und Mods abgleichen laufen in der Oberfläche am PC, genau wie ein Klick auf "Spielen"
    async relay(type, id) {
      if (!['launch-server', 'sync-server'].includes(type)) throw new Error('Unbekannter Befehl.');
      const busy = serverBusyError();
      if (busy) return { success: false, error: busy };
      const settings = getSettings();
      if (!(settings.servers || []).some(server => server.id === String(id))) return { success: false, error: 'Server nicht gefunden.' };
      if (type === 'launch-server' && !settings.account) return { success: false, error: 'Melde dich zuerst im Launcher am PC an.' };
      const res = await relay({ type, id: String(id) });
      return res.ok ? { success: true } : { success: false, error: res.error };
    }
  };

  // Icons, die der Browser per <img> holt (dort lässt sich kein Token-Header setzen)
  async function getFile(query) {
    if (query.get('kind') === 'screenshot' && getScreenshot) {
      const file = await getScreenshot(String(query.get('id') || ''), { thumb: query.get('thumb') === '1' });
      if (!file) return null;
      // Mit download=1 speichert das Handy die Datei unter ihrem Namen
      const headers = query.get('download') === '1' && file.filename
        ? { 'Content-Disposition': `attachment; filename="${file.filename.replace(/[^\w.-]/g, '_')}"` }
        : {};
      return { contentType: file.contentType, buffer: file.buffer, headers };
    }
    if (query.get('kind') !== 'icon') return null;
    const category = query.get('category');
    const filename = safeName(query.get('filename'));
    const target = String(query.get('target') || '');
    if (!CATEGORIES.includes(category) || !filename || !/^(server|instance):[\w-]*$/.test(target)) return null;
    const dataUrl = getItemIcon(target, category, filename);
    const match = /^data:(image\/(?:png|jpeg|gif|webp));base64,(.+)$/.exec(dataUrl || '');
    return match ? { contentType: match[1], buffer: Buffer.from(match[2], 'base64') } : null;
  }

  return { handlers, getFile, channels: Object.keys(CHANNELS) };
}
