// Persönliche Dateien der Controller-Mod dPController: eigene Tasten, Skin-Verlauf mit Konto-UUID, Infos über den PC.
// Sie dürfen nie an andere Spieler gehen, egal auf welchem Weg, und kommen auch von niemandem an.

// Pfad vereinheitlichen: Schrägstriche, Groß-/Kleinschreibung, "./", "..", sowie Punkte und Leerzeichen am Ende,
// die Windows beim Öffnen weglässt
function parts(rel) {
  const out = [];
  for (const raw of String(rel ?? '').normalize('NFKC').toLowerCase().split(/[\\/]+/)) {
    const part = raw.split(':')[0].replace(/[. ]+$/, '').trimStart();
    if (raw.trim() === '..') out.pop();
    else if (part) out.push(part);
  }
  return out;
}

// true für config/dpcontroller.json (auch Sicherungen davon), config/dpcontroller/… und .dpcontroller/…,
// mit und ohne "config/" davor
export function isPrivateConfig(rel) {
  const list = parts(rel);
  return list.some((part, i) => part === '.dpcontroller' || part.startsWith('dpcontroller.json') || /^dpcont~\d/.test(part)
    || (part === 'dpcontroller' && (i === 0 || list[i - 1] === 'config')));
}

const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

// Vorgaben ohne die früheren Schlüssel der Mod Controlify
export function cleanControls(controls) {
  if (!isObject(controls)) return {};
  const { controller: _controller, radial: _radial, ...rest } = controls;
  return rest;
}

// Manifest, wie es veröffentlicht werden darf (letzte Sperre direkt vorm Hochladen)
export function cleanManifest(manifest) {
  if (!isObject(manifest)) return manifest;
  const out = { ...manifest };
  for (const key of ['configs', 'configOnce']) {
    if (isObject(out[key])) out[key] = Object.fromEntries(Object.entries(out[key]).filter(([rel]) => !isPrivateConfig(rel)));
  }
  if (Array.isArray(out.configForce)) out.configForce = out.configForce.filter(rel => !isPrivateConfig(rel));
  if (isObject(out.controls)) out.controls = cleanControls(out.controls);
  return out;
}
