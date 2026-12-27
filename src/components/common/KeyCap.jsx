import React from 'react';
import { Gamepad2, Keyboard } from 'lucide-react';
import { resolveKeyRef, useGuideKeys } from '../../utils/guideKeys.js';
import { UNBOUND, keyLabel, padLabel } from '../../utils/keyNames.js';
import { getInputGlyph } from '../../utils/controllerPrompts';

// Eine Taste im Anleitungstext: Tastatur/Maus und, falls belegt, der Controller-Knopf
export default function KeyCap({ keyId, padId }) {
  const data = useGuideKeys();
  const { key, binding, action, input, hold } = resolveKeyRef(data, keyId, padId);
  const platform = data?.controller?.platform || 'xbox';
  const glyph = input ? getInputGlyph(platform, input) : null;
  const keyText = !key ? null : binding ? keyLabel(binding.key) : data ? 'Nicht belegt' : '…';
  const name = binding?.name || action?.name || key || padId;

  return (
    <span className="guide-keys" title={name}>
      {keyText && (
        <span className={`guide-key ${binding?.key === UNBOUND || (data && !binding) ? 'none' : ''}`}>
          <Keyboard size={12} aria-hidden="true" /><span>{keyText}</span>
        </span>
      )}
      {input && (
        <span className="guide-key pad">
          {glyph ? <img src={glyph} alt="" draggable={false} /> : <Gamepad2 size={12} aria-hidden="true" />}
          <span>{padLabel(input, platform)}{hold ? ' halten' : ''}</span>
        </span>
      )}
      {!keyText && !input && <span className="guide-key none"><Gamepad2 size={12} aria-hidden="true" /><span>Nicht belegt</span></span>}
    </span>
  );
}
