import React, { useState } from 'react';
import { ChevronRight, Gamepad2, Globe, Box, X } from 'lucide-react';
import GraphicsSettings from '../../../src/components/common/GraphicsSettings.jsx';
import { api } from '../api/index.js';
// Instanzen, Serververwaltung, Skin-Studio und Steuerung sind die Ansichten des Launchers selbst
import InstancesView from '../../../src/components/InstancesView.jsx';
import ServersView from '../../../src/components/ServersView.jsx';
import ProfileView from '../../../src/components/ProfileView.jsx';
import ServerImportModal from '../../../src/components/ServerImportModal.jsx';
import { ControlsPage } from '../../../src/components/ControlsView.jsx';
import { aiOwners } from '../../../src/utils/aiOwners.js';
import { TopBar } from '../components/Common.jsx';

function Frame({ title, onBack, children }) {
  return (
    <div className="screen admin-embed manage-embed">
      <TopBar title={title} onBack={onBack} />
      {children}
    </div>
  );
}

export function InstancesScreen({ settings, toast, openMods, onBack }) {
  const quickStart = async (serverId) => {
    const res = await api.companion.launchServer(serverId).catch(err => ({ success: false, error: err.message }));
    toast(res?.success ? 'Wird am PC gestartet' : (res?.error || 'Start fehlgeschlagen'));
  };
  return (
    <Frame title="Instanzen" onBack={onBack}>
      <InstancesView settings={settings} onQuickStart={quickStart} onOpenMods={(id) => openMods(`instance:${id}`)} showPlayerNames />
    </Frame>
  );
}

export function ServersScreen({ settings, reloadLists, onBack }) {
  const [incoming, setIncoming] = useState(null);
  return (
    <Frame title="Server verwalten" onBack={onBack}>
      <ServersView settings={settings} isAdmin={Boolean(settings.enableAdminMode)} onImportFile={setIncoming} manageOnly />
      {incoming && <ServerImportModal data={incoming} onClose={() => setIncoming(null)} onImported={() => { setIncoming(null); reloadLists(); }} />}
    </Frame>
  );
}

export function SkinsScreen({ settings, onBack }) {
  const [account, setAccount] = useState(settings.account);
  return (
    <Frame title="Skins" onBack={onBack}>
      <ProfileView account={account} onAccountChange={(next) => setAccount(next)} isAdmin={Boolean(settings.enableAdminMode)} remote />
    </Frame>
  );
}

export function GraphicsScreen({ settings, onBack }) {
  const [open, setOpen] = useState(null); // { key, name }
  if (open) {
    return (
      <Frame title={open.name} onBack={() => setOpen(null)}>
        <GraphicsSettings ownerKey={open.key} canShare={false} />
      </Frame>
    );
  }
  return (
    <div className="screen">
      <TopBar title="Grafik" onBack={onBack} />
      <p className="hint" style={{ margin: '0 4px 12px' }}>Shader, Sichtweite und mehr. Wähle, wofür du sie ändern willst.</p>
      <div className="list">
        {[...aiOwners(settings), ...(settings.enableAdminMode ? [{ key: 'test', name: 'Testinstanz (Modpack)' }] : [])].map(owner => {
          const Icon = owner.key.startsWith('server:') ? Globe : owner.key === 'test' ? Gamepad2 : Box;
          return (
            <button key={owner.key} className="card row" onClick={() => setOpen(owner)}>
              <span className="ico"><Icon size={22} /></span>
              <span className="grow"><div className="title">{owner.name}</div></span>
              <ChevronRight size={18} color="var(--muted)" />
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function ControlsScreen({ settings, onBack }) {
  const [open, setOpen] = useState(null); // { key, name }
  const owners = [
    ...aiOwners(settings),
    ...(settings.enableAdminMode ? [{ key: 'test', name: 'Testinstanz (Modpack)' }] : [])
  ];
  return (
    <div className="screen">
      <TopBar title="Steuerung" onBack={onBack} />
      <p className="hint" style={{ margin: '0 4px 12px' }}>Tasten, Controller und Auswahlrad. Wähle, wofür du sie ändern willst.</p>
      <div className="list">
        {owners.map(owner => {
          const Icon = owner.key.startsWith('server:') ? Globe : owner.key === 'test' ? Gamepad2 : Box;
          return (
            <button key={owner.key} className="card row" onClick={() => setOpen(owner)}>
              <span className="ico"><Icon size={22} /></span>
              <span className="grow"><div className="title">{owner.name}</div></span>
              <ChevronRight size={18} color="var(--muted)" />
            </button>
          );
        })}
      </div>
      {open && <ControlsPage ownerKey={open.key} name={open.name} onClose={() => setOpen(null)} />}
    </div>
  );
}
