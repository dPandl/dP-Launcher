import React, { useEffect, useRef, useState } from 'react';
import {
  Sparkles, X, Send, FileWarning, SlidersHorizontal, Settings2, KeyRound, ExternalLink, RefreshCw, LocateFixed, ArrowRight, Trash2, AlertCircle, Eye, EyeOff, Server, Package, User
} from 'lucide-react';
import Dropdown from './Dropdown';
import { prettifyConfigKey } from '../../utils/configParser';
import { requestConfigFocus } from '../../utils/configFocus';

const KEY_URL = 'https://aistudio.google.com/apikey';

const TARGETS = [
  { id: 'test', label: 'Modpack' },
  { id: 'player', label: 'Meine Configs' }
];

const MODES = [
  { id: 'config', label: 'Configs', Icon: SlidersHorizontal },
  { id: 'log', label: 'Absturz', Icon: FileWarning }
];

const LOG_EXAMPLES = [
  'Warum ist mein Spiel abgestürzt?',
  'Gibt es Fehler im letzten Log?',
  'Welche Mod macht Probleme?'
];

// Wo ein Vorschlag geändert werden muss: Server-Einstellungen auf dem Server (BisectHosting), sonst in den Configs
// des Modpacks bzw. den eigenen. "both" bekommt beide Wege.
const SIDE_LABEL = { server: 'Wirkt auf dem Server', client: 'Wirkt bei den Spielern', both: 'Server und Spieler' };
const placesFor = (s, askTarget) => {
  const local = askTarget === 'player' ? { target: 'player', label: 'Meine Config', Icon: User } : { target: 'test', label: 'Modpack', Icon: Package };
  const server = { target: 'server', label: 'Server', Icon: Server };
  if (s.side === 'server') return [server];
  if (s.side === 'both') return [server, local];
  return [local];
};

const EXAMPLES = [
  'Ich will, dass Texturen schärfer aussehen',
  'Wie schalte ich die Karte für Höhlen aus?',
  'Weniger Partikel, damit es flüssiger läuft'
];

