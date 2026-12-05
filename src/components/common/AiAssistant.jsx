import React, { useEffect, useRef, useState } from 'react';
import {
  Sparkles, X, Send, FileWarning, SlidersHorizontal, Settings2, KeyRound, RefreshCw, LocateFixed, ArrowRight, Trash2, AlertCircle, Server, Package, User
} from 'lucide-react';
import Dropdown from './Dropdown';
import { prettifyConfigKey } from '../../utils/configParser';
import { requestConfigFocus } from '../../utils/configFocus';

// Bereiche, die nur der Admin zur Auswahl hat. Spieler sehen allein ihre eigenen Instanzen.
const AREAS = [
  { id: 'player', label: 'Instanzen', Icon: User },
  { id: 'test', label: 'Modpack', Icon: Package },
  { id: 'server', label: 'Server', Icon: Server }
];
const HOSTING = 'hosting'; // Log-Quelle des Servers (wie in main.js)
const logArea = (key) => (key === HOSTING ? 'server' : key === 'test' ? 'test' : 'player');

const MODES = [
  { id: 'config', label: 'Configs', Icon: SlidersHorizontal },
  { id: 'log', label: 'Log & Absturz', Icon: FileWarning }
];

const LOG_EXAMPLES = [
  'Warum ist mein Spiel abgestürzt?',
  'Gibt es Fehler im letzten Log?',
  'Welche Mod macht Probleme?'
];

// Wo ein Vorschlag geändert werden muss: Server-Einstellungen auf dem Server (BisectHosting), sonst in den Configs
// des Modpacks bzw. den eigenen. "both" bekommt beide Wege.
const SIDE_LABEL = { server: 'Wirkt auf dem Server', client: 'Wirkt bei den Spielern', both: 'Server und Spieler' };
const placesFor = (s, askTarget, isAdmin) => {
  if (askTarget === 'server') return [{ target: 'server', label: 'Server', Icon: Server }];
  const local = askTarget === 'player' ? { target: 'player', label: 'Meine Config', Icon: User } : { target: 'test', label: 'Modpack', Icon: Package };
  const server = { target: 'server', label: 'Server', Icon: Server };
  if (!isAdmin) return [local];
  if (s.side === 'server') return [server];
  if (s.side === 'both') return [server, local];
  return [local];
};

const EXAMPLES = [
  'Ich will, dass Texturen schärfer aussehen',
  'Wie schalte ich die Karte für Höhlen aus?',
  'Weniger Partikel, damit es flüssiger läuft'
];

// Was unter dem Vorschlag steht: Spieler können nichts am Server ändern, in eigenen Instanzen wirkt alles
const sideText = (s, ownerKey, isAdmin) => {
  if (isAdmin) return SIDE_LABEL[s.side] || SIDE_LABEL.client;
  if (ownerKey?.startsWith('server:') && s.side === 'server') return 'Zählt auf dem Server, ändern kann das nur der Admin';
  return '';
};

export const AI_CONFIG_EVENT = 'dp-ai-config';

