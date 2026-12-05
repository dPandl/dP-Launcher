// KI-Assistent für Server-Admins (Google AI Studio / Gemini API, eigener Key).
//
// Config-Hilfe: Der Admin beschreibt, was er erreichen will. Die KI ändert nichts selbst, sie sucht nur die
// passende Einstellung und schlägt einen Wert vor. Der Launcher öffnet die Datei und hebt das Feld hervor.
//
// Ablauf pro Nachricht (zwei Anfragen):
//  1. Katalog aller Config-Dateien (Pfad, Gruppen, Namen der Optionen) -> die KI wählt bis zu 6 Dateien
//  2. Einstellungen dieser Dateien (Wert, Typ, erlaubte Werte, Beschreibung) -> Antwort und Vorschläge
// Jeder Vorschlag wird gegen die echte Datei geprüft. Was es nicht gibt, kommt nicht beim Admin an.

import { parseConfig } from './src/utils/configParser.js';

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
export const AI_FALLBACK_MODEL = 'gemini-2.5-flash';

const CATALOG_LIMIT = 90000;     // Zeichen für den Datei-Katalog (Schritt 1)
const DETAIL_LIMIT = 70000;      // Zeichen für die Einstellungen der gewählten Dateien (Schritt 2)
const MAX_FILES = 6;
const SECRET_KEY_RE = /(token|password|passwd|secret|api[_-]?key|webhook|auth)/i;

export const settingId = (item) => item.path.join(' / ');

