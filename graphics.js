// Grafikeinstellungen eines Spielordners: liest und ändert nur vorhandene Werte in vorhandenen Configs.
// Es wird nie eine Datei neu angelegt, sonst bekäme ein Spieler beim ersten Start die Modpack-Config nicht mehr.
import fs from 'fs';
import os from 'os';
import path from 'path';
import { moveToLocalTrash } from './localFiles.js';
import { peekZip } from './zipPeek.js';

const toggle = (key, label, hint) => ({ key, label, hint, type: 'toggle' });
const range = (key, label, min, max, step, extra = {}) => ({ key, label, min, max, step, type: 'range', ...extra });
const select = (key, label, options, hint) => ({ key, label, options, hint, type: 'select' });

const percent = { unit: '%', read: v => Math.round(v * 100), write: v => v / 100 };
const section = (name, settings) => settings.map(s => ({ ...s, section: name }));

const VANILLA = [
  ...section('Anzeige', [
    range('maxFps', 'Maximale Bildrate', 10, 260, 10, { unit: 'FPS', maxLabel: 'Unbegrenzt' }),
    toggle('enableVsync', 'VSync', 'Begrenzt die Bildrate auf die des Bildschirms.'),
    toggle('fullscreen', 'Vollbild'),
    toggle('exclusiveFullscreen', 'Exklusiver Vollbildmodus', 'Weniger Verzögerung, aber langsameres Wechseln zu anderen Fenstern.'),
    select('inactivityFpsLimit', 'Bildrate drosseln', [['"minimized"', 'Wenn minimiert'], ['"afk"', 'Wenn minimiert oder abwesend']]),
    select('guiScale', 'Größe der Oberfläche', [['0', 'Automatisch'], ['1', '1'], ['2', '2'], ['3', '3'], ['4', '4']]),
    // options.txt speichert -1 bis 1, im Spiel sind das 30 bis 110 Grad
    range('fov', 'Sichtfeld', 30, 110, 1, { unit: 'Grad', read: v => Math.round(70 + 40 * v), write: v => (v - 70) / 40 }),
    range('gamma', 'Helligkeit', 0, 100, 5, percent),
    range('menuBackgroundBlurriness', 'Unschärfe hinter Menüs', 0, 10, 1, { minLabel: 'Aus' })
  ]),
  ...section('Welt', [
    range('renderDistance', 'Sichtweite', 2, 32, 1, { unit: 'Chunks' }),
    range('simulationDistance', 'Simulationsweite', 5, 32, 1, { unit: 'Chunks' }),
    range('entityDistanceScaling', 'Sichtweite für Wesen', 50, 500, 25, percent),
    range('biomeBlendRadius', 'Biom-Übergänge', 0, 7, 1, { minLabel: 'Aus' }),
    select('prioritizeChunkUpdates', 'Chunk-Aktualisierung (ohne Sodium)', [['0', 'Standard'], ['1', 'Teilweise sofort'], ['2', 'Sofort']]),
    range('chunkSectionFadeInTime', 'Chunks einblenden', 0, 2, 0.05, { unit: 's', minLabel: 'Aus' })
  ]),
  ...section('Qualität', [
    toggle('ao', 'Weiches Licht'),
    select('textureFiltering', 'Texturfilter', [['0', 'Aus'], ['1', 'RGSS'], ['2', 'Anisotrop']]),
    select('maxAnisotropyBit', 'Anisotrope Stufe', [['1', '2x'], ['2', '4x'], ['3', '8x']], 'Gilt nur beim Texturfilter „Anisotrop“.'),
    range('mipmapLevels', 'Mipmap-Stufen', 0, 4, 1, { minLabel: 'Aus' }),
    toggle('cutoutLeaves', 'Durchsichtige Blätter'),
    toggle('improvedTransparency', 'Verbesserte Transparenz', 'Kostet Leistung und verträgt sich nicht mit jedem Shader.'),
    select('renderClouds', 'Wolken', [['"true"', 'Schön'], ['"fast"', 'Schnell'], ['"false"', 'Aus']]),
    range('cloudRange', 'Wolkenweite', 2, 128, 2, { unit: 'Chunks' }),
    range('weatherRadius', 'Wetterweite', 3, 10, 1, { unit: 'Blöcke' }),
    select('particles', 'Partikel', [['0', 'Alle'], ['1', 'Weniger'], ['2', 'Minimal']]),
    toggle('entityShadows', 'Schatten unter Wesen'),
    toggle('vignette', 'Vignette (dunkle Bildränder)')
  ]),
  ...section('Effekte', [
    toggle('bobView', 'Gehwackeln'),
    range('fovEffectScale', 'Sichtfeld-Effekte', 0, 100, 5, { ...percent, minLabel: 'Aus' }),
    range('screenEffectScale', 'Verzerrungseffekte', 0, 100, 5, { ...percent, minLabel: 'Aus' }),
    range('darknessEffectScale', 'Pulsieren der Dunkelheit', 0, 100, 5, { ...percent, minLabel: 'Aus' }),
    range('glintSpeed', 'Verzauberungsschimmer: Tempo', 0, 100, 5, percent),
    range('glintStrength', 'Verzauberungsschimmer: Stärke', 0, 100, 5, percent),
    toggle('showAutosaveIndicator', 'Speicher-Symbol anzeigen')
  ])
];

