import React, { useState } from 'react';
import { Image, Package, Sun } from 'lucide-react';

const FALLBACK = { mods: Package, resourcepacks: Image, shaderpacks: Sun };

// Zeigt das Projekt-Icon. Fehlt es oder lädt es nicht, erscheint ein passendes Symbol.
export default function ProjectIcon({ src, category = 'mods', size = 44 }) {
  const [failed, setFailed] = useState(false);
  const Fallback = FALLBACK[category] || Package;
  const box = { width: size, height: size, borderRadius: Math.round(size * 0.27) };

  if (!src || failed) {
    return <span className="ico" style={box}><Fallback size={Math.round(size * 0.48)} /></span>;
  }
  return <img className="ico-img" style={box} src={src} alt="" loading="lazy" onError={() => setFailed(true)} />;
}
