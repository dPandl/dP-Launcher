// Grafikeinstellungen eines Spielordners: liest und ändert nur vorhandene Werte in vorhandenen Configs.
// Es wird nie eine Datei neu angelegt, sonst bekäme ein Spieler beim ersten Start die Modpack-Config nicht mehr.
import fs from 'fs';
import os from 'os';
import crypto from 'crypto';
import path from 'path';
import { moveToLocalTrash } from './localFiles.js';
import { peekZip } from './zipPeek.js';
import { limitText } from './src/utils/limitText.js';
import { shaderValues, shaderSnapshot, expandShaderBase, shaderUsable, ownShaderIds, writeShaderIds } from './shaderOptions.js';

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
const rawGroups = (dir) => [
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
  ] },
  // ─── Eigene dP-Mods: alle in einem Reiter „dP-Mods“ (tab), Gruppe nur mit Mod und vorhandener Config ───
  { id: 'dpseasons', tab: 'dpmods', title: 'dPSeasons', mod: /^dpseasons/i, file: 'config/dpseasons-client.properties', format: 'properties', settings: [
    toggle('fakeSnow', 'Schnee im Bild', 'Aus: keine Schneeschicht, nur verschneites Gras und bereifte Pflanzen. Echter Schnee bleibt sichtbar.')
  ] },
  { id: 'dparcade', tab: 'dpmods', title: 'dPArcade', mod: /^dparcade/i, file: 'config/dparcade.json', format: 'json', settings: [
    select('screenFilter', 'Bildfilter', [['0', 'Aus'], ['1', 'Schwach'], ['2', 'Stark']], 'Bildfilter auf den Bildschirmen der Konsolen und Automaten.'),
    select('liveView', 'Spiele anderer live', [['0', 'Aus'], ['1', 'Nur Bild'], ['2', 'Bild und Ton']], 'Ob du an Automaten anderer Spieler deren Bild und Ton mitbekommst.')
  ] },
  { id: 'dpview', tab: 'dpmods', title: 'Sichtweite für Waren und Deko (dreamPay und dPDecorations)', mod: /^(dpdecorations|dreampay|dp[_-]?shops)/i, file: 'config/dp_view.json', format: 'json',
    note: 'Beide Mods teilen sich diese Werte.', settings: [
    range('items', 'Sichtweite Gegenstände', 8, 64, 1, { unit: 'Blöcke', hint: 'Wie weit abgelegte Waren und Deko gezeichnet werden. Weniger bringt mehr FPS.' }),
    range('height', 'Höhe (hoch und runter)', 2, 24, 1, { unit: 'Blöcke', hint: 'Wie weit über und unter dir diese Gegenstände noch gezeichnet werden.' }),
    toggle('cover', 'Decke und Boden blenden aus', 'Eine geschlossene Decke über dir oder ein Boden unter dir blendet aus, was dahinter liegt.')
  ] },
  { id: 'dreampay', tab: 'dpmods', title: 'dreamPay', mod: /^(dreampay|dp[_-]?shops)/i, file: 'config/dp_shops_view.json', format: 'json', settings: [
    range('text', 'Preisschrift', 4, 32, 1, { unit: 'Blöcke', hint: 'Wie weit um dich die Preise an Shops gezeichnet werden.' }),
    range('lock', 'Schlösser', 4, 40, 1, { unit: 'Blöcke', hint: 'Wie weit um dich die Schlösser verschlossener Shops gezeichnet werden.' })
  ] },
  { id: 'dpautomobility', tab: 'dpmods', title: 'dPAutomobility (Fahrzeuglicht und Rauch)', mod: /^dpautomobility/i, file: 'config/automobility-vehicle-effects.json', format: 'json',
    note: 'Die Voreinstellung gilt nur, solange „Eigene Werte verwenden“ aus ist. Bei den Autos gilt: nächste + zusätzlich im Blick höchstens 7, sonst verwirft die Mod die Datei.', settings: [
    ...section('Voreinstellung', [
      select('quality', 'Lichtqualität', [['"POTATO"', 'Kartoffel'], ['"ECONOMY"', 'Sparsam'], ['"BALANCED"', 'Ausgewogen'], ['"HIGH"', 'Hoch']], 'Scheinwerfer, Lichtkegel und Lichtschein farbiger Lampen.')
    ]),
    ...section('Eigene Werte', [
      toggle('customEnabled', 'Eigene Werte verwenden', 'Ein: die Werte darunter gelten statt der Voreinstellung.'),
      range('priorityFullCars', 'Volles Licht: nächste Autos', 1, 7, 1, { unit: 'Autos', hint: 'Dein eigenes und die nächsten Autos mit Fahrer.' }),
      range('visibleFullCars', 'Volles Licht: zusätzlich im Blick', 0, 6, 1, { unit: 'Autos' }),
      range('coneCars', 'Lichtkegel', 0, 7, 1, { unit: 'Autos', hint: 'Weitere Autos mit einfachem Lichtkegel statt vollem Licht.' }),
      select('spillPreset', 'Lichtschein', [['"OFF"', 'Aus'], ['"LIMITED"', 'Wenig'], ['"BALANCED"', 'Mittel'], ['"HIGH"', 'Viel']], 'Wie stark farbige Lampen die Umgebung anleuchten.'),
      select('driftParticlesPercent', 'Driftrauch', [['0', 'Aus'], ['25', '25 %'], ['50', '50 %'], ['100', '100 %']]),
      toggle('exhaustSmoke', 'Auspuffrauch')
    ])
  ] }
];

