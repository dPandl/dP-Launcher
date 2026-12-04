import React, { useEffect, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Sparkles, X } from 'lucide-react';

const PAD = 6;      // Abstand der Hervorhebung um das Element
const GAP = 14;     // Abstand zwischen Element und Sprechblase
const CARD_W = 320;

function placeCard(rect) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  if (!rect) return { left: (vw - CARD_W) / 2, top: vh / 2, transform: 'translateY(-50%)' };
  const clampTop = (top) => Math.max(12, Math.min(top, vh - 220));
  // Rechts daneben (Seitenleiste), sonst darunter (Titelleiste), sonst links daneben (KI-Knopf unten rechts)
  if (rect.right + GAP + CARD_W < vw - 12) return { left: rect.right + GAP, top: clampTop(rect.top + rect.height / 2 - 60) };
  if (rect.bottom + GAP + 200 < vh) return { left: Math.max(12, Math.min(rect.right - CARD_W, vw - CARD_W - 12)), top: rect.bottom + GAP };
  return { left: Math.max(12, rect.left - GAP - CARD_W), top: clampTop(rect.top + rect.height / 2 - 100) };
}

export default function Tour({ steps, isNews, onFinish }) {
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState(null);
  const step = steps[index];
  const last = index === steps.length - 1;

  useLayoutEffect(() => {
    if (!step?.target) { setRect(null); return undefined; }
    const measure = () => {
      const el = document.querySelector(step.target);
      if (!el) { setRect(null); return; }
      el.scrollIntoView?.({ block: 'nearest' });
      const r = el.getBoundingClientRect();
      setRect({ left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [step?.target]);

  const next = () => (last ? onFinish() : setIndex(i => i + 1));
  const back = () => setIndex(i => Math.max(0, i - 1));

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); onFinish(); }
      else if (e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); next(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); back(); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  if (!step) return null;
  const pos = placeCard(rect);

  return createPortal(
    <div className="tour-layer" role="dialog" aria-modal="true" aria-label="Einführung in den Launcher">
      {rect ? (
        <div
          className="tour-spotlight"
          style={{ left: rect.left - PAD, top: rect.top - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2 }}
        />
      ) : <div className="tour-dim" />}

      <div className="tour-card" style={{ width: CARD_W, ...pos }} key={step.id}>
        <div className="tour-card-head">
          {isNews && <span className="tour-badge"><Sparkles size={12} /> Neu im Launcher</span>}
          <button type="button" className="tour-close" onClick={onFinish} title="Tour beenden" aria-label="Tour beenden">
            <X size={15} />
          </button>
        </div>
        <h3>{step.title}</h3>
        <p>{step.text}</p>
        <div className="tour-card-foot">
          <span className="tour-count">{steps.length > 1 ? `${index + 1} / ${steps.length}` : ''}</span>
          <div style={{ display: 'flex', gap: '8px' }}>
            {!last && steps.length > 1 && (
              <button type="button" className="btn-secondary tour-btn" onClick={onFinish}>Überspringen</button>
            )}
            {index > 0 && (
              <button type="button" className="btn-secondary tour-btn" onClick={back} aria-label="Zurück">
                <ChevronLeft size={15} />
              </button>
            )}
            <button type="button" className="btn-primary tour-btn" onClick={next} autoFocus>
              <span>{last ? (isNews ? 'Verstanden' : "Los geht's") : 'Weiter'}</span>
              {!last && <ChevronRight size={15} />}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
