import React, { useEffect, useState } from 'react';
import { ArrowDownToLine, Calendar, Check, Download, ExternalLink, Loader } from 'lucide-react';
import { api } from '../../api/index.js';
import { getProject, getProjectVersions, primaryFile } from '../../api/modrinth.js';
import { formatCount, formatDate, formatFileSize, formatTagName } from '../../../../src/components/modrinth/modrinthUi.jsx';
import { Empty, Skeletons, TopBar } from '../../components/Common.jsx';
import Markdown from '../../components/Markdown.jsx';
import ProjectIcon from '../../components/ProjectIcon.jsx';
import { installWithDependencies } from './install.js';

const TYPE_LABEL = { release: 'Release', beta: 'Beta', alpha: 'Alpha' };

export default function ProjectDetail({ projectRef, storeManifest, category, toast, onInstalled, onBack }) {
  const gameVersion = storeManifest?.gameVersion || '';
  const loader = storeManifest?.loader || '';
  const [project, setProject] = useState(null);
  const [versions, setVersions] = useState(null);
  const [installed, setInstalled] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [bodyOpen, setBodyOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setProject(null);
    setVersions(null);
    setError('');
    Promise.all([
      getProject(projectRef),
      getProjectVersions(projectRef, { gameVersion: gameVersion, loader: loader, category }),
      api.getInstalledItems(category)
    ]).then(([p, v, items]) => {
      if (cancelled) return;
      setProject(p);
      setVersions(v);
      setInstalled(items.map(i => i.filename.replace(/\.disabled$/, '')));
    }).catch(err => { if (!cancelled) setError(err.message); });
    return () => { cancelled = true; };
  }, [projectRef, gameVersion, loader, category]);

  async function install(version) {
    setBusy(version.id);
    try {
      const res = await installWithDependencies({ gameVersion, loader, category, project, version, installedFilenames: installed });
      if (res.ok) {
        const file = primaryFile(version);
        setInstalled(prev => [...prev, file.filename]);
        onInstalled();
        toast(res.installed.length > 1 ? `Installiert, dazu ${res.installed.length - 1} Abhängigkeit(en)` : 'Installiert');
      } else toast(res.error || 'Installation fehlgeschlagen');
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy('');
    }
  }

  if (error) {
    return <div className="screen"><TopBar title="Projekt" onBack={onBack} /><Empty text={error} /></div>;
  }
  if (!project) {
    return <div className="screen"><TopBar title="Projekt" onBack={onBack} /><Skeletons count={3} /></div>;
  }

  const shown = showAll ? versions : versions.slice(0, 6);

  return (
    <div className="screen">
      <TopBar title={project.title} onBack={onBack} />

      <div className="detail-head">
        <ProjectIcon src={project.icon_url} category={category} size={72} />
        <div className="grow">
          <div className="desc" style={{ WebkitLineClamp: 4 }}>{project.description}</div>
        </div>
      </div>

      <div className="stat-row">
        <span><ArrowDownToLine size={14} />{formatCount(project.downloads)}</span>
        <span><Calendar size={14} />{formatDate(project.updated)}</span>
        <a href={`https://modrinth.com/${project.project_type}/${project.slug}`} target="_blank" rel="noreferrer"><ExternalLink size={14} />Modrinth</a>
      </div>

      {project.categories?.length > 0 && (
        <div className="chips" style={{ margin: '12px 0' }}>
          {project.categories.slice(0, 6).map(c => <span key={c} className="chip">{formatTagName(c)}</span>)}
        </div>
      )}

      <div className="group-title">Passende Versionen</div>
      {versions.length === 0 && (
        <Empty text={`Keine Version für ${gameVersion}${category === 'mods' && loader !== 'vanilla' ? ` und ${loader === 'fabric' ? 'Fabric' : loader}` : ''} vorhanden.`} />
      )}
      <div className="list">
        {shown.map(version => {
          const file = primaryFile(version);
          const isInstalled = file && installed.includes(file.filename);
          return (
            <div key={version.id} className="card row">
              <span className="grow">
                <div className="title">{version.version_number}</div>
                <div className="sub">
                  <span className={`chip ${version.version_type === 'release' ? 'ok' : ''}`}>{TYPE_LABEL[version.version_type] || version.version_type}</span>
                  {' '}{version.game_versions.slice(-3).join(', ')} · {formatFileSize(file?.size)}
                </div>
                <div className="sub">{formatDate(version.date_published)}</div>
              </span>
              <button
                className={`install-btn ${isInstalled ? 'done' : ''}`}
                disabled={!!busy || isInstalled || !file}
                onClick={() => install(version)}
                aria-label={isInstalled ? 'Bereits installiert' : `Version ${version.version_number} installieren`}
              >
                {busy === version.id ? <Loader size={18} className="spin" /> : isInstalled ? <Check size={18} /> : <Download size={18} />}
              </button>
            </div>
          );
        })}
      </div>
      {versions.length > 6 && !showAll && (
        <button className="btn-secondary wide" style={{ marginTop: 10 }} onClick={() => setShowAll(true)}>Alle {versions.length} Versionen zeigen</button>
      )}

      <div className="group-title">Beschreibung</div>
      <div className={`card md-card ${bodyOpen ? 'open' : ''}`}>
        <Markdown source={project.body || project.description} />
      </div>
      {!bodyOpen && <button className="btn-secondary wide" style={{ marginTop: 10 }} onClick={() => setBodyOpen(true)}>Ganze Beschreibung lesen</button>}
    </div>
  );
}
