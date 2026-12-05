import React, { useMemo, useState } from 'react';
import { ArrowDownUp, BookOpen, ChevronRight, Download, FileUp, Pencil, Plus, Search, UploadCloud, X } from 'lucide-react';
import { api } from '../api/index.js';
import { useLoad } from '../hooks.js';
// Dieselbe Suche und Sortierung wie im Launcher
import { filterAndSortGuides, GUIDE_SORT_OPTIONS } from '../../../src/utils/guideFilter.js';
import { Empty, Skeletons, TopBar } from '../components/Common.jsx';
// Derselbe Renderer wie im Launcher: Infoboxen, Bilder im Text, aufklappbare Spoiler
import { renderMarkdownContent } from '../../../src/utils/guideMarkdown.jsx';
import Sheet from '../components/Sheet.jsx';
import GuideEditor from './guides/GuideEditor.jsx';
import { setGuideKeyFetcher } from '../../../src/utils/guideKeys.js';

setGuideKeyFetcher(() => api.getGuideKeys?.());

// Bilder eines Kapitels: der Launcher speichert Adressen oder Objekte mit "url"
const imageUrls = (chapter) =>
  (Array.isArray(chapter.images) ? chapter.images : [])
    .map(img => (typeof img === 'string' ? img : img?.url))
    .filter(src => typeof src === 'string' && /^(https?:\/\/|data:image\/)/i.test(src));

function GuideIcon({ src }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return <span className="ico"><BookOpen size={20} /></span>;
  return <img className="ico-img" style={{ width: 42, height: 42, borderRadius: 12 }} src={src} alt="" loading="lazy" onError={() => setFailed(true)} />;
}

let sortMemory = 'name-asc';

