import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Check, Plus, Trash2 } from 'lucide-react';
import { TopBar } from '../../components/Common.jsx';
import GuideRichEditor from '../../../../src/components/common/GuideRichEditor.jsx';
import GuideAiButton from '../../../../src/components/common/GuideAiDialog.jsx';
import { imageFileToDataUrl } from '../../utils/imageFile.js';
import Sheet from '../../components/Sheet.jsx';

// Kurze Vorschau eines Kapitels in der Liste: ohne Bilder, Spoiler-Markierungen und Formatzeichen
function chapterPreview(content) {
  const text = String(content || '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\{\{taste:[^}]*\}\}/g, 'Taste')
    .replace(/[#*_`>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text ? text.slice(0, 60) : 'Noch leer';
}

const slugify = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');

// Neue Anleitung im selben Aufbau wie im Launcher (GuidesView): id, title, summary, Zeitstempel, Kapitel
function blankGuide(allGuides) {
  const stamp = Date.now();
  return {
    id: `guide-${stamp}`,
    modSlug: '',
    title: '',
    iconUrl: '',
    summary: '',
    createdAt: stamp,
    updatedAt: stamp,
    chapters: [{ id: `chap-${stamp}-0`, title: '1. Einstieg & Grundlagen', content: '', images: [] }],
    _taken: allGuides.map(g => g.id)
  };
}

// Anleitungen schreiben und bearbeiten (nur für Server-Admins), gespeichert wird wie im Launcher die ganze Liste
export default function GuideEditor({ guide, isNew, allGuides, onSave, onCancel, onDelete, toast }) {
  const [draft, setDraft] = useState(() => (isNew ? blankGuide(allGuides) : JSON.parse(JSON.stringify(guide))));
  const [editingChapter, setEditingChapter] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, setSaving] = useState(false);
  const [aiRevision, setAiRevision] = useState(0);

  const set = (patch) => setDraft(d => ({ ...d, ...patch }));
  const chapters = draft.chapters || [];

  const updateChapter = (id, patch) => set({ chapters: chapters.map(c => (c.id === id ? { ...c, ...patch } : c)) });
  const moveChapter = (index, delta) => {
    const next = [...chapters];
    const [item] = next.splice(index, 1);
    next.splice(index + delta, 0, item);
    set({ chapters: next });
  };
  const addChapter = () => {
    const stamp = Date.now();
    const chapter = { id: `chap-${stamp}-${chapters.length}`, title: `${chapters.length + 1}. Neues Kapitel`, content: '', images: [] };
    set({ chapters: [...chapters, chapter] });
    setEditingChapter(chapter.id);
  };

  async function save() {
    const title = draft.title.trim();
    if (!title) {
      toast('Die Anleitung braucht einen Titel');
      return;
    }
    const { _taken, ...clean } = draft;
    let id = clean.id;
    // Neue Anleitungen bekommen wie im Launcher eine lesbare, eindeutige ID aus dem Titel
    if (isNew) {
      const base = slugify(title) || id;
      id = base;
      for (let n = 2; (_taken || []).includes(id); n++) id = `${base}-${n}`;
    }
    setSaving(true);
    await onSave({ ...clean, id, title, summary: clean.summary.trim(), updatedAt: Date.now() });
    setSaving(false);
  }

  const chapter = chapters.find(c => c.id === editingChapter);

  // Wie im Launcher-Editor: Bild an der Stelle einfügen, an der der Cursor steht
  // Bild aus der Galerie oder Kamera des Handys, verkleinert (siehe imageFile.js)
  const pickImage = () => new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      try {
        const src = await imageFileToDataUrl(file);
        resolve({ src, alt: (file.name || 'Bild').replace(/\.[^.]+$/, '') || 'Bild' });
      } catch (err) {
        toast(err.message);
        resolve(null);
      }
    };
    input.click();
  });

  if (chapter) {
    return (
      <div className="screen fill">
        <TopBar title="Kapitel" onBack={() => setEditingChapter(null)} />
        <input type="text" className="editor-title" value={chapter.title} onChange={(e) => updateChapter(chapter.id, { title: e.target.value })} placeholder="Kapitel-Titel" aria-label="Kapitel-Titel" />
        {/* Direkt in der fertigen Ansicht schreiben, derselbe Editor wie im Launcher */}
        <GuideAiButton
          guideTitle={draft.title}
          chapter={chapter}
          modSlug={chapter.modSlug || draft.modSlug}
          onApply={(content) => { updateChapter(chapter.id, { content }); setAiRevision(n => n + 1); }}
        />
        <GuideRichEditor
          key={`${chapter.id}:${aiRevision}`}
          value={chapter.content}
          onChange={(content) => updateChapter(chapter.id, { content })}
          onPickImage={pickImage}
        />
        <button className="btn-primary wide" style={{ marginTop: 10 }} onClick={() => setEditingChapter(null)}><Check size={18} />Fertig</button>
      </div>
    );
  }

  return (
    <>
      <div className="screen">
        <TopBar title={isNew ? 'Neue Anleitung' : 'Anleitung bearbeiten'} onBack={onCancel} />

        <div className="card field">
          <label>Titel</label>
          <input type="text" value={draft.title} onChange={(e) => set({ title: e.target.value })} placeholder="z. B. Create Mod" aria-label="Titel" />
          <label>Kurzbeschreibung</label>
          <input type="text" value={draft.summary} onChange={(e) => set({ summary: e.target.value })} placeholder="Worum geht es?" aria-label="Kurzbeschreibung" />
        </div>

        <div className="group-title">Kapitel</div>
        <div className="list">
          {chapters.map((c, i) => (
            <div key={c.id} className="card row">
              <button className="grow" style={{ textAlign: 'left' }} onClick={() => setEditingChapter(c.id)}>
                <div className="title">{c.title || 'Ohne Titel'}</div>
                <div className="sub">{chapterPreview(c.content)}</div>
              </button>
              <button className="icon-btn" disabled={i === 0} onClick={() => moveChapter(i, -1)} aria-label="Nach oben"><ArrowUp size={17} /></button>
              <button className="icon-btn" disabled={i === chapters.length - 1} onClick={() => moveChapter(i, 1)} aria-label="Nach unten"><ArrowDown size={17} /></button>
              <button className="icon-btn" disabled={chapters.length === 1} onClick={() => set({ chapters: chapters.filter(x => x.id !== c.id) })} aria-label="Kapitel löschen"><Trash2 size={17} /></button>
            </div>
          ))}
        </div>
        <button className="btn-secondary wide" style={{ marginTop: 10 }} onClick={addChapter}><Plus size={18} />Kapitel hinzufügen</button>

        <p className="hint" style={{ margin: '14px 4px 0' }}>
          Gespeichert wird zuerst auf dem PC, für alle Spieler sichtbar erst nach "Veröffentlichen".
        </p>

        {onDelete && (
          <button className="btn-secondary wide" style={{ marginTop: 14, color: 'var(--err)' }} onClick={() => setConfirmDelete(true)}><Trash2 size={18} />Anleitung löschen</button>
        )}
      </div>

      <div className="dock">
        <button className="btn-primary wide" disabled={saving} onClick={save}><Check size={20} />{saving ? 'Speichert ...' : 'Speichern'}</button>
      </div>

      {confirmDelete && (
        <Sheet title="Anleitung löschen?" onClose={() => setConfirmDelete(false)}>
          <p style={{ margin: '0 0 16px', color: 'var(--muted)' }}>"{draft.title}" wird mit allen Kapiteln gelöscht. Das lässt sich nicht rückgängig machen.</p>
          <button className="btn-stop-hero wide" onClick={() => { setConfirmDelete(false); onDelete(); }}><Trash2 size={18} />Löschen</button>
          <button className="btn-secondary wide" style={{ marginTop: 10 }} onClick={() => setConfirmDelete(false)}>Abbrechen</button>
        </Sheet>
      )}
    </>
  );
}
