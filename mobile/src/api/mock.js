import { demoConfigs } from './demoConfigs.js';
import { withPresets } from '../../../src/utils/controlsPresets.js';
// Beispieldaten für die Entwicklung ohne PC (npm run dev:mobile oder ?demo).
// Gleiche Funktionen wie window.electronAPI (preload.js) und gleiche Antwort-Formen wie die ipcMain-Kanäle in main.js.
// Wenn sich dort eine Antwort ändert, muss sie hier mitziehen.

function emitter() {
  const subs = new Set();
  return {
    on(cb) { subs.add(cb); return () => subs.delete(cb); },
    emit(value) { subs.forEach(cb => cb(value)); }
  };
}

const wait = (ms) => new Promise(r => setTimeout(r, ms));

// servers-list: { servers, activeServerId, adminServer }
const servers = [
  { id: 's1', name: 'Pasci SMP', folder: 'pasci-smp', address: 'mc.pasci.example', description: 'Unser Survival-Server', banner: '', mapUrl: '', chatPort: 8899, owner: '', repo: '', branch: 'main' },
  { id: 's2', name: 'Freunde Server', folder: 'freunde', address: 'freunde.example:25570', description: '', banner: '', mapUrl: '', chatPort: null, owner: '', repo: '', branch: 'main' }
];
let activeServerId = 's1';

// instances-list: { instances }
const instances = [
  { id: 'i1', name: 'Kreativ-Bauwelt', folder: 'kreativ', gameVersion: '1.21.4', loader: 'fabric', loaderVersion: '' }
];

// check-server-status: players ist ein Objekt { online, max, names }
const status = {
  'mc.pasci.example': { success: true, online: true, players: { online: 14, max: 20, names: ['.BedrockTim', 'Alex', 'jeb_', 'Mia_99', 'Notch', 'Steve', 'Technoblade'] } },
  'freunde.example:25570': { success: false, online: false, players: null }
};

// modpack-fetch-published: { manifest }
const manifest = { serverName: 'Pasci SMP', modpackVersion: '2.4.1', gameVersion: '1.21.4', loader: 'fabric', serverMapUrl: '', mods: [
  // Zum Ansehen: Fabric API ist vom Admin als Pflicht markiert
  { slug: 'fabric-api', name: 'Fabric API', filename: 'fabric-api-0.114.0.jar', required: true },
  { slug: 'sodium', name: 'Sodium', filename: 'sodium-fabric-0.6.5.jar' },
  { slug: 'lithium', name: 'Lithium', filename: 'lithium-fabric-0.14.3.jar' },
  { slug: 'jade', name: 'Jade', filename: 'jade-15.9.0.jar' }
] };

// get-installed-items liefert je Datei: filename, name, description, version, icon (Bild-Adresse), enabled ...
const files = {
  server: {
    mods: [['sodium', 'sodium-fabric-0.6.5.jar'], ['lithium', 'lithium-fabric-0.14.3.jar'], ['fabric-api', 'fabric-api-0.114.0.jar'], ['jade', 'jade-15.9.0.jar.disabled']],
    resourcepacks: [['fresh-animations', 'FreshAnimations_v1.9.zip']],
    shaderpacks: [['complementary-reimagined', 'ComplementaryReimagined_r5.4.zip']]
  },
  i1: { mods: [['modmenu', 'modmenu-13.0.2.jar']], resourcepacks: [], shaderpacks: [] }
};

const guides = [
  {
    id: 'g1', title: 'Create Mod Einstieg', summary: 'Wasserrad, Zahnräder und die erste Maschine', iconUrl: '',
    chapters: [
      { id: 'c1', title: '1. Kraft erzeugen', content: 'Platziere ein **Wasserrad** neben fließendem Wasser.\n\n- Verbinde es mit Wellen\n- und Zahnrädern', images: [] },
      { id: 'c2', title: '2. Die erste Presse', content: 'Die Mechanische Presse braucht Drehkraft von oben und ein Becken darunter.', images: [] }
    ]
  }
];

