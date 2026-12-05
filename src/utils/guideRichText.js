// Umwandlung zwischen dem gespeicherten Anleitungs-Text (Markdown, siehe guideMarkdown.jsx) und dem
// Editor zum direkten Schreiben (TipTap). Gespeichert wird weiter Markdown, damit bestehende
// Anleitungen, die Leseansicht und ältere Launcher-Versionen unverändert funktionieren.
import { marked } from 'marked';
import { KEY_TOKEN_SOURCE, keyToken } from './guideKeys.js';

// ─── Markdown -> HTML für den Editor ────────────────────────────────────────

// Spoiler wie bei Modrinth: <details><summary>Titel</summary> ... </details>.
// Der Editor erwartet den Inhalt in einem eigenen Container (data-type="detailsContent").
function wrapDetailsContent(root) {
  root.querySelectorAll('details').forEach(details => {
    if (details.querySelector(':scope > div[data-type="detailsContent"]')) return;
    const content = document.createElement('div');
    content.setAttribute('data-type', 'detailsContent');
    [...details.childNodes].forEach(node => {
      if (node.nodeType === 1 && node.tagName === 'SUMMARY') return;
      content.appendChild(node);
    });
    if (!content.innerHTML.trim()) content.innerHTML = '<p></p>';
    details.appendChild(content);
    if (!details.querySelector(':scope > summary')) {
      const summary = document.createElement('summary');
      summary.textContent = 'Spoiler';
      details.prepend(summary);
    }
  });
}

export function markdownToEditorHtml(markdown) {
  const source = String(markdown || '').replace(new RegExp(KEY_TOKEN_SOURCE, 'g'), (_m, key, pad) => `<span data-key-ref data-key="${key}" data-pad="${pad || ''}"></span>`);
  const html = marked.parse(source, { gfm: true, breaks: true, async: false });
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  wrapDetailsContent(root);
  return root.innerHTML;
}

// ─── Editor (TipTap-JSON) -> Markdown zum Speichern ─────────────────────────

function inlineToMarkdown(nodes = []) {
  return nodes.map(node => {
    if (node.type === 'hardBreak') return '\n';
    if (node.type === 'image') return `![${cleanAlt(node.attrs?.alt)}](${node.attrs?.src || ''})`;
    if (node.type !== 'text' && node.type !== 'keyRef') return inlineToMarkdown(node.content);
    let text = node.type === 'keyRef' ? keyToken(node.attrs?.key, node.attrs?.pad) : node.text || '';
    const marks = node.marks || [];
    const link = marks.find(m => m.type === 'link');
    if (marks.some(m => m.type === 'code')) text = `\`${text}\``;
    if (marks.some(m => m.type === 'bold')) text = `**${text}**`;
    if (marks.some(m => m.type === 'italic')) text = `*${text}*`;
    if (link?.attrs?.href) text = `[${text}](${link.attrs.href})`;
    return text;
  }).join('');
}

const cleanAlt = (alt) => String(alt || 'Bild').replace(/[[\]()]/g, '').trim() || 'Bild';
const plainText = (node) => (node?.type === 'text' ? node.text || '' : (node?.content || []).map(plainText).join(''));

// Ein Listenpunkt: seine Absätze in einer Zeile (die Leseansicht kennt keine verschachtelten Listen)
function listItemText(item) {
  return (item.content || []).map(child => (
    child.type === 'paragraph' || child.type === 'heading'
      ? inlineToMarkdown(child.content)
      : blocksToMarkdown([child]).replace(/\n+/g, ' ')
  )).join(' ').trim();
}

function blocksToMarkdown(nodes = []) {
  const out = [];
  for (const node of nodes) {
    switch (node.type) {
      case 'paragraph': {
        const text = inlineToMarkdown(node.content);
        if (text.trim()) out.push(text);
        break;
      }
      case 'heading':
        out.push(`${'#'.repeat(Math.min(3, Math.max(1, node.attrs?.level || 2)))} ${inlineToMarkdown(node.content)}`);
        break;
      case 'bulletList':
        out.push((node.content || []).map(item => `- ${listItemText(item)}`).join('\n'));
        break;
      case 'orderedList':
        out.push((node.content || []).map((item, i) => `${(node.attrs?.start || 1) + i}. ${listItemText(item)}`).join('\n'));
        break;
      case 'blockquote':
        // Infobox: jede Zeile mit "> "
        out.push(blocksToMarkdown(node.content).split('\n').filter(Boolean).map(line => `> ${line}`).join('\n'));
        break;
      case 'image':
        out.push(`![${cleanAlt(node.attrs?.alt)}](${node.attrs?.src || ''})`);
        break;
      case 'details': {
        const summary = (node.content || []).find(c => c.type === 'detailsSummary');
        const content = (node.content || []).find(c => c.type === 'detailsContent');
        const title = plainText(summary).trim() || 'Spoiler';
        out.push(`<details>\n<summary>${title}</summary>\n\n${blocksToMarkdown(content?.content)}\n\n</details>`);
        break;
      }
      default:
        if (node.content) out.push(blocksToMarkdown(node.content));
    }
  }
  return out.filter(Boolean).join('\n\n');
}

export function editorJsonToMarkdown(json) {
  return blocksToMarkdown(json?.content || []);
}
