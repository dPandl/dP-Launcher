import React from 'react';
import { FileExplorer } from './admin/ServerFileExplorer';

// Datei-Explorer für einen Spielordner auf diesem PC. target 'test': Testinstanz (Server-Admin),
// sonst der Ordner, den die Mods-Seite gerade bearbeitet (ownerKey wechselt mit ihm).
export default function LocalFileExplorer({ target, ownerKey }) {
  const run = async (op, payload) => {
    const res = await window.electronAPI.localFiles({ target, op, ...payload });
    if (!res?.success) throw new Error(res?.error || 'Das hat nicht geklappt.');
    return res;
  };
  const source = {
    list: async (dir) => (await run('list', { dir })).entries,
    read: (path) => window.electronAPI.localFiles({ target, op: 'read', path }),
    write: (path, text) => run('write', { path, text }),
    createFolder: (dir, name) => run('mkdir', { dir, name }),
    rename: (dir, name, to) => run('rename', { dir, name, to }),
    trash: (path) => run('trash', { paths: [path] }),
    deleteForever: (paths) => run('delete', { paths }),
    restore: (dir, name) => run('restore', { dir, name }),
    pick: () => window.electronAPI.localFilesPick({ target }),
    upload: (dir) => window.electronAPI.localFilesUpload({ target, dir }),
    download: (path) => window.electronAPI.localFilesDownload({ target, path })
  };
  return (
    <FileExplorer
      source={source}
      sourceKey={target || ownerKey}
      rootLabel="Spielordner"
      offline={window.electronAPI?.localFiles ? '' : 'Der Datei-Explorer ist nach einem Neustart des Launchers verfügbar.'}
    />
  );
}