// get-settings: dieselben Schlüssel wie im Launcher (ohne Geheimnisse, so wie die Brücke sie ans Handy gibt)
const settings = {
  ramMax: 6, jvmArgs: '', javaPath: '', windowMode: 'default', windowWidth: 1280, windowHeight: 720,
  graphicsBackend: 'keep', gameLaunchBehavior: 'hide', autoSyncOnStart: true,
  themeSeason: 'auto', darkMode: 'system', seasonalEffects: true, customEffect: 'sparks',
  customTheme: { mode: 'gradient', color1: '#38bdf8', color2: '#c084fc', color3: '#ec4899', angle: 135 },
  account: { name: 'Pasci', uuid: '', type: 'microsoft' },
  // Admin-Modus an, damit Anleitungen-Editor und Server-Admin im Mock sichtbar sind
  enableAdminMode: true,
  bisectConfig: { panelUrl: 'https://games.bisecthosting.com', serverId: 'demo1234', apiKey: '••••••••' },
  adminServer: { name: 'Pasci SMP', address: 'mc.pasci.example', owner: 'demo', repo: 'pasci-smp', branch: 'main' }
};

const iconCache = new Map();
async function iconsFor(slugs) {
  const missing = slugs.filter(s => !iconCache.has(s));
  if (missing.length) {
    try {
      const res = await fetch(`https://api.modrinth.com/v2/projects?ids=${encodeURIComponent(JSON.stringify(missing))}`);
      (res.ok ? await res.json() : []).forEach(p => iconCache.set(p.slug, p));
    } catch { /* ohne Netz ohne Icons */ }
  }
}

// Controller-Belegung wie von der Mod dPController
function demoController() {
  const action = (id, name, inputs, extra = {}) => ({ id, store: 'bindings', name, hint: '', mod: id.startsWith('key.') ? 'Minecraft' : 'dPController', section: '', layers: ['in_game'], group: 'Im Spiel', inputs, defaults: inputs, hold: null, changed: false, rebindable: true, allowStick: false, required: false, ...extra });
  const names = { 'key.chat': { name: 'Chat öffnen', mod: 'Minecraft' }, 'key.screenshot': { name: 'Screenshot aufnehmen', mod: 'Minecraft' }, 'dpc:crafting': { name: 'Handwerk', mod: 'dPController' } };
  return {
    platform: 'steamdeck', source: 'file', newer: false, layout: 'LEGACY', layoutKnown: true, ownKeys: false, broken: false, controlify: false,
    layouts: [{ id: 'LEGACY', name: 'Legacy', description: 'Die bisherige Belegung' }, { id: 'MODERN', name: 'Modern', description: 'Inventartaste halten öffnet das Handwerk' }],
    actions: [
      action('key.jump', 'Springen', ['SOUTH']), action('key.inventory', 'Inventar öffnen/schließen', ['NORTH'], { required: true }),
      action('key.attack', 'Angreifen/Abbauen', ['RIGHT_TRIGGER', 'RIGHT_TOUCHPAD']), action('dpc:crafting', 'Handwerk', ['WEST']), action('dpc:radial', 'Aktionsrad', ['DPAD_LEFT']),
      action('dpc:fly_up', 'Nach oben fliegen', ['DPAD_UP'], { store: 'flyBindings', group: 'Kreativ (nur im Flug)', layers: ['fly'] }),
      action('mod:automobility:horn', 'Hupe', ['LEFT_STICK'], { store: 'modBindings', group: 'Fahren', mod: 'dPAutomobility', layers: ['automobility:driving'], allowStick: true })
    ],
    reserved: { bindings: { GUIDE: 'Diese Taste gehört dem Controller selbst.' }, flyBindings: {}, modBindings: {} },
    wheels: [{ id: 'main', name: 'Normal', situation: 'Im Spiel', mod: 'dPController', pageSize: 8, maxEntries: null, entries: ['key.chat', 'key.screenshot'], hidden: 0, defaults: ['key.chat', 'key.screenshot'], changed: false, candidates: Object.keys(names), names }]
  };
}

