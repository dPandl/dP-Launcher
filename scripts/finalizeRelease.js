// Gibt das Release erst frei, wenn alle Dateien oben sind. electron-builder lädt in einen Entwurf,
// den die Launcher nicht sehen. Sonst melden sie ein Update, dessen Datei noch hochlädt.

export const requiredAssets = (version) => [
  `dP-Launcher-${version}-win.exe`,
  `dP-Launcher-${version}-win.exe.blockmap`,
  `dP-Launcher-${version}-win.zip`,
  `dP-Launcher-${version}-linux.zip`,
  'latest.yml'
];

export async function finalizeRelease({ owner, repo, version, token, fetchImpl = fetch }) {
  const api = async (path, options = {}) => {
    const res = await fetchImpl(`https://api.github.com/repos/${owner}/${repo}${path}`, {
      ...options,
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'User-Agent': 'minecraft-launcher-publish' }
    });
    if (!res.ok) throw new Error(`GitHub antwortet mit ${res.status} auf ${path}`);
    return res.json();
  };

  const tag = `v${version}`;
  const matches = (await api('/releases?per_page=30')).filter(r => r.tag_name === tag || r.name === version);
  if (!matches.length) throw new Error(`Kein Release für ${tag} gefunden.`);

  const missingIn = (release) => requiredAssets(version).filter(name => !release.assets.some(a => a.name === name && a.state === 'uploaded'));
  const release = matches.find(r => !missingIn(r).length);
  if (!release) {
    throw new Error(`Das Release ${tag} ist unvollständig und bleibt ein Entwurf. Es fehlt: ${missingIn(matches[0]).join(', ')}`);
  }
  if (release.draft) {
    await api(`/releases/${release.id}`, { method: 'PATCH', body: JSON.stringify({ draft: false, tag_name: tag, make_latest: 'true' }) });
  }
  return release;
}
