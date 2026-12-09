import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpCircle, Image, Lock, Package, RefreshCw, RotateCcw, Search, Sun, Trash2 } from 'lucide-react';
import { api } from '../../api/index.js';
import { useLoad } from '../../hooks.js';
import { Empty, Skeletons, Switch } from '../../components/Common.jsx';
import ProjectIcon from '../../components/ProjectIcon.jsx';
import Sheet from '../../components/Sheet.jsx';
import { shortVersion } from '../../../../src/utils/version.js';

const EMPTY_ICON = { mods: Package, resourcepacks: Image, shaderpacks: Sun };

// Installierte Dateien des gewählten Ziels, wie "Installiert" auf der Mods-Seite des Launchers
export default function InstalledList({ category, storeManifest, toast, onOpenProject }) {
  // Pflicht-Mods des Servers (vom Admin markiert) bleiben immer aktiv, wie auf der Mods-Seite des Launchers
  const requiredFiles = useMemo(() => new Set(
    (storeManifest?.mods || [])
      .filter(m => m.required && !m.disabled && m.side !== 'server')
      .map(m => m.filename || `${m.slug}.jar`)
  ), [storeManifest]);
  const isRequired = (item) => category === 'mods' && requiredFiles.has(item.filename.replace(/.disabled$/, ''));
  const { data, setData, loading, reload } = useLoad(() => api.getInstalledItems(category), []);

  // Updates wie auf der Mods-Seite des Launchers: Datei-Hash bei Modrinth nachschlagen
  const [updates, setUpdates] = useState({}); // filename -> { currentVersion, latestVersion, latestVersionId }
  const [updating, setUpdating] = useState(null); // filename oder 'all'
  const [lastUpdates, setLastUpdates] = useState([]);
  const [sheet, setSheet] = useState(null); // 'all' | 'revert'
  useEffect(() => {
    if (!data?.length || category === 'files') return undefined;
    let cancelled = false;
    api.checkItemUpdates({ category, gameVersion: storeManifest?.gameVersion || '', loader: storeManifest?.loader || '' })
      .then(res => { if (!cancelled && res?.success) setUpdates(res.updates || {}); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [data, category]);
  const refreshLastUpdates = () => api.getLastUpdates?.().then(res => setLastUpdates(res?.success ? res.entries : [])).catch(() => {});
  useEffect(() => { refreshLastUpdates(); }, []);

  const nameOf = (filename) => (data || []).find(i => i.filename === filename)?.name || filename;
  const updateFiles = Object.keys(updates).filter(filename => (data || []).some(i => i.filename === filename));

  // Wie im Launcher: alte Datei wird am PC gesichert, damit "Letzte Updates zurücksetzen" sie zurückholen kann
  async function applyUpdate(filename, batch) {
    const info = updates[filename];
    const res = await api.applyItemUpdate({ category, filename, versionId: info.latestVersionId, batch, name: nameOf(filename), fromVersion: info.currentVersion })
      .catch(err => ({ success: false, error: err.message }));
    return res;
  }

  async function updateOne(item) {
    setUpdating(item.filename);
    const res = await applyUpdate(item.filename, 'append');
    setUpdating(null);
    if (res?.success) { toast('Aktualisiert'); setUpdates(prev => { const next = { ...prev }; delete next[item.filename]; return next; }); reload(); }
    else toast(res?.error || 'Das Update ist fehlgeschlagen.');
    refreshLastUpdates();
  }

  async function updateAll() {
    setSheet(null);
    setUpdating('all');
    let ok = 0;
    let first = true;
    const failed = [];
    for (const filename of updateFiles) {
      const res = await applyUpdate(filename, first ? 'new' : 'append');
      if (res?.success) { ok += 1; first = false; } else failed.push(nameOf(filename));
    }
    setUpdating(null);
    setUpdates({});
    reload();
    refreshLastUpdates();
    toast(failed.length ? `${ok} aktualisiert, fehlgeschlagen: ${failed.join(', ')}` : `${ok} aktualisiert`);
  }

  async function revertUpdates() {
    setSheet(null);
    setUpdating('all');
    const res = await api.revertLastUpdates().catch(err => ({ success: false, failed: [err.message] }));
    setUpdating(null);
    reload();
    refreshLastUpdates();
    toast(res?.success ? `${res.restored.length} zurückgesetzt` : `Nicht alles ging: ${(res?.failed || []).join(', ')}`);
  }
  const [query, setQuery] = useState('');
  const [removing, setRemoving] = useState(null);
  const [opening, setOpening] = useState(null);

  // Wie handleOpenDetail auf der Mods-Seite des Launchers: Datei über ihren Hash einem Modrinth-Projekt zuordnen
  async function openDetail(item) {
    if (opening || item.isDirectory) return;
    setOpening(item.filename);
    try {
      const res = await api.resolveInstalledProject(category, item.filename);
      if (res?.success && res.projectId) onOpenProject(res.projectId);
      else toast(res?.error || 'Die Modrinth-Seite konnte nicht gefunden werden.');
    } catch (err) {
      toast(err.message);
    } finally {
      setOpening(null);
    }
  }

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data || []).filter(i => !q || (i.name || i.filename).toLowerCase().includes(q));
  }, [data, query]);

  // An- und ausschalten gibt es im Launcher nur für Mods (toggle-mod benennt die Datei in .disabled um)
  async function toggle(item) {
    const res = await api.toggleMod(item.filename).catch(err => ({ success: false, error: err.message }));
    if (res?.success) {
      setData(prev => prev.map(i => (i.filename === item.filename ? { ...i, filename: res.newFilename, enabled: !res.newFilename.endsWith('.disabled') } : i)));
    } else toast(res?.error || 'Änderung fehlgeschlagen');
  }

  async function remove(item) {
    setRemoving(null);
    const res = await api.deleteItem(category, item.filename).catch(err => ({ success: false, error: err.message }));
    if (res?.success) {
      setData(prev => prev.filter(i => i.filename !== item.filename));
      toast('Gelöscht');
    } else toast(res?.error || 'Löschen fehlgeschlagen');
  }

  const active = (data || []).filter(i => i.enabled).length;
  const EmptyIcon = EMPTY_ICON[category];

  return (
    <>
      <label className="search">
        <Search size={18} />
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Suchen" aria-label="Suchen" />
        {data && <span className="chip">{active}/{data.length}</span>}
      </label>

      {(updateFiles.length > 0 || lastUpdates.length > 0) && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '0 0 12px' }}>
          {updateFiles.length > 0 && (
            <button className="btn-secondary" style={{ flex: 1, color: '#f59e0b' }} disabled={Boolean(updating)} onClick={() => setSheet('all')}>
              {updating === 'all' ? <RefreshCw size={18} className="spin" /> : <ArrowUpCircle size={18} />}Alle aktualisieren ({updateFiles.length})
            </button>
          )}
          {lastUpdates.length > 0 && (
            <button className="btn-secondary" style={{ flex: 1 }} disabled={Boolean(updating)} onClick={() => setSheet('revert')}>
              <RotateCcw size={18} />Letzte Updates zurücksetzen ({lastUpdates.length})
            </button>
          )}
        </div>
      )}

      {loading && <Skeletons count={5} />}
      {!loading && shown.length === 0 && <Empty Icon={EmptyIcon} text={query ? 'Nichts gefunden.' : 'Hier ist noch nichts installiert. Unter "Entdecken" findest du etwas.'} />}

      {!loading && (
        <div className="list">
          {shown.map(item => (
            <div key={item.filename} className={`card row ${item.enabled ? '' : 'dim'}`}>
              <button className="row-main" style={{ alignItems: 'center' }} onClick={() => openDetail(item)} disabled={Boolean(opening)} aria-label={`${item.name || item.filename} auf Modrinth ansehen`}>
                <ProjectIcon src={item.icon} category={category} />
                <span className="grow">
                  <div className="title">{item.name || item.filename}</div>
                  <div className="sub">{isRequired(item) && <span className="chip" style={{ color: '#8b5cf6', marginRight: 6 }}>Pflicht</span>}{updates[item.filename] && <span className="chip" style={{ color: '#f59e0b', marginRight: 6 }}>Update {shortVersion(updates[item.filename].latestVersion)}</span>}{opening === item.filename ? 'Suche auf Modrinth ...' : (item.description || item.version || item.filename)}</div>
                </span>
              </button>
              {updates[item.filename] && (
                <button className="icon-btn" style={{ color: '#f59e0b' }} disabled={Boolean(updating)} onClick={() => updateOne(item)} aria-label={`${item.name || item.filename} auf ${updates[item.filename].latestVersion} aktualisieren`}>
                  {updating === item.filename ? <RefreshCw size={18} className="spin" /> : <ArrowUpCircle size={18} />}
                </button>
              )}
              {isRequired(item) ? (
                <span className="icon-btn" style={{ color: '#8b5cf6' }} title="Pflicht-Mod: bleibt immer aktiv" aria-label="Pflicht-Mod, bleibt immer aktiv"><Lock size={18} /></span>
              ) : (
                <button className="icon-btn" onClick={() => setRemoving(item)} aria-label={`${item.name || item.filename} löschen`}><Trash2 size={18} /></button>
              )}
              {category === 'mods' && !isRequired(item) && (
                <Switch on={item.enabled} onChange={() => toggle(item)} label={`${item.name || item.filename} ${item.enabled ? 'deaktivieren' : 'aktivieren'}`} />
              )}
            </div>
          ))}
        </div>
      )}

      {sheet === 'all' && (
        <Sheet title={`${updateFiles.length} Updates einspielen?`} onClose={() => setSheet(null)}>
          <p style={{ margin: '0 0 12px', color: 'var(--muted)' }}>Die alten Dateien werden am PC gesichert. Läuft danach etwas nicht, kannst du alles zurücksetzen.</p>
          <div className="list" style={{ marginBottom: 16 }}>
            {updateFiles.map(filename => (
              <div key={filename} className="card" style={{ padding: '10px 12px' }}>
                <div className="title">{nameOf(filename)}</div>
                <div className="sub">{shortVersion(updates[filename].currentVersion) || '?'} → {shortVersion(updates[filename].latestVersion)}</div>
              </div>
            ))}
          </div>
          <button className="btn-primary wide" onClick={updateAll}><ArrowUpCircle size={18} />Alle aktualisieren</button>
          <button className="btn-secondary wide" style={{ marginTop: 10 }} onClick={() => setSheet(null)}>Abbrechen</button>
        </Sheet>
      )}

      {sheet === 'revert' && (
        <Sheet title="Letzte Updates zurücksetzen?" onClose={() => setSheet(null)}>
          <p style={{ margin: '0 0 12px', color: 'var(--muted)' }}>Diese Dateien kommen wieder in der Version zurück, die vor dem Update installiert war:</p>
          <div className="list" style={{ marginBottom: 16 }}>
            {lastUpdates.map((entry, i) => (
              <div key={i} className="card" style={{ padding: '10px 12px' }}>
                <div className="title">{entry.name}</div>
                <div className="sub">{shortVersion(entry.toVersion) || 'neu'} → zurück auf {shortVersion(entry.fromVersion) || 'vorherige Version'}</div>
              </div>
            ))}
          </div>
          <button className="btn-primary wide" onClick={revertUpdates}><RotateCcw size={18} />Zurücksetzen</button>
          <button className="btn-secondary wide" style={{ marginTop: 10 }} onClick={() => setSheet(null)}>Abbrechen</button>
        </Sheet>
      )}

      {removing && (
        <Sheet title="Wirklich löschen?" onClose={() => setRemoving(null)}>
          <p style={{ margin: '0 0 16px', color: 'var(--muted)' }}>
            "{removing.name || removing.filename}" wird gelöscht. Das lässt sich nicht rückgängig machen.
          </p>
          <button className="btn-stop-hero wide" onClick={() => remove(removing)}><Trash2 size={18} />Löschen</button>
          <button className="btn-secondary wide" style={{ marginTop: 10 }} onClick={() => setRemoving(null)}>Abbrechen</button>
        </Sheet>
      )}
    </>
  );
}
