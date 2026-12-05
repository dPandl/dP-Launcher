// Markdown der Anleitungen: gemeinsam für den Launcher (GuidesView) und die Handy-Seite,
// damit Anleitungen überall gleich aussehen. Unterstützt Überschriften, Listen, Infoboxen (>),
// **fett**, *kursiv*, `Code`, Links und Bilder mitten im Text. Wie bei Modrinth gibt es Spoiler:
// alles zwischen <details> und </details> (Text und Bilder) ist zugeklappt, bis man es antippt.
//
//   <details>
//   <summary>Rezept: Werkbank</summary>
//   ... beliebiger Inhalt, auch Bilder ...
//   </details>
import React from 'react';
import { Sparkles } from 'lucide-react';
import KeyCap from '../components/common/KeyCap.jsx';
import { KEY_TOKEN_SOURCE } from './guideKeys.js';

// Ein Textabschnitt ohne Spoiler, Zeile für Zeile
function renderBlocks(text, onImageClick) {
  if (!text) return null;

  const lines = text.split('\n');
  const elements = [];
  let currentList = null;
  let listType = null;
  let blockquoteLines = [];

  const flushBlockquote = (key) => {
    if (blockquoteLines.length > 0) {
      elements.push(
        <div key={key} className="guide-callout-box">
          <Sparkles size={18} className="guide-callout-icon" />
          <div className="guide-callout-content">
            {blockquoteLines.map((line, lIdx) => (
              <p key={lIdx} style={{ margin: 0 }}>{formatInline(line)}</p>
            ))}
          </div>
        </div>
      );
      blockquoteLines = [];
    }
  };

  const flushList = (key) => {
    if (currentList) {
      if (listType === 'ol') {
        elements.push(<ol key={key} className="guide-ol">{currentList}</ol>);
      } else {
        elements.push(<ul key={key} className="guide-ul">{currentList}</ul>);
      }
      currentList = null;
      listType = null;
    }
  };

  const formatInline = (str) => {
    const tokens = [];
    const inlineRegex = new RegExp(`${/(!?\[([^\]]*)\]\(([^)]+)\)|\*\*([^*]+)\*\*|\*([^*]+)\*|`([^`]+)`)/.source}|${KEY_TOKEN_SOURCE}`, 'g');
    let match;
    let lastIndex = 0;
    let idx = 0;

    while ((match = inlineRegex.exec(str)) !== null) {
      if (match.index > lastIndex) {
        tokens.push(str.substring(lastIndex, match.index));
      }

      const full = match[0];
      if (full.startsWith('{{')) {
        tokens.push(<KeyCap key={`k-${idx++}`} keyId={match[7]} padId={match[8] || ''} />);
      } else if (full.startsWith('![')) {
        const alt = match[2];
        const src = match[3];
        tokens.push(
          <div key={`img-${idx++}`} className="guide-inline-image-wrap" onClick={() => onImageClick && onImageClick(src, alt)}>
            <img src={src} alt={alt} className="guide-inline-image" loading="lazy" />
            {alt && <span className="guide-image-caption">{alt}</span>}
          </div>
        );
      } else if (full.startsWith('[')) {
        const label = match[2];
        const href = match[3];
        tokens.push(
          <a key={`link-${idx++}`} href={href} target="_blank" rel="noopener noreferrer" className="guide-link">
            {label}
          </a>
        );
      } else if (full.startsWith('**')) {
        tokens.push(<strong key={`b-${idx++}`}>{formatInline(match[4])}</strong>);
      } else if (full.startsWith('*')) {
        tokens.push(<em key={`i-${idx++}`}>{formatInline(match[5])}</em>);
      } else if (full.startsWith('`')) {
        tokens.push(<code key={`c-${idx++}`} className="guide-code">{match[6]}</code>);
      }

      lastIndex = inlineRegex.lastIndex;
    }

    if (lastIndex < str.length) {
      tokens.push(str.substring(lastIndex));
    }

    return tokens.length > 0 ? tokens : str;
  };

  lines.forEach((line, i) => {
    const trimmed = line.trim();

    if (trimmed.startsWith('>')) {
      flushList(`flush-list-${i}`);
      blockquoteLines.push(trimmed.replace(/^>\s*/, ''));
      return;
    } else {
      flushBlockquote(`flush-bq-${i}`);
    }

    if (!trimmed) {
      flushList(`flush-list-blank-${i}`);
      return;
    }

    if (trimmed.startsWith('### ')) {
      flushList(`flush-list-${i}`);
      elements.push(<h3 key={`h3-${i}`} className="guide-h3">{formatInline(trimmed.substring(4))}</h3>);
      return;
    }
    if (trimmed.startsWith('## ')) {
      flushList(`flush-list-${i}`);
      elements.push(<h2 key={`h2-${i}`} className="guide-h2">{formatInline(trimmed.substring(3))}</h2>);
      return;
    }
    if (trimmed.startsWith('# ')) {
      flushList(`flush-list-${i}`);
      elements.push(<h1 key={`h1-${i}`} className="guide-h1">{formatInline(trimmed.substring(2))}</h1>);
      return;
    }

    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      if (listType !== 'ul') {
        flushList(`flush-list-before-ul-${i}`);
        currentList = [];
        listType = 'ul';
      }
      currentList.push(<li key={`li-${i}`}>{formatInline(trimmed.substring(2))}</li>);
      return;
    }

    const olMatch = trimmed.match(/^(\d+)\.\s+(.*)$/);
    if (olMatch) {
      if (listType !== 'ol') {
        flushList(`flush-list-before-ol-${i}`);
        currentList = [];
        listType = 'ol';
      }
      currentList.push(<li key={`li-${i}`}>{formatInline(olMatch[2])}</li>);
      return;
    }

    flushList(`flush-list-${i}`);
    elements.push(<p key={`p-${i}`} className="guide-p">{formatInline(line)}</p>);
  });

  flushBlockquote('final-bq');
  flushList('final-list');

  return elements;
}

