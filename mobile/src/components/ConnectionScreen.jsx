import React from 'react';
import { Loader, QrCode, RefreshCw, WifiOff } from 'lucide-react';
import { api } from '../api/index.js';

const CONTENT = {
  connecting: { Icon: Loader, spin: true, title: 'Verbinde mit dem PC ...', steps: [] },
  offline: {
    Icon: WifiOff,
    title: 'PC nicht erreichbar',
    steps: [
      'Läuft der Launcher am PC?',
      'Ist die Handy-Anbindung dort eingeschaltet (Handy-Symbol oben)?',
      'Sind Handy und PC im selben WLAN?'
    ]
  },
  unauthorized: {
    Icon: QrCode,
    title: 'Handy noch nicht gekoppelt',
    steps: [
      'Öffne den Launcher am PC.',
      'Tippe oben auf das Handy-Symbol und schalte die Anbindung ein.',
      'Scanne den QR-Code mit der Kamera deines Handys.'
    ]
  }
};

export default function ConnectionScreen({ kind }) {
  const { Icon, spin, title, steps } = CONTENT[kind];
  const expired = kind === 'unauthorized' && api.companion.hasToken();

  return (
    <div className="screen conn-screen">
      <span className="ico big"><Icon size={34} className={spin ? 'spin' : ''} /></span>
      <h1>{title}</h1>
      {expired && <p className="hint-box">Die gespeicherte Kopplung gilt nicht mehr. Der Launcher hat vermutlich neu gekoppelt.</p>}
      {steps.length > 0 && (
        <ol className="steps">
          {steps.map(step => <li key={step}>{step}</li>)}
        </ol>
      )}
      {kind !== 'connecting' && (
        <button className="btn-primary wide" style={{ marginTop: 20, maxWidth: 320 }} onClick={() => (kind === 'offline' ? api.companion.reconnect() : api.companion.retry())}>
          <RefreshCw size={18} />Erneut versuchen
        </button>
      )}
    </div>
  );
}
