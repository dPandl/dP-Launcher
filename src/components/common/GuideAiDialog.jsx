import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, Check, Info, ListPlus, RefreshCw, Sparkles, X } from 'lucide-react';
import { renderMarkdownContent } from '../../utils/guideMarkdown.jsx';

// "Mit KI schreiben" im Anleitungs-Editor (Launcher und Handy). Übernommen wird erst nach der Vorschau.
// onApply(markdown) bekommt den neuen Kapiteltext.
export default function GuideAiButton({ guideTitle, chapter, modSlug, onApply, className = '' }) {
  const [open, setOpen] = useState(false);
  if (!window.electronAPI?.aiGuideWrite) return null;
  return (
    <>
      <button type="button" className={`btn-secondary ai-guide-open ${className}`} onClick={() => setOpen(true)}>
        <Sparkles size={14} />
        <span>Mit KI schreiben</span>
      </button>
      {open && createPortal(
        <GuideAiDialog guideTitle={guideTitle} chapter={chapter} modSlug={modSlug} onClose={() => setOpen(false)} onApply={(md) => { onApply(md); setOpen(false); }} />,
        document.body
      )}
    </>
  );
}

function GuideAiDialog({ guideTitle, chapter, modSlug, onApply, onClose }) {
  const hasText = Boolean(String(chapter?.content || '').trim());
  const [wish, setWish] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await window.electronAPI.aiGuideWrite({
        wish,
        guideTitle,
        chapterTitle: chapter?.title || '',
        modSlug,
        // Mit Vorschau weiterarbeiten: "kürzer" bezieht sich auf den Vorschlag
        content: result?.markdown || chapter?.content || ''
      });
      if (!res?.success) throw new Error(res?.error || 'Die KI hat nicht geantwortet.');
      setResult(res);
      setWish('');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ai-guide-overlay" role="dialog" aria-modal="true" aria-label="Mit KI schreiben">
      <div className="ai-guide-dialog">
        <div className="ai-panel-head">
          <div className="ai-panel-title"><Sparkles size={16} /><span>Mit KI schreiben: {chapter?.title}</span></div>
          <button type="button" className="ai-icon-btn" onClick={onClose} title="Schließen" aria-label="Schließen"><X size={16} /></button>
        </div>

        <div className="ai-guide-body">
          {result ? (
            <>
              {result.note && <div className="ai-guide-note"><Info size={14} /><span>{result.note}</span></div>}
              <article className="guide-reading-prose ai-guide-preview">{renderMarkdownContent(result.markdown, () => {})}</article>
              <p className="ai-fineprint">Prüfe den Text vor dem Übernehmen. Die KI kann sich irren.{result.usedModrinth ? ' Grundlage war auch die Modrinth-Beschreibung.' : ''}</p>
            </>
          ) : (
            <p className="ai-fineprint">
              Schreib Stichpunkte oder sag, was geändert werden soll. Die KI bekommt Titel, den Text des Kapitels (ohne Bilder)
              und, wenn es zu einer Mod gehört, deren Modrinth-Beschreibung.
            </p>
          )}
          {error && <div className="ai-error"><AlertCircle size={14} /><span>{error}</span></div>}
        </div>

        <div className="ai-guide-foot">
          <textarea
            rows={3}
            value={wish}
            onChange={(e) => setWish(e.target.value)}
            disabled={busy}
            aria-label="Auftrag an die KI"
            placeholder={result ? 'Noch etwas ändern? z. B. „kürzer“' : hasText ? 'z. B. „Mach den Text übersichtlicher“' : 'z. B. „Erkläre, wie man anfängt: ...“'}
          />
          <div className="ai-guide-actions">
            <button type="button" className={result ? 'btn-secondary' : 'btn-primary'} onClick={run} disabled={busy || (Boolean(result) && !wish.trim())}>
              {busy ? <RefreshCw size={14} className="spin" /> : <Sparkles size={14} />}
              <span>{busy ? 'Schreibt ...' : result ? 'Überarbeiten' : 'Vorschlag erstellen'}</span>
            </button>
            {result && (
              <>
                {hasText && (
                  <button type="button" className="btn-secondary" disabled={busy} onClick={() => onApply(`${chapter.content.trim()}\n\n${result.markdown.replace(/!\[[^\]]*\]\([^)]*\)/g, '').trim()}`)}>
                    <ListPlus size={14} />
                    <span>Unten anhängen</span>
                  </button>
                )}
                <button type="button" className="btn-primary" disabled={busy} onClick={() => onApply(result.markdown)}>
                  <Check size={14} />
                  <span>{hasText ? 'Text ersetzen' : 'Übernehmen'}</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
