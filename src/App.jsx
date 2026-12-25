import React, { useState, useEffect, useRef } from 'react';
import useChatMapAvailability from './utils/useChatMapAvailability';
import Tour from './components/common/Tour';
import { pickTourSteps, trackedIds } from './utils/tourSteps';
import { TOUR_RESTART_EVENT } from './utils/tourEvents';
import LandingPage from './components/LandingPage';
import Titlebar from './components/Titlebar';
import Sidebar from './components/Sidebar';
import PlayView from './components/PlayView';
import ModrinthStoreView from './components/ModrinthStoreView';
import ModsManagerView from './components/ModsManagerView';
import SettingsView from './components/SettingsView';
import ProfileView from './components/ProfileView';
import ServerChatView from './components/ServerChatView';
import SkinStudioView from './components/SkinStudioView';
import AdminPanelView from './components/AdminPanelView';
import GuidesView from './components/GuidesView';
import ScreenshotsView from './components/ScreenshotsView';
import ChangelogModal from './components/ChangelogModal';
import UpdateModal from './components/UpdateModal';
import SeasonalEffects from './components/effects/SeasonalEffects';
import { applySeasonTheme, getActiveSeasonConfig, getCurrentSeason, subscribeSystemTheme } from './services/seasonManager';
import { getAdminServer, getActiveServer } from './utils/serverAddress';
import { appAlert } from './utils/appDialog';
import { releaseNotes } from './releaseNotes';

// Fallback Manifest falls noch kein Server existiert
import { defaultManifest as defaultLocalManifest } from './defaultManifest';
import ServersView from './components/ServersView';
import InstancesView from './components/InstancesView';
import GlobalBackButton from './components/common/GlobalBackButton';
import TvHints from './components/common/TvHints';
import TvCursor from './components/common/TvCursor';
import SteamModal from './components/common/SteamModal';
import CompanionModal from './components/common/CompanionModal';
import FilePicker from './components/common/FilePicker';
import AiAssistant from './components/common/AiAssistant';
import { aiOwners, useHasAiKey } from './utils/aiOwners';
import TvKeyboard from './components/common/TvKeyboard';
import { startTvNavigation, startTvToggleWatcher, setTvZoom } from './utils/tvNavigation';
import ServerImportModal from './components/ServerImportModal';

const CURRENT_VERSION = releaseNotes[0]?.version || '0.1.0';
const UPDATE_CHECK_INTERVAL_MS = 10 * 60 * 1000;
const MANIFEST_POLL_INTERVAL_MS = 5 * 60 * 1000;