function shaderPacks(dir) {
  try {
    return fs.readdirSync(path.join(dir, 'shaderpacks'), { withFileTypes: true })
      .filter(e => e.isDirectory() || /\.zip$/i.test(e.name)).map(e => [e.name, e.name.replace(/\.zip$/i, '')]);
  } catch { return []; }
}

// Gilt nicht, solange der Shader an ist (die Mods selbst schalten das dann ab)
const withShader = (text) => ({ offWhen: { id: 'iris.enableShaders', value: true, text } });
const NO_DYNAMIC = withShader('Mit eingeschaltetem Shader aus, weil es sonst ruckelt.');
const off = (settings, extra) => settings.map(s => ({ ...s, ...extra }));

// mod: Anfang des Dateinamens der Mod. Ohne passende, aktive Mod gibt es die Gruppe nicht.
// tab: mehrere Gruppen teilen sich einen Reiter. insert: Wert, den die Mod erst beim Ändern in die Datei schreibt.
const groups = (dir) => [
  { id: 'iris', title: 'Shader (Iris)', mod: /^iris[-_]/i, file: 'config/iris.properties', format: 'properties',
    note: 'Die Einstellungen innerhalb eines Shaderpakets änderst du weiterhin im Spiel.', settings: [
    toggle('enableShaders', 'Shader einschalten', 'Stürzt das Spiel mit einem Shader ab, schalte ihn hier aus.'),
    select('shaderPack', 'Shaderpaket', shaderPacks(dir)),
    range('maxShadowRenderDistance', 'Schattenweite', 0, 32, 1, { unit: 'Chunks' })
  ] },
  { id: 'vanilla', title: 'Minecraft', file: 'options.txt', format: 'options', settings: VANILLA },
  { id: 'voxy', title: 'Fernsicht (Voxy)', mod: /^voxy-\d/i, file: 'config/voxy-config.json', format: 'json', settings: [
    toggle('enabled', 'Voxy einschalten'),
    toggle('enable_rendering', 'Ferne Landschaft anzeigen'),
    // In der Datei stehen Abschnitte zu je 32 Chunks, im Spiel Chunks
    range('section_render_distance', 'Weite der Fernsicht', 32, 2048, 32, { unit: 'Chunks', read: v => Math.round(v * 32), write: v => v / 32, hint: 'Höher sieht weiter und kostet mehr Leistung.' }),
    range('sub_division_size', 'Detailgrenze', 28, 256, 1, { unit: 'Pixel', read: v => Math.round(v), hint: 'Kleiner sieht in der Ferne schärfer aus und kostet mehr Leistung.' }),
    { ...select('fog_mode', 'Nebel in der Ferne', [['"FOG_AND_FADE"', 'Nebel und Ausblenden'], ['"FOG"', 'Nur Nebel'], ['"FADE"', 'Nur Ausblenden'], ['"OFF"', 'Aus']]), insert: '"FOG_AND_FADE"' },
    { ...select('ssao_mode', 'Umgebungsschatten', [['"AUTO"', 'Automatisch'], ['"BASIC"', 'Einfach'], ['"BETTER"', 'Besser'], ['"BEST"', 'Am besten']]), insert: '"AUTO"', ...withShader('Mit eingeschaltetem Shader übernimmt das der Shader.') },
    range('service_threads', 'Rechen-Threads', 1, Math.max(2, os.cpus().length), 1),
    toggle('dont_use_sodium_builder_threads', 'Sodium-Threads nicht mitbenutzen', 'Ausgeschaltet ruckelt es bei schneller Bewegung meist weniger.'),
    toggle('ingest_enabled', 'Erkundete Gegend speichern', 'Ohne das entsteht keine neue ferne Landschaft.')
  ] },
  { id: 'vss', tab: 'voxy', title: 'Fernsicht vom Server', mod: /^(voxy-server-side|lod-?server)/i, file: 'config/vss-client-config.yaml', format: 'yaml', settings: [
    toggle('receive', 'Ferne Landschaft vom Server laden'),
    range('distance_chunks', 'Ladeweite vom Server', 0, 2048, 32, { unit: 'Chunks', minLabel: 'Vorgabe des Servers', hint: 'Mehr als der Server erlaubt, gibt es nicht.' })
  ] },
  { id: 'voxygen', tab: 'voxy', title: 'Vorberechnung in eigenen Welten (Voxygen)', mod: /^voxy(world)?gen/i, file: 'config/voxyworldgenv3.json', format: 'json',
    note: 'Wirkt nur, wenn du die Welt selbst hostest, also nicht auf dem Server.', settings: [
    toggle('enabled', 'Landschaft vorberechnen'),
    range('radius', 'Radius', 16, 512, 4, { unit: 'Chunks' }),
    range('threads', 'Rechen-Threads', 0, os.cpus().length, 1, { minLabel: 'Automatisch' }),
    toggle('horizonEnabled', 'Ferngelände jenseits des Radius'),
    range('detailDistance', 'Breite des Detailrings', 0, 1024, 32, { unit: 'Chunks', minLabel: 'Aus', hint: 'Ein breiter Ring braucht lange und mehrere GB Speicherplatz.' }),
    range('horizonDistanceK', 'Horizontentfernung', 0, 100, 1, { unit: 'Tsd. Blöcke' }),
    range('horizonDetail', 'Horizontdetail', 50, 200, 10, { unit: '%' })
  ] },
  { id: 'renderscale', title: 'Renderauflösung (Render Scale)', mod: /^renderscale/i, file: 'config/renderscale.json5', format: 'json', settings: [
    ...section('Auflösung', [
      range('scale', 'Auflösung', 25, 200, 5, { ...percent, hint: 'Anteil der Fenstergröße.' }),
      range('irisScale', 'Auflösung mit Shader', 0, 200, 5, { unit: '%', minLabel: 'Wie ohne Shader', read: v => v < 0 ? 0 : Math.round(v * 100), write: v => v === 0 ? -1 : v / 100, hint: 'Ersetzt die Auflösung, solange ein Shader läuft.' })
    ]),
    ...section('Automatische Anpassung', off([
      range('targetFrameRate', 'Ziel-Bildrate', 0, 240, 10, { unit: 'FPS', minLabel: 'Aus', hint: 'Senkt die Auflösung von selbst. Bleibe unter der maximalen Bildrate.' }),
      select('aggressionLevel', 'Tempo der Anpassung', [['"CALM"', 'Ruhig'], ['"NORMAL"', 'Normal'], ['"AGGRESSIVE"', 'Schnell'], ['"EXTREME"', 'Sehr schnell']], 'Die Auflösung ändert sich nur, wenn sich die Kamera bewegt.'),
      range('minimumScale', 'Kleinste Auflösung', 10, 100, 5, percent)
    ], NO_DYNAMIC)),
    ...section('Bildqualität', [
      toggle('fsr', 'FSR-Hochskalierung', 'Wirkt nur bis 100 %. Je nach Grafikkarte besser oder schlechter.'),
      select('downscaleFilter', 'Filter', [['"AUTO"', 'Automatisch'], ['"BILINEAR"', 'Bilinear'], ['"RGSS"', 'Gedrehtes Raster'], ['"SGSS"', 'Verstreutes Raster']]),
      toggle('forceBilinear', 'Bilinear erzwingen', 'Gilt unter 100 %.'),
      select('sharpeningMode', 'Nachschärfen', [['"OFF"', 'Aus'], ['"RCAS"', 'RCAS'], ['"RCAS_DENOISE"', 'RCAS, ohne Rauschen']]),
      range('sharpeningStrength', 'Stärke des Nachschärfens', 0, 100, 5, { unit: '%' })
    ])
  ] },
  { id: 'sodium', title: 'Leistung (Sodium)', mod: /^sodium-(fabric|neoforge|\d)/i, file: 'config/sodium-options.json', format: 'json',
    note: 'Sichtweite, Wolken, Blätter und Co. aus dem Sodium-Menü sind Minecraft-Werte und stehen im Reiter Minecraft.', settings: [
    ...section('Leistung', [
      range('chunk_builder_threads', 'Threads für den Weltaufbau', 0, os.cpus().length, 1, { minLabel: 'Automatisch' }),
      select('chunk_build_defer_mode', 'Chunk-Aktualisierung', [['"ALWAYS"', 'Verzögert (schnellste)'], ['"ONE_FRAME"', 'Bald'], ['"ZERO_FRAMES"', 'Sofort']]),
      toggle('animate_only_visible_textures', 'Nur sichtbare Texturen animieren'),
      toggle('use_entity_culling', 'Verdeckte Wesen nicht zeichnen'),
      toggle('use_fog_occlusion', 'Hinter Nebel nichts zeichnen'),
      toggle('use_block_face_culling', 'Verdeckte Blockseiten nicht zeichnen', 'Ausschalten, wenn ein Resourcepack Löcher in Blöcken zeigt.'),
      toggle('use_no_error_g_l_context', 'OpenGL ohne Fehlerprüfung', 'Etwas schneller. Zum Suchen von Abstürzen ausschalten.')
    ]),
    ...section('Darstellung', [
      select('quad_splitting_mode', 'Durchsichtige Blöcke sortieren', [['"OFF"', 'Einfach'], ['"SAFE"', 'Sicher'], ['"UNLIMITED"', 'Unbegrenzt']]),
      select('pixel_filtering_mode', 'Pixelkanten', [['"NEAREST"', 'Scharf'], ['"LINEAR"', 'Weich']]),
      toggle('hidden_fluid_culling', 'Verdeckte Flüssigkeiten stärker aussortieren'),
      toggle('improved_fluid_shaping', 'Alternative Form für Flüssigkeiten'),
      toggle('use_closest_point_entity_sort', 'Genauere Sortierung bei Wesen')
    ])
  ] },
  { id: 'lambdynlights', title: 'Dynamisches Licht', mod: /^lambdynamiclights/i, file: 'config/lambdynlights.toml', format: 'toml', settings: [
    select('mode', 'Qualität', [['"off"', 'Aus'], ['"fast"', 'Schnell'], ['"fancy"', 'Schön']]),
    toggle('self', 'Eigenes Licht in der Hand'),
    toggle('entities', 'Wesen und Gegenstände leuchten'),
    select('creeper', 'Leuchten von Creepern', [['"off"', 'Aus'], ['"simple"', 'Einfach'], ['"fancy"', 'Schön']]),
    select('tnt', 'Leuchten von TNT', [['"off"', 'Aus'], ['"simple"', 'Einfach'], ['"fancy"', 'Schön']]),
    toggle('water_sensitive_check', 'Unter Wasser erlischt Feuerlicht'),
    toggle('beam', 'Licht von Leuchtfeuer-Strahlen')
  ] }
];

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Genau die eine Stelle mit dem Wert, alles andere in der Datei bleibt unangetastet
const PATTERNS = {
  options: key => new RegExp(`^(${escape(key)}:)([^\\r\\n]*)`, 'm'),
  properties: key => new RegExp(`^(${escape(key)}=)([^\\r\\n]*)`, 'm'),
  toml: key => new RegExp(`^([ \\t]*${escape(key)}[ \\t]*=[ \\t]*)([^\\r\\n]*)`, 'm'),
  yaml: key => new RegExp(`^([ \\t]*${escape(key)}:[ \\t]+)([^#\\r\\n]*[^#\\s])`, 'm'),
  json: key => new RegExp(`("${escape(key)}"[ \\t]*:[ \\t]*)("(?:[^"\\\\]|\\\\.)*"|[^,}\\s]+)`)
};