// Antwort der API in eine verständliche Meldung übersetzen
// Googles eigene Meldung kommt mit dazu, damit man sieht, was los ist
function apiError(status, body) {
  const msg = String(body?.error?.message || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  const detail = msg ? ` (Google: ${msg})` : ` (Fehler ${status})`;
  let text;
  if (status === 400 && /api key/i.test(msg)) text = 'Der API-Key ist ungültig. Prüfe ihn in den KI-Einstellungen.';
  else if (status === 401 || status === 403) text = `Der API-Key wird abgelehnt. Prüfe ihn in den KI-Einstellungen.${detail}`;
  else if (status === 404) text = `Das Modell gibt es nicht (mehr). Wähle in den KI-Einstellungen ein anderes.${detail}`;
  else if (status === 429) text = `Das Gratis-Limit ist gerade erreicht. Warte eine Minute und versuche es noch einmal.${detail}`;
  else if (status >= 500) text = `Der KI-Dienst ist gerade überlastet oder gestört. Versuche es gleich noch einmal.${detail}`;
  else text = msg || `Fehler ${status}`;
  const err = new Error(text);
  err.status = status;
  return err;
}

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const isTransient = (status) => status === 500 || status === 502 || status === 503 || status === 504;

// Bei kurzzeitigen Störungen (überlastet, 5xx) bis zu zweimal mit Pause wiederholen
async function request(apiKey, pathPart, options = {}) {
  const delays = [1500, 4000];
  for (let attempt = 0; ; attempt++) {
    try {
      return await requestOnce(apiKey, pathPart, options);
    } catch (err) {
      if (!isTransient(err.status) || attempt >= delays.length) throw err;
      await wait(delays[attempt]);
    }
  }
}

async function requestOnce(apiKey, pathPart, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(`${API_BASE}/${pathPart}`, {
      method,
      // Der Key geht im Header mit, nicht in der Adresse
      headers: { 'x-goog-api-key': apiKey, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(90000)
    });
  } catch (err) {
    throw new Error(err?.name === 'TimeoutError' ? 'Die KI hat zu lange gebraucht. Versuche es noch einmal.' : 'Keine Verbindung zum KI-Dienst. Bist du online?');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw apiError(res.status, data);
  return data;
}

// Modelle, die Text erzeugen können. Vorauswahl: das neueste "flash"-Modell (schnell und im Gratis-Kontingent)
export async function listModels(apiKey) {
  const data = await request(apiKey, 'models?pageSize=200');
  const models = (data.models || [])
    .filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
    .map(m => ({ id: String(m.name || '').replace(/^models\//, ''), name: m.displayName || m.name }))
    .filter(m => /^gemini/i.test(m.id) && !/(image|tts|audio|live|embedding|vision|robotics|computer-use)/i.test(m.id));
  return models;
}

export function pickDefaultModel(models) {
  const version = (id) => parseFloat((id.match(/gemini-(\d+(?:\.\d+)?)/) || [])[1] || '0');
  const stable = models.filter(m => /^gemini-\d+(\.\d+)?-flash$/.test(m.id));
  const flash = models.filter(m => /flash/.test(m.id) && !/lite|preview|exp/.test(m.id));
  const pool = stable.length ? stable : flash.length ? flash : models;
  return [...pool].sort((a, b) => version(b.id) - version(a.id))[0]?.id || AI_FALLBACK_MODEL;
}

// Für die Dateiauswahl (Schritt 1) reicht das schnellste Modell: das neueste Flash-Lite
export function pickQuickModel(models, primary) {
  const version = (id) => parseFloat((id.match(/gemini-(\d+(?:\.\d+)?)/) || [])[1] || '0');
  const lite = (models || []).filter(m => /flash-lite/.test(m.id) && !/preview|exp/.test(m.id)).sort((a, b) => version(b.id) - version(a.id));
  return lite[0]?.id || primary;
}

// Ausweichmodelle: weitere Flash-Modelle (neueste zuerst), danach die Lite-Varianten. Jedes Modell hat eigene Limits.
export function pickFallbackModels(models, primary) {
  const version = (id) => parseFloat((id.match(/gemini-(\d+(?:\.\d+)?)/) || [])[1] || '0');
  const byVersion = (a, b) => version(b.id) - version(a.id);
  const others = (models || []).filter(m => m.id !== primary && !/preview|exp/.test(m.id));
  const flash = others.filter(m => /flash/.test(m.id) && !/lite/.test(m.id)).sort(byVersion);
  const lite = others.filter(m => /flash-lite/.test(m.id)).sort(byVersion);
  return [...flash, ...lite].map(m => m.id).slice(0, 3);
}

// Probiert die Modelle der Reihe nach. Gewechselt wird nur bei Überlastung, Limit oder fehlendem Modell.
export async function generateWithFallback(apiKey, models, args) {
  let lastError;
  for (const model of models) {
    try {
      return { model, json: await generateJson(apiKey, model, args) };
    } catch (err) {
      lastError = err;
      if (!(isTransient(err.status) || err.status === 429 || err.status === 404)) throw err;
    }
  }
  throw lastError;
}

// Neue Gemini-Modelle "denken" vor der Antwort, das dauert und kostet Tokens. Für diese Aufgabe reicht wenig.
// Gemini 2.x kennt thinkingBudget, ab Gemini 3 gibt es thinkingLevel. Lehnt ein Modell das ab, geht es ohne.
const noThinkingConfig = new Set();
function thinkingFor(model) {
  if (noThinkingConfig.has(model)) return null;
  const major = parseFloat((model.match(/gemini-(\d+(?:\.\d+)?)/) || [])[1] || '0');
  if (major >= 3) return { thinkingLevel: 'low' };
  if (major >= 2.5) return { thinkingBudget: 0 };
  return null;
}

async function generateJson(apiKey, model, { system, contents, schema }) {
  const send = (thinkingConfig) => request(apiKey, `models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    body: {
      systemInstruction: { parts: [{ text: system }] },
      contents,
      generationConfig: { temperature: 0.2, responseMimeType: 'application/json', responseSchema: schema, ...(thinkingConfig ? { thinkingConfig } : {}) }
    }
  });
  const thinking = thinkingFor(model);
  let data;
  try {
    data = await send(thinking);
  } catch (err) {
    if (!thinking || err.status !== 400) throw err;
    noThinkingConfig.add(model);
    data = await send(null);
  }
  const candidate = data.candidates?.[0];
  if (!candidate) throw new Error(data.promptFeedback?.blockReason ? 'Die KI hat die Anfrage abgelehnt.' : 'Die KI hat nicht geantwortet.');
  const text = (candidate.content?.parts || []).map(p => p.text || '').join('');
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('Die Antwort der KI war unvollständig. Versuche es noch einmal.');
  }
}

// Geheimnisse (Tokens, Keys) nie mitschicken
export function redactor(secrets) {
  const list = (secrets || []).map(s => String(s || '')).filter(s => s.length >= 6);
  return (text) => list.reduce((out, s) => out.split(s).join('[entfernt]'), String(text ?? ''));
}

const clip = (s, n) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

function displayValue(item) {
  if (SECRET_KEY_RE.test(item.key)) return '[verborgen]';
  if (item.valType === 'list') return clip(JSON.stringify(item.list.map(l => l.value)), 160);
  return clip(item.value, 120);
}

// Schritt 1: kompakte Übersicht, je Datei Gruppen und Namen der Optionen
function buildCatalog(files) {
  let perFile = 80;
  for (;;) {
    const lines = files.map(f => {
      const groups = new Map();
      for (const s of f.settings) {
        const group = s.path.length > 1 ? s.path.slice(0, -1).join('/') : '';
        if (!groups.has(group)) groups.set(group, []);
        groups.get(group).push(s.key);
      }
      let count = 0;
      const parts = [];
      for (const [group, keys] of groups) {
        const take = keys.slice(0, Math.max(0, perFile - count));
        count += take.length;
        if (take.length) parts.push(group ? `${group}: ${take.join(', ')}` : take.join(', '));
        if (count >= perFile) break;
      }
      const more = f.settings.length > count ? ` (+${f.settings.length - count} weitere)` : '';
      return `# ${f.path} [${f.settings.length}]\n${parts.join('; ')}${more}`;
    });
    const text = lines.join('\n');
    if (text.length <= CATALOG_LIMIT || perFile <= 8) return text.slice(0, CATALOG_LIMIT);
    perFile = Math.floor(perFile * 0.6);
  }
}

// Gruppenname einheitlich ("a.b", "a › b" und "a/b" meinen dasselbe)
const groupKey = (text) => String(text || '').split(/\s*›\s*|\.|\//).map(p => p.trim()).filter(Boolean).join('/');

// Schritt 2: Einstellungen der gewählten Dateien im Detail, mit den Beschreibungen der Gruppen
// (bei vielen Mods steht die Erklärung über der Gruppe, z. B. Serene Seasons "melt_percent")
function buildDetails(files) {
  const perFileBudget = Math.floor(DETAIL_LIMIT / Math.max(1, files.length));
  return files.map(f => {
    let out = `## ${f.path}\n`;
    let group = null;
    for (const s of f.settings) {
      const g = groupKey(s.path.slice(0, -1).join('/'));
      if (g !== group) {
        group = g;
        const desc = f.sections?.get(g);
        if (g) out += `### ${g}${desc ? ` | ${clip(desc, 500)}` : ''}\n`;
      }
      const opts = s.options ? ` | Werte: ${s.options.join(', ')}` : '';
      const desc = s.description ? ` | ${clip(s.description, 220)}` : '';
      const line = `- id: ${settingId(s)} | ${s.valType} | aktuell: ${displayValue(s)}${opts}${desc}\n`;
      if (out.length + line.length > perFileBudget) { out += '- (gekürzt)\n'; break; }
      out += line;
    }
    return out;
  }).join('\n');
}

const STEP1_SCHEMA = {
  type: 'OBJECT',
  properties: {
    files: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Pfade der Config-Dateien, die wahrscheinlich die passende Einstellung enthalten (höchstens 6, beste zuerst)' },
    answer: { type: 'STRING', description: 'Nur ausfüllen, wenn keine Config gebraucht wird (Rückfrage oder allgemeine Antwort), auf Deutsch' }
  },
  required: ['files']
};

const STEP2_SCHEMA = {
  type: 'OBJECT',
  properties: {
    reply: { type: 'STRING', description: 'Kurze Antwort auf Deutsch: was die Vorschläge bewirken, worauf man achten muss' },
    suggestions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          file: { type: 'STRING', description: 'Pfad der Datei genau wie angegeben' },
          id: { type: 'STRING', description: 'id der Einstellung genau wie angegeben' },
          value: { type: 'STRING', description: 'Vorgeschlagener Wert (bei Listen als JSON-Array)' },
          reason: { type: 'STRING', description: 'Ein Satz auf Deutsch, warum' },
          side: { type: 'STRING', enum: ['server', 'client', 'both'], description: 'Wo die Einstellung im Mehrspieler wirkt' }
        },
        required: ['file', 'id', 'value', 'reason', 'side']
      }
    }
  },
  required: ['reply', 'suggestions']
};

const SYSTEM = `Du hilfst dem Admin eines Minecraft-Servers (Fabric-Modpack) beim Einstellen von Mod-Configs.
Du änderst nichts selbst. Du findest die passende Einstellung und sagst, welchen Wert man setzen sollte.
Antworte immer auf Deutsch, kurz und konkret. Nutze nur Dateien und Einstellungen, die dir genannt werden.
Erfinde keine Optionen. Wenn es keine passende Einstellung gibt, sag das ehrlich und nenne, ob eine Mod dafür fehlt.
Bei Werten mit vorgegebener Auswahl nimm nur einen der erlaubten Werte. Schlage höchstens 5 Änderungen vor.

Die Dateien stammen aus der Client-Instanz des Modpacks. Auf dem Server liegen dieselben Dateien unter demselben Pfad.
Gib bei jedem Vorschlag an, wo er im Mehrspieler wirkt (side):
- server: der Server berechnet es, die Datei beim Spieler ist dafür egal. Beispiele: Welt- und Strukturgenerierung,
  Wetter, Jahreszeiten, Schnee und Eis, Wachstum, Mob-Spawns, Schaden, Loot, Handel, Gamerules, Befehle, Spielregeln.
- client: wirkt nur auf dem Rechner des Spielers. Beispiele: Grafik, Shader, Partikel, HUD, Menüs, Tastenbelegung,
  Sound, Kamera, Leistung beim Spieler, Karten- und Minimap-Anzeige.
- both: muss auf Server und Spieler gleich sein (z. B. Inhalte, die beide Seiten kennen müssen).
Ist eine Datei nur für den Server (Name enthält "server" oder "common" und es geht um Spielregeln), ist es server.`;

// Zusatz, wenn nicht der Server-Admin fragt
const AUDIENCE = {
  server: '\n\nDiese Dateien stammen direkt vom Server (nicht aus der Client-Instanz). Änderungen werden auf dem Server gemacht.',
  player: '\n\nEs fragt ein Spieler, nicht der Admin. Er kann nur seine eigenen Dateien ändern. Wirkt etwas nur auf dem Server, sag ihm das (side server).',
  instance: '\n\nEs fragt ein Spieler zu seiner eigenen Instanz, nicht der Admin eines Servers. Im Einzelspieler wirken alle diese Dateien.'
};

export function historyContents(messages, redact) {
  return (messages || []).slice(-10).map(m => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: redact(clip(m.text, 4000)) }]
  }));
}

