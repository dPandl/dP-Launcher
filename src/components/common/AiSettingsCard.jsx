import React, { useEffect, useState } from 'react';
import { AlertCircle, Check, ExternalLink, Eye, EyeOff, KeyRound, RefreshCw, Sparkles, Trash2 } from 'lucide-react';
import Dropdown from './Dropdown';
import { AI_CONFIG_EVENT } from './AiAssistant';

const KEY_URL = 'https://aistudio.google.com/apikey';

// Bereich "KI-Assistent" in den Einstellungen: Knopf ein- oder ausblenden, Key und Modell
export default function AiSettingsCard({ enabled, onToggle }) {
  const [config, setConfig] = useState(null); // { hasKey, model }
  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [models, setModels] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    window.electronAPI?.aiGetConfig?.().then(setConfig).catch(() => setConfig({ hasKey: false }));
  }, []);

  // Mit gespeichertem Key: Modelle laden, damit man wechseln kann
  useEffect(() => {
    if (!config?.hasKey || models.length) return;
    window.electronAPI.aiListModels().then(res => { if (res?.success) setModels(res.models); });
  }, [config?.hasKey]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!window.electronAPI?.aiSaveConfig) return null;

  const save = async (patch) => {
    setSaving(true);
    setError(null);
    try {
      const res = await window.electronAPI.aiSaveConfig(patch);
      if (!res?.success) throw new Error(res?.error || 'Speichern fehlgeschlagen');
      if (res.models) setModels(res.models);
      setApiKey('');
      setConfig({ hasKey: res.hasKey, model: res.model || '' });
      window.dispatchEvent(new CustomEvent(AI_CONFIG_EVENT, { detail: { hasKey: res.hasKey } }));
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="glass-card">
      <div className="ai-settings-head">
        <div className="ai-settings-title">
          <Sparkles size={20} />
          <div>
            <h2>KI-Assistent</h2>
            <p>Hilft bei Configs deiner Instanzen und Server und erklärt Abstürze.</p>
          </div>
        </div>
        <label className={`ai-settings-toggle ${enabled ? 'on' : ''}`}>
          <input type="checkbox" checked={enabled} onChange={(e) => onToggle(e.target.checked)} />
          <span className="ai-settings-box">{enabled && <Check size={12} strokeWidth={3} />}</span>
          <span>KI-Knopf anzeigen</span>
        </label>
      </div>

      <p className="ai-settings-text">
        Der Assistent nutzt die Gemini-API von Google mit deinem eigenen Key. In Google AI Studio bekommst du einen kostenlos
        (mit Google-Konto anmelden, „API-Schlüssel erstellen“).
      </p>

      {config && (
        <div className="ai-settings-grid">
          <div className="ai-settings-field">
            <label htmlFor="ai-key">{config.hasKey ? 'Neuer API-Key (der gespeicherte bleibt, wenn leer)' : 'API-Key'}</label>
            <div className="ai-settings-row">
              <input
                id="ai-key"
                className="app-input"
                type={showKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && apiKey.trim()) save({ apiKey: apiKey.trim() }); }}
                placeholder={config.hasKey ? '•••••••• gespeichert' : 'AIza...'}
                autoComplete="off"
                spellCheck={false}
              />
              <button type="button" className="ai-icon-btn" onClick={() => setShowKey(v => !v)} aria-label={showKey ? 'Key verbergen' : 'Key zeigen'}>
                {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
              <button type="button" className="btn-primary" disabled={saving || !apiKey.trim()} onClick={() => save({ apiKey: apiKey.trim() })}>
                {saving ? <RefreshCw size={14} className="spin" /> : <KeyRound size={14} />}
                <span>{saving ? 'Wird geprüft ...' : 'Key speichern'}</span>
              </button>
            </div>
          </div>

          {config.hasKey && models.length > 0 && (
            <div className="ai-settings-field">
              <label>Modell</label>
              <Dropdown value={config.model} onChange={(e) => save({ model: e.target.value })} aria-label="Modell" style={{ width: '100%', height: '40px', fontSize: '13px' }}>
                {models.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
              </Dropdown>
            </div>
          )}
        </div>
      )}

      {error && <div className="ai-error"><AlertCircle size={14} /><span>{error}</span></div>}

      <div className="ai-settings-actions">
        <button type="button" className="btn-secondary" onClick={() => window.electronAPI?.openExternal?.(KEY_URL)}>
          <ExternalLink size={14} />
          <span>Google AI Studio öffnen</span>
        </button>
        {config?.hasKey && (
          <button type="button" className="btn-secondary ai-settings-remove" disabled={saving} onClick={() => save({ apiKey: '' })}>
            <Trash2 size={14} />
            <span>Key entfernen</span>
          </button>
        )}
      </div>

      <p className="ai-settings-fineprint">
        Der Key wird verschlüsselt auf diesem PC gespeichert und nur von hier aus an Google geschickt. Mitgeschickt werden je
        nach Frage Configs, Ausschnitte aus Logs oder Anleitungstexte, aber keine Tokens oder Passwörter. In der Gratis-Stufe darf
        Google die Anfragen zur Verbesserung seiner Dienste verwenden.
      </p>
    </div>
  );
}
