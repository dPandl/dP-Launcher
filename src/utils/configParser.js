// Liest Mod-Configs (JSON, JSON5, JSONC, TOML, YAML, Properties) für den grafischen Editor.
//
// Jede Einstellung merkt sich, an welcher Stelle im Text ihr Wert steht (start/end). Geändert wird
// nur dieses Stück, alles andere (Kommentare, Einrückung, Reihenfolge) bleibt genau wie es war.
//
// parseConfig(name, text) -> { format, items }
//   items: { type: 'section', title, depth, description }
//        | { type: 'setting', key, path, depth, value, valType, start, end, quote, list, options, description }
//   valType: 'boolean' | 'number' | 'string' | 'list'  (bei 'list' steht in list: [{ value, valType }])
// applyConfigEdit(text, item, newValue) -> neuer Text   (bei Listen ist newValue ein Array aus Texten)

const NUMBER_RE = /^[+-]?(\d[\d_]*\.?[\d_]*|\.\d[\d_]*)([eE][+-]?\d+)?$/;

export function detectConfigFormat(name = '') {
  const n = String(name).toLowerCase();
  if (/\.(json5?|jsonc|mcmeta)$/.test(n)) return 'json';
  if (n.endsWith('.toml')) return 'toml';
  if (/\.ya?ml$/.test(n)) return 'yaml';
  return 'properties';
}

const scalarType = (raw) => {
  const t = String(raw).trim().toLowerCase();
  if (t === 'true' || t === 'false') return 'boolean';
  if (NUMBER_RE.test(String(raw).trim())) return 'number';
  return 'string';
};

