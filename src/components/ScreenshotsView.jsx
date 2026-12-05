import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useBackHandler } from '../utils/useBackHandler';
import {
  ArrowDownUp, ArrowLeft, Box, Camera, ChevronLeft, ChevronRight, ClipboardCopy, Download, FolderOpen, Globe,
  Images, RefreshCw, Search, Share2, Trash2, X, Check
} from 'lucide-react';
import Dropdown from './common/Dropdown';
import { appConfirm, appAlert } from '../utils/appDialog';

// Screenshots aller Server und Instanzen, wie ein Fotoalbum: "Alle Bilder" oder nach "Instanzen" sortiert.
// Gemeinsam für den Launcher und die Handy-Seite (dort kommen die Bilder über die Handy-Anbindung).

const SORTS = [
  { id: 'date', label: 'Datum', compare: (a, b) => b.mtime - a.mtime },
  { id: 'name', label: 'Name', compare: (a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }) },
  { id: 'size', label: 'Größe', compare: (a, b) => b.size - a.size }
];

const STORE_KEY = 'dp_launcher_screenshots_view';
function loadView() {
  try { return JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {}; } catch { return {}; }
}
function saveView(view) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(view)); } catch { /* egal */ }
}

const isPhone = () => Boolean(window.electronAPI?.companion);
const formatDate = (ms) => new Date(ms).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const formatSize = (bytes) => (bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
const countLabel = (n) => (n === 1 ? '1 Bild' : n ? `${n} Bilder` : 'Noch leer');

export default function ScreenshotsView({ onBack = null, toast = null }) {
  const phone = isPhone();
  const saved = useMemo(loadView, []);
  const [items, setItems] = useState([]);
  const [owners, setOwners] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [mode, setMode] = useState(saved.mode === 'all' ? 'all' : 'owners');
  const [album, setAlbum] = useState(null); // Besitzer-Schlüssel des geöffneten Albums
  const [sortId, setSortId] = useState(SORTS.some(s => s.id === saved.sortId) ? saved.sortId : 'date');
  const [reverse, setReverse] = useState(Boolean(saved.reverse));
  const [turns, setTurns] = useState(saved.reverse ? 1 : 0);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState({});
  const [previewId, setPreviewId] = useState(null);
  // Am Handy liegt Zurück unten links statt oben
  useBackHandler(phone && (album || onBack) ? () => (album ? setAlbum(null) : onBack()) : null);
  const notify = useCallback((msg) => (toast ? toast(msg) : appAlert(msg)), [toast]);

  useEffect(() => saveView({ mode, sortId, reverse }), [mode, sortId, reverse]);

  const load = useCallback(async () => {
    try {
      const res = await window.electronAPI.listScreenshots();
      if (!res?.success) throw new Error(res?.error || 'Die Screenshots konnten nicht geladen werden.');
      setItems(res.items || []);
      setOwners(res.owners || []);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const off = window.electronAPI?.onScreenshotsChanged?.(() => load());
    // Wer zurück zum Fenster kommt, sieht neue Screenshots aus dem Spiel
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    return () => { off?.(); window.removeEventListener('focus', onFocus); };
  }, [load]);

  const needle = query.trim().toLowerCase();
  const sorted = useMemo(() => {
    const compare = (SORTS.find(s => s.id === sortId) || SORTS[0]).compare;
    const list = items
      .filter(item => !needle || `${item.name} ${item.ownerName} ${formatDate(item.mtime)}`.toLowerCase().includes(needle))
      .sort((a, b) => compare(a, b) || a.id.localeCompare(b.id));
    return reverse ? list.reverse() : list;
  }, [items, needle, sortId, reverse]);

  // Mit Suche immer flach über alle Instanzen
  const showAlbums = mode === 'owners' && !needle;
  const currentOwner = showAlbums && album ? owners.find(o => o.key === album) : null;
  useEffect(() => { if (album && !owners.some(o => o.key === album) && !loading) setAlbum(null); }, [owners, album, loading]);
  const visible = showAlbums ? (currentOwner ? sorted.filter(i => i.ownerKey === currentOwner.key) : []) : sorted;
  const albums = showAlbums && !currentOwner
    ? owners.map(o => ({ ...o, shots: sorted.filter(i => i.ownerKey === o.key) }))
      .sort((a, b) => (b.shots[0]?.mtime || 0) - (a.shots[0]?.mtime || 0) || a.name.localeCompare(b.name, 'de'))
    : [];

  const pickedIds = visible.filter(i => picked[i.id]).map(i => i.id);
  const lastPick = useRef(null);
  const pick = (item, on, shift) => {
    const from = shift && lastPick.current ? visible.findIndex(i => i.id === lastPick.current) : -1;
    const to = visible.findIndex(i => i.id === item.id);
    lastPick.current = item.id;
    if (from < 0 || to < 0) { setPicked(prev => ({ ...prev, [item.id]: on })); return; }
    const range = visible.slice(Math.min(from, to), Math.max(from, to) + 1);
    setPicked(prev => { const next = { ...prev }; range.forEach(i => { next[i.id] = on; }); return next; });
  };

  const remove = async (ids) => {
    if (!ids.length) return;
    const one = ids.length === 1;
    const ok = await appConfirm(phone
      ? `${one ? 'Der Screenshot wird' : `${ids.length} Screenshots werden`} auf dem PC in den Papierkorb gelegt.`
      : `${one ? 'Der Screenshot kommt' : `${ids.length} Screenshots kommen`} in den Papierkorb. Dort kannst du ${one ? 'ihn' : 'sie'} wiederherstellen.`, {
      title: one ? 'Screenshot löschen?' : `${ids.length} Screenshots löschen?`,
      confirmLabel: 'Löschen',
      cancelLabel: 'Abbrechen',
      danger: true
    });
    if (!ok) return;
    const res = await window.electronAPI.deleteScreenshots(ids);
    if (!res?.success) { notify(res?.error || 'Löschen fehlgeschlagen'); return; }
    setPicked({});
    if (previewId && ids.includes(previewId)) {
      const idx = visible.findIndex(i => i.id === previewId);
      const next = visible.filter(i => !ids.includes(i.id))[Math.min(idx, visible.length - ids.length - 1)];
      setPreviewId(next ? next.id : null);
    }
    load();
  };

  const switchMode = (next) => {
    if (next === mode) return;
    setMode(next);
    setAlbum(null);
    setPicked({});
  };

  const total = items.length;
  const pageTitle = currentOwner ? currentOwner.name : 'Screenshots';

  return (
    <div className="shots-page">
      <div className="shots-head">
        {!phone && (onBack || currentOwner) && (
          <button type="button" className="btn-secondary shots-back" onClick={() => (currentOwner ? setAlbum(null) : onBack())}>
            <ArrowLeft size={16} />
            <span>{currentOwner ? 'Alle Instanzen' : 'Zurück'}</span>
          </button>
        )}
        <div className="shots-title">
          <h1>{pageTitle}</h1>
          <span>{currentOwner ? `${currentOwner.kind === 'server' ? 'Server' : 'Instanz'} · ${countLabel(visible.length)}` : `${countLabel(total)} aus ${owners.length === 1 ? '1 Instanz' : `${owners.length} Instanzen`}`}</span>
        </div>
        {!phone && currentOwner && (
          <button type="button" className="btn-secondary shots-icon-btn" onClick={() => window.electronAPI.openScreenshotFolder(currentOwner.key)} title="Ordner öffnen" aria-label="Ordner öffnen">
            <FolderOpen size={16} />
          </button>
        )}
        <button type="button" className="btn-secondary shots-icon-btn" onClick={() => { setLoading(true); load(); }} title="Neu laden" aria-label="Neu laden">
          <RefreshCw size={16} className={loading ? 'spin' : ''} />
        </button>
      </div>

      <div className="shots-toolbar">
        <div className="segmented-control shots-mode" role="tablist" aria-label="Ansicht">
          {[['all', 'Alle Bilder'], ['owners', 'Instanzen']].map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={mode === id} className={`segmented-control-btn ${mode === id ? 'active' : ''}`} onClick={() => switchMode(id)}>
              {id === 'all' ? <Images size={14} /> : <Box size={14} />}
              <span>{label}</span>
            </button>
          ))}
        </div>
        <label className="shots-search">
          <Search size={15} />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Suchen (Name, Instanz, Datum)" aria-label="Screenshots suchen" />
        </label>
        <Dropdown value={sortId} onChange={(e) => setSortId(e.target.value)} aria-label="Sortieren nach" style={{ height: '38px', minWidth: '120px', fontSize: '13px' }}>
          {SORTS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
        </Dropdown>
        <button
          type="button"
          className="btn-secondary shots-icon-btn"
          onClick={() => { setReverse(r => !r); setTurns(t => t + 1); }}
          title={reverse ? 'Reihenfolge: umgekehrt' : 'Reihenfolge umkehren'}
          aria-label="Reihenfolge umkehren"
          aria-pressed={reverse}
        >
          <span className="shots-turn" style={{ transform: `rotate(${turns * 180}deg)` }}><ArrowDownUp size={16} /></span>
        </button>
      </div>

      {visible.length > 0 && (
        <div className="shots-pickbar">
          <button type="button" className="btn-secondary" onClick={() => setPicked(Object.fromEntries(visible.map(i => [i.id, true])))}>Alle auswählen</button>
          {pickedIds.length > 0 && <button type="button" className="btn-secondary" onClick={() => setPicked({})}>Keine</button>}
          {pickedIds.length > 0 && (
            <button type="button" className="btn-secondary shots-danger" onClick={() => remove(pickedIds)}>
              <Trash2 size={14} />
              <span>{pickedIds.length} löschen</span>
            </button>
          )}
        </div>
      )}

      {error && <div className="shots-error">{error}</div>}

      {albums.length > 0 && (
        <div className="shots-albums">
          {albums.map((a, idx) => (
            <button key={a.key} type="button" className="shots-album" onClick={() => setAlbum(a.key)} title={`${a.name} öffnen`} style={{ animationDelay: `${Math.min(idx * 35, 250)}ms` }}>
              {/* Die nächsten zwei Bilder liegen versetzt hinter dem Titelbild, wie ein Stapel */}
              <div className="shots-stack">
                <div className="shots-stack-card back2">{a.shots[2] && <img src={a.shots[2].thumbUrl} alt="" loading="lazy" draggable={false} />}</div>
                <div className="shots-stack-card back1">{a.shots[1] && <img src={a.shots[1].thumbUrl} alt="" loading="lazy" draggable={false} />}</div>
                <div className="shots-stack-card cover">
                  {a.shots[0]
                    ? <img src={a.shots[0].thumbUrl} alt="" loading="lazy" draggable={false} />
                    : <Camera size={28} className="shots-empty-icon" />}
                </div>
              </div>
              <div className="shots-album-name">
                {a.kind === 'server' ? <Globe size={13} /> : <Box size={13} />}
                <span>{a.name}</span>
              </div>
              <div className="shots-album-count">{countLabel(a.shots.length)}</div>
            </button>
          ))}
        </div>
      )}

      {!loading && visible.length === 0 && albums.length === 0 && (
        <div className="shots-empty">
          <Camera size={34} />
          <p>{needle ? 'Nichts gefunden.' : currentOwner ? 'In dieser Instanz gibt es noch keine Screenshots.' : 'Noch keine Screenshots.'}</p>
          {!needle && <span>Drück im Spiel F2, dann erscheint der Screenshot hier.</span>}
        </div>
      )}

      {visible.length > 0 && (
        <div className="shots-grid">
          {visible.map((item, idx) => (
            <div key={item.id} className={`shots-card ${picked[item.id] ? 'picked' : ''}`} style={{ animationDelay: `${Math.min(idx * 25, 250)}ms` }}>
              <button type="button" className="shots-thumb" onClick={() => setPreviewId(item.id)} aria-label={`${item.name} ansehen`}>
                <img src={item.thumbUrl} alt="" loading="lazy" decoding="async" draggable={false} />
              </button>
              <label className="shots-check" title="Auswählen" onClick={(e) => e.stopPropagation()}>
                <input type="checkbox" checked={Boolean(picked[item.id])} onChange={(e) => pick(item, e.target.checked, e.nativeEvent?.shiftKey)} aria-label={`${item.name} auswählen`} />
                <span><Check size={12} /></span>
              </label>
              <button type="button" className="shots-card-delete" onClick={() => remove([item.id])} title="Löschen" aria-label={`${item.name} löschen`}>
                <Trash2 size={13} />
              </button>
              <div className="shots-meta">
                <div className="shots-date">{formatDate(item.mtime)}</div>
                {!currentOwner && <div className="shots-owner">{item.ownerKind === 'server' ? <Globe size={11} /> : <Box size={11} />}<span>{item.ownerName}</span></div>}
              </div>
            </div>
          ))}
        </div>
      )}

      {previewId && (
        <ShotPreview
          items={visible}
          activeId={previewId}
          onChange={setPreviewId}
          onClose={() => setPreviewId(null)}
          onDelete={(id) => remove([id])}
          notify={notify}
          phone={phone}
        />
      )}
    </div>
  );
}

// Große Ansicht: blättern (Pfeile, Tasten, Wischen), zoomen (Mausrad, zwei Finger, Doppelklick), Werkzeuge
function ShotPreview({ items, activeId, onChange, onClose, onDelete, notify, phone }) {
  const index = items.findIndex(i => i.id === activeId);
  const item = items[index];
  const [zoom, setZoom] = useState({ s: 1, x: 0, y: 0 });
  const [busy, setBusy] = useState(null);
  const stageRef = useRef(null);
  const pointers = useRef(new Map());
  const gesture = useRef(null);

  useEffect(() => { setZoom({ s: 1, x: 0, y: 0 }); }, [activeId]);
  useEffect(() => { if (!item) onClose(); }, [item, onClose]);

  const step = useCallback((delta) => {
    if (!items.length) return;
    const next = items[(index + delta + items.length) % items.length];
    if (next) onChange(next.id);
  }, [items, index, onChange]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
      else if (e.key === 'ArrowRight') step(1);
      else if (e.key === 'ArrowLeft') step(-1);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [step, onClose]);

  const clampZoom = (s) => Math.min(6, Math.max(1, s));
  const zoomAt = (clientX, clientY, factor) => {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = clientX - rect.left - rect.width / 2;
    const cy = clientY - rect.top - rect.height / 2;
    setZoom(prev => {
      const s = clampZoom(prev.s * factor);
      if (s === 1) return { s: 1, x: 0, y: 0 };
      const k = s / prev.s;
      return { s, x: cx - (cx - prev.x) * k, y: cy - (cy - prev.y) * k };
    });
  };

  // Mausrad nicht passiv anmelden, damit der Browser nicht die ganze Seite bewegt
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    const onWheel = (e) => { e.preventDefault(); zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015))); };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  });

  const onPointerDown = (e) => {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const pts = [...pointers.current.values()];
    if (pts.length === 2) {
      gesture.current = { kind: 'pinch', dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y), cx: (pts[0].x + pts[1].x) / 2, cy: (pts[0].y + pts[1].y) / 2 };
    } else if (pts.length === 1) {
      gesture.current = { kind: zoom.s > 1 ? 'pan' : 'swipe', x: e.clientX, y: e.clientY, ox: zoom.x, oy: zoom.y, t: Date.now() };
    }
  };
  const onPointerMove = (e) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (!g) return;
    const pts = [...pointers.current.values()];
    if (g.kind === 'pinch' && pts.length === 2) {
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const cx = (pts[0].x + pts[1].x) / 2;
      const cy = (pts[0].y + pts[1].y) / 2;
      zoomAt(cx, cy, dist / (g.dist || dist));
      setZoom(prev => (prev.s > 1 ? { ...prev, x: prev.x + (cx - g.cx), y: prev.y + (cy - g.cy) } : prev));
      gesture.current = { ...g, dist, cx, cy };
    } else if (g.kind === 'pan') {
      setZoom(prev => ({ ...prev, x: g.ox + (e.clientX - g.x), y: g.oy + (e.clientY - g.y) }));
    }
  };
  const onPointerUp = (e) => {
    const g = gesture.current;
    pointers.current.delete(e.pointerId);
    if (g?.kind === 'swipe' && pointers.current.size === 0) {
      const dx = e.clientX - g.x;
      const dy = e.clientY - g.y;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5 && Date.now() - g.t < 800) step(dx < 0 ? 1 : -1);
      else if (dy > 110 && Math.abs(dy) > Math.abs(dx) * 1.5) onClose();
    }
    if (pointers.current.size === 0) gesture.current = null;
    else if (pointers.current.size === 1) {
      const [p] = [...pointers.current.values()];
      gesture.current = { kind: 'pan', x: p.x, y: p.y, ox: zoom.x, oy: zoom.y, t: Date.now() };
    }
  };

  const run = async (key, fn) => {
    setBusy(key);
    try { await fn(); } finally { setBusy(null); }
  };

  // Handy: Teilen über das Teilen-Menü (WhatsApp usw.), wenn der Browser es hier erlaubt
  const canShareFiles = phone && typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && window.isSecureContext;
  const share = () => run('share', async () => {
    try {
      const blob = await (await fetch(item.url)).blob();
      const file = new File([blob], item.name, { type: blob.type || 'image/png' });
      if (navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: item.name });
      else notify('Dein Browser kann dieses Bild nicht teilen. Halte das Bild gedrückt und wähle „Teilen“.');
    } catch (err) {
      if (err?.name !== 'AbortError') notify('Teilen hat nicht geklappt. Halte das Bild gedrückt und wähle „Teilen“.');
    }
  });

  if (!item) return null;
  return (
    <div className="shots-preview" role="dialog" aria-label={`Screenshot ${item.name}`}>
      <div className="shots-preview-bar">
        <div className="shots-preview-info">
          <strong>{formatDate(item.mtime)}</strong>
          <span>{item.ownerName} · {formatSize(item.size)} · {index + 1} von {items.length}</span>
        </div>
        <div className="shots-preview-tools">
          {phone ? (
            <>
              {canShareFiles && (
                <button type="button" className="shots-tool" onClick={share} disabled={busy === 'share'} title="Teilen" aria-label="Teilen">
                  <Share2 size={18} />
                </button>
              )}
              <a className="shots-tool" href={item.downloadUrl} download={item.name} title="Auf dem Handy speichern" aria-label="Auf dem Handy speichern">
                <Download size={18} />
              </a>
            </>
          ) : (
            <>
              <button type="button" className="shots-tool" title="In die Zwischenablage kopieren" aria-label="In die Zwischenablage kopieren" disabled={busy === 'copy'}
                onClick={() => run('copy', async () => { const res = await window.electronAPI.copyScreenshot(item.id); notify(res?.success ? 'In die Zwischenablage kopiert' : (res?.error || 'Kopieren fehlgeschlagen')); })}>
                <ClipboardCopy size={18} />
              </button>
              <button type="button" className="shots-tool" title="Im Ordner zeigen" aria-label="Im Ordner zeigen" onClick={() => window.electronAPI.revealScreenshot(item.id)}>
                <FolderOpen size={18} />
              </button>
            </>
          )}
          <button type="button" className="shots-tool danger" onClick={() => onDelete(item.id)} title="Löschen" aria-label="Löschen">
            <Trash2 size={18} />
          </button>
          <button type="button" className="shots-tool" onClick={onClose} title="Schließen (Esc)" aria-label="Schließen">
            <X size={20} />
          </button>
        </div>
      </div>

      <div
        ref={stageRef}
        className="shots-stage"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={(e) => (zoom.s > 1 ? setZoom({ s: 1, x: 0, y: 0 }) : zoomAt(e.clientX, e.clientY, 2.5))}
        onClick={(e) => { if (e.target === e.currentTarget && zoom.s === 1) onClose(); }}
      >
        <img
          key={item.id}
          src={item.url}
          alt={item.name}
          draggable={false}
          className="shots-full"
          style={{ transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.s})`, cursor: zoom.s > 1 ? 'grab' : 'zoom-in' }}
        />
        {/* Während das Original lädt, steht die Vorschau schon da */}
        <img src={item.thumbUrl} alt="" aria-hidden="true" className="shots-full shots-full-placeholder" />
      </div>

      {items.length > 1 && (
        <>
          <button type="button" className="shots-nav prev" onClick={() => step(-1)} aria-label="Vorheriges Bild"><ChevronLeft size={26} /></button>
          <button type="button" className="shots-nav next" onClick={() => step(1)} aria-label="Nächstes Bild"><ChevronRight size={26} /></button>
        </>
      )}
      {phone && !canShareFiles && <div className="shots-hint">Zum Teilen das Bild gedrückt halten und „Teilen“ wählen.</div>}
    </div>
  );
}
