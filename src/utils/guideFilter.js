// Suche und Sortierung der Anleitungen. Gemeinsam für den Launcher (GuidesView) und die Handy-Seite,
// damit beide dieselben Treffer in derselben Reihenfolge zeigen.

export const GUIDE_SORT_OPTIONS = [
  { id: 'name-asc', label: 'Name (A → Z)' },
  { id: 'name-desc', label: 'Name (Z → A)' },
  { id: 'date-desc', label: 'Neueste zuerst' },
  { id: 'date-asc', label: 'Älteste zuerst' },
  { id: 'updated-desc', label: 'Zuletzt aktualisiert' }
];

// Trifft Titel, Kurzbeschreibung, Mod und alle Kapitel (Titel und Inhalt)
export function guideMatches(guide, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return true;
  const has = (value) => Boolean(value) && String(value).toLowerCase().includes(q);
  return has(guide.title) || has(guide.summary) || has(guide.modSlug) ||
    (Array.isArray(guide.chapters) && guide.chapters.some(c =>
      has(c.title) || has(c.content) || has(c.modName) || has(c.modSlug)
    ));
}

// Neueste = zuletzt angelegt (Reihenfolge in der Datei)
export function filterAndSortGuides(guides, query, sort = 'name-asc') {
  const list = Array.isArray(guides) ? guides : [];
  const indexed = list.filter(g => guideMatches(g, query)).map(g => ({ g, i: list.indexOf(g) }));
  const byName = (a, b) => (a.g.title || '').localeCompare(b.g.title || '', 'de', { sensitivity: 'base' });
  indexed.sort((a, b) => {
    if (sort === 'name-desc') return -byName(a, b);
    if (sort === 'updated-desc') return ((b.g.updatedAt || 0) - (a.g.updatedAt || 0)) || (b.i - a.i);
    if (sort === 'date-desc') return b.i - a.i;
    if (sort === 'date-asc') return a.i - b.i;
    return byName(a, b);
  });
  return indexed.map(x => x.g);
}