// files: [{ path, name }], readFile(path) -> Text
export async function configAssist({ apiKey, model, quickModel, fallbackModels = [], messages, files, readFile, secrets, mods = [], audience = 'admin', onProgress = () => {} }) {
  const modList = mods.length ? `\n\nInstallierte Mods (Dateinamen): ${mods.join(', ').slice(0, 12000)}` : '';
  const system = `${SYSTEM}${AUDIENCE[audience] || ''}${modList}`;
  if (!apiKey) throw new Error('Es ist noch kein API-Key eingetragen.');
  const redact = redactor(secrets);
  const question = messages?.[messages.length - 1]?.text || '';
  if (!question.trim()) throw new Error('Schreib, was du einstellen möchtest.');

  // Alle Configs einlesen (Dateien ohne Einstellungen fallen weg)
  const parsed = [];
  for (const file of files) {
    try {
      const { items } = parseConfig(file.name, await readFile(file.path));
      const settings = items.filter(i => i.type === 'setting');
      const sections = new Map(items.filter(i => i.type === 'section' && i.description).map(i => [groupKey(i.title), i.description]));
      if (settings.length) parsed.push({ path: file.path, settings, sections });
    } catch (_e) { /* unlesbare Datei überspringen */ }
  }
  if (!parsed.length) {
    return { reply: 'Hier gibt es noch keine Configs. Starte das Spiel (oder beim Modpack "Lokal testen") einmal, damit die Mods ihre Configs anlegen.', suggestions: [] };
  }

  const history = historyContents(messages.slice(0, -1), redact);
  let models = [model, ...fallbackModels.filter(m => m && m !== model)];
  onProgress('files');
  // Schritt 1 mit dem schnellen Modell, bei Problemen weiter mit den anderen
  const quickModels = quickModel && quickModel !== model ? [quickModel, ...models] : models;
  const first = await generateWithFallback(apiKey, quickModels, {
    system,
    schema: STEP1_SCHEMA,
    contents: [...history, {
      role: 'user',
      parts: [{ text: redact(`Vorhandene Config-Dateien (Pfad [Anzahl Einstellungen], dann Gruppen und Namen der Optionen):\n${buildCatalog(parsed)}\n\nWunsch des Admins: ${question}\n\nWelche Dateien enthalten wahrscheinlich die passende Einstellung?`) }]
    }]
  });

  const step1 = first.json;
  // War das Hauptmodell schon überlastet, gleich mit dem Modell weiter, das geantwortet hat
  if (first.model !== quickModel) models = [first.model, ...models.filter(m => m !== first.model)];
  const chosen = (step1.files || [])
    .map(p => parsed.find(f => f.path === p) || parsed.find(f => f.path.endsWith(`/${p}`) || f.path.endsWith(p)))
    .filter(Boolean)
    .filter((f, k, arr) => arr.indexOf(f) === k)
    .slice(0, MAX_FILES);
  if (!chosen.length) {
    return { reply: step1.answer || 'Dazu habe ich keine passende Config gefunden. Beschreib genauer, was du ändern möchtest, oder nenne die Mod.', suggestions: [], model: first.model, fallback: false };
  }

  onProgress('settings', chosen.map(f => f.path));
  const second = await generateWithFallback(apiKey, models, {
    system,
    schema: STEP2_SCHEMA,
    contents: [...history, {
      role: 'user',
      parts: [{ text: redact(`Einstellungen der passenden Dateien:\n${buildDetails(chosen)}\n\nWunsch des Admins: ${question}\n\nWelche Einstellungen sollte er wie setzen? Gib file und id genau wie oben an.`) }]
    }]
  });

  const step2 = second.json;
  const usedModel = second.model;

  // Vorschläge gegen die echten Dateien prüfen
  const suggestions = [];
  for (const s of step2.suggestions || []) {
    const file = chosen.find(f => f.path === s.file) || chosen.find(f => f.path.endsWith(s.file || '\u0000'));
    const setting = file?.settings.find(x => settingId(x) === s.id) || file?.settings.find(x => x.key === s.id);
    if (!file || !setting) continue;
    let value = String(s.value ?? '');
    if (setting.options && !setting.options.includes(value)) {
      const match = setting.options.find(o => o.toLowerCase() === value.toLowerCase());
      if (!match) continue;
      value = match;
    }
    if (setting.valType === 'boolean') value = /^(true|an|ja|1|on)$/i.test(value) ? 'true' : /^(false|aus|nein|0|off)$/i.test(value) ? 'false' : value;
    suggestions.push({
      side: ['server', 'client', 'both'].includes(s.side) ? s.side : 'client',
      file: file.path,
      id: settingId(setting),
      key: setting.key,
      valType: setting.valType,
      current: setting.valType === 'list' ? JSON.stringify(setting.list.map(l => l.value)) : String(setting.value),
      value,
      reason: String(s.reason || '')
    });
    if (suggestions.length >= 5) break;
  }
  const dropped = (step2.suggestions || []).length - suggestions.length;
  let reply = String(step2.reply || '').trim();
  if (dropped > 0 && !suggestions.length) reply += `${reply ? '\n\n' : ''}Die vorgeschlagenen Einstellungen gibt es in deinen Dateien nicht, deshalb zeige ich sie nicht an.`;
  return { reply, suggestions, model: usedModel, fallback: usedModel !== model };
}