// KI-Assistent: schwebender Knopf unten rechts, kleines Chatfenster.
// Er sucht die passende Config-Einstellung und zeigt sie, geändert wird nur von Hand im Config-Editor.
// onNavigate(target) wechselt zur Config-Seite (Modpack-Entwurf oder Mods > Configs).
// isAdmin       mit Modpack- und Server-Configs, sonst nur die eigenen
// owners        eigene Server und Instanzen [{ key, name }], defaultOwner ist vorgewählt
// onOpenSettings öffnet die App-Einstellungen mit dem Key (am Handy nicht, der Key bleibt am PC)
// hidden        ausblenden, ohne den Chat zu verlieren
// closeOnShow   beim Zeigen eines Vorschlags das Fenster schließen (am Handy deckt es sonst das Feld zu)
// autoShow      den ersten Vorschlag nach der Antwort gleich zeigen (am PC; am Handy tippt man selbst auf die Karte)
// fitKeyboard   am Handy: Fenster an den sichtbaren Bereich über der Tastatur anpassen
export default function AiAssistant({ onNavigate, isAdmin = false, owners = [], defaultOwner = '', onOpenSettings, hidden = false, closeOnShow = false, autoShow = true, fitKeyboard = false }) {
  const [open, setOpen] = useState(false);
  const [config, setConfig] = useState(null); // { hasKey, model }
  const [pickedTarget, setTarget] = useState(isAdmin ? 'test' : 'player');
  const [pickedOwner, setOwner] = useState('');
  const ownerKey = [pickedOwner, defaultOwner, owners[0]?.key].find(k => owners.some(o => o.key === k)) || '';
  const [mode, setMode] = useState('config');
  const [sources, setSources] = useState(null); // Spielordner mit Log
  const [pickedLog, setLogKey] = useState('');
  // Den Server gibt es nur mit Zugang zum Server-Panel, dann taucht sein Log unter den Quellen auf
  const hasServer = Boolean(sources?.some(s => s.key === HOSTING));
  const targets = isAdmin ? ['player', 'test', ...(hasServer ? ['server'] : [])] : ['player'];
  const target = targets.includes(pickedTarget) ? pickedTarget : 'player';
  const areaSources = (sources || []).filter(s => !isAdmin || logArea(s.key) === target);
  const logKey = areaSources.some(s => s.key === pickedLog) ? pickedLog : areaSources[0]?.key || '';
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

  // Key in den App-Einstellungen geändert
  useEffect(() => {
    const reload = (e) => setConfig(prev => (prev && prev.hasKey === e.detail?.hasKey ? prev : null));
    window.addEventListener(AI_CONFIG_EVENT, reload);
    return () => window.removeEventListener(AI_CONFIG_EVENT, reload);
  }, []);

  // Beim Öffnen neu lesen, je Bereich ist das zuletzt benutzte Spiel vorgewählt
  useEffect(() => {
    if (!open || !window.electronAPI?.aiLogSources) return;
    window.electronAPI.aiLogSources()
      .then(res => setSources(res?.success ? res.sources : []))
      .catch(() => setSources([]));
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
    if (open && config?.hasKey) inputRef.current?.focus();
  }, [open, config]);

  const showSuggestion = (s, forTarget) => {
    if (closeOnShow) setOpen(false);
    onNavigate?.(forTarget);
    requestConfigFocus({ target: forTarget, ownerKey: forTarget === 'player' ? s.ownerKey : undefined, file: s.file, id: s.id, value: s.value, reason: s.reason });
  };

  const send = async (text = input) => {
    const question = String(text || '').trim();
    if (!question || busy) return;
    if (mode === 'log' && !logKey) return;
    const askTarget = target;
    const askMode = mode;
    const askOwner = askTarget === 'player' ? ownerKey : '';
    const history = [...messages.filter(m => !m.error && m.mode === askMode && (askMode === 'log' ? m.logKey === logKey : m.askTarget === askTarget && (m.askOwner || '') === askOwner)), { role: 'user', text: question }];
    const tag = { mode: askMode, logKey, askOwner, askTarget };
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
      const res = await window.electronAPI.aiConfigAssist({ target: askTarget, ownerKey: askOwner, messages: payload });
      if (!res?.success) throw new Error(res?.error || 'Die KI hat nicht geantwortet.');
      const suggestions = (res.suggestions || []).map(s => ({ ...s, ownerKey: askOwner }));
      setMessages(prev => [...prev, { role: 'assistant', ...tag, text: res.reply, suggestions, target: askTarget, note: res.fallback ? `Das gewählte Modell war überlastet, geantwortet hat ${res.model}.` : '' }]);
      // Den ersten Vorschlag gleich zeigen: Seite öffnen und Feld hervorheben
      if (autoShow && suggestions.length) showSuggestion(suggestions[0], placesFor(suggestions[0], askTarget, isAdmin)[0].target);
    } catch (err) {
      setMessages(prev => [...prev, { role: 'assistant', text: err.message, error: true, ...tag }]);
    } finally {
      setBusy(false);
    }
  };

  const areas = AREAS.filter(t => targets.includes(t.id));
  const shown = messages.filter(m => m.mode === mode);

  if (hidden) return null;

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
              {messages.length > 0 && config?.hasKey && (
                <button type="button" className="ai-icon-btn" onClick={() => setMessages([])} title="Neuer Chat" aria-label="Neuer Chat"><Trash2 size={15} /></button>
              )}
              <button type="button" className="ai-icon-btn" onClick={() => setOpen(false)} title="Schließen" aria-label="Schließen"><X size={16} /></button>
            </div>
          </div>

          {!config ? (
            <div className="ai-panel-body ai-center"><RefreshCw size={20} className="spin" /></div>
          ) : !config.hasKey ? (
            <div className="ai-panel-body ai-setup">
              <div className="ai-setup-icon"><KeyRound size={22} /></div>
              <h4>Noch kein API-Key</h4>
              <p>{onOpenSettings ? 'Trag deinen Key in den Einstellungen im Bereich „KI-Assistent“ ein.' : 'Trag den Key im Launcher am PC ein: Einstellungen, Bereich „KI-Assistent“. Danach kannst du den Assistenten auch hier nutzen.'}</p>
              {onOpenSettings ? (
                <button type="button" className="btn-primary ai-wide" onClick={() => { setOpen(false); onOpenSettings(); }}>
                  <Settings2 size={14} />
                  <span>Zu den Einstellungen</span>
                </button>
              ) : (
                <button type="button" className="btn-secondary ai-wide" onClick={() => setConfig(null)}>
                  <RefreshCw size={14} />
                  <span>Erneut prüfen</span>
                </button>
              )}
            </div>
          ) : (
            <>
              {areas.length > 1 && (
                <div className="ai-target segmented-control" role="tablist" aria-label="Welcher Bereich">
                  {areas.map(t => (
                    <button key={t.id} type="button" role="tab" aria-selected={target === t.id} className={`segmented-control-btn ${target === t.id ? 'active' : ''}`} onClick={() => setTarget(t.id)} disabled={busy}>
                      <t.Icon size={13} />
                      <span>{t.label}</span>
                    </button>
                  ))}
                </div>
              )}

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

              {mode === 'log' && areaSources.length > (target === 'player' ? 0 : 1) && (
                <div className="ai-log-source">
                  <Dropdown value={logKey} onChange={(e) => setLogKey(e.target.value)} aria-label="Welches Log" style={{ width: '100%', height: '34px', fontSize: '12.5px' }}>
                    {areaSources.map(s => <option key={s.key} value={s.key}>{s.modified ? `${s.name} (${new Date(s.modified).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })})` : s.name}</option>)}
                  </Dropdown>
                </div>
              )}

              {mode === 'config' && target === 'player' && owners.length > 0 && (
                <div className="ai-log-source">
                  <Dropdown value={ownerKey} onChange={(e) => setOwner(e.target.value)} aria-label="Welche Instanz" style={{ width: '100%', height: '34px', fontSize: '12.5px' }}>
                    {owners.map(o => <option key={o.key} value={o.key}>{o.name}</option>)}
                  </Dropdown>
                </div>
              )}

              <div className="ai-panel-body" ref={listRef}>
                {shown.length === 0 && (mode === 'log' ? (
                  <div className="ai-intro">
                    <p>{sources && !areaSources.length ? 'Es gibt noch kein Log. Starte das Spiel einmal.' : target === 'server' ? 'Ich lese die Konsole (latest.log), den letzten Absturzbericht und die Mod-Liste vom Server. Tokens, Namen und IP-Adressen entferne ich vorher.' : 'Ich lese das Log und den letzten Absturzbericht und erkläre, was los ist. Tokens, Namen und IP-Adressen entferne ich vorher.'}</p>
                    {areaSources.length > 0 && <div className="ai-examples">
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
                            const places = placesFor(s, m.target, isAdmin);
                            const side = sideText(s, s.ownerKey, isAdmin);
                            return (
                            <div key={j} role="button" tabIndex={0} className="ai-suggestion" onClick={() => showSuggestion(s, places[0].target)} onKeyDown={(e) => { if (e.key === 'Enter') showSuggestion(s, places[0].target); }} title="In der Config zeigen">
                              <div className="ai-suggestion-head">
                                <span className="ai-suggestion-name">{prettifyConfigKey(s.key)}</span>
                                <LocateFixed size={14} />
                              </div>
                              {side && <div className={`ai-side ai-side-${s.side || 'client'}`}>{side}</div>}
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
                          : progress?.stage === 'server'
                          ? 'Hole Configs vom Server, beim ersten Mal dauert das …'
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
        data-tour="ai"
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
