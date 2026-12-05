import React from 'react';
import { Gamepad2, Keyboard } from 'lucide-react';
import { autoPadAction, padInputOf, useGuideKeys } from '../../utils/guideKeys.js';
import { UNBOUND, keyLabel, padLabel } from '../../utils/keyNames.js';
import { getInputGlyph } from '../../utils/controllerPrompts';

// Eine Taste im Anleitungstext: Tastatur/Maus und, falls belegt, der Controller-Knopf
export default function KeyCap({ keyId, padId }) {
  const data = useGuideKeys();
  const binding = keyId ? data?.bindings?.find(b => b.id === keyId) : null;
  const wanted = padId === '-' ? '' : padId || autoPadAction(keyId);
  const action = wanted ? data?.controller?.actions?.find(a => a.id === wanted) : null;
  const input = padInputOf(action);
  const platform = data?.controller?.platform || 'xbox';
  const glyph = input ? getInputGlyph(platform, input) : null;
  const keyText = !keyId ? null : binding ? keyLabel(binding.key) : data ? 'Nicht belegt' : '…';
  const name = binding?.name || action?.name || keyId || padId;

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
          <span>{padLabel(input, platform)}</span>
        </span>
      )}
      {!keyText && !input && <span className="guide-key none"><Gamepad2 size={12} aria-hidden="true" /><span>Nicht belegt</span></span>}
    </span>
  );
}
