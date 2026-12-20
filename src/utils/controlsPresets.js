// Reine Vergleiche für die Tastenvorgaben des Modpacks (ohne React, gut testbar).
// controls = { keys, controller, radial }, je { id: { value, force } }
import { sameText } from './padInput.js';

export const AREAS = ['keys', 'controller', 'radial'];

export function countPresets(controls) {
  return AREAS.reduce((n, a) => n + Object.keys(controls?.[a] || {}).length, 0);
}

// Das Auswahlrad ist JSON-Text und Controller-Belegungen können es auch sein: inhaltlich vergleichen, nicht Zeichen für Zeichen
export function sameValue(area, a, b) {
  if (a === b) return true;
  if (area === 'controller') return sameText(a, b);
  if (area !== 'radial') return false;
  try { return JSON.stringify(JSON.parse(a)) === JSON.stringify(JSON.parse(b)); } catch { return false; }
}

// Vorgabe weicht von der aktuell eingestellten Taste ab (aktueller Wert null = unbekannt, zählt nicht)
export function isStale(area, preset, current) {
  return Boolean(preset) && current !== null && current !== undefined && !sameValue(area, preset.value, current);
}

// current = { keys: { id: wert }, controller: { id: wert }, radial: { menu: wert } }
// Nur Vorgaben, die es gibt und deren aktueller Wert bekannt ist
export function findStale(controls, current) {
  const out = [];
  for (const area of AREAS) {
    for (const [id, preset] of Object.entries(controls?.[area] || {})) {
      const now = current?.[area]?.[id];
      if (isStale(area, preset, now ?? null)) out.push({ area, id, preset: preset.value, current: now });
    }
  }
  return out;
}

// Entwurf gegen den veröffentlichten Stand. null = veröffentlichter Stand unbekannt.
export function diffPresets(draft, published) {
  if (!published || typeof published !== 'object') return null;
  let added = 0; let removed = 0; let changed = 0;
  for (const area of AREAS) {
    const d = draft?.[area] || {};
    const p = published[area] || {};
    for (const id of Object.keys(d)) {
      if (!(id in p)) added += 1;
      else if (!sameValue(area, d[id]?.value, p[id]?.value) || Boolean(d[id]?.force) !== Boolean(p[id]?.force)) changed += 1;
    }
    for (const id of Object.keys(p)) if (!(id in d)) removed += 1;
  }
  return { added, removed, changed, total: added + removed + changed };
}

// Text für die Nachfrage vorm Hochladen; nameOf(item) und labelOf(item, wert) liefert die Oberfläche
export function staleSummary(list, nameOf, labelOf, max = 3) {
  if (!list.length) return '';
  const head = list.length === 1 ? 'Bei 1 Aktion steht eine andere Taste in der Vorgabe: ' : `Bei ${list.length} Aktionen steht eine andere Taste in der Vorgabe: `;
  const parts = list.slice(0, max).map(item => `${nameOf(item)} (Vorgabe ${labelOf(item, item.preset)}, eingestellt ${labelOf(item, item.current)})`);
  const rest = list.length - max;
  return `${head}${parts.join(', ')}${rest > 0 ? ` und ${rest} weitere` : ''}.`;
}
