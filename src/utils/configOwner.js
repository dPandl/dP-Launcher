// Zu welcher Mod eine Config gehört: Der Hauptprozess ordnet die Einträge direkt in config/ zu
// (Datei oder Ordner). Hier wird aus dem Pfad der passende Eintrag.

export function configUnit(filePath) {
  const parts = String(filePath || '').split('/');
  return parts[0] === 'config' && parts.length > 1 ? parts[1] : parts[0];
}

// Icon der Mod (Data-URL aus der jar) oder null
export function ownerIcon(info, filePath) {
  const file = info?.files?.[configUnit(filePath)];
  return (file && info?.icons?.[file]) || null;
}

// Nur zeigen, wenn der Name nicht ohnehin schon sagt, welche Mod es ist
const norm = (text) => String(text || '').toLowerCase().replace(/[^a-z0-9]/g, '');
export function ownerHint(owners, filePath, shownName) {
  const owner = owners?.[configUnit(filePath)];
  if (!owner) return '';
  const name = norm(String(shownName || '').replace(/\.[a-z0-9]+$/i, ''));
  return name && norm(owner) === name ? '' : owner;
}
