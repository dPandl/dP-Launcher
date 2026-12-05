// Das Panel hat keinen Papierkorb. Gelöschtes wandert deshalb in den Ordner Papierkorb im Hauptverzeichnis
// des Servers, erst was dort gelöscht wird, ist wirklich weg.
export const TRASH_FOLDER = 'Papierkorb';
// So hieß der Ordner früher, was darin liegt, zählt weiter als gelöscht
const TRASH_FOLDERS = [TRASH_FOLDER, 'config-entfernt'];

export const isTrashFolder = (path) => TRASH_FOLDERS.includes(path);
export const inTrash = (path) => TRASH_FOLDERS.includes(path.split('/')[0]);

export async function serverFileCall(serverId, method, action, body, configOverride = null) {
  const res = await window.electronAPI.bisectApi({ method, endpoint: `/api/client/servers/${serverId}/files/${action}`, body, configOverride });
  if (!res?.success) throw new Error(res?.error || 'Der Server hat das abgelehnt.');
}

export async function moveToServerTrash(serverId, paths, configOverride = null) {
  try { await serverFileCall(serverId, 'POST', 'create-folder', { root: '/', name: TRASH_FOLDER }, configOverride); } catch { /* gibt es schon */ }
  const stamp = Date.now();
  // Der alte Pfad steckt im Namen, damit man das Gelöschte zurückholen kann
  await serverFileCall(serverId, 'PUT', 'rename', { root: '/', files: paths.map(p => ({ from: p, to: `${TRASH_FOLDER}/${stamp}${SEPARATOR}${p.replace(/\//g, SEPARATOR)}` })) }, configOverride);
}

const SEPARATOR = '~~';

// Wo ein Eintrag im Papierkorb vorher lag, sonst null (z. B. von Hand dorthin gelegt)
export function originalPath(trashName) {
  const parts = trashName.split(SEPARATOR);
  if (parts.length < 2 || !/^\d+$/.test(parts[0]) || parts.slice(1).some(p => !p || p === '.' || p === '..')) return null;
  return parts.slice(1).join('/');
}

export async function restoreFromTrash(serverId, folder, trashName, configOverride = null) {
  const target = originalPath(trashName);
  if (!target) throw new Error('Bei diesem Eintrag ist nicht bekannt, wo er vorher lag.');
  await serverFileCall(serverId, 'PUT', 'rename', { root: '/', files: [{ from: `${folder}/${trashName}`, to: target }] }, configOverride);
}

// Was im Papierkorb liegt: die vorhandenen Ordner und für jeden Eintrag sein früherer Pfad
export async function readServerTrash(list) {
  const folders = (await list('')).filter(e => isTrashFolder(e.name)).map(e => e.name);
  const items = [];
  for (const folder of folders) items.push(...(await list(folder)).map(e => originalPath(e.name) || e.name));
  return { folders, items };
}

export async function deleteForever(serverId, paths, configOverride = null) {
  await serverFileCall(serverId, 'POST', 'delete', { root: '/', files: paths }, configOverride);
}