function toValue(setting, raw) {
  if (setting.type === 'toggle') return raw === 'true' ? true : raw === 'false' ? false : null;
  if (setting.type === 'select') return raw;
  const number = Number(raw);
  if (raw === '' || !Number.isFinite(number)) return null;
  return setting.read ? setting.read(number) : number;
}

function toRaw(setting, value) {
  if (setting.type === 'toggle') return String(Boolean(value));
  if (setting.type === 'select') {
    if (!setting.options.some(([id]) => id === value)) throw new Error(`Ungültiger Wert für ${setting.label}.`);
    return value;
  }
  const number = Number(value);
  if (!Number.isFinite(number) || number < setting.min || number > setting.max) throw new Error(`${setting.label}: erlaubt sind ${setting.min} bis ${setting.max}.`);
  return String(setting.write ? Math.round(setting.write(number) * 10000) / 10000 : number);
}

function activeJars(dir) {
  try { return fs.readdirSync(path.join(dir, 'mods')).filter(n => /\.jar$/i.test(n)); } catch { return []; }
}

// ─── Resourcepack-Presets der Mod dPPresets (optional, ohne die Mod gibt es nichts davon) ───
// Die Mod merkt sich kein "aktives" Preset: Aktiv ist, was in options.txt unter resourcePacks steht.
// Dort stehen die Packs von unten nach oben, im Preset von oben nach unten.
function readList(text, key) {
  const match = text.match(PATTERNS.options(key));
  try { const list = JSON.parse(match[2]); return Array.isArray(list) ? list : []; } catch { return []; }
}

