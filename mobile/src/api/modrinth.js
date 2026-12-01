// Schlanker Modrinth-Client für den Browser. Suche, Projekte und Versionen laufen direkt vom Handy
// zu Modrinth (die öffentliche API erlaubt das). Heruntergeladen wird erst später auf dem PC.
// Absichtlich ohne eigene Header, damit der Browser keine CORS-Vorabfrage braucht.
const BASE = 'https://api.modrinth.com/v2';

async function get(path) {
  const res = await fetch(`${BASE}${path}`);
  if (!res.ok) throw new Error(`Modrinth antwortet mit HTTP ${res.status}`);
  return res.json();
}

// Kategorie im Launcher -> Projekttyp bei Modrinth
export const CATEGORY_TYPE = { mods: 'mod', resourcepacks: 'resourcepack', shaderpacks: 'shader' };

export async function searchProjects({ query = '', category = 'mods', gameVersion = '', loader = '', sort = 'relevance', offset = 0, limit = 20 }) {
  const facets = [[`project_type:${CATEGORY_TYPE[category]}`]];
  if (gameVersion) facets.push([`versions:${gameVersion}`]);
  if (category === 'mods' && loader && loader !== 'vanilla') facets.push([`categories:${loader}`]);
  const params = new URLSearchParams({ query, limit: String(limit), offset: String(offset), index: sort, facets: JSON.stringify(facets) });
  return get(`/search?${params}`);
}

export function getProject(idOrSlug) {
  return get(`/project/${idOrSlug}`);
}

export async function getProjects(idsOrSlugs) {
  if (!idsOrSlugs.length) return [];
  try {
    return await get(`/projects?ids=${encodeURIComponent(JSON.stringify(idsOrSlugs))}`);
  } catch {
    return [];
  }
}

export function getProjectVersions(idOrSlug, { gameVersion = '', loader = '', category = 'mods' } = {}) {
  const params = new URLSearchParams();
  if (gameVersion) params.append('game_versions', JSON.stringify([gameVersion]));
  if (category === 'mods' && loader && loader !== 'vanilla') params.append('loaders', JSON.stringify([loader]));
  return get(`/project/${idOrSlug}/version?${params}`);
}

export function primaryFile(version) {
  return version.files.find(f => f.primary) || version.files[0];
}
