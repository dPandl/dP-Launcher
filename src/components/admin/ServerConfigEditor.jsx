import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  FileText, Folder, RefreshCw, Save, Search, Check, AlertCircle,
  Sliders, Code, Terminal, Play, RotateCcw, Sparkles, ChevronRight,
  Info, CheckCircle2, ChevronDown, Shield, Server, FileCode
} from 'lucide-react';
import { BisectService } from '../../services/bisectService';
import { appConfirm, appAlert } from '../../utils/appDialog';
import ConfigVisualEditor from '../common/ConfigVisualEditor';
import ConfigCleanupDialog from '../common/ConfigCleanupDialog';
import { BrushCleaning, Download, Trash2 } from 'lucide-react';
import { TRASH_FOLDER, moveToServerTrash } from '../../services/serverTrash';
import { useConfigFocus } from '../../utils/configFocus';
import { ownerHint, ownerIcon } from '../../utils/configOwner';

// Zuletzt geladene Dateilisten, damit beim erneuten Öffnen sofort etwas da ist
const configListCache = new Map();
// Wann was gelöscht wurde: Eine Liste, die davor angefragt wurde, kennt die Datei noch und darf sie nicht zurückbringen
const removedAt = new Map(); // "server|pfad" -> Zeitpunkt
const isRemoved = (serverKey, path, since) => (removedAt.get(`${serverKey}|${path}`) || 0) >= since;