// Alle Datei-Packs werden ersetzt, Vanilla und Packs von Mods bleiben, wo sie sind
export function presetSelection(current, packs) {
  const kept = current.filter(id => !id.startsWith('file/') && !packs.includes(id));
  return [...kept, ...[...packs].reverse()];
}

const presetFolder = (dir) => path.join(dir, 'config', 'dppresets', 'presets');
const hasPresetMod = (dir) => activeJars(dir).some(n => /^dppresets/i.test(n));

function currentPacks(dir) {
  try { return readList(fs.readFileSync(path.join(dir, 'options.txt'), 'utf8'), 'resourcePacks'); } catch { return []; }
}

export function readPresets(dir) {
  if (!hasPresetMod(dir)) return null;
  let names = [];
  try { names = fs.readdirSync(presetFolder(dir)).filter(n => /\.json$/i.test(n)); } catch { /* noch kein Preset */ }
  const current = currentPacks(dir);
  return names.flatMap(file => {
    try {
      const data = JSON.parse(fs.readFileSync(path.join(presetFolder(dir), file), 'utf8'));
      const packs = (Array.isArray(data.packs) ? data.packs : []).filter(p => typeof p === 'string' && p);
      const missing = packs.filter(p => p.startsWith('file/') && !fs.existsSync(path.join(dir, 'resourcepacks', path.basename(p.slice(5)))));
      const active = packs.length > 0 && current.length > 0 && JSON.stringify(presetSelection(current, packs)) === JSON.stringify(current);
      return [{
        id: file, name: String(data.name || file.replace(/\.json$/i, '')), description: String(data.description || ''),
        icon: typeof data.icon === 'string' && data.icon.startsWith(ICON_PREFIX) ? data.icon : '',
        server: Boolean(data.serverPreset), order: Number(data.order) || 0, packs, missing: missing.map(p => p.slice(5)), active
      }];
    } catch { return []; }
  }).sort((a, b) => (b.server - a.server) || (a.order - b.order) || a.name.localeCompare(b.name));
}

