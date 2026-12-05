import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  FileText, Folder, RefreshCw, Save, Search, Check, AlertCircle,
  Sliders, Code, ChevronRight, ChevronDown, FileCode, SlidersHorizontal, ArrowLeft, Trash2, Plus, X, Sparkles
} from 'lucide-react';
import { useConfigFocus } from '../utils/configFocus';
import { ownerHint, ownerIcon } from '../utils/configOwner';
import { appConfirm, appAlert } from '../utils/appDialog';
import ConfigVisualEditor from './common/ConfigVisualEditor';
import ConfigCleanupDialog from './common/ConfigCleanupDialog';
import { ConfigShareToggles, useConfigShareStatus } from './admin/ConfigSyncCard';
import { CircleCheck, CircleDashed, Circle, Share2, Repeat, Repeat1 } from 'lucide-react';
import { BrushCleaning } from 'lucide-react';

// target 'test': Configs der Testinstanz (Server-Admin). Ohne Angabe: Configs des Spielers.
export default function LocalConfigEditor({ target, ownerKey } = {}) {
  const [configFiles, setConfigFiles] = useState([]);
  const [isLoadingList, setIsLoadingList] = useState(false);
  const [filterQuery, setFilterQuery] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);

  // Editor-State
  const [fileContent, setFileContent] = useState('');
  const [initialContent, setInitialContent] = useState('');
  const [isLoadingFile, setIsLoadingFile] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [editorMode, setEditorMode] = useState('visual'); // 'visual' | 'code'
  const [expandedCategories, setExpandedCategories] = useState({});
  // Bei schmalem Fenster wird entweder die Dateiliste oder der Editor gezeigt
  const [mobileView, setMobileView] = useState('list');
  const [cleaning, setCleaning] = useState(false);
  // Modpack: was geteilt wird, steht direkt in der Dateiliste
  const shareStatus = useConfigShareStatus(target === 'test', configFiles.length);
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

  // Lädt die Liste aller lokalen Config-Dateien
  // Zu welcher Mod eine Config gehört (dauert beim ersten Mal einige Sekunden, kommt nach der Liste)
  const [ownerInfo, setOwnerInfo] = useState(null);
  const owners = ownerInfo?.owners || {};
  const [ownersState, setOwnersState] = useState(''); // '' | 'loading' | Fehlertext
  const ownersLoaded = useRef('');
  useEffect(() => {
    const stamp = configFiles.map(f => f.path).join('|');
    if (!configFiles.length || !window.electronAPI?.getConfigOwners || ownersLoaded.current === stamp) return undefined;
    ownersLoaded.current = stamp;
    let cancelled = false;
    setOwnersState('loading');
    window.electronAPI.getConfigOwners(target).then(res => {
      if (cancelled) return;
      if (res?.success) { setOwnerInfo(res); setOwnersState(''); }
      else setOwnersState(res?.error || 'Zuordnung fehlgeschlagen');
    }).catch(err => { if (!cancelled) setOwnersState(err?.message || 'Zuordnung fehlgeschlagen'); });
    return () => { cancelled = true; if (ownersLoaded.current === stamp) ownersLoaded.current = ''; };
  }, [configFiles, target]);

  const loadFileList = async (keepSelection = true) => {
    if (!window.electronAPI?.getLocalConfigFiles) return;
    setIsLoadingList(true);
    try {
      const res = await window.electronAPI.getLocalConfigFiles(target);
      const files = (res && res.success && Array.isArray(res.files)) ? res.files : [];
      setConfigFiles(files);

      // Kategorien bleiben eingeklappt, der Nutzer öffnet sie selbst (Aufklappen bleibt beim Neuladen erhalten)

      // Falls noch keine Datei ausgewählt ist, bevorzugt iris.properties oder options.txt wählen
      if (files.length > 0 && focusOpened.current) {
        // Der KI-Assistent hat schon eine Datei geöffnet, nichts anderes vorauswählen
        const shown = files.find(f => f.path === focusOpened.current);
        if (shown?.category) setExpandedCategories(prev => ({ ...prev, [shown.category]: true }));
      } else if ((!selectedFile || !keepSelection) && files.length > 0) {
        const preferred = files.find(f => f.name === 'iris.properties') ||
                          files.find(f => f.name === 'options.txt') ||
                          files[0];
        if (preferred) {
          loadFile(preferred, { auto: true });
        }
      } else if (selectedFile && keepSelection) {
        // Prüfen, ob ausgewählte Datei noch existiert
        const stillExists = files.find(f => f.path === selectedFile.path);
        if (stillExists) {
          setSelectedFile(stillExists);
        }
      }
    } catch (err) {
      console.error('Fehler beim Laden lokaler Configs:', err);
    } finally {
      setIsLoadingList(false);
    }
  };

  useEffect(() => {
    loadFileList(false);
  }, []);

  // KI-Assistent: Datei im grafischen Editor öffnen und das Feld hervorheben (geändert wird nichts)
  useConfigFocus(async (focus) => {
    focusOpened.current = focus.file;
    setEditorMode('visual');
    setMobileView('editor');
    const known = configFiles.find(f => f.path === focus.file);
    if (known?.category) setExpandedCategories(prev => ({ ...prev, [known.category]: true }));
    setAiFocus({ file: focus.file, id: focus.id, value: focus.value, reason: focus.reason, seq: focus.seq });
    if (selectedFile?.path !== focus.file) {
      await loadFile(known || { name: focus.file.split('/').pop(), path: focus.file }, { keepFocus: true });
    }
  }, (focus) => (focus.target === 'test') === (target === 'test') && (!focus.ownerKey || !ownerKey || focus.ownerKey === ownerKey));


  // Tastenkombination Strg+S / Cmd+S zum Speichern
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (hasUnsavedChanges && !isSaving && selectedFile) {
          handleSave();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [hasUnsavedChanges, isSaving, selectedFile, fileContent]);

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

    // Nur wenn der Nutzer die Datei selbst anklickt, geht ihre Kategorie auf (die automatische Vorauswahl lässt alles zu)
    if (file.category && !options.auto) {
      setExpandedCategories(prev => ({ ...prev, [file.category]: true }));
    }

    if (!options.keepFocus && !options.auto) setAiFocus(null);
    setSelectedFile(file);
    setIsLoadingFile(true);
    setSaveSuccess(false);
    try {
      const res = await window.electronAPI.readLocalConfigFile(file.path, target);
      if (res && res.success) {
        setFileContent(res.content || '');
        setInitialContent(res.content || '');
      } else {
        throw new Error(res?.error || 'Datei konnte nicht gelesen werden');
      }
    } catch (err) {
      console.error('Fehler beim Laden der Datei:', err);
      setFileContent(`# Fehler beim Laden der Datei:\n# ${err.message}`);
      setInitialContent('');
    } finally {
      setIsLoadingFile(false);
    }
  };

  // Speichert den Inhalt in die lokale Datei
  const handleSave = async () => {
    if (!selectedFile || !window.electronAPI?.saveLocalConfigFile) return;
    setIsSaving(true);
    setSaveSuccess(false);
    try {
      const res = await window.electronAPI.saveLocalConfigFile(selectedFile.path, fileContent, target);
      if (res && res.success) {
        setInitialContent(fileContent);
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 3500);
      } else {
        throw new Error(res?.error || 'Speichern fehlgeschlagen');
      }
    } catch (err) {
      console.error('Fehler beim Speichern:', err);
      appAlert(`Fehler beim Speichern: ${err.message}`, { warning: true });
    } finally {
      setIsSaving(false);
    }
  };

  // Config löschen (kommt in den Papierkorb). Die Mod legt sie beim nächsten Start neu an, wenn sie sie braucht.
  const handleDelete = async () => {
    if (!selectedFile || !window.electronAPI?.deleteLocalConfigFile) return;
    const ok = await appConfirm(`"${selectedFile.path}" löschen? Die Datei kommt in den Papierkorb (zu sehen unter „Dateien“). Ist die Mod noch installiert, legt sie die Config beim nächsten Start mit Standardwerten neu an.`, {
      title: 'Config löschen?',
      confirmLabel: 'Löschen',
      cancelLabel: 'Abbrechen',
      danger: true
    });
    if (!ok) return;
    const res = await window.electronAPI.deleteLocalConfigFile(selectedFile.path, target);
    if (!res?.success) {
      appAlert(res?.error || 'Die Datei konnte nicht gelöscht werden.', { warning: true });
      return;
    }
    setConfigFiles(prev => prev.filter(f => f.path !== selectedFile.path));
    setSelectedFile(null);
    setFileContent('');
    setInitialContent('');
    setMobileView('list');
    loadFileList(true);
  };

  // Gefilterte Dateien nach Suchbegriff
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
      const cat = file.category || 'Allgemeine Mod-Configs';
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(file);
    }
    return groups;
  }, [filteredFiles]);


  return (
    <div className="lce-wrap">
    <div className="lce-grid" data-view={mobileView}>
      {/* Linke Spalte: Dateiliste */}
      <div
        className="lce-list"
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
            onClick={() => loadFileList(true)}
            disabled={isLoadingList}
            title="Dateiliste neu laden"
            style={{ padding: '7px 10px' }}
          >
            <RefreshCw size={13} className={isLoadingList ? 'spin' : ''} />
          </button>
        </div>

        {window.electronAPI?.scanOrphanConfigs && (
          <div style={{ padding: '8px 12px 0', flexShrink: 0 }}>
            <button type="button" className="btn-secondary" onClick={() => setCleaning(true)} style={{ width: '100%', justifyContent: 'center', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', padding: '6px 10px' }}>
              <BrushCleaning size={13} />
              <span>Aufräumen</span>
            </button>
          </div>
        )}
        {ownersState && (
          <div className="config-owner-status" title={ownersState === 'loading' ? undefined : ownersState} style={{ padding: '0 12px' }}>
            {ownersState === 'loading' ? <RefreshCw size={11} className="spin" /> : <AlertCircle size={11} />}
            <span>{ownersState === 'loading' ? 'Mods werden zugeordnet …' : 'Mods konnten nicht zugeordnet werden'}</span>
          </div>
        )}
        {cleaning && (
          <ConfigCleanupDialog
            scan={() => window.electronAPI.scanOrphanConfigs(target)}
            remove={(items) => window.electronAPI.deleteOrphanConfigs(items.map(i => i.name), target)}
            deleteHint="Gelöschtes kommt in den Papierkorb, zu sehen unter „Dateien“."
            onClose={() => setCleaning(false)}
            onDone={() => { setSelectedFile(null); setFileContent(''); setInitialContent(''); setMobileView('list'); loadFileList(false); }}
          />
        )}

        {/* Dateibaum (separat scrollbar) */}
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '8px' }}>
          {isLoadingList ? (
            <div style={{ textAlign: 'center', padding: '30px', color: 'var(--text-muted)', fontSize: '13px' }}>
              Lade lokale Config-Dateien...
            </div>
          ) : Object.keys(groupedFiles).length === 0 ? (
            <div style={{ textAlign: 'center', padding: '30px', color: 'var(--text-muted)', fontSize: '12.5px' }}>
              {target === 'test'
                ? 'Noch keine Configs in der Testinstanz. Starte „Lokal testen“ unter „Testen & Veröffentlichen“ einmal, damit die Mods ihre Configs anlegen.'
                : 'Keine Konfigurationsdateien gefunden.'}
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
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0, overflow: 'hidden' }}>
                      <Folder size={13} style={{ color: 'var(--color-primary)', flexShrink: 0 }} />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{category}</span>
                      {ownerHint(owners, `config/${category}/x`, category) && <span className="config-owner inline">{ownerHint(owners, `config/${category}/x`, category)}</span>}
                      <span style={{ fontSize: '10.5px', opacity: 0.6, fontWeight: 500, flexShrink: 0 }}>({files.length})</span>
                    </div>
                    {shareStatus && <FolderShareMark states={files.map(f => shareStatus(f.path)).filter(Boolean)} />}
                    <ChevronDown
                      size={13}
                      style={{
                        transform: isExpanded ? 'rotate(0deg)' : 'rotate(-90deg)',
                        transition: 'transform 0.2s ease',
                        opacity: 0.7,
                        flexShrink: 0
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
                            onClick={() => { loadFile(file); setMobileView('editor'); }}
                            title={file.path}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                              {ownerIcon(ownerInfo, file.path) && !file.path.slice(7).includes('/')
                                ? <img src={ownerIcon(ownerInfo, file.path)} alt="" className="config-mod-icon" draggable={false} />
                                : <FileText
                                size={14}
                                className="config-file-icon"
                                style={{
                                  color: isSelected ? 'var(--color-primary)' : '#94a3b8',
                                  flexShrink: 0,
                                  transition: 'color 0.15s ease'
                                }}
                              />}
                              <span className="config-file-label">
                                <span className="config-file-name">{file.name}</span>
                                {!file.path.slice(7).includes('/') && ownerHint(owners, file.path, "") && <span className="config-owner">{ownerHint(owners, file.path, "")}</span>}
                              </span>
                            </div>
                            {shareStatus && <FileShareMark state={shareStatus(file.path)} />}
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
        className="lce-editor"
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
          style={{
            padding: '12px 18px',
            borderBottom: '1px solid var(--border-card)',
            background: 'var(--bg-well)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '10px',
            flexShrink: 0
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
            <button type="button" className="btn-secondary lce-back" onClick={() => setMobileView('list')} title="Zurück zur Dateiliste" style={{ padding: '5px 10px', fontSize: '12px', gap: '5px' }}>
              <ArrowLeft size={13} />
              <span>Dateien</span>
            </button>
            <FileCode size={18} style={{ color: 'var(--color-primary)', flexShrink: 0 }} />
            <div style={{ minWidth: 0, display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span
                style={{
                  fontWeight: 700,
                  fontSize: '13.5px',
                  color: 'var(--text-main)',
                  fontFamily: 'monospace',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap'
                }}
                title={selectedFile ? selectedFile.path : ''}
              >
                {selectedFile ? selectedFile.path : 'Keine Datei ausgewählt'}
              </span>
              {hasUnsavedChanges && (
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: 700,
                    color: '#d97706',
                    background: 'rgba(245, 158, 11, 0.18)',
                    padding: '2px 8px',
                    borderRadius: '999px',
                    flexShrink: 0
                  }}
                >
                  Ungespeichert
                </span>
              )}
            </div>
          </div>

          {/* Modus-Umschalter & Speicher-Button */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            {/* Modpack: diese Datei teilen / immer überschreiben, während man sieht, was drinsteht */}
            {target === 'test' && selectedFile && <ConfigShareToggles key={selectedFile.path} path={selectedFile.path} />}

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

            {/* Löschen */}
            <button
              type="button"
              className="btn-secondary"
              onClick={handleDelete}
              disabled={!selectedFile || !window.electronAPI?.deleteLocalConfigFile}
              title="Config löschen"
              aria-label="Config löschen"
              style={{ padding: '7px 10px', color: '#dc2626' }}
            >
              <Trash2 size={13} />
            </button>

            {/* Speichern Button */}
            <button
              type="button"
              className="btn-primary"
              onClick={handleSave}
              disabled={isSaving || !hasUnsavedChanges || !selectedFile}
              title="Speichern (Strg + S)"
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
        <div style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', position: 'relative' }}>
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

// Zeichen in der Dateiliste: grün = wird geteilt, orange = wird immer überschrieben, grauer Kreis = nicht geteilt
function FileShareMark({ state }) {
  if (!state) return null;
  const [Icon, color, label] = state.forced
    ? [Repeat, '#f59e0b', 'Wird geteilt und bei jedem Start überschrieben']
    : state.once ? [Repeat1, '#38bdf8', 'Wird beim nächsten Hochladen einmalig überschrieben']
    : state.shared ? [Share2, '#10b981', 'Wird geteilt'] : [Circle, 'var(--text-muted)', 'Wird nicht geteilt'];
  return (
    <span className="lce-share-mark" style={{ color, opacity: state.shared ? 1 : 0.45 }} title={label} aria-label={label}>
      <Icon size={13} />
    </span>
  );
}

// Ordner: Haken = alles geteilt, gestrichelt mit Zahl = nur ein Teil, grauer Kreis = nichts
function FolderShareMark({ states }) {
  if (!states.length) return null;
  const shared = states.filter(s => s.shared).length;
  const forced = states.filter(s => s.forced).length;
  const all = shared === states.length;
  const [Icon, color, label] = all
    ? [CircleCheck, '#10b981', `Alle ${states.length} werden geteilt`]
    : shared ? [CircleDashed, '#f59e0b', `${shared} von ${states.length} werden geteilt`] : [Circle, 'var(--text-muted)', 'Nichts davon wird geteilt'];
  return (
    <span className="lce-share-mark folder" style={{ color, opacity: shared ? 1 : 0.5 }} title={forced ? `${label}, ${forced} davon immer überschrieben` : label} aria-label={label}>
      {forced > 0 && <Repeat size={12} style={{ color: '#f59e0b' }} />}
      {!all && shared > 0 && <span>{shared}/{states.length}</span>}
      <Icon size={14} />
    </span>
  );
}