export default function GuidesScreen({ settings, toast }) {
  const isAdmin = Boolean(settings.enableAdminMode);
  const { data: guides, setData: setGuides, loading } = useLoad(
    () => api.getGuides().then(res => (Array.isArray(res?.guides) ? res.guides : [])), []
  );
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState(sortMemory);
  const [sortOpen, setSortOpen] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [openChapter, setOpenChapter] = useState(null);
  const [editing, setEditing] = useState(null); // Anleitung im Editor, { isNew } für eine neue
  const [publishing, setPublishing] = useState(false);
  const [lightbox, setLightbox] = useState(null);

  const shown = useMemo(() => filterAndSortGuides(guides || [], query, sort), [guides, query, sort]);
  const guide = guides?.find(g => g.id === openId);

  // Wie saveGuides im Launcher: immer die ganze Liste speichern
  async function saveAll(next) {
    const res = await api.saveGuides(next).catch(err => ({ success: false, error: err.message }));
    if (res?.success === false) {
      toast(res.error || 'Speichern fehlgeschlagen');
      return false;
    }
    setGuides(next);
    return true;
  }

  async function publish() {
    if (!window.confirm('Alle Anleitungen auf GitHub veröffentlichen? Danach sehen alle Spieler den neuen Stand.')) return;
    setPublishing(true);
    const res = await api.publishGuides().catch(err => ({ success: false, error: err.message }));
    setPublishing(false);
    toast(res?.success === false ? (res.error || 'Veröffentlichen fehlgeschlagen') : 'Anleitungen veröffentlicht');
  }

  async function exportAll() {
    const res = await api.exportGuides([]).catch(err => ({ success: false, error: err.message }));
    toast(res?.success ? `${res.count} Anleitungen gespeichert: ${res.filePath}` : (res?.error || 'Export fehlgeschlagen'));
  }

  // Wie im Launcher: gleiche ID ersetzt, neue werden hinzugefügt
  async function importFile() {
    const res = await api.importGuides();
    if (res?.canceled) return;
    if (!res?.success) { toast(res?.error || 'Import fehlgeschlagen'); return; }
    const current = guides || [];
    const known = new Set(current.map(g => g.id));
    const imported = new Map(res.guides.map(g => [g.id, g]));
    const replaced = res.guides.filter(g => known.has(g.id)).length;
    if (replaced && !window.confirm(`${replaced} vorhandene Anleitungen werden durch die aus der Datei ersetzt. Fortfahren?`)) return;
    const ok = await saveAll([...current.map(g => imported.get(g.id) || g), ...res.guides.filter(g => !known.has(g.id))]);
    if (ok) toast(`${res.guides.length - replaced} neu, ${replaced} ersetzt`);
  }

  if (editing) {
    return (
      <GuideEditor
        guide={editing.guide}
        isNew={editing.isNew}
        allGuides={guides || []}
        toast={toast}
        onCancel={() => setEditing(null)}
        onSave={async (nextGuide) => {
          const list = guides || [];
          const next = editing.isNew ? [...list, nextGuide] : list.map(g => (g.id === nextGuide.id ? nextGuide : g));
          if (await saveAll(next)) {
            setEditing(null);
            setOpenId(nextGuide.id);
            toast('Gespeichert');
          }
        }}
        onDelete={editing.isNew ? null : async () => {
          if (await saveAll((guides || []).filter(g => g.id !== editing.guide.id))) {
            setEditing(null);
            setOpenId(null);
            toast('Anleitung gelöscht');
          }
        }}
      />
    );
  }

  if (guide) {
    return (
      <div className="screen">
        <TopBar
          title={guide.title}
          onBack={() => { setOpenId(null); setOpenChapter(null); }}
          right={isAdmin && <button className="back" onClick={() => setEditing({ guide, isNew: false })} aria-label="Anleitung bearbeiten"><Pencil size={18} /></button>}
        />
        {guide.summary && <p style={{ color: 'var(--muted)', margin: '-4px 0 14px' }}>{guide.summary}</p>}
        <div className="list">
          {(guide.chapters || []).map((ch, i) => {
            const open = openChapter === ch.id || (openChapter === null && i === 0);
            return (
              <div key={ch.id} className={`card chapter ${open ? 'open' : ''}`}>
                <button onClick={() => setOpenChapter(open ? '' : ch.id)} aria-expanded={open}>
                  {ch.title}<ChevronRight size={18} className="chev" />
                </button>
                {open && (
                  <article className="body guide-reading-prose">
                    {renderMarkdownContent(ch.content, (src, alt) => setLightbox({ src, alt }))}
                    {imageUrls(ch).map(src => <img key={src} className="guide-img" src={src} alt="" loading="lazy" onClick={() => setLightbox({ src, alt: '' })} />)}
                  </article>
                )}
              </div>
            );
          })}
        </div>

        {lightbox && (
          <div className="lightbox" onClick={() => setLightbox(null)} role="dialog" aria-label="Bild groß">
            <img src={lightbox.src} alt={lightbox.alt || ''} />
            {lightbox.alt && <div className="lightbox-caption">{lightbox.alt}</div>}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="screen">
      <TopBar title="Anleitungen" />

      <div className="search-row">
        <label className="search" style={{ marginBottom: 0, flex: 1 }}>
          <Search size={18} />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Anleitungen durchsuchen" aria-label="Anleitungen durchsuchen" />
          {query && <button className="icon-btn" style={{ width: 28, height: 28 }} onClick={() => setQuery('')} aria-label="Suche leeren"><X size={16} /></button>}
        </label>
        <button className="icon-btn big" onClick={() => setSortOpen(true)} aria-label="Sortierung">
          <ArrowDownUp size={20} />
        </button>
      </div>
      <div className="meta-line">{GUIDE_SORT_OPTIONS.find(o => o.id === sort)?.label}{guides ? ` · ${shown.length} von ${guides.length}` : ''}</div>

      {isAdmin && (
        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          <button className="btn-primary" style={{ flex: 1 }} onClick={() => setEditing({ guide: null, isNew: true })}><Plus size={16} />Neue Anleitung</button>
          <button className="btn-secondary" style={{ flex: 1 }} disabled={publishing} onClick={publish}><UploadCloud size={16} />{publishing ? 'Lädt hoch ...' : 'Veröffentlichen'}</button>
        </div>
      )}
      {isAdmin && (
        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          <button className="btn-secondary" style={{ flex: 1 }} onClick={importFile} disabled={loading}><FileUp size={16} />Importieren</button>
          <button className="btn-secondary" style={{ flex: 1 }} onClick={exportAll} disabled={!guides?.length}><Download size={16} />Exportieren</button>
        </div>
      )}

      {loading && !guides && <Skeletons count={3} />}
      {!loading && guides?.length === 0 && <Empty Icon={BookOpen} text="Es gibt noch keine Anleitungen. Sie gehören zum aktiven Server im Launcher." />}
      {!loading && guides?.length > 0 && shown.length === 0 && <Empty Icon={Search} text={`Keine Anleitungen für "${query}" gefunden.`} />}

      <div className="list">
        {shown.map(g => (
          <button key={g.id} className="card row" onClick={() => setOpenId(g.id)}>
            <GuideIcon src={g.iconUrl} />
            <span className="grow">
              <div className="title">{g.title}</div>
              <div className="sub">{g.summary || `${(g.chapters || []).length} Kapitel`}</div>
            </span>
            <ChevronRight size={18} color="var(--muted)" />
          </button>
        ))}
      </div>

      {sortOpen && (
        <Sheet title="Sortieren nach" onClose={() => setSortOpen(false)}>
          <div className="chips">
            {GUIDE_SORT_OPTIONS.map(opt => (
              <button key={opt.id} className={`pill ${sort === opt.id ? 'on' : ''}`} onClick={() => { setSort(opt.id); sortMemory = opt.id; setSortOpen(false); }}>{opt.label}</button>
            ))}
          </div>
        </Sheet>
      )}
    </div>
  );
}
