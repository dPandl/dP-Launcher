import React, { useState, useEffect, useMemo, useRef } from 'react';
import { FolderOpen, Trash2, ToggleLeft, ToggleRight, RefreshCw, Package, Sparkles, Palette, ShoppingBag, FolderArchive, Search, ArrowUpDown, Sliders, Box, Layers, Globe, ArrowUpCircle, Lock, RotateCcw, FilePlus } from 'lucide-react';
import { appConfirm, appAlert, showDialog } from '../utils/appDialog';
import { shortVersion } from '../utils/version.js';
import { confirmModReplace } from '../utils/confirmModReplace.js';
import ModrinthStoreView from './ModrinthStoreView';
import LocalConfigEditor from './LocalConfigEditor';
import LocalFileExplorer from './LocalFileExplorer';
import { FolderTree } from 'lucide-react';
import ControlsView from './ControlsView';
import { Keyboard } from 'lucide-react';
import Dropdown from './common/Dropdown';
import { useConfigFocus } from '../utils/configFocus';

const STORAGE_KEY_SORT = 'dp_launcher_installed_sort';

function getStoredSort() {
  try {
    return localStorage.getItem(STORAGE_KEY_SORT) || 'name-asc';
  } catch {
    return 'name-asc';
  }
}

const FILE_TABS = [
  { id: 'mods', label: 'Mods', icon: Box },
  { id: 'resourcepacks', label: 'Resourcepacks', icon: Layers },
  { id: 'shaderpacks', label: 'Shaderpacks', icon: Sparkles },
  { id: 'configs', label: 'Configs', icon: Sliders },
  { id: 'controls', label: 'Steuerung', icon: Keyboard },
  { id: 'files', label: 'Dateien', icon: FolderTree }
];

