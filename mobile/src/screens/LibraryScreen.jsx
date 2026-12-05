import React, { useEffect, useState } from 'react';
import { Box, ChevronDown, Compass, Download, FolderTree, Globe, Image, Package, SlidersHorizontal, Sun } from 'lucide-react';
import LocalConfigEditor from '../../../src/components/LocalConfigEditor.jsx';
import LocalFileExplorer from '../../../src/components/LocalFileExplorer.jsx';
import { useConfigFocus } from '../../../src/utils/configFocus.js';
import { api } from '../api/index.js';
import { getServers } from '../../../src/utils/serverAddress.js';
import { Empty, Segmented, Skeletons } from '../components/Common.jsx';
import Sheet from '../components/Sheet.jsx';
import InstalledList from './library/InstalledList.jsx';
import DiscoverList from './library/DiscoverList.jsx';
import ProjectDetail from './library/ProjectDetail.jsx';

const CATEGORIES = [
  { id: 'mods', label: 'Mods', Icon: Package },
  { id: 'resourcepacks', label: 'Packs', Icon: Image },
  { id: 'shaderpacks', label: 'Shader', Icon: Sun },
  { id: 'configs', label: 'Configs', Icon: SlidersHorizontal },
  { id: 'files', label: 'Dateien', Icon: FolderTree }
];
// Gibt es nur unter "Installiert"
const LOCAL_ONLY = ['configs', 'files'];