// "Allowed Values: A, B, C" (Forge/NeoForge) oder "Options: A, B" -> Auswahlliste
function optionsFromComment(text) {
  const m = String(text || '').match(/(?:allowed values|options|values|possible values)\s*:\s*([^\n]+)/i);
  if (!m) return null;
  const opts = m[1].split(/\s*[,|]\s*/).map(s => s.replace(/^["']|["'.]$/g, '').trim()).filter(Boolean);
  return opts.length >= 2 && opts.length <= 40 && opts.every(o => o.length <= 60 && !/\s{2,}/.test(o)) ? opts : null;
}

// Java schreibt beim Speichern einer .properties-Datei das Datum als Kommentar dazu ("Fri Nov 13 19:40:16 CET 2026")
const SAVE_DATE_RE = /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{1,2} \d{2}:\d{2}:\d{2} \S+ \d{4}$/;

function cleanComment(lines) {
  return lines.map(l => l.trim()).filter(l => l && !SAVE_DATE_RE.test(l)).join('\n');
}

// ─── JSON, JSON5, JSONC ─────────────────────────────────────────────────────

function parseJsonTree(text) {
  let i = 0;
  let comments = [];

  const skip = () => {
    for (;;) {
      while (i < text.length && /\s/.test(text[i])) i++;
      if (text.startsWith('//', i)) {
        const end = text.indexOf('\n', i);
        const stop = end < 0 ? text.length : end;
        comments.push(text.slice(i + 2, stop).replace(/^\/+/, ''));
        i = stop;
      } else if (text.startsWith('/*', i)) {
        const end = text.indexOf('*/', i + 2);
        const stop = end < 0 ? text.length : end;
        text.slice(i + 2, stop).split(/\r?\n/).forEach(l => comments.push(l.replace(/^\s*\*+\s?/, '')));
        i = stop + 2;
      } else if (text.startsWith('#', i)) {
        // Manche Mods schreiben #-Kommentare in ihr JSON5
        const end = text.indexOf('\n', i);
        const stop = end < 0 ? text.length : end;
        comments.push(text.slice(i + 1, stop));
        i = stop;
      } else return;
    }
  };
  const takeComment = () => { const c = cleanComment(comments); comments = []; return c; };
  const fail = (msg) => { throw new Error(`${msg} (Zeichen ${i})`); };

  const readString = () => {
    const q = text[i];
    const start = i;
    i++;
    let out = '';
    while (i < text.length && text[i] !== q) {
      if (text[i] === '\\') {
        const n = text[i + 1];
        const map = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', '"': '"', "'": "'", '\\': '\\', '/': '/' };
        if (n === 'u') { out += String.fromCharCode(parseInt(text.slice(i + 2, i + 6), 16)); i += 6; continue; }
        out += map[n] ?? n;
        i += 2;
        continue;
      }
      out += text[i++];
    }
    if (text[i] !== q) fail('Text ohne Ende');
    i++;
    return { value: out, start, end: i, quote: q };
  };

  const readKey = () => {
    if (text[i] === '"' || text[i] === "'") return readString().value;
    const m = text.slice(i).match(/^[^\s:,{}[\]]+/);
    if (!m) fail('Schlüssel erwartet');
    i += m[0].length;
    return m[0];
  };

  const readValue = () => {
    skip();
    const ch = text[i];
    if (ch === '{') {
      const start = i++;
      const entries = [];
      for (;;) {
        skip();
        if (text[i] === '}') { i++; break; }
        if (i >= text.length) fail('Objekt ohne Ende');
        const comment = takeComment();
        const key = readKey();
        skip();
        if (text[i] !== ':') fail('":" erwartet');
        i++;
        const extra = (skip(), takeComment());
        const node = readValue();
        entries.push({ key, node, comment: [comment, extra].filter(Boolean).join('\n') });
        skip();
        if (text[i] === ',') i++;
      }
      return { type: 'object', entries, start, end: i };
    }
    if (ch === '[') {
      const start = i++;
      const elements = [];
      for (;;) {
        skip();
        if (text[i] === ']') { i++; break; }
        if (i >= text.length) fail('Liste ohne Ende');
        takeComment();
        elements.push(readValue());
        skip();
        if (text[i] === ',') i++;
      }
      return { type: 'array', elements, start, end: i };
    }
    if (ch === '"' || ch === "'") return { type: 'prim', valType: 'string', ...readString() };
    const m = text.slice(i).match(/^[^\s,\]}/]+/);
    if (!m) fail('Wert erwartet');
    const start = i;
    i += m[0].length;
    const raw = m[0];
    const valType = raw === 'null' ? 'null' : scalarType(raw);
    return { type: 'prim', valType, value: raw, start, end: i, quote: '' };
  };

  const root = readValue();
  return root;
}

// Felder wie "_info", "_comment" oder "//" sind in JSON nur Hinweise für den Leser, keine Einstellungen
const NOTE_KEY = /^(?:_+(?:info|comments?|notes?|readme|help|description|desc|docs?|about)?_*|\/\/.*|#.*|(?:comments?|notes?|readme)_*)$/i;
const isNoteEntry = (key, node) => NOTE_KEY.test(String(key)) && (
  (node.type === 'prim' && node.valType === 'string') ||
  (node.type === 'array' && node.elements.length && node.elements.every(el => el.type === 'prim' && el.valType === 'string'))
);
const noteText = (node) => node.type === 'array' ? node.elements.map(el => el.value).join('\n') : String(node.value);

function jsonItems(text) {
  const items = [];
  const root = parseJsonTree(text);

  const walk = (node, path, depth, comment) => {
    const key = path[path.length - 1];
    if (node.type === 'object') {
      if (path.length) items.push({ type: 'section', title: path.join(' › '), depth: depth - 1, description: comment });
      node.entries.forEach(e => {
        if (isNoteEntry(e.key, e.node)) items.push({ type: 'note', text: noteText(e.node), depth });
        else walk(e.node, [...path, e.key], depth + 1, e.comment);
      });
    } else if (node.type === 'array') {
      const prims = node.elements.every(el => el.type === 'prim');
      if (prims && path.length) {
        items.push({
          type: 'setting', key, path, depth, valType: 'list', start: node.start, end: node.end,
          list: node.elements.map(el => ({ value: el.value, valType: el.valType === 'null' ? 'string' : el.valType })),
          description: comment
        });
      } else {
        node.elements.forEach((el, idx) => walk(el, [...path.slice(0, -1), `${key ?? 'Eintrag'} ${idx + 1}`], depth, idx === 0 ? comment : ''));
      }
    } else if (path.length) {
      items.push({
        type: 'setting', key, path, depth, value: node.value, valType: node.valType === 'null' ? 'string' : node.valType,
        isNull: node.valType === 'null', start: node.start, end: node.end, quote: node.quote,
        options: optionsFromComment(comment), description: comment
      });
    }
  };
  walk(root, [], 0, '');
  return items;
}

// ─── TOML ───────────────────────────────────────────────────────────────────

// Liest einen einzelnen Wert ab Position p (Text, Zahl, Liste ...). Gibt null zurück, wenn er zu
// verschachtelt für den Editor ist (Tabellen in Listen, mehrzeilige Texte).
function readTomlValue(text, p) {
  const ch = text[p];
  if (text.startsWith('"""', p) || text.startsWith("'''", p)) return null;
  if (ch === '"' || ch === "'") {
    let j = p + 1;
    let out = '';
    while (j < text.length && text[j] !== ch && text[j] !== '\n') {
      if (ch === '"' && text[j] === '\\') {
        const n = text[j + 1];
        const map = { n: '\n', t: '\t', r: '\r', '"': '"', '\\': '\\' };
        if (n === 'u') { out += String.fromCharCode(parseInt(text.slice(j + 2, j + 6), 16)); j += 6; continue; }
        out += map[n] ?? n;
        j += 2;
        continue;
      }
      out += text[j++];
    }
    if (text[j] !== ch) return null;
    return { value: out, valType: 'string', start: p, end: j + 1, quote: ch };
  }
  if (ch === '[') {
    const list = [];
    let j = p + 1;
    for (;;) {
      while (j < text.length && /[\s,]/.test(text[j])) j++;
      if (text[j] === '#') { const nl = text.indexOf('\n', j); j = nl < 0 ? text.length : nl; continue; }
      if (text[j] === ']') return { valType: 'list', list, start: p, end: j + 1 };
      if (j >= text.length || text[j] === '[' || text[j] === '{') return null;
      const el = readTomlValue(text, j);
      if (!el || el.valType === 'list') return null;
      list.push({ value: el.value, valType: el.valType });
      j = el.end;
    }
  }
  if (ch === '{') return null;
  const m = text.slice(p).match(/^[^\s,\]#]+/);
  if (!m) return null;
  return { value: m[0], valType: scalarType(m[0]), start: p, end: p + m[0].length, quote: '' };
}

const TOML_KEY = String.raw`(?:"[^"\n]*"|'[^'\n]*'|[A-Za-z0-9_-]+)`;
const TOML_LINE = new RegExp(String.raw`^([ \t]*)(${TOML_KEY}(?:[ \t]*\.[ \t]*${TOML_KEY})*)[ \t]*=[ \t]*`);
const unquoteKey = (k) => k.split(/\s*\.\s*(?=(?:[^"']|"[^"]*"|'[^']*')*$)/).map(s => s.replace(/^["']|["']$/g, '')).join('.');

function tomlItems(text) {
  const items = [];
  let comments = [];
  let section = '';
  const arrayCounts = {};
  let p = 0;
  while (p < text.length) {
    const nl = text.indexOf('\n', p);
    const lineEnd = nl < 0 ? text.length : nl;
    const line = text.slice(p, lineEnd).replace(/\r$/, '');
    const trimmed = line.trim();
    let next = lineEnd + 1;

    if (trimmed.startsWith('#')) {
      comments.push(trimmed.replace(/^#+\s?/, ''));
    } else if (!trimmed) {
      // Leerzeile: der Kommentar davor gehört zu nichts mehr (außer er steht direkt über einem Abschnitt)
      if (comments.length && items.length) comments = [];
    } else if (/^\[\[.+\]\]/.test(trimmed)) {
      const name = unquoteKey(trimmed.replace(/^\[\[\s*|\s*\]\].*$/g, ''));
      arrayCounts[name] = (arrayCounts[name] || 0) + 1;
      section = `${name} ${arrayCounts[name]}`;
      items.push({ type: 'section', title: section.split('.').join(' › '), depth: name.split('.').length - 1, description: cleanComment(comments) });
      comments = [];
    } else if (/^\[.+\]/.test(trimmed)) {
      section = unquoteKey(trimmed.replace(/^\[\s*|\s*\].*$/g, ''));
      items.push({ type: 'section', title: section.split('.').join(' › '), depth: section.split('.').length - 1, description: cleanComment(comments) });
      comments = [];
    } else {
      const m = line.match(TOML_LINE);
      if (m) {
        const valueStart = p + m[0].length;
        const parsed = readTomlValue(text, valueStart);
        const key = unquoteKey(m[2]);
        const description = cleanComment(comments);
        comments = [];
        if (parsed) {
          const depth = section ? section.split('.').length : 0;
          items.push({
            type: 'setting', key, path: [section, key].filter(Boolean), depth, ...parsed,
            options: parsed.valType === 'list' ? null : optionsFromComment(description), description
          });
          // Mehrzeilige Listen: hinter dem Ende weiterlesen
          if (parsed.end > lineEnd) {
            const after = text.indexOf('\n', parsed.end);
            next = after < 0 ? text.length : after + 1;
          }
        } else {
          // Für den Editor zu verschachtelt: überspringen, bleibt im Quelltext bearbeitbar
          const tripleQuote = text.slice(valueStart, valueStart + 3);
          if (tripleQuote === '"""' || tripleQuote === "'''") {
            const close = text.indexOf(tripleQuote, valueStart + 3);
            const after = close < 0 ? -1 : text.indexOf('\n', close + 3);
            next = after < 0 ? text.length : after + 1;
          }
        }
      } else comments = [];
    }
    p = next;
  }
  return items;
}

// ─── YAML ───────────────────────────────────────────────────────────────────

// Kommentar am Zeilenende abtrennen (ein # mit Leerzeichen davor, nicht in Anführungszeichen)
function splitYamlComment(s) {
  let q = null;
  for (let k = 0; k < s.length; k++) {
    const c = s[k];
    if (q) { if (c === q) q = null; continue; }
    if (c === '"' || c === "'") { if (k === 0 || /\s/.test(s[k - 1])) q = c; continue; }
    if (c === '#' && (k === 0 || /\s/.test(s[k - 1]))) return { value: s.slice(0, k).replace(/\s+$/, ''), comment: s.slice(k + 1).trim() };
  }
  return { value: s.replace(/\s+$/, ''), comment: '' };
}

function yamlScalar(raw, absStart) {
  const v = raw;
  if ((v.startsWith('"') && v.endsWith('"') && v.length >= 2) || (v.startsWith("'") && v.endsWith("'") && v.length >= 2)) {
    const q = v[0];
    const inner = q === '"' ? v.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\') : v.slice(1, -1).replace(/''/g, "'");
    return { value: inner, valType: 'string', quote: q, start: absStart, end: absStart + v.length };
  }
  const low = v.toLowerCase();
  const valType = (low === 'true' || low === 'false') ? 'boolean' : NUMBER_RE.test(v) ? 'number' : 'string';
  return { value: v, valType, quote: '', start: absStart, end: absStart + v.length };
}

function yamlItems(text) {
  const lines = [];
  let p = 0;
  while (p <= text.length) {
    const nl = text.indexOf('\n', p);
    const end = nl < 0 ? text.length : nl;
    lines.push({ start: p, text: text.slice(p, end).replace(/\r$/, '') });
    if (nl < 0) break;
    p = nl + 1;
  }
  const indentOf = (s) => s.match(/^ */)[0].length;
  const isBlank = (s) => !s.trim() || s.trim().startsWith('#');

  const items = [];
  const stack = []; // { indent, key }
  let comments = [];
  const KEY_RE = /^( *)("(?:[^"\\]|\\.)*"|'[^']*'|[^\s#'"\-?:,[\]{}][^#:]*?|-[^\s][^#:]*?)[ \t]*:(?:[ \t]+|$)(.*)$/;

  for (let n = 0; n < lines.length; n++) {
    const { text: line, start } = lines[n];
    const trimmed = line.trim();
    if (trimmed.startsWith('#')) { comments.push(trimmed.replace(/^#+\s?/, '')); continue; }
    // Leerzeile: der Kommentar davor gehört zu keiner Einstellung (oft ein Datei-Kopf)
    if (!trimmed || trimmed === '---' || trimmed === '...') { comments = []; continue; }
    const m = line.match(KEY_RE);
    if (!m || trimmed.startsWith('- ')) { comments = []; continue; }

    const indent = m[1].length;
    const key = m[2].replace(/^["']|["']$/g, '');
    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
    const path = [...stack.map(s => s.key), key];
    const depth = stack.length;
    const valueOffset = line.length - m[3].length;
    const { value: rawValue, comment: inline } = splitYamlComment(m[3]);
    const description = cleanComment([...comments, inline]);
    comments = [];

    if (!rawValue) {
      // Nächste echte Zeile: Liste ("- a") oder untergeordneter Abschnitt
      let k = n + 1;
      while (k < lines.length && isBlank(lines[k].text)) k++;
      const nextLine = lines[k]?.text || '';
      const nextIndent = indentOf(nextLine);
      if (k < lines.length && nextLine.trim().startsWith('- ') || nextLine.trim() === '-') {
        if (nextIndent < indent) continue;
        // Liste aus einfachen Werten: Zeilen "- wert" auf gleicher Einrückung
        const listItems = [];
        let last = k;
        let simple = true;
        let j = k;
        while (j < lines.length) {
          const t = lines[j].text;
          if (isBlank(t)) { j++; continue; }
          if (indentOf(t) !== nextIndent || !t.trim().startsWith('-')) {
            if (indentOf(t) > nextIndent) simple = false;
            else break;
            j++;
            continue;
          }
          const body = splitYamlComment(t.trim().replace(/^-\s?/, '')).value;
          if (KEY_RE.test(' '.repeat(nextIndent + 2) + body) || body.startsWith('[') || body.startsWith('{')) simple = false;
          listItems.push(yamlScalar(body, 0));
          last = j;
          j++;
        }
        if (simple) {
          const end = lines[last].start + lines[last].text.length;
          items.push({
            type: 'setting', key, path, depth, valType: 'list', start: lines[k].start, end, yamlIndent: nextIndent,
            list: listItems.map(li => ({ value: li.value, valType: li.valType, quote: li.quote })), description
          });
        }
        n = Math.max(n, last);
        continue;
      }
      if (k < lines.length && nextIndent > indent) {
        items.push({ type: 'section', title: path.join(' › '), depth, description });
        stack.push({ indent, key });
      }
      continue;
    }

    if (rawValue === '|' || rawValue === '>' || /^[|>][+-]?\d*$/.test(rawValue)) {
      // Mehrzeiliger Text: überspringen
      while (n + 1 < lines.length && (isBlank(lines[n + 1].text) || indentOf(lines[n + 1].text) > indent)) n++;
      continue;
    }
    if (rawValue.startsWith('{')) continue;
    if (rawValue.startsWith('[')) {
      if (!rawValue.endsWith(']')) continue;
      const inner = rawValue.slice(1, -1).trim();
      if (/[[\]{}]/.test(inner)) continue;
      const parts = inner ? inner.split(/\s*,\s*/) : [];
      items.push({
        type: 'setting', key, path, depth, valType: 'list', flow: true,
        start: start + valueOffset, end: start + valueOffset + rawValue.length,
        list: parts.map(s => { const sc = yamlScalar(s, 0); return { value: sc.value, valType: sc.valType, quote: sc.quote }; }),
        description
      });
      continue;
    }
    const sc = yamlScalar(rawValue, start + valueOffset);
    items.push({ type: 'setting', key, path, depth, ...sc, options: optionsFromComment(description), description });
  }
  return items;
}

// ─── Properties, options.txt und andere "schlüssel=wert"-Dateien ────────────

const PROPERTY_LINE = /^(\s*)([^=:\s#!][^=:]*?)\s*([=:])\s*(.*)$/;
const COMMENT_MARK = /^(#+|!+|\/\/+)\s?/;
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Java sammelt beim Speichern alle Erklärungen als Datei-Kopf über der ersten Einstellung. Zeilen wie
// "weather.city: ..." gehören zu dieser Einstellung, der Rest ist ein Hinweis zur ganzen Datei.
function splitPropertiesHeader(lines, keys) {
  const known = [...keys].sort((a, b) => b.length - a.length);
  const anyKey = known.map(escapeRe).join('|');
  const lead = new RegExp(`^(${anyKey})((?:/[\\w-]+)*)(?=[\\s:]|$)\\s*:?\\s*`);
  const byKey = {};
  const rest = [];
  for (const line of lines) {
    // Mehrere Einstellungen in einer Zeile: "a: ..., b: ..."
    for (const part of line.trim().split(new RegExp(`,\\s+(?=(?:${anyKey})(?:/[\\w-]+)*[\\s:])`))) {
      const m = part.match(lead);
      if (!m) { rest.push(part); continue; }
      const prefix = m[1].slice(0, m[1].lastIndexOf('.') + 1);
      // "weather.lat/lon" meint weather.lat und weather.lon
      for (const key of [m[1], ...m[2].split('/').filter(Boolean).map(name => prefix + name)]) {
        if (keys.has(key)) (byKey[key] ||= []).push(part.slice(m[0].length) || part);
      }
    }
  }
  return { byKey, rest };
}

function readPropertiesHeader(text) {
  const keys = new Set();
  const header = [];
  let first = null;
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\r$/, '');
    const trimmed = line.trim();
    if (/^(#|!|\/\/)/.test(trimmed)) { if (first === null) header.push(trimmed.replace(COMMENT_MARK, '')); continue; }
    const m = trimmed && line.match(PROPERTY_LINE);
    if (m) { keys.add(m[2]); first ??= m[2]; } else if (first === null) header.length = 0;
  }
  if (first === null || !header.length) return null;
  const saved = header.findIndex(l => SAVE_DATE_RE.test(l.trim()));
  const lines = (saved < 0 ? header : header.slice(0, saved)).filter(l => l.trim());
  const split = splitPropertiesHeader(lines, keys);
  // Ohne Speicherdatum nur dann ein Datei-Kopf, wenn er mehrere andere Einstellungen erklärt
  if (saved < 0 && Object.keys(split.byKey).filter(k => k !== first).length < 2) return null;
  return { ...split, own: saved < 0 ? [] : header.slice(saved + 1) };
}

function propertiesItems(text) {
  const header = readPropertiesHeader(text);
  let seen = false;
  const items = [];
  if (header?.rest.length) items.push({ type: 'note', text: header.rest.join('\n'), depth: 0 });
  let comments = [];
  let p = 0;
  while (p < text.length) {
    const nl = text.indexOf('\n', p);
    const end = nl < 0 ? text.length : nl;
    const line = text.slice(p, end).replace(/\r$/, '');
    const trimmed = line.trim();
    if (trimmed.startsWith('#') || trimmed.startsWith('!') || trimmed.startsWith('//')) {
      comments.push(trimmed.replace(COMMENT_MARK, ''));
    } else if (/^\[.+\]$/.test(trimmed)) {
      items.push({ type: 'section', title: trimmed.slice(1, -1), depth: 0, description: cleanComment(comments) });
      comments = [];
    } else if (trimmed) {
      const m = line.match(PROPERTY_LINE);
      if (m) {
        const valueStart = p + line.length - m[4].length;
        const value = m[4].replace(/\s+$/, '');
        const description = cleanComment(header ? [...(header.byKey[m[2]] || []), ...(seen ? comments : header.own)] : comments);
        seen = true;
        items.push({
          type: 'setting', key: m[2], path: [m[2]], depth: 0, value, valType: scalarType(value), quote: '',
          start: valueStart, end: valueStart + value.length, options: optionsFromComment(description), description
        });
      }
      comments = [];
    } else comments = [];
    p = end + 1;
  }
  return items;
}

// ─── Gemeinsam ──────────────────────────────────────────────────────────────

// Abschnitte ohne eigene Einstellungen (auch nicht in Unterabschnitten) ausblenden
function dropEmptySections(items) {
  const keep = new Array(items.length).fill(true);
  for (let k = 0; k < items.length; k++) {
    if (items[k].type !== 'section') continue;
    let has = false;
    for (let j = k + 1; j < items.length; j++) {
      if (items[j].type === 'section' && items[j].depth <= items[k].depth) break;
      if (items[j].type === 'setting') { has = true; break; }
    }
    keep[k] = has;
  }
  return items.filter((_, k) => keep[k]);
}

export function parseConfig(name, text) {
  const format = detectConfigFormat(name);
  const content = String(text ?? '');
  try {
    let items;
    if (format === 'json') items = content.trim() ? jsonItems(content) : [];
    else if (format === 'toml') items = tomlItems(content);
    else if (format === 'yaml') items = yamlItems(content);
    else items = propertiesItems(content);
    return { format, items: dropEmptySections(items) };
  } catch (err) {
    return { format, items: [], error: err.message };
  }
}

// ─── Ändern ─────────────────────────────────────────────────────────────────

const yamlNeedsQuotes = (v) => v === '' || /^[\s\-?:,[\]{}#&*!|>'"%@`]/.test(v) || /:\s|\s#|\s$/.test(v) || /^(true|false|null|~|yes|no|on|off)$/i.test(v) || NUMBER_RE.test(v);

function formatScalar(format, valType, quote, value, isNull) {
  const v = String(value);
  if (valType === 'boolean' || valType === 'number') return v;
  if (format === 'json') {
    if (isNull && v === 'null') return 'null';
    if (quote === "'") return `'${v.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
    return JSON.stringify(v);
  }
  if (format === 'toml') {
    if (quote === "'" && !v.includes("'")) return `'${v}'`;
    if (quote === '' && v) return v;
    return JSON.stringify(v);
  }
  if (format === 'yaml') {
    if (quote === "'") return `'${v.replace(/'/g, "''")}'`;
    if (quote === '"' || yamlNeedsQuotes(v)) return JSON.stringify(v);
    return v;
  }
  return v;
}

// Typ eines neuen Listeneintrags: wie die anderen Einträge, sonst nach Inhalt
function listElementType(list, value) {
  const known = list.map(l => l.valType).find(Boolean);
  if (known === 'number' && NUMBER_RE.test(value)) return 'number';
  if (known === 'boolean' && /^(true|false)$/i.test(value)) return 'boolean';
  if (known === 'string' || known) return 'string';
  return scalarType(value);
}

export function applyConfigEdit(text, item, newValue) {
  const format = item.format || detectConfigFormat(item.fileName || '');
  let replacement;
  if (item.valType === 'list') {
    const values = (Array.isArray(newValue) ? newValue : []).map(String);
    const typed = values.map(v => ({ v, t: listElementType(item.list || [], v) }));
    // Anführungszeichen wie bei den bisherigen Einträgen
    const yamlQuote = (item.list || []).find(l => l.valType === 'string')?.quote || '';
    if (format === 'yaml' && !item.flow) {
      const pad = ' '.repeat(item.yamlIndent || 0);
      if (!typed.length) {
        // Leere Liste als [] direkt hinter den Schlüssel: Zeilenumbruch davor entfernen
        const before = text.slice(0, item.start).replace(/[ \t]*\r?\n[ \t]*$/, '');
        return `${before} []${text.slice(item.end)}`;
      }
      const eol = text.includes('\r\n') ? '\r\n' : '\n';
      replacement = typed.map(({ v, t }) => `${pad}- ${formatScalar('yaml', t, yamlQuote, v)}`).join(eol);
      const lineStart = text.lastIndexOf('\n', item.start - 1) + 1;
      return text.slice(0, lineStart) + replacement + text.slice(item.end);
    }
    const quote = format === 'yaml' ? yamlQuote : '"';
    const parts = typed.map(({ v, t }) => formatScalar(format, t, quote, v));
    // Aufbau der bisherigen Liste übernehmen: mehrzeilig mit Einrückung, "[ a ]" oder "[a]"
    const original = text.slice(item.start, item.end);
    const multi = original.match(/^\[[ \t]*\r?\n([ \t]*)[\s\S]*?\r?\n([ \t]*)\]$/);
    if (multi && parts.length) {
      const nl = original.includes('\r\n') ? '\r\n' : '\n';
      const trailing = /,\s*\]$/.test(original) ? ',' : '';
      replacement = `[${nl}${multi[1]}${parts.join(`,${nl}${multi[1]}`)}${trailing}${nl}${multi[2]}]`;
    } else {
      const pad = /^\[ /.test(original) && parts.length ? ' ' : '';
      replacement = `[${pad}${parts.join(', ')}${pad}]`;
    }
  } else {
    replacement = formatScalar(format, item.valType, item.quote ?? '', newValue, item.isNull);
  }
  return text.slice(0, item.start) + replacement + text.slice(item.end);
}

// Lesbarer Name für einen Schlüssel: "hidden_fluid_culling" -> "Hidden fluid culling",
// "ironBrushTickRate" -> "Iron brush tick rate". Abkürzungen wie "GL" oder "FPS" bleiben groß.
export function prettifyConfigKey(key) {
  const words = String(key ?? '')
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/[_\-.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map((w, k) => (/^[A-Z\d]{2,}$/.test(w) ? w : k === 0 ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase()));
  return words.join(' ') || String(key ?? '');
}