export default function ModsManagerView({ manifest, settings, initialInstanceId = null, initialTab = 'installed' }) {
  const servers = Array.isArray(settings?.servers) ? settings.servers : [];
  const instances = Array.isArray(settings?.instances) ? settings.instances : [];

  // Welche Instanz oder welchen Server diese Seite bearbeitet: "server:<id>" oder "instance:<id>"
  const [targetKey, setTargetKey] = useState(() => (
    initialInstanceId && instances.some(i => i.id === initialInstanceId)
      ? `instance:${initialInstanceId}`
      : `server:${settings?.activeServerId || ''}`
  ));
  // Bereit erst, wenn der Hauptprozess genau dieses Ziel bearbeitet
  const [readyKey, setReadyKey] = useState(null);
  const targetReady = !window.electronAPI || readyKey === targetKey;
  const targetInstance = targetKey.startsWith('instance:') ? instances.find(i => i.id === targetKey.slice(9)) : null;

  // Beim Verlassen der Seite wieder den aktiven Server bearbeiten, damit Abgleich und Start nicht verwechselt werden
  useEffect(() => () => { window.electronAPI?.setModsTarget?.(null); }, []);

  useEffect(() => {
    if (!window.electronAPI?.setModsTarget) return undefined;
    let cancelled = false;
    setReadyKey(null);
    (async () => {
      if (targetKey.startsWith('instance:')) {
        await window.electronAPI.setModsTarget({ kind: 'instance', id: targetKey.slice(9) });
      } else {
        await window.electronAPI.setModsTarget(null);
        const serverId = targetKey.slice(7);
        if (serverId && serverId !== settings?.activeServerId) await window.electronAPI.setActiveServer(serverId);
      }
      if (!cancelled) setReadyKey(targetKey);
    })();
    return () => { cancelled = true; };
  }, [targetKey]);

  // Gelöschte Instanz: zurück zum aktiven Server
  useEffect(() => {
    if (targetKey.startsWith('instance:') && !targetInstance) setTargetKey(`server:${settings?.activeServerId || ''}`);
  }, [targetInstance, targetKey, settings?.activeServerId]);

  // Für den Store: eine Instanz hat keine Modliste, nur Version und Loader
  const storeManifest = targetInstance
    ? { gameVersion: targetInstance.gameVersion, loader: targetInstance.loader === 'vanilla' ? 'fabric' : targetInstance.loader, mods: [], serverName: targetInstance.name }
    : manifest;
  // Pflicht-Mods des Servers (vom Admin markiert): bleiben immer aktiv, der Launcher holt sie beim Start zurück
  const requiredFiles = useMemo(() => new Set(
    targetInstance ? [] : (manifest?.mods || [])
      .filter(m => m.required && !m.disabled && m.side !== 'server')
      .map(m => m.filename || `${m.slug}.jar`)
  ), [manifest, targetInstance]);
  const [mainTab, setMainTab] = useState(initialTab); // 'installed' | 'store'
  const [category, setCategory] = useState('mods'); // 'mods' | 'shaderpacks' | 'resourcepacks' | 'configs'
  // KI-Assistent zeigt eine eigene Config: Installiert > Configs
  useConfigFocus((focus) => { if (focus.ownerKey) setTargetKey(focus.ownerKey); setMainTab('installed'); setCategory('configs'); }, (focus) => focus.target === 'player');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [updates, setUpdates] = useState({}); // filename -> { currentVersion, latestVersion, latestVersionId }
  const [updatingFile, setUpdatingFile] = useState(null);
  // Ob die Update-Suche für die aktuelle Liste fertig ist; erst dann darf "Nur Updates" mangels Updates ausgehen
  const [updatesChecked, setUpdatesChecked] = useState(false);
  const [onlyUpdates, setOnlyUpdates] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState(getStoredSort); // 'name-asc' | 'name-desc' | 'date-desc' | 'date-asc'
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'active' | 'disabled'

  const handleSortChange = (newSort) => {
    setSortBy(newSort);
    try {
      localStorage.setItem(STORAGE_KEY_SORT, newSort);
    } catch {}
  };

  const loadItems = async (cat = category) => {
    if (cat === 'configs' || cat === 'controls' || cat === 'files') return;
    setLoading(true);
    if (window.electronAPI) {
      try {
        const list = await window.electronAPI.getInstalledItems(cat);
        setItems(list || []);
      } catch (err) {
        console.error('Fehler beim Laden installierter Dateien:', err);
      }
    }
    setLoading(false);
  };

  useEffect(() => {
    if (targetReady && mainTab === 'installed' && category !== 'configs' && category !== 'controls' && category !== 'files') {
      loadItems(category);
    }
  }, [category, mainTab, targetReady, targetKey]);

  // Nach Updates suchen, sobald die Liste da ist (Datei-Hash bei Modrinth nachschlagen)
  // Andere Kategorie oder anderes Ziel: alte Update-Infos gelten nicht mehr
  useEffect(() => { setUpdates({}); }, [category, targetKey]);

  // Bis das neue Ergebnis da ist, bleiben die alten Infos stehen, sonst geht "Nur Updates"
  // nach jedem Neuladen (Update, Zurück aus der Detailseite) aus.
  useEffect(() => {
    setUpdatesChecked(false);
    if (mainTab !== 'installed' || category === 'configs' || category === 'controls' || category === 'files' || items.length === 0 || !window.electronAPI?.checkItemUpdates) return undefined;
    let cancelled = false;
    window.electronAPI.checkItemUpdates({ category, gameVersion: storeManifest?.gameVersion || '', loader: storeManifest?.loader || '' })
      .then(res => { if (!cancelled && res?.success) { setUpdates(res.updates || {}); setUpdatesChecked(true); } })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [items, category, mainTab]);

  const handleToggle = async (filename) => {
    if (window.electronAPI) {
      const res = await window.electronAPI.toggleMod(filename);
      if (res.success) {
        loadItems(category);
      }
    }
  };

  // Zuletzt eingespielte Updates (alte Dateien sind gesichert und lassen sich zurückholen)
  const [lastUpdates, setLastUpdates] = useState([]);
  const refreshLastUpdates = async () => {
    const res = await window.electronAPI?.getLastUpdates?.().catch(() => null);
    setLastUpdates(res?.success ? res.entries : []);
  };
  useEffect(() => { if (targetReady) refreshLastUpdates(); }, [targetReady, targetKey]);

  const itemName = (filename) => items.find(item => item.filename === filename)?.name || filename;

  const handleUpdate = async (filename) => {
    const info = updates[filename];
    if (!info || !window.electronAPI?.applyItemUpdate) return;
    setUpdatingFile(filename);
    try {
      const res = await window.electronAPI.applyItemUpdate({ category, filename, versionId: info.latestVersionId, name: itemName(filename), fromVersion: info.currentVersion });
      if (res?.success) loadItems(category);
      else appAlert(res?.error || 'Das Update ist fehlgeschlagen.', { warning: true });
    } finally {
      setUpdatingFile(null);
      refreshLastUpdates();
    }
  };

  // Alle gefundenen Updates der Kategorie nacheinander; beginnt eine neue Rückgängig-Liste
  const handleUpdateAll = async () => {
    const files = Object.keys(updates).filter(filename => items.some(item => item.filename === filename));
    if (files.length === 0 || !window.electronAPI?.applyItemUpdate) return;
    const sure = await showDialog({
      title: `${files.length} ${files.length === 1 ? 'Update' : 'Updates'} einspielen?`,
      message: 'Die alten Dateien werden gesichert. Läuft danach etwas nicht, kannst du mit „Letzte Updates zurücksetzen" alles wiederherstellen.',
      items: files.map(filename => ({ title: itemName(filename), text: `${shortVersion(updates[filename].currentVersion) || '?'} → ${shortVersion(updates[filename].latestVersion)}` })),
      confirmLabel: 'Alle aktualisieren',
      cancelLabel: 'Abbrechen',
      icon: 'question'
    });
    if (sure !== true) return;
    const failed = [];
    let first = true;
    for (const filename of files) {
      setUpdatingFile(filename);
      try {
        const info = updates[filename];
        const res = await window.electronAPI.applyItemUpdate({ category, filename, versionId: info.latestVersionId, batch: first ? 'new' : 'append', name: itemName(filename), fromVersion: info.currentVersion });
        if (res?.success) first = false;
        else failed.push({ title: itemName(filename), text: res?.error || 'fehlgeschlagen' });
      } catch (err) {
        failed.push({ title: itemName(filename), text: err.message });
      }
    }
    setUpdatingFile(null);
    loadItems(category);
    refreshLastUpdates();
    if (failed.length) appAlert(`${files.length - failed.length} von ${files.length} Updates eingespielt.`, { title: 'Nicht alles hat geklappt', warning: true, items: failed });
  };

  const handleRevertUpdates = async () => {
    if (lastUpdates.length === 0) return;
    const sure = await showDialog({
      title: 'Letzte Updates zurücksetzen?',
      message: 'Diese Dateien kommen wieder in der Version zurück, die vor dem Update installiert war:',
      items: lastUpdates.map(entry => ({ title: entry.name, text: `${shortVersion(entry.toVersion) || 'neu'} → zurück auf ${shortVersion(entry.fromVersion) || 'vorherige Version'}` })),
      confirmLabel: 'Zurücksetzen',
      cancelLabel: 'Abbrechen',
      icon: 'question'
    });
    if (sure !== true) return;
    const res = await window.electronAPI.revertLastUpdates();
    loadItems(category);
    refreshLastUpdates();
    if (!res?.success) {
      appAlert(`${res?.restored?.length || 0} Dateien zurückgesetzt.`, { title: 'Nicht alles ließ sich zurücksetzen', warning: true, items: (res?.failed || []).map(text => ({ title: 'Fehler', text })) });
    }
  };

  const handleDelete = async (filename) => {
    const sure = await appConfirm(`Möchtest du "${filename}" wirklich löschen?`, {
      title: 'Datei löschen?',
      confirmLabel: 'Löschen',
      cancelLabel: 'Abbrechen',
      danger: true
    });
    if (!sure) return;
    if (window.electronAPI) {
      const res = await window.electronAPI.deleteItem(category, filename);
      if (res.success) {
        loadItems(category);
      } else if (res.error) {
        appAlert(res.error, { warning: true });
      }
    }
  };

  const handleOpenFolder = () => {
    if (window.electronAPI) {
      window.electronAPI.openGameDir(category === 'configs' ? 'config' : category);
    }
  };

  // Eigene Mods (.jar): in Instanzen einfach abgelegt (dieselbe Mod wird nach Rückfrage ersetzt), bei Servern als Mod nur für diesen Spieler eingetragen
  const [addingMods, setAddingMods] = useState(false);
  const [checkingDeps, setCheckingDeps] = useState(false);
  const targetServerId = targetKey.startsWith('server:') ? targetKey.slice(7) : '';
  const canAddMods = category === 'mods' && Boolean(targetInstance || targetServerId);
  const isVanilla = targetInstance ? targetInstance.loader === 'vanilla' : manifest?.loader === 'vanilla';

  // Ohne den neuen Hauptprozess wird nichts kopiert, sonst löscht der nächste Abgleich die Datei wieder
  const handleAddServerMods = async (serverId) => {
    const api = window.electronAPI;
    const ready = await api.addLocalUserMods?.({ probe: true }).catch(() => null);
    if (!ready?.success) { appAlert('Bitte Launcher neu starten. Danach kannst du eigene Mods hinzufügen.', { warning: true }); return; }
    const picked = await api.localFilesPick({ jarOnly: true });
    if (!picked?.success) { appAlert(picked?.error || 'Die Dateien konnten nicht gewählt werden.', { warning: true }); return; }
    let res = null;
    if (picked.names.length) {
      res = await api.addLocalUserMods({ serverId });
      if (res?.success && res.needsConfirm) {
        const sure = await appConfirm(`Diese Mods sind schon installiert: ${res.needsConfirm.join(', ')}. Die alte Fassung wird ersetzt. Deaktivierte Mods werden dabei wieder aktiv.`, { title: 'Ersetzen?', confirmLabel: 'Ersetzen', cancelLabel: 'Abbrechen', danger: true });
        res = sure ? await api.addLocalUserMods({ serverId, replace: true }) : null;
        if (!sure && !picked.errors?.length) return;
      }
      if (res && !res.success) { appAlert(res.error || 'Die Mods konnten nicht hinzugefügt werden.', { warning: true }); return; }
      await loadItems('mods');
    }
    const added = res?.added || [];
    const problems = [
      ...[...(picked.errors || []), ...(res?.errors || [])].map(e => ({ title: e.filename, text: `Nicht hinzugefügt: ${e.error}` })),
      ...(res?.missing || []).map(item => ({ title: `${item.name} fehlt`, text: `Gebraucht von ${item.requiredBy.join(', ')}. ${item.reason}` })),
      ...(res?.conflicts || []).map(text => ({ title: 'Passt nicht zusammen', text }))
    ];
    if (!added.length && !problems.length) return;
    const lines = [
      added.length ? `Hinzugefügt: ${added.join(', ')}` : 'Es wurde nichts hinzugefügt',
      res?.installed?.length ? `Mitinstalliert: ${res.installed.join(', ')}` : '',
      res?.serverMods?.length ? `Nur bei dir installiert: ${res.serverMods.join(', ')}. Braucht der Server die Mod auch, muss sie dort ebenfalls installiert sein` : ''
    ];
    appAlert(`${lines.filter(Boolean).join('. ')}.`, {
      title: problems.length ? (added.length ? 'Nicht alles hat geklappt' : 'Nicht hinzugefügt') : 'Mods hinzugefügt',
      warning: problems.length > 0,
      items: problems.length ? problems : null
    });
  };

  const handleAddMods = async () => {
    if (addingMods || !targetReady || !window.electronAPI?.localFilesPick) return;
    setAddingMods(true);
    const instance = targetInstance;
    try {
      if (!instance) { await handleAddServerMods(targetServerId); return; }
      const picked = await window.electronAPI.localFilesPick({ jarOnly: true });
      if (!picked?.success) { appAlert(picked?.error || 'Die Dateien konnten nicht gewählt werden.', { warning: true }); return; }
      const errors = [...(picked.errors || [])];
      let added = [];
      if (picked.names.length) {
        const add = (confirmed = null) => (window.electronAPI.addInstanceMods
          ? window.electronAPI.addInstanceMods({ instanceId: instance.id, confirmed }).catch(() => null)
          : null);
        let res = await add();
        while (res?.needsConfirm) {
          res = await confirmModReplace(res.needsConfirm, instance.name) ? await add(res.needsConfirm) : { cancelled: true };
        }
        if (res?.cancelled) {
          if (!errors.length) return;
        } else {
          if (!res) { appAlert('Bitte Launcher neu starten. Danach kannst du eigene Mods hinzufügen.', { warning: true }); return; }
          if (!res.success) { appAlert(res.error || 'Die Mods konnten nicht hinzugefügt werden.', { warning: true }); return; }
          added = res.names || [];
          errors.push(...(res.errors || []));
          await loadItems('mods');
        }
      }
      if (!added.length && !errors.length) return;

      // Fehlende Pflicht-Mods gleich mitladen
      let deps = null;
      if (added.length && instance && instance.loader !== 'vanilla' && window.electronAPI.checkInstanceMods) {
        setCheckingDeps(true);
        deps = await window.electronAPI.checkInstanceMods(instance.id).catch(err => ({ success: false, error: err.message }));
        if (deps?.installed?.length) await loadItems('mods');
      }
      const problems = [
        ...errors.map(e => ({ title: e.filename, text: `Nicht hinzugefügt: ${e.error}` })),
        ...(deps?.duplicates || []).map(item => ({ title: `${item.name} liegt doppelt im Ordner`, text: `${item.files.join(' und ')}. Bitte lösche oder deaktiviere die Dateien, die du nicht brauchst.` })),
        ...(deps?.controllerMods === 'both' ? [{ title: 'Zwei Controller-Mods', text: 'dPController und Controlify liegen zusammen im Ordner. Nur eine der beiden gehört hinein, der Launcher unterstützt dPController.' }] : []),
        ...(deps?.missing || []).map(item => ({ title: `${item.name} fehlt`, text: `Gebraucht von ${item.requiredBy.join(', ')}. ${item.reason}` })),
        ...(deps?.conflicts || []).map(text => ({ title: 'Passt nicht zusammen', text })),
        ...(deps && !deps.success ? [{ title: 'Benötigte Mods nicht geprüft', text: deps.error }] : [])
      ];
      const lines = [
        added.length ? `Hinzugefügt: ${added.join(', ')}` : 'Es wurde nichts hinzugefügt.',
        deps?.installed?.length ? `Mitinstalliert: ${deps.installed.join(', ')}` : ''
      ];
      appAlert(lines.filter(Boolean).join('. '), {
        title: problems.length ? (added.length ? 'Nicht alles hat geklappt' : 'Nicht hinzugefügt') : 'Mods hinzugefügt',
        warning: problems.length > 0,
        items: problems.length ? problems : null
      });
    } finally {
      setCheckingDeps(false);
      setAddingMods(false);
    }
  };

  const addModsButton = canAddMods && (
    <button
      type="button"
      className="btn-secondary"
      onClick={handleAddMods}
      disabled={isVanilla}
      title={isVanilla ? 'Vanilla lädt keine Mods' : 'Eine oder mehrere eigene Mods (.jar) hinzufügen, die nicht von Modrinth kommen'}
      style={{ display: 'inline-flex', alignItems: 'center', padding: '6px 12px', fontSize: '12.5px', gap: '6px' }}
    >
      {addingMods ? <RefreshCw size={14} className="spin" /> : <FilePlus size={14} />}
      <span>{checkingDeps ? 'Lade benötigte Mods...' : 'Eigene Mods hinzufügen'}</span>
    </button>
  );

  // Klick auf eine installierte Datei: über den Datei-Hash das Modrinth-Projekt finden und die Detailseite öffnen
  const [openingFile, setOpeningFile] = useState(null);
  const [openRequest, setOpenRequest] = useState(null);
  // Scrollposition der Liste, um nach "Zurück" aus der Detailseite wieder an derselben Stelle zu sein
  const savedScrollRef = useRef(null);
  const listRef = useRef(null);

  const handleOpenDetail = async (item) => {
    if (!window.electronAPI?.resolveInstalledProject || openingFile || item.isDirectory) return;
    setOpeningFile(item.filename);
    try {
      savedScrollRef.current = listRef.current?.scrollTop || 0;
      const res = await window.electronAPI.resolveInstalledProject(category, item.filename);
      if (res?.success && res.projectId) {
        setOpenRequest({ ref: res.projectId, ts: Date.now() });
        setMainTab('store');
      } else {
        appAlert(res?.error || 'Die Modrinth-Seite konnte nicht gefunden werden.', { warning: true });
      }
    } finally {
      setOpeningFile(null);
    }
  };

  const handleSelectCategory = (id) => {
    setCategory(id);
    savedScrollRef.current = null;
    setStatusFilter('all');
    setSearchQuery('');
  };

  const categoryLabel = category === 'shaderpacks' ? 'Shaderpacks' : category === 'resourcepacks' ? 'Resourcepacks' : 'Mods';
  const disabledCount = items.filter(item => !item.enabled).length;
  const activeCount = items.length - disabledCount;

  const filteredAndSortedItems = useMemo(() => {
    let list = items;
    if (onlyUpdates) list = list.filter(item => updates[item.filename]);
    if (category === 'mods' && statusFilter !== 'all') {
      list = list.filter(item => (statusFilter === 'active' ? item.enabled : !item.enabled));
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(item =>
        (item.name || '').toLowerCase().includes(q) ||
        (item.filename || '').toLowerCase().includes(q) ||
        (item.description || '').toLowerCase().includes(q)
      );
    }

    const isLocked = (item) => category === 'mods' && requiredFiles.has(item.filename.replace(/.disabled$/, ''));
    return [...list].sort((a, b) => {
      if (sortBy === 'locked-first' || sortBy === 'locked-last') {
        const diff = Number(isLocked(b)) - Number(isLocked(a));
        return (sortBy === 'locked-first' ? diff : -diff) || (a.name || a.filename).localeCompare(b.name || b.filename, 'de', { sensitivity: 'base' });
      }
      if (sortBy === 'name-asc') {
        const nameA = a.name || a.filename;
        const nameB = b.name || b.filename;
        return nameA.localeCompare(nameB, 'de', { sensitivity: 'base' });
      }
      if (sortBy === 'name-desc') {
        const nameA = a.name || a.filename;
        const nameB = b.name || b.filename;
        return nameB.localeCompare(nameA, 'de', { sensitivity: 'base' });
      }
      if (sortBy === 'date-desc') {
        return (b.modified || 0) - (a.modified || 0);
      }
      if (sortBy === 'date-asc') {
        return (a.modified || 0) - (b.modified || 0);
      }
      return 0;
    });
  }, [items, searchQuery, sortBy, statusFilter, category, onlyUpdates, updates, requiredFiles]);

  // Bei Kategorie- oder Filterwechsel wieder oben anfangen
  useEffect(() => {
    if (savedScrollRef.current === null) listRef.current?.scrollTo?.({ top: 0 });
  }, [category, searchQuery, sortBy, statusFilter, onlyUpdates, targetKey]);

  // Nach der Rückkehr aus der Detailseite: alte Position wiederherstellen, sobald die Liste wieder gefüllt ist
  useEffect(() => {
    const list = listRef.current;
    if (mainTab !== 'installed' || savedScrollRef.current === null || loading || filteredAndSortedItems.length === 0 || !list) return;
    const target = savedScrollRef.current;
    list.scrollTop = target;
    // Erst loslassen, wenn die Liste lang genug war (Update-Infos können noch nachkommen)
    if (list.scrollTop >= target - 1) savedScrollRef.current = null;
  }, [mainTab, loading, filteredAndSortedItems]);

  const updateCount = Object.keys(updates).length;
  useEffect(() => { if (updatesChecked && updateCount === 0) setOnlyUpdates(false); }, [updatesChecked, updateCount]);

  const statusFilters = [
    { id: 'all', label: `Alle (${items.length})`, color: 'var(--color-primary-text)' },
    { id: 'active', label: `Aktiv (${activeCount})`, color: '#059669' },
    { id: 'disabled', label: `Deaktiviert (${disabledCount})`, color: '#ef4444' }
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, padding: 0, boxSizing: 'border-box', overflow: 'hidden' }}>
      {/* 1. KOPFBEREICH MIT TITEL & HAUPT-UMSCHALTER */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '14px', flexShrink: 0, marginBottom: '10px' }}>
        <div>
          <h1 className="app-page-title">
            Mods & Addons
          </h1>
          <p className="app-page-subtitle">
            Verwalte deine installierten Dateien oder entdecke neue Mods, Shader und Resourcepacks auf Modrinth.
          </p>
          {(servers.length > 0 || instances.length > 0) && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '10px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <Globe size={14} /> Bearbeiten für:
              </span>
              <Dropdown value={targetKey} onChange={(e) => setTargetKey(e.target.value)} aria-label="Instanz oder Server wählen" style={{ minWidth: '240px', height: '34px', fontSize: '12.5px' }}>
                {servers.length > 0 && (
                  <optgroup label="Server">
                    {servers.map(server => <option key={server.id} value={`server:${server.id}`}>{server.name}</option>)}
                  </optgroup>
                )}
                {instances.length > 0 && (
                  <optgroup label="Instanzen">
                    {instances.map(instance => <option key={instance.id} value={`instance:${instance.id}`}>{instance.name}</option>)}
                  </optgroup>
                )}
              </Dropdown>
            </div>
          )}
        </div>

        {/* Hauptreiter: Installiert vs. Modrinth Store */}
        <div className="segmented-control">
          <button
            type="button"
            onClick={() => setMainTab('installed')}
            className={`segmented-control-btn ${mainTab === 'installed' ? 'active' : ''}`}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}
          >
            <FolderArchive size={15} />
            <span>Installierte Dateien</span>
          </button>
          <button
            type="button"
            onClick={() => setMainTab('store')}
            className={`segmented-control-btn ${mainTab === 'store' ? 'active' : ''}`}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}
          >
            <ShoppingBag size={15} />
            <span>Modrinth Store</span>
          </button>
        </div>
      </div>

      {/* 2. INHALT JE NACH REITER */}
      {mainTab === 'store' ? (
        <ModrinthStoreView key={targetKey} manifest={storeManifest} instanceId={targetInstance?.id || null} hideHeader={true} openRequest={openRequest} onReturnFromRequest={() => setMainTab('installed')} />
      ) : (
        <div className="glass-card" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', padding: '16px 18px', overflow: 'hidden' }}>
          {/* Kategorie-Reiter im Stil der Entwurfsliste */}
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '14px', borderBottom: '1px solid var(--border-card)', paddingBottom: '12px', flexShrink: 0 }}>
            {FILE_TABS.map(tab => {
              const TabIcon = tab.icon;
              const active = category === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleSelectCategory(tab.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '7px',
                    padding: '7px 14px',
                    borderRadius: '9px',
                    border: 'none',
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                    background: active ? 'var(--color-primary)' : 'var(--bg-well)',
                    color: active ? '#ffffff' : 'var(--text-muted)',
                    fontWeight: active ? 700 : 500,
                    fontSize: '13px',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <TabIcon size={15} />
                  <span>{tab.label}{active && !['configs', 'controls', 'files'].includes(tab.id) ? ` (${items.length})` : ''}</span>
                </button>
              );
            })}
          </div>

          {category === 'controls' ? (
            targetReady && <ControlsView key={targetKey} />
          ) : category === 'files' ? (
            <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
              {targetReady && <LocalFileExplorer key={targetKey} ownerKey={targetKey} />}
            </div>
          ) : category === 'configs' ? (
            <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
              {targetReady && <LocalConfigEditor key={targetKey} ownerKey={targetKey} />}
            </div>
          ) : (
            <>
              {/* Titel, Kurzinfo und Aktionen */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', marginBottom: '14px', flexShrink: 0 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <h2 style={{ fontSize: '16px', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>
                      Installiert ({items.length} {categoryLabel})
                    </h2>
                    {category === 'mods' && disabledCount > 0 && (
                      <span style={{ fontSize: '12px', padding: '2px 8px', borderRadius: '8px', background: 'rgba(239, 68, 68, 0.15)', color: '#ef4444', fontWeight: 600 }}>
                        {disabledCount} deaktiviert ({activeCount} aktiv)
                      </span>
                    )}
                  </div>
                  <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                    Lokaler Ordner deiner Minecraft-Instanz{canAddMods && isVanilla ? ' · Vanilla lädt keine Mods' : ''}
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <button className="btn-secondary" onClick={() => loadItems(category)} title="Aktualisieren" style={{ padding: '6px 12px', fontSize: '12.5px' }}>
                    <RefreshCw size={14} className={loading ? 'spin' : ''} />
                  </button>
                  {addModsButton}
                  <button className="btn-secondary" onClick={handleOpenFolder} style={{ padding: '6px 12px', fontSize: '12.5px', gap: '6px' }}>
                    <FolderOpen size={14} />
                    <span>Ordner öffnen</span>
                  </button>
                </div>
              </div>

              {/* Suche, Sortierung & Statusfilter */}
              <div style={{ display: 'flex', gap: '10px', alignItems: 'center', marginBottom: '12px', flexShrink: 0, flexWrap: 'wrap' }}>
                <div style={{ position: 'relative', flex: 1, minWidth: '220px' }}>
                  <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                  <input
                    type="text"
                    placeholder={`${categoryLabel} durchsuchen...`}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    style={{ paddingLeft: '32px', width: '100%', height: '34px', fontSize: '12.5px' }}
                  />
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <ArrowUpDown size={14} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                  <Dropdown
                    value={sortBy}
                    onChange={(e) => handleSortChange(e.target.value)}
                    style={{ minWidth: '185px', height: '34px', fontSize: '12.5px' }}
                  >
                    <option value="name-asc">Name (A → Z)</option>
                    <option value="name-desc">Name (Z → A)</option>
                    <option value="date-desc">Installationsdatum (Neueste)</option>
                  <option value="date-asc">Installationsdatum (Älteste)</option>
                    <option value="locked-first">Pflicht zuerst</option>
                    <option value="locked-last">Pflicht zuletzt</option>
                  </Dropdown>
                </div>

                {updateCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setOnlyUpdates(v => !v)}
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: '6px', height: '34px', padding: '0 12px', fontSize: '12.5px', fontFamily: 'inherit', cursor: 'pointer', borderRadius: '10px',
                      border: '1px solid ' + (onlyUpdates ? 'rgba(245, 158, 11, 0.6)' : 'var(--border-card)'),
                      background: onlyUpdates ? 'rgba(245, 158, 11, 0.15)' : 'var(--bg-well)',
                      color: onlyUpdates ? '#f59e0b' : 'var(--text-muted)', fontWeight: onlyUpdates ? 700 : 500
                    }}
                    title="Nur Einträge mit verfügbarem Update anzeigen"
                  >
                    <ArrowUpCircle size={14} />
                    Nur Updates ({updateCount})
                  </button>
                )}
                {updateCount > 0 && (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={handleUpdateAll}
                    disabled={Boolean(updatingFile)}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', height: '34px', padding: '0 12px', fontSize: '12.5px', color: '#f59e0b' }}
                    title="Alle gefundenen Updates einspielen"
                  >
                    {updatingFile ? <RefreshCw size={14} className="spin" /> : <ArrowUpCircle size={14} />}
                    Alle aktualisieren
                  </button>
                )}
                {lastUpdates.length > 0 && (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={handleRevertUpdates}
                    disabled={Boolean(updatingFile)}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', height: '34px', padding: '0 12px', fontSize: '12.5px' }}
                    title="Die zuletzt aktualisierten Dateien auf ihren vorherigen Stand zurücksetzen"
                  >
                    <RotateCcw size={14} />
                    Letzte Updates zurücksetzen ({lastUpdates.length})
                  </button>
                )}

                {category === 'mods' && disabledCount > 0 && (
                  <div style={{ display: 'flex', gap: '4px', background: 'var(--bg-well)', padding: '2px', borderRadius: '10px', border: '1px solid var(--border-card)' }}>
                    {statusFilters.map(f => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setStatusFilter(f.id)}
                        style={{
                          padding: '4px 10px',
                          fontSize: '11.5px',
                          borderRadius: '8px',
                          border: 'none',
                          cursor: 'pointer',
                          fontFamily: 'inherit',
                          background: statusFilter === f.id ? 'var(--bg-card)' : 'transparent',
                          color: statusFilter === f.id ? f.color : 'var(--text-muted)',
                          fontWeight: statusFilter === f.id ? 700 : 500,
                          transition: 'all 0.15s ease'
                        }}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Dateiliste */}
              <div ref={listRef} style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', paddingRight: '4px', paddingBottom: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {items.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)', fontSize: '14px' }}>
                    In diesem Ordner befinden sich derzeit noch keine Dateien.
                    {addModsButton && <div style={{ marginTop: '14px' }}>{addModsButton}</div>}
                  </div>
                ) : filteredAndSortedItems.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)', fontSize: '14px' }}>
                    Keine Dateien gefunden, die zum Filter passen.
                  </div>
                ) : filteredAndSortedItems.map(item => {
                  const sizeMb = (item.size / (1024 * 1024)).toFixed(2);
                  const FallbackIcon = category === 'shaderpacks' ? Sparkles : (category === 'resourcepacks' ? Palette : Package);
                  const isDisabled = !item.enabled;
                  const isRequired = category === 'mods' && requiredFiles.has(item.filename.replace(/.disabled$/, ''));
                  const dateText = item.modified
                    ? new Date(item.modified).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })
                    : '';

                  return (
                    <div
                      key={item.filename}
                      title={item.description || item.filename}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '14px',
                        padding: '10px 16px',
                        background: isDisabled ? 'var(--bg-card)' : 'var(--bg-well)',
                        border: '1px solid',
                        borderColor: isDisabled ? 'rgba(239, 68, 68, 0.2)' : 'var(--border-card)',
                        borderRadius: '12px',
                        opacity: isDisabled ? 0.65 : 1,
                        transition: 'opacity 0.15s ease, border-color 0.15s ease'
                      }}
                    >
                      {isRequired ? (
                        <span
                          style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 26, flexShrink: 0, color: '#8b5cf6' }}
                          title="Pflicht-Mod: der Server braucht sie, sie bleibt immer aktiv"
                          aria-label="Pflicht-Mod"
                        >
                          <Lock size={18} />
                        </span>
                      ) : category === 'mods' && (
                        <button
                          type="button"
                          onClick={() => handleToggle(item.filename)}
                          style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: 0, margin: 0, display: 'flex', alignItems: 'center', flexShrink: 0, color: isDisabled ? 'var(--text-muted)' : 'var(--color-primary)' }}
                          title={isDisabled ? 'Mod aktivieren' : 'Mod deaktivieren'}
                        >
                          {isDisabled ? <ToggleLeft size={26} /> : <ToggleRight size={26} />}
                        </button>
                      )}

                      <div
                        className="mod-clickable-info"
                        onClick={() => handleOpenDetail(item)}
                        title={item.isDirectory ? undefined : 'Modrinth-Detailseite öffnen'}
                        style={{ display: 'flex', alignItems: 'center', gap: '14px', flex: 1, minWidth: 0, cursor: item.isDirectory ? 'default' : (openingFile ? 'progress' : 'pointer') }}
                      >
                      {item.icon ? (
                        <img
                          src={item.icon}
                          alt=""
                          decoding="async"
                          style={{
                            width: '38px',
                            height: '38px',
                            borderRadius: '10px',
                            objectFit: 'contain',
                            background: 'var(--bg-card)',
                            border: '1px solid var(--border-card)',
                            flexShrink: 0,
                            filter: isDisabled ? 'grayscale(100%)' : 'none',
                            opacity: isDisabled ? 0.7 : 1
                          }}
                        />
                      ) : (
                        <div
                          style={{
                            width: '38px',
                            height: '38px',
                            borderRadius: '10px',
                            background: isDisabled ? 'var(--bg-card)' : 'var(--color-primary-soft)',
                            color: isDisabled ? 'var(--text-muted)' : 'var(--color-primary)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            border: '1px solid var(--border-card)',
                            flexShrink: 0
                          }}
                        >
                          <FallbackIcon size={19} />
                        </div>
                      )}

                      <div style={{ flex: 1, minWidth: 0, overflow: 'hidden' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <span
                            className="mod-link-title"
                            style={{
                              fontSize: '14px',
                              fontWeight: 700,
                              textDecoration: isDisabled ? 'line-through' : 'none',
                              color: isDisabled ? 'var(--text-muted)' : 'var(--text-main)'
                            }}
                          >
                            {item.name || item.filename}
                          </span>
                          {isDisabled && (
                            <span className="badge" style={{ color: '#94a3b8', fontSize: '11px', padding: '1px 8px' }}>deaktiviert</span>
                          )}
                          {isRequired && (
                            <span className="badge" style={{ color: '#8b5cf6', fontSize: '11px', padding: '1px 8px' }} title="Der Server braucht diese Mod, sie bleibt immer aktiv">Pflicht</span>
                          )}
                          {updates[item.filename] && (
                            <span
                              className="badge"
                              style={{ color: '#f59e0b', fontSize: '11px', padding: '1px 8px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                              title={`Neue Version verfügbar: ${updates[item.filename].currentVersion || 'installiert'} → ${updates[item.filename].latestVersion}`}
                            >
                              <ArrowUpCircle size={11} />
                              Update {shortVersion(updates[item.filename].latestVersion)}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'monospace', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {item.version ? `${item.version} · ` : ''}{item.name ? `${item.filename} · ` : ''}{sizeMb} MB{dateText ? ` · ${dateText}` : ''}
                        </div>
                      </div>
                      </div>

                      {updates[item.filename] && !isRequired && (
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ padding: '6px 10px', color: '#f59e0b' }}
                          disabled={Boolean(updatingFile)}
                          onClick={() => handleUpdate(item.filename)}
                          title={`Auf ${updates[item.filename].latestVersion} aktualisieren`}
                        >
                          {updatingFile === item.filename ? <RefreshCw size={13} className="spin" /> : <ArrowUpCircle size={13} />}
                        </button>
                      )}
                      {!isRequired && (
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ padding: '6px 10px', color: '#dc2626' }}
                          onClick={() => handleDelete(item.filename)}
                          title="Datei löschen"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
