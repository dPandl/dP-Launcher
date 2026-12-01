import { api } from '../../api/index.js';
import { getProject, getProjectVersions, primaryFile } from '../../api/modrinth.js';

// Neueste passende Version: Releases vor Beta und Alpha, Modrinth liefert sie nach Datum sortiert
export function pickBestVersion(versions) {
  return versions.find(v => v.version_type === 'release') || versions[0] || null;
}

// Wie im Launcher: download-modrinth-file lädt die Datei in den Ordner des gewählten Ziels (Server oder Instanz)
async function installFile({ category, project, version }) {
  const file = primaryFile(version);
  if (!file) return { success: false, error: 'Diese Version hat keine Datei.' };
  // project nutzt nur der Mock für sein Icon, der Launcher bekommt url, filename und category
  return api.downloadModrinthFile({ url: file.url, filename: file.filename, category, project });
}

// Installiert eine Version und alle Pflicht-Abhängigkeiten, die noch fehlen
export async function installWithDependencies({ gameVersion, loader, category, project, version, installedFilenames = [] }) {
  const main = await installFile({ category, project, version });
  if (!main?.success) return { ok: false, error: main?.error || 'Installation fehlgeschlagen' };

  const installed = [project.title];
  if (category === 'mods') {
    const required = (version.dependencies || []).filter(d => d.dependency_type === 'required' && d.project_id);
    for (const dep of required) {
      try {
        const depProject = await getProject(dep.project_id);
        const versions = await getProjectVersions(dep.project_id, { gameVersion, loader, category });
        const best = pickBestVersion(versions);
        const file = best && primaryFile(best);
        if (!file || installedFilenames.includes(file.filename)) continue;
        const res = await installFile({ category, project: depProject, version: best });
        if (res?.success) installed.push(depProject.title);
      } catch {
        // Eine fehlende Abhängigkeit soll die Hauptinstallation nicht rückgängig machen
      }
    }
  }
  return { ok: true, installed };
}
