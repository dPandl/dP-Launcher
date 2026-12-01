import React from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { ACCENT_PRESETS, DEFAULT_THEME, DIRECTIONS, EFFECT_OPTIONS, GRADIENT_PRESETS } from '../../../../src/components/common/ThemeStudio.jsx';
import { generateCustomThemeConfig } from '../../../../src/services/seasonManager.js';
import { Segmented, Switch } from '../../components/Common.jsx';

// Optionen wie in den Launcher-Einstellungen, Farben aus den Jahreszeiten-Themen
const DARK = [
  { id: 'system', label: 'System' },
  { id: 'on', label: 'Dunkel' },
  { id: 'off', label: 'Hell' }
];

const SEASON_OPTIONS = [
  { id: 'default', name: 'dP Hologramm', hint: 'Offizielles Icon-Design', color: 'linear-gradient(135deg, #38bdf8 0%, #c084fc 48%, #ec4899 100%)' },
  { id: 'auto', name: 'Automatisch', hint: 'Folgt den Jahreszeiten', color: 'linear-gradient(135deg, #10b981, #d97706, #ea580c, #0284c7)' },
  { id: 'spring', name: 'Frühling', hint: 'Smaragdgrün & Blüten', color: 'linear-gradient(135deg, #10b981 0%, #059669 100%)' },
  { id: 'summer', name: 'Sommer', hint: 'Sonnengelb & Gold', color: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)' },
  { id: 'autumn', name: 'Herbst', hint: 'Kürbis-Orange', color: 'linear-gradient(135deg, #f97316 0%, #ea580c 100%)' },
  { id: 'winter', name: 'Winter', hint: 'Frost-Eisblau', color: 'linear-gradient(135deg, #38bdf8 0%, #0284c7 100%)' }
];

const same = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();

function ColorField({ label, value, onChange }) {
  return (
    <label className="color-field">
      <span className="dot" style={{ background: value }} />
      <span><span className="lbl">{label}</span><span className="hex">{value}</span></span>
      <input type="color" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} />
    </label>
  );
}

