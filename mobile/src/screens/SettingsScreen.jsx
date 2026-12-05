import React, { useState } from 'react';
import { Check } from 'lucide-react';
import { api } from '../api/index.js';
import { useLoad } from '../hooks.js';
import { Segmented, Switch, TopBar } from '../components/Common.jsx';
import ThemeSection from './settings/ThemeSection.jsx';
import PcSection from './settings/PcSection.jsx';

const BEHAVIOR = [
  { id: 'hide', name: 'Pausieren & Ausblenden', hint: 'Der Launcher blendet sich aus und pausiert das Rendering. Öffnet sich nach Spielende wieder.' },
  { id: 'minimize', name: 'Minimieren', hint: 'Minimiert den Launcher während des Spiels in die Taskleiste.' },
  { id: 'keep', name: 'Geöffnet lassen', hint: 'Lässt das Fenster offen, um Konsole und Protokolle live zu sehen.' }
];

const GRAPHICS = [
  { id: 'keep', name: 'Wie in Minecraft', hint: 'Der Launcher ändert nichts.' },
  { id: 'vulkan', name: 'Vulkan', hint: 'Hilft, wenn das Spiel mit OpenGL abstürzt.' },
  { id: 'opengl', name: 'OpenGL', hint: 'Die bisherige Standard-Schnittstelle.' }
];

const WINDOW = [
  { id: 'default', label: 'Standard' },
  { id: 'custom', label: 'Eigene Größe' },
  { id: 'fullscreen', label: 'Vollbild' }
];

const digits = (v) => String(v ?? '').replace(/[^0-9]/g, '');

function Choice({ options, value, onChange }) {
  return (
    <div className="list">
      {options.map(opt => (
        <button key={opt.id} className={`card row ${value === opt.id ? 'sel' : ''}`} aria-pressed={value === opt.id} onClick={() => onChange(opt.id)}>
          <span className="grow">
            <div className="title" style={{ whiteSpace: 'normal' }}>{opt.name}</div>
            <div className="sub" style={{ whiteSpace: 'normal' }}>{opt.hint}</div>
          </span>
          <span className="radio">{value === opt.id && <Check size={14} strokeWidth={3} />}</span>
        </button>
      ))}
    </div>
  );
}

export default function SettingsScreen({ onBack, toast, settings, updateSettings }) {
  // Spiel-Einstellungen werden gesammelt gespeichert, Design und Effekte wirken sofort
  const [form, setForm] = useState(() => ({
    ramMax: settings.ramMax ?? 6,
    javaPath: settings.javaPath ?? '',
    jvmArgs: settings.jvmArgs ?? '',
    windowMode: settings.windowMode || 'default',
    windowWidth: settings.windowWidth ?? '',
    windowHeight: settings.windowHeight ?? '',
    graphicsBackend: settings.graphicsBackend || 'keep',
    gameLaunchBehavior: settings.gameLaunchBehavior || 'hide',
    autoSyncOnStart: settings.autoSyncOnStart !== false
  }));
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const { data: memory } = useLoad(() => api.getSystemMemory(), []);

  const set = (key, value) => { setForm(f => ({ ...f, [key]: value })); setDirty(true); };
  const maxGb = memory?.maxGb || 16;

  async function save() {
    if (form.jvmArgs.trim() && !form.jvmArgs.trim().split(/\s+/).every(t => t.startsWith('-'))) {
      toast('Java-Argumente müssen mit einem Minus beginnen');
      return;
    }
    if (form.windowMode === 'custom' && (!Number(form.windowWidth) || !Number(form.windowHeight))) {
      toast('Gib Breite und Höhe für das Fenster an');
      return;
    }
    setSaving(true);
    const res = await updateSettings({
      ...form,
      windowWidth: form.windowWidth === '' ? '' : Number(form.windowWidth),
      windowHeight: form.windowHeight === '' ? '' : Number(form.windowHeight)
    });
    setSaving(false);
    if (res.ok) { setDirty(false); toast('Gespeichert'); } else toast('Speichern fehlgeschlagen');
  }

  return (
    <>
      <div className="screen">
        <TopBar title="Einstellungen" onBack={onBack} />

        <ThemeSection settings={settings} updateSettings={updateSettings} />

        <div className="group-title">Arbeitsspeicher & Java</div>
        <div className="card field">
          <label>Arbeitsspeicher <span className="val">{Math.min(form.ramMax, maxGb)} GB</span></label>
          <input type="range" min={2} max={maxGb} step={1} value={Math.min(form.ramMax, maxGb)} onChange={(e) => set('ramMax', Number(e.target.value))} aria-label="Arbeitsspeicher in GB" />
          <span className="hint">Dein PC hat {maxGb} GB. Mehr hilft bei vielen Mods, zu viel kann das Spiel aber ausbremsen.</span>
        </div>
        <div className="card field" style={{ marginTop: 10 }}>
          <label>Java-Pfad</label>
          <input type="text" value={form.javaPath} onChange={(e) => set('javaPath', e.target.value)} placeholder="Automatisch" autoCapitalize="off" autoCorrect="off" spellCheck={false} aria-label="Java-Pfad" />
          <span className="hint">Leer lassen, dann sucht der Launcher Java selbst.</span>
        </div>
        <div className="card field" style={{ marginTop: 10 }}>
          <label>Java-Argumente</label>
          <input type="text" value={form.jvmArgs} onChange={(e) => set('jvmArgs', e.target.value)} placeholder="-XX:UseAVX=2" maxLength={500} autoCapitalize="off" autoCorrect="off" spellCheck={false} aria-label="Java-Argumente" />
          <span className="hint">Jedes Argument beginnt mit einem Minus, durch Leerzeichen getrennt.</span>
        </div>

        <div className="group-title">Fenster beim Start</div>
        <div className="card field">
          <Segmented value={form.windowMode} onChange={(v) => set('windowMode', v)} options={WINDOW} />
          {form.windowMode === 'custom' && (
            <div className="color-fields">
              <input type="text" inputMode="numeric" className="select" value={form.windowWidth} onChange={(e) => set('windowWidth', digits(e.target.value))} placeholder="Breite 1280" aria-label="Breite in Pixel" />
              <input type="text" inputMode="numeric" className="select" value={form.windowHeight} onChange={(e) => set('windowHeight', digits(e.target.value))} placeholder="Höhe 720" aria-label="Höhe in Pixel" />
            </div>
          )}
        </div>

        <div className="group-title">Grafik-Schnittstelle</div>
        <Choice options={GRAPHICS} value={form.graphicsBackend} onChange={(v) => set('graphicsBackend', v)} />
        <p className="hint" style={{ margin: '8px 4px 0' }}>Gilt ab dem nächsten Spielstart. Shader funktionieren je nach Schnittstelle anders oder gar nicht.</p>

        <div className="group-title">Verhalten beim Spielstart</div>
        <Choice options={BEHAVIOR} value={form.gameLaunchBehavior} onChange={(v) => set('gameLaunchBehavior', v)} />

        <div className="card row" style={{ marginTop: 10 }}>
          <span className="grow">
            <div className="title">Mods beim Start abgleichen</div>
            <div className="sub">Server-Mods automatisch aktualisieren</div>
          </span>
          <Switch on={form.autoSyncOnStart} onChange={(v) => set('autoSyncOnStart', v)} label="Mods beim Start abgleichen" />
        </div>

        <PcSection toast={toast} />
      </div>

      {dirty && (
        <div className="dock">
          <button className="btn-primary wide" onClick={save} disabled={saving}><Check size={20} />{saving ? 'Speichert ...' : 'Speichern'}</button>
        </div>
      )}
    </>
  );
}
