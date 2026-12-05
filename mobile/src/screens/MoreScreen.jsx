import React, { useState } from 'react';
import { Boxes, ChevronRight, Globe, Images, Keyboard, MessageSquare, ServerCog, Settings, Shirt, Monitor } from 'lucide-react';
import { ControlsScreen, GraphicsScreen, InstancesScreen, ServersScreen, SkinsScreen } from './ManageScreen.jsx';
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
    { id: 'instances', label: 'Instanzen', sub: 'Erstellen, bearbeiten, Modpacks installieren', Icon: Boxes },
    { id: 'manage', label: 'Server verwalten', sub: 'Hinzufügen, bearbeiten, teilen, zurücksetzen', Icon: Globe },
    { id: 'skins', label: 'Skins', sub: 'Skin wechseln und eigene Skins speichern', Icon: Shirt },
    { id: 'graphics', label: 'Grafik', sub: 'Shader, Sichtweite und mehr', Icon: Monitor },
    { id: 'controls', label: 'Steuerung', sub: 'Tasten, Controller und Auswahlrad', Icon: Keyboard },
    { id: 'screenshots', label: 'Screenshots', sub: 'Ansehen, speichern und teilen', Icon: Images },
    ...(showChat ? [{ id: 'chat', label: 'Chat & Karte', sub: 'Server-Chat und Live-Karte', Icon: MessageSquare }] : []),
    ...(isAdmin ? [{ id: 'admin', label: 'Server-Admin', sub: 'Modliste, Veröffentlichen, Changelog, Konsole', Icon: ServerCog }] : []),
    { id: 'settings', label: 'Einstellungen', sub: 'Design, Arbeitsspeicher, Java, Verhalten', Icon: Settings }
  ];

  if (sub === 'instances') return <InstancesScreen {...props} onBack={back} />;
  if (sub === 'manage') return <ServersScreen {...props} onBack={back} />;
  if (sub === 'skins') return <SkinsScreen {...props} onBack={back} />;
  if (sub === 'graphics') return <GraphicsScreen {...props} onBack={back} />;
  if (sub === 'controls') return <ControlsScreen {...props} onBack={back} />;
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
