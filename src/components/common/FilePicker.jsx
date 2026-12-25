import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUp, Check, Download, File, FileText, Folder, HardDrive, Home, Monitor, X } from 'lucide-react';
import { pickNext, setTvFocus } from '../../utils/tvNavigation';
import { appAlert } from '../../utils/appDialog';
import './FilePicker.css';

// Eigene Dateiauswahl für TV-Modus und Steam Gaming Mode. Der Hauptprozess öffnet sie und listet die Ordner.
const SHORTCUT_ICONS = { downloads: Download, documents: FileText, desktop: Monitor, home: Home, drive: HardDrive };
const DIRECTIONS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };

const tvActive = () => document.documentElement.classList.contains('tv-mode');
const afterRender = (run) => requestAnimationFrame(() => requestAnimationFrame(run));

function focusElement(el) {
  if (!el) return;
  if (tvActive()) setTvFocus(el);
  else {
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: 'nearest' });
  }
}

const sizeText = (bytes) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
const dateText = (ms) => new Date(ms).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });

export default function FilePicker() {
  const [request, setRequest] = useState(null);
  const [listing, setListing] = useState(null);
  const [selected, setSelected] = useState([]);
  const [note, setNote] = useState('');
  const overlay = useRef(null);
  const confirmButton = useRef(null);
  const current = useRef(null); // offene Anfrage
  const previousFocus = useRef(null);
  const sequence = useRef(0);
  const listingRef = useRef(null);
  listingRef.current = listing;

  const close = useCallback(() => {
    current.current = null;
    setRequest(null);
    setListing(null);
    setSelected([]);
    setNote('');
    const back = previousFocus.current;
    afterRender(() => { if (back && document.body.contains(back)) focusElement(back); });
  }, []);

  const open = useCallback(async (id, dir, focusPath) => {
    const round = ++sequence.current;
    const result = await window.electronAPI.filePickerList(id, dir);
    if (round !== sequence.current || current.current?.id !== id) return;
    if (!result) { close(); return; }
    setListing(result);
    setNote('');
    afterRender(() => {
      const root = overlay.current;
      if (!root) return;
      const rows = [...root.querySelectorAll('.fp-row')];
      focusElement(rows.find(row => row.dataset.path === focusPath) || rows[0] || root.querySelector('.fp-up:not(:disabled)') || root.querySelector('.fp-side button'));
    });
  }, [close]);

  useEffect(() => {
    if (!window.electronAPI?.onFilePickerOpen) return undefined;
    const stopOpen = window.electronAPI.onFilePickerOpen((next) => {
      previousFocus.current = document.querySelector('[data-tv-focus]') || document.activeElement;
      current.current = next;
      setSelected([]);
      setListing(null);
      setRequest(next);
      open(next.id, null);
    });
    const stopSaved = window.electronAPI.onFileSaved(({ filePath }) => {
      appAlert(`Die Datei liegt hier: ${filePath}`, { title: 'Datei gespeichert' });
    });
    return () => {
      stopOpen();
      stopSaved();
      if (current.current) window.electronAPI.filePickerFinish(current.current.id, null);
    };
  }, [open]);

  const finish = async (paths) => {
    const id = current.current?.id;
    if (!id) return;
    const result = await window.electronAPI.filePickerFinish(id, paths);
    if (paths && result && !result.success && result.error) { setNote(result.error); return; }
    close();
  };

  const goUp = () => {
    const now = listingRef.current;
    if (current.current && now?.parent) open(current.current.id, now.parent, now.dir);
  };

  // B und Escape: eine Ebene höher, in einem der Schnellziele schließen
  const goBack = () => {
    const now = listingRef.current;
    const atStart = !now?.parent || now.shortcuts.some(s => s.path === now.dir);
    if (atStart) finish(null);
    else goUp();
  };
  const backRef = useRef(goBack);
  backRef.current = goBack;

  const isOpen = Boolean(request);
  useEffect(() => {
    if (!isOpen) return undefined;
    const root = overlay.current;
    const move = (direction) => {
      const items = [...root.querySelectorAll('button:not(:disabled)')].map(el => ({ el, rect: el.getBoundingClientRect() }));
      const from = items.find(item => item.el === document.activeElement)?.el;
      focusElement(from ? pickNext(from, items, direction) : items[0]?.el);
    };
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!event.repeat) backRef.current();
        return;
      }
      // Die noch gedrückte Taste, mit der die Auswahl geöffnet wurde, soll nichts wählen
      if (event.key === 'Enter' && event.repeat) { event.preventDefault(); event.stopImmediatePropagation(); return; }
      if (event.key === 'PageUp' || event.key === 'PageDown' || event.key === 'Tab') {
        if (event.key !== 'Tab') { event.preventDefault(); event.stopImmediatePropagation(); }
        return;
      }
      // Im TV-Modus übernimmt die TV-Steuerung die Pfeiltasten
      if (DIRECTIONS[event.key] && !tvActive()) {
        event.preventDefault();
        event.stopImmediatePropagation();
        move(DIRECTIONS[event.key]);
      }
    };
    const onTvBack = () => backRef.current();
    window.addEventListener('keydown', onKey, true);
    root.addEventListener('tv-back', onTvBack);

    // Controller ohne TV-Modus (Gaming Mode): A wählt, B zurück, Steuerkreuz und Stick bewegen
    let frame = 0;
    let held = null;
    const tick = (now) => {
      const pad = [...(navigator.getGamepads?.() || [])].find(p => p && p.connected);
      if (pad) {
        const b = (i) => !!pad.buttons[i]?.pressed;
        const [x = 0, y = 0] = pad.axes;
        const state = {
          a: b(0), b: b(1),
          up: b(12) || y < -0.5, down: b(13) || y > 0.5, left: b(14) || x < -0.5, right: b(15) || x > 0.5
        };
        if (!held) held = Object.fromEntries(Object.entries(state).map(([key, on]) => [key, on ? Infinity : 0]));
        for (const [key, on] of Object.entries(state)) {
          if (!on) { held[key] = 0; continue; }
          const first = !held[key];
          const repeat = key !== 'a' && key !== 'b' && held[key] && now >= held[key];
          if (!first && !repeat) continue;
          held[key] = now + (first ? 380 : 120);
          if (tvActive() || !document.hasFocus()) continue;
          if (key === 'a') document.activeElement?.click?.();
          else if (key === 'b') backRef.current();
          else move(key);
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      root.removeEventListener('tv-back', onTvBack);
      cancelAnimationFrame(frame);
    };
  }, [isOpen]);

  if (!request) return null;

  const toggle = (path) => {
    setNote('');
    if (request.multi) {
      setSelected(list => (list.includes(path) ? list.filter(p => p !== path) : [...list, path]));
    } else {
      setSelected([path]);
      // Einzelauswahl: gleich auf "Auswählen", ein weiterer Druck genügt
      afterRender(() => focusElement(confirmButton.current));
    }
  };

  const types = request.extensions ? request.extensions.map(e => `.${e}`).join(', ') : '';

  return createPortal(
    <div className="fp-overlay" ref={overlay} role="dialog" aria-modal="true" aria-label={request.title} data-top-modal="true">
      <div className="fp-window">
        <div className="fp-side">
          <div className="fp-shortcuts">
            {(listing?.shortcuts || []).map(shortcut => {
              const Icon = SHORTCUT_ICONS[shortcut.kind] || Folder;
              return (
                <button type="button" key={shortcut.path} className={`btn-secondary fp-shortcut ${listing.dir === shortcut.path ? 'active' : ''}`} onClick={() => open(request.id, shortcut.path)}>
                  <Icon size={18} /><span>{shortcut.name}</span>
                </button>
              );
            })}
          </div>
          <button type="button" ref={confirmButton} className="btn-primary fp-action" disabled={!selected.length} onClick={() => finish(selected)}>
            <Check size={20} /> Auswählen ({selected.length})
          </button>
          <button type="button" className="btn-secondary fp-action" onClick={() => finish(null)}>
            <X size={20} /> Abbrechen
          </button>
        </div>

        <div className="fp-main">
          <h2>{request.title}</h2>
          <div className="fp-bar">
            <button type="button" className="btn-secondary fp-up" disabled={!listing?.parent} onClick={goUp}>
              <ArrowUp size={18} /> Eine Ebene höher
            </button>
            <span className="fp-path" title={listing?.dir}>{listing?.dir}</span>
          </div>
          {types && <div className="fp-hint">Gezeigt werden nur: {types}</div>}
          {note && <div className="fp-hint fp-error">{note}</div>}
          <div className="fp-list" key={listing?.dir}>
            {!listing && <div className="fp-empty">Wird geladen …</div>}
            {listing?.error && <div className="fp-empty">{listing.error}</div>}
            {listing && !listing.error && !listing.entries.length && <div className="fp-empty">Hier gibt es keine passenden Dateien.</div>}
            {listing?.entries.map(entry => {
              const marked = selected.includes(entry.path);
              return (
                <button type="button" key={entry.path} data-path={entry.path} className={`fp-row ${marked ? 'marked' : ''}`} aria-pressed={entry.isDir ? undefined : marked} onClick={() => (entry.isDir ? open(request.id, entry.path) : toggle(entry.path))}>
                  <span className="fp-check" style={entry.isDir ? { visibility: 'hidden' } : undefined}>{marked && <Check size={16} />}</span>
                  {entry.isDir ? <Folder size={20} /> : <File size={20} />}
                  <span className="fp-name">{entry.name}</span>
                  <span className="fp-meta">{!entry.isDir && `${sizeText(entry.size)} · `}{dateText(entry.mtime)}</span>
                </button>
              );
            })}
            {listing?.more > 0 && <div className="fp-empty">{listing.more} ältere Einträge werden nicht gezeigt.</div>}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