export default function ServerConfigEditor({
  selectedServer,
  bisectConfig,
  isConnected,
  onServerPowerAction
}) {
  const [configFiles, setConfigFiles] = useState([]);
  const [isLoadingList, setIsLoadingList] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [filterQuery, setFilterQuery] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);

  // Editor-State
  const [fileContent, setFileContent] = useState('');
  const [initialContent, setInitialContent] = useState('');
  const [isLoadingFile, setIsLoadingFile] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [editorMode, setEditorMode] = useState('visual'); // 'visual' | 'code'
  const [commandFeedback, setCommandFeedback] = useState(null);
  const [expandedCategories, setExpandedCategories] = useState({});
  const [cleaning, setCleaning] = useState(false);
  const [exporting, setExporting] = useState(''); // '' | Fortschrittstext
  const [exportNote, setExportNote] = useState('');

  const exportConfigs = async () => {
    setExportNote('');
    setExporting('Wird vorbereitet …');
    const stop = window.electronAPI.onServerExportProgress?.(({ done, total }) => setExporting(`${done} von ${total} Dateien …`));
    try {
      const res = await window.electronAPI.exportServerConfigs(selectedServer.attributes.identifier);
      if (res?.success) setExportNote(`${res.count} Dateien gespeichert${res.failed?.length ? `, ${res.failed.length} nicht lesbar` : ''}.`);
      else if (!res?.canceled) setExportNote(res?.error || 'Das hat nicht geklappt.');
    } catch (err) {
      setExportNote(err.message);
    } finally {
      stop?.();
      setExporting('');
    }
  };

  const scanServer = async () => {
    const serverId = selectedServer.attributes.identifier;
    const [configs, mods] = await Promise.all([
      BisectService.listFiles(serverId, '/config', bisectConfig),
      BisectService.listFiles(serverId, '/mods', bisectConfig)
    ]);
    const toEntry = (f, prefix = '') => ({ name: `${prefix}${f.name}`, isDir: Boolean(f.mode && f.mode.startsWith('d')) });
    // Ordner, die sich mehrere Mods teilen (wie in configCleanup.js), Eintrag für Eintrag prüfen
    const entries = [];
    for (const f of configs) {
      if (f.name === 'serilum' && toEntry(f).isDir) {
        const children = await BisectService.listFiles(serverId, `/config/${f.name}`, bisectConfig);
        entries.push(...children.map(c => toEntry(c, `${f.name}/`)));
      } else entries.push(toEntry(f));
    }
    return window.electronAPI.scanServerOrphanConfigs({
      entries,
      modFiles: mods.map(f => f.name).filter(n => /\.jar(\.disabled)?$/i.test(n))
    });
  };

  // Zu welcher Mod eine Config gehört. Geprüft wird mit den Mod-Dateien der Testinstanz, die auch auf dem Server liegen.
  const [ownerInfo, setOwnerInfo] = useState(null);
  const owners = ownerInfo?.owners || {};
  const [ownersState, setOwnersState] = useState(''); // '' | 'loading' | Fehlertext
  const ownersFor = useRef('');
  const ownerServerId = selectedServer?.attributes?.identifier;
  useEffect(() => {
    const serverId = ownerServerId;
    if (!serverId || !isConnected || !window.electronAPI?.getServerConfigOwners || ownersFor.current === serverId) return undefined;
    ownersFor.current = serverId;
    let cancelled = false;
    setOwnersState('loading');
    (async () => {
      try {
        const [configs, mods] = await Promise.all([
          BisectService.listFiles(serverId, '/config', bisectConfig),
          BisectService.listFiles(serverId, '/mods', bisectConfig)
        ]);
        const res = await window.electronAPI.getServerConfigOwners({
          entries: configs.map(f => ({ name: f.name, isDir: Boolean(f.mode && f.mode.startsWith('d')) })),
          modFiles: mods.map(f => f.name).filter(n => /\.jar(\.disabled)?$/i.test(n))
        });
        if (cancelled) return;
        if (res?.success) { setOwnerInfo(res); setOwnersState(''); }
        else { setOwnersState(res?.error || 'Zuordnung fehlgeschlagen'); console.warn('[Config-Owner]', res?.error); }
      } catch (err) {
        ownersFor.current = '';
        if (!cancelled) setOwnersState(err.message || 'Zuordnung fehlgeschlagen');
        console.warn('[Config-Owner]', err);
      }
    })();
    // Abgebrochen (anderer Server, Verbindung weg): beim nächsten Mal neu holen
    return () => { cancelled = true; ownersFor.current = ''; };
  }, [ownerServerId, isConnected]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auf dem Server gibt es keinen Papierkorb: Ausgewähltes wird in den Papierkorb-Ordner verschoben
  const removeOnServer = async (items) => {
    try {
      const paths = items.map(i => `config/${i.name}`);
      await moveToServerTrash(selectedServer.attributes.identifier, paths, bisectConfig);
      // Auch Ordner: alles darunter verschwindet mit
      forgetFiles(selectedServer.attributes.identifier, configFiles.filter(f => paths.some(p => f.path === p || f.path.startsWith(`${p}/`))).map(f => f.path));
      return { success: true, deleted: items.length };
    } catch (err) {
      return { success: false, error: err.message };
    }
  };
  // Vom KI-Assistenten gezeigte Einstellung: { file, id, value, reason }
  const [aiFocus, setAiFocus] = useState(null);
  const focusOpened = useRef(false);

  const toggleCategory = (category) => {
    setExpandedCategories(prev => ({
      ...prev,
      [category]: !prev[category]
    }));
  };

  const hasUnsavedChanges = fileContent !== initialContent;

  // Gelöschtes sofort aus Liste und Zwischenspeicher nehmen
  const forgetFiles = (serverKey, paths) => {
    const now = Date.now();
    paths.forEach(path => removedAt.set(`${serverKey}|${path}`, now));
    const gone = new Set(paths);
    const keep = (list) => list.filter(f => !gone.has(f.path));
    setConfigFiles(keep);
    if (configListCache.has(serverKey)) configListCache.set(serverKey, keep(configListCache.get(serverKey)));
  };

  // Lädt die Liste aller Config-Dateien vom Server
  const loadFileList = async () => {
    if (!selectedServer || !isConnected) return;
    const serverKey = selectedServer.attributes.identifier;
    const cached = configListCache.get(serverKey);
    if (cached) setConfigFiles(cached);
    setIsLoadingList(!cached);
    setIsLoadingMore(true);
    let autoSelected = false;
    const since = Date.now();
    const current = (list) => list.filter(f => !isRemoved(serverKey, f.path, since));
    try {
      const files = await BisectService.listConfigFiles(serverKey, bisectConfig, (partial) => {
        setConfigFiles(current(partial));
        setIsLoadingList(false);
        // Falls noch keine Datei ausgewählt ist, bevorzugt server.properties wählen
        if (!selectedFile && !autoSelected && !focusOpened.current && partial.length > 0) {
          autoSelected = true;
          loadFile(partial.find(f => f.name === 'server.properties') || partial[0]);
        }
      });
      configListCache.set(serverKey, current(files).sort((a, b) => (a.category || '').localeCompare(b.category || '', 'de') || a.name.localeCompare(b.name, 'de')));
      setConfigFiles(configListCache.get(serverKey));
    } catch (err) {
      console.error('Fehler beim Laden der Config-Liste:', err);
    } finally {
      setIsLoadingList(false);
      setIsLoadingMore(false);
    }
  };

  useEffect(() => {
    loadFileList();
  }, [selectedServer?.attributes?.identifier, isConnected]);

  // KI-Assistent: dieselbe Datei auf dem Server öffnen und das Feld hervorheben (geändert wird nichts)
  useConfigFocus((focus) => {
    focusOpened.current = true;
    setEditorMode('visual');
    setAiFocus({ file: focus.file, id: focus.id, value: focus.value, reason: focus.reason, seq: focus.seq });
    if (selectedFile?.path !== focus.file) {
      const known = configFiles.find(x => x.path === focus.file);
      loadFile(known || { name: focus.file.split('/').pop(), path: focus.file, category: focus.file.split('/').length > 2 ? focus.file.split('/').slice(1, -1).join('/') : 'Allgemeine Mod-Configs' }, { keepFocus: true });
    }
  }, (focus) => focus.target === 'server');

  // Lädt den Inhalt einer ausgewählten Config-Datei
  const loadFile = async (file, options = {}) => {
    if (hasUnsavedChanges) {
      const ok = await appConfirm('Du hast ungespeicherte Änderungen. Möchtest du wirklich eine andere Datei öffnen?', {
        title: 'Ungespeicherte Änderungen',
        confirmLabel: 'Verwerfen & Wechseln',
        cancelLabel: 'Hier bleiben',
        danger: true
      });
      if (!ok) return;
    }

    if (file.category) {
      setExpandedCategories(prev => ({ ...prev, [file.category]: true }));
    }

    if (!options.keepFocus) setAiFocus(null);
    setSelectedFile(file);
    setIsLoadingFile(true);
    setSaveSuccess(false);
    try {
      const text = await BisectService.getFileContents(
        selectedServer.attributes.identifier,
        file.path,
        bisectConfig
      );
      setFileContent(text || '');
      setInitialContent(text || '');
    } catch (err) {
      console.error('Fehler beim Laden der Datei:', err);
      setFileContent(`# Fehler beim Laden der Datei:\n# ${err.message}`);
      setInitialContent('');
    } finally {
      setIsLoadingFile(false);
    }
  };

  // Speichert den Inhalt zurück auf den Server
  const handleSave = async () => {
    if (!selectedFile || !selectedServer) return;
    setIsSaving(true);
    setSaveSuccess(false);
    try {
      await BisectService.writeFile(
        selectedServer.attributes.identifier,
        selectedFile.path,
        fileContent,
        bisectConfig
      );
      setInitialContent(fileContent);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 4000);
    } catch (err) {
      appAlert(`Fehler beim Speichern: ${err.message}`, { warning: true });
    } finally {
      setIsSaving(false);
    }
  };

  // Offene Datei löschen: Sie wandert auf dem Server in den Papierkorb-Ordner
  const handleDelete = async () => {
    const file = selectedFile;
    if (!file || !selectedServer) return;
    const ok = await appConfirm(`Möchtest du ${file.path} löschen? Die Datei kommt in den ${TRASH_FOLDER}. Im Tab „Dateien“ kannst du sie zurückholen oder endgültig löschen.`, { title: 'Config löschen', confirmLabel: 'Löschen', danger: true });
    if (!ok) return;
    setIsDeleting(true);
    try {
      const serverId = selectedServer.attributes.identifier;
      await moveToServerTrash(serverId, [file.path], bisectConfig);
      forgetFiles(serverId, [file.path]);
      setSelectedFile(null);
      setFileContent('');
      setInitialContent('');
    } catch (err) {
      appAlert(`Fehler beim Löschen: ${err.message}`, { warning: true });
    } finally {
      setIsDeleting(false);
    }
  };

  // Führt einen schnellen Reload-Befehl aus (z. B. /kchat reload)
  const handleRunCommand = async (command) => {
    if (!selectedServer) return;
    try {
      await BisectService.sendCommand(
        selectedServer.attributes.identifier,
        command,
        bisectConfig
      );
      setCommandFeedback(`Befehl "/${command}" erfolgreich an die Server-Konsole gesendet!`);
      setTimeout(() => setCommandFeedback(null), 4000);
    } catch (err) {
      appAlert(`Fehler beim Senden des Befehls: ${err.message}`, { warning: true });
    }
  };

  // Gefilterte Dateien
  const filteredFiles = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return configFiles;
    return configFiles.filter(f =>
      f.name.toLowerCase().includes(q) ||
      f.path.toLowerCase().includes(q) ||
      (f.category && f.category.toLowerCase().includes(q))
    );
  }, [configFiles, filterQuery]);

  // Nach Kategorien gruppieren
  const groupedFiles = useMemo(() => {
    const groups = {};
    for (const file of filteredFiles) {
      const cat = file.category || 'Weitere Configs';
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(file);
    }
    return groups;
  }, [filteredFiles]);


  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', flex: 1, minHeight: 0, height: '100%' }}>
      {/* Erfolgs-Meldung für Befehle */}
      {commandFeedback && (
        <div
          style={{
            padding: '10px 16px',
            background: 'rgba(16, 185, 129, 0.15)',
            border: '1px solid #10b981',
            borderRadius: '12px',
            color: '#10b981',
            fontSize: '13px',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            flexShrink: 0
          }}
        >
          <CheckCircle2 size={16} style={{ color: '#10b981' }} />
          <span>{commandFeedback}</span>
        </div>
      )}

      {/* Hauptbereich: 2-Spalten-Layout (Dateibaum links, Editor rechts) */}
      <div style={{ display: 'grid', gridTemplateColumns: '290px 1fr', gap: '16px', flex: 1, minHeight: 0, overflow: 'hidden' }}>
        {/* Linke Spalte: Dateiliste */}
        <div
          style={{
            background: 'var(--bg-card)',
            borderRadius: '18px',
            border: '1px solid var(--border-card)',
            display: 'flex',
            flexDirection: 'column',
            height: '100%',
            minHeight: 0,
            overflow: 'hidden'
          }}
        >
          {/* Suche & Refresh */}
          <div style={{ padding: '12px', borderBottom: '1px solid var(--border-card)', display: 'flex', gap: '8px', flexShrink: 0 }}>
            <div style={{ position: 'relative', flex: 1 }}>
              <Search size={14} style={{ position: 'absolute', left: '10px', top: '10px', color: 'var(--text-muted)' }} />
              <input
                type="text"
                placeholder="Config suchen..."
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                style={{
                  width: '100%',
                  padding: '7px 10px 7px 30px',
                  borderRadius: '10px',
                  border: '1px solid var(--border-card)',
                  fontSize: '12.5px',
                  background: 'var(--bg-input)',
                  color: 'var(--text-main)'
                }}
              />
            </div>
            <button
              type="button"
              className="btn-secondary"
              onClick={loadFileList}
              disabled={isLoadingList}
              title="Dateiliste aktualisieren"
              style={{ padding: '7px 10px' }}
            >
              <RefreshCw size={13} className={isLoadingList || isLoadingMore ? 'spin' : ''} />
            </button>
          </div>

          {window.electronAPI?.scanServerOrphanConfigs && selectedServer && isConnected && (
          <div style={{ padding: '8px 12px 0', flexShrink: 0 }}>
            <button type="button" className="btn-secondary" onClick={() => setCleaning(true)} style={{ width: '100%', justifyContent: 'center', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', padding: '6px 10px' }}>
              <BrushCleaning size={13} />
              <span>Aufräumen</span>
            </button>
            {window.electronAPI?.exportServerConfigs && (
              <button type="button" className="btn-secondary" onClick={exportConfigs} disabled={Boolean(exporting)} title="Alle Configs als ZIP speichern. Konten und Schlüsseldateien bleiben weg, Passwörter werden ersetzt." style={{ width: '100%', justifyContent: 'center', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', padding: '6px 10px', marginTop: '6px' }}>
                {exporting ? <RefreshCw size={13} className="spin" /> : <Download size={13} />}
                <span>{exporting || 'Als ZIP speichern'}</span>
              </button>
            )}
            {exportNote && <div className="config-owner-status"><span>{exportNote}</span></div>}
            {ownersState && (
              <div className="config-owner-status" title={ownersState === 'loading' ? undefined : ownersState}>
                {ownersState === 'loading' ? <RefreshCw size={11} className="spin" /> : <AlertCircle size={11} />}
                <span>{ownersState === 'loading' ? 'Mods werden zugeordnet …' : 'Mods konnten nicht zugeordnet werden'}</span>
              </div>
            )}
          </div>
        )}
        {cleaning && (
          <ConfigCleanupDialog
            scan={scanServer}
            remove={removeOnServer}
            deleteHint={`Ausgewähltes kommt in den ${TRASH_FOLDER}. Im Tab „Dateien“ kannst du es zurückholen.`}
            onClose={() => setCleaning(false)}
            onDone={() => { configListCache.delete(selectedServer.attributes.identifier); setSelectedFile(null); setFileContent(''); setInitialContent(''); loadFileList(); }}
          />
        )}

        {/* Dateibaum (separat scrollbar) */}
          <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '8px' }}>
            {isLoadingList ? (
              <div style={{ textAlign: 'center', padding: '30px', color: 'var(--text-muted)', fontSize: '13px' }}>
                Lade Server-Dateien...
              </div>
            ) : Object.keys(groupedFiles).length === 0 ? (
              <div style={{ textAlign: 'center', padding: '30px', color: 'var(--text-muted)', fontSize: '12.5px' }}>
                Keine Konfigurationsdateien gefunden.
              </div>
            ) : (
              Object.entries(groupedFiles).map(([category, files]) => {
                const isExpanded = filterQuery.trim() ? true : !!expandedCategories[category];
                return (
                  <div key={category} style={{ marginBottom: '8px' }}>
                    <button
                      type="button"
                      className="config-category-header"
                      onClick={() => toggleCategory(category)}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <Folder size={12} style={{ color: 'var(--color-primary)' }} />
                        <span>{category}</span>
                        {ownerHint(owners, `config/${category}/x`, category) && <span className="config-owner inline">{ownerHint(owners, `config/${category}/x`, category)}</span>}
                        <span style={{ fontSize: '10px', opacity: 0.6, fontWeight: 500 }}>({files.length})</span>
                      </div>
                      <ChevronDown
                        size={13}
                        style={{
                          transform: isExpanded ? 'rotate(0deg)' : 'rotate(-90deg)',
                          transition: 'transform 0.2s ease',
                          opacity: 0.7
                        }}
                      />
                    </button>

                    {isExpanded && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', marginTop: '2px', paddingLeft: '4px' }}>
                        {files.map(file => {
                          const isSelected = selectedFile?.path === file.path;
                          return (
                            <button
                              key={file.path}
                              type="button"
                              className={`config-file-item ${isSelected ? 'selected' : ''}`}
                              onClick={() => loadFile(file)}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                                {ownerIcon(ownerInfo, file.path) && !file.path.slice(7).includes('/')
                                  ? <img src={ownerIcon(ownerInfo, file.path)} alt="" className="config-mod-icon" draggable={false} />
                                  : <FileText
                                  size={14}
                                  className="config-file-icon"
                                  style={{ color: isSelected ? 'var(--color-primary)' : '#94a3b8', flexShrink: 0, transition: 'color 0.15s ease' }}
                                />}
                                <span className="config-file-label">
                                  <span className="config-file-name">{file.name}</span>
                                  {!file.path.slice(7).includes('/') && ownerHint(owners, file.path, "") && <span className="config-owner">{ownerHint(owners, file.path, "")}</span>}
                                </span>
                              </div>
                              {isSelected && <ChevronRight size={14} style={{ flexShrink: 0 }} />}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Rechte Spalte: Editor */}
        <div
          style={{
            background: 'var(--bg-card)',
            borderRadius: '18px',
            border: '1px solid var(--border-card)',
            display: 'flex',
            flexDirection: 'column',
            height: '100%',
            minHeight: 0,
            overflow: 'hidden'
          }}
        >
          {/* Editor-Header (bleibt fix oben) */}
          <div
            className="cfg-editor-head"
            style={{
              padding: '12px 18px',
              borderBottom: '1px solid var(--border-card)',
              background: 'var(--bg-well)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexShrink: 0
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <FileCode size={18} style={{ color: 'var(--color-primary)' }} />
              <div>
                <span style={{ fontWeight: 700, fontSize: '14px', color: 'var(--text-main)', fontFamily: 'monospace' }}>
                  {selectedFile ? selectedFile.path : 'Keine Datei ausgewählt'}
                </span>
                {hasUnsavedChanges && (
                  <span
                    style={{
                      marginLeft: '10px',
                      fontSize: '11px',
                      fontWeight: 700,
                      color: '#d97706',
                      background: 'rgba(245, 158, 11, 0.18)',
                      padding: '2px 8px',
                      borderRadius: '999px'
                    }}
                  >
                    Ungespeichert
                  </span>
                )}
              </div>
            </div>

            {/* Modus-Umschalter & Speicher-Button */}
            <div className="cfg-editor-actions" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              {/* Umschalter: Visuell / Quelltext */}
              <div
                style={{
                  display: 'flex',
                  background: 'var(--bg-well)',
                  borderRadius: '10px',
                  padding: '3px',
                  gap: '2px',
                  border: '1px solid var(--border-card)'
                }}
              >
                <button
                  type="button"
                  onClick={() => setEditorMode('visual')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: '4px 10px',
                    borderRadius: '8px',
                    border: 'none',
                    fontSize: '12px',
                    fontWeight: editorMode === 'visual' ? 700 : 500,
                    background: editorMode === 'visual' ? 'var(--bg-card)' : 'transparent',
                    color: editorMode === 'visual' ? 'var(--text-main)' : 'var(--text-muted)',
                    cursor: 'pointer',
                    boxShadow: editorMode === 'visual' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none'
                  }}
                >
                  <Sliders size={12} />
                  <span>Visuell</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditorMode('code')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: '4px 10px',
                    borderRadius: '8px',
                    border: 'none',
                    fontSize: '12px',
                    fontWeight: editorMode === 'code' ? 700 : 500,
                    background: editorMode === 'code' ? 'var(--bg-card)' : 'transparent',
                    color: editorMode === 'code' ? 'var(--text-main)' : 'var(--text-muted)',
                    cursor: 'pointer',
                    boxShadow: editorMode === 'code' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none'
                  }}
                >
                  <Code size={12} />
                  <span>Quelltext</span>
                </button>
              </div>

              {selectedFile && selectedFile.path !== 'server.properties' && (
                <button type="button" className="btn-secondary sfx-btn sfx-danger" onClick={handleDelete} disabled={isDeleting || isSaving || isLoadingFile} title="Datei löschen" aria-label="Datei löschen">
                  {isDeleting ? <RefreshCw size={13} className="spin" /> : <Trash2 size={13} />}
                </button>
              )}

              {/* Speichern Button */}
              <button
                type="button"
                className="btn-primary"
                onClick={handleSave}
                disabled={isSaving || !hasUnsavedChanges || !selectedFile}
                style={{
                  padding: '7px 18px',
                  fontSize: '12.5px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  background: saveSuccess ? '#10b981' : undefined
                }}
              >
                {isSaving ? (
                  <RefreshCw size={13} className="spin" />
                ) : saveSuccess ? (
                  <Check size={13} />
                ) : (
                  <Save size={13} />
                )}
                <span>{isSaving ? 'Speichern...' : saveSuccess ? 'Gespeichert!' : 'Speichern'}</span>
              </button>
            </div>
          </div>

          {/* Editor-Inhalt */}
          <div style={{ flex: 1, overflowY: 'auto', position: 'relative' }}>
            {isLoadingFile ? (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: 'var(--text-muted)' }}>
                <RefreshCw size={24} className="spin" />
              </div>
            ) : !selectedFile ? (
              <div style={{ textAlign: 'center', padding: '60px', color: 'var(--text-muted)' }}>
                Wähle links eine Datei aus, um Einstellungen visuell zu bearbeiten.
              </div>
            ) : editorMode === 'code' ? (
              /* Quelltext-Editor */
              <textarea
                value={fileContent}
                onChange={(e) => setFileContent(e.target.value)}
                spellCheck={false}
                style={{
                  width: '100%',
                  height: '100%',
                  minHeight: '100%',
                  boxSizing: 'border-box',
                  padding: '16px',
                  border: 'none',
                  outline: 'none',
                  fontFamily: 'Consolas, "Fira Code", Monaco, monospace',
                  fontSize: '13px',
                  lineHeight: '1.6',
                  color: 'var(--text-main)',
                  background: 'var(--bg-input)',
                  resize: 'none'
                }}
              />
            ) : (
              <ConfigVisualEditor
                fileName={selectedFile.name}
                content={fileContent}
                onChange={setFileContent}
                focus={aiFocus && aiFocus.file === selectedFile.path ? aiFocus : null}
                onDismissFocus={() => setAiFocus(null)}
                onSwitchToCode={() => setEditorMode('code')}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