export default function ThemeSection({ settings, updateSettings }) {
  const season = settings.themeSeason || 'default';
  const theme = { ...DEFAULT_THEME, ...(settings.customTheme || {}) };
  const isGradient = theme.mode !== 'color';
  const angle = theme.angle ?? 135;
  const effect = settings.customEffect || 'sparks';
  const customConfig = generateCustomThemeConfig(theme);
  const customColor = customConfig.gradient || customConfig.accentColor;

  const patchTheme = (patch) => updateSettings({ customTheme: { ...theme, ...patch } });
  const patchGradient = (patch) => patchTheme({ mode: 'gradient', color3: null, ...patch });
  const currentEffect = EFFECT_OPTIONS.find(o => o.id === effect) || EFFECT_OPTIONS[0];

  return (
    <>
      <div className="group-title">Erscheinungsbild</div>
      <div className="card field">
        <label>Dark Mode</label>
        <Segmented value={settings.darkMode || 'system'} onChange={(v) => updateSettings({ darkMode: v })} options={DARK} />
      </div>

      <div className="group-title">Design, Theme & Farben</div>
      <div className="season-grid">
        {[...SEASON_OPTIONS, { id: 'custom', name: 'Eigenes Design', hint: 'Eigene Farben & Verlauf', color: customColor }].map(opt => (
          <button key={opt.id} className={`season ${season === opt.id ? 'on' : ''}`} aria-pressed={season === opt.id} onClick={() => updateSettings({ themeSeason: opt.id })}>
            <span style={{ height: 10, borderRadius: 999, background: opt.color, marginBottom: 6, display: 'block' }} />
            <span className="n">{opt.name}{season === opt.id && <Check size={14} />}</span>
            <span className="s">{opt.hint}</span>
          </button>
        ))}
      </div>

      <div className="card row" style={{ marginTop: 10 }}>
        <span className="grow">
          <div className="title">Hintergrund-Effekte</div>
          <div className="sub">Schnee, Blätter, Blüten und Funken</div>
        </span>
        <Switch on={settings.seasonalEffects !== false} onChange={(v) => updateSettings({ seasonalEffects: v })} label="Hintergrund-Effekte" />
      </div>

      {season === 'custom' && (
        <>
          <div className="group-title">Akzentfarbe</div>
          <div className="card field">
            <div className="swatches">
              {ACCENT_PRESETS.map(p => {
                const on = same(p.value, theme.color1);
                return (
                  <button key={p.value} className={`swatch ${on ? 'on' : ''}`} style={{ background: p.value }} aria-label={p.name} aria-pressed={on} onClick={() => updateSettings({ customTheme: { ...theme, color1: p.value } })}>
                    {on && <Check size={18} />}
                  </button>
                );
              })}
              <label className={`swatch neutral ${ACCENT_PRESETS.some(p => same(p.value, theme.color1)) ? '' : 'on'}`} style={{ background: ACCENT_PRESETS.some(p => same(p.value, theme.color1)) ? undefined : theme.color1 }}>
                <span style={{ fontSize: 20, fontWeight: 800 }}>+</span>
                <input type="color" value={theme.color1} onChange={(e) => patchTheme({ color1: e.target.value })} aria-label="Eigene Farbe" />
              </label>
            </div>
          </div>

          <div className="group-title">Farbverlauf</div>
          <div className="card field">
            <label className="check">
              <input type="checkbox" checked={isGradient} onChange={(e) => patchTheme({ mode: e.target.checked ? 'gradient' : 'color', color3: null })} />
              Farbverlauf einschalten
            </label>
            {isGradient && (
              <>
                <span className="hint">Verlaufsvorlagen</span>
                <div className="swatches">
                  {GRADIENT_PRESETS.map(p => {
                    const on = same(theme.color1, p.color1) && same(theme.color2, p.color2);
                    return (
                      <button key={p.name} className={`preset ${on ? 'on' : ''}`} style={{ background: `linear-gradient(135deg, ${p.color1}, ${p.color2})` }} aria-label={p.name} aria-pressed={on} onClick={() => patchGradient({ color1: p.color1, color2: p.color2 })}>
                        {on && <Check size={14} strokeWidth={3} />}
                      </button>
                    );
                  })}
                </div>
                <div className="color-fields">
                  <ColorField label="Startfarbe" value={theme.color1} onChange={(v) => patchGradient({ color1: v })} />
                  <ColorField label="Verlaufsfarbe" value={theme.color2} onChange={(v) => patchGradient({ color2: v })} />
                </div>
                <span className="hint">Verlaufsrichtung, Antippen kehrt sie um</span>
                <div className="dirs">
                  {DIRECTIONS.map(d => {
                    const on = angle === d.main || angle === d.back;
                    const shown = angle === d.back ? d.back : d.main;
                    return (
                      <button key={d.main} className={`dir ${on ? 'on' : ''}`} onClick={() => patchGradient({ angle: angle === d.main ? d.back : d.main })}>
                        <ArrowRight size={15} strokeWidth={2.5} style={{ transform: `rotate(${shown - 90}deg)`, transition: 'transform 0.4s cubic-bezier(0.34, 1.56, 0.64, 1)' }} />
                        {angle === d.back ? d.backLabel : d.mainLabel}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          <div className="group-title">Hintergrund-Effekt</div>
          <div className="card field">
            <div className="swatches" role="group" aria-label="Hintergrund-Effekt">
              {EFFECT_OPTIONS.map(opt => {
                const Icon = opt.icon;
                const on = effect === opt.id;
                return (
                  <button key={opt.id} className={`swatch neutral ${on ? 'on' : ''}`} aria-label={opt.name} aria-pressed={on} onClick={() => updateSettings({ customEffect: opt.id })}>
                    <Icon size={20} />
                  </button>
                );
              })}
            </div>
            <div>
              <div style={{ fontWeight: 700 }}>{currentEffect.name}</div>
              <div className="hint">{currentEffect.hint}</div>
            </div>
          </div>
        </>
      )}

      <div className="group-title">Vorschau</div>
      <div className="preview">
        <span className="chip" style={{ background: 'var(--primary-soft)', color: 'var(--color-primary-text)', border: '1px solid var(--primary-border)' }}>Badge</span>
        <span className="btn-primary wide" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>Button</span>
        <span style={{ color: 'var(--primary)', fontWeight: 700 }}>Akzent</span>
      </div>
    </>
  );
}