// Spoiler-Blöcke aus dem Text lösen: <details><summary>Titel</summary> Inhalt </details>
const SPOILER_RE = /<details[^>]*>\s*(?:<summary[^>]*>([\s\S]*?)<\/summary>)?([\s\S]*?)<\/details>/gi;

export function splitSpoilers(text) {
  const source = String(text || '');
  const parts = [];
  let last = 0;
  for (const match of source.matchAll(SPOILER_RE)) {
    if (match.index > last) parts.push({ type: 'text', text: source.slice(last, match.index) });
    const title = String(match[1] || '').replace(/<[^>]*>/g, '').trim();
    parts.push({ type: 'spoiler', title: title || 'Mehr anzeigen', body: match[2] || '' });
    last = match.index + match[0].length;
  }
  if (last < source.length) parts.push({ type: 'text', text: source.slice(last) });
  return parts;
}

// Markdown einer Anleitung als React-Elemente. onImageClick öffnet ein Bild groß (optional).
export function renderMarkdownContent(text, onImageClick) {
  if (!text) return null;
  return splitSpoilers(text).map((part, i) => (
    part.type === 'spoiler' ? (
      <details key={`spoiler-${i}`} className="guide-spoiler">
        <summary className="guide-spoiler-summary">{part.title}</summary>
        <div className="guide-spoiler-body">{renderBlocks(part.body, onImageClick)}</div>
      </details>
    ) : (
      <React.Fragment key={`text-${i}`}>{renderBlocks(part.text, onImageClick)}</React.Fragment>
    )
  ));
}

// Text an der Cursor-Stelle eines Textfelds einfügen (für die Bild- und Spoiler-Knöpfe in den Editoren)
export function insertAtCursor(value, textarea, snippet) {
  const text = String(value || '');
  const start = textarea && Number.isInteger(textarea.selectionStart) ? textarea.selectionStart : text.length;
  const end = textarea && Number.isInteger(textarea.selectionEnd) ? textarea.selectionEnd : start;
  const before = text.slice(0, start);
  const after = text.slice(end);
  // Blöcke stehen in eigenen Absätzen, sonst klebt das Bild an der Zeile davor
  const lead = before && !before.endsWith('\n\n') ? (before.endsWith('\n') ? '\n' : '\n\n') : '';
  const trail = after && !after.startsWith('\n') ? '\n\n' : '\n';
  const next = before + lead + snippet + trail + after;
  return { value: next, cursor: (before + lead + snippet).length };
}

// Spoiler wie bei Modrinth: zugeklappter Abschnitt mit Titel, darin Text und Bilder
export const SPOILER_TEMPLATE = '<details>\n<summary>Spoiler</summary>\n\nHier kommen Text und Bilder hinein, die erst nach dem Aufklappen sichtbar sind.\n\n</details>';

// Spoiler an der Cursor-Stelle einfügen. Ist Text markiert (gern mit Bildern), kommt genau der in den Spoiler.
export function insertSpoiler(value, textarea) {
  const text = String(value || '');
  const start = textarea && Number.isInteger(textarea.selectionStart) ? textarea.selectionStart : text.length;
  const end = textarea && Number.isInteger(textarea.selectionEnd) ? textarea.selectionEnd : start;
  const selected = text.slice(start, end).trim();
  if (!selected) return insertAtCursor(text, textarea, SPOILER_TEMPLATE);
  const block = `<details>\n<summary>Spoiler</summary>\n\n${selected}\n\n</details>`;
  // Die Markierung wird ersetzt, deshalb so tun, als stünde der Cursor davor und es gäbe keine Auswahl
  const withoutSelection = text.slice(0, start) + text.slice(end);
  return insertAtCursor(withoutSelection, { selectionStart: start, selectionEnd: start }, block);
}