// Einfluss auf die Leistung: high = stark, medium = mittel, low = kaum. Was hier fehlt, hat keinen Leistungsbezug.
const PERF = {
  vanilla: {
    maxFps: ['low', 'Nur eine Obergrenze: Sie hält die Grafikkarte kühler, bringt aber keine zusätzlichen FPS.'],
    enableVsync: ['low', 'Begrenzt die Bildrate auf den Bildschirm und spart so etwas Grafikkarte.'],
    renderDistance: ['high', 'Belastet Grafikkarte und Prozessor stark: Weniger Chunks helfen auf dem Steam Deck am meisten.'],
    simulationDistance: ['medium', 'Belastet den Prozessor: Weniger berechnete Chunks helfen spürbar.'],
    entityDistanceScaling: ['medium', 'Belastet Prozessor und Grafikkarte: Weniger Sichtweite für Wesen hilft in Farmen und bei Tieren.'],
    biomeBlendRadius: ['medium', 'Belastet den Prozessor beim Laden von Chunks: Kleiner hilft spürbar beim Laufen.'],
    prioritizeChunkUpdates: ['low', 'Ändert nur, wie schnell Blöcke neu gezeichnet werden.'],
    chunkSectionFadeInTime: ['low', 'Nur ein Effekt beim Laden von Chunks.'],
    ao: ['medium', 'Belastet die Grafikkarte etwas: Ausschalten bringt ein paar FPS.'],
    textureFiltering: ['medium', 'Belastet die Grafikkarte: Aus oder RGSS statt Anisotrop spart etwas.'],
    maxAnisotropyBit: ['low', 'Belastet die Grafikkarte nur wenig.'],
    mipmapLevels: ['low', 'Belastet die Grafikkarte kaum.'],
    cutoutLeaves: ['low', 'Durchsichtige Blätter kosten nur etwas Grafikkarte.'],
    improvedTransparency: ['medium', 'Belastet die Grafikkarte: Ausschalten hilft bei viel Wasser und Glas.'],
    renderClouds: ['low', 'Wolken kosten nur wenig Grafikkarte.'],
    cloudRange: ['low', 'Weniger Wolkenweite spart nur wenig.'],
    weatherRadius: ['low', 'Regen und Schnee kosten nur wenig Grafikkarte.'],
    particles: ['medium', 'Belastet Prozessor und Grafikkarte, wenn viel los ist: Weniger Partikel helfen in Kämpfen und Farmen.'],
    entityShadows: ['low', 'Die Schatten kosten nur wenig Grafikkarte.'],
    vignette: ['low', 'Kostet kaum Leistung.'],
    fovEffectScale: ['low', 'Nur ein Effekt, ohne spürbaren Einfluss.'],
    screenEffectScale: ['low', 'Nur ein Effekt, ohne spürbaren Einfluss.'],
    menuBackgroundBlurriness: ['low', 'Betrifft nur Menüs.'],
    fov: ['low', 'Ein größeres Sichtfeld zeigt mehr und kostet etwas Grafikkarte.']
  },
  iris: {
    enableShaders: ['high', 'Shader belasten die Grafikkarte sehr stark: Ausschalten bringt auf dem Steam Deck oft das meiste.'],
    maxShadowRenderDistance: ['high', 'Belastet die Grafikkarte stark: Eine kleinere Schattenweite hilft spürbar.']
  },
  voxy: {
    enabled: ['high', 'Die Fernsicht belastet Grafikkarte und Arbeitsspeicher stark: Aus bringt viel, aber du siehst weniger weit.'],
    enable_rendering: ['high', 'Die ferne Landschaft belastet die Grafikkarte stark: Aus bringt viel.'],
    section_render_distance: ['high', 'Belastet Grafikkarte und Arbeitsspeicher stark: Eine kleinere Weite hilft spürbar.'],
    sub_division_size: ['medium', 'Mehr Detail in der Ferne kostet Grafikkarte: Größere Werte sparen etwas.'],
    fog_mode: ['low', 'Ändert nur die Optik der Ferne.'],
    ssao_mode: ['medium', 'Belastet die Grafikkarte: Eine einfachere Stufe spart etwas.'],
    service_threads: ['medium', 'Mehr Threads laden die Ferne schneller, belasten aber den Prozessor.'],
    dont_use_sodium_builder_threads: ['low', 'Beeinflusst nur das Ruckeln bei schneller Bewegung.'],
    ingest_enabled: ['medium', 'Das Speichern der Gegend belastet Prozessor und Festplatte beim Erkunden.'],
    receive: ['medium', 'Die Daten vom Server belasten Netzwerk und Arbeitsspeicher etwas.'],
    distance_chunks: ['high', 'Belastet Netzwerk, Arbeitsspeicher und Grafikkarte: Eine kleinere Weite hilft spürbar.'],
    radius: ['high', 'Die Vorberechnung belastet Prozessor und Festplatte stark: Ein kleinerer Radius hilft.'],
    threads: ['medium', 'Mehr Threads belasten den Prozessor beim Vorberechnen.'],
    horizonEnabled: ['medium', 'Das Ferngelände kostet Prozessor und Speicherplatz.'],
    detailDistance: ['high', 'Ein breiter Ring braucht viel Rechenzeit und Speicherplatz.'],
    horizonDistanceK: ['medium', 'Ein weiterer Horizont kostet Rechenzeit und Speicherplatz.'],
    horizonDetail: ['medium', 'Mehr Horizontdetail kostet Rechenzeit.']
  },
  renderscale: {
    scale: ['high', 'Belastet die Grafikkarte stark: Eine niedrigere Auflösung bringt auf dem Steam Deck viele FPS.'],
    irisScale: ['high', 'Belastet die Grafikkarte stark: Mit Shader hilft eine niedrigere Auflösung am meisten.'],
    targetFrameRate: ['medium', 'Senkt die Auflösung von selbst, wenn die Bildrate fällt.'],
    minimumScale: ['medium', 'Legt fest, wie tief die Auflösung automatisch fallen darf.'],
    fsr: ['low', 'Kostet etwas Grafikkarte, macht das Bild aber schärfer.'],
    downscaleFilter: ['low', 'Kostet nur wenig Grafikkarte.'],
    sharpeningMode: ['low', 'Kostet nur wenig Grafikkarte.']
  },
  sodium: {
    chunk_builder_threads: ['medium', 'Mehr Threads bauen die Welt schneller auf, belasten aber den Prozessor.'],
    chunk_build_defer_mode: ['low', 'Ändert nur, wann neue Blöcke erscheinen.'],
    animate_only_visible_textures: ['low', 'Spart etwas Grafikkarte.'],
    use_entity_culling: ['medium', 'Spart Grafikkarte: Eingeschaltet lassen.'],
    use_fog_occlusion: ['low', 'Spart etwas Grafikkarte.'],
    use_block_face_culling: ['medium', 'Spart Grafikkarte: Eingeschaltet lassen.'],
    use_no_error_g_l_context: ['low', 'Spart minimal Prozessor.'],
    quad_splitting_mode: ['low', 'Kostet nur wenig Prozessor.'],
    hidden_fluid_culling: ['low', 'Spart etwas Grafikkarte.'],
    use_closest_point_entity_sort: ['low', 'Kostet nur wenig Prozessor.']
  },
  lambdynlights: {
    mode: ['medium', 'Dynamisches Licht belastet den Prozessor: Aus oder Schnell hilft bei vielen Lichtquellen.'],
    entities: ['medium', 'Viele leuchtende Wesen belasten den Prozessor: Ausschalten hilft in Farmen.'],
    self: ['low', 'Nur eine Lichtquelle, kaum spürbar.'],
    creeper: ['low', 'Kostet kaum Leistung.'],
    tnt: ['low', 'Kostet kaum Leistung.'],
    beam: ['low', 'Kostet kaum Leistung.']
  },
  dpseasons: { fakeSnow: ['low', 'Die Schneeschicht kostet etwas Grafikkarte: Aus spart ein wenig.'] },
  dparcade: {
    screenFilter: ['low', 'Der Filter kostet nur wenig Grafikkarte.'],
    liveView: ['medium', 'Fremde Spiele live zu zeichnen kostet Grafikkarte und Netzwerk: Aus oder nur Bild spart.']
  },
  dpview: {
    items: ['medium', 'Viele Waren und Deko in Reichweite belasten die Grafikkarte: Weniger Sichtweite bringt mehr FPS.'],
    height: ['medium', 'Weniger Höhe blendet Gegenstände über und unter dir aus und spart Grafikkarte.'],
    cover: ['low', 'Blendet Verdecktes aus und spart etwas Grafikkarte: Eingeschaltet lassen.']
  },
  dreampay: {
    text: ['low', 'Preisschrift kostet nur wenig Grafikkarte.'],
    lock: ['low', 'Schlösser kosten kaum Leistung.']
  },
  dpautomobility: {
    quality: ['high', 'Fahrzeuglicht belastet die Grafikkarte stark: Kartoffel oder Sparsam hilft bei vielen Autos.'],
    priorityFullCars: ['high', 'Jedes Auto mit vollem Licht kostet viel Grafikkarte.'],
    visibleFullCars: ['high', 'Jedes weitere Auto mit vollem Licht kostet viel Grafikkarte.'],
    coneCars: ['medium', 'Lichtkegel sind günstiger als volles Licht, kosten aber auch Grafikkarte.'],
    spillPreset: ['medium', 'Der Lichtschein farbiger Lampen kostet Grafikkarte.'],
    driftParticlesPercent: ['medium', 'Viel Rauch belastet Prozessor und Grafikkarte bei vielen Autos.'],
    exhaustSmoke: ['low', 'Auspuffrauch kostet nur wenig.']
  }
};

