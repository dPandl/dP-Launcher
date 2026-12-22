import { compareVersions } from '../../modpackUtils.js';

// Installierte und veröffentlichte Modpack-Version eines Servers.
// settings.installedModpacks[serverId]: '1.0.8', '' (unbekannt) oder null (noch nicht installiert)
export function getModpackVersions(settings, serverId, manifest) {
  const installed = settings?.installedModpacks?.[serverId] ?? null;
  const published = manifest?.modpackVersion && manifest.modpackVersion !== '0.0.0' ? manifest.modpackVersion : null;
  return {
    published,
    isInstalled: installed !== null,
    isKnown: Boolean(installed),
    hasModpack: Boolean(published || installed),
    installedText: installed ? `v${installed}` : installed === '' ? 'unbekannt' : 'noch nicht installiert',
    hasUpdate: Boolean(published) && compareVersions(published, installed) > 0
  };
}
