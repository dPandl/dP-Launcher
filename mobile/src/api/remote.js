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

  // Nach dem Aufwachen des Handys hängen Anfragen manchmal an einer toten Verbindung, deshalb mit Zeitlimit
  async function fetchWithin(ms, url, options = {}) {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), ms);
    try {
      return await fetch(url, { ...options, signal: abort.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  async function rpc(method, ...args) {
    if (!token) {
      setConnection('unauthorized');
      throw new Error('Nicht gekoppelt');
    }
    let res;
    try {
      // Nur der Verbindungstest hat ein Zeitlimit, echte Aufgaben (Modpack, Upload) dürfen dauern
      const send = method === 'getInfo' ? (url, options) => fetchWithin(6000, url, options) : fetch;
      res = await send('/api/rpc', {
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
      'modpack-server-log', 'modpack-server-progress', 'modpack-draft-updated', 'ai-progress', 'screenshots-changed', 'server-export-progress', 'instance-install-progress', 'update-progress'].forEach(forward);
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
  const pickJars = () => new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = '.jar,application/java-archive';
    input.onchange = () => resolve(Array.from(input.files || []));
    input.oncancel = () => resolve([]);
    input.click();
  });
  const readJar = (file) => new Promise((resolve, reject) => {
    if (file.size > 90 * 1024 * 1024) return reject(new Error('Die Datei ist größer als 90 MB.'));
    const reader = new FileReader();
    reader.onload = () => resolve({ fileName: file.name, data: String(reader.result).split(',')[1] || '' });
    reader.onerror = () => reject(new Error('Die Datei konnte nicht gelesen werden.'));
    reader.readAsDataURL(file);
  });

  // Dateien zwischen Handy und Server: auswählen aus dem Handy, speichern in dessen Downloads
  let pickedFiles = [];
  const pickFiles = () => new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.onchange = () => resolve(Array.from(input.files || []));
    input.oncancel = () => resolve([]);
    input.click();
  });
  const readData = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ name: file.name, data: String(reader.result).split(',')[1] || '' });
    reader.onerror = () => reject(new Error(`${file.name} konnte nicht gelesen werden.`));
    reader.readAsDataURL(file);
  });
  const saveToPhone = ({ name, data }) => {
    const bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
  const saveText = (name, text) => {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/octet-stream' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
  // Eine Datei vom Handy wählen und lesen (null = abgebrochen)
  const pickOne = (accept, as, maxBytes) => new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    if (accept) input.accept = accept;
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      if (file.size > maxBytes) return reject(new Error('Die Datei ist zu groß.'));
      const reader = new FileReader();
      reader.onload = () => resolve({ name: file.name, content: String(reader.result) });
      reader.onerror = () => reject(new Error('Die Datei konnte nicht gelesen werden.'));
      if (as === 'text') reader.readAsText(file);
      else reader.readAsDataURL(file);
    };
    input.oncancel = () => resolve(null);
    input.click();
  });
  // Wählen, an den PC schicken, Fehler als Antwort wie am PC
  const withPicked = async (accept, as, maxBytes, run) => {
    try {
      const file = await pickOne(accept, as, maxBytes);
      return file ? await run(file) : { success: false, canceled: true };
    } catch (err) {
      return { success: false, error: err.message };
    }
  };
  // Der PC liefert den Dateiinhalt, gespeichert wird am Handy
  const exportText = async (channel, payload) => {
    const res = await invoke(channel, payload);
    if (!res?.success) return res;
    saveText(res.fileName, res.data);
    const { data, ...info } = res;
    return { ...info, filePath: res.fileName };
  };

  const management = {
    // Konto: Skins (an- und abmelden bleibt am PC)
    listCustomSkins: () => invoke('custom-skins-list'),
    addCustomSkin: (options) => invoke('custom-skin-add', options),
    updateCustomSkin: (options) => invoke('custom-skin-update', options),
    deleteCustomSkin: (id) => invoke('custom-skin-delete', id),
    changeSkin: (options) => invoke('change-minecraft-skin', options),
    async selectSkinFile() {
      const file = await pickOne('image/png', 'data', 1024 * 1024);
      return file ? { filePath: file.name, dataUrl: file.content.replace(/^data:[^;]*;/, 'data:image/png;') } : null;
    },
    getSkinHistory: () => invoke('get-skin-history'),
    getCurrentSkin: () => invoke('get-current-skin'),
    deleteSkinHistoryItem: (id) => invoke('delete-skin-history-item', id),

    // Instanzen
    createInstance: (input) => invoke('instances-create', input),
    updateInstance: (id, data) => invoke('instances-update', { id, data }),
    removeInstance: (id, deleteFiles) => invoke('instances-remove', { id, deleteFiles }),
    installMrpack: (options) => invoke('modpack-install-mrpack', options),
    onInstanceInstallProgress: on('instance-install-progress'),

    // Server
    addServer: (input) => invoke('servers-add', input),
    removeServer: (id, deleteFiles) => invoke('servers-remove', { id, deleteFiles }),
    resetServer: (id, parts) => invoke('servers-reset', { id, parts }),
    exportServer: (id, name, description, banner) => exportText('servers-export', { id, name, description, banner }),
    pickServerFile: () => withPicked('', 'text', 5 * 1024 * 1024, (file) => invoke('servers-import-pick', { fileName: file.name, text: file.content })),
    pickServerBanner: () => withPicked('image/png', 'data', 20 * 1024 * 1024, (file) => invoke('server-banner-pick', { data: file.content.split(',')[1] || '' })),

    // Steuerung
    activatePreset: (ownerKey, id) => invoke('graphics-preset', { ownerKey, id }),
    publishPreset: (id, activate) => invoke('graphics-preset-publish', { id, activate }),
    getPublishedGraphics: () => invoke('graphics-published'),
    publishGraphics: (tab, mode) => invoke('graphics-publish', { tab, mode }),
    resetGraphics: (ownerKey) => invoke('graphics-reset', ownerKey),
    savePreset: (ownerKey, preset) => invoke('graphics-preset-save', { ownerKey, preset }),
    deletePreset: (ownerKey, id) => invoke('graphics-preset-delete', { ownerKey, id }),
    listGraphicsPresets: (ownerKey) => invoke('graphics-presets-list', ownerKey),
    editGraphicsPreset: (options) => invoke('graphics-presets-edit', options),
    applyGraphicsPreset: (options) => invoke('graphics-presets-apply', options),
    publishGraphicsPresets: () => invoke('graphics-presets-publish'),
    getShaderOptions: (ownerKey, pack) => invoke('shader-options-get', ownerKey, pack),
    setShaderOptions: (ownerKey, pack, changes) => invoke('shader-options-set', { ownerKey, pack, changes }),
    getGraphics: (ownerKey) => invoke('graphics-get', ownerKey),
    setGraphics: (ownerKey, changes) => invoke('graphics-set', { ownerKey, changes }),
    getKeybinds: (ownerKey) => invoke('keybinds-get', ownerKey),
    setKeybind: (ownerKey, id, key) => invoke('keybinds-set', { ownerKey, id, key }),
    setControllerBind: (ownerKey, change) => invoke('controller-set', { ...change, ownerKey }),
    setControllerLayout: (ownerKey, layout, confirm) => invoke('controller-layout-set', { ownerKey, layout, confirm }),
    setControllerRadial: (ownerKey, wheel, entries) => invoke('controller-radial-set', { ownerKey, wheel, entries }),
    getControlPresets: () => invoke('controls-presets-get'),
    setControlPresets: (area, changes) => invoke('controls-presets-set', { area, changes }),
    uploadControlPresets: () => invoke('controls-presets-upload'),

    // Anleitungen als Datei
    exportGuides: (ids) => exportText('guides-export', ids),
    importGuides: () => withPicked('.json,application/json', 'text', 20 * 1024 * 1024, (file) => invoke('guides-import', { text: file.content })),

    // Launcher-Update und Steam (beides läuft am PC)
    checkForUpdate: () => invoke('companion-update-check'),
    downloadAndInstallUpdate: () => invoke('companion-update-install'),
    onUpdateProgress: on('update-progress'),
    getSteamInfo: () => invoke('steam-info'),
    addToSteam: () => invoke('steam-add')
  };

  const serverFiles = {
    serverFileRead: (serverId, path) => invoke('server-file-read', { serverId, path }),
    async serverFileDownload(serverId, path) {
      const res = await invoke('server-file-data', { serverId, path });
      if (res?.success) saveToPhone(res);
      return res;
    },
    async serverFilePick() {
      pickedFiles = await pickFiles();
      if (pickedFiles.reduce((sum, f) => sum + f.size, 0) > 80 * 1024 * 1024) {
        pickedFiles = [];
        return { success: false, names: [], error: 'Zusammen höchstens 80 MB auf einmal.' };
      }
      return { success: true, names: pickedFiles.map(f => f.name) };
    },
    async serverFileUpload(serverId, dir) {
      const files = await Promise.all(pickedFiles.map(readData));
      pickedFiles = [];
      return invoke('server-file-upload-data', { serverId, dir, files });
    },
    localFiles: (payload) => invoke('local-files', payload),
    async localFilesDownload(payload) {
      const res = await invoke('local-files-data', payload);
      if (res?.success) saveToPhone(res);
      return res;
    },
    localFilesPick: () => serverFiles.serverFilePick(),
    async localFilesUpload(payload) {
      const files = await Promise.all(pickedFiles.map(readData));
      pickedFiles = [];
      return invoke('local-files-upload-data', { ...payload, files });
    },
    serverIconGet: (serverId) => invoke('server-icon-get', { serverId }),
    serverIconSet: (serverId, dataUrl) => invoke('server-icon-set', { serverId, dataUrl }),
    async exportServerConfigs(serverId) {
      const res = await invoke('server-config-export-data', { serverId });
      if (res?.success) saveToPhone(res);
      return res;
    },
    onServerExportProgress: on('server-export-progress')
  };

  const companion = {
    get connection() { return connection; },
    get pcName() { return pcName; },
    hasToken: () => Boolean(token),
    onConnection: (cb) => connectionBus.on(cb),
    async connect() {
      if (!token) return false;
      try {
        const info = await rpc('getInfo');
        pcName = info?.name || pcName;
        openEvents();
        return true;
      } catch { return false; /* der Zustand ist gesetzt, die Oberfläche zeigt ihn */ }
    },
    retry() { events?.close(); events = null; return companion.connect(); },
    // Von Hand wiederholen: klappt der neue Versuch nicht, obwohl der PC die Seite ausliefert, hilft nur neu laden
    async reconnect() {
      if (await companion.retry()) return true;
      try {
        await fetchWithin(4000, `/api/ping`, { cache: 'no-store' });
      } catch {
        return false;
      }
      location.reload();
      return true;
    },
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
    getLastUpdates: () => invoke('get-last-updates'),
    revertLastUpdates: () => invoke('revert-last-updates'),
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
    getGuideKeys: () => invoke('guide-keys-get'),

    // Server-Admin (nur, wenn am PC der Admin-Modus an ist)
    saveGuides: (guides) => invoke('guides-save', guides),
    publishGuides: () => invoke('guides-publish'),
    serverConsoleConnect: (options) => invoke('server-console-connect', options),
    serverConsoleDisconnect: () => invoke('server-console-disconnect'),
    serverConsoleSend: (options) => invoke('server-console-send', options),
    onServerConsoleLine: on('server-console-line'),
    onServerConsoleStatus: on('server-console-status'),
    onAdminServerChanged: on('admin-server-changed'),

    ...serverFiles,
    ...management,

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
      const files = await pickJars();
      if (files.length === 0) return { success: false, canceled: true };
      const mods = [];
      const errors = [];
      // Nacheinander hochladen; eine kaputte Datei stoppt die anderen nicht
      for (const file of files) {
        try {
          const res = await invoke('custom-mod-upload', await readJar(file));
          mods.push(...(res?.mods || []));
          errors.push(...(res?.errors || (res?.success ? [] : [{ filename: file.name, error: res?.error || 'Die Mod konnte nicht gelesen werden.' }])));
        } catch (err) {
          errors.push({ filename: file.name, error: err.message });
        }
      }
      return { success: mods.length > 0, mods, errors, ...(mods.length === 0 && errors[0] ? { error: errors[0].error } : {}) };
    },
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
  // Selbst wieder verbinden: beim Zurückkehren zur Seite, wenn das WLAN wieder da ist und alle paar Sekunden
  let healing = false;
  const heal = async () => {
    if (healing || connection !== 'offline' || document.visibilityState !== 'visible') return;
    healing = true;
    try { await companion.retry(); } finally { healing = false; }
  };
  document.addEventListener('visibilitychange', heal);
  window.addEventListener('online', heal);
  setInterval(heal, 5000);
  return api;
}