// Last des eingestellten Werts: l = leicht, m = mittel, h = schwer.
// num: [a, b] Schwellen (bis a leicht, bis b mittel, darüber schwer; inv: umgekehrt, größer ist leichter).
// map: Stufe je Auswahl. tog: [Stufe wenn an, Stufe wenn aus]. Was hier fehlt, wird nur allgemein bewertet.
const num = (a, b, inv) => ({ type: 'num', t: [a, b], inv: Boolean(inv) });
const map = (m) => ({ type: 'map', m });
const tog = (on, offLevel) => ({ type: 'tog', on, off: offLevel });
const LOAD = {
  vanilla: {
    maxFps: num(60, 120), enableVsync: tog('l', 'm'), renderDistance: num(8, 16), simulationDistance: num(8, 12),
    entityDistanceScaling: num(100, 150), biomeBlendRadius: num(1, 3), weatherRadius: num(5, 8),
    ao: tog('m', 'l'), textureFiltering: map({ '0': 'l', '1': 'm', '2': 'h' }), maxAnisotropyBit: map({ '1': 'l', '2': 'm', '3': 'h' }),
    improvedTransparency: tog('h', 'l'), renderClouds: map({ '"true"': 'm', '"fast"': 'l', '"false"': 'l' }),
    particles: map({ '0': 'h', '1': 'm', '2': 'l' }), entityShadows: tog('m', 'l')
  },
  iris: { enableShaders: tog('h', 'l'), maxShadowRenderDistance: num(4, 8) },
  voxy: {
    enabled: tog('h', 'l'), enable_rendering: tog('h', 'l'), section_render_distance: num(256, 768), sub_division_size: num(128, 64, true),
    ssao_mode: map({ '"AUTO"': 'm', '"BASIC"': 'l', '"BETTER"': 'm', '"BEST"': 'h' }), receive: tog('m', 'l'),
    distance_chunks: num(256, 768), radius: num(64, 160), detailDistance: num(64, 256), horizonEnabled: tog('m', 'l')
  },
  renderscale: { scale: num(75, 100), sharpeningMode: map({ '"OFF"': 'l', '"RCAS"': 'm', '"RCAS_DENOISE"': 'm' }) },
  sodium: {
    animate_only_visible_textures: tog('l', 'm'), use_entity_culling: tog('l', 'm'), use_fog_occlusion: tog('l', 'm'),
    use_block_face_culling: tog('l', 'm'), hidden_fluid_culling: tog('l', 'm')
  },
  lambdynlights: { mode: map({ '"off"': 'l', '"fast"': 'm', '"fancy"': 'h' }), entities: tog('m', 'l') },
  dpseasons: { fakeSnow: tog('m', 'l') },
  dparcade: { screenFilter: map({ '0': 'l', '1': 'l', '2': 'm' }), liveView: map({ '0': 'l', '1': 'm', '2': 'm' }) },
  dpview: { items: num(24, 40), height: num(10, 16), cover: tog('l', 'm') },
  dpautomobility: {
    quality: map({ '"POTATO"': 'l', '"ECONOMY"': 'l', '"BALANCED"': 'm', '"HIGH"': 'h' }),
    priorityFullCars: num(2, 4), visibleFullCars: num(1, 3), coneCars: num(2, 4),
    spillPreset: map({ '"OFF"': 'l', '"LIMITED"': 'l', '"BALANCED"': 'm', '"HIGH"': 'h' }),
    driftParticlesPercent: map({ '0': 'l', '25': 'l', '50': 'm', '100': 'm' })
  }
};

