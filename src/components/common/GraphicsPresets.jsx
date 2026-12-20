import React, { useCallback, useEffect, useState } from 'react';
import { SlidersHorizontal, Check, Plus, Pencil, Trash2, RefreshCw, Save, Send, Play, Server, User, UserPlus, Clock, Info } from 'lucide-react';
import { appConfirm, appPrompt } from '../../utils/appDialog';

// Voreinstellungen nur für Grafikwerte (nicht die Resourcepack-Presets). Spieler: Server-Presets des Admins und eigene.
// Testinstanz: Der Admin pflegt hier die Server-Presets und lädt sie hoch.
export default function GraphicsPresets({ ownerKey, groups, unsaved, saveAll, discard, setNote }) {
  const admin = ownerKey === 'test';
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const res = await window.electronAPI?.listGraphicsPresets?.(ownerKey);
    setList(res?.success ? res : { own: [], server: [], admin: [], published: null, applied: null });
    if (!res?.success) setNote({ text: res?.error || 'Die Voreinstellungen sind nach einem Neustart des Launchers verfügbar.', error: true });
  }, [ownerKey, setNote]);

  useEffect(() => { refresh(); }, [refresh]);

  const current = Object.fromEntries(groups.flatMap(g => g.settings).map(s => [s.id, s.value]));
  // Vorgemerkte Werte kommen erst beim nächsten Spielstart, sie sind keine Abweichung
  const pending = new Set(list?.pending || []);
  // Wie viele Werte des Presets seitdem anders sind
  const differs = (preset) => Object.values(preset.values || {}).flatMap(v => Object.entries(v)).filter(([id, value]) => id in current && current[id] !== value && !pending.has(id)).length;

  const run = async (action, done, failed) => {
    setBusy(true);
    try {
      const res = await action();
      if (!res?.success) { setNote({ text: res?.error || failed, error: true }); return false; }
      await refresh();
      setNote({ text: done(res) });
      return res;
    } catch (err) {
      setNote({ text: err.message || failed, error: true });
      return false;
    } finally {
      setBusy(false);
    }
  };

  // Ungespeichertes zuerst speichern. Klappt das nicht, gibt es keinen Preset-Schritt.
  const withSave = async (action) => {
    if (unsaved) {
      const saved = await saveAll();
      if (!saved.success) return saved;
    }
    return action();
  };

  const edit = (scope, action, extra = {}) => window.electronAPI.editGraphicsPreset({ ownerKey, scope, action, ...extra });

  const create = async (scope) => {
    const name = await appPrompt(`${unsaved ? 'Deine ungespeicherten Änderungen werden zuerst gespeichert. ' : ''}Der aktuelle Stand der Grafikwerte wird als Preset abgelegt. Rechnerabhängige Werte wie Vollbild oder Threads sind nicht dabei.`, { title: 'Neues Preset', placeholder: 'z. B. Niedrig', confirmLabel: 'Speichern' });
    if (name == null) return;
    run(() => withSave(() => edit(scope, 'create', { name })), () => 'Preset gespeichert.', 'Das Speichern hat nicht geklappt.');
  };

  const rename = async (scope, preset) => {
    const name = await appPrompt('Neuer Name für das Preset.', { title: 'Umbenennen', value: preset.name, confirmLabel: 'Umbenennen' });
    if (name == null) return;
    run(() => edit(scope, 'rename', { id: preset.id, name }), () => 'Umbenannt.', 'Das Umbenennen hat nicht geklappt.');
  };

  const update = async (scope, preset) => {
    const sure = await appConfirm(`${unsaved ? 'Deine ungespeicherten Änderungen werden zuerst gespeichert. ' : ''}„${preset.name}“ wird mit dem aktuellen Stand der Grafikwerte überschrieben.`, { title: 'Preset aktualisieren?', confirmLabel: 'Überschreiben', cancelLabel: 'Abbrechen' });
    if (sure) run(() => withSave(() => edit(scope, 'update', { id: preset.id })), () => 'Preset aktualisiert.', 'Das Aktualisieren hat nicht geklappt.');
  };

  const remove = async (scope, preset) => {
    const sure = await appConfirm(`„${preset.name}“ wird gelöscht.${scope === 'admin' ? ' Bei den Spielern verschwindet es erst nach dem Hochladen.' : ''}`, { title: 'Preset löschen?', confirmLabel: 'Löschen', cancelLabel: 'Abbrechen' });
    if (sure) run(() => edit(scope, 'delete', { id: preset.id }), () => 'Preset gelöscht.', 'Das Löschen hat nicht geklappt.');
  };

  const apply = async (scope, preset) => {
    if (unsaved) {
      const sure = await appConfirm('Du hast ungespeicherte Änderungen. Sie gehen verloren, wenn du das Preset anwendest.', { title: 'Preset anwenden?', confirmLabel: 'Anwenden', cancelLabel: 'Abbrechen' });
      if (!sure) return;
    }
    const res = await run(() => window.electronAPI.applyGraphicsPreset({ ownerKey, scope, id: preset.id }), (r) => {
      if (r.count && r.pending) return `„${preset.name}“ angewendet. ${r.pending} ${r.pending === 1 ? 'Wert wird' : 'Werte werden'} beim nächsten Spielstart angewendet.`;
      if (r.count) return `„${preset.name}“ angewendet.`;
      if (r.pending) return `„${preset.name}“: Wird beim nächsten Spielstart angewendet.`;
      return `„${preset.name}“ passte schon.`;
    }, 'Das Anwenden hat nicht geklappt.');
    if (res) await discard();
  };

  const publish = async () => {
    const sure = await appConfirm('Die Presets aus dieser Liste ersetzen die Server-Presets bei allen Spielern. Das wird sofort hochgeladen.', { title: 'Presets hochladen?', confirmLabel: 'Hochladen', cancelLabel: 'Abbrechen' });
    if (sure) run(() => window.electronAPI.publishGraphicsPresets(), (r) => `Hochgeladen (${r.count}). Spieler sehen sie nach der nächsten Modpack-Prüfung.`, 'Das Hochladen hat nicht geklappt.');
  };

  if (!list) return <div className="gfx-note"><RefreshCw size={13} className="spin" /><span>Wird gelesen …</span></div>;

  const row = (scope, preset, { manage }) => {
    const active = list.applied?.id === preset.id && (list.applied.source === scope);
    const changed = active ? differs(preset) : 0;
    return (
      <div key={`${scope}-${preset.id}`} className="gfx-preset">
        <SlidersHorizontal size={18} />
        <div className="gfx-preset-text">
          <span className="gfx-preset-name"><b>{preset.name}</b>
            {admin && list.defaultId === preset.id && <span className="gfx-active"><UserPlus size={13} />Für neue Spieler</span>}
            {active && pending.size > 0 && <span className="gfx-preset-badge changed" title={`${pending.size} Werte folgen, sobald die Mods ihre Dateien angelegt haben`}><Clock size={13} /> Wird beim nächsten Spielstart angewendet</span>}
            {active && !changed && !pending.size && <span className="gfx-active"><Check size={13} />Angewendet</span>}
            {active && changed > 0 && <span className="gfx-preset-badge changed" title={`${changed} Werte weichen ab`}>Angewendet, geändert</span>}
          </span>
        </div>
        <button type="button" className="btn-secondary" disabled={busy} onClick={() => apply(scope, preset)}><Play size={14} /> Anwenden</button>
        {manage && (
          <div className="gfx-preset-tools">
            {admin && list.defaultId !== preset.id && (
              <button type="button" className="btn-secondary" disabled={busy} onClick={() => run(() => edit('admin', 'default', { id: preset.id }), () => `„${preset.name}“ gilt für neue Spieler, sobald du hochlädst.`, 'Das Festlegen hat nicht geklappt.')}><UserPlus size={14} /> Für neue Spieler</button>
            )}
            <button type="button" className="btn-secondary" disabled={busy} onClick={() => update(scope, preset)}><Save size={14} /> Mit aktuellem Stand überschreiben</button>
            <button type="button" className="btn-secondary" disabled={busy} onClick={() => rename(scope, preset)}><Pencil size={14} /> Umbenennen</button>
            <button type="button" className="btn-secondary" disabled={busy} onClick={() => remove(scope, preset)}><Trash2 size={14} /> Löschen</button>
          </div>
        )}
      </div>
    );
  };

  const adminChanged = admin && (JSON.stringify((list.admin || []).map(({ id, name, values }) => ({ id, name, values }))) !== JSON.stringify(list.published || []) || (list.defaultId || null) !== (list.publishedDefaultId || null));

  return (
    <>
      {admin ? (
        <section className="gfx-group">
          <h3><Server size={14} style={{ verticalAlign: '-2px' }} /> Presets für die Spieler</h3>
          <div className="gfx-note"><SlidersHorizontal size={13} /><span>Ein Preset hält den aktuellen Stand der Reiter fest, ungespeicherte Änderungen werden dabei mitgespeichert. „Anwenden“ setzt es in der Testinstanz zum Testen. Neue Spieler bekommen das Preset „Für neue Spieler“ (ohne Auswahl das Preset „Standard“).</span></div>
          {unsaved > 0 && <div className="gfx-note"><Info size={13} /><span>Ungespeicherte Änderungen: {unsaved}</span></div>}
          <div className="gfx-presets-list">
            {list.admin.map(p => row('admin', p, { manage: true }))}
            {!list.admin.length && <div className="gfx-note"><span>Noch keine Presets.</span></div>}
          </div>
          <div className="gfx-actions">
            <button type="button" className="btn-secondary" disabled={busy} onClick={() => create('admin')}><Plus size={14} /> Aktuellen Stand als Preset speichern</button>
            <button type="button" className="btn-primary" disabled={busy || !adminChanged} onClick={publish}>{busy ? <RefreshCw size={14} className="spin" /> : <Send size={14} />} An Spieler hochladen</button>
          </div>
          {adminChanged && <div className="gfx-note"><span>Die Liste ist noch nicht hochgeladen.</span></div>}
        </section>
      ) : (
        <>
          {unsaved > 0 && <div className="gfx-note"><Info size={13} /><span>Ungespeicherte Änderungen: {unsaved}</span></div>}
          {list.server.length > 0 && (
            <section className="gfx-group">
              <h3><Server size={14} style={{ verticalAlign: '-2px' }} /> Vom Server</h3>
              <div className="gfx-presets-list">{list.server.map(p => row('server', p, { manage: false }))}</div>
            </section>
          )}
          <section className="gfx-group">
            <h3><User size={14} style={{ verticalAlign: '-2px' }} /> Eigene</h3>
            <div className="gfx-presets-list">
              {list.own.map(p => row('own', p, { manage: true }))}
              {!list.own.length && <div className="gfx-note"><span>Du hast noch keine eigenen Presets. Sie gelten nur auf diesem Gerät.</span></div>}
            </div>
            <div className="gfx-actions">
              <button type="button" className="btn-secondary" disabled={busy} onClick={() => create('own')}><Plus size={14} /> Aktuellen Stand als Preset speichern</button>
            </div>
          </section>
        </>
      )}
    </>
  );
}
