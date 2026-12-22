import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, Ellipsis, Globe, Package, Play, RefreshCw, WifiOff } from 'lucide-react';
import { api } from './api/index.js';
import { useToast } from './hooks.js';
// Design und Effekte kommen direkt aus dem Launcher, damit beide immer gleich aussehen
import { applySeasonTheme, getCurrentSeason, subscribeSystemTheme } from '../../src/services/seasonManager.js';
import SeasonalEffects from '../../src/components/effects/SeasonalEffects.jsx';
import GlobalBackButton from '../../src/components/common/GlobalBackButton.jsx';
import ConnectionScreen from './components/ConnectionScreen.jsx';
import PlayScreen from './screens/PlayScreen.jsx';
import ServerScreen from './screens/ServerScreen.jsx';
import LibraryScreen from './screens/LibraryScreen.jsx';
import GuidesScreen from './screens/GuidesScreen.jsx';
import MoreScreen from './screens/MoreScreen.jsx';
import AiAssistant from '../../src/components/common/AiAssistant.jsx';
import { aiOwners, useHasAiKey } from '../../src/utils/aiOwners.js';
import useChatMapAvailability from '../../src/utils/useChatMapAvailability.js';

// Gleiche Bereiche wie die Seitenleiste des Launchers (Chat & Karte und Einstellungen liegen unter "Mehr")
const TABS = [
  { id: 'play', label: 'Spielen', Icon: Play },
  { id: 'servers', label: 'Server', Icon: Globe },
  { id: 'mods', label: 'Mods', Icon: Package },
  { id: 'guides', label: 'Anleitungen', Icon: BookOpen },
  { id: 'more', label: 'Mehr', Icon: Ellipsis }
];

const MAX_LOG_LINES = 500;

// Gleiche Regel wie in src/App.jsx des Launchers: welcher Effekt läuft bei welcher Einstellung
function pickEffectSeason(settings, activeSeason) {
  let effectSeason = activeSeason?.id;
  if (!settings.themeSeason || settings.themeSeason === 'default') effectSeason = getCurrentSeason();
  if (settings.themeSeason === 'custom') {
    const choice = settings.customEffect || 'sparks';
    if (choice === 'seasonal') effectSeason = getCurrentSeason();
    else if (choice === 'sparks') effectSeason = 'custom';
    else effectSeason = choice;
  }
  return effectSeason;
}

// Warnungen und Fehler im Spiel-Log erkennt man an der Stufe in eckigen Klammern
function parseLogLine(text) {
  const level = /\/(ERROR|FATAL)\]|Exception|\bERROR\b/.test(text) ? 'error' : /\/WARN\]|\bWARN\b/.test(text) ? 'warn' : 'info';
  return { level, text, time: new Date().toLocaleTimeString('de-DE') };
}

