import React, { useMemo, useState } from 'react';
import { Image, Lock, Package, Search, Sun, Trash2 } from 'lucide-react';
import { api } from '../../api/index.js';
import { useLoad } from '../../hooks.js';
import { Empty, Skeletons, Switch } from '../../components/Common.jsx';
import ProjectIcon from '../../components/ProjectIcon.jsx';
import Sheet from '../../components/Sheet.jsx';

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
  const { data, setData, loading } = useLoad(() => api.getInstalledItems(category), []);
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
                  <div className="sub">{isRequired(item) && <span className="chip" style={{ color: '#8b5cf6', marginRight: 6 }}>Pflicht</span>}{opening === item.filename ? 'Suche auf Modrinth ...' : (item.description || item.version || item.filename)}</div>
                </span>
              </button>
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