export function createMockApi() {
  const buses = {};
  const bus = (name) => (buses[name] ||= emitter());
  const on = (name) => (cb) => bus(name).on(cb);
  let gameStatus = { status: 'idle', message: '', percent: 0 };
  let target = 'server';
  let timer = null;
  let draftStore = null;
  const shotOwners = [
    { key: 'server:s1', kind: 'server', name: 'Pasci SMP' },
    { key: 'server:s2', kind: 'server', name: 'Freunde Server' },
    { key: 'instance:i1', kind: 'instance', name: 'Kreativ-Bauwelt' },
    { key: 'instance:i2', kind: 'instance', name: 'Hardcore Test' }
  ];
  const shotSvg = (h1, h2, label) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${h1},70%,55%)"/><stop offset="1" stop-color="hsl(${h2},70%,30%)"/></linearGradient></defs><rect width="1280" height="720" fill="url(#g)"/><rect y="520" width="1280" height="200" fill="hsl(${h2},45%,22%)"/><circle cx="1040" cy="160" r="70" fill="hsla(50,90%,85%,0.85)"/><text x="60" y="660" font-family="sans-serif" font-size="54" fill="white" opacity="0.85">${label}</text></svg>`);
  const shotStore = Array.from({ length: 14 }, (_, n) => {
    const owner = shotOwners[[0, 0, 2, 0, 1, 2, 0, 2, 1, 0, 2, 0, 1, 0][n]];
    const mtime = Date.now() - n * 26 * 3600 * 1000;
    const d = new Date(mtime);
    const name = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}_${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}.${String(n).padStart(2, '0')}.png`;
    const url = shotSvg((n * 47) % 360, (n * 47 + 80) % 360, owner.name);
    return { id: `shot${n}`, name, ownerKey: owner.key, ownerKind: owner.kind, ownerName: owner.name, size: 1800000 + n * 91000, mtime, thumbUrl: url, url, downloadUrl: url };
  });
  const configStore = { ...demoConfigs };

  const setStatus = (next) => { gameStatus = next; bus('game-status').emit(gameStatus); };
  const log = (line) => bus('game-log').emit(line);

  function simulateLaunch(name) {
    clearInterval(timer);
    let percent = 0;
    log(`[Launcher] Starte ${name} ...`);
    setStatus({ status: 'preparing', message: 'Dateien werden geprüft', percent: 0 });
    timer = setInterval(() => {
      percent += 10;
      if (percent >= 100) {
        clearInterval(timer);
        setStatus({ status: 'running', message: 'Minecraft läuft', percent: 100 });
        log('[Launcher] Minecraft ist offen');
        timer = setInterval(() => {
          const lines = ['[Render thread/INFO]: Reloading ResourceManager', '[Render thread/WARN]: Missing texture create:cogwheel', '[Netty Client IO #2/ERROR]: Connection reset by peer'];
          log(lines[Math.floor(Math.random() * lines.length)]);
        }, 1800);
        return;
      }
      setStatus({ status: percent < 60 ? 'preparing' : 'launching', message: percent < 60 ? 'Dateien werden geprüft' : 'Spiel wird gestartet', percent });
    }, 450);
  }

  const companion = {
    connection: 'online',
    pcName: 'Pascals PC',
    hasToken: () => true,
    onConnection: () => () => {},
    async connect() {},
    retry() { return Promise.resolve(true); },
    reconnect() { return Promise.resolve(true); },
    adoptNewToken() { return false; },
    async launchServer(id) {
      activeServerId = id;
      simulateLaunch(servers.find(s => s.id === id)?.name || 'Server');
      return { success: true };
    },
    async syncServer() {
      const names = ['Fabric API', 'Sodium', 'Lithium', 'Jade'];
      (async () => {
        for (let i = 0; i < names.length; i++) {
          bus('sync-progress').emit({ current: i + 1, total: names.length, modName: names[i], status: 'checking' });
          await wait(450);
        }
        bus('sync-progress').emit({ current: names.length, total: names.length, status: 'completed' });
      })();
      return { success: true };
    },
    onNotice: on('companion-notice'),
    onSettingsChanged: on('settings-changed')
  };

  // Fehlende Ereignis-Abos (on...) liefern ein stilles Abo, damit die Demo nicht abstürzt
  const fallback = (t, k) => (k in t ? t[k] : (typeof k === 'string' && /^on[A-Z]/.test(k) ? on(k) : undefined));
  return new Proxy({
    companion,
    getAccount: async () => settings.account,
    getSettings: async () => ({ ...settings, servers, instances, activeServerId }),
    saveSettings: async (patch) => { Object.assign(settings, patch); return { ...settings }; },
    getSystemMemory: async () => ({ totalGb: 32, maxGb: 32 }),

    // Server-Panel: gerade genug für Dateien, Server-Bild und ZIP
    async bisectApi({ endpoint = '' }) {
      await wait(150);
      if (endpoint === '/api/client') return { success: true, data: { data: [{ attributes: { identifier: 'demo1234', name: 'Demo-Server' } }] } };
      if (endpoint.endsWith('/resources')) return { success: true, data: { attributes: { current_state: 'running', resources: { cpu_absolute: 12.5, memory_bytes: 4.2e9, disk_bytes: 9.8e9 } } } };
      if (endpoint.includes('/files/list')) {
        const folder = decodeURIComponent(endpoint.split('directory=')[1] || '/').replace(/^\//, '');
        const entry = (name, isFile = true, size = 1800) => ({ attributes: { name, is_file: isFile, size, modified_at: '2026-12-04T22:50:00Z' } });
        const tree = { '': [entry('Papierkorb', false), entry('config', false), entry('mods', false), entry('world', false), entry('server.properties'), entry('whitelist.json', true, 240)], Papierkorb: [entry('1796000000000~~config~~realtime.properties')], config: [entry('dpsync.properties'), entry('waystones-common.toml')], mods: [entry('fabric-api-0.168.0+26.3.jar', true, 2400000)] };
        return { success: true, data: { data: tree[folder] || [] } };
      }
      return { success: true, data: {} };
    },
    serverFileRead: async () => ({ success: true, text: 'motd=A Minecraft Server\nmax-players=20\n' }),
    serverFileDownload: async () => ({ success: true }),
    serverFilePick: async () => ({ success: true, names: [] }),
    serverFileUpload: async () => ({ success: true }),
    scanServerOrphanConfigs: async () => ({ success: true, orphans: [], unchecked: [] }),
    serverIconGet: async () => ({ success: true, dataUrl: '' }),
    serverIconSet: async () => ({ success: true }),
    exportServerConfigs: async () => { await wait(600); return { success: true, count: 182, failed: [] }; },

    // Steuerung, Skins, Server und Instanzen verwalten, Update und Steam
    getKeybinds: async () => ({ success: true, controller: demoController(), icons: {}, bindings: [
      { id: 'key.jump', name: 'Springen', key: 'key.keyboard.space', group: 'Bewegung', context: 'game' },
      { id: 'key.inventory', name: 'Inventar öffnen', key: 'key.keyboard.e', group: 'Inventar', context: 'game' },
      { id: 'key.waystones.open', name: 'Wegsteine öffnen', key: 'key.keyboard.g', group: 'Waystones', context: 'game' }
    ] }),
    setKeybind: async () => ({ success: true }),
    getControlPresets: async () => ({ success: true, controls: {} }),
    setControlPresets: async () => ({ success: true, controls: {} }),
    listCustomSkins: async () => [],
    getSkinHistory: async () => [],
    getCurrentSkin: async () => ({ success: false }),
    selectSkinFile: async () => null,
    createInstance: async () => ({ success: true }),
    updateInstance: async () => ({ success: true }),
    removeInstance: async () => ({ success: true }),
    addServer: async () => ({ success: true }),
    updateServer: async () => ({ success: true }),
    removeServer: async () => ({ success: true }),
    resetServer: async () => ({ success: true }),
    readBanner: async () => '',
    pickServerBanner: async () => ({ success: false, canceled: true }),
    pickServerFile: async () => ({ success: false, canceled: true }),
    exportServer: async () => ({ success: true, filePath: 'Demo.dpmcserver' }),
    exportGuides: async () => ({ success: true, count: 1, filePath: 'anleitungen.json' }),
    importGuides: async () => ({ success: false, canceled: true }),
    getMinecraftVersions: async () => ({ success: true, releases: ['1.21.4', '1.21.1'], latest: '1.21.4' }),
    getSteamInfo: async () => ({ supported: true, steamFound: true, added: false }),
    addToSteam: async () => ({ success: true }),
    checkForUpdate: async () => ({ currentVersion: '0.2.3', latestVersion: '0.2.4', hasUpdate: true }),
    downloadAndInstallUpdate: async () => ({ success: true }),

    getChatMapAvailability: async () => ({ chat: true, map: true }),
    listServers: async () => { await wait(120); return { servers, activeServerId, adminServer: null, installedModpacks: { s1: '2.4.0', s2: null } }; },
    setActiveServer: async (id) => { activeServerId = id; bus('servers-changed').emit(null); return { success: true }; },
    checkServerStatus: async (address) => { await wait(300); return status[address] || { success: false, online: false, players: null }; },
    onServersChanged: on('servers-changed'),
    listInstances: async () => { await wait(120); return { instances }; },
    launchInstance: async (id) => { simulateLaunch(instances.find(i => i.id === id)?.name || 'Instanz'); return { success: true, started: true }; },
    onInstancesChanged: on('instances-changed'),
    fetchPublishedModpack: async () => ({ manifest }),

    setModsTarget: async (next) => { target = next?.kind === 'instance' ? next.id : 'server'; return { success: true }; },
    async getInstalledItems(category) {
      const rows = files[target]?.[category] || [];
      await iconsFor(rows.map(r => r[0]));
      return rows.map(([slug, filename]) => {
        const p = iconCache.get(slug);
        return { filename, name: p?.title || filename, description: p?.description || null, version: null, icon: p?.icon_url || null, enabled: !filename.endsWith('.disabled'), size: 0, isDirectory: false };
      });
    },
    async toggleMod(filename) {
      const row = files[target].mods.find(r => r[1] === filename);
      if (!row) return { success: false, error: 'Datei nicht gefunden' };
      row[1] = filename.endsWith('.disabled') ? filename.slice(0, -9) : `${filename}.disabled`;
      return { success: true, newFilename: row[1] };
    },
    async deleteItem(category, filename) {
      const rows = files[target][category];
      const i = rows.findIndex(r => r[1] === filename);
      if (i < 0) return { success: false, error: 'Datei nicht gefunden' };
      rows.splice(i, 1);
      return { success: true };
    },
    async downloadModrinthFile({ filename, category, project }) {
      await wait(800);
      files[target][category].push([project?.slug || filename, filename]);
      if (project) iconCache.set(project.slug, project);
      return { success: true };
    },
    checkItemUpdates: async () => ({ success: true, updates: {} }),
    applyItemUpdate: async () => ({ success: true }),
    getLastUpdates: async () => ({ success: true, entries: [] }),
    revertLastUpdates: async () => ({ success: true, restored: [], failed: [] }),
    // resolve-installed-project: { success, projectId } (im Launcher über den Datei-Hash bei Modrinth)
    async resolveInstalledProject(category, filename) {
      const row = (files[target]?.[category] || []).find(r => r[1] === filename);
      return row ? { success: true, projectId: row[0] } : { success: false, error: 'Diese Datei ist auf Modrinth nicht bekannt.' };
    },
    onSyncProgress: on('sync-progress'),

    getGameStatus: async () => gameStatus,
    killGame: async () => { clearInterval(timer); log('[Launcher] Minecraft wurde beendet'); setStatus({ status: 'idle', message: '', percent: 0 }); return { success: true }; },
    resetGameStatus: async () => gameStatus,
    onGameStatus: on('game-status'),
    onGameLog: on('game-log'),

    getGuides: async () => ({ success: true, guides }),
    getGuideKeys: async () => ({
      success: true,
      bindings: [
        { id: 'key.jump', key: 'key.keyboard.space', name: 'Springen', group: 'Minecraft' },
        { id: 'key.inventory', key: 'key.keyboard.e', name: 'Inventar öffnen/schließen', group: 'Minecraft' }
      ],
      controller: demoController()
    }),

    // Server-Admin
    saveGuides: async (next) => { guides.splice(0, guides.length, ...next); return { success: true }; },
    publishGuides: async () => { await wait(800); return { success: true }; },
    async serverConsoleConnect() {
      bus('server-console-status').emit({ connected: true, state: 'authenticating' });
      await wait(400);
      bus('server-console-status').emit({ connected: true, state: 'ready' });
      ['[Server thread/INFO]: Done (4.2s)! For help, type "help"', '[Server thread/INFO]: Mia joined the game'].forEach(l => bus('server-console-line').emit(l));
      return { success: true };
    },
    serverConsoleDisconnect: async () => { bus('server-console-status').emit({ connected: false }); return { success: true }; },
    async serverConsoleSend({ command }) {
      bus('server-console-line').emit(`> ${command}`);
      bus('server-console-line').emit('[Server thread/INFO]: There are 4 of a max of 20 players online');
      return { success: true };
    },
    onServerConsoleLine: on('server-console-line'),
    onServerConsoleStatus: on('server-console-status'),
    onAdminServerChanged: on('admin-server-changed'),
    onModpackDraftUpdated: on('modpack-draft-updated'),
    getKeybinds: async () => ({ success: true, bindings: [
      { id: 'key.forward', key: 'key.keyboard.w', name: 'Vorwärts', group: 'Minecraft' }, { id: 'key.use', key: 'key.mouse.right', name: 'Benutzen', group: 'Minecraft' },
      { id: 'key.sneak', key: 'key.keyboard.left.shift', name: 'Schleichen', group: 'Minecraft' }, { id: 'key.create.toolmenu', key: 'key.keyboard.left.alt', name: 'Werkzeugmenü', group: 'Create' },
      { id: 'key.create.toolbelt', key: 'key.keyboard.left.alt', name: 'Werkzeuggürtel', group: 'Create' }, { id: 'key.zoom', key: 'key.keyboard.c', name: 'Zoom', group: 'Zoomify' } ], controller: demoController(), icons: {} }),
    setKeybind: async () => ({ success: true }),
    setControllerBind: async () => ({ success: true, changed: [] }),
    setControllerLayout: async () => ({ success: true }),
    setControllerRadial: async () => ({ success: true }),
    getControlPresets: async () => ({ success: true, controls: {} }),
    setControlPresets: async (area, changes) => ({ success: true, controls: withPresets({}, area, changes) }),
    uploadControlPresets: async () => ({ success: true, count: 0, controls: {} }),
    localFiles: async ({ op, dir }) => (op === 'list'
      ? { success: true, entries: dir ? [{ name: 'iris.properties', is_file: true, size: 900 }] : [{ name: 'config', is_file: false }, { name: 'mods', is_file: false }, { name: 'Papierkorb', is_file: false }, { name: 'options.txt', is_file: true, size: 4200, modified_at: new Date().toISOString() }] }
      : { success: true, text: 'demo=true' }),
    localFilesPick: async () => ({ success: true, names: [] }),
    localFilesUpload: async () => ({ success: true }),
    localFilesDownload: async () => ({ success: true }),
    getGraphics: async () => ({ success: true, reset: 3, packs: { available: ['file/FreshAnimations_v1.11.2_26.1+.zip', 'file/Fusion Connected Blocks v1.1.0 for Minecraft 1.20-26.2.zip', 'punchy:punchy'], current: ['file/FreshAnimations_v1.11.2_26.1+.zip'] }, waiting: ['Fernsicht (Voxy)'], presets: [{ id: 'dreamplaza-default.json', name: 'dreamPlaza Default', description: '', icon: '', iconPreview: '', server: true, packs: ['file/a.zip', 'file/b.zip'], missing: [], active: false }], groups: [{ id: 'iris', title: 'Shader (Iris)', settings: [
      { id: 'iris.enableShaders', label: 'Shader einschalten', type: 'toggle', value: false, hint: 'Stürzt das Spiel mit einem Shader ab, schalte ihn hier aus.' },
      { id: 'iris.shaderPack', label: 'Shaderpaket', type: 'select', value: 'photon_v1.4.zip', options: [['photon_v1.4.zip', 'photon_v1.4'], ['ComplementaryReimagined_r5.10.zip', 'ComplementaryReimagined_r5.10']] },
      { id: 'vanilla.maxFps', label: 'Maximale Bildrate', type: 'range', value: 260, min: 10, max: 260, step: 10, unit: 'FPS', maxLabel: 'Unbegrenzt' }] }] }),
    getShaderOptions: async () => ({ success: true, state: 'none', message: 'Es ist kein Shaderpaket gewählt.' }),
    setShaderOptions: async () => ({ success: true }),
    setGraphics: async () => ({ success: true }),
    activatePreset: async () => ({ success: true }),
    publishPreset: async () => ({ success: true, relPath: 'dppresets/presets/demo.json' }),
    getPublishedGraphics: async () => ({ success: true, tabs: {} }),
    publishGraphics: async (tab, mode) => ({ success: true, tabs: mode === 'off' ? {} : { [tab]: { values: {}, mode, stamp: new Date().toISOString() } } }),
    resetGraphics: async () => ({ success: true, count: 3 }),
    savePreset: async () => ({ success: true, id: 'demo.json' }),
    deletePreset: async () => ({ success: true }),
    listGraphicsPresets: async () => ({ success: true, own: [], server: [{ id: 'gp-demo', name: 'Standard', values: {} }], admin: [], published: null, applied: { source: 'server', id: 'gp-demo' }, pending: [], defaultId: 'gp-demo', publishedDefaultId: null }),
    editGraphicsPreset: async () => ({ success: true }),
    applyGraphicsPreset: async () => ({ success: true, count: 2, pending: 1 }),
    publishGraphicsPresets: async () => ({ success: true, count: 1 }),
    getAvailableModpackConfigs: async () => ({ success: true, configs: Object.keys(configStore).map(p => ({ relPath: p.replace(/^config\//, ''), name: p.split('/').pop(), size: 1000, isPersonal: p.includes('sodium'), hasSecret: false, isRecommended: false, category: 'config' })) }),
    scanOrphanConfigs: async () => { await wait(900); return { success: true, orphans: [{ name: 'litematica', isDir: true }, { name: 'malilib.json', isDir: false }, { name: 'smoothboot.json', isDir: false }] }; },
    getConfigOwners: async () => ({ success: true, owners: { 'sodium-options.json': 'Sodium', 'iris.properties': 'Iris' }, files: { 'sodium-options.json': 'sodium.jar' }, icons: { 'sodium.jar': "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Crect width='16' height='16' fill='%2322c55e'/%3E%3Crect x='4' y='4' width='8' height='8' fill='%2315803d'/%3E%3C/svg%3E" } }),
    deleteOrphanConfigs: async (names) => ({ success: true, deleted: names.length }),
    // Screenshots (Demo): Farbverläufe als Bilder, verteilt auf Server und Instanz
    async listScreenshots() {
      await wait(150);
      return { success: true, owners: shotOwners.map(o => ({ ...o, count: shotStore.filter(x => x.ownerKey === o.key).length })), items: [...shotStore] };
    },
    async deleteScreenshots(ids) {
      for (const id of ids) { const i = shotStore.findIndex(x => x.id === id); if (i >= 0) shotStore.splice(i, 1); }
      return { success: true, deleted: ids.length };
    },
    onScreenshotsChanged: on('screenshots-changed'),
    // KI-Assistent (Demo): feste Antwort mit einem Vorschlag
    aiGetConfig: async () => ({ hasKey: true, model: 'gemini-demo-flash' }),
    aiListModels: async () => ({ success: true, model: 'gemini-demo-flash', models: [{ id: 'gemini-demo-flash', name: 'Gemini Demo Flash' }] }),
    async aiConfigAssist({ target }) {
      bus('ai-progress').emit({ stage: 'files', files: [] });
      await wait(700);
      bus('ai-progress').emit({ stage: 'settings', files: ['config/sodium-options.json'] });
      await wait(700);
      return { success: true, model: 'gemini-demo-flash', reply: 'Sodium filtert Texturen gerade mit „NEAREST“. Für weichere Texturen stell die Filterung auf „LINEAR“.', suggestions: [
        { side: 'client', file: 'config/sodium-options.json', id: 'quality / pixel_filtering_mode', key: 'pixel_filtering_mode', valType: 'string', current: 'NEAREST', value: 'LINEAR', reason: 'Glättet Texturen beim Verkleinern' }
      ] };
    },
    aiLogSources: async () => ({ success: true, sources: [{ key: 'server:demo', name: 'Demo-Server', modified: Date.now() - 600000 }, { key: 'instance:demo', name: 'Kindergarten', modified: Date.now() - 86400000 }, { key: 'test', name: 'Modpack (Lokal testen)', modified: Date.now() - 3600000 }, { key: 'hosting', name: 'Hosting-Server', modified: 0 }] }),
    async aiLogAssist() {
      await wait(900);
      return { success: true, files: ['latest.log'], reply: 'Das Spiel ist beim Laden abgestürzt, weil eine Mod eine Bibliothek braucht, die fehlt.', culprits: ['beispielmod-1.0.jar'], steps: ['Installiere die fehlende Bibliothek.', 'Starte das Spiel neu.'], evidence: ['[main/ERROR]: Mod beispielmod requires examplelib, which is missing!'] };
    },
    async aiGuideWrite() {
      await wait(900);
      return { success: true, usedModrinth: false, note: 'Ergänze noch, welche Taste das Menü öffnet.', markdown: '## Erste Schritte\n\nSo fängst du an:\n\n1. Baue eine Werkbank.\n2. Öffne das Menü.\n\n> Tipp: Sichere deine Sachen in einer Kiste.' };
    },
    onAiProgress: on('ai-progress'),
    // Config-Editor: Liste, Lesen, Speichern, Löschen wie local-config-*
    getLocalConfigFiles: async () => ({ success: true, files: Object.keys(configStore).map(p => ({ name: p.split('/').pop(), path: p, size: configStore[p].length, modified: Date.now(), category: 'Allgemeine Mod-Configs' })) }),
    readLocalConfigFile: async (p) => (p in configStore ? { success: true, content: configStore[p], path: p } : { success: false, error: 'Datei nicht gefunden' }),
    saveLocalConfigFile: async (p, content) => { configStore[p] = content; return { success: true }; },
    deleteLocalConfigFile: async (p) => { delete configStore[p]; return { success: true }; },
    // Entwurf für den Server-Admin (Demo): eine Kopie der veröffentlichten Liste
    fetchPublishedModpackAdmin: async () => ({ success: true, manifest }),
    getModpackDraft: async () => (draftStore ||= { ...manifest, mods: manifest.mods.map(m => ({ ...m, versionId: 'demo', downloadUrl: 'https://cdn.modrinth.com/demo.jar', sha1: 'demo' })) }),
    saveModpackDraft: async (next) => { draftStore = next; return { success: true }; },
    onModpackServerLog: on('modpack-server-log'),
    onModpackServerProgress: on('modpack-server-progress')
  }, { get: fallback });
}
