import React, { useEffect, useRef, useState } from 'react';
import { ListVideo, ImageUp, Save, RefreshCw, AlertCircle, Check, Image as ImageIcon, RotateCcw } from 'lucide-react';
import { BisectService } from '../../services/bisectService';
import { readProperty, writeProperty } from '../../utils/serverProps';
import { pickImageOnClick } from '../../utils/pickImage';

const SIZE = 64;

// Beliebiges Bild mittig quadratisch zuschneiden und auf 64 x 64 bringen. Große Bilder werden schrittweise
// halbiert, das bleibt sauberer als ein Sprung. Kleine Pixelbilder werden hart vergrößert statt verwaschen.
async function toServerIcon(blob) {
  const bitmap = await createImageBitmap(blob);
  let side = Math.min(bitmap.width, bitmap.height);
  const draw = (source, sx, sy, from, to) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = to;
    const context = canvas.getContext('2d');
    context.imageSmoothingEnabled = from > to;
    context.imageSmoothingQuality = 'high';
    context.drawImage(source, sx, sy, from, from, 0, 0, to, to);
    return canvas;
  };
  let canvas = draw(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, Math.max(SIZE, side > SIZE * 2 ? Math.round(side / 2) : SIZE));
  for (side = canvas.width; side > SIZE; side = canvas.width) canvas = draw(canvas, 0, 0, side, side > SIZE * 2 ? Math.round(side / 2) : SIZE);
  return { dataUrl: canvas.toDataURL('image/png'), cropped: bitmap.width !== bitmap.height, original: `${bitmap.width} x ${bitmap.height}` };
}

// Wie der Server in der Minecraft-Serverliste aussieht: Text (motd) und Bild (server-icon.png)
export default function ServerListingCard({ selectedServer, bisectConfig, isConnected }) {
  const serverId = selectedServer?.attributes?.identifier;
  const [text, setText] = useState(null); // null: lädt
  const [saved, setSaved] = useState('');
  const [icon, setIcon] = useState(''); // auf dem Server
  const [picked, setPicked] = useState(null); // { dataUrl, cropped, original }
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null); // { text, error }
  const input = useRef(null);
  const request = useRef(0);

  const load = async () => {
    if (!serverId || !isConnected) return;
    const current = ++request.current;
    setText(null);
    setNote(null);
    setPicked(null);
    setIcon('');
    try {
      const properties = await window.electronAPI.serverFileRead(serverId, 'server.properties');
      if (!properties?.success || properties.text === null) throw new Error(properties?.error || 'Die server.properties ist nicht lesbar.');
      if (current !== request.current) return;
      const motd = readProperty(properties.text, 'motd');
      setText(motd);
      setSaved(motd);
      const res = await window.electronAPI.serverIconGet(serverId);
      if (current === request.current && res?.success) setIcon(res.dataUrl);
    } catch (err) {
      if (current === request.current) setNote({ text: err.message, error: true });
    }
  };

  useEffect(() => { load(); }, [serverId, isConnected]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (event) => {
    const chosen = event.target.files?.[0];
    event.target.value = '';
    if (chosen) takeImage(chosen);
  };

  const takeImage = async (chosen) => {
    setNote(null);
    try {
      setPicked(await toServerIcon(chosen));
    } catch {
      setNote({ text: 'Das Bild konnte nicht gelesen werden.', error: true });
    }
  };

  const textChanged = text !== null && text !== saved;
  const changed = textChanged || Boolean(picked);

  const save = async () => {
    setBusy(true);
    setNote(null);
    try {
      if (textChanged) {
        // Frisch lesen, damit andere Änderungen an der Datei nicht verloren gehen
        const current = await window.electronAPI.serverFileRead(serverId, 'server.properties');
        if (!current?.success || !current.text) throw new Error(current?.error || 'Die server.properties ist nicht lesbar.');
        await BisectService.writeFile(serverId, 'server.properties', writeProperty(current.text, 'motd', text), bisectConfig);
        setSaved(text);
      }
      if (picked) {
        const res = await window.electronAPI.serverIconSet(serverId, picked.dataUrl);
        if (!res?.success) throw new Error(res?.error || 'Das Bild konnte nicht hochgeladen werden.');
        setIcon(picked.dataUrl);
        setPicked(null);
      }
      setNote({ text: 'Gespeichert. Sichtbar wird es nach einem Neustart des Servers.' });
    } catch (err) {
      setNote({ text: err.message, error: true });
    } finally {
      setBusy(false);
    }
  };

  if (!window.electronAPI?.serverIconSet || !serverId || !isConnected) return null;

  const image = picked?.dataUrl || icon;
  const lines = String(text || '').replace(/§./g, '').split('\n').slice(0, 2);

  return (
    <div className="glass-card">
      <div className="listing-head">
        <ListVideo size={20} />
        <h2>Auftritt in der Serverliste</h2>
        <button type="button" className="btn-secondary sfx-btn" onClick={load} disabled={busy} title="Neu vom Server lesen" aria-label="Neu vom Server lesen"><RotateCcw size={13} /></button>
      </div>

      <div className="listing-preview">
        {image ? <img src={image} alt="Server-Bild" width={SIZE} height={SIZE} /> : <span className="listing-noicon"><ImageIcon size={24} /></span>}
        <div className="listing-lines">
          <strong>{selectedServer.attributes.name || 'Minecraft Server'}</strong>
          {lines.map((line, i) => <span key={i}>{line || ' '}</span>)}
        </div>
      </div>

      <label className="listing-field">
        <span>Text unter dem Namen (höchstens zwei Zeilen)</span>
        <textarea
          rows={2}
          value={text ?? ''}
          disabled={text === null || busy}
          placeholder={text === null ? 'Wird geladen …' : 'A Minecraft Server'}
          maxLength={300}
          onChange={(e) => setText(e.target.value.split('\n').slice(0, 2).join('\n'))}
        />
      </label>

      <div className="listing-actions">
        <input ref={input} type="file" accept="image/*" onChange={pick} onClick={(e) => pickImageOnClick(e, takeImage, (text) => setNote({ text, error: true }))} hidden />
        <button type="button" className="btn-secondary sfx-btn" onClick={() => input.current?.click()} disabled={busy}><ImageUp size={13} /><span>Bild wählen</span></button>
        <button type="button" className="btn-primary sfx-btn" onClick={save} disabled={busy || !changed}>
          {busy ? <RefreshCw size={13} className="spin" /> : <Save size={13} />}
          <span>Speichern</span>
        </button>
      </div>

      {picked && <div className="sfx-status"><span>Aus {picked.original} wird 64 x 64{picked.cropped ? ', mittig quadratisch zugeschnitten' : ''}.</span></div>}
      {note && <div className={`sfx-status ${note.error ? 'error' : ''}`}>{note.error ? <AlertCircle size={13} /> : <Check size={13} />}<span>{note.text}</span></div>}
    </div>
  );
}
