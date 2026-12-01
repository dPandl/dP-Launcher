import React, { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, ExternalLink, RefreshCw, Smartphone, Wifi, WifiOff, ShieldCheck, Info } from 'lucide-react';
import Dialog from './Dialog';
import { appConfirm } from '../../utils/appDialog';

const cardStyle = {
  borderRadius: '16px',
  background: 'var(--bg-well)',
  border: '1px solid var(--border-card)'
};

// Handy-Anbindung: an- und ausschalten, QR-Code zum Koppeln, Netzwerk und verbundene Geräte
export default function CompanionModal({ onClose }) {
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);
  const [addressIndex, setAddressIndex] = useState(0);
  const [qr, setQr] = useState('');
  const [copied, setCopied] = useState(false);

  const api = window.electronAPI;

  const refresh = useCallback(async () => {
    if (!api?.companionState) return;
    setState(await api.companionState());
  }, [api]);

  // Solange der Dialog offen ist, den Stand regelmäßig holen (verbundene Handys kommen und gehen)
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 2000);
    return () => clearInterval(timer);
  }, [refresh]);

  const address = state?.addresses?.[Math.min(addressIndex, (state?.addresses?.length || 1) - 1)];

  useEffect(() => {
    let cancelled = false;
    if (!address) {
      setQr('');
      return undefined;
    }
    // Der QR-Code enthält das Token hinter dem #, damit es nie in Server-Protokollen landet
    QRCode.toDataURL(address.pairUrl, { margin: 1, width: 260, errorCorrectionLevel: 'M', color: { dark: '#0b0f19', light: '#ffffff' } })
      .then(url => { if (!cancelled) setQr(url); })
      .catch(() => { if (!cancelled) setQr(''); });
    return () => { cancelled = true; };
  }, [address?.pairUrl]);

  const toggle = async () => {
    setBusy(true);
    try {
      setState(await api.companionSetEnabled(!state.enabled));
    } finally {
      setBusy(false);
    }
  };

  const renewToken = async () => {
    const ok = await appConfirm('Alle gekoppelten Handys werden getrennt und müssen den QR-Code neu scannen. Das ist sinnvoll, wenn ein Handy nicht mehr zugreifen soll.', {
      title: 'Neu koppeln?',
      confirmLabel: 'Neu koppeln',
      danger: true
    });
    if (!ok) return;
    setBusy(true);
    try {
      setState(await api.companionNewToken());
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!address) return;
    try {
      await navigator.clipboard.writeText(address.pairUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch { /* Zwischenablage nicht erlaubt */ }
  };

  const running = Boolean(state?.running);
  const clients = state?.clients || 0;

  return (
    <Dialog title="Handy-Anbindung" icon={Smartphone} onClose={onClose} busy={busy} maxWidth="860px">
      <div className="companion-grid">
        {/* Linke Spalte: QR-Code */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '14px' }}>
          <div
            style={{
              width: '100%', padding: '18px', borderRadius: '22px', display: 'flex', alignItems: 'center', justifyContent: 'center',
              background: running ? 'linear-gradient(160deg, rgba(56,189,248,.18), rgba(192,132,252,.18) 55%, rgba(236,72,153,.16))' : 'var(--bg-well)',
              border: '1px solid var(--border-card)', minHeight: '300px'
            }}
          >
            {running && qr ? (
              <img src={qr} alt="QR-Code zum Koppeln des Handys" width={256} height={256} style={{ borderRadius: '14px', boxShadow: '0 10px 30px rgba(0,0,0,.25)' }} />
            ) : (
              <div style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '13.5px', padding: '0 12px' }}>
                <WifiOff size={34} style={{ opacity: 0.6, marginBottom: '8px' }} />
                <div>{running ? 'Kein Netzwerk gefunden. Verbinde den PC mit WLAN oder LAN.' : 'Schalte die Anbindung ein, dann erscheint hier der QR-Code.'}</div>
              </div>
            )}
          </div>
          {running && address && (
            <div style={{ fontSize: '12.5px', color: 'var(--text-muted)', textAlign: 'center', lineHeight: 1.5 }}>
              Mit der Kamera deines Handys scannen. Handy und PC im selben WLAN.
            </div>
          )}
        </div>

        {/* Rechte Spalte: Schalter, Adresse, Status, Hinweise */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', minWidth: 0 }}>
          <div style={{ ...cardStyle, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', padding: '14px 16px' }}>
            <div>
              <div style={{ fontWeight: 800, fontSize: '15px', color: 'var(--text-main)' }}>Anbindung</div>
              <div style={{ fontSize: '12.5px', color: running ? 'var(--ok, #16a34a)' : 'var(--text-muted)', fontWeight: 600, marginTop: '2px' }}>
                {running ? 'Aktiv, erreichbar im Heimnetz' : 'Aus, es ist kein Port offen'}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(state?.enabled)}
              aria-label="Handy-Anbindung"
              disabled={busy || !state}
              onClick={toggle}
              style={{
                position: 'relative', width: '52px', height: '30px', borderRadius: '999px', flexShrink: 0, cursor: 'pointer',
                background: state?.enabled ? 'var(--color-gradient, var(--color-primary))' : 'var(--bg-card)',
                border: `1px solid ${state?.enabled ? 'transparent' : 'var(--border-card)'}`,
                transition: 'background .2s ease'
              }}
            >
              <span
                style={{
                  position: 'absolute', top: '3px', left: state?.enabled ? '25px' : '3px', width: '22px', height: '22px',
                  borderRadius: '50%', background: '#fff', boxShadow: '0 1px 4px rgba(0,0,0,.3)', transition: 'left .2s ease'
                }}
              />
            </button>
          </div>

          {state?.error && (
            <div style={{ fontSize: '13px', color: '#b91c1c', background: 'rgba(220,38,38,.1)', borderRadius: '12px', padding: '10px 12px' }}>
              {state.error}
            </div>
          )}

          {running && address && (
            <div style={{ ...cardStyle, padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ fontSize: '12px', fontWeight: 800, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--text-muted)' }}>Adresse</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <code
                  className="selectable-text"
                  style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', padding: '10px 12px', borderRadius: '12px', background: 'var(--bg-card)', border: '1px solid var(--border-card)', fontSize: '13.5px' }}
                >
                  {address.url}
                </code>
                <button type="button" onClick={copy} title="Link mit Token kopieren" aria-label="Link mit Token kopieren" className="btn-secondary" style={{ padding: '10px 12px', display: 'flex' }}>
                  {copied ? <Check size={16} /> : <Copy size={16} />}
                </button>
              </div>
              {state.addresses.length > 1 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {state.addresses.map((entry, index) => (
                    <button
                      key={entry.address}
                      type="button"
                      className={index === addressIndex ? 'btn-primary' : 'btn-secondary'}
                      onClick={() => setAddressIndex(index)}
                      style={{ padding: '6px 14px', fontSize: '12.5px' }}
                      title={entry.priv ? 'Heimnetz' : 'Anderes Netzwerk, zum Beispiel ein VPN'}
                    >
                      {entry.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div style={{ ...cardStyle, padding: '14px 16px', display: 'flex', alignItems: 'center', gap: '12px' }}>
            <span style={{ width: '36px', height: '36px', borderRadius: '12px', display: 'grid', placeItems: 'center', background: clients > 0 ? 'var(--color-primary-soft)' : 'var(--bg-card)', color: clients > 0 ? 'var(--color-primary)' : 'var(--text-muted)', flexShrink: 0 }}>
              <Wifi size={18} />
            </span>
            <div>
              <div style={{ fontWeight: 700, color: 'var(--text-main)' }}>
                {clients > 0 ? `${clients} ${clients === 1 ? 'Handy ist' : 'Handys sind'} verbunden` : 'Noch kein Handy verbunden'}
              </div>
              <div style={{ fontSize: '12.5px', color: 'var(--text-muted)' }}>Verbindungen werden im Launcher nicht gespeichert.</div>
            </div>
          </div>

          <div style={{ ...cardStyle, padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '12.5px', color: 'var(--text-muted)', lineHeight: 1.5 }}>
            <div style={{ display: 'flex', gap: '8px' }}><ShieldCheck size={15} style={{ flexShrink: 0, marginTop: '2px', color: 'var(--color-primary)' }} /><span>Nur im Heimnetz verwenden. Wer den QR-Code oder den Link hat, kann den Launcher steuern.</span></div>
            <div style={{ display: 'flex', gap: '8px' }}><Info size={15} style={{ flexShrink: 0, marginTop: '2px', color: 'var(--color-primary)' }} /><span>Beim ersten Einschalten fragt Windows nach der Firewall. Erlaube den Zugriff im privaten Netzwerk.</span></div>
          </div>

          {state?.enabled && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', flexWrap: 'wrap' }}>
              {running && state.localUrl && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => api.openExternal(state.localUrl)}
                  title="Die Handy-Oberfläche hier am PC im Browser öffnen (schon gekoppelt)"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}
                >
                  <ExternalLink size={15} />
                  Am PC öffnen
                </button>
              )}
              <button type="button" className="btn-secondary" onClick={renewToken} disabled={busy} style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                <RefreshCw size={15} />
                Neu koppeln
              </button>
            </div>
          )}
        </div>
      </div>
    </Dialog>
  );
}
