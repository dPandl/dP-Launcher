const { contextBridge, ipcRenderer } = require('electron');

// Design schon vor dem ersten Zeichnen setzen (kommt vom Hauptprozess), damit nichts hell aufblitzt
let startupTheme = null;
try {
  const arg = process.argv.find(a => a.startsWith('--dp-theme='));
  if (arg) startupTheme = JSON.parse(decodeURIComponent(arg.slice('--dp-theme='.length)));
} catch { /* ohne Vorgabe */ }
if (startupTheme) {
  const applyTheme = () => document.documentElement?.setAttribute('data-theme', startupTheme.dark ? 'dark' : 'light');
  applyTheme();
  window.addEventListener('DOMContentLoaded', applyTheme, { once: true });
}

contextBridge.exposeInMainWorld('electronAPI', {
  startupTheme,
  // Eigene Dateiauswahl (TV-Modus, Steam Gaming Mode)
  useOwnFilePicker: () => ipcRenderer.sendSync('file-picker-active') === true,
  pickImageFile: () => ipcRenderer.invoke('pick-image-file'),
  filePickerList: (id, dir) => ipcRenderer.invoke('file-picker-list', { id, dir }),
  filePickerFinish: (id, paths) => ipcRenderer.invoke('file-picker-finish', { id, paths }),
  onFilePickerOpen: (callback) => {
    const subscription = (event, request) => callback(request);
    ipcRenderer.on('file-picker-open', subscription);
    return () => ipcRenderer.removeListener('file-picker-open', subscription);
  },
  onFileSaved: (callback) => {
    const subscription = (event, saved) => callback(saved);
    ipcRenderer.on('file-saved', subscription);
    return () => ipcRenderer.removeListener('file-saved', subscription);
  },
  // Account & Authentication
  loginMicrosoft: () => ipcRenderer.invoke('login-microsoft'),
  loginOffline: (username) => ipcRenderer.invoke('login-offline', username),
  logoutAccount: () => ipcRenderer.invoke('logout-account'),
  getAccount: () => ipcRenderer.invoke('get-account'),
  changeSkin: (options) => ipcRenderer.invoke('change-minecraft-skin', options),
  selectSkinFile: () => ipcRenderer.invoke('select-skin-file'),
  getSkinHistory: () => ipcRenderer.invoke('get-skin-history'),
  getCurrentSkin: () => ipcRenderer.invoke('get-current-skin'),
  listCustomSkins: () => ipcRenderer.invoke('custom-skins-list'),
  addCustomSkin: (options) => ipcRenderer.invoke('custom-skin-add', options),
  updateCustomSkin: (options) => ipcRenderer.invoke('custom-skin-update', options),
  deleteCustomSkin: (id) => ipcRenderer.invoke('custom-skin-delete', id),
  deleteSkinHistoryItem: (id) => ipcRenderer.invoke('delete-skin-history-item', id),

  // Steam
  getSteamInfo: () => ipcRenderer.invoke('steam-info'),
  addToSteam: () => ipcRenderer.invoke('steam-add'),

  // Window Controls
  setZoomFactor: (factor) => ipcRenderer.invoke('set-zoom-factor', factor),
  setFullscreen: (enabled) => ipcRenderer.invoke('set-fullscreen', enabled),
  tvMouse: (event) => ipcRenderer.send('tv-mouse', event),
  tvWarpCursor: (position) => ipcRenderer.send('tv-warp-cursor', position),
  tvWarpPrepare: () => ipcRenderer.send('tv-warp-prepare'),
  minimizeWindow: () => ipcRenderer.invoke('window-minimize'),
  maximizeWindow: () => ipcRenderer.invoke('window-maximize'),
  closeWindow: () => ipcRenderer.invoke('window-close'),
  isMaximized: () => ipcRenderer.invoke('window-is-maximized'),

  // Game & Directories
  getGameDir: () => ipcRenderer.invoke('get-game-dir'),
  openGameDir: (subDir) => ipcRenderer.invoke('open-game-dir', subDir),
  openTestInstanceDir: () => ipcRenderer.invoke('open-test-instance-dir'),
  getInstalledItems: (category) => ipcRenderer.invoke('get-installed-items', category),
  deleteItem: (category, filename) => ipcRenderer.invoke('delete-item', { category, filename }),
  // Eigene Instanzen
  listInstances: () => ipcRenderer.invoke('instances-list'),
  createInstance: (input) => ipcRenderer.invoke('instances-create', input),
  updateInstance: (id, data) => ipcRenderer.invoke('instances-update', { id, data }),
  removeInstance: (id, deleteFiles) => ipcRenderer.invoke('instances-remove', { id, deleteFiles }),
  openInstanceFolder: (id) => ipcRenderer.invoke('instances-open-folder', id),
  launchInstance: (id, options) => ipcRenderer.invoke('instances-launch', id, options),
  checkInstanceMods: (id) => ipcRenderer.invoke('instances-check-mods', id),
  setModsTarget: (target) => ipcRenderer.invoke('mods-target-set', target),
  getMinecraftVersions: () => ipcRenderer.invoke('minecraft-versions'),
  installMrpack: (options) => ipcRenderer.invoke('modpack-install-mrpack', options),
  onInstanceInstallProgress: (callback) => {
    const subscription = (event, data) => callback(data);
    ipcRenderer.on('instance-install-progress', subscription);
    return () => ipcRenderer.removeListener('instance-install-progress', subscription);
  },
  onInstancesChanged: (callback) => {
    const subscription = () => callback();
    ipcRenderer.on('instances-changed', subscription);
    return () => ipcRenderer.removeListener('instances-changed', subscription);
  },
  // Server-Verwaltung
  listServers: () => ipcRenderer.invoke('servers-list'),
  getChatMapAvailability: () => ipcRenderer.invoke('chat-map-availability'),
  addServer: (input) => ipcRenderer.invoke('servers-add', input),
  updateServer: (id, data) => ipcRenderer.invoke('servers-update', { id, data }),
  setActiveServer: (id) => ipcRenderer.invoke('servers-set-active', id),
  removeServer: (id, deleteFiles) => ipcRenderer.invoke('servers-remove', { id, deleteFiles }),
  resetServer: (id, parts) => ipcRenderer.invoke('servers-reset', { id, parts }),
  saveAdminServer: (data) => ipcRenderer.invoke('admin-server-save', data),
  saveAdminPresentation: (data) => ipcRenderer.invoke('admin-presentation-save', data),
  onAdminServerChanged: (callback) => {
    const subscription = (event, adminServer) => callback(adminServer);
    ipcRenderer.on('admin-server-changed', subscription);
    return () => ipcRenderer.removeListener('admin-server-changed', subscription);
  },
  openServerFolder: (id) => ipcRenderer.invoke('servers-open-folder', id),
  exportServer: (id, name, description, banner) => ipcRenderer.invoke('servers-export', { id, name, description, banner }),
  pickServerBanner: () => ipcRenderer.invoke('server-banner-pick'),
  pickCustomMod: () => ipcRenderer.invoke('custom-mod-pick'),
  readBanner: (ownerId) => ipcRenderer.invoke('banner-read', ownerId),
  getFabricLoaderVersions: (gameVersion) => ipcRenderer.invoke('fabric-loader-versions', gameVersion),
  detectServerVersions: () => ipcRenderer.invoke('server-detect-versions'),
  resetGameStatus: () => ipcRenderer.invoke('reset-game-status'),
  updateServerPresentation: (options) => ipcRenderer.invoke('modpack-update-presentation', options),
  updateModpackVersion: (options) => ipcRenderer.invoke('modpack-update-version', options),
  pickServerFile: () => ipcRenderer.invoke('servers-import-pick'),
  takePendingServerFile: () => ipcRenderer.invoke('servers-take-pending-file'),
  onServersChanged: (callback) => {
    const subscription = () => callback();
    ipcRenderer.on('servers-changed', subscription);
    return () => ipcRenderer.removeListener('servers-changed', subscription);
  },
  onServerFileOpened: (callback) => {
    const subscription = (event, data) => callback(data);
    ipcRenderer.on('server-file-opened', subscription);
    return () => ipcRenderer.removeListener('server-file-opened', subscription);
  },
  applyItemUpdate: (options) => ipcRenderer.invoke('apply-item-update', options),
  getLastUpdates: () => ipcRenderer.invoke('get-last-updates'),
  revertLastUpdates: () => ipcRenderer.invoke('revert-last-updates'),
  checkItemUpdates: (options) => ipcRenderer.invoke('check-item-updates', options),
  resolveInstalledProject: (category, filename) => ipcRenderer.invoke('resolve-installed-project', { category, filename }),
  toggleMod: (filename) => ipcRenderer.invoke('toggle-mod', filename),

  // Modrinth & Sync Engine
  downloadModrinthFile: (options) => ipcRenderer.invoke('download-modrinth-file', options),
  syncServerMods: (manifest) => ipcRenderer.invoke('sync-server-mods', manifest),
  onSyncProgress: (callback) => {
    const subscription = (event, data) => callback(data);
    ipcRenderer.on('sync-progress', subscription);
    return () => ipcRenderer.removeListener('sync-progress', subscription);
  },

  // Game Launch & Logs
  detectJava: () => ipcRenderer.invoke('detect-java'),
  launchGame: (options) => ipcRenderer.invoke('launch-game', options),
  killGame: () => ipcRenderer.invoke('kill-game'),
  getGameStatus: () => ipcRenderer.invoke('get-game-status'),
  onGameStatus: (callback) => {
    const subscription = (event, status) => callback(status);
    ipcRenderer.on('game-status', subscription);
    return () => ipcRenderer.removeListener('game-status', subscription);
  },
  onGameLog: (callback) => {
    const subscription = (event, log) => callback(log);
    ipcRenderer.on('game-log', subscription);
    return () => ipcRenderer.removeListener('game-log', subscription);
  },

  // Settings & Manifest
  getSystemMemory: () => ipcRenderer.invoke('get-system-memory'),
  getSettings: () => ipcRenderer.invoke('get-settings'),
  saveSettings: (settings) => ipcRenderer.invoke('save-settings', settings),

  // Eigene Mods der Spieler, passend zur Modliste des Servers
  getUserMods: () => ipcRenderer.invoke('user-mods-list'),
  installUserMod: (options) => ipcRenderer.invoke('user-mods-install', options),
  resolveDraftMod: (options) => ipcRenderer.invoke('modpack-resolve-mod', options),
  removeUserMod: (projectId) => ipcRenderer.invoke('user-mods-remove', projectId),
  addLocalUserMods: (options) => ipcRenderer.invoke('user-mods-add-local', options),
  addInstanceMods: (options) => ipcRenderer.invoke('instance-mods-add', options),

  // Modpack-Workflow (Entwurf, Server, Veröffentlichung)
  getModpackDraft: () => ipcRenderer.invoke('modpack-get-draft'),
  saveModpackDraft: (draft) => ipcRenderer.invoke('modpack-save-draft', draft),
  fetchPublishedModpack: () => ipcRenderer.invoke('modpack-fetch-published'),
  fetchPublishedModpackAdmin: () => ipcRenderer.invoke('modpack-fetch-published-admin'),
  updateServerChangelog: (options) => ipcRenderer.invoke('modpack-update-changelog', options),
  publishModpack: (options) => ipcRenderer.invoke('modpack-publish', options),
  getAvailableModpackConfigs: () => ipcRenderer.invoke('modpack-get-available-configs'),
  applyModpackToServer: (options) => ipcRenderer.invoke('modpack-apply-server', options),
  getServerBackupInfo: () => ipcRenderer.invoke('modpack-get-server-backup-info'),
  restoreServerBackup: () => ipcRenderer.invoke('modpack-restore-server-backup'),
  launchModpackTest: () => ipcRenderer.invoke('modpack-launch-test'),
  resetTestConfigs: () => ipcRenderer.invoke('modpack-reset-test-configs'),
  getConfigChanges: (payload) => ipcRenderer.invoke('modpack-config-changes', payload),
  updateModpackConfigs: (payload) => ipcRenderer.invoke('modpack-update-configs', payload),
  onModpackServerLog: (callback) => {
    const subscription = (event, line) => callback(line);
    ipcRenderer.on('modpack-server-log', subscription);
    return () => ipcRenderer.removeListener('modpack-server-log', subscription);
  },
  onModpackServerProgress: (callback) => {
    const subscription = (event, progress) => callback(progress);
    ipcRenderer.on('modpack-server-progress', subscription);
    return () => ipcRenderer.removeListener('modpack-server-progress', subscription);
  },
  onModpackDraftUpdated: (callback) => {
    const subscription = (event, draft) => callback(draft);
    ipcRenderer.on('modpack-draft-updated', subscription);
    return () => ipcRenderer.removeListener('modpack-draft-updated', subscription);
  },
  getGithubConfig: () => ipcRenderer.invoke('github-get-config'),
  saveGithubConfig: (config) => ipcRenderer.invoke('github-save-config', config),
  testGithubConnection: () => ipcRenderer.invoke('github-test-connection'),

  // Handbuch & Mod-Guides
  getGuides: (opts) => ipcRenderer.invoke('guides-get', opts),
  saveGuides: (guides) => ipcRenderer.invoke('guides-save', guides),
  uploadGuideImage: () => ipcRenderer.invoke('guides-upload-image'),
  publishGuides: () => ipcRenderer.invoke('guides-publish'),
  exportGuides: (ids) => ipcRenderer.invoke('guides-export', ids),
  importGuides: () => ipcRenderer.invoke('guides-import'),

  // Auto-Update (GitHub Pages & Releases)
  checkForUpdate: (currentVersion) => ipcRenderer.invoke('check-for-update', currentVersion),
  downloadAndInstallUpdate: (downloadUrl) => ipcRenderer.invoke('download-and-install-update', downloadUrl),
  onUpdateProgress: (callback) => {
    const subscription = (event, percent) => callback(percent);
    ipcRenderer.on('update-progress', subscription);
    return () => ipcRenderer.removeListener('update-progress', subscription);
  },

  // BisectHosting & Server Admin
  bisectApi: (options) => ipcRenderer.invoke('bisect-api', options),
  bisectUploadMod: (options) => ipcRenderer.invoke('bisect-upload-mod', options),
  bisectInstallModrinthMod: (options) => ipcRenderer.invoke('bisect-install-modrinth-mod', options),
  bisectEnableKokotoWebChat: (options) => ipcRenderer.invoke('bisect-enable-kokoto-webchat', options),
  bisectGetAllocations: (options) => ipcRenderer.invoke('bisect-get-allocations', options),
  selectModFile: () => ipcRenderer.invoke('select-mod-file'),
  checkServerStatus: (address) => ipcRenderer.invoke('check-server-status', address),

  // Live Server-Konsole & Remote Command Control
  serverConsoleConnect: (options) => ipcRenderer.invoke('server-console-connect', options),
  serverConsoleDisconnect: () => ipcRenderer.invoke('server-console-disconnect'),
  serverConsoleSend: (options) => ipcRenderer.invoke('server-console-send', options),
  onServerConsoleLine: (callback) => {
    const subscription = (event, line) => callback(line);
    ipcRenderer.on('server-console-line', subscription);
    return () => ipcRenderer.removeListener('server-console-line', subscription);
  },
  onServerConsoleStatus: (callback) => {
    const subscription = (event, status) => callback(status);
    ipcRenderer.on('server-console-status', subscription);
    return () => ipcRenderer.removeListener('server-console-status', subscription);
  },

  // Local Config Editor
  getLocalConfigFiles: (target) => ipcRenderer.invoke('local-config-list', target),
  readLocalConfigFile: (filePath, target) => ipcRenderer.invoke('local-config-read', filePath, target),
  saveLocalConfigFile: (filePath, content, target) => ipcRenderer.invoke('local-config-write', { path: filePath, content, target }),
  deleteLocalConfigFile: (filePath, target) => ipcRenderer.invoke('local-config-delete', filePath, target),
  activatePreset: (ownerKey, id) => ipcRenderer.invoke('graphics-preset', { ownerKey, id }),
  publishPreset: (id, activate) => ipcRenderer.invoke('graphics-preset-publish', { id, activate }),
  getPublishedGraphics: () => ipcRenderer.invoke('graphics-published'),
  loadPublishedGraphics: (tab) => ipcRenderer.invoke('graphics-load-published', { tab }),
  publishGraphics: (tab, mode) => ipcRenderer.invoke('graphics-publish', { tab, mode }),
  resetGraphics: (ownerKey) => ipcRenderer.invoke('graphics-reset', ownerKey),
  savePreset: (ownerKey, preset) => ipcRenderer.invoke('graphics-preset-save', { ownerKey, preset }),
  deletePreset: (ownerKey, id) => ipcRenderer.invoke('graphics-preset-delete', { ownerKey, id }),
  listGraphicsPresets: (ownerKey) => ipcRenderer.invoke('graphics-presets-list', ownerKey),
  editGraphicsPreset: (options) => ipcRenderer.invoke('graphics-presets-edit', options),
  applyGraphicsPreset: (options) => ipcRenderer.invoke('graphics-presets-apply', options),
  publishGraphicsPresets: () => ipcRenderer.invoke('graphics-presets-publish'),
  getShaderOptions: (ownerKey, pack) => ipcRenderer.invoke('shader-options-get', ownerKey, pack),
  setShaderOptions: (ownerKey, pack, changes) => ipcRenderer.invoke('shader-options-set', { ownerKey, pack, changes }),
  getGraphics: (ownerKey) => ipcRenderer.invoke('graphics-get', ownerKey),
  setGraphics: (ownerKey, changes) => ipcRenderer.invoke('graphics-set', { ownerKey, changes }),
  localFiles: (payload) => ipcRenderer.invoke('local-files', payload),
  localFilesPick: (payload) => ipcRenderer.invoke('local-files-pick', payload),
  localFilesUpload: (payload) => ipcRenderer.invoke('local-files-upload', payload),
  localFilesDownload: (payload) => ipcRenderer.invoke('local-files-download', payload),
  listScreenshots: () => ipcRenderer.invoke('screenshots-list'),
  deleteScreenshots: (ids) => ipcRenderer.invoke('screenshots-delete', ids),
  revealScreenshot: (id) => ipcRenderer.invoke('screenshots-reveal', id),
  copyScreenshot: (id) => ipcRenderer.invoke('screenshots-copy', id),
  openScreenshotFolder: (ownerKey) => ipcRenderer.invoke('screenshots-open-folder', ownerKey),
  onScreenshotsChanged: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('screenshots-changed', listener);
    return () => ipcRenderer.removeListener('screenshots-changed', listener);
  },
  scanOrphanConfigs: (target) => ipcRenderer.invoke('config-orphans-scan', target),
  deleteOrphanConfigs: (names, target) => ipcRenderer.invoke('config-orphans-delete', { names, target }),
  scanServerOrphanConfigs: (payload) => ipcRenderer.invoke('config-orphans-server', payload),
  getConfigOwners: (target) => ipcRenderer.invoke('config-owners', target),
  getServerConfigOwners: (payload) => ipcRenderer.invoke('config-owners-server', payload),
  getGuideKeys: () => ipcRenderer.invoke('guide-keys-get'),
  getKeybinds: (ownerKey) => ipcRenderer.invoke('keybinds-get', ownerKey),
  setKeybind: (ownerKey, id, key) => ipcRenderer.invoke('keybinds-set', { ownerKey, id, key }),
  setControllerBind: (ownerKey, change) => ipcRenderer.invoke('controller-set', { ...change, ownerKey }),
  setControllerLayout: (ownerKey, layout, confirm) => ipcRenderer.invoke('controller-layout-set', { ownerKey, layout, confirm }),
  setControllerRadial: (ownerKey, wheel, entries) => ipcRenderer.invoke('controller-radial-set', { ownerKey, wheel, entries }),
  getControlPresets: () => ipcRenderer.invoke('controls-presets-get'),
  setControlPresets: (area, changes) => ipcRenderer.invoke('controls-presets-set', { area, changes }),
  uploadControlPresets: () => ipcRenderer.invoke('controls-presets-upload'),
  aiGetConfig: () => ipcRenderer.invoke('ai-get-config'),
  aiSaveConfig: (config) => ipcRenderer.invoke('ai-save-config', config),
  aiListModels: () => ipcRenderer.invoke('ai-list-models'),
  aiLogSources: () => ipcRenderer.invoke('ai-log-sources'),
  // Datei-Explorer und Auftritt des Servers
  serverFileRead: (serverId, path) => ipcRenderer.invoke('server-file-read', { serverId, path }),
  serverFileDownload: (serverId, path) => ipcRenderer.invoke('server-file-download', { serverId, path }),
  serverFilePick: () => ipcRenderer.invoke('server-file-pick'),
  serverFileUpload: (serverId, dir) => ipcRenderer.invoke('server-file-upload', { serverId, dir }),
  serverIconGet: (serverId) => ipcRenderer.invoke('server-icon-get', { serverId }),
  serverIconSet: (serverId, dataUrl) => ipcRenderer.invoke('server-icon-set', { serverId, dataUrl }),
  exportServerConfigs: (serverId) => ipcRenderer.invoke('server-config-export', { serverId }),
  onServerExportProgress: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('server-export-progress', listener);
    return () => ipcRenderer.removeListener('server-export-progress', listener);
  },
  aiLogAssist: (payload) => ipcRenderer.invoke('ai-log-assist', payload),
  aiGuideWrite: (payload) => ipcRenderer.invoke('ai-guide-write', payload),
  aiConfigAssist: (payload) => ipcRenderer.invoke('ai-config-assist', payload),
  onAiProgress: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('ai-progress', listener);
    return () => ipcRenderer.removeListener('ai-progress', listener);
  },

  // Handy-Anbindung
  companionState: () => ipcRenderer.invoke('companion-state'),
  companionSetEnabled: (enabled) => ipcRenderer.invoke('companion-set-enabled', enabled),
  companionNewToken: () => ipcRenderer.invoke('companion-new-token'),
  companionReport: (notice) => ipcRenderer.invoke('companion-report', notice),
  // Befehle, die ein Handy auslöst und die in der Oberfläche laufen (Server starten, Mods abgleichen)
  onCompanionCommand: (callback) => {
    const subscription = (event, command) => callback(command);
    ipcRenderer.on('companion-command', subscription);
    return () => ipcRenderer.removeListener('companion-command', subscription);
  },
  // Einstellungen, die am Handy geändert wurden
  onSettingsChangedRemotely: (callback) => {
    const subscription = (event, patch) => callback(patch);
    ipcRenderer.on('settings-changed-remotely', subscription);
    return () => ipcRenderer.removeListener('settings-changed-remotely', subscription);
  },

  // Utilities
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  showMessage: (options) => ipcRenderer.invoke('show-message', options)
});
