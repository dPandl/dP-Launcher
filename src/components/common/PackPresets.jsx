import React, { useRef, useState } from 'react';
import { Layers, Check, Users, Plus, Pencil, Copy, Trash2, ArrowUp, ArrowDown, X, ImagePlus, ImageOff, Save, RefreshCw, AlertCircle, Send } from 'lucide-react';
import { appConfirm } from '../../utils/appDialog';
import { limitText, limitInput } from '../../utils/limitText';
import { shareConfigFile } from '../admin/ConfigSyncCard';
import { pickImageOnClick } from '../../utils/pickImage';

// Resourcepack-Presets der Mod dPPresets: anlegen, ändern, aktivieren. In der Testinstanz auch an Spieler senden.
const packName = (id) => id.replace(/^file\//, '').replace(/\.zip$/i, '');

// Beliebiges Bild als quadratisches PNG, so wie die Mod Symbole speichert
async function toIcon(file) {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const side = Math.min(bitmap.width, bitmap.height);
  canvas.getContext('2d').drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 128, 128);
  return canvas.toDataURL('image/png');
}

function PackImage({ src }) {
  return src ? <img className="gfx-pack-icon" src={src} alt="" /> : <span className="gfx-pack-icon"><Layers size={15} /></span>;
}

// Bild eines Presets. Lässt es sich nicht anzeigen, kommt das Ersatzbild.
function PresetImage({ src, children }) {
  const [broken, setBroken] = useState('');
  return src && broken !== src ? <img src={src} alt="" onError={() => setBroken(src)} /> : children;
}

function LimitedInput({ value, max, onText, ...props }) {
  const ref = useRef(null);
  return <input ref={ref} type="text" value={value} {...props} onChange={(e) => {
    const next = limitInput(value, e.target.value, e.target.selectionStart ?? e.target.value.length, max);
    if (next.text !== e.target.value) requestAnimationFrame(() => ref.current?.setSelectionRange(next.caret, next.caret));
    onText(next.text);
  }} />;
}

// Bild im Entwurf: iconChange 'keep' (wie in der Datei), 'set' (neu gewählt, steht in icon) oder 'remove'.
// preview ist nur zum Anzeigen und wird nie gespeichert.
const keepIcon = (preset) => ({ iconChange: 'keep', hasIcon: Boolean(preset.icon), preview: preset.iconPreview || '' });

function Editor({ draft, setDraft, choices, onSave, onCancel, busy, setNote }) {
  const free = choices.available.filter(id => !draft.packs.includes(id));
  const patch = (changes) => setDraft(current => current && { ...current, ...changes });
  const pickIcon = async (file) => {
    try {
      const icon = await toIcon(file);
      patch({ iconChange: 'set', icon, hasIcon: true, preview: icon });
      setNote(null);
    } catch {
      setNote({ text: 'Dieses Bild lässt sich nicht öffnen. Wähle ein anderes Bild.', error: true });
    }
  };
  const move = (index, step) => {
    const packs = [...draft.packs];
    [packs[index], packs[index + step]] = [packs[index + step], packs[index]];
    patch({ packs });
  };

  return (
    <section className="gfx-group">
      <h3>{draft.id ? 'Preset bearbeiten' : 'Neues Preset'}</h3>
      <div className="gfx-preset-head">
        <label className="gfx-icon-pick" title="Symbol wählen">
          <PresetImage src={draft.preview}><ImagePlus size={20} /></PresetImage>
          <input type="file" accept="image/*" hidden onClick={(e) => pickImageOnClick(e, pickIcon, (text) => setNote({ text, error: true }))} onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) pickIcon(file);
          }} />
        </label>
        <div className="gfx-preset-fields">
          <LimitedInput placeholder="Name" max={60} value={draft.name} onText={(name) => patch({ name })} />
          <LimitedInput placeholder="Beschreibung (freiwillig)" max={200} value={draft.description} onText={(description) => patch({ description })} />
        </div>
      </div>
      {draft.hasIcon && !draft.preview && <div className="gfx-note"><AlertCircle size={13} /><span>Das Bild lässt sich hier nicht anzeigen. Es bleibt trotzdem erhalten.</span></div>}
      {draft.hasIcon && <button type="button" className="btn-secondary gfx-inline" onClick={() => patch({ iconChange: 'remove', icon: '', hasIcon: false, preview: '' })}><ImageOff size={14} /> Bild entfernen</button>}

      <div className="gfx-sub">Im Preset, oben liegt über unten</div>
      {!draft.packs.length && <div className="gfx-note"><AlertCircle size={13} /><span>Füge unten Packs hinzu.</span></div>}
      {draft.packs.map((id, index) => (
        <div key={id} className="gfx-pack">
          <PackImage src={choices.icons?.[id]} />
          <span>{packName(id)}</span>
          <button type="button" className="btn-secondary" aria-label="Nach oben" disabled={!index} onClick={() => move(index, -1)}><ArrowUp size={14} /></button>
          <button type="button" className="btn-secondary" aria-label="Nach unten" disabled={index === draft.packs.length - 1} onClick={() => move(index, 1)}><ArrowDown size={14} /></button>
          <button type="button" className="btn-secondary" aria-label="Entfernen" onClick={() => patch({ packs: draft.packs.filter(p => p !== id) })}><X size={14} /></button>
        </div>
      ))}
      {choices.current.length > 0 && (
        <button type="button" className="btn-secondary gfx-inline" onClick={() => patch({ packs: choices.current })}><Copy size={14} /> Gerade aktive Packs übernehmen</button>
      )}

      {free.length > 0 && <div className="gfx-sub">Verfügbar</div>}
      {free.map(id => (
        <div key={id} className="gfx-pack free">
          <PackImage src={choices.icons?.[id]} />
          <span>{packName(id)}{!id.startsWith('file/') && <small> aus einer Mod</small>}</span>
          <button type="button" className="btn-secondary" aria-label="Hinzufügen" onClick={() => patch({ packs: [...draft.packs, id] })}><Plus size={14} /></button>
        </div>
      ))}

      <div className="gfx-actions">
        <button type="button" className="btn-secondary" onClick={onCancel} disabled={busy}>Abbrechen</button>
        <button type="button" className="btn-primary" onClick={onSave} disabled={busy || !draft.name.trim() || !draft.packs.length}>
          {busy ? <RefreshCw size={14} className="spin" /> : <Save size={14} />} Preset speichern
        </button>
      </div>
    </section>
  );
}