// Vorschaubild eines Packs (pack.png). Gemerkt je Datei, damit nicht bei jedem Öffnen neu gelesen wird.
const iconCache = new Map();
function pngFrom(file, inner) {
  try {
    const stat = fs.statSync(file);
    const key = `${file}|${inner}|${stat.mtimeMs}`;
    if (!iconCache.has(key)) {
      const data = stat.isDirectory() ? fs.readFileSync(path.join(file, inner)) : peekZip(file, [inner])?.[inner];
      // Sehr große Bilder weglassen, sie müssten auch ans Handy
      iconCache.set(key, data && data.length < 600000 ? ICON_PREFIX + data.toString('base64') : '');
    }
    return iconCache.get(key);
  } catch { return ''; }
}

function packIcon(dir, id) {
  if (id.startsWith('file/')) return pngFrom(path.join(dir, 'resourcepacks', path.basename(id.slice(5))), 'pack.png');
  // Pack aus einer Mod ("mod:name"): liegt in deren JAR
  const [mod, name] = id.split(':');
  if (!name || !/^[\w-]+$/.test(mod) || !/^[\w/-]+$/.test(name)) return '';
  const jar = activeJars(dir).find(n => n.toLowerCase().startsWith(mod.toLowerCase()));
  if (!jar) return '';
  const file = path.join(dir, 'mods', jar);
  return pngFrom(file, `resourcepacks/${name}/pack.png`) || pngFrom(file, `assets/${mod}/icon.png`) || pngFrom(file, 'icon.png');
}

// Was sich in ein Preset legen lässt: Dateien im Ordner resourcepacks und Packs aus Mods, die schon irgendwo vorkommen
export function packChoices(dir) {
  if (!hasPresetMod(dir)) return null;
  let files = [];
  try {
    files = fs.readdirSync(path.join(dir, 'resourcepacks'), { withFileTypes: true })
      .filter(e => e.isDirectory() ? fs.existsSync(path.join(dir, 'resourcepacks', e.name, 'pack.mcmeta')) : /\.zip$/i.test(e.name))
      .map(e => `file/${e.name}`);
  } catch { /* noch keine Packs */ }
  const current = currentPacks(dir);
  const fromMods = [...current, ...(readPresets(dir) || []).flatMap(p => p.packs)].filter(id => !id.startsWith('file/') && id !== 'vanilla');
  const all = [...new Set([...files, ...fromMods, ...current.filter(id => id !== 'vanilla'), ...(readPresets(dir) || []).flatMap(p => p.packs)])];
  return {
    icons: Object.fromEntries(all.map(id => [id, packIcon(dir, id)]).filter(([, icon]) => icon)),
    available: [...new Set([...files, ...fromMods])].sort((a, b) => a.localeCompare(b)),
    // Von oben nach unten, so wie ein Preset sie speichert
    current: current.filter(id => id.startsWith('file/')).reverse()
  };
}

const ICON_PREFIX = 'data:image/png;base64,';
const presetFile = (dir, id) => {
  if (typeof id !== 'string' || id !== path.basename(id) || !/\.json$/i.test(id)) throw new Error('Dieses Preset gibt es hier nicht.');
  return path.join(presetFolder(dir), id);
};

