import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink, Map as MapIcon, MessageSquare, Send } from 'lucide-react';
import { api } from '../api/index.js';
// Derselbe Chat-Dienst wie im Launcher (KOKOTO WebChat auf dem Server), dieselbe Adresse, dieselbe Karte
import { chatBridge } from '../../../src/services/chatBridgeService.js';
import { getActiveServer, resolveServerAddress, splitServerAddress } from '../../../src/utils/serverAddress.js';
import { normalizeMapUrl } from '../../../src/utils/mapUrl.js';
import { Empty, Segmented, TopBar } from '../components/Common.jsx';
import useChatMapAvailability from '../../../src/utils/useChatMapAvailability.js';

// Wie "Chat & Karte" im Launcher
export default function ChatScreen({ onBack, toast, settings, manifest }) {
  const activeServer = getActiveServer(settings);
  const mapUrl = normalizeMapUrl(manifest?.serverMapUrl) || normalizeMapUrl(activeServer?.mapUrl);
  const [tab, setTab] = useState('chat');
  // Nur zeigen, was der Server hat (wie im Launcher)
  const available = useChatMapAvailability(activeServer?.id).byServer?.[activeServer?.id];
  const showChatTab = (available ? available.chat !== false : true) || !mapUrl;
  const showMapTab = Boolean(mapUrl);
  useEffect(() => {
    if (tab === 'chat' && !showChatTab && showMapTab) setTab('map');
    if (tab === 'map' && !showMapTab) setTab('chat');
  }, [showChatTab, showMapTab, tab]);
  const [messages, setMessages] = useState(() => chatBridge.getMessages());
  const [bridgeStatus, setBridgeStatus] = useState(chatBridge.status);
  const [account, setAccount] = useState(null);
  const [text, setText] = useState('');
  const end = useRef(null);

  useEffect(() => {
    api.getAccount().then(setAccount).catch(() => {});
    // Gleiche Verbindung wie ServerChatView im Launcher
    const serverAddress = resolveServerAddress(settings, manifest);
    chatBridge.connect(splitServerAddress(serverAddress).host || null, Number(activeServer?.chatPort || settings?.chatPort) || null);
    const off = chatBridge.subscribe((event) => {
      if (event.type === 'status') setBridgeStatus(event.status);
      else setMessages([...chatBridge.getMessages()]);
    });
    return () => { off(); chatBridge.disconnect(); };
  }, [activeServer?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [messages.length, tab]);

  async function send(e) {
    e.preventDefault();
    const value = text.trim();
    if (!value) return;
    setText('');
    try {
      await chatBridge.sendMessage(account, value);
    } catch (err) {
      setText(value);
      toast(err.message || 'Nachricht nicht gesendet');
    }
  }

  const statusText = { connected: 'Verbunden', connecting: 'Verbinde ...', disconnected: 'Nicht verbunden' }[bridgeStatus] || bridgeStatus;

  return (
    <div className="screen fill">
      <TopBar title="Chat & Karte" onBack={onBack} right={<span className={`chip ${bridgeStatus === 'connected' ? 'ok' : ''}`}>{statusText}</span>} />
      {showChatTab && showMapTab && (
        <Segmented
          value={tab}
          onChange={setTab}
          options={[{ id: 'chat', label: 'Chat', Icon: MessageSquare }, { id: 'map', label: 'Karte', Icon: MapIcon }]}
        />
      )}

      {tab === 'chat' && (
        <>
          <div className="chat">
            {messages.length === 0 && (
              <Empty Icon={MessageSquare} text={bridgeStatus === 'connected' ? 'Noch keine Nachrichten.' : 'Der Chat-Dienst des Servers ist nicht erreichbar.'} />
            )}
            {messages.map(m => {
              const own = account?.name && m.sender === account.name;
              if (m.type === 'system') return <div key={m.id} className="chat-system">{m.text}</div>;
              return (
                <div key={m.id} className={`bubble ${own ? 'own' : ''}`}>
                  {!own && <div className="who">{m.sender}</div>}
                  {m.text}<span className="time">{m.timestamp}</span>
                </div>
              );
            })}
            <div ref={end} />
          </div>
          <form className="composer" onSubmit={send}>
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Nachricht schreiben" aria-label="Nachricht" enterKeyHint="send" />
            <button type="submit" disabled={!text.trim()} aria-label="Senden"><Send size={20} /></button>
          </form>
        </>
      )}

      {tab === 'map' && !mapUrl && <Empty Icon={MapIcon} text="Für diesen Server ist keine Karte hinterlegt." />}
      {tab === 'map' && mapUrl && (
        <>
          <iframe className="mapframe" src={mapUrl} title="Server-Karte" />
          <a className="btn-secondary wide" style={{ marginTop: 10, textDecoration: 'none' }} href={mapUrl} target="_blank" rel="noreferrer">
            <ExternalLink size={18} />Im Browser öffnen
          </a>
        </>
      )}
    </div>
  );
}
