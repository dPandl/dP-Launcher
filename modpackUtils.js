// Gemeinsame Modpack-Helfer für Main-Prozess und Renderer (ohne Electron- oder DOM-Abhängigkeiten)

// Persönliche Dateien, die in keinem Modpack stehen dürfen
export { cleanControls, cleanManifest, isPrivateConfig } from './src/utils/privateConfigs.js';

export const INITIAL_MODPACK_VERSION = '0.0.0';

function parseVersion(version) {
  const parts = String(version || INITIAL_MODPACK_VERSION).split('.').map(n => parseInt(n, 10));
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

// Vergleicht zwei Modpack-Versionen: < 0 wenn a älter ist, > 0 wenn a neuer ist
export function compareVersions(a, b) {
  const left = parseVersion(a);
  const right = parseVersion(b);
  for (let i = 0; i < 3; i++) {
    if (left[i] !== right[i]) return left[i] - right[i];
  }
  return 0;
}

// Die erste Veröffentlichung wird immer 1.0.0, danach Patch, Minor oder Major
export function bumpVersion(current, type = 'patch') {
  const [major, minor, patch] = parseVersion(current);
  if (major === 0 && minor === 0 && patch === 0) return '1.0.0';
  if (type === 'major') return `${major + 1}.0.0`;
  if (type === 'minor') return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

// Eigene Versionsnummer (z. B. 0.0.1): Format x.y.z und höher als die veröffentlichte Version
export function isValidCustomVersion(candidate, current) {
  return /^\d+\.\d+\.\d+$/.test(String(candidate || '').trim())
    && compareVersions(String(candidate).trim(), current || INITIAL_MODPACK_VERSION) > 0;
}

// Liest neues (mods) und altes (requiredMods) Manifest-Format
export function getManifestMods(manifest) {
  return manifest?.mods || manifest?.requiredMods || [];
}

export function getManifestResourcepacks(manifest) {
  return Array.isArray(manifest?.resourcepacks) ? manifest.resourcepacks : [];
}

export function getManifestShaderpacks(manifest) {
  return Array.isArray(manifest?.shaderpacks) ? manifest.shaderpacks : [];
}

export function isValidManifest(manifest) {
  return Boolean(manifest) && typeof manifest === 'object'
    && (Array.isArray(manifest.mods) || Array.isArray(manifest.requiredMods));
}

export function getModSha1(mod) {
  return mod?.sha1 || mod?.hashes?.sha1 || null;
}

export function isPinnedMod(mod) {
  return Boolean(mod?.versionId && mod?.filename && mod?.downloadUrl && getModSha1(mod));
}

// Manifeste kommen aus dem Netz: Der Dateiname darf den Mods-Ordner nicht verlassen
export function isSafeModFilename(filename) {
  return typeof filename === 'string'
    && filename.endsWith('.jar')
    && !filename.includes('..')
    && !/[\\/:*?"<>|\x00-\x1f]/.test(filename);
}

// Sichere Dateinamen für Ressourcen- und Shaderpakete (.zip oder .jar)
export function isSafePackFilename(filename) {
  return typeof filename === 'string'
    && (filename.endsWith('.zip') || filename.endsWith('.jar'))
    && !filename.includes('..')
    && !/[\\/:*?"<>|\x00-\x1f]/.test(filename);
}

export function isAllowedModUrl(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.hostname === 'cdn.modrinth.com') return true;
    // Eigene Mods liegen im Ordner custom-mods des Modpack-Repositorys
    return parsed.hostname === 'raw.githubusercontent.com'
      && /^\/[^/]+\/[^/]+\/[^/]+\/custom-mods\/[^/]+\.jar$/.test(parsed.pathname);
  } catch (e) {
    return false;
  }
}

// Offline-Konten zählen nie, weil dort beliebige Namen und UUIDs möglich sind
export function isAdminAccount(account, manifest) {
  if (account?.type !== 'microsoft' || !account.uuid) return false;
  const normalize = (uuid) => String(uuid).replace(/-/g, '').toLowerCase();
  return (manifest?.admins || []).map(normalize).includes(normalize(account.uuid));
}

// Abgleich Entwurf ↔ Server-/mods: Nur Dateien aus managedFiles dürfen gelöscht werden
export function planServerSync(mods, serverFiles, managedFiles) {
  const desired = mods.filter(mod => mod.side !== 'client' && !mod.disabled);
  const desiredNames = new Set(desired.map(mod => mod.filename));
  const managed = new Set(managedFiles);
  const serverJars = serverFiles.filter(file => file.name.endsWith('.jar'));
  const serverByName = new Map(serverJars.map(file => [file.name, file]));

  const upload = [];
  let unchanged = 0;
  for (const mod of desired) {
    const existing = serverByName.get(mod.filename);
    if (!existing) {
      upload.push({ ...mod, replace: false });
    } else if (mod.size && existing.size !== mod.size) {
      upload.push({ ...mod, replace: true });
    } else {
      unchanged++;
    }
  }

  const remove = serverJars
    .map(file => file.name)
    .filter(name => managed.has(name) && !desiredNames.has(name));

  return { upload, remove, unchanged };
}

// ─── Abgleich der Server-Mods: was mit einer Mod beim Start passiert ──────────
// Pflicht-Mods (vom Admin markiert) müssen immer aktiv sein: abgeschaltet werden sie wieder
// aktiviert, gelöscht wieder heruntergeladen. Bei normalen Mods entscheidet der Spieler: was er
// abschaltet, bleibt aus, was er löscht, bleibt weg. Neue und aktualisierte Mods kommen trotzdem
// (aktualisierte, die aus waren, bleiben aus). Ohne gespeicherten Stand (erster Start) gilt alles als neu.
//
// Rückgabe: 'enabled' (Datei aktiv), 'disabled' (Datei als .disabled) oder 'none' (keine Datei)
export function planModFileState({ required, isNew, isUpdate, enabledExists, disabledExists, previousWasDisabled }) {
  if (required) return 'enabled';
  if (isUpdate) return previousWasDisabled || (disabledExists && !enabledExists) ? 'disabled' : 'enabled';
  if (isNew) return disabledExists && !enabledExists ? 'disabled' : 'enabled';
  if (enabledExists) return 'enabled';
  if (disabledExists) return 'disabled';
  return 'none';
}
