import React, { useRef, useState } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import { Details, DetailsContent, DetailsSummary } from '@tiptap/extension-details';
import {
  Bold, ChevronsDownUp, Heading2, Heading3, ImagePlus, Italic, Keyboard, Link as LinkIcon, List, ListOrdered,
  Loader, MessageSquareQuote, Redo2, Undo2
} from 'lucide-react';
import { editorJsonToMarkdown, markdownToEditorHtml } from '../../utils/guideRichText.js';
import { KeyRef } from './keyRefNode.jsx';
import KeyPickerDialog from './KeyPickerDialog.jsx';

// Anleitungen direkt in der fertigen Ansicht schreiben (wie in Word oder bei Modrinth), ohne ## oder lange Bild-Adressen.
// Gemeinsam für den Launcher und die Handy-Seite. Gespeichert wird weiter das bisherige Markdown.
//
// value        Markdown des Kapitels (nur beim Öffnen gelesen, für ein anderes Kapitel neu einbinden: key ändern)
// onChange     bekommt das Markdown nach jeder Änderung
// onPickImage  async () => { src, alt } | null   (PC: Dateidialog, Handy: Galerie/Kamera)
// promptLink   async (vorbelegt) => Adresse | null
export default function GuideRichEditor({ value, onChange, onPickImage, promptLink, placeholder = 'Schreibe die Anleitung ...' }) {
  const [addingImage, setAddingImage] = useState(false);
  const [pickingKey, setPickingKey] = useState(false);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        // Diese Formate kennt die Leseansicht nicht, deshalb gibt es sie im Editor nicht
        codeBlock: false,
        horizontalRule: false,
        strike: false,
        underline: false,
        link: { openOnClick: false, autolink: true }
      }),
      Image.configure({ allowBase64: true, inline: false }),
      // Spoiler wie bei Modrinth: Titel plus zugeklappter Inhalt (Text und Bilder)
      Details.configure({ persist: true, HTMLAttributes: { class: 'guide-spoiler' } }),
      DetailsSummary.configure({ HTMLAttributes: { class: 'guide-spoiler-summary' } }),
      DetailsContent.configure({ HTMLAttributes: { class: 'guide-spoiler-body' } }),
      KeyRef
    ],
    content: markdownToEditorHtml(value),
    // Damit die Knöpfe zeigen, was an der Cursor-Stelle aktiv ist (fett, Liste ...)
    shouldRerenderOnTransaction: true,
    immediatelyRender: true,
    editorProps: { attributes: { class: 'guide-rich-content', 'aria-label': placeholder } },
    onUpdate: ({ editor: ed }) => onChangeRef.current?.(editorJsonToMarkdown(ed.getJSON()))
  });

  if (!editor) return null;

  const addImage = async () => {
    if (!onPickImage || addingImage) return;
    setAddingImage(true);
    try {
      const picked = await onPickImage();
      if (picked?.src) editor.chain().focus().setImage({ src: picked.src, alt: picked.alt || 'Bild' }).run();
    } finally {
      setAddingImage(false);
    }
  };

  const setLink = async () => {
    const current = editor.getAttributes('link').href || '';
    const ask = promptLink || (async (preset) => window.prompt('Adresse des Links', preset));
    const href = await ask(current);
    if (href === null || href === undefined) return;
    if (!String(href).trim()) editor.chain().focus().extendMarkRange('link').unsetLink().run();
    else editor.chain().focus().extendMarkRange('link').setLink({ href: String(href).trim() }).run();
  };

  // Markierter Inhalt kommt in den Spoiler, sonst entsteht ein leerer zum Füllen.
  // Der Titel heißt erst "Spoiler" und ist markiert, damit man ihn gleich überschreiben kann.
  const addSpoiler = () => {
    editor.chain().focus().setDetails().run();
    const { $from } = editor.state.selection;
    if ($from.parent.type.name === 'detailsSummary' && $from.parent.content.size === 0) {
      const from = $from.pos;
      editor.chain().insertContent('Spoiler').setTextSelection({ from, to: from + 'Spoiler'.length }).run();
    }
  };

  const tools = [
    { id: 'h2', label: 'Überschrift', Icon: Heading2, run: () => editor.chain().focus().toggleHeading({ level: 2 }).run(), active: editor.isActive('heading', { level: 2 }) },
    { id: 'h3', label: 'Zwischenüberschrift', Icon: Heading3, run: () => editor.chain().focus().toggleHeading({ level: 3 }).run(), active: editor.isActive('heading', { level: 3 }) },
    { id: 'bold', label: 'Fett', Icon: Bold, run: () => editor.chain().focus().toggleBold().run(), active: editor.isActive('bold') },
    { id: 'italic', label: 'Kursiv', Icon: Italic, run: () => editor.chain().focus().toggleItalic().run(), active: editor.isActive('italic') },
    { id: 'key', label: 'Taste einfügen', Icon: Keyboard, run: () => setPickingKey(true), text: 'Taste' },
    { id: 'ul', label: 'Aufzählung', Icon: List, run: () => editor.chain().focus().toggleBulletList().run(), active: editor.isActive('bulletList') },
    { id: 'ol', label: 'Nummerierte Liste', Icon: ListOrdered, run: () => editor.chain().focus().toggleOrderedList().run(), active: editor.isActive('orderedList') },
    { id: 'quote', label: 'Infobox', Icon: MessageSquareQuote, run: () => editor.chain().focus().toggleBlockquote().run(), active: editor.isActive('blockquote') },
    { id: 'link', label: 'Link', Icon: LinkIcon, run: setLink, active: editor.isActive('link') },
    ...(onPickImage ? [{ id: 'image', label: 'Bild einfügen', Icon: addingImage ? Loader : ImagePlus, run: addImage, spin: addingImage }] : []),
    { id: 'spoiler', label: 'Spoiler (markierter Inhalt wird aufklappbar)', Icon: ChevronsDownUp, run: addSpoiler, active: editor.isActive('details') },
    { id: 'undo', label: 'Rückgängig', Icon: Undo2, run: () => editor.chain().focus().undo().run(), disabled: !editor.can().undo() },
    { id: 'redo', label: 'Wiederholen', Icon: Redo2, run: () => editor.chain().focus().redo().run(), disabled: !editor.can().redo() }
  ];

  return (
    <div className="guide-rich-editor">
      <div className="guide-rich-toolbar" role="toolbar" aria-label="Formatierung">
        {tools.map(({ id, label, Icon, run, active, disabled, spin, text }) => (
          <button
            key={id}
            type="button"
            title={label}
            aria-label={label}
            aria-pressed={active ? true : undefined}
            className={`guide-rich-tool ${active ? 'active' : ''} ${text ? 'with-text' : ''}`}
            disabled={disabled}
            // Klicks auf die Leiste sollen die Auswahl im Text nicht aufheben
            onMouseDown={(e) => e.preventDefault()}
            onClick={run}
          >
            <Icon size={16} className={spin ? 'spin' : ''} />
            {text && <span>{text}</span>}
          </button>
        ))}
      </div>
      <EditorContent editor={editor} className="guide-reading-prose guide-rich-body" />
      {pickingKey && (
        <KeyPickerDialog
          onClose={() => setPickingKey(false)}
          onPick={(attrs) => {
            setPickingKey(false);
            editor.chain().focus().insertContent([{ type: 'keyRef', attrs }, { type: 'text', text: ' ' }]).run();
          }}
        />
      )}
    </div>
  );
}