const groups = (dir) => rawGroups(dir).map(g => ({
  ...g,
  settings: g.settings.map(s => {
    const p = PERF[g.id]?.[s.key];
    if (!p) return s;
    const load = LOAD[g.id]?.[s.key];
    return { ...s, perf: p[0], perfHint: p[1], ...(load ? { load } : {}) };
  })
}));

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
        // icon: genau der Wert aus der Datei. iconPreview: nur zum Anzeigen, wird nie gespeichert
        icon: typeof data.icon === 'string' ? data.icon : '', iconPreview: presetIconPreview(dir, data.icon),
        server: Boolean(data.serverPreset), order: Number(data.order) || 0, packs, missing: missing.map(p => p.slice(5)), active
      }];
    } catch { return []; }
  }).sort((a, b) => (b.server - a.server) || (a.order - b.order) || a.name.localeCompare(b.name));
}

// Vorschaubild eines Packs (pack.png). Gemerkt je Datei, damit nicht bei jedem Öffnen neu gelesen wird.
const iconCache = new Map();
const MAX_PNG_BYTES = 600000; // Sehr große Bilder weglassen, sie müssten auch ans Handy
function pngFrom(file, inner) {
  try {
    const stat = fs.statSync(file);
    const key = `${file}|${inner}|${stat.mtimeMs}`;
    if (!iconCache.has(key)) {
      const data = stat.isDirectory() ? fs.readFileSync(path.join(file, inner)) : peekZip(file, [inner])?.[inner];
      iconCache.set(key, data && data.length < MAX_PNG_BYTES ? ICON_PREFIX + data.toString('base64') : '');
    }
    return iconCache.get(key);
  } catch { return ''; }
}

function packIcon(dir, id) {
  if (id.startsWith('file/')) {
    const name = path.basename(id.slice(5));
    return !name || name === '.' || name === '..' ? '' : pngFrom(path.join(dir, 'resourcepacks', name), 'pack.png');
  }
  // Pack aus einer Mod ("mod:name"): liegt in deren JAR
  const [mod, name] = id.split(':');
  if (!name || !/^[\w-]+$/.test(mod) || !/^[\w/-]+$/.test(name)) return '';
  const jar = activeJars(dir).find(n => n.toLowerCase().startsWith(mod.toLowerCase()));
  if (!jar) return '';
  const file = path.join(dir, 'mods', jar);
  return pngFrom(file, `resourcepacks/${name}/pack.png`) || pngFrom(file, `assets/${mod}/icon.png`) || pngFrom(file, 'icon.png');
}

// Eigenes Bild der Mod aus config/dppresets/icons: nur ein reiner Dateiname, nur eine echte PNG-Datei
const isIconFile = (name) => /^[^\\/:]+\.png$/i.test(name);
const PNG_START = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
function customIcon(dir, name) {
  if (!isIconFile(name)) return '';
  try {
    const file = path.join(dir, 'config', 'dppresets', 'icons', name);
    const stat = fs.lstatSync(file); // Verknüpfungen könnten aus dem Ordner hinausführen
    if (!stat.isFile() || stat.size >= MAX_PNG_BYTES) return '';
    const key = `${file}|${stat.size}|${stat.mtimeMs}`;
    if (!iconCache.has(key)) {
      const data = fs.readFileSync(file);
      iconCache.set(key, data.subarray(0, 8).equals(PNG_START) ? ICON_PREFIX + data.toString('base64') : '');
    }
    return iconCache.get(key);
  } catch { return ''; }
}

// Das Bild eines Presets zum Anzeigen. Die Mod kennt: leer (automatisch), eingebettetes PNG, "pack:<Pack>" und einen Dateinamen.
// '' heißt: lässt sich hier nicht anzeigen
function presetIconPreview(dir, icon) {
  if (typeof icon !== 'string' || !icon) return '';
  if (icon.startsWith(ICON_PREFIX)) return icon;
  return icon.startsWith('pack:') ? packIcon(dir, icon.slice(5)) : customIcon(dir, icon);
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

const MAX_ICON_LENGTH = 300000; // nur für neu gewählte Bilder

function checkNewIcon(icon) {
  if (icon.startsWith(ICON_PREFIX)) {
    if (icon.length >= MAX_ICON_LENGTH) throw new Error('Das Bild ist zu groß. Wähle ein kleineres Bild.');
    return icon;
  }
  if (/^pack:./.test(icon) || isIconFile(icon)) return icon;
  throw new Error('Dieses Bild lässt sich nicht verwenden. Wähle ein anderes Bild.');
}

// Welches Bild gespeichert wird. stored: Bild in der Datei, die geändert oder kopiert wird (undefined: keines).
// iconChange sagt es eindeutig: 'keep' behalten, 'set' neues Bild aus icon, 'remove' entfernen.
// Ältere Aufrufer schicken nur icon. Ein leerer Wert heißt dort oft nur „nicht darstellbar“ und löscht deshalb nichts.
function nextIcon({ icon, iconChange }, stored) {
  if (iconChange === 'remove') return '';
  if (iconChange === 'keep') return stored;
  const sent = typeof icon === 'string' ? icon : '';
  if (iconChange !== 'set' && (!sent || sent === stored)) return stored;
  return checkNewIcon(sent);
}

// Gleiches Format wie die Mod. Felder, die der Launcher nicht kennt, bleiben erhalten.
// Mit id wird das Preset geändert, sonst entsteht ein neues. copyOf: das Preset, dessen Bild eine Kopie übernimmt.
export function savePreset(dir, preset, { server = false } = {}) {
  if (!hasPresetMod(dir)) throw new Error('Dafür muss die Mod dPPresets installiert sein.');
  const name = limitText(String(preset?.name || '').trim(), 60);
  if (!name) throw new Error('Gib dem Preset einen Namen.');
  const packs = [...new Set((Array.isArray(preset.packs) ? preset.packs : []).filter(p => typeof p === 'string' && p.trim()))];
  if (!packs.length) throw new Error('Das Preset braucht mindestens ein Pack.');
  let id = preset.id;
  const sourceId = id || preset.copyOf;
  let source = {};
  if (sourceId) {
    const file = presetFile(dir, sourceId);
    if (!fs.existsSync(file)) throw new Error('Dieses Preset gibt es hier nicht mehr.');
    source = JSON.parse(fs.readFileSync(file, 'utf8'));
  }
  const icon = nextIcon(preset, source.icon) ?? '';
  const data = id ? source : { serverPreset: server, order: 0 };
  fs.mkdirSync(presetFolder(dir), { recursive: true });
  if (!id) {
    const slug = name.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'preset';
    id = `${slug}.json`;
    for (let n = 2; fs.existsSync(presetFile(dir, id)); n++) id = `${slug}-${n}.json`;
  }
  Object.assign(data, { name, description: limitText(String(preset.description || '').trim(), 200), icon, packs });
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

// ─── Presets für Spieler: Ein Bild aus config/dppresets/icons geht in der gesendeten Fassung mit ───
// Das Bild steht im Manifest, das jeder Spieler lädt. Deshalb gelten dieselben Grenzen wie in der Mod (IconManager).
const SENT_ICON_SIZE = 128;
const SENT_ICON_BYTES = 65536;
const MAX_ICON_FILE_BYTES = 20 * 1024 * 1024;
const MAX_ICON_SOURCE_SIZE = 8192; // Pixel je Seite, schützt vor winzigen Dateien mit riesigem Bild
const sentIcons = new Map(); // Prüfsumme der Bilddatei -> fertiger Wert, '' = nicht verwendbar

// nativeImage kommt von außen (Electron), damit diese Datei auch ohne Electron läuft
function encodeSentIcon(data, nativeImage) {
  if (data.length < 24 || !data.subarray(0, 8).equals(PNG_START) || data.toString('latin1', 12, 16) !== 'IHDR') return '';
  if (Math.max(data.readUInt32BE(16), data.readUInt32BE(20)) > MAX_ICON_SOURCE_SIZE) return '';
  const image = nativeImage.createFromBuffer(data);
  if (image.isEmpty()) return '';
  const { width, height } = image.getSize();
  const scale = Math.min(1, SENT_ICON_SIZE / width, SENT_ICON_SIZE / height);
  if (scale === 1 && data.length <= SENT_ICON_BYTES) return ICON_PREFIX + data.toString('base64');
  const small = image.resize({ width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)), quality: 'best' });
  const png = small.toPNG();
  return png.length ? ICON_PREFIX + png.toString('base64') : '';
}

