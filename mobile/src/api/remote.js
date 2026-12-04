// Das Handy bekommt dasselbe window.electronAPI wie die Launcher-Oberfläche am PC (siehe preload.js):
// gleiche Funktionsnamen, gleiche Argumente, gleiche Antworten. Statt über IPC laufen die Aufrufe
// per POST /api/rpc an den Launcher, Ereignisse kommen per Server-Sent-Events von /api/events.
// Was es nur am Handy gibt (Verbindung, Kopplung), steht unter electronAPI.companion.

const TOKEN_KEY = 'dp-companion-token';

function emitter() {
  const subs = new Set();
  return {
    on(cb) { subs.add(cb); return () => subs.delete(cb); },
    emit(value) { subs.forEach(cb => { try { cb(value); } catch (err) { console.error(err); } }); }
  };
}

// Das Token steht im Link aus dem QR-Code hinter dem #. Es wird gespeichert und sofort aus der Adresszeile entfernt.
function loadToken() {
  let token = '';
  try {
    const match = /(?:^#|&)t=([^&]+)/.exec(location.hash);
    if (match) {
      token = decodeURIComponent(match[1]);
      try { localStorage.setItem(TOKEN_KEY, token); } catch { /* privater Modus */ }
      history.replaceState(null, '', location.pathname + location.search);
    } else {
      try { token = localStorage.getItem(TOKEN_KEY) || ''; } catch { /* privater Modus */ }
    }
  } catch { /* ohne Adresse kein Token */ }
  return token;
}

export function createRemoteApi() {
  let token = loadToken();
  let pcName = 'Dein PC';
  let connection = token ? 'connecting' : 'unauthorized';
  let events = null;

  const connectionBus = emitter();
  // Ein Bus je Launcher-Kanal, Namen wie in main.js
  const buses = {};
  const bus = (name) => (buses[name] ||= emitter());

  function setConnection(next) {
    if (connection === next) return;
    connection = next;
    connectionBus.emit(next);
  }

  async function rpc(method, ...args) {
    if (!token) {
      setConnection('unauthorized');
      throw new Error('Nicht gekoppelt');
    }
    let res;
    try {
      res = await fetch('/api/rpc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ method, args })
      });
    } catch {
      setConnection('offline');
      throw new Error('Keine Verbindung zum PC');
    }
    if (res.status === 401) {
      setConnection('unauthorized');
      throw new Error('Nicht gekoppelt');
    }
    if (res.status === 429) throw new Error('Zu viele Versuche. Warte kurz.');
    let body;
    try {
      body = await res.json();
    } catch {
      throw new Error('Unerwartete Antwort vom PC');
    }
    setConnection('online');
    if (!body.ok) throw new Error(body.error || 'Fehler');
    return body.data;
  }

  // Ein Launcher-Kanal, wie ipcRenderer.invoke am PC
  const invoke = (channel, ...args) => rpc('invoke', channel, ...args);
  const withToken = (url) => `${url}${url.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`;

  function openEvents() {
    if (!token || events) return;
    const es = new EventSource(`/api/events?token=${encodeURIComponent(token)}`);
    events = es;
    es.addEventListener('hello', () => setConnection('online'));
    const forward = (name) => es.addEventListener(name, (e) => {
      let data = null;
      try { data = JSON.parse(e.data); } catch { return; }
      // Das Log kommt gebündelt, am PC geht jede Zeile einzeln an onGameLog
      if (name === 'game-log') (Array.isArray(data) ? data : [data]).forEach(line => bus(name).emit(String(line)));
      else bus(name).emit(data);
    });
    ['game-status', 'game-log', 'sync-progress', 'servers-changed', 'instances-changed', 'settings-changed', 'companion-notice',
      'server-console-line', 'server-console-status', 'admin-server-changed',
      'modpack-server-log', 'modpack-server-progress', 'modpack-draft-updated', 'ai-progress', 'screenshots-changed'].forEach(forward);
    es.onerror = () => {
      if (es.readyState === EventSource.CLOSED) {
        // Ein 401 schließt den Stream endgültig. Ein Aufruf zeigt, ob das Token nicht mehr gilt.
        events = null;
        rpc('getInfo').then(() => openEvents()).catch(() => { /* Zustand steht schon */ });
      } else {
        setConnection('offline');
      }
    };
  }

  const on = (name) => (callback) => bus(name).on(callback);
  const pcOnly = async () => ({ success: false, canceled: true, error: 'Das geht nur am PC (Dateiauswahl).' });

  // Dateiauswahl des Handys für .jar-Dateien (null = abgebrochen)
  const pickJar = () => new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.jar,application/java-archive';
    input.onchange = () => resolve(input.files?.[0] || null);
    input.oncancel = () => resolve(null);
    input.click();
  });
  const readJar = (file) => new Promise((resolve, reject) => {
    if (file.size > 90 * 1024 * 1024) return reject(new Error('Die Datei ist größer als 90 MB.'));
    const reader = new FileReader();
    reader.onload = () => resolve({ fileName: file.name, data: String(reader.result).split(',')[1] || '' });
    reader.onerror = () => reject(new Error('Die Datei konnte nicht gelesen werden.'));
    reader.readAsDataURL(file);
  });

  const companion = {
    get connection() { return connection; },
    get pcName() { return pcName; },
    hasToken: () => Boolean(token),
    onConnection: (cb) => connectionBus.on(cb),
    async connect() {
      if (!token) return;
      try {
        const info = await rpc('getInfo');
        pcName = info?.name || pcName;
        openEvents();
      } catch { /* der Zustand ist gesetzt, die Oberfläche zeigt ihn */ }
    },
    retry() { events?.close(); events = null; return companion.connect(); },
    // Wird der QR-Code erneut gescannt, während die Seite offen ist, ändert sich nur der Teil hinter dem #
    adoptNewToken() {
      const fresh = loadToken();
      if (!fresh) return false;
      // Gleicher Code erneut gescannt: einfach neu verbinden, falls die Verbindung gerade nicht steht
      if (fresh === token) {
        if (connection !== 'online') companion.retry();
        return false;
      }
      token = fresh;
      events?.close();
      events = null;
      setConnection('connecting');
      companion.connect();
      return true;
    },
    // Wie ein Klick auf "Spielen" bzw. "Mods synchronisieren" am PC
    launchServer: (id) => rpc('relay', 'launch-server', id),
    syncServer: (id) => rpc('relay', 'sync-server', id),
    onNotice: on('companion-notice'),
    onSettingsChanged: on('settings-changed')
  };

  const api = {
    companion,

    // Konto und Einstellungen
    getAccount: () => invoke('get-account'),
    getSettings: () => invoke('get-settings'),
    saveSettings: (settings) => invoke('save-settings', settings),
    getSystemMemory: () => invoke('get-system-memory'),

    // Server und Instanzen
    listServers: () => invoke('servers-list'),
    getChatMapAvailability: () => invoke('chat-map-availability'),
    setActiveServer: (id) => invoke('servers-set-active', id),
    checkServerStatus: (address) => invoke('check-server-status', address),
    onServersChanged: on('servers-changed'),
    listInstances: () => invoke('instances-list'),
    launchInstance: (id) => invoke('instances-launch', id),
    onInstancesChanged: on('instances-changed'),
    fetchPublishedModpack: () => invoke('modpack-fetch-published'),

    // Mods, Resourcepacks, Shader
    setModsTarget: (target) => invoke('mods-target-set', target),
    async getInstalledItems(category) {
      const items = await invoke('get-installed-items', category);
      return Array.isArray(items) ? items.map(item => ({ ...item, icon: item.icon ? withToken(item.icon) : null })) : items;
    },
    toggleMod: (filename) => invoke('toggle-mod', filename),
    deleteItem: (category, filename) => invoke('delete-item', { category, filename }),
    downloadModrinthFile: (options) => invoke('download-modrinth-file', options),
    checkItemUpdates: (options) => invoke('check-item-updates', options),
    applyItemUpdate: (options) => invoke('apply-item-update', options),
    resolveInstalledProject: (category, filename) => invoke('resolve-installed-project', { category, filename }),
    onSyncProgress: on('sync-progress'),

    // Spiel
    getGameStatus: () => invoke('get-game-status'),
    killGame: () => invoke('kill-game'),
    resetGameStatus: () => invoke('reset-game-status'),
    onGameStatus: on('game-status'),
    onGameLog: on('game-log'),

    // Anleitungen
    getGuides: (opts) => invoke('guides-get', opts),

    // Server-Admin (nur, wenn am PC der Admin-Modus an ist)
    saveGuides: (guides) => invoke('guides-save', guides),
    publishGuides: () => invoke('guides-publish'),
    serverConsoleConnect: (options) => invoke('server-console-connect', options),
    serverConsoleDisconnect: () => invoke('server-console-disconnect'),
    serverConsoleSend: (options) => invoke('server-console-send', options),
    onServerConsoleLine: on('server-console-line'),
    onServerConsoleStatus: on('server-console-status'),
    onAdminServerChanged: on('admin-server-changed'),

    // Server-Panel
    bisectApi: (options) => invoke('bisect-api', options),
    async bisectUploadMod({ filePath, serverId } = {}) {
      if (!filePath?.phoneFile) return { success: false, error: 'Bitte wähle die Datei erneut.' };
      return invoke('bisect-upload-mod-data', { ...(await readJar(filePath.phoneFile)), serverId });
    },
    bisectInstallModrinthMod: (options) => invoke('bisect-install-modrinth-mod', options),
    bisectGetAllocations: (options) => invoke('bisect-get-allocations', options),
    bisectEnableKokotoWebChat: (options) => invoke('bisect-enable-kokoto-webchat', options),

    // GitHub
    getGithubConfig: () => invoke('github-get-config'),
    saveGithubConfig: (config) => invoke('github-save-config', config),
    testGithubConnection: () => invoke('github-test-connection'),

    // Modliste: Entwurf, Testen, Veröffentlichen, Changelog
    fetchPublishedModpackAdmin: () => invoke('modpack-fetch-published-admin'),
    getModpackDraft: () => invoke('modpack-get-draft'),
    saveModpackDraft: (draft) => invoke('modpack-save-draft', draft),
    onModpackDraftUpdated: on('modpack-draft-updated'),
    resolveDraftMod: (options) => invoke('modpack-resolve-mod', options),
    publishModpack: (options) => invoke('modpack-publish', options),
    updateServerChangelog: (options) => invoke('modpack-update-changelog', options),
    updateModpackVersion: (options) => invoke('modpack-update-version', options),
    updateServerPresentation: (options) => invoke('modpack-update-presentation', options),
    getAvailableModpackConfigs: () => invoke('modpack-get-available-configs'),
    updateModpackConfigs: (payload) => invoke('modpack-update-configs', payload),
    getConfigChanges: (payload) => invoke('modpack-config-changes', payload),
    resetTestConfigs: () => invoke('modpack-reset-test-configs'),
    launchModpackTest: () => invoke('modpack-launch-test'),
    applyModpackToServer: (options) => invoke('modpack-apply-server', options),
    getServerBackupInfo: () => invoke('modpack-get-server-backup-info'),
    restoreServerBackup: () => invoke('modpack-restore-server-backup'),
    onModpackServerLog: on('modpack-server-log'),
    onModpackServerProgress: on('modpack-server-progress'),
    getUserMods: () => invoke('user-mods-list'),
    installUserMod: (options) => invoke('user-mods-install', options),
    removeUserMod: (projectId) => invoke('user-mods-remove', projectId),

    // Admin-Server und Darstellung
    saveAdminServer: (data) => invoke('admin-server-save', data),
    saveAdminPresentation: (data) => invoke('admin-presentation-save', data),
    updateServer: (id, data) => invoke('servers-update', { id, data }),
    readBanner: (ownerId) => invoke('banner-read', ownerId),
    detectServerVersions: () => invoke('server-detect-versions'),
    getFabricLoaderVersions: (gameVersion) => invoke('fabric-loader-versions', gameVersion),
    getMinecraftVersions: () => invoke('minecraft-versions'),

    // Config-Editor
    getLocalConfigFiles: (target) => invoke('local-config-list', target),
    readLocalConfigFile: (filePath, target) => invoke('local-config-read', filePath, target),
    saveLocalConfigFile: (filePath, content, target) => invoke('local-config-write', { path: filePath, content, target }),
    deleteLocalConfigFile: (filePath, target) => invoke('local-config-delete', filePath, target),
    async listScreenshots() {
      const res = await invoke('screenshots-list');
      if (!res?.items) return res;
      return { ...res, items: res.items.map(item => ({ ...item, thumbUrl: withToken(item.thumbUrl), url: withToken(item.url), downloadUrl: withToken(item.downloadUrl) })) };
    },
    deleteScreenshots: (ids) => invoke('screenshots-delete', ids),
    onScreenshotsChanged: on('screenshots-changed'),
    scanOrphanConfigs: (target) => invoke('config-orphans-scan', target),
    deleteOrphanConfigs: (names, target) => invoke('config-orphans-delete', { names, target }),
    scanServerOrphanConfigs: (payload) => invoke('config-orphans-server', payload),
    getConfigOwners: (target) => invoke('config-owners', target),
    getServerConfigOwners: (payload) => invoke('config-owners-server', payload),
    aiGetConfig: () => invoke('ai-get-config'),
    aiListModels: () => invoke('ai-list-models'),
    aiLogSources: () => invoke('ai-log-sources'),
    aiLogAssist: (payload) => invoke('ai-log-assist', payload),
    aiGuideWrite: (payload) => invoke('ai-guide-write', payload),
    aiConfigAssist: (payload) => invoke('ai-config-assist', payload),
    onAiProgress: on('ai-progress'),

    // Dateiauswahl und Ordner öffnen gibt es nur am PC (der Dialog würde dort aufgehen, nicht am Handy)
    // Mod-Dateien wählt man am Handy selbst aus, der Inhalt geht an den PC
    async selectModFile() {
      const file = await pickJar();
      return file ? { phoneFile: file } : null;
    },
    async pickCustomMod() {
      const file = await pickJar();
      if (!file) return { success: false, canceled: true };
      try {
        return await invoke('custom-mod-upload', await readJar(file));
      } catch (err) {
        return { success: false, error: err.message };
      }
    },
    pickServerBanner: pcOnly,
    exportServer: pcOnly,
    openTestInstanceDir: pcOnly,
    uploadGuideImage: pcOnly,
    // Links öffnet das Handy selbst
    openExternal: async (url) => {
      try {
        const parsed = new URL(String(url));
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') window.open(parsed.href, '_blank', 'noopener');
      } catch { /* ungültige Adresse */ }
      return { success: true };
    }
  };

  window.addEventListener('hashchange', () => companion.adoptNewToken());
  return api;
}
