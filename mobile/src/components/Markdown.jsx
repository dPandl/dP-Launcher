import React, { useMemo } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';

// Beschreibungen von Modrinth sind Markdown mit etwas HTML. Immer bereinigen, bevor es angezeigt wird.
export default function Markdown({ source }) {
  const html = useMemo(() => {
    const raw = marked.parse(String(source || ''), { gfm: true, breaks: false, async: false });
    const clean = DOMPurify.sanitize(raw, { USE_PROFILES: { html: true }, FORBID_TAGS: ['style', 'iframe', 'form'] });
    // Links öffnen im Browser neu, ohne die Seite zu verlassen
    return clean.replace(/<a /g, '<a target="_blank" rel="noopener noreferrer" ');
  }, [source]);
  return <div className="md" dangerouslySetInnerHTML={{ __html: html }} />;
}
