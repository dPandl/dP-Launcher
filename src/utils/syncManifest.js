// Was beim Abgleich an den Hauptprozess geht (sync-server-mods). Das ganze veröffentlichte Manifest wird
// weitergegeben, nicht nur ausgewählte Felder: Sonst kommt eine neue Vorgabe bei den Spielern still nie an.
export function buildSyncManifest(target, { mods, gameVersion, packComplete }) {
  return {
    ...target,
    mods,
    gameVersion,
    packComplete,
    loader: target?.loader || 'fabric',
    // Fehlt eine Mod wegen eines Modrinth-Fehlers, darf nichts weggeräumt werden
    cleanOldMods: target?.cleanOldMods !== false && packComplete
  };
}
