// Lesbare Versionsnummer ohne Minecraft- und Loader-Zusätze: "mc26.3-0.9.4-fabric" -> "0.9.4", "1.12.3+mc26.3" -> "1.12.3"
export function shortVersion(version) {
  if (!version) return '';
  const original = String(version).trim();
  // In Teile zerlegen, Loader-Namen und "mc26.3" weglassen
  let parts = original.split(/[-+_]/).filter(p => p && !/^(fabric|neoforge|forge|quilt|mc\d.*)$/i.test(p));
  // Bleiben mehrere Versionsnummern übrig, ist eine davon die Minecraft-Version (26.x oder 1.16 bis 1.21)
  const isVersion = (p) => /^v?\d+(\.\d+){1,3}$/.test(p);
  const looksLikeMc = (p) => /^(2[5-9]|[3-9]\d)\.\d+(\.\d+)?$/.test(p) || /^1\.(1[6-9]|2[01])(\.\d+)?$/.test(p);
  if (parts.filter(isVersion).length > 1) {
    const withoutMc = parts.filter(p => !(isVersion(p) && looksLikeMc(p)));
    if (withoutMc.some(isVersion)) parts = withoutMc;
  }
  return parts.join('-') || original;
}