// Gleiches Format wie die Mod. Felder, die der Launcher nicht kennt, bleiben erhalten.
export function savePreset(dir, preset, { server = false } = {}) {
  if (!hasPresetMod(dir)) throw new Error('Dafür muss die Mod dPPresets installiert sein.');
  const name = String(preset?.name || '').trim().slice(0, 60);
  if (!name) throw new Error('Gib dem Preset einen Namen.');
  const packs = [...new Set((Array.isArray(preset.packs) ? preset.packs : []).filter(p => typeof p === 'string' && p.trim()))];
  if (!packs.length) throw new Error('Das Preset braucht mindestens ein Pack.');
  const icon = typeof preset.icon === 'string' && preset.icon.startsWith(ICON_PREFIX) && preset.icon.length < 300000 ? preset.icon : '';
  fs.mkdirSync(presetFolder(dir), { recursive: true });
  let id = preset.id;
  let data = { serverPreset: server, order: 0 };
  if (id) {
    data = JSON.parse(fs.readFileSync(presetFile(dir, id), 'utf8'));
  } else {
    const slug = name.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'preset';
    id = `${slug}.json`;
    for (let n = 2; fs.existsSync(presetFile(dir, id)); n++) id = `${slug}-${n}.json`;
  }
  Object.assign(data, { name, description: String(preset.description || '').trim().slice(0, 200), icon, packs });
  fs.writeFileSync(presetFile(dir, id), JSON.stringify(data, null, 2));
  return id;
}

export function deletePreset(dir, id) {
  const file = presetFile(dir, id);
  if (!fs.existsSync(file)) throw new Error('Dieses Preset gibt es hier nicht.');
  moveToLocalTrash(dir, [`config/dppresets/presets/${id}`]);
}

// Ändert nur die Zeilen mit den Resourcepacks. false: es gibt noch keine options.txt.
export function applyPackSelection(dir, packs, incompatible = []) {
  const file = path.join(dir, 'options.txt');
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { return false; }
  if (!PATTERNS.options('resourcePacks').test(text)) return false;
  const backup = `${file}.dp-backup`;
  if (!fs.existsSync(backup)) fs.writeFileSync(backup, text);
  const put = (key, list) => { text = text.replace(PATTERNS.options(key), (_all, head) => head + JSON.stringify(list)); };
  put('resourcePacks', presetSelection(readList(text, 'resourcePacks'), packs));
  // Packs für andere Versionen lädt Minecraft nur, wenn sie hier bestätigt sind
  const confirmed = incompatible.filter(p => packs.includes(p));
  if (confirmed.length) put('incompatibleResourcePacks', [...new Set([...readList(text, 'incompatibleResourcePacks'), ...confirmed])]);
  fs.writeFileSync(file, text);
  return true;
}

export function activatePreset(dir, id) {
  const preset = readPresets(dir)?.find(p => p.id === id);
  if (!preset) throw new Error('Dieses Preset gibt es hier nicht.');
  const available = preset.packs.filter(p => !preset.missing.includes(p.slice(5)));
  if (!available.length) throw new Error('Von diesem Preset ist hier kein Pack vorhanden.');
  if (!applyPackSelection(dir, available)) throw new Error('Starte das Spiel hier zuerst einmal.');
}

// Was beim Veröffentlichen für „bei allen einmal aktivieren“ mitgeht
export function presetForPlayers(dir, id) {
  const preset = readPresets(dir)?.find(p => p.id === id);
  if (!preset) throw new Error('Dieses Preset gibt es in der Testinstanz nicht.');
  let incompatible = [];
  try { incompatible = readList(fs.readFileSync(path.join(dir, 'options.txt'), 'utf8'), 'incompatibleResourcePacks').filter(p => preset.packs.includes(p)); } catch { /* keine */ }
  return {
    preset: { name: preset.name, packs: preset.packs, incompatible, stamp: new Date().toISOString() },
    relPath: `dppresets/presets/${preset.id}`,
    content: fs.readFileSync(path.join(dir, 'config', 'dppresets', 'presets', preset.id), 'utf8')
  };
}

// Beim Spielstart: jede neue Marke genau einmal anwenden
export function applyPublishedPreset(dir, preset) {
  if (!preset?.stamp || !Array.isArray(preset.packs)) return;
  const stateFile = path.join(dir, '.dp-preset-once');
  try { if (fs.readFileSync(stateFile, 'utf8') === preset.stamp) return; } catch { /* noch nie */ }
  const packs = preset.packs.filter(p => typeof p === 'string' && (!p.startsWith('file/') || fs.existsSync(path.join(dir, 'resourcepacks', path.basename(p.slice(5))))));
  if (applyPackSelection(dir, packs, Array.isArray(preset.incompatible) ? preset.incompatible : [])) fs.writeFileSync(stateFile, preset.stamp);
}

