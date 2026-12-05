import React from 'react';

import { Node, NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react';
import KeyCap from './KeyCap.jsx';

function KeyRefView({ node }) {
  return (
    <NodeViewWrapper as="span" className="guide-key-node">
      <KeyCap keyId={node.attrs.key} padId={node.attrs.pad} />
    </NodeViewWrapper>
  );
}

// Eine Taste im Editor: ein festes Stück im Text, gespeichert als {{taste:...}}
export const KeyRef = Node.create({
  name: 'keyRef',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes() {
    return {
      key: { default: '', parseHTML: el => el.getAttribute('data-key') || '', renderHTML: a => ({ 'data-key': a.key }) },
      pad: { default: '', parseHTML: el => el.getAttribute('data-pad') || '', renderHTML: a => ({ 'data-pad': a.pad }) }
    };
  },
  parseHTML() { return [{ tag: 'span[data-key-ref]' }]; },
  renderHTML({ HTMLAttributes }) { return ['span', { 'data-key-ref': '', ...HTMLAttributes }]; },
  addNodeView() { return ReactNodeViewRenderer(KeyRefView, { as: 'span' }); }
});
