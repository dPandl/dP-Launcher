import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, Check, Compass, Download, Loader, Search, SlidersHorizontal } from 'lucide-react';
import { searchProjects, getProjectVersions } from '../../api/modrinth.js';
import { formatCount, SORT_OPTIONS } from '../../../../src/components/modrinth/modrinthUi.jsx';
import { Empty, Skeletons, Switch } from '../../components/Common.jsx';
import ProjectIcon from '../../components/ProjectIcon.jsx';
import Sheet from '../../components/Sheet.jsx';
import { installWithDependencies, pickBestVersion } from './install.js';

const PAGE = 20;

export default function DiscoverList({ storeManifest, category, onOpen, toast, onInstalled }) {
  const gameVersion = storeManifest?.gameVersion || '';
  const loader = storeManifest?.loader || '';
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('relevance');
  const [compatible, setCompatible] = useState(true);
  const [hits, setHits] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);
  const [busy, setBusy] = useState({});
  const [done, setDone] = useState({});
  const requestId = useRef(0);

  const load = useCallback(async (offset) => {
    const id = ++requestId.current;
    setLoading(true);
    setError('');
    try {
      const res = await searchProjects({
        query, category, sort, offset, limit: PAGE,
        gameVersion: compatible ? gameVersion : '',
        loader: compatible ? loader : ''
      });
      if (id !== requestId.current) return;
      setHits(prev => (offset === 0 ? res.hits : [...prev, ...res.hits]));
      setTotal(res.total_hits);
    } catch (err) {
      if (id === requestId.current) setError(err.message);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [query, category, sort, compatible, gameVersion, loader]);

  // Beim Tippen kurz warten, damit nicht jeder Buchstabe eine Anfrage auslöst
  useEffect(() => {
    const t = setTimeout(() => load(0), query ? 350 : 0);
    return () => clearTimeout(t);
  }, [load, query]);

  async function quickInstall(hit) {
    setBusy(b => ({ ...b, [hit.project_id]: true }));
    try {
      const versions = await getProjectVersions(hit.project_id, { gameVersion: gameVersion, loader: loader, category });
      const version = pickBestVersion(versions);
      if (!version) {
        toast(`Keine Version für ${gameVersion} gefunden`);
        return;
      }
      const project = { id: hit.project_id, slug: hit.slug, title: hit.title, icon_url: hit.icon_url, description: hit.description };
      const res = await installWithDependencies({ gameVersion, loader, category, project, version });
      if (res.ok) {
        setDone(d => ({ ...d, [hit.project_id]: true }));
        onInstalled();
        toast(res.installed.length > 1 ? `${hit.title} und ${res.installed.length - 1} Abhängigkeit(en) installiert` : `${hit.title} installiert`);
      } else toast(res.error || 'Installation fehlgeschlagen');
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(b => ({ ...b, [hit.project_id]: false }));
    }
  }

  const sortLabel = SORT_OPTIONS.find(s => s.id === sort)?.label;

  return (
    <>
      <div className="search-row">
        <label className="search" style={{ marginBottom: 0, flex: 1 }}>
          <Search size={18} />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Auf Modrinth suchen" aria-label="Auf Modrinth suchen" />
        </label>
        <button className="icon-btn big" onClick={() => setFilterOpen(true)} aria-label="Filter und Sortierung"><SlidersHorizontal size={20} /></button>
      </div>
      <div className="meta-line">
        {compatible ? `Passend zu ${gameVersion}${loader !== 'vanilla' && category === 'mods' ? ` · ${loader === 'fabric' ? 'Fabric' : loader}` : ''}` : 'Alle Versionen'}
        {' · '}{sortLabel}{!loading && total > 0 ? ` · ${formatCount(total)} Treffer` : ''}
      </div>

      {error && <Empty Icon={Compass} text={`${error}. Prüfe die Verbindung des Handys.`} />}
      {loading && hits.length === 0 && !error && <Skeletons count={5} />}
      {!loading && !error && hits.length === 0 && <Empty Icon={Compass} text="Dazu gibt es nichts. Probiere einen anderen Begriff oder schalte den Filter für passende Versionen aus." />}

      <div className="list">
        {hits.map(hit => (
          <div key={hit.project_id} className="card row top-align">
            <button className="row-main" onClick={() => onOpen(hit.project_id)}>
              <ProjectIcon src={hit.icon_url} category={category} size={52} />
              <span className="grow">
                <div className="title">{hit.title}</div>
                <div className="sub">von {hit.author}</div>
                <div className="desc">{hit.description}</div>
                <div className="stats"><ArrowDownToLine size={12} />{formatCount(hit.downloads)}</div>
              </span>
            </button>
            <button
              className={`install-btn ${done[hit.project_id] ? 'done' : ''}`}
              disabled={busy[hit.project_id] || done[hit.project_id]}
              onClick={() => quickInstall(hit)}
              aria-label={done[hit.project_id] ? `${hit.title} ist installiert` : `${hit.title} installieren`}
            >
              {busy[hit.project_id] ? <Loader size={18} className="spin" /> : done[hit.project_id] ? <Check size={18} /> : <Download size={18} />}
            </button>
          </div>
        ))}
      </div>

      {hits.length > 0 && hits.length < total && (
        <button className="btn-secondary wide" style={{ marginTop: 12 }} disabled={loading} onClick={() => load(hits.length)}>
          {loading ? <Loader size={18} className="spin" /> : 'Mehr laden'}
        </button>
      )}

      {filterOpen && (
        <Sheet title="Filter" onClose={() => setFilterOpen(false)}>
          <div className="card row" style={{ marginBottom: 14 }}>
            <span className="grow">
              <div className="title">Nur passende Version</div>
              <div className="sub">{gameVersion}{category === 'mods' && loader !== 'vanilla' ? ` · ${loader === 'fabric' ? 'Fabric' : loader}` : ''}</div>
            </span>
            <Switch on={compatible} onChange={setCompatible} label="Nur passende Version" />
          </div>
          <div className="group-title" style={{ marginTop: 4 }}>Sortieren nach</div>
          <div className="chips">
            {SORT_OPTIONS.map(opt => (
              <button key={opt.id} className={`pill ${sort === opt.id ? 'on' : ''}`} onClick={() => setSort(opt.id)}>{opt.label}</button>
            ))}
          </div>
        </Sheet>
      )}
    </>
  );
}