// KI-Assistent für Server-Admins: schwebender Knopf unten rechts, kleines Chatfenster.
// Er sucht die passende Config-Einstellung und zeigt sie, geändert wird nur von Hand im Config-Editor.
// onNavigate(target) wechselt zur Config-Seite (Modpack-Entwurf oder Mods > Configs).
// targets       welche Config-Ziele angeboten werden ('test', 'player')
// canSetup      Key hier eintragen können (am Handy nicht, der Key bleibt am PC)
// closeOnShow   beim Zeigen eines Vorschlags das Fenster schließen (am Handy deckt es sonst das Feld zu)
// autoShow      den ersten Vorschlag nach der Antwort gleich zeigen (am PC; am Handy tippt man selbst auf die Karte)
// fitKeyboard   am Handy: Fenster an den sichtbaren Bereich über der Tastatur anpassen
export default function AiAssistant({ onNavigate, defaultTarget = 'test', targets = ['test', 'player'], canSetup = true, closeOnShow = false, autoShow = true, fitKeyboard = false }) {
  const [open, setOpen] = useState(false);
  const [config, setConfig] = useState(null); // { hasKey, model }
  const [showSetup, setShowSetup] = useState(false);
  const [target, setTarget] = useState(defaultTarget);
  const [mode, setMode] = useState('config');
  const [sources, setSources] = useState(null); // Spielordner mit Log
  const [logKey, setLogKey] = useState('');
  const logAvailable = Boolean(window.electronAPI?.aiLogAssist);
  const [messages, setMessages] = useState([]); // { role, text, suggestions?, error? }
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(null); // { stage, files }
  const [elapsed, setElapsed] = useState(0);
  const listRef = useRef(null);
  const panelRef = useRef(null);

  // Handy-Tastatur: Sie verkleinert nur den sichtbaren Bereich (visualViewport). Das Fenster bekommt genau diesen
  // Bereich, damit nur der Chat kleiner wird und die Seite dahinter nicht hochgeschoben wird.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!open || !fitKeyboard || !vv) return undefined;
    const update = () => {
      const panel = panelRef.current;
      if (!panel) return;
      const keyboard = window.innerHeight - vv.height > 120;
      document.documentElement.classList.toggle('ai-keyboard-open', keyboard);
      if (keyboard) {
        panel.style.top = `${Math.round(vv.offsetTop + 8)}px`;
        panel.style.height = `${Math.round(vv.height - 16)}px`;
        panel.style.bottom = 'auto';
      } else {
        panel.style.top = '';
        panel.style.height = '';
        panel.style.bottom = '';
      }
      listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      document.documentElement.classList.remove('ai-keyboard-open');
    };
  }, [open, fitKeyboard]);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!open || config) return;
    window.electronAPI?.aiGetConfig?.().then(setConfig).catch(() => setConfig({ hasKey: false }));
  }, [open, config]);

  // Beim Öffnen des Log-Bereichs neu lesen, das zuletzt benutzte Spiel ist vorgewählt
  useEffect(() => {
    if (!open || mode !== 'log') return;
    window.electronAPI.aiLogSources().then(res => {
      const list = res?.success ? res.sources : [];
      setSources(list);
      setLogKey(prev => (list.some(s => s.key === prev) ? prev : list[0]?.key || ''));
    }).catch(() => setSources([]));
  }, [open, mode]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, busy, progress]);

  // Was gerade passiert und wie lange es schon läuft
  useEffect(() => window.electronAPI?.onAiProgress?.(setProgress), []);
  useEffect(() => {
    if (!busy) return undefined;
    const started = Date.now();
    setElapsed(0);
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [busy]);

  useEffect(() => {
    if (open && config?.hasKey && !showSetup) inputRef.current?.focus();
  }, [open, config, showSetup]);

  const showSuggestion = (s, forTarget) => {
    if (closeOnShow) setOpen(false);
    onNavigate?.(forTarget);
    requestConfigFocus({ target: forTarget, file: s.file, id: s.id, value: s.value, reason: s.reason });
  };

  const send = async (text = input) => {
    const question = String(text || '').trim();
    if (!question || busy) return;
    if (mode === 'log' && !logKey) return;
    const askTarget = target;
    const askMode = mode;
    const history = [...messages.filter(m => !m.error && m.mode === askMode && (askMode !== 'log' || m.logKey === logKey)), { role: 'user', text: question }];
    const tag = { mode: askMode, logKey };
    setMessages(prev => [...prev, { role: 'user', text: question, ...tag }]);
    setInput('');
    setProgress(null);
    setBusy(true);
    try {
      const payload = history.map(m => ({ role: m.role, text: m.role === 'assistant' ? assistantText(m) : m.text }));
      if (askMode === 'log') {
        const res = await window.electronAPI.aiLogAssist({ ownerKey: logKey, messages: payload });
        if (!res?.success) throw new Error(res?.error || 'Die KI hat nicht geantwortet.');
        setMessages(prev => [...prev, { role: 'assistant', text: res.reply, culprits: res.culprits, steps: res.steps, evidence: res.evidence, note: `Gelesen: ${res.files.join(', ')}${res.fallback ? `. Das gewählte Modell war überlastet, geantwortet hat ${res.model}.` : ''}`, ...tag }]);
        return;
      }
      const res = await window.electronAPI.aiConfigAssist({ target: askTarget, messages: payload });
      if (!res?.success) throw new Error(res?.error || 'Die KI hat nicht geantwortet.');
      setMessages(prev => [...prev, { role: 'assistant', ...tag, text: res.reply, suggestions: res.suggestions || [], target: askTarget, note: res.fallback ? `Das gewählte Modell war überlastet, geantwortet hat ${res.model}.` : '' }]);
      // Den ersten Vorschlag gleich zeigen: Seite öffnen und Feld hervorheben
      if (autoShow && res.suggestions?.length) showSuggestion(res.suggestions[0], placesFor(res.suggestions[0], askTarget)[0].target);
    } catch (err) {
      setMessages(prev => [...prev, { role: 'assistant', text: err.message, error: true, ...tag }]);
    } finally {
      setBusy(false);
    }
  };

  const needsSetup = config && (!config.hasKey || showSetup);
  const shownTargets = TARGETS.filter(t => targets.includes(t.id));
  const shown = messages.filter(m => m.mode === mode);

  return (
    <>
      {open && (
        <div className="ai-panel" ref={panelRef} role="dialog" aria-label="KI-Assistent">
          <div className="ai-panel-head">
            <div className="ai-panel-title">
              <Sparkles size={16} />
              <span>KI-Assistent</span>
            </div>
            <div style={{ display: 'flex', gap: '4px' }}>
              {messages.length > 0 && !needsSetup && (
                <button type="button" className="ai-icon-btn" onClick={() => setMessages([])} title="Neuer Chat" aria-label="Neuer Chat"><Trash2 size={15} /></button>
              )}
              {config?.hasKey && canSetup && (
                <button type="button" className={`ai-icon-btn ${showSetup ? 'active' : ''}`} onClick={() => setShowSetup(v => !v)} title="KI-Einstellungen" aria-label="KI-Einstellungen"><Settings2 size={15} /></button>
              )}
              <button type="button" className="ai-icon-btn" onClick={() => setOpen(false)} title="Schließen" aria-label="Schließen"><X size={16} /></button>
            </div>
          </div>

          {!config ? (
            <div className="ai-panel-body ai-center"><RefreshCw size={20} className="spin" /></div>
          ) : needsSetup && !canSetup ? (
            <div className="ai-panel-body ai-setup">
              <div className="ai-setup-icon"><KeyRound size={22} /></div>
              <h4>Noch kein API-Key</h4>
              <p>Trag den Key im Launcher am PC ein: KI-Knopf unten rechts öffnen und den Schritten folgen. Danach kannst du den Assistenten auch hier nutzen.</p>
              <button type="button" className="btn-secondary ai-wide" onClick={() => setConfig(null)}>
                <RefreshCw size={14} />
                <span>Erneut prüfen</span>
              </button>
            </div>
          ) : needsSetup ? (
            <AiSetup config={config} onSaved={(next, close) => { setConfig(next); if (close) setShowSetup(false); }} />
          ) : (
            <>
              {logAvailable && (
                <div className="ai-target segmented-control" role="tablist" aria-label="Wobei helfen">
                  {MODES.map(m => (
                    <button key={m.id} type="button" role="tab" aria-selected={mode === m.id} className={`segmented-control-btn ${mode === m.id ? 'active' : ''}`} onClick={() => setMode(m.id)} disabled={busy}>
                      <m.Icon size={13} />
                      <span>{m.label}</span>
                    </button>
                  ))}
                </div>
              )}

              {mode === 'log' && sources?.length > 0 && (
                <div className="ai-log-source">
                  <Dropdown value={logKey} onChange={(e) => setLogKey(e.target.value)} aria-label="Welches Log" style={{ width: '100%', height: '34px', fontSize: '12.5px' }}>
                    {sources.map(s => <option key={s.key} value={s.key}>{s.name} ({new Date(s.modified).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })})</option>)}
                  </Dropdown>
                </div>
              )}

              {mode === 'config' && shownTargets.length > 1 && <div className="ai-target segmented-control" role="tablist" aria-label="Welche Configs">
                {shownTargets.map(t => (
                  <button key={t.id} type="button" role="tab" aria-selected={target === t.id} className={`segmented-control-btn ${target === t.id ? 'active' : ''}`} onClick={() => setTarget(t.id)}>
                    {t.label}
                  </button>
                ))}
              </div>}

              <div className="ai-panel-body" ref={listRef}>
                {shown.length === 0 && (mode === 'log' ? (
                  <div className="ai-intro">
                    <p>{sources && !sources.length ? 'Es gibt noch kein Log. Starte das Spiel einmal.' : 'Ich lese das Log und den letzten Absturzbericht und erkläre, was los ist. Tokens, Namen und IP-Adressen entferne ich vorher.'}</p>
                    {sources?.length > 0 && <div className="ai-examples">
                      {LOG_EXAMPLES.map(ex => (
                        <button key={ex} type="button" className="ai-example" onClick={() => send(ex)}>
                          <ArrowRight size={13} />
                          <span>{ex}</span>
                        </button>
                      ))}
                    </div>}
                  </div>
                ) : (
                  <div className="ai-intro">
                    <p>Sag mir, was du erreichen willst. Ich suche die passende Config, öffne sie und zeige dir, welches Feld du wie einstellst. Ändern tust du selbst.</p>
                    <div className="ai-examples">
                      {EXAMPLES.map(ex => (
                        <button key={ex} type="button" className="ai-example" onClick={() => send(ex)}>
                          <ArrowRight size={13} />
                          <span>{ex}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}

                {shown.map((m, k) => (
                  <div key={k} className={`ai-msg ${m.role} ${m.error ? 'error' : ''}`}>
                    {m.error && <AlertCircle size={14} style={{ flexShrink: 0, marginTop: '2px' }} />}
                    <div style={{ minWidth: 0 }}>
                      {m.text && <div className="ai-msg-text">{m.text}</div>}
                      {m.note && <div className="ai-msg-note">{m.note}</div>}
                      {m.culprits?.length > 0 && (
                        <div className="ai-culprits">{m.culprits.map(c => <code key={c}>{c}</code>)}</div>
                      )}
                      {m.steps?.length > 0 && (
                        <ol className="ai-steps">{m.steps.map((s, j) => <li key={j}>{s}</li>)}</ol>
                      )}
                      {m.evidence?.length > 0 && (
                        <details className="ai-evidence">
                          <summary>Stellen im Log</summary>
                          {m.evidence.map((line, j) => <pre key={j}>{line}</pre>)}
                        </details>
                      )}
                      {m.suggestions?.length > 0 && (
                        <div className="ai-suggestions">
                          {m.suggestions.map((s, j) => {
                            const places = placesFor(s, m.target);
                            return (
                            <div key={j} role="button" tabIndex={0} className="ai-suggestion" onClick={() => showSuggestion(s, places[0].target)} onKeyDown={(e) => { if (e.key === 'Enter') showSuggestion(s, places[0].target); }} title="In der Config zeigen">
                              <div className="ai-suggestion-head">
                                <span className="ai-suggestion-name">{prettifyConfigKey(s.key)}</span>
                                <LocateFixed size={14} />
                              </div>
                              <div className={`ai-side ai-side-${s.side || 'client'}`}>{SIDE_LABEL[s.side] || SIDE_LABEL.client}</div>
                              <div className="ai-suggestion-file">{s.file.replace(/^config\//, '')}</div>
                              <div className="ai-suggestion-value">
                                <code>{s.current}</code>
                                <ArrowRight size={12} />
                                <code className="new">{s.value}</code>
                              </div>
                              {s.reason && <div className="ai-suggestion-reason">{s.reason}</div>}
                              {places.length > 1 && (
                                <div className="ai-places">
                                  {places.map(p => (
                                    <button key={p.target} type="button" className="ai-place" onClick={(e) => { e.stopPropagation(); showSuggestion(s, p.target); }}>
                                      <p.Icon size={12} />
                                      <span>{p.label}</span>
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                ))}

                {busy && (
                  <div className="ai-msg assistant">
                    <div className="ai-typing">
                      <span className="ai-dot" /><span className="ai-dot" /><span className="ai-dot" />
                      <span className="ai-typing-text">
                        {mode === 'log'
                          ? (progress?.stage === 'analyse' ? 'Werte das Log aus …' : 'Lese das Log …')
                          : progress?.stage === 'settings'
                          ? `Lese Einstellungen in ${progress.files.map(f => f.split('/').pop()).slice(0, 3).join(', ')}${progress.files.length > 3 ? ' …' : ''}`
                          : 'Suche passende Configs …'}
                        {elapsed >= 2 ? ` · ${elapsed} s` : ''}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <form className="ai-input" onSubmit={(e) => { e.preventDefault(); send(); }}>
                <textarea
                  ref={inputRef}
                  rows={1}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
                  placeholder={mode === 'log' ? 'Frag etwas zum Log' : 'Was möchtest du einstellen?'}
                  aria-label="Nachricht an den KI-Assistenten"
                  disabled={busy}
                />
                <button type="submit" className="btn-primary ai-send" disabled={busy || !input.trim()} aria-label="Senden" title="Senden">
                  {busy ? <RefreshCw size={15} className="spin" /> : <Send size={15} />}
                </button>
              </form>
            </>
          )}
        </div>
      )}

      <button
        type="button"
        className={`ai-fab ${open ? 'open' : ''}`}
        onClick={() => setOpen(v => !v)}
        title="KI-Assistent"
        aria-label={open ? 'KI-Assistent schließen' : 'KI-Assistent öffnen'}
        aria-expanded={open}
      >
        {open ? <X size={22} /> : <Sparkles size={22} />}
      </button>
    </>
  );
}

// Für den Verlauf an die KI: Antwort plus die genannten Vorschläge
function assistantText(m) {
  const lines = [...(m.suggestions || []).map(s => `- ${s.file} ${s.id}: ${s.current} -> ${s.value}`), ...(m.steps || []).map(s => `- ${s}`)];
  return [m.text, ...lines].filter(Boolean).join('\n');
}

function AiSetup({ config, onSaved }) {
  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [models, setModels] = useState([]);
  const [model, setModel] = useState(config.model || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  // Mit gespeichertem Key: Modelle laden, damit man wechseln kann
  useEffect(() => {
    if (!config.hasKey) return;
    window.electronAPI.aiListModels().then(res => { if (res?.success) { setModels(res.models); setModel(res.model || ''); } });
  }, [config.hasKey]);

  const save = async (patch, { close = true } = {}) => {
    setSaving(true);
    setError(null);
    try {
      const res = await window.electronAPI.aiSaveConfig(patch);
      if (!res?.success) throw new Error(res?.error || 'Speichern fehlgeschlagen');
      if (res.models) setModels(res.models);
      if (res.model) setModel(res.model);
      setApiKey('');
      onSaved({ hasKey: res.hasKey, model: res.model || '' }, close);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="ai-panel-body ai-setup">
      <div className="ai-setup-icon"><KeyRound size={22} /></div>
      <h4>{config.hasKey ? 'KI-Einstellungen' : 'KI-Assistent einrichten'}</h4>
      <p>
        Der Assistent nutzt die Gemini-API von Google mit deinem eigenen Key. In Google AI Studio bekommst du einen kostenlos
        (mit Google-Konto anmelden, "API-Schlüssel erstellen").
      </p>
      <button type="button" className="btn-secondary ai-wide" onClick={() => window.electronAPI?.openExternal?.(KEY_URL)}>
        <ExternalLink size={14} />
        <span>Google AI Studio öffnen</span>
      </button>

      <label className="ai-label" htmlFor="ai-key">{config.hasKey ? 'Neuer API-Key (leer lassen = behalten)' : 'API-Key'}</label>
      <div className="ai-key-row">
        <input
          id="ai-key"
          type={showKey ? 'text' : 'password'}
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          placeholder={config.hasKey ? '•••••••• gespeichert' : 'AIza...'}
          autoComplete="off"
          spellCheck={false}
        />
        <button type="button" className="ai-icon-btn" onClick={() => setShowKey(v => !v)} aria-label={showKey ? 'Key verbergen' : 'Key zeigen'}>
          {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
        </button>
      </div>

      {config.hasKey && models.length > 0 && (
        <>
          <label className="ai-label">Modell</label>
          <Dropdown value={model} onChange={(e) => { setModel(e.target.value); save({ model: e.target.value }, { close: false }); }} aria-label="Modell" style={{ width: '100%', height: '34px', fontSize: '12.5px' }}>
            {models.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
          </Dropdown>
        </>
      )}

      {error && <div className="ai-error"><AlertCircle size={14} /><span>{error}</span></div>}

      <button type="button" className="btn-primary ai-wide" disabled={saving || (!apiKey.trim() && !config.hasKey)} onClick={() => save(apiKey.trim() ? { apiKey: apiKey.trim() } : { model })}>
        {saving ? <RefreshCw size={14} className="spin" /> : <KeyRound size={14} />}
        <span>{saving ? 'Wird geprüft ...' : config.hasKey ? 'Speichern' : 'Key prüfen und speichern'}</span>
      </button>
      {config.hasKey && (
        <button type="button" className="btn-secondary ai-wide" style={{ color: '#dc2626' }} disabled={saving} onClick={() => save({ apiKey: '' })}>
          <Trash2 size={14} />
          <span>Key entfernen</span>
        </button>
      )}
      <p className="ai-fineprint">
        Der Key wird verschlüsselt auf diesem PC gespeichert und nur von hier aus an Google geschickt. Mitgeschickt werden je
        nach Frage Configs, Ausschnitte aus Logs oder Anleitungstexte, aber keine Tokens oder Passwörter. In der Gratis-Stufe darf Google die Anfragen zur
        Verbesserung seiner Dienste verwenden.
      </p>
    </div>
  );
}