export default function App() {
  const [tab, setTab] = useState('play');
  const [connection, setConnection] = useState(api.companion.connection);
  const [settings, setSettings] = useState(null);
  const [manifest, setManifest] = useState(null);
  const [status, setStatus] = useState({ status: 'idle', message: '', percent: 0 });
  const [logs, setLogs] = useState([]);
  const [activeSeason, setActiveSeason] = useState(null);
  // Abgleich der Server-Mods. Läuft weiter, auch wenn man den Reiter wechselt.
  const [sync, setSync] = useState({ running: false, current: 0, total: 0, modName: '' });
  const hasAiKey = useHasAiKey(settings);
  // Wie im Launcher: Anleitungen nur, wenn ein Server welche hat (Admins immer)
  const chatMap = useChatMapAvailability(JSON.stringify((settings?.servers || []).map(s => [s.id, s.owner, s.repo])));
  const showGuides = Boolean(settings?.enableAdminMode) || chatMap.guides;
  useEffect(() => { if (!showGuides && tab === 'guides') setTab('play'); }, [showGuides, tab]);
  const toast = useToast();
  const [reconnecting, setReconnecting] = useState(false);
  const reconnect = async () => {
    setReconnecting(true);
    const ok = await api.companion.reconnect();
    setReconnecting(false);
    if (!ok) toast.show('Der PC antwortet nicht. Läuft der Launcher noch?');
  };
  // Von den Instanzen direkt zu deren Mods
  const [modsTarget, setModsTarget] = useState(null);
  const openMods = useCallback((key) => { setModsTarget(key); setTab('mods'); }, []);
  useEffect(() => { if (tab !== 'mods') setModsTarget(null); }, [tab]);

  // Wie im Launcher: Server und Instanzen stehen in den Einstellungen und werden bei Änderungen neu geholt
  const activeServerRef = useRef(null);
  const reloadLists = useCallback(async () => {
    try {
      const [list, { instances }] = await Promise.all([api.listServers(), api.listInstances()]);
      setSettings(prev => (prev ? { ...prev, servers: list.servers, activeServerId: list.activeServerId, instances, installedModpacks: list.installedModpacks } : prev));
      // Die Modliste des vorigen Servers gilt nicht für den neuen
      if (activeServerRef.current !== list.activeServerId) setManifest(null);
      activeServerRef.current = list.activeServerId;
    } catch { /* Verbindung meldet sich selbst */ }
    try {
      const res = await api.fetchPublishedModpack();
      setManifest(res?.manifest || null);
    } catch { setManifest(null); }
  }, []);

  useEffect(() => {
    const off = api.companion.onConnection(setConnection);
    api.companion.connect();
    return off;
  }, []);

  // Sobald (wieder) verbunden: den aktuellen Stand holen
  useEffect(() => {
    if (connection !== 'online') return;
    api.getGameStatus().then(setStatus).catch(() => {});
    api.getSettings().then(next => { setSettings(next); reloadLists(); }).catch(() => {});
  }, [connection, reloadLists]);

  useEffect(() => {
    const offs = [
      api.onGameStatus(setStatus),
      api.companion.onSettingsChanged((next) => setSettings(prev => ({ ...prev, ...next }))),
      api.onServersChanged(() => reloadLists()),
      api.onInstancesChanged(() => reloadLists()),
      api.companion.onNotice((notice) => {
        if (notice?.message) toast.show(notice.message);
        if (notice?.level === 'error') setSync(s => ({ ...s, running: false }));
      }),
      api.onSyncProgress((p) => {
        if (p?.status === 'completed') {
          setSync({ running: false, current: 0, total: 0, modName: '' });
          toast.show('Mods sind abgeglichen');
        } else if (p?.total) {
          setSync({ running: true, current: p.current || 0, total: p.total, modName: p.modName || '' });
        }
      })
    ];
    // Zeilen gebündelt übernehmen, damit viel Ausgabe das Handy nicht ausbremst
    let buffer = [];
    let flushTimer = null;
    offs.push(api.onGameLog((line) => {
      buffer.push(parseLogLine(String(line)));
      if (flushTimer) return;
      flushTimer = setTimeout(() => {
        const batch = buffer;
        buffer = [];
        flushTimer = null;
        setLogs(prev => [...prev, ...batch].slice(-MAX_LOG_LINES));
      }, 100);
    }));
    return () => { offs.forEach(off => off()); clearTimeout(flushTimer); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Design des Launchers übernehmen: Jahreszeit, Hell/Dunkel, eigener Farbverlauf
  useEffect(() => {
    if (!settings) return undefined;
    const apply = (darkMode) => {
      const season = applySeasonTheme(settings.themeSeason || 'default', darkMode, settings.customTheme);
      setActiveSeason(season);
      const bar = document.querySelector('meta[name="theme-color"]');
      if (bar) bar.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--bg-primary').trim());
    };
    apply(settings.darkMode || 'system');
    if (!settings.darkMode || settings.darkMode === 'system') return subscribeSystemTheme(() => apply('system'));
    return undefined;
  }, [settings?.themeSeason, settings?.darkMode, settings?.customTheme]); // eslint-disable-line react-hooks/exhaustive-deps

  // Wie updateSettings im Launcher: sofort anzeigen und speichern
  const updateSettings = useCallback(async (patch) => {
    setSettings(prev => ({ ...prev, ...patch }));
    try {
      const saved = await api.saveSettings(patch);
      return saved ? { ok: true } : { ok: false, error: 'Nicht gespeichert' };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }, []);

  // Der Abgleich läuft auf dem PC. Fortschritt und Ende kommen als Ereignisse (siehe oben).
  const startSync = useCallback(async (serverId) => {
    setSync({ running: true, current: 0, total: 0, modName: '' });
    try {
      const res = await api.companion.syncServer(serverId);
      if (!res?.success) {
        setSync(s => ({ ...s, running: false }));
        toast.show(res?.error || 'Synchronisierung fehlgeschlagen');
      }
    } catch (err) {
      setSync(s => ({ ...s, running: false }));
      toast.show(err.message);
    }
  }, [toast.show]); // eslint-disable-line react-hooks/exhaustive-deps

  const effectSeason = settings && activeSeason ? pickEffectSeason(settings, activeSeason) : 'none';

  // Ohne Kopplung oder ohne Verbindung zeigt die Seite einen eigenen Bildschirm statt leerer Listen
  if (connection === 'unauthorized') return <ConnectionScreen kind="unauthorized" />;
  if (!settings) return <ConnectionScreen kind={connection === 'offline' ? 'offline' : 'connecting'} />;

  const shared = { settings, manifest, status, logs, setLogs, sync, startSync, toast: toast.show, updateSettings, reloadLists, goTo: setTab, openMods };

  return (
    <div className="app">
      <SeasonalEffects
        season={effectSeason}
        enabled={settings.seasonalEffects !== false && effectSeason !== 'none'}
        isDark={activeSeason?.isDark}
      />

      {connection === 'offline' && (
        <button className="offline-banner" onClick={reconnect} disabled={reconnecting}>
          {reconnecting ? <RefreshCw size={16} className="spin" /> : <WifiOff size={16} />}
          {reconnecting ? 'Verbinde mit dem PC ...' : 'Verbindung zum PC verloren, tippe zum Wiederholen'}
        </button>
      )}

      {tab === 'play' && <PlayScreen {...shared} />}
      {tab === 'servers' && <ServerScreen {...shared} />}
      {tab === 'mods' && <LibraryScreen {...shared} initialTarget={modsTarget} />}
      {tab === 'guides' && <GuidesScreen {...shared} />}
      {tab === 'more' && <MoreScreen {...shared} />}

      {/* KI-Assistent: fragt über den Launcher am PC, der Key bleibt dort */}
      {settings.aiButton !== false && (settings.enableAdminMode || hasAiKey) && (
        <AiAssistant isAdmin={Boolean(settings.enableAdminMode)} owners={aiOwners(settings)} defaultOwner={`server:${settings.activeServerId || ''}`} closeOnShow autoShow={false} fitKeyboard onNavigate={(target) => setTab(target === 'player' ? 'mods' : 'more')} />
      )}

      <GlobalBackButton />

      {toast.message && <div className="toast" role="status">{toast.message}</div>}

      <nav className="tabs" aria-label="Hauptnavigation">
        {TABS.filter(t => t.id !== 'guides' || showGuides).map(({ id, label, Icon }) => (
          <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)} aria-current={tab === id ? 'page' : undefined}>
            <Icon size={22} strokeWidth={tab === id ? 2.4 : 2} />
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}