export function readGraphics(dir) {
  const jars = activeJars(dir);
  const result = [];
  const waiting = []; // Mod installiert, Config noch nicht angelegt
  for (const group of groups(dir)) {
    if (group.mod && !jars.some(n => group.mod.test(n))) continue;
    let text;
    try { text = fs.readFileSync(path.join(dir, group.file), 'utf8'); } catch { waiting.push(group.title); continue; }
    const settings = [];
    for (const { read, write, ...setting } of group.settings) {
      const match = text.match(PATTERNS[group.format](setting.key));
      if (!match && !setting.insert) continue;
      const value = toValue({ ...setting, read }, match ? match[2].trim() : setting.insert);
      if (value === null) continue;
      // Ein Wert außerhalb der Auswahl (z. B. von Hand eingetragen) bleibt wählbar
      const options = setting.options && !setting.options.some(([id]) => id === value) ? [...setting.options, [value, value.replace(/"/g, '') || 'Keins']] : setting.options;
      const id = `${group.id}.${setting.key}`;
      settings.push({ ...setting, ...(options ? { options } : {}), id, value, local: LOCAL_ONLY.has(id) });
    }
    if (settings.length) result.push({ id: group.id, file: group.file, tab: group.tab || group.id, title: group.title, note: group.note, settings });
  }
  return { groups: result, waiting, presets: readPresets(dir), packs: packChoices(dir) };
}

// Werte, die vom Modpack abweichen. Nur die hier gezeigten Grafikwerte, nie ganze Dateien.
export function modpackChanges(dir, manifest) {
  const configs = manifest?.configs || {};
  const specs = groups(dir);
  const changes = {};
  for (const group of readGraphics(dir).groups) {
    const spec = specs.find(g => g.id === group.id);
    const text = configs[spec.file] ?? configs[spec.file.replace(/^config\//, '')];
    if (typeof text !== 'string') continue;
    for (const shown of group.settings) {
      const setting = spec.settings.find(s => s.key === shown.key);
      const match = text.match(PATTERNS[spec.format](setting.key));
      if (!match) continue;
      const value = toValue(setting, match[2].trim());
      if (value === null || value === shown.value) continue;
      // Was es hier nicht gibt (z. B. ein fehlendes Shaderpaket), bleibt wie es ist
      try { toRaw({ ...setting, options: shown.options }, value); } catch { continue; }
      changes[shown.id] = value;
    }
  }
  // Ohne eigene iris.properties gilt der Standard-Shader des Modpacks
  const iris = readGraphics(dir).groups.find(g => g.id === 'iris');
  if (iris && manifest?.defaultShader && configs['iris.properties'] === undefined && configs['config/iris.properties'] === undefined) {
    const pack = iris.settings.find(s => s.key === 'shaderPack');
    const enabled = iris.settings.find(s => s.key === 'enableShaders');
    if (pack && pack.value !== manifest.defaultShader && pack.options.some(([id]) => id === manifest.defaultShader)) changes[pack.id] = manifest.defaultShader;
    if (enabled && !enabled.value) changes[enabled.id] = true;
  }
  // Einzeln gesendete Werte gehen den geteilten Dateien vor
  const sent = Object.assign({}, ...Object.values(manifest?.graphics?.tabs || {}).map(t => t.values));
  const { changes: differing, same } = usable(dir, sent);
  for (const id of same) delete changes[id];
  return Object.assign(changes, differing);
}

// ─── Nur die Werte eines Reiters an Spieler senden ───────────────────────────
// manifest.graphics = { optionsVersion, tabs: { "<reiter>": { values: { "<id>": wert }, mode, stamp } } }
// mode wie bei den Configs: 'first' nur, wo der Spieler noch keinen eigenen Wert hat. 'once' überschreibt
// beim nächsten Start genau einmal. 'always' überschreibt bei jedem Start.

// Hängt vom Rechner oder Bildschirm ab und geht deshalb nie an andere
const LOCAL_ONLY = new Set(['vanilla.fullscreen', 'vanilla.exclusiveFullscreen', 'vanilla.guiScale', 'voxy.service_threads', 'voxygen.threads', 'sodium.chunk_builder_threads']);

export function tabValues(dir, tab) {
  const settings = readGraphics(dir).groups.filter(g => g.tab === tab).flatMap(g => g.settings);
  const values = Object.fromEntries(settings.filter(s => !LOCAL_ONLY.has(s.id)).map(s => [s.id, s.value]));
  if (!Object.keys(values).length) throw new Error('In diesem Reiter gibt es nichts zu senden.');
  return values;
}

export function optionsVersion(dir) {
  try { return fs.readFileSync(path.join(dir, 'options.txt'), 'utf8').match(/^version:(\d+)/m)?.[1] || ''; } catch { return ''; }
}

// Von diesen Werten die, die sich hier setzen lassen und abweichen
function usable(dir, values) {
  const specs = groups(dir);
  const changes = {};
  const same = [];
  for (const group of readGraphics(dir).groups) {
    for (const shown of group.settings) {
      if (!(shown.id in values) || LOCAL_ONLY.has(shown.id)) continue;
      const value = values[shown.id];
      if (value === shown.value) { same.push(shown.id); continue; }
      const setting = specs.find(g => g.id === group.id).settings.find(s => s.key === shown.key);
      // Was es hier nicht gibt (z. B. ein fehlendes Shaderpaket), bleibt wie es ist
      try { toRaw({ ...setting, options: shown.options }, value); } catch { continue; }
      changes[shown.id] = value;
    }
  }
  return { changes, same };
}

// Was der Spieler schon hat. Vor dem Schreiben der Modpack-Configs abfragen.
export function ownGraphics(dir) {
  return new Set(readGraphics(dir).groups.flatMap(g => g.settings).map(s => s.id));
}

// Beim Spielstart. Fehlt eine Config noch (die Mod legt sie erst im Spiel an), kommt der Wert beim nächsten Start.
export function applyPublishedGraphics(dir, graphics, own = ownGraphics(dir)) {
  const tabs = Object.values(graphics?.tabs || {});
  if (!tabs.length) return;
  const stateFile = path.join(dir, '.dp-graphics.json');
  let done = {};
  try { done = JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch { /* erster Start */ }
  const due = {};
  const stamps = {};
  let kept = false;
  for (const tab of tabs) {
    for (const [id, value] of Object.entries(tab?.values || {})) {
      if (tab.mode === 'first') {
        // 'wait': noch ohne eigenen Wert gesehen, die Datei fehlte bisher
        if (done[id] && done[id] !== 'wait') continue;
        if (!done[id] && own.has(id)) { done[id] = tab.stamp; kept = true; continue; }
      } else if (tab.mode !== 'always' && done[id] === tab.stamp) continue;
      due[id] = value;
      stamps[id] = tab.stamp;
    }
  }
  if (!Object.keys(due).length) {
    if (kept) fs.writeFileSync(stateFile, JSON.stringify(done, null, 2));
    return;
  }

  // Neue Spieler haben noch keine options.txt. Ohne Versionszeile deutet Minecraft die Werte als uraltes Format.
  const options = path.join(dir, 'options.txt');
  const handled = [];
  if (!fs.existsSync(options) && /^\d+$/.test(graphics.optionsVersion || '')) {
    const lines = [];
    for (const setting of groups(dir).find(g => g.id === 'vanilla').settings) {
      const id = `vanilla.${setting.key}`;
      if (!(id in due) || LOCAL_ONLY.has(id)) continue;
      try { lines.push(`${setting.key}:${toRaw(setting, due[id])}`); handled.push(id); } catch { /* ungültig */ }
    }
    if (lines.length) fs.writeFileSync(options, [`version:${graphics.optionsVersion}`, 'graphicsPreset:"custom"', ...lines, ''].join('\n'));
  }

  const { changes, same } = usable(dir, due);
  writeGraphics(dir, changes);
  for (const id of Object.keys(due)) done[id] ||= 'wait';
  for (const id of [...handled, ...same, ...Object.keys(changes)]) done[id] = stamps[id];
  fs.writeFileSync(stateFile, JSON.stringify(done, null, 2));
}

export function writeGraphics(dir, changes) {
  const current = readGraphics(dir);
  const specs = groups(dir);
  const files = new Map(); // Datei -> neuer Inhalt
  for (const [id, value] of Object.entries(changes || {})) {
    const shown = current.groups.flatMap(g => g.settings).find(s => s.id === id);
    if (!shown) throw new Error('Diese Einstellung gibt es hier nicht.');
    const group = specs.find(g => g.id === id.slice(0, id.indexOf('.')));
    const spec = group.settings.find(s => s.key === shown.key);
    const file = path.join(dir, group.file);
    const text = files.get(file) ?? fs.readFileSync(file, 'utf8');
    const raw = toRaw({ ...spec, options: shown.options }, value);
    const pattern = PATTERNS[group.format](spec.key);
    let next = pattern.test(text) ? text.replace(pattern, (_all, head) => head + raw)
      : spec.insert ? text.replace('{', `{\n  "${spec.key}": ${raw},`) : text;
    // Sonst setzt Minecraft die Werte wieder auf die gewählte Grafikvorlage
    if (group.format === 'options') next = next.replace(/^(graphicsPreset:)[^\r\n]*/m, '$1"custom"');
    files.set(file, next);
  }
  // Erst schreiben, wenn alle Werte gültig sind
  for (const [file, text] of files) {
    const backup = `${file}.dp-backup`;
    if (!fs.existsSync(backup)) fs.copyFileSync(file, backup);
    fs.writeFileSync(file, text);
  }
}