export default function App() {
  const isElectron = typeof window !== 'undefined' && Boolean(window.electronAPI);
  const urlParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const forceLauncher = urlParams?.get('launcher') === '1';

  if (!isElectron && !forceLauncher) {
    return <LandingPage />;
  }

  const [currentTab, setCurrentTab] = useState('play');
  const [tabHistory, setTabHistory] = useState(['play']);
  // Die Vorschau auf der Webseite kann die Jahreszeit per Adresse vorgeben (?season=winter)
  const seasonParam = urlParams?.get('season');
  // Im Launcher kommt das Design vom Hauptprozess, damit es nicht erst im Standard-Design aufblitzt
  const startupTheme = isElectron ? window.electronAPI.startupTheme : null;
  const initialSeason = ['default', 'auto', 'spring', 'summer', 'autumn', 'winter'].includes(seasonParam) ? seasonParam : (startupTheme?.themeSeason || 'default');

  const [settings, setSettings] = useState({
    // Nur in der Vorschau im Browser (ohne Electron): ein erfundener Beispiel-Server
    ...(!isElectron ? {
      servers: [{ id: 'beispiel', name: 'Beispiel-Server', folder: 'Beispiel-Server', address: 'mc.beispiel.de:25565', owner: '', repo: '', branch: 'main', chatPort: null }],
      activeServerId: 'beispiel'
    } : {}),
    themeSeason: initialSeason,
    customTheme: {
      mode: 'gradient',
      color1: '#38bdf8',
      color2: '#c084fc',
      color3: '#ec4899',
      angle: 135
    },
    darkMode: startupTheme?.darkMode || 'system',
    ramMax: 6,
    serverIp: '',
    manifestUrl: '',
    enableAdminMode: false
  });
  const [publishedManifest, setPublishedManifest] = useState(defaultLocalManifest);
  const [incomingServerFile, setIncomingServerFile] = useState(null);
  const [autoLaunch, setAutoLaunch] = useState(false);
  const [autoSync, setAutoSync] = useState(false);
  const [showCompanion, setShowCompanion] = useState(false);
  const [modsInstanceId, setModsInstanceId] = useState(null);
  const [manifestReady, setManifestReady] = useState(!window.electronAPI);
  const [draft, setDraft] = useState(null);
  // Modliste und Entwurf des Admin-Servers, unabhängig vom Server der Spielliste
  const [adminManifest, setAdminManifest] = useState(defaultLocalManifest);
  const [adminReady, setAdminReady] = useState(!window.electronAPI);
  const [activeSeason, setActiveSeason] = useState(getActiveSeasonConfig(initialSeason));
  const [updateInfo, setUpdateInfo] = useState(null);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [showSteamModal, setShowSteamModal] = useState(false);
  const [updateCheck, setUpdateCheck] = useState({ status: 'idle', checkedAt: null });
  const dismissedUpdateRef = useRef(null);
  const [account, setAccount] = useState(null);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [tour, setTour] = useState(null); // { steps, isNews }
  const lastTourKeyRef = useRef('');
  const [contentScrolled, setContentScrolled] = useState(false);
  const contentAreaRef = useRef(null);

  const isAdmin = Boolean(settings?.enableAdminMode);
  const hasAiKey = useHasAiKey();
  const manifest = publishedManifest;

  const handleTabChange = (nextTab) => {
    if (nextTab === currentTab) return;
    setTabHistory(prev => {
      const filtered = prev.filter(t => t !== nextTab);
      return [...filtered, nextTab];
    });
    setCurrentTab(nextTab);
  };

  // Bei jedem Tabwechsel nach oben scrollen und oberen Fade zurücksetzen
  useEffect(() => {
    if (contentAreaRef.current) {
      contentAreaRef.current.scrollTop = 0;
      contentAreaRef.current.parentElement?.style.setProperty('--scroll-top-opacity', '0');
    }
  }, [currentTab]);

  const handleContentScroll = (e) => {
    const top = e.currentTarget.scrollTop;
    // Sanft proportional zwischen 0px und 45px Scrolltiefe einblenden
    const progress = Math.min(Math.max(top / 45, 0), 1);
    e.currentTarget.parentElement?.style.setProperty('--scroll-top-opacity', progress.toFixed(3));
  };

  // Holt die veröffentlichte Liste und liefert sie zurück
  const refreshManifest = async () => {
    let latest = null;
    try {
      const result = await window.electronAPI.fetchPublishedModpack();
      latest = result?.manifest || null;
      if (latest) setPublishedManifest(latest);
      // Die Adresse des Servers hat sich im Repository geändert und wurde übernommen
      if (result?.addressChanged) {
        const list = await window.electronAPI.listServers();
        setSettings(prev => ({ ...prev, servers: list.servers }));
        const change = result.addressChanged;
        appAlert(`Die Adresse von „${change.serverName}“ hat sich geändert:\n${change.from} → ${change.to}\n\nDer Launcher hat sie übernommen.`, { title: 'Server-Adresse aktualisiert' });
      }
    } catch (err) {
      console.warn('Modliste konnte nicht geladen werden:', err);
    }
    setManifestReady(true);
    return latest;
  };

  // Auf dem Steam Deck einmalig fragen, ob der Launcher zu Steam hinzugefügt werden soll
  const steamAskedRef = useRef(false);
  useEffect(() => {
    if (steamAskedRef.current || !window.electronAPI?.getSteamInfo || settings.steamPromptShown === undefined) return;
    steamAskedRef.current = true;
    if (settings.steamPromptShown) return;
    window.electronAPI.getSteamInfo().then(info => {
      if (info?.isDeck && info.steamFound && !info.added) setShowSteamModal(true);
    }).catch(() => {});
  }, [settings.steamPromptShown]);

  const closeSteamModal = () => {
    setShowSteamModal(false);
    updateSettings({ steamPromptShown: true });
  };

  const updateSettings = async (patch) => {
    setSettings(prev => ({ ...prev, ...patch }));
    await window.electronAPI?.saveSettings(patch);
  };

  // Einführungstour: beim ersten Start ganz, nach Updates nur neue Schritte (siehe utils/tourSteps.js)
  const openTour = (full) => {
    const { steps, isNews } = pickTourSteps({
      seen: settings.tourSeen,
      full,
      ctx: { isAdmin },
      exists: (selector) => Boolean(document.querySelector(selector))
    });
    if (steps.length) setTour({ steps, isNews });
  };
  const finishTour = () => {
    const shown = trackedIds(tour?.steps || []);
    const seen = Array.from(new Set([...(Array.isArray(settings.tourSeen) ? settings.tourSeen : []), ...shown]));
    setTour(null);
    updateSettings({ tourSeen: seen });
  };
  // "Chat & Karte" nur, wenn irgendein Server Chat oder Karte hat
  const chatMap = useChatMapAvailability(`${JSON.stringify((settings.servers || []).map(s => [s.id, s.chatPort, s.mapUrl]))}|${manifest?.modpackVersion || ''}|${manifest?.serverMapUrl || ''}`);
  const showChat = chatMap.chat || chatMap.map;
  // Admins schreiben die Anleitungen selbst und sehen den Bereich deshalb immer
  const showGuides = isAdmin || chatMap.guides;
  useEffect(() => {
    if ((!showChat && currentTab === 'chat') || (!showGuides && currentTab === 'guides')) handleTabChange('play');
  }, [showChat, showGuides, currentTab]); // eslint-disable-line react-hooks/exhaustive-deps

  const tourKey = [showChat, showGuides, isAdmin, hasAiKey, settings?.aiButton !== false, settings.tvMode === true].join('|');
  const blockingModal = showUpdateModal || showSteamModal || Boolean(incomingServerFile) || showCompanion;
  useEffect(() => {
    // Erst wenn feststeht, welche Bereiche es gibt. Taucht später ein Bereich auf (Anleitungen, Chat & Karte,
    // Admin-Modus, KI-Knopf), wird neu geprüft und nur dieser eine Schritt erklärt.
    if (!settingsLoaded || !chatMap.loaded || blockingModal || tour || lastTourKeyRef.current === tourKey) return undefined;
    // Kurz warten, bis Seitenleiste und Knöpfe stehen
    const timer = setTimeout(() => { lastTourKeyRef.current = tourKey; openTour(false); }, 800);
    return () => clearTimeout(timer);
  }, [settingsLoaded, chatMap.loaded, blockingModal, tour, tourKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onRestart = () => { handleTabChange('play'); setTimeout(() => openTour(true), 300); };
    window.addEventListener(TOUR_RESTART_EVENT, onRestart);
    return () => window.removeEventListener(TOUR_RESTART_EVENT, onRestart);
  });

  const handleDraftChange = async (nextDraft) => {
    const result = await window.electronAPI.saveModpackDraft(nextDraft);
    if (!result.success) throw new Error(result.error);
    setDraft(nextDraft);
  };

  const adminSharesRepoWithPlay = () => {
    const admin = getAdminServer(settings);
    const play = getActiveServer(settings);
    return Boolean(admin.owner && admin.repo && play
      && play.owner === admin.owner && play.repo === admin.repo && (play.branch || 'main') === (admin.branch || 'main'));
  };

  // Modliste und Entwurf des Admin-Servers laden. Der Entwurf wird erst gebaut, wenn beides da ist.
  const loadAdminData = async () => {
    if (!window.electronAPI) return;
    setAdminReady(false);
    setDraft(null);
    try {
      const [result, savedDraft] = await Promise.all([
        window.electronAPI.fetchPublishedModpackAdmin(),
        window.electronAPI.getModpackDraft()
      ]);
      setAdminManifest(result?.manifest || defaultLocalManifest);
      setDraft(savedDraft || null);
    } catch (err) {
      console.warn('Admin-Daten konnten nicht geladen werden:', err);
    }
    setAdminReady(true);
  };

  const refreshAdminManifest = async () => {
    let latest = null;
    try {
      const result = await window.electronAPI.fetchPublishedModpackAdmin();
      latest = result?.manifest || null;
      if (latest) setAdminManifest(latest);
    } catch (err) {
      console.warn('Modliste des Admin-Servers konnte nicht geladen werden:', err);
    }
    // Liegt das Modpack im selben Repository wie der Spiel-Server, bleibt die Spielansicht aktuell
    if (adminSharesRepoWithPlay()) refreshManifest();
    return latest;
  };

  const handlePublished = ({ manifest: published, draft: updatedDraft }) => {
    setAdminManifest(published);
    if (adminSharesRepoWithPlay()) setPublishedManifest(published);
    setDraft(updatedDraft);
  };

  // Der Admin-Tab verschwindet, sobald kein Admin-Konto mehr angemeldet ist
  useEffect(() => {
    if (!isAdmin && currentTab === 'admin') setCurrentTab('play');
  }, [isAdmin, currentTab]);

  // Veröffentlichte Modliste beim Start und danach alle 5 Minuten abfragen
  useEffect(() => {
    if (!window.electronAPI) return undefined;
    loadAdminData();
    const unsubDraft = window.electronAPI.onModpackDraftUpdated?.((newDraft) => {
      if (newDraft) setDraft(newDraft);
    });
    refreshManifest();
    const interval = setInterval(refreshManifest, MANIFEST_POLL_INTERVAL_MS);
    return () => {
      clearInterval(interval);
      unsubDraft?.();
    };
  }, []);

  // Server hinzugefügt, gewechselt oder entfernt: Einstellungen, Modliste und Entwurf des aktiven Servers neu laden
  useEffect(() => {
    if (!window.electronAPI?.onServersChanged) return undefined;
    return window.electronAPI.onServersChanged(async () => {
      const list = await window.electronAPI.listServers();
      setSettings(prev => ({ ...prev, servers: list.servers, activeServerId: list.activeServerId, adminServer: list.adminServer, installedModpacks: list.installedModpacks }));
      setPublishedManifest(defaultLocalManifest);
      refreshManifest();
      loadAdminData();
    });
  }, []);

  // Name, Adresse oder Beschreibung des Admin-Servers geändert
  useEffect(() => {
    if (!window.electronAPI?.onAdminServerChanged) return undefined;
    return window.electronAPI.onAdminServerChanged((adminServer) => {
      setSettings(prev => ({ ...prev, adminServer }));
    });
  }, []);

  // Schnellstart: den Server wählen, zur Server-Ansicht wechseln und dort sofort spielen
  const handleQuickStart = async (serverId) => {
    if (window.electronAPI) {
      const res = await window.electronAPI.setActiveServer(serverId);
      if (!res?.success) return;
      const list = await window.electronAPI.listServers();
      setSettings(prev => ({ ...prev, servers: list.servers, activeServerId: list.activeServerId }));
    }
    setAutoLaunch(true);
    handleTabChange('servers');
  };

  // Wie der Schnellstart, aber nur die Mods abgleichen (vom Handy ausgelöst)
  const handleQuickSync = async (serverId) => {
    if (window.electronAPI) {
      const res = await window.electronAPI.setActiveServer(serverId);
      if (!res?.success) {
        window.electronAPI.companionReport?.({ level: 'error', message: res?.error || 'Der Server konnte nicht gewählt werden.' });
        return;
      }
      const list = await window.electronAPI.listServers();
      setSettings(prev => ({ ...prev, servers: list.servers, activeServerId: list.activeServerId }));
    }
    setAutoSync(true);
    handleTabChange('servers');
  };

  // Befehle vom Handy: laufen hier, weil Modliste und Serveradresse in der Oberfläche liegen
  const companionActionsRef = useRef({});
  companionActionsRef.current = { 'launch-server': handleQuickStart, 'sync-server': handleQuickSync };
  useEffect(() => {
    if (!window.electronAPI?.onCompanionCommand) return undefined;
    return window.electronAPI.onCompanionCommand((command) => {
      companionActionsRef.current[command?.type]?.(command.id);
    });
  }, []);

  // Eine am Handy geänderte Einstellung (Design, RAM ...) gilt sofort auch hier
  useEffect(() => {
    if (!window.electronAPI?.onSettingsChangedRemotely) return undefined;
    return window.electronAPI.onSettingsChangedRemotely((patch) => {
      setSettings(prev => ({ ...prev, ...patch }));
    });
  }, []);

  // Die vorgewählte Instanz der Mods-Seite gilt nur für einen Besuch
  useEffect(() => {
    if (currentTab !== 'mods' && currentTab !== 'modrinth') setModsInstanceId(null);
  }, [currentTab]);

  // Eigene Instanzen: Liste aktuell halten
  useEffect(() => {
    if (!window.electronAPI?.onInstancesChanged) return undefined;
    const reload = async () => {
      const [{ instances }, list] = await Promise.all([window.electronAPI.listInstances(), window.electronAPI.listServers()]);
      setSettings(prev => ({ ...prev, instances, servers: list.servers }));
    };
    return window.electronAPI.onInstancesChanged(reload);
  }, []);

  // Serverdatei per Doppelklick oder Kommandozeile geöffnet
  useEffect(() => {
    if (!window.electronAPI?.takePendingServerFile) return undefined;
    window.electronAPI.takePendingServerFile().then(pending => {
      if (pending) {
        setIncomingServerFile(pending);
        setCurrentTab('servers');
      }
    });
    return window.electronAPI.onServerFileOpened((data) => {
      window.electronAPI.takePendingServerFile();
      setIncomingServerFile(data);
      setCurrentTab('servers');
    });
  }, []);

  // TV-Modus: größere Oberfläche und Steuerung mit Controller und Tastatur
  const tvMode = settings.tvMode === true;
  const tvWasOnRef = useRef(false);
  useEffect(() => {
    document.documentElement.classList.toggle('tv-mode', tvMode);
    if (!tvMode) {
      window.electronAPI?.setZoomFactor?.(1);
      setTvZoom(1);
      if (tvWasOnRef.current) window.electronAPI?.setFullscreen?.(false);
      tvWasOnRef.current = false;
      return undefined;
    }
    tvWasOnRef.current = true;
    window.electronAPI?.setFullscreen?.(true);
    // Je größer der Bildschirm, desto stärker die Vergrößerung (Steam Deck etwa 1,1, Full HD etwa 1,35)
    const factor = Math.min(1.8, Math.max(1.1, 1.1 + (window.screen.width - 1280) / 1280 * 0.5));
    window.electronAPI?.setZoomFactor?.(factor);
    setTvZoom(factor);
    const stop = startTvNavigation({ onExit: () => updateSettings({ tvMode: false }) });
    return () => {
      stop();
      document.documentElement.classList.remove('tv-mode');
    };
  }, [tvMode]);

  // Start oder Select am Controller schaltet den TV-Modus ein und aus
  const tvModeRef = useRef(tvMode);
  tvModeRef.current = tvMode;
  useEffect(() => startTvToggleWatcher(() => updateSettings({ tvMode: !tvModeRef.current })), []);

  // Update-Prüfung: beim Start, danach alle paar Minuten und auf Knopfdruck im Changelog
  const checkForUpdates = async ({ manual = false } = {}) => {
    if (!window.electronAPI?.checkForUpdate) return;
    if (manual) setUpdateCheck(prev => ({ ...prev, status: 'checking' }));
    try {
      const result = await window.electronAPI.checkForUpdate(CURRENT_VERSION);
      if (!result || !result.latestVersion) {
        if (manual) setUpdateCheck({ status: 'error', checkedAt: Date.now() });
        return;
      }
      setUpdateCheck({ status: result.hasUpdate ? 'available' : 'current', checkedAt: Date.now() });
      if (result.hasUpdate) {
        setUpdateInfo(result);
        // Automatisch nur einmal pro Version öffnen, wer es schließt wird nicht alle paar Minuten gestört
        if (manual || dismissedUpdateRef.current !== result.latestVersion) setShowUpdateModal(true);
      }
    } catch (err) {
      console.warn('Update-Prüfung fehlgeschlagen:', err);
      if (manual) setUpdateCheck({ status: 'error', checkedAt: Date.now() });
    }
  };
  const checkForUpdatesRef = useRef(checkForUpdates);
  checkForUpdatesRef.current = checkForUpdates;

  useEffect(() => {
    if (!window.electronAPI) return undefined;
    checkForUpdatesRef.current();
    const timer = setInterval(() => checkForUpdatesRef.current(), UPDATE_CHECK_INTERVAL_MS);
    return () => clearInterval(timer);
  }, []);

  // Kopf in der Seitenleiste immer aus dem Skin, den Mojang gerade hat (auch wenn er woanders geändert wurde)
  useEffect(() => {
    if (!account?.uuid || account.type !== 'microsoft') return undefined;
    let cancelled = false;
    window.electronAPI?.getCurrentSkin?.().then(res => {
      if (cancelled || !res?.success || !res.head) return;
      setAccount(prev => (prev && prev.uuid === account.uuid && prev.skinUrl !== res.head ? { ...prev, skinUrl: res.head } : prev));
    });
    return () => { cancelled = true; };
  }, [account?.uuid, account?.type]);

  // Initialisierung beim Start
  useEffect(() => {
    // 1. Einstellungen & Account laden
    if (window.electronAPI) {
      window.electronAPI.getAccount().then(acc => {
        if (acc) setAccount(acc);
      });

      window.electronAPI.getSettings().then(loadedSettings => {
        if (loadedSettings) {
          setSettings(loadedSettings);
          setSettingsLoaded(true);
          if (loadedSettings.account) setAccount(loadedSettings.account);
          const seasonConfig = applySeasonTheme(
            loadedSettings.themeSeason || 'default',
            loadedSettings.darkMode || 'system',
            loadedSettings.customTheme
          );
          setActiveSeason(seasonConfig);
        }
      });

    } else {
      // Browser Dev-Modus (mit ?tour startet die Einführung zum Ausprobieren)
      if (new URLSearchParams(window.location.search).has('tour')) setSettingsLoaded(true);
      const seasonConfig = applySeasonTheme('default', 'system');
      setActiveSeason(seasonConfig);
    }
  }, []);

  // Theme & Dark Mode aktualisieren wenn sich Einstellungen ändern
  useEffect(() => {
    const seasonConfig = applySeasonTheme(
      settings.themeSeason || 'default',
      settings.darkMode || 'system',
      settings.customTheme
    );
    setActiveSeason(seasonConfig);
  }, [settings.themeSeason, settings.darkMode, settings.customTheme]);

  // Wenn auf 'system' gestellt ist: live auf OS Theme-Änderungen reagieren
  useEffect(() => {
    if (!settings.darkMode || settings.darkMode === 'system') {
      return subscribeSystemTheme(() => {
        const seasonConfig = applySeasonTheme(
          settings.themeSeason || 'default',
          'system',
          settings.customTheme
        );
        setActiveSeason(seasonConfig);
      });
    }
  }, [settings.themeSeason, settings.darkMode, settings.customTheme]);

  // Beim eigenen Design wählt der Nutzer den Effekt: Funken, immer saisonal (Kalender), eine feste Jahreszeit oder keiner
  let effectSeason = activeSeason?.id;
  // Das dP-Hologramm-Design hat eigene Farben, die Effekte folgen aber der Jahreszeit
  if (!settings.themeSeason || settings.themeSeason === 'default') effectSeason = getCurrentSeason();
  if (settings.themeSeason === 'custom') {
    const choice = settings.customEffect || 'sparks';
    if (choice === 'seasonal') effectSeason = getCurrentSeason();
    else if (choice === 'sparks') effectSeason = 'custom';
    else effectSeason = choice;
  }

  return (
    <div className="app-container">
      {/* Saisonale Partikeleffekte (Schneefall, Herbstblätter, Blüten & Glühwürmchen) */}
      <SeasonalEffects
        season={effectSeason}
        enabled={settings.seasonalEffects !== false && effectSeason !== 'none'}
        isDark={activeSeason?.isDark}
      />

      {/* Frameless Titlebar. Im TV-Modus (Vollbild) entfällt sie, beendet wird er mit Esc oder Start */}
      {!tvMode && (
        <Titlebar
          activeSeason={activeSeason}
          currentVersion={CURRENT_VERSION}
          tvMode={tvMode}
          onToggleTv={() => updateSettings({ tvMode: !tvMode })}
          onOpenCompanion={window.electronAPI?.companionState ? () => setShowCompanion(true) : undefined}
        />
      )}

      {tvMode && <TvHints />}
      {tvMode && <TvCursor />}
      {tvMode && settings.tvKeyboard !== false && <TvKeyboard />}

      {/* Haupt-Layout */}
      <div className="main-layout">
        <Sidebar
          currentTab={currentTab}
          setCurrentTab={handleTabChange}
          activeSeason={activeSeason}
          account={account}
          isAdmin={isAdmin}
          tvMode={tvMode}
          showChat={showChat}
          showGuides={showGuides}
          onOpenCompanion={window.electronAPI?.companionState ? () => setShowCompanion(true) : undefined}
        />

        <div
          className={`content-viewport ${currentTab === 'skins' || currentTab === 'profile' || currentTab === 'chat' || currentTab === 'mods' || currentTab === 'play' || currentTab === 'admin' || currentTab === 'guides' || currentTab === 'screenshots' ? 'no-scroll' : ''}`}
          data-scrolled={contentScrolled ? 'true' : 'false'}
        >
          <div className="content-scroll-fade top" aria-hidden="true" />
          <main
            ref={contentAreaRef}
            onScroll={handleContentScroll}
            className={`content-area ${currentTab === 'skins' || currentTab === 'profile' || currentTab === 'chat' || currentTab === 'mods' || currentTab === 'play' || currentTab === 'admin' || currentTab === 'guides' || currentTab === 'screenshots' ? 'no-scroll' : ''}`}
          >
            <div key={currentTab} className="app-page-enter">
              {currentTab === 'servers' && (
                <ServersView
                  settings={settings}
                  isAdmin={isAdmin}
                  onImportFile={setIncomingServerFile}
                  playViewProps={{
                    manifest,
                    activeSeason,
                    settings,
                    account,
                    autoLaunch,
                    onAutoLaunchHandled: () => setAutoLaunch(false),
                    autoSync,
                    onAutoSyncHandled: () => setAutoSync(false),
                    onOpenProfile: () => handleTabChange('profile'),
                    onRefreshManifest: refreshManifest,
                    onModpackSynced: (version, installedModpacks) => {
                      setSettings(prev => ({ ...prev, installedModpacks }));
                      updateSettings({ lastSyncedModpackVersion: version });
                    }
                  }}
                />
              )}

              {currentTab === 'play' && (
                <InstancesView
                  settings={settings}
                  onQuickStart={handleQuickStart}
                  onOpenMods={(instanceId) => {
                    setModsInstanceId(instanceId);
                    handleTabChange('mods');
                  }}
                />
              )}

              {currentTab === 'guides' && (
                <GuidesView
                  isAdmin={isAdmin}
                  manifest={manifest}
                  settings={settings}
                />
              )}

              {currentTab === 'chat' && (
                <ServerChatView
                  available={chatMap.byServer?.[settings.activeServerId]}
                  account={account}
                  settings={settings}
                  manifest={manifest}
                  onOpenProfile={() => handleTabChange('profile')}
                />
              )}

              {currentTab === 'admin' && isAdmin && (
                <AdminPanelView
                  settings={settings}
                  manifest={adminManifest}
                  publishedManifest={adminManifest}
                  manifestReady={adminReady}
                  draft={draft}
                  onUpdateSettings={updateSettings}
                  onDraftChange={handleDraftChange}
                  onPublished={handlePublished}
                  onRefreshManifest={refreshAdminManifest}
                />
              )}

              {(currentTab === 'profile' || currentTab === 'skins') && (
                <ProfileView
                  account={account}
                  onAccountChange={setAccount}
                  isAdmin={isAdmin}
                />
              )}

              {(currentTab === 'mods' || currentTab === 'modrinth') && (
                <ModsManagerView
                  manifest={manifest}
                  settings={settings}
                  initialInstanceId={modsInstanceId}
                  initialTab={currentTab === 'modrinth' ? 'store' : 'installed'}
                />
              )}

              {currentTab === 'screenshots' && <ScreenshotsView />}

              {currentTab === 'settings' && (
                <SettingsView
                  settings={settings}
                  setSettings={setSettings}
                />
              )}

              {currentTab === 'changelog' && (
                <ChangelogModal
                  currentVersion={CURRENT_VERSION}
                  updateCheck={updateCheck}
                  updateInfo={updateInfo}
                  onCheckUpdate={() => checkForUpdates({ manual: true })}
                  onShowUpdate={() => setShowUpdateModal(true)}
                />
              )}
            </div>
          </main>
        </div>
      </div>

      {/* Eigene Dateiauswahl (TV-Modus, Gaming Mode) und Meldung, wohin gespeichert wurde */}
      <FilePicker />

      {/* Zurück-Knopf unten links für Unteransichten */}
      <GlobalBackButton />

      {/* Serverdatei importieren */}
      {incomingServerFile && (
        <ServerImportModal
          data={incomingServerFile}
          onClose={() => setIncomingServerFile(null)}
          onImported={() => {
            setIncomingServerFile(null);
            handleTabChange('servers');
          }}
        />
      )}

      {showSteamModal && <SteamModal onClose={closeSteamModal} />}
      {tour && <Tour steps={tour.steps} isNews={tour.isNews} onFinish={finishTour} />}
      {showCompanion && <CompanionModal onClose={() => setShowCompanion(false)} />}

      {/* KI-Assistent (eigener Key, zeigt Configs, ändert nichts). Ohne Key nur im Admin-Modus sichtbar */}
      {settings?.aiButton !== false && (isAdmin || hasAiKey) && window.electronAPI?.aiConfigAssist && (
        <AiAssistant hidden={tvMode || currentTab === 'settings'} onOpenSettings={() => handleTabChange('settings')} isAdmin={isAdmin} owners={aiOwners(settings)} defaultOwner={`server:${settings?.activeServerId || ''}`} onNavigate={(target) => { const tab = target === 'player' ? 'mods' : 'admin'; if (currentTab !== tab) handleTabChange(tab); }} />
      )}

      {/* Auto-Update Modal */}
      {showUpdateModal && updateInfo && (
        <UpdateModal
          updateInfo={updateInfo}
          onClose={() => {
            dismissedUpdateRef.current = updateInfo.latestVersion;
            setShowUpdateModal(false);
          }}
        />
      )}
    </div>
  );
}