// Wie die Mods-Seite im Launcher: bearbeitet wird ein Server ("server:<id>") oder eine Instanz ("instance:<id>")
export default function LibraryScreen({ settings, manifest, toast, initialTarget }) {
  const servers = getServers(settings);
  const instances = Array.isArray(settings.instances) ? settings.instances : [];
  const [targetKey, setTargetKey] = useState(() => initialTarget || `server:${settings.activeServerId || ''}`);
  const [readyKey, setReadyKey] = useState(null);
  const ready = readyKey === targetKey;
  const [view, setView] = useState('installed');
  const [category, setCategory] = useState('mods');
  const [picking, setPicking] = useState(false);
  const [project, setProject] = useState(null);
  const [version, setVersion] = useState(0);
  // KI-Assistent zeigt eine eigene Config: Installiert > Configs
  useConfigFocus((focus) => { if (focus.ownerKey) setTargetKey(focus.ownerKey); setView('installed'); setCategory('configs'); }, (focus) => focus.target === 'player');

  const targetInstance = targetKey.startsWith('instance:') ? instances.find(i => i.id === targetKey.slice(9)) : null;
  const targetServer = targetKey.startsWith('server:') ? servers.find(s => s.id === targetKey.slice(7)) : null;
  const hasTarget = Boolean(targetInstance || targetServer);

  // Gleiche Schritte wie ModsManagerView: Ziel setzen, für einen Server ihn zum aktiven Server machen
  useEffect(() => {
    let cancelled = false;
    setReadyKey(null);
    (async () => {
      try {
        if (targetInstance) {
          await api.setModsTarget({ kind: 'instance', id: targetInstance.id });
        } else {
          await api.setModsTarget(null);
          if (targetServer && targetServer.id !== settings.activeServerId) await api.setActiveServer(targetServer.id);
        }
      } catch (err) {
        toast(err.message);
      }
      if (!cancelled) setReadyKey(targetKey);
    })();
    return () => { cancelled = true; };
  }, [targetKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Wechselt der aktive Server am PC, folgt die Seite (wie im Launcher)
  useEffect(() => {
    if (targetKey.startsWith('server:') && settings.activeServerId && targetKey !== `server:${settings.activeServerId}`) {
      setTargetKey(`server:${settings.activeServerId}`);
    }
  }, [settings.activeServerId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Für Modrinth: eine Instanz hat Version und Loader, ein Server seine Modliste (wie storeManifest im Launcher)
  const storeManifest = targetInstance
    ? { gameVersion: targetInstance.gameVersion, loader: targetInstance.loader === 'vanilla' ? 'fabric' : targetInstance.loader }
    : manifest;
  const bump = () => setVersion(v => v + 1);

  if (project && hasTarget && ready) {
    return (
      <ProjectDetail
        projectRef={project}
        storeManifest={storeManifest}
        category={category}
        toast={toast}
        onInstalled={bump}
        onBack={() => setProject(null)}
      />
    );
  }

  const targetName = targetInstance?.name || (targetServer ? (manifest?.serverName || targetServer.name) : '');

  return (
    <div className="screen">
      <div className="top"><h1>Mods</h1></div>

      {servers.length === 0 && instances.length === 0 && (
        <Empty Icon={Package} text="Auf dem PC gibt es noch keinen Server und keine Instanz." />
      )}

      {hasTarget && (
        <button className="card row target" onClick={() => setPicking(true)} aria-haspopup="dialog">
          <span className="ico">{targetInstance ? <Box size={20} /> : <Globe size={20} />}</span>
          <span className="grow">
            <div className="sub">{targetInstance ? 'Instanz' : 'Server'}</div>
            <div className="title">{targetName}</div>
          </span>
          {storeManifest?.gameVersion && <span className="chip">{storeManifest.gameVersion}</span>}
          <ChevronDown size={18} color="var(--muted)" />
        </button>
      )}

      {hasTarget && (
        <>
          <Segmented
            value={view}
            onChange={setView}
            options={[{ id: 'installed', label: 'Installiert', Icon: Download }, { id: 'discover', label: 'Entdecken', Icon: Compass }]}
          />
          {/* Configs und Dateien gibt es nur unter "Installiert" (wie im Launcher) */}
          <Segmented value={view === 'discover' && LOCAL_ONLY.includes(category) ? 'mods' : category} onChange={setCategory} options={view === 'discover' ? CATEGORIES.filter(c => !LOCAL_ONLY.includes(c.id)) : CATEGORIES} />
          {!ready && <Skeletons count={4} />}
          {ready && view === 'installed' && category === 'configs' && (
            <div className="phone-config-editor"><LocalConfigEditor key={targetKey} ownerKey={targetKey} /></div>
          )}
          {ready && view === 'installed' && category === 'files' && (
            <div className="admin-embed"><LocalFileExplorer key={targetKey} ownerKey={targetKey} /></div>
          )}
          {ready && view === 'installed' && !LOCAL_ONLY.includes(category) && (
            <InstalledList key={`${targetKey}-${category}-${version}`} category={category} storeManifest={storeManifest} toast={toast} onOpenProject={setProject} />
          )}
          {ready && view === 'discover' && (
            <DiscoverList key={`${targetKey}-${LOCAL_ONLY.includes(category) ? 'mods' : category}`} storeManifest={storeManifest} category={LOCAL_ONLY.includes(category) ? 'mods' : category} onOpen={setProject} toast={toast} onInstalled={bump} />
          )}
        </>
      )}

      {picking && (
        <Sheet title="Bearbeiten für" onClose={() => setPicking(false)}>
          {servers.length > 0 && <div className="group-title" style={{ marginTop: 0 }}>Server</div>}
          <div className="list">
            {servers.map(s => (
              <button key={s.id} className={`card row ${targetKey === `server:${s.id}` ? 'sel' : ''}`} onClick={() => { setTargetKey(`server:${s.id}`); setPicking(false); }}>
                <span className="ico"><Globe size={20} /></span>
                <span className="grow"><div className="title">{s.name}</div><div className="sub">{s.address}</div></span>
              </button>
            ))}
          </div>
          {instances.length > 0 && <div className="group-title">Instanzen</div>}
          <div className="list">
            {instances.map(i => (
              <button key={i.id} className={`card row ${targetKey === `instance:${i.id}` ? 'sel' : ''}`} onClick={() => { setTargetKey(`instance:${i.id}`); setPicking(false); }}>
                <span className="ico"><Box size={20} /></span>
                <span className="grow"><div className="title">{i.name}</div><div className="sub">{i.gameVersion} · {i.loader === 'fabric' ? 'Fabric' : 'Vanilla'}</div></span>
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </div>
  );
}
