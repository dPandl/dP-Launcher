import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../api/index.js';
// Der Server-Admin des Launchers selbst: Entwurf, Mods entdecken, Testen & Veröffentlichen, Changelog,
// Server & Repository, Server-Konsole und Configs. Nichts davon ist nachgebaut.
import AdminPanelView from '../../../src/components/AdminPanelView.jsx';
import { defaultManifest as defaultLocalManifest } from '../../../src/defaultManifest.js';
import { TopBar } from '../components/Common.jsx';

// Gleiche Datenversorgung wie in src/App.jsx (loadAdminData, refreshAdminManifest, handleDraftChange, handlePublished)
export default function AdminScreen({ settings, updateSettings, reloadLists, onBack }) {
  const [adminManifest, setAdminManifest] = useState(defaultLocalManifest);
  const [adminReady, setAdminReady] = useState(false);
  const [draft, setDraft] = useState(null);

  const loadAdminData = useCallback(async () => {
    setAdminReady(false);
    try {
      const [result, savedDraft] = await Promise.all([api.fetchPublishedModpackAdmin(), api.getModpackDraft()]);
      setAdminManifest(result?.manifest || defaultLocalManifest);
      setDraft(savedDraft || null);
    } catch (err) {
      console.warn('Admin-Daten konnten nicht geladen werden:', err);
    }
    setAdminReady(true);
  }, []);

  useEffect(() => {
    loadAdminData();
    const offDraft = api.onModpackDraftUpdated((next) => { if (next) setDraft(next); });
    const offServers = api.onServersChanged(() => loadAdminData());
    return () => { offDraft(); offServers(); };
  }, [loadAdminData]);

  const refreshAdminManifest = async () => {
    let latest = null;
    try {
      const result = await api.fetchPublishedModpackAdmin();
      latest = result?.manifest || null;
      if (latest) setAdminManifest(latest);
    } catch (err) {
      console.warn('Modliste des Admin-Servers konnte nicht geladen werden:', err);
    }
    reloadLists();
    return latest;
  };

  const handleDraftChange = async (nextDraft) => {
    const result = await api.saveModpackDraft(nextDraft);
    if (!result?.success) throw new Error(result?.error || 'Entwurf nicht gespeichert');
    setDraft(nextDraft);
  };

  const handlePublished = ({ manifest: published, draft: updatedDraft }) => {
    setAdminManifest(published);
    setDraft(updatedDraft);
    reloadLists();
  };

  return (
    <div className="screen admin-embed">
      <TopBar title="Server-Admin" onBack={onBack} />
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
    </div>
  );
}