function sentIcon(dir, name, nativeImage) {
  if (!isIconFile(name)) return '';
  try {
    const file = path.join(dir, 'config', 'dppresets', 'icons', name);
    const stat = fs.lstatSync(file); // wie bei customIcon: keine Verknüpfungen
    if (!stat.isFile() || stat.size > MAX_ICON_FILE_BYTES) return '';
    const data = fs.readFileSync(file);
    const key = crypto.createHash('sha1').update(data).digest('hex');
    if (!sentIcons.has(key)) sentIcons.set(key, encodeSentIcon(data, nativeImage));
    return sentIcons.get(key);
  } catch { return ''; }
}

// Tauscht nur den Wert von "icon" auf oberster Ebene, der übrige Text bleibt zeichengenau. text muss gültiges JSON sein.
function replaceIcon(text, icon) {
  const tokens = /"[^"\\]*(?:\\.[^"\\]*)*"|[{}[\]]/g;
  let depth = 0, start = -1, end = -1;
  for (let match; (match = tokens.exec(text));) {
    const token = match[0];
    if (token === '{' || token === '[') depth++;
    else if (token === '}' || token === ']') depth--;
    else if (depth === 1) {
      const colon = /^\s*:\s*/.exec(text.slice(tokens.lastIndex, tokens.lastIndex + 1000));
      if (!colon || JSON.parse(token) !== 'icon') continue;
      const from = tokens.lastIndex + colon[0].length;
      const value = /"[^"\\]*(?:\\.[^"\\]*)*"/y;
      value.lastIndex = from;
      // Steht der Name doppelt da, gilt wie bei JSON.parse der letzte
      if (value.test(text)) { start = from; end = value.lastIndex; tokens.lastIndex = end; }
    }
  }
  return start < 0 ? text : text.slice(0, start) + JSON.stringify(icon) + text.slice(end);
}

const isPresetPath = (relPath) => /^(?:config\/)?dppresets\/presets\/[^/]+\.json$/i.test(path.posix.normalize(String(relPath).replace(/\\/g, '/')));

// Der Text einer Config, so wie ihn Spieler bekommen. dir: Spielordner, relPath: Schlüssel im Manifest.
// Alles außer Presets mit einem Bild aus dem Icon-Ordner bleibt genau, wie es ist.
export function configForPlayers(dir, relPath, text, nativeImage) {
  if (!isPresetPath(relPath)) return text;
  let data;
  try { data = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { return text; }
  if (!data || Array.isArray(data) || typeof data.icon !== 'string') return text;
  const icon = sentIcon(dir, data.icon, nativeImage);
  return icon ? replaceIcon(text, icon) : text;
}

// Liegt hier schon das Preset, aus dem die gesendete Fassung entstanden ist? Dann muss es nicht überschrieben werden.
export function isSentPreset(dir, relPath, file, content, nativeImage) {
  if (!isPresetPath(relPath)) return false;
  try { return configForPlayers(dir, relPath, fs.readFileSync(file, 'utf8'), nativeImage) === content; } catch { return false; }
}

// Was beim Veröffentlichen für „bei allen einmal aktivieren“ mitgeht
export function presetForPlayers(dir, id, nativeImage) {
  const preset = readPresets(dir)?.find(p => p.id === id);
  if (!preset) throw new Error('Dieses Preset gibt es in der Testinstanz nicht.');
  let incompatible = [];
  try { incompatible = readList(fs.readFileSync(path.join(dir, 'options.txt'), 'utf8'), 'incompatibleResourcePacks').filter(p => preset.packs.includes(p)); } catch { /* keine */ }
  const relPath = `dppresets/presets/${preset.id}`;
  return {
    preset: { name: preset.name, packs: preset.packs, incompatible, stamp: new Date().toISOString() },
    relPath,
    content: configForPlayers(dir, relPath, fs.readFileSync(presetFile(dir, preset.id), 'utf8'), nativeImage)
  };
}

// ─── Einmalige Vorgaben: Wer bekommt was? ────────────────────────────────────
// Bis 1.0.6 kamen „einmal überschreiben“, „bei allen aktivieren“ und die Grafikwerte bei Spielern nie an. Damit sie
// jetzt nicht nachträglich ihre Einstellungen verlieren, gilt bei bisherigen Spielern nur, was ab hier gesendet wurde.
// Es zählt der Sendezeitpunkt (die Marke), egal wann der Spieler seinen Launcher aktualisiert. Neue bekommen alles.
export const SENT_DEFAULTS_SINCE = '2026-12-26T12:00:00.000Z';
const PLAYER_FILE = '.dp-player.json';
const NO_STAMP = 'ohne-marke'; // Marke fehlt oder ist kein Text: Sendezeit unbekannt, zählt als alt
const SKIPPED = 'alt'; // vor dem Stichtag gesendet und hier nicht angewendet

const stampKey = (stamp) => (typeof stamp === 'string' && stamp.trim() ? stamp : NO_STAMP);
const stampTime = (stamp) => (typeof stamp === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?Z$/.test(stamp) ? Date.parse(stamp) : NaN);

// Vor dem Stichtag gesendet und deshalb für diesen Spieler erledigt?
export const isOldSending = (stamp, player) => player === 'existing' && !(stampTime(stamp) >= Date.parse(SENT_DEFAULTS_SINCE));

// Noch nicht angewendet? Eine ältere Marke als die gemerkte kommt aus einem veralteten Manifest (GitHub-Zwischenspeicher).
export const isStampDue = (stamp, done) => stampKey(stamp) !== done && !(stampTime(stamp) < stampTime(done));

const hasFile = (dir) => {
  try { return fs.readdirSync(dir, { withFileTypes: true }).some(e => (e.isDirectory() ? hasFile(path.join(dir, e.name)) : true)); } catch { return false; }
};

// Gab es hier schon Einstellungen eines Spielers? Der Merkzettel der Mods (.dp-mod-sync.json) allein zählt nicht:
// Er entsteht auch bei einem abgebrochenen ersten Abgleich und bleibt liegen, wenn man die Einstellungen zurücksetzt.
function detectPlayer(dir) {
  const has = (name) => fs.existsSync(path.join(dir, name));
  if (!has('options.txt') && !hasFile(path.join(dir, 'config'))) return 'new';
  // Abgeglichen, aber das Spiel lief nie: Die Dateien stammen alle vom Modpack
  const played = ['launcher-defaults.json', '.fabric', 'options.txt.dp-backup'].some(has) || ['logs', 'saves'].some(name => hasFile(path.join(dir, name)));
  return played || !has('.dp-mod-sync.json') ? 'existing' : 'new';
}

// 'new' oder 'existing'. Vor allem anderen aufrufen: Das Ergebnis wird sofort gemerkt und gilt dann immer,
// auch wenn der erste Start danach abbricht. Beim Zurücksetzen der Einstellungen verschwindet der Merker.
export function playerState(dir) {
  const file = path.join(dir, PLAYER_FILE);
  try {
    const { player } = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (player === 'new' || player === 'existing') return player;
  } catch { /* noch nicht gemerkt */ }
  const player = detectPlayer(dir);
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(`${file}.tmp`, JSON.stringify({ player, since: new Date().toISOString() }, null, 2));
    fs.renameSync(`${file}.tmp`, file);
  } catch (e) { console.warn('[Vorgaben] Merker nicht gespeichert:', e.message); }
  return player;
}

// Beim Spielstart: jede neue Marke genau einmal anwenden. Ohne options.txt bleibt sie offen und kommt beim nächsten Start.
export function applyPublishedPreset(dir, preset, player = 'new') {
  if (!preset || !Array.isArray(preset.packs)) return;
  const stamp = stampKey(preset.stamp);
  const stateFile = path.join(dir, '.dp-preset-once');
  let done;
  try { done = fs.readFileSync(stateFile, 'utf8'); } catch { /* noch nie */ }
  if (isOldSending(stamp, player)) {
    if (!done) fs.writeFileSync(stateFile, stamp);
    return;
  }
  if (!isStampDue(stamp, done)) return;
  const packs = preset.packs.filter(p => typeof p === 'string' && (!p.startsWith('file/') || fs.existsSync(path.join(dir, 'resourcepacks', path.basename(p.slice(5))))));
  if (applyPackSelection(dir, packs, Array.isArray(preset.incompatible) ? preset.incompatible : [])) fs.writeFileSync(stateFile, stamp);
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
      let match, value;
      try {
        match = text.match(PATTERNS[group.format](setting.key));
        if (!match && !setting.insert) continue;
        value = toValue({ ...setting, read }, match ? match[2].trim() : setting.insert);
      } catch { continue; }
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
  Object.assign(changes, differing);
  // Das Standard-Preset des Servers ist die eigentliche Vorgabe und geht allem davor vor
  const preset = defaultPreset(manifest);
  if (preset) {
    const wanted = usable(dir, flatValues(dir, preset.values));
    for (const id of wanted.same) delete changes[id];
    Object.assign(changes, wanted.changes);
  }
  return changes;
}

// ─── Nur die Werte eines Reiters an Spieler senden ───────────────────────────
// manifest.graphics = { optionsVersion, tabs: { "<reiter>": { values: { "<id>": wert }, mode, stamp } } }
// mode wie bei den Configs: 'first' nur, wo der Spieler noch keinen eigenen Wert hat. 'once' überschreibt
// beim nächsten Start genau einmal (gilt auch ohne Angabe). 'always' überschreibt bei jedem Start.
// Bei bisherigen Spielern gelten nur Sendungen ab SENT_DEFAULTS_SINCE.

// Hängt vom Rechner oder Bildschirm ab und geht deshalb nie an andere
const LOCAL_ONLY = new Set(['vanilla.fullscreen', 'vanilla.exclusiveFullscreen', 'vanilla.guiScale', 'voxy.service_threads', 'voxygen.threads', 'sodium.chunk_builder_threads']);

export function tabValues(dir, tab) {
  if (tab === 'shaderopts') {
    // Optionen des aktiven Shaderpakets, je Paket getrennt (die Kennung enthält den Paketnamen)
    const values = shaderValues(dir);
    if (!Object.keys(values).length) throw new Error('Es ist kein Shaderpaket mit Optionen aktiv.');
    return values;
  }
  const settings = readGraphics(dir).groups.filter(g => g.tab === tab).flatMap(g => g.settings);
  const values = Object.fromEntries(settings.filter(s => !LOCAL_ONLY.has(s.id)).map(s => [s.id, s.value]));
  if (!Object.keys(values).length) throw new Error('In diesem Reiter gibt es nichts zu senden.');
  return values;
}

// Voreinstellungen: alle Grafikwerte je Reiter, ohne rechnerabhängige. { "<reiter>": { "<id>": wert } }
export function presetSnapshot(dir) {
  const result = {};
  for (const group of readGraphics(dir).groups) {
    const values = Object.fromEntries(group.settings.filter(s => !LOCAL_ONLY.has(s.id)).map(s => [s.id, s.value]));
    if (Object.keys(values).length) result[group.tab] = { ...(result[group.tab] || {}), ...values };
  }
  try {
    // Alle installierten Pakete, je Paket nur Abweichungen vom Standard; shaderbase nennt die vollständig erfassten
    const shader = shaderSnapshot(dir);
    if (Object.keys(shader.base).length) {
      result.shaderopts = shader.values;
      result.shaderbase = shader.base;
    }
  } catch { /* Shader ist nur eine Zugabe */ }
  if (!Object.keys(result).length) throw new Error('Es gibt noch keine Grafikwerte zum Speichern.');
  return result;
}

// Alle Werte eines Presets als { "<id>": wert }. Ältere Presets haben alle Werte, neuere nur Abweichungen plus shaderbase: den Rest füllt der Shader-Standard
function flatValues(dir, values) {
  const { shaderbase, ...tabs } = values || {};
  let flat = Object.assign({}, ...Object.values(tabs).filter(v => v && typeof v === 'object'));
  try { if (shaderbase && typeof shaderbase === 'object') flat = expandShaderBase(dir, flat, shaderbase); } catch { /* egal */ }
  return flat;
}

// Setzt nur die Werte des Presets, die es hier gibt und abweichen. Alles andere bleibt.
export function applyPresetValues(dir, values) {
  const { changes } = usable(dir, flatValues(dir, values));
  writeGraphics(dir, changes);
  return Object.keys(changes).length;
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
  try {
    const shader = shaderUsable(dir, values);
    Object.assign(changes, shader.changes);
    same.push(...shader.same);
  } catch { /* Shader ist nur eine Zugabe */ }
  return { changes, same };
}

// Was der Spieler schon hat. Vor dem Schreiben der Modpack-Configs abfragen.
export function ownGraphics(dir) {
  const own = new Set(readGraphics(dir).groups.flatMap(g => g.settings).map(s => s.id));
  try { for (const id of ownShaderIds(dir)) own.add(id); } catch { /* egal */ }
  return own;
}

// Neue Spieler haben noch keine options.txt. Ohne Versionszeile deutet Minecraft die Werte als uraltes Format.
// Gibt die Kennungen zurück, die dabei geschrieben wurden.
function seedOptions(dir, due, version) {
  const options = path.join(dir, 'options.txt');
  const handled = [];
  if (fs.existsSync(options) || !/^\d+$/.test(version || '')) return handled;
  const lines = [];
  for (const setting of groups(dir).find(g => g.id === 'vanilla').settings) {
    const id = `vanilla.${setting.key}`;
    if (!(id in due) || LOCAL_ONLY.has(id)) continue;
    try { lines.push(`${setting.key}:${toRaw(setting, due[id])}`); handled.push(id); } catch { /* ungültig */ }
  }
  if (lines.length) fs.writeFileSync(options, [`version:${version}`, 'graphicsPreset:"custom"', ...lines, ''].join('\n'));
  return handled;
}

// Beim Spielstart. Fehlt eine Config noch (die Mod legt sie erst im Spiel an), kommt der Wert beim nächsten Start.
export function applyPublishedGraphics(dir, graphics, own = ownGraphics(dir), player = 'new') {
  const tabs = Object.values(graphics?.tabs || {});
  if (!tabs.length) return;
  const stateFile = path.join(dir, '.dp-graphics.json');
  let done = {};
  try { done = JSON.parse(fs.readFileSync(stateFile, 'utf8')) || {}; } catch { /* erster Start */ }
  const due = {};
  const stamps = {};
  let kept = false;
  for (const tab of tabs) {
    const stamp = stampKey(tab?.stamp);
    const old = isOldSending(stamp, player);
    for (const [id, value] of Object.entries(tab?.values || {})) {
      if (old) {
        if (!done[id]) { done[id] = SKIPPED; kept = true; }
        continue;
      }
      if (tab.mode === 'first') {
        // 'wait': noch ohne eigenen Wert gesehen, die Datei fehlte bisher
        const known = done[id] === SKIPPED ? undefined : done[id];
        if (known && known !== 'wait') continue;
        if (!known && own.has(id)) { done[id] = stamp; kept = true; continue; }
      } else if (tab.mode !== 'always' && !isStampDue(stamp, done[id])) continue;
      due[id] = value;
      stamps[id] = stamp;
    }
  }
  if (!Object.keys(due).length) {
    if (kept) fs.writeFileSync(stateFile, JSON.stringify(done, null, 2));
    return;
  }

  const handled = seedOptions(dir, due, graphics.optionsVersion);

  const { changes, same } = usable(dir, due);
  writeGraphics(dir, changes);
  for (const id of Object.keys(due)) if (!done[id] || done[id] === SKIPPED) done[id] = 'wait';
  for (const id of [...handled, ...same, ...Object.keys(changes)]) done[id] = stamps[id];
  fs.writeFileSync(stateFile, JSON.stringify(done, null, 2));
}

export function writeGraphics(dir, changes) {
  const shader = Object.fromEntries(Object.entries(changes || {}).filter(([id]) => id.startsWith('shader:')));
  if (Object.keys(shader).length) {
    changes = Object.fromEntries(Object.entries(changes).filter(([id]) => !id.startsWith('shader:')));
    writeShaderIds(dir, shader);
  }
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

// ─── Gewähltes Preset ─────────────────────────────────────────────────────────
// Das gewählte Preset gilt beim Start zuletzt, nach Modpack-Configs, veröffentlichter Grafik und Standard-Shader.
// Die Werte werden beim Wählen kopiert. Jeder Wert wird nur einmal angewendet (done), danach gehört er dem Spieler.
// Fehlt die Datei einer Mod noch, bleibt der Wert vorgemerkt und kommt bei einem der nächsten Starts.
const CHOSEN_FILE = '.dp-graphics-preset.json';
const MAX_TRIES = 4; // So viele Starts wird auf fehlende Dateien gewartet

// Das Preset des Servers, das neue Spieler bekommen: die gewählte Kennung, sonst „Standard“
export function defaultPreset(manifest) {
  const list = (Array.isArray(manifest?.graphicsPresets) ? manifest.graphicsPresets : []).filter(p => p && typeof p === 'object' && p.values && typeof p.values === 'object');
  return list.find(p => p.id === manifest?.graphicsDefaultPreset)
    || list.find(p => String(p.name || '').trim().toLowerCase() === 'standard') || null;
}

export function readChosenPreset(dir) {
  try {
    const state = JSON.parse(fs.readFileSync(path.join(dir, CHOSEN_FILE), 'utf8'));
    return state && typeof state === 'object' && state.values ? { ...state, done: Array.isArray(state.done) ? state.done : [] } : null;
  } catch { return null; }
}

const saveChosen = (dir, state) => fs.writeFileSync(path.join(dir, CHOSEN_FILE), JSON.stringify(state, null, 2));

// Merkt sich das Preset (Kopie der Werte). Ein neues Preset ersetzt alle Vormerkungen.
export function chooseGraphicsPreset(dir, preset, source) {
  fs.mkdirSync(dir, { recursive: true });
  saveChosen(dir, { version: 1, source, id: preset.id, name: preset.name, values: JSON.parse(JSON.stringify(preset.values || {})), done: [], tries: 0 });
}

// Wert vom Spieler selbst gesetzt: Er wird nie mehr vom Preset überschrieben
// ids 'all': nichts mehr vom Preset nachholen (z. B. nach „auf Modpack zurücksetzen“)
export function dropPending(dir, ids) {
  const state = readChosenPreset(dir);
  if (!state || !ids?.length) return;
  const done = new Set(state.done);
  const before = done.size;
  for (const id of ids === 'all' ? Object.keys(openIds(dir, state)) : ids) done.add(id);
  if (done.size !== before) saveChosen(dir, { ...state, done: [...done] });
}

// Was von den noch offenen Werten wartet (Mod da, Datei fehlt noch) und was sich hier nie setzen lässt (Mod, Shaderpaket oder Wert fehlt)
function classify(dir, ids) {
  const specs = groups(dir);
  const jars = activeJars(dir);
  const waiting = [];
  const dead = [];
  for (const id of ids) {
    const group = id.startsWith('shader:') ? null : specs.find(g => g.id === id.slice(0, id.indexOf('.')));
    const installed = group && (!group.mod || jars.some(n => group.mod.test(n)));
    (installed && !fs.existsSync(path.join(dir, group.file)) ? waiting : dead).push(id);
  }
  return { waiting, dead };
}

const openIds = (dir, state) => {
  const done = new Set(state.done);
  const flat = flatValues(dir, state.values);
  return Object.fromEntries(Object.entries(flat).filter(([id]) => !done.has(id) && !LOCAL_ONLY.has(id)));
};

// Fehlt iris.properties beim ersten Start, legen wir sie an, damit das Spiel gleich mit der Auswahl des Presets startet
function seedIris(dir, open, defaultShader) {
  const file = path.join(dir, 'config', 'iris.properties');
  if (fs.existsSync(file) || !activeJars(dir).some(n => /^iris[-_]/i.test(n))) return;
  const packs = shaderPacks(dir).map(([name]) => name);
  const lines = [];
  const pack = [open['iris.shaderPack'], defaultShader].find(p => typeof p === 'string' && packs.includes(p));
  if (typeof open['iris.enableShaders'] === 'boolean') lines.push(`enableShaders=${open['iris.enableShaders']}`);
  if (pack) lines.push(`shaderPack=${pack}`);
  if (!lines.length) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${lines.join('\n')}\n`);
}

// Wendet noch offene Werte des gewählten Presets an.
// start: Beim Spielstart (legt fehlende options.txt/iris.properties an, zählt den Versuch, gibt Unmögliches auf).
// Gibt zurück: count = jetzt geänderte Werte, waiting = noch vorgemerkte Werte (die später kommen können)
export function applyChosenPreset(dir, { start = false, optionsVersion = '', defaultShader = '' } = {}) {
  const state = readChosenPreset(dir);
  if (!state) return { count: 0, waiting: 0 };
  let open = openIds(dir, state);
  if (!Object.keys(open).length) return { count: 0, waiting: 0 };
  if (start) {
    seedOptions(dir, open, optionsVersion);
    seedIris(dir, open, defaultShader);
  }
  const { changes, same } = usable(dir, open);
  writeGraphics(dir, changes);
  const settled = new Set([...Object.keys(changes), ...same]);
  const rest = Object.keys(open).filter(id => !settled.has(id));
  const { waiting, dead } = classify(dir, rest);
  const tries = state.tries + (start ? 1 : 0);
  const giveUp = tries >= MAX_TRIES;
  if (start) for (const id of dead) settled.add(id);
  if (start && giveUp) for (const id of waiting) settled.add(id);
  saveChosen(dir, { ...state, tries, done: [...new Set([...state.done, ...settled])] });
  return { count: Object.keys(changes).length, waiting: start && giveUp ? 0 : waiting.length };
}

// Ids der Werte, die vorgemerkt sind (für die Anzeige: sie zählen nicht als Abweichung)
export function pendingChosen(dir) {
  const state = readChosenPreset(dir);
  if (!state) return [];
  const open = Object.keys(openIds(dir, state));
  return classify(dir, open).waiting;
}

// Neue Spieler: Hat der Spielordner noch keine Grafikwerte und kein Preset, gilt das Standard-Preset des Servers.
// own = ownGraphics(dir) vor dem Schreiben der Modpack-Configs. Shaderoptionen zählen nicht (bleiben beim Zurücksetzen liegen).
export function chooseDefaultForNewPlayer(dir, manifest, own) {
  if (readChosenPreset(dir) || [...(own || [])].some(id => !id.startsWith('shader:'))) return null;
  const preset = defaultPreset(manifest);
  if (!preset) return null;
  chooseGraphicsPreset(dir, preset, 'server');
  return preset;
}
