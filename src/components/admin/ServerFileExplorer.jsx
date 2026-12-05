import React, { useEffect, useRef, useState } from 'react';
import {
  Folder, FileText, ChevronRight, RefreshCw, Upload, Download, FolderPlus, Pencil, Trash2, Save, ArrowLeft, AlertCircle, Search, HardDrive, Undo2, Trash
} from 'lucide-react';
import { BisectService } from '../../services/bisectService';
import { TRASH_FOLDER, inTrash, serverFileCall, moveToServerTrash, deleteForever, originalPath, restoreFromTrash, isTrashFolder, readServerTrash } from '../../services/serverTrash';
import { appConfirm, appPrompt } from '../../utils/appDialog';

const join = (dir, name) => (dir ? `${dir}/${name}` : name);
const isDirectory = (item) => item.is_file === false || Boolean(item.mode && item.mode.startsWith('d'));
const validName = (name) => name && !/[\\/]/.test(name) && name !== '.' && name !== '..';

function formatSize(bytes) {
  if (!Number.isFinite(bytes)) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

const formatDate = (value) => (value ? new Date(value).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '');

// Alle Dateien eines Ordnerbaums: ansehen, bearbeiten, hochladen, herunterladen, umbenennen und löschen.
// source sagt, wo sie liegen (Server oder Spielordner auf diesem PC).
export function FileExplorer({ source, sourceKey, rootLabel, offline }) {
  const [dir, setDir] = useState('');
  const [entries, setEntries] = useState(null); // null: lädt
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [file, setFile] = useState(null); // { path, text, initial }
  const request = useRef(0);
  const [trash, setTrash] = useState(null); // { folders, items }

  const listFolder = (folder) => source.list(folder);
  const loadTrash = async () => {
    if (offline) return;
    try { setTrash(await readServerTrash(listFolder)); } catch { setTrash(null); }
  };

  const load = async (folder = dir) => {
    if (offline) return;
    const current = ++request.current;
    setEntries(null);
    setError('');
    try {
      const list = await source.list(folder);
      if (current !== request.current) return;
      // Der Papierkorb steht ganz oben
      const isBin = (item) => !folder && isDirectory(item) && isTrashFolder(item.name);
      setEntries(list.slice().sort((a, b) => (isBin(b) - isBin(a)) || (isDirectory(b) - isDirectory(a)) || a.name.localeCompare(b.name, 'de', { numeric: true })));
    } catch (err) {
      if (current !== request.current) return;
      setEntries([]);
      setError(err.message);
    }
  };

  useEffect(() => { setDir(''); setFile(null); setTrash(null); loadTrash(); }, [sourceKey, offline]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setQuery(''); load(dir); }, [sourceKey, dir, offline]); // eslint-disable-line react-hooks/exhaustive-deps

  // Eine Aktion ausführen, Fehler anzeigen und die Liste neu lesen
  const act = async (label, run, reload = true) => {
    setBusy(label);
    setError('');
    try {
      await run();
      if (reload) await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  };

  const check = (res) => { if (!res?.success) throw new Error(res?.error || 'Das hat nicht geklappt.'); return res; };

  const open = (item) => {
    const path = join(dir, item.name);
    if (isDirectory(item)) { setDir(path); return; }
    act(`${item.name} wird geöffnet …`, async () => {
      const res = check(await source.read(path));
      if (res.text === null) throw new Error(`${item.name} ist keine Textdatei oder größer als 1 MB. Du kannst sie herunterladen.`);
      setFile({ path, text: res.text, initial: res.text });
    }, false);
  };

  const closeFile = async () => {
    if (file.text !== file.initial && !await appConfirm('Die Änderungen sind noch nicht gespeichert.', { title: 'Datei schließen', confirmLabel: 'Verwerfen', cancelLabel: 'Weiter bearbeiten', danger: true })) return;
    setFile(null);
    load();
  };

  const save = () => act('Wird gespeichert …', async () => {
    const { path, text } = file;
    await source.write(path, text);
    setFile(prev => (prev?.path === path ? { ...prev, initial: text } : prev));
  }, false);

  const newFolder = async () => {
    const name = (await appPrompt('Wie soll der Ordner heißen?', { title: 'Neuer Ordner', confirmLabel: 'Anlegen' }))?.trim();
    if (!name) return;
    act('Ordner wird angelegt …', async () => {
      if (!validName(name)) throw new Error('Der Name darf keine Schrägstriche enthalten.');
      await source.createFolder(dir, name);
    });
  };

  const rename = async (item) => {
    const name = (await appPrompt(`Neuer Name für ${item.name}`, { title: 'Umbenennen', value: item.name, confirmLabel: 'Umbenennen' }))?.trim();
    if (!name || name === item.name) return;
    act('Wird umbenannt …', async () => {
      if (!validName(name)) throw new Error('Der Name darf keine Schrägstriche enthalten.');
      if (entries?.some(e => e.name === name)) throw new Error(`${name} gibt es hier schon.`);
      await source.rename(dir, item.name, name);
    });
  };

  const remove = async (item) => {
    const path = join(dir, item.name);
    const what = isDirectory(item) ? `den Ordner ${item.name} samt Inhalt` : item.name;
    const forever = inTrash(path);
    const ok = await appConfirm(forever
      ? `Möchtest du ${what} endgültig löschen? Das lässt sich nicht rückgängig machen.`
      : `Möchtest du ${what} löschen? Es kommt in den ${TRASH_FOLDER} (ganz oben unter „${rootLabel}“), von dort kannst du es zurückholen oder endgültig löschen.`,
    { title: forever ? 'Endgültig löschen' : 'Löschen', confirmLabel: forever ? 'Endgültig löschen' : 'Löschen', danger: true });
    if (!ok) return;
    act('Wird gelöscht …', async () => {
      await (forever ? source.deleteForever([path]) : source.trash(path));
      await loadTrash();
    });
  };

  const emptyTrash = async () => {
    // Frisch lesen, damit die Nachfrage stimmt (der Config-Editor legt auch Dinge hinein)
    let current;
    try { current = await readServerTrash(listFolder); } catch (err) { setError(err.message); return; }
    setTrash(current);
    const count = current.items.length;
    if (!count) return;
    const names = current.items.slice(0, 5).join(', ') + (count > 5 ? ` und ${count - 5} weitere` : '');
    const ok = await appConfirm(`${count === 1 ? 'Ein Eintrag wird' : `${count} Einträge werden`} endgültig gelöscht: ${names}. Das lässt sich nicht rückgängig machen.`, { title: 'Papierkorb leeren', confirmLabel: 'Endgültig löschen', danger: true });
    if (!ok) return;
    const inside = isTrashFolder(dir.split('/')[0]);
    act('Papierkorb wird geleert …', async () => {
      await source.deleteForever(current.folders);
      setTrash({ folders: [], items: [] });
      if (inside) setDir('');
    }, !inside);
  };

  const restore = (item) => act('Wird zurückgeholt …', async () => {
    const target = originalPath(item.name);
    const cut = target.lastIndexOf('/');
    const siblings = await source.list(target.slice(0, Math.max(cut, 0)));
    if (siblings.some(e => e.name === target.slice(cut + 1))) throw new Error(`${target} gibt es inzwischen wieder. Benenne das zuerst um oder lösche es.`);
    await source.restore(dir, item.name);
    await loadTrash();
  });

  const upload = async () => {
    const picked = await source.pick();
    if (!picked?.success || !picked.names.length) { if (picked?.error) setError(picked.error); return; }
    const existing = picked.names.filter(n => entries?.some(e => e.name === n));
    if (existing.length && !await appConfirm(`Hier liegt schon: ${existing.join(', ')}. Beim Hochladen wird überschrieben.`, { title: 'Überschreiben', confirmLabel: 'Überschreiben', danger: true })) return;
    act(`${picked.names.length === 1 ? picked.names[0] : `${picked.names.length} Dateien`} wird hochgeladen …`, async () => check(await source.upload(dir)));
  };

  const download = (item) => act(`${item.name} wird heruntergeladen …`, async () => {
    const res = await source.download(join(dir, item.name));
    if (!res?.canceled) check(res);
  }, false);

  if (offline) return <div className="glass-card sfx-empty">{offline}</div>;

  const parts = dir ? dir.split('/') : [];
  const shown = (entries || []).filter(e => e.name.toLowerCase().includes(query.trim().toLowerCase()));
  const status = (
    <>
      {busy && <div className="sfx-status"><RefreshCw size={13} className="spin" /><span>{busy}</span></div>}
      {error && <div className="sfx-status error"><AlertCircle size={13} /><span>{error}</span></div>}
    </>
  );

  if (file) {
    return (
      <div className="sfx">
        <div className="sfx-bar">
          <button type="button" className="btn-secondary sfx-btn" onClick={closeFile}><ArrowLeft size={13} /><span>Zurück</span></button>
          <code className="sfx-path">{file.path}</code>
          <button type="button" className="btn-primary sfx-btn" onClick={save} disabled={Boolean(busy) || file.text === file.initial}><Save size={13} /><span>Speichern</span></button>
        </div>
        {status}
        <textarea className="sfx-editor" value={file.text} spellCheck={false} aria-label={`Inhalt von ${file.path}`} onChange={(e) => { const text = e.target.value; setFile(prev => ({ ...prev, text })); }} />
      </div>
    );
  }

  return (
    <div className="sfx">
      <div className="sfx-bar">
        <nav className="sfx-crumbs" aria-label="Ordnerpfad">
          <button type="button" onClick={() => setDir('')}><HardDrive size={13} /><span>{rootLabel}</span></button>
          {parts.map((part, i) => (
            <React.Fragment key={i}>
              <ChevronRight size={12} />
              <button type="button" onClick={() => setDir(parts.slice(0, i + 1).join('/'))}><span>{part}</span></button>
            </React.Fragment>
          ))}
        </nav>
        <label className="sfx-search">
          <Search size={13} />
          <input type="text" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="In diesem Ordner suchen" aria-label="In diesem Ordner suchen" />
        </label>
        <button type="button" className="btn-secondary sfx-btn" onClick={newFolder} disabled={Boolean(busy)}><FolderPlus size={13} /><span>Neuer Ordner</span></button>
        <button type="button" className="btn-secondary sfx-btn" onClick={upload} disabled={Boolean(busy) || entries === null}><Upload size={13} /><span>Hochladen</span></button>
        <button type="button" className="btn-secondary sfx-btn sfx-danger" onClick={emptyTrash} disabled={Boolean(busy) || !trash?.items.length} title="Alles im Papierkorb endgültig löschen"><Trash2 size={13} /><span>Papierkorb leeren{trash?.items.length ? ` (${trash.items.length})` : ''}</span></button>
        <button type="button" className="btn-secondary sfx-btn" onClick={() => { load(); loadTrash(); }} disabled={entries === null} title="Neu laden" aria-label="Neu laden"><RefreshCw size={13} className={entries === null ? 'spin' : ''} /></button>
      </div>
      {status}
      <div className="sfx-list">
        {entries === null ? (
          <div className="sfx-empty">Lade Ordner …</div>
        ) : !shown.length ? (
          <div className="sfx-empty">{query ? 'Nichts gefunden.' : 'Dieser Ordner ist leer.'}</div>
        ) : shown.map(item => (
          <div key={item.name} className="sfx-row">
            <button type="button" className="sfx-name" onClick={() => open(item)} disabled={Boolean(busy)}>
              {!dir && isDirectory(item) && isTrashFolder(item.name) ? <Trash size={15} className="sfx-folder" /> : isDirectory(item) ? <Folder size={15} className="sfx-folder" /> : <FileText size={15} />}
              <span>{isTrashFolder(dir) && originalPath(item.name) ? originalPath(item.name) : item.name}</span>
            </button>
            <span className="sfx-meta">{isDirectory(item) ? '' : formatSize(item.size)}</span>
            <span className="sfx-meta sfx-date">{formatDate(item.modified_at)}</span>
            <span className="sfx-actions">
              {isTrashFolder(dir) && originalPath(item.name) && <button type="button" onClick={() => restore(item)} disabled={Boolean(busy)} title={`Zurück nach ${originalPath(item.name)}`} aria-label={`${item.name} zurückholen`}><Undo2 size={14} /></button>}
              {!isDirectory(item) && <button type="button" onClick={() => download(item)} disabled={Boolean(busy)} title="Herunterladen" aria-label={`${item.name} herunterladen`}><Download size={14} /></button>}
              {!(!dir && isTrashFolder(item.name)) && <button type="button" onClick={() => rename(item)} disabled={Boolean(busy)} title="Umbenennen" aria-label={`${item.name} umbenennen`}><Pencil size={14} /></button>}
              <button type="button" className="danger" onClick={() => remove(item)} disabled={Boolean(busy)} title="Löschen" aria-label={`${item.name} löschen`}><Trash2 size={14} /></button>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function ServerFileExplorer({ selectedServer, bisectConfig, isConnected }) {
  const serverId = selectedServer?.attributes?.identifier;
  const call = (method, action, payload) => serverFileCall(serverId, method, action, payload, bisectConfig);
  const source = {
    list: (folder) => BisectService.listFiles(serverId, `/${folder}`, bisectConfig),
    read: (path) => window.electronAPI.serverFileRead(serverId, path),
    write: (path, text) => BisectService.writeFile(serverId, path, text, bisectConfig),
    createFolder: (dir, name) => call('POST', 'create-folder', { root: `/${dir}`, name }),
    rename: (dir, from, to) => call('PUT', 'rename', { root: `/${dir}`, files: [{ from, to }] }),
    trash: (path) => moveToServerTrash(serverId, [path], bisectConfig),
    deleteForever: (paths) => deleteForever(serverId, paths, bisectConfig),
    restore: (folder, name) => restoreFromTrash(serverId, folder, name, bisectConfig),
    pick: () => window.electronAPI.serverFilePick(),
    upload: (dir) => window.electronAPI.serverFileUpload(serverId, dir),
    download: (path) => window.electronAPI.serverFileDownload(serverId, path)
  };
  return <FileExplorer source={source} sourceKey={serverId} rootLabel="Server" offline={isConnected && serverId ? '' : 'Keine Verbindung zum Server-Panel.'} />;
}
