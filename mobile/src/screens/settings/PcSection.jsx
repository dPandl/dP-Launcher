import React, { useEffect, useState } from 'react';
import { Download, Gamepad2, RefreshCw } from 'lucide-react';
import { api } from '../../api/index.js';

// Launcher-Update und Steam-Eintrag: beides passiert am PC, angestoßen vom Handy
export default function PcSection({ toast }) {
  const [update, setUpdate] = useState(null);
  const [checking, setChecking] = useState(false);
  const [progress, setProgress] = useState(null); // null: lädt nicht
  const [steam, setSteam] = useState(null);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    api.getSteamInfo?.().then(setSteam).catch(() => {});
    return api.onUpdateProgress?.((percent) => setProgress(Math.round(Number(percent) || 0)));
  }, []);

  const check = async () => {
    setChecking(true);
    try {
      const res = await api.checkForUpdate();
      if (!res?.latestVersion) throw new Error(res?.error || 'Die Prüfung hat nicht geklappt.');
      setUpdate(res);
    } catch (err) {
      toast(err.message);
    } finally {
      setChecking(false);
    }
  };

  const install = async () => {
    if (!window.confirm(`Version ${update.latestVersion} jetzt am PC installieren? Der Launcher startet dabei neu.`)) return;
    setProgress(0);
    const res = await api.downloadAndInstallUpdate().catch(err => ({ success: false, error: err.message }));
    if (res?.success === false) {
      setProgress(null);
      toast(res.error || 'Update fehlgeschlagen');
    }
  };

  const addSteam = async () => {
    setAdding(true);
    const res = await api.addToSteam().catch(err => ({ success: false, error: err.message }));
    setAdding(false);
    toast(res?.success ? 'Zu Steam hinzugefügt. Starte Steam neu, damit der Eintrag erscheint.' : (res?.error || 'Das hat nicht geklappt.'));
    api.getSteamInfo().then(setSteam).catch(() => {});
  };

  return (
    <>
      <div className="group-title">Launcher am PC</div>
      <div className="card field">
        <label>Update <span className="val">{update?.currentVersion || ''}</span></label>
        <span className="hint">
          {progress !== null ? `Wird geladen und installiert: ${progress} %` : !update ? 'Prüft, ob es eine neue Version gibt.' : update.hasUpdate ? `Version ${update.latestVersion} ist verfügbar.` : 'Der Launcher ist aktuell.'}
        </span>
        {update?.hasUpdate
          ? <button className="btn-primary wide" onClick={install} disabled={progress !== null}><Download size={18} />Jetzt installieren</button>
          : <button className="btn-secondary wide" onClick={check} disabled={checking}><RefreshCw size={18} className={checking ? 'spin' : ''} />Nach Update suchen</button>}
      </div>
      {steam?.supported && steam.steamFound && (
        <div className="card field" style={{ marginTop: 10 }}>
          <label>Steam</label>
          <span className="hint">{steam.added ? 'Der Launcher ist in Steam eingetragen.' : 'Den Launcher als Steam-fremdes Spiel eintragen.'}</span>
          <button className="btn-secondary wide" onClick={addSteam} disabled={adding}><Gamepad2 size={18} />{steam.added ? 'Eintrag erneuern' : 'Zu Steam hinzufügen'}</button>
        </div>
      )}
    </>
  );
}