export default function PackPresets({ ownerKey, presets, choices, reload, setNote }) {
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const admin = ownerKey === 'test';

  const run = async (action, done, failed) => {
    setBusy(true);
    try {
      const res = await action();
      if (!res?.success) { setNote({ text: res?.error || failed, error: true }); return false; }
      await reload();
      setNote({ text: done });
      return res;
    } catch (err) {
      setNote({ text: err.message || failed, error: true });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const edit = (preset) => { setNote(null); setDraft({ id: preset.id, name: preset.name, description: preset.description, packs: preset.packs, ...keepIcon(preset) }); };
  const copy = (preset) => { setNote(null); setDraft({ copyOf: preset.id, name: limitText(`${preset.name} (Kopie)`, 60), description: preset.description, packs: preset.packs, ...keepIcon(preset) }); };

  const save = async () => {
    const { hasIcon, preview, ...preset } = draft;
    if (await run(() => window.electronAPI.savePreset(ownerKey, preset), 'Preset gespeichert.', 'Das Speichern hat nicht geklappt.')) setDraft(null);
  };

  const remove = async (preset) => {
    const sure = await appConfirm(`„${preset.name}“ wird in den Papierkorb gelegt.${admin ? ' Bei Spielern, die es schon haben, bleibt es.' : ''}`, { title: 'Preset löschen?', confirmLabel: 'Löschen', cancelLabel: 'Abbrechen' });
    if (sure) run(() => window.electronAPI.deletePreset(ownerKey, preset.id), 'Preset gelöscht.', 'Das Löschen hat nicht geklappt.');
  };

  const publish = async (preset, activate) => {
    const sure = await appConfirm(activate
      ? `„${preset.name}“ kommt bei jedem Spieler beim nächsten Start an und wird einmal aktiviert. Seine ausgewählten Resourcepacks werden dabei ersetzt. Das wird sofort hochgeladen.`
      : `„${preset.name}“ kommt bei jedem Spieler beim nächsten Start an und kann dort ausgewählt werden. An den aktiven Packs ändert sich nichts. Das wird sofort hochgeladen.`,
    { title: activate ? 'Senden und bei allen aktivieren?' : 'An alle Spieler senden?', confirmLabel: 'Hochladen', cancelLabel: 'Abbrechen' });
    if (!sure) return;
    const res = await run(() => window.electronAPI.publishPreset(preset.id, activate), 'Hochgeladen. Wirkt bei den Spielern beim nächsten Start.', 'Das Hochladen hat nicht geklappt.');
    if (res) shareConfigFile(res.relPath);
  };

  if (draft) return <Editor draft={draft} setDraft={setDraft} choices={choices} onSave={save} onCancel={() => { setDraft(null); setNote(null); }} busy={busy} setNote={setNote} />;

  return (
    <section className="gfx-group">
      <h3>Resourcepack-Presets (dPPresets)</h3>
      {!presets.length && <div className="gfx-note"><AlertCircle size={13} /><span>Noch kein Preset vorhanden.</span></div>}
      {presets.map(preset => (
        <div key={preset.id} className="gfx-preset">
          <PresetImage src={preset.iconPreview}><Layers size={18} /></PresetImage>
          <div className="gfx-preset-text">
            <b>{preset.name}</b>
            <small>{preset.server ? 'Server-Preset, ' : ''}{preset.packs.length} Packs{preset.missing.length ? `, ${preset.missing.length} davon fehlen hier` : ''}{preset.description ? `. ${preset.description}` : ''}</small>
          </div>
          {preset.active
            ? <span className="gfx-active"><Check size={14} /> Aktiv</span>
            : <button type="button" className="btn-primary" disabled={busy} onClick={() => run(() => window.electronAPI.activatePreset(ownerKey, preset.id), `${preset.name} ist aktiv. Gilt beim nächsten Spielstart.`, 'Das hat nicht geklappt.')}>Aktivieren</button>}
          <div className="gfx-preset-tools">
            <button type="button" className="btn-secondary" title="Bearbeiten" aria-label="Bearbeiten" disabled={busy} onClick={() => edit(preset)}><Pencil size={14} /></button>
            <button type="button" className="btn-secondary" title="Duplizieren" aria-label="Duplizieren" disabled={busy} onClick={() => copy(preset)}><Copy size={14} /></button>
            <button type="button" className="btn-secondary" title="Löschen" aria-label="Löschen" disabled={busy} onClick={() => remove(preset)}><Trash2 size={14} /></button>
            {admin && <button type="button" className="btn-secondary" disabled={busy} onClick={() => publish(preset, false)}><Send size={14} /> An Spieler senden</button>}
            {admin && <button type="button" className="btn-secondary" disabled={busy} onClick={() => publish(preset, true)}><Users size={14} /> Senden und aktivieren</button>}
          </div>
        </div>
      ))}
      <button type="button" className="btn-primary gfx-inline" disabled={busy} onClick={() => { setNote(null); setDraft({ name: '', description: '', packs: [], ...keepIcon({}) }); }}><Plus size={14} /> Neues Preset</button>
    </section>
  );
}
