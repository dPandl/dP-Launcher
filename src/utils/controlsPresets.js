// Reine Vergleiche für die Tastenvorgaben des Modpacks (ohne React, gut testbar).
// controls = { keys: {…}, dpcontroller: { layout, bindings, flyBindings, modBindings, wheels } }, je { id: { value, force } }
import { sameInputs, strictInputs } from './padInput.js';

// Bereiche der Controller-Mod dPController (stehen unter controls.dpcontroller)
export const BIND_AREAS = ['bindings', 'flyBindings', 'modBindings'];
export const PAD_AREAS = ['layout', ...BIND_AREAS, 'wheels'];
export const AREAS = ['keys', ...PAD_AREAS];

const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
export function presetsIn(controls, area) {
  const list = area === 'keys' ? controls?.keys : controls?.dpcontroller?.[area];
  return isObject(list) ? list : {};
}

export function countPresets(controls) {
  return AREAS.reduce((n, a) => n + Object.keys(presetsIn(controls, a)).length, 0);
}

function cleanValue(area, value) {
  if (BIND_AREAS.includes(area)) return strictInputs(value).join(',');
  if (area === 'wheels') {
    if (!Array.isArray(value) || value.some(e => typeof e !== 'string')) throw new Error('Das Auswahlrad ist nicht lesbar.');
    return [...new Set(value)];
  }
  return String(value);
}

// Neue Vorgaben eintragen (null = nicht mehr vorgeben). Gibt ein neues Objekt zurück.
export function withPresets(controls, area, changes) {
  const list = { ...presetsIn(controls, area) };
  for (const [id, preset] of Object.entries(changes || {})) {
    if (!preset) delete list[id];
    // layout: Tasten gelten nur zusammen mit der fertigen Belegung, für die sie festgelegt wurden
    else list[id] = { value: cleanValue(area, preset.value), force: Boolean(preset.force), ...(preset.layout ? { layout: String(preset.layout) } : {}) };
  }
  if (area === 'keys') return { ...controls, keys: list };
  return { ...controls, dpcontroller: { ...(isObject(controls?.dpcontroller) ? controls.dpcontroller : {}), [area]: list } };
}

export function sameValue(area, a, b) {
  if (a === b) return true;
  if (BIND_AREAS.includes(area)) return sameInputs(a, b);
  return area === 'wheels' && JSON.stringify(a) === JSON.stringify(b);
}

// Vorgabe weicht von der aktuell eingestellten Taste ab (aktueller Wert null = unbekannt, zählt nicht).
// layout: die gerade gewählte fertige Belegung; eine Vorgabe für eine andere passt nicht mehr
export function isStale(area, preset, current, layout) {
  return Boolean(preset) && current !== null && current !== undefined
    && (!sameValue(area, preset.value, current) || Boolean(preset.layout && layout && preset.layout !== layout));
}

// current = { keys: { id: wert }, bindings: { id: wert }, …, currentLayout: "LEGACY" }
// Nur Vorgaben, die es gibt und deren aktueller Wert bekannt ist
export function findStale(controls, current) {
  const out = [];
  for (const area of AREAS) {
    for (const [id, preset] of Object.entries(presetsIn(controls, area))) {
      const now = current?.[area]?.[id];
      if (isStale(area, preset, now ?? null, current?.currentLayout)) out.push({ area, id, preset: preset.value, current: now });
    }
  }
  return out;
}

// Entwurf gegen den veröffentlichten Stand. null = veröffentlichter Stand unbekannt.
export function diffPresets(draft, published) {
  if (!published || typeof published !== 'object') return null;
  let added = 0; let removed = 0; let changed = 0;
  for (const area of AREAS) {
    const d = presetsIn(draft, area);
    const p = presetsIn(published, area);
    for (const id of Object.keys(d)) {
      if (!(id in p)) added += 1;
      else if (!sameValue(area, d[id]?.value, p[id]?.value) || Boolean(d[id]?.force) !== Boolean(p[id]?.force) || (d[id]?.layout || '') !== (p[id]?.layout || '')) changed += 1;
    }
    for (const id of Object.keys(p)) if (!(id in d)) removed += 1;
  }
  return { added, removed, changed, total: added + removed + changed };
}

// Text für die Nachfrage vorm Hochladen; nameOf(item) und labelOf(item, wert) liefert die Oberfläche
export function staleSummary(list, nameOf, labelOf, max = 3) {
  if (!list.length) return '';
  const head = list.length === 1 ? 'Bei 1 Aktion steht etwas anderes in der Vorgabe: ' : `Bei ${list.length} Aktionen steht etwas anderes in der Vorgabe: `;
  const parts = list.slice(0, max).map(item => `${nameOf(item)} (Vorgabe ${labelOf(item, item.preset)}, eingestellt ${labelOf(item, item.current)})`);
  const rest = list.length - max;
  return `${head}${parts.join(', ')}${rest > 0 ? ` und ${rest} weitere` : ''}.`;
}
