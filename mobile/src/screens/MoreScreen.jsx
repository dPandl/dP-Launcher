import React, { useState } from 'react';
import { ChevronRight, Images, MessageSquare, ServerCog, Settings } from 'lucide-react';
import ScreenshotsView from '../../../src/components/ScreenshotsView.jsx';
import ChatScreen from './ChatScreen.jsx';
import SettingsScreen from './SettingsScreen.jsx';
import AdminScreen from './AdminScreen.jsx';
import { useConfigFocus } from '../../../src/utils/configFocus.js';
import { TopBar } from '../components/Common.jsx';
import useChatMapAvailability from '../../../src/utils/useChatMapAvailability.js';

// Die übrigen Bereiche der Launcher-Seitenleiste. Server-Admin erscheint wie im Launcher nur im Admin-Modus.
export default function MoreScreen(props) {
  const [sub, setSub] = useState(null);
  useConfigFocus(() => setSub('admin'), (focus) => focus.target === 'test' || focus.target === 'server');
  const back = () => setSub(null);
  const isAdmin = Boolean(props.settings?.enableAdminMode);
  // Wie im Launcher: "Chat & Karte" nur, wenn ein Server Chat oder Karte hat
  const chatMap = useChatMapAvailability(JSON.stringify((props.settings?.servers || []).map(s => [s.id, s.chatPort, s.mapUrl])));
  const showChat = chatMap.chat || chatMap.map;

  const items = [
    { id: 'screenshots', label: 'Screenshots', sub: 'Ansehen, speichern und teilen', Icon: Images },
    ...(showChat ? [{ id: 'chat', label: 'Chat & Karte', sub: 'Server-Chat und Live-Karte', Icon: MessageSquare }] : []),
    ...(isAdmin ? [{ id: 'admin', label: 'Server-Admin', sub: 'Modliste, Veröffentlichen, Changelog, Konsole', Icon: ServerCog }] : []),
    { id: 'settings', label: 'Einstellungen', sub: 'Design, Arbeitsspeicher, Java, Verhalten', Icon: Settings }
  ];

  if (sub === 'screenshots') return <div className="screen"><ScreenshotsView onBack={back} toast={props.toast} /></div>;
  if (sub === 'chat' && showChat) return <ChatScreen {...props} onBack={back} />;
  if (sub === 'admin' && isAdmin) return <AdminScreen {...props} onBack={back} />;
  if (sub === 'settings') return <SettingsScreen {...props} onBack={back} />;

  return (
    <div className="screen">
      <TopBar title="Mehr" />
      <div className="list">
        {items.map(({ id, label, sub: hint, Icon }) => (
          <button key={id} className="card row" onClick={() => setSub(id)}>
            <span className="ico"><Icon size={22} /></span>
            <span className="grow">
              <div className="title">{label}</div>
              <div className="sub">{hint}</div>
            </span>
            <ChevronRight size={18} color="var(--muted)" />
          </button>
        ))}
      </div>
    </div>
  );
}
