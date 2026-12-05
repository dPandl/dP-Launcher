import React, { useState, useEffect, useMemo } from 'react';
import { Sliders, Search, RefreshCw, FileText, AlertCircle, UploadCloud, Share2, Repeat, Repeat1 } from 'lucide-react';
import { appConfirm, appAlert } from '../../utils/appDialog';

const STORAGE_KEY = 'dp_launcher_config_sync_selection'; // zuletzt gültige Auswahl
const CHOICE_KEY = 'dp_launcher_config_sync_choices'; // vom Admin selbst an- oder ausgeschaltet: { Pfad: true/false }

function readJson(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
function writeJson(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}

// Karte und Schalter in der geöffneten Config zeigen denselben Stand
const CHANGE_EVENT = 'dp-config-share-changed';
const announce = () => queueMicrotask(() => window.dispatchEvent(new Event(CHANGE_EVENT)));

// Jede Config wird geteilt, auch jede neue. Von selbst aus bleiben nur private Einstellungen
// (Tasten, Grafik) und Dateien mit Zugangsdaten. Was der Admin umschaltet, bleibt so.
const sharedByDefault = (cfg) => !cfg.isPersonal && !cfg.hasSecret;

function selectionFor(configs) {
  let choices = readJson(CHOICE_KEY);
  if (!choices) {
    // Übernahme der bisherigen Auswahl: was damals nicht angehakt war, bleibt aus
    const old = readJson(STORAGE_KEY);
    choices = {};
    // Dateien mit Zugangsdaten müssen neu angehakt werden
    if (Array.isArray(old)) configs.filter(c => !c.hasSecret).forEach(c => { choices[c.relPath] = old.includes(c.relPath); });
    writeJson(CHOICE_KEY, choices);
  }
  return configs.filter(c => choices[c.relPath] ?? sharedByDefault(c)).map(c => c.relPath);
}

// Aktuelle Auswahl für das Veröffentlichen: liest die Configs neu ein, damit neue dabei sind
export async function resolveSyncedConfigFiles() {
  const res = await window.electronAPI?.getAvailableModpackConfigs?.();
  if (!res?.success || !Array.isArray(res.configs)) throw new Error(res?.error || 'Die Configs konnten nicht gelesen werden.');
  const selected = selectionFor(res.configs);
  writeJson(STORAGE_KEY, selected);
  return selected;
}

export function getSyncedConfigFiles() {
  const list = readJson(STORAGE_KEY);
  return Array.isArray(list) ? list : [];
}

const FORCE_KEY = 'dp_launcher_config_force_selection';

// Configs, die bei den Spielern bei jedem Start überschrieben werden (alle anderen nur beim ersten Start)
export function getForcedConfigFiles() {
  try {
    const parsed = JSON.parse(localStorage.getItem(FORCE_KEY) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveForcedConfigFiles(list) {
  writeJson(FORCE_KEY, list);
  announce();
}

const ONCE_KEY = 'dp_launcher_config_once_selection';

// Configs, die beim nächsten Hochladen oder Veröffentlichen einmalig überschrieben werden
export function getOnceConfigFiles() {
  const list = readJson(ONCE_KEY);
  return Array.isArray(list) ? list : [];
}

function saveOnceConfigFiles(list) {
  writeJson(ONCE_KEY, list);
  announce();
}

// Nach dem Senden ist die Vormerkung erledigt
export function clearOnceConfigFiles(sent) {
  saveOnceConfigFiles(getOnceConfigFiles().filter(p => !sent.includes(p)));
}

// Je Datei höchstens eins von beidem. mode: 'first' | 'once' | 'always'
function setOverwriteMode(rels, mode) {
  const without = (list) => list.filter(p => !rels.includes(p));
  saveForcedConfigFiles(mode === 'always' ? [...without(getForcedConfigFiles()), ...rels] : without(getForcedConfigFiles()));
  saveOnceConfigFiles(mode === 'once' ? [...without(getOnceConfigFiles()), ...rels] : without(getOnceConfigFiles()));
}

// Für Funktionen, die eine Datei selbst veröffentlichen: sie bleibt dann auch beim nächsten Hochladen dabei
export function shareConfigFile(rel) {
  writeJson(CHOICE_KEY, { ...(readJson(CHOICE_KEY) || {}), [rel]: true });
  writeJson(STORAGE_KEY, [...getSyncedConfigFiles().filter(p => p !== rel), rel]);
  announce();
}

const relOf = (path) => { const p = String(path || ''); return p.startsWith('config/') ? p.slice(7) : p; };

// Teilbare Configs samt Stand, bleibt mit Karte und Schaltern gleich. enabled=false: nichts laden.
function useShareList(enabled, reloadKey) {
  const [configs, setConfigs] = useState(null);
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!enabled) return undefined;
    let alive = true;
    window.electronAPI?.getAvailableModpackConfigs?.().then(res => {
      if (!alive || !res?.success) return;
      writeJson(STORAGE_KEY, selectionFor(res.configs));
      setConfigs(res.configs);
      announce();
    }).catch(() => {});
    const refresh = () => setTick(t => t + 1);
    window.addEventListener(CHANGE_EVENT, refresh);
    return () => { alive = false; window.removeEventListener(CHANGE_EVENT, refresh); };
  }, [enabled, reloadKey]);

  return configs;
}

// Für die Dateiliste: Stand je Datei. null = lässt sich nicht teilen.
export function useConfigShareStatus(enabled, reloadKey) {
  const configs = useShareList(enabled, reloadKey);
  if (!enabled || !configs) return null;
  const shareable = new Set(configs.map(c => c.relPath));
  const selected = new Set(getSyncedConfigFiles());
  const forced = new Set(getForcedConfigFiles());
  const once = new Set(getOnceConfigFiles());
  return (path) => {
    const rel = relOf(path);
    if (!shareable.has(rel)) return null;
    return { shared: selected.has(rel), forced: selected.has(rel) && forced.has(rel), once: selected.has(rel) && once.has(rel) };
  };
}

// Schalter für die gerade geöffnete Config der Testinstanz: teilen, einmal oder immer überschreiben.
// path: Pfad wie im Editor ("config/iris.properties", "options.txt")
export function ConfigShareToggles({ path }) {
  const rel = relOf(path);
  const configs = useShareList(true, rel);
  const cfg = configs?.find(c => c.relPath === rel);
  if (!cfg) return null; // diese Datei lässt sich nicht teilen
  const shared = getSyncedConfigFiles().includes(rel);
  const forced = shared && getForcedConfigFiles().includes(rel);
  const once = shared && getOnceConfigFiles().includes(rel);

  const apply = (nextShared, mode) => {
    const choices = readJson(CHOICE_KEY) || {};
    choices[rel] = nextShared;
    writeJson(CHOICE_KEY, choices);
    const selected = getSyncedConfigFiles().filter(p => p !== rel);
    writeJson(STORAGE_KEY, nextShared ? [...selected, rel] : selected);
    setOverwriteMode([rel], nextShared ? mode : 'first');
  };

  const turnOn = async (mode) => {
    if (cfg.hasSecret && !shared) {
      const ok = await appConfirm('In dieser Datei steht ein Passwort oder Token. Geteilte Configs liegen öffentlich lesbar im GitHub-Repository. Trotzdem teilen?', { title: 'Datei mit Zugangsdaten', confirmLabel: 'Trotzdem teilen', cancelLabel: 'Abbrechen', danger: true });
      if (!ok) return;
    }
    apply(true, mode);
  };

  const style = (on, color) => ({
    display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '6px 11px', borderRadius: '999px', fontSize: '12px', fontWeight: on ? 700 : 500,
    fontFamily: 'inherit', cursor: 'pointer', border: `1px solid ${on ? color : 'var(--border-card)'}`,
    background: on ? `color-mix(in srgb, ${color} 18%, transparent)` : 'transparent', color: on ? color : 'var(--text-muted)'
  });

  return (
    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
      <button type="button" aria-pressed={shared} style={style(shared, '#10b981')} onClick={() => (shared ? apply(false, 'first') : turnOn('first'))}
        title={shared ? 'Wird beim Hochladen oder Veröffentlichen ins Modpack übernommen. Klicken zum Ausschalten.' : 'Wird nicht an Spieler geteilt. Klicken zum Teilen.'}>
        <Share2 size={12} />
        <span>{shared ? 'Wird geteilt' : 'Nicht geteilt'}</span>
      </button>
      <button type="button" aria-pressed={once} style={style(once, '#38bdf8')} onClick={() => (once ? apply(true, 'first') : turnOn('once'))}
        title={once ? 'Beim nächsten Hochladen oder Veröffentlichen vorgemerkt: überschreibt bei jedem Spieler genau einmal. Klicken zum Abwählen.' : 'Beim nächsten Hochladen bei allen Spielern genau einmal überschreiben, danach gehört die Datei wieder ihnen.'}>
        <Repeat1 size={12} />
        <span>Einmal überschreiben</span>
      </button>
      <button type="button" aria-pressed={forced} style={style(forced, '#f59e0b')} onClick={() => (forced ? apply(true, 'first') : turnOn('always'))}
        title={forced ? 'Wird bei den Spielern bei jedem Start überschrieben. Klicken: nur beim ersten Start.' : 'Gilt bei den Spielern nur beim ersten Start. Klicken: bei jedem Start überschreiben.'}>
        <Repeat size={12} />
        <span>Immer überschreiben</span>
      </button>
    </div>
  );
}

export default function ConfigSyncCard() {
  const [availableConfigs, setAvailableConfigs] = useState([]);
  const [selectedConfigs, setSelectedConfigsState] = useState(getSyncedConfigFiles);
  const [forcedConfigs, setForcedConfigs] = useState(getForcedConfigFiles);
  const [onceConfigs, setOnceConfigs] = useState(getOnceConfigFiles);
  const [expanded, setExpanded] = useState(false);
  const [filter, setFilter] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);

  // Nur was sich ändert, wird als eigene Wahl gemerkt, alles andere folgt weiter der Vorgabe
  const setSelectedConfigs = (updater) => {
    setSelectedConfigsState(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      const choices = readJson(CHOICE_KEY) || {};
      availableConfigs.forEach(c => {
        const on = next.includes(c.relPath);
        if (on !== prev.includes(c.relPath)) choices[c.relPath] = on;
      });
      writeJson(CHOICE_KEY, choices);
      writeJson(STORAGE_KEY, next);
      announce();
      return next;
    });
  };

  useEffect(() => {
    const refresh = () => { setSelectedConfigsState(getSyncedConfigFiles()); setForcedConfigs(getForcedConfigFiles()); setOnceConfigs(getOnceConfigFiles()); };
    window.addEventListener(CHANGE_EVENT, refresh);
    return () => window.removeEventListener(CHANGE_EVENT, refresh);
  }, []);

  const [isUploading, setIsUploading] = useState(false);
  const handleUpload = async () => {
    const once = onceConfigs.filter(p => selectedConfigs.includes(p));
    const sure = await appConfirm(
      `${selectedConfigs.length} Config-Datei(en) aus der Testinstanz werden direkt ins Modpack hochgeladen, ohne neue Modpack-Version und ohne Changelog. Bei den Spielern gelten sie beim nächsten Start (nur beim ersten Mal, außer „Einmal“ oder „Immer überschreiben“ ist gesetzt).${once.length ? ` ${once.length} davon überschreiben bei jedem Spieler einmal dessen eigene Einstellungen.` : ''}`,
      { title: 'Configs jetzt hochladen?', confirmLabel: 'Hochladen', cancelLabel: 'Abbrechen' }
    );
    if (!sure) return;
    setIsUploading(true);
    try {
      const res = await window.electronAPI.updateModpackConfigs({ selected: selectedConfigs, forced: forcedConfigs, once });
      if (res?.success) {
        clearOnceConfigFiles(once);
        appAlert(`${res.count} Config-Datei(en) hochgeladen${res.once ? `, ${res.once} davon einmalig überschrieben` : ''}${res.forced ? `, ${res.forced} davon bei jedem Start überschrieben` : ''}.`);
      } else {
        appAlert(res?.error || 'Die Configs konnten nicht hochgeladen werden.', { warning: true });
      }
    } catch (err) {
      appAlert(err.message, { warning: true });
    } finally {
      setIsUploading(false);
    }
  };

  // Alle / keine der gerade angezeigten (gefilterten) Dateien
  const selectShown = (on) => {
    const shown = filtered.map(c => c.relPath);
    setSelectedConfigs(prev => (on ? [...new Set([...prev, ...shown])] : prev.filter(p => !shown.includes(p))));
    if (!on) setOverwriteMode(shown, 'first');
  };

  const forceShown = (on) => {
    const shown = filtered.map(c => c.relPath).filter(rel => selectedConfigs.includes(rel));
    setOverwriteMode(shown, on ? 'always' : 'first');
  };

  const loadConfigs = async () => {
    setIsLoading(true);
    setError(null);
    try {
      if (window.electronAPI?.getAvailableModpackConfigs) {
        const res = await window.electronAPI.getAvailableModpackConfigs();
        if (res?.success && Array.isArray(res.configs)) {
          setAvailableConfigs(res.configs);
          const selected = selectionFor(res.configs);
          writeJson(STORAGE_KEY, selected);
          setSelectedConfigsState(selected);
        } else if (res?.error) {
          setError(res.error);
        }
      } else {
        setError('Schnittstelle wird nach einem vollständigen Neustart von "npm run dev" aktiv.');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadConfigs();
  }, []);

  const filtered = useMemo(() => {
    if (!filter.trim()) return availableConfigs;
    const q = filter.toLowerCase();
    return availableConfigs.filter(c => c.relPath.toLowerCase().includes(q) || c.name.toLowerCase().includes(q));
  }, [availableConfigs, filter]);

  const shownSelected = filtered.filter(c => selectedConfigs.includes(c.relPath));
  const allShownForced = shownSelected.length > 0 && shownSelected.every(c => forcedConfigs.includes(c.relPath));

  return (
    <div style={{ background: 'var(--bg-well)', border: '1px solid var(--border-card)', borderRadius: '14px', padding: '12px 16px', flexShrink: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <Sliders size={16} style={{ color: 'var(--color-primary)' }} />
          <span style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-main)' }}>
            Configs für Spieler teilen (Config-Sync)
          </span>
          <span className="badge badge-accent" style={{ fontSize: '11px', padding: '2px 8px' }}>
            {selectedConfigs.length} {selectedConfigs.length === 1 ? 'Datei' : 'Dateien'} ausgewählt
          </span>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        <button
          type="button"
          className="btn-secondary"
          onClick={handleUpload}
          disabled={isUploading || selectedConfigs.length === 0}
          title="Die ausgewählten Configs direkt hochladen, ohne neue Modpack-Version"
          style={{ fontSize: '12px', padding: '4px 10px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
        >
          {isUploading ? <RefreshCw size={13} className="spin" /> : <UploadCloud size={13} />}
          Jetzt hochladen
        </button>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => setExpanded(prev => !prev)}
          style={{ fontSize: '12px', padding: '4px 10px' }}
        >
          {expanded ? 'Auswahl zuklappen' : 'Auswahl anpassen'}
        </button>
        </div>
      </div>

      <p style={{ fontSize: '12.5px', color: 'var(--text-muted)', margin: '6px 0 0 0', lineHeight: 1.4 }}>
        Alle Mod-Configs werden geteilt, auch neue. Ausschalten kannst du sie unter „Auswahl anpassen“. Private Einstellungen (Tasten, Grafik) und Dateien mit Passwörtern oder Tokens bleiben aus, bis du sie selbst anhakst. Sie gelten bei den Spielern <b>nur beim ersten Start</b>, danach gehören sie dem Spieler. Mit „Einmal überschreiben“ ersetzt dein Stand beim nächsten Hochladen einmalig die Datei jedes Spielers, zum Beispiel um eine Absturzursache zu beheben. Mit „Immer überschreiben“ passiert das bei jedem Start.
      </p>

      {expanded && (
        <div style={{ marginTop: '12px', borderTop: '1px solid var(--border-card)', paddingTop: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', marginBottom: '10px', flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', flex: 1, minWidth: '180px' }}>
              <Search size={14} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                type="text"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Config suchen (z. B. wover, splinecart)..."
                style={{ width: '100%', padding: '6px 12px 6px 32px', fontSize: '12px', background: 'var(--bg-input)', border: '1px solid var(--border-card)', borderRadius: '999px', color: 'var(--text-main)', outline: 'none' }}
              />
            </div>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              <button type="button" className="btn-secondary" onClick={loadConfigs} disabled={isLoading} title="Configs neu einlesen" style={{ padding: '4px 8px', display: 'inline-flex', alignItems: 'center' }}>
                <RefreshCw size={12} className={isLoading ? 'spin' : ''} />
              </button>
              <button type="button" className="btn-secondary" onClick={() => selectShown(true)} style={{ fontSize: '11px', padding: '4px 10px' }}>Alle</button>
              <button type="button" className="btn-secondary" onClick={() => selectShown(false)} style={{ fontSize: '11px', padding: '4px 10px' }}>Keine</button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setSelectedConfigs(availableConfigs.filter(c => c.isRecommended).map(c => c.relPath))}
                title="Nur die empfohlenen Configs auswählen"
                style={{ fontSize: '11px', padding: '4px 10px' }}
              >
                Empfohlene
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => forceShown(!allShownForced)}
                disabled={shownSelected.length === 0}
                title="Bei allen ausgewählten, angezeigten Dateien umschalten, ob sie bei jedem Start überschrieben werden"
                style={{ fontSize: '11px', padding: '4px 10px', color: allShownForced ? '#f59e0b' : undefined }}
              >
                {allShownForced ? 'Nicht mehr überschreiben' : 'Immer überschreiben'}
              </button>
            </div>
          </div>

          {isLoading && (
            <div style={{ padding: '16px', textAlign: 'center', fontSize: '12px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
              <RefreshCw size={13} className="spin" />
              <span>Lade Config-Dateien aus der Testinstanz...</span>
            </div>
          )}

          {error && (
            <div style={{ display: 'flex', gap: '8px', padding: '10px 12px', marginBottom: '8px', background: '#f59e0b1f', border: '1px solid #f59e0b59', borderRadius: '8px', color: '#f59e0b', fontSize: '13px' }}>
              <AlertCircle size={16} style={{ flexShrink: 0, marginTop: '1px' }} />
              <div>{error}</div>
            </div>
          )}

          {!isLoading && (
            <div style={{ maxHeight: '200px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '4px', paddingRight: '4px' }}>
              {filtered.map(cfg => {
                const isChecked = selectedConfigs.includes(cfg.relPath);
                return (
                  <label
                    key={cfg.relPath}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: '6px',
                      flexShrink: 0,
                      padding: '6px 10px',
                      borderRadius: '8px',
                      background: isChecked ? 'var(--color-primary-soft)' : 'transparent',
                      border: `1px solid ${isChecked ? 'var(--color-primary-border)' : 'transparent'}`,
                      cursor: 'pointer',
                      fontSize: '12.5px',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={(e) => {
                          setSelectedConfigs(prev => (e.target.checked ? [...prev, cfg.relPath] : prev.filter(p => p !== cfg.relPath)));
                        }}
                      />
                      <FileText size={14} style={{ color: isChecked ? 'var(--color-primary)' : 'var(--text-muted)', flexShrink: 0 }} />
                      <span style={{ fontWeight: isChecked ? 600 : 400, color: 'var(--text-main)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {cfg.relPath}
                      </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                      {isChecked && [
                        { mode: 'once', list: onceConfigs, color: '#38bdf8', Icon: Repeat1, label: 'Einmal überschreiben', title: 'Beim nächsten Hochladen bei allen Spielern genau einmal überschreiben' },
                        { mode: 'always', list: forcedConfigs, color: '#f59e0b', Icon: Repeat, label: 'Immer überschreiben', title: 'Bei jedem Start der Spieler wieder auf deinen Stand setzen' }
                      ].map(({ mode, list, color, Icon, label, title }) => {
                        const on = list.includes(cfg.relPath);
                        return (
                          <button
                            key={mode}
                            type="button"
                            aria-pressed={on}
                            onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOverwriteMode([cfg.relPath], on ? 'first' : mode); }}
                            title={title}
                            style={{
                              display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '10.5px', padding: '1px 8px', borderRadius: '999px', cursor: 'pointer', fontFamily: 'inherit',
                              border: `1px solid ${on ? color : 'var(--border-card)'}`,
                              background: on ? `${color}26` : 'transparent',
                              color: on ? color : 'var(--text-muted)',
                              fontWeight: on ? 700 : 500
                            }}
                          >
                            <Icon size={11} />
                            {label}
                          </button>
                        );
                      })}
                      {cfg.category === 'shader' && (
                        <span className="badge badge-accent" style={{ fontSize: '10px', padding: '1px 6px' }}>Shader-Optionen</span>
                      )}
                      {cfg.isRecommended && cfg.category !== 'shader' && (
                        <span className="badge badge-success" style={{ fontSize: '10px', padding: '1px 6px' }}>Empfohlen (BetterX Fix)</span>
                      )}
                      {cfg.hasSecret && (
                        <span className="badge" style={{ fontSize: '10px', padding: '1px 6px', color: '#ef4444' }} title="Enthält ein Passwort, Token o. Ä. Nur teilen, wenn das öffentlich sein darf.">Zugangsdaten</span>
                      )}
                      {cfg.isPersonal && (
                        <span className="badge" style={{ fontSize: '10px', padding: '1px 6px', opacity: 0.7 }}>Privat</span>
                      )}
                      <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{(cfg.size / 1024).toFixed(1)} KB</span>
                    </div>
                  </label>
                );
              })}

              {filtered.length === 0 && !error && (
                <div style={{ padding: '16px', textAlign: 'center', fontSize: '12px', color: 'var(--text-muted)' }}>
                  Keine passenden Config-Dateien in der Testinstanz gefunden.
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
