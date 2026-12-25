import { showDialog } from './appDialog';

/**
 * Fragt, ob schon installierte Fassungen derselben Mod ersetzt werden sollen.
 * @param {Object[]} mods - `needsConfirm` aus instanceMods.js
 * @returns {Promise<boolean>}
 */
export const confirmModReplace = async (mods, instanceName) => {
  const version = (value) => (value ? ` (Version ${value})` : '');
  const describe = (mod) => {
    const installed = mod.old.map(old => `${old.file}${version(old.version)}${old.disabled ? ', deaktiviert' : ''}`).join(' und ');
    const lines = [`Installiert: ${installed}. Neu: ${mod.newFile}${version(mod.newVersion)}.`];
    if (mod.old.some(old => old.newer)) lines.push('Achtung: Die neue Datei ist älter als die installierte.');
    for (const old of mod.old.filter(item => item.otherMod)) lines.push(`Achtung: ${old.file} ist eine andere Mod (${old.otherMod}).`);
    return lines.join(' ');
  };
  const older = mods.some(mod => mod.old.some(old => old.newer));
  const answer = await showDialog({
    title: older ? 'Durch ältere Version ersetzen?' : 'Installierte Mod ersetzen?',
    message: `${mods.length === 1 ? 'Diese Mod liegt' : 'Diese Mods liegen'} schon ${instanceName ? `in „${instanceName}“` : 'in der Instanz'}:`,
    items: mods.map(mod => ({ title: mod.name, text: describe(mod) })),
    outro: 'Die alten Dateien werden gelöscht, die neuen sind danach aktiv. Bei „Abbrechen“ ändert sich nichts.',
    confirmLabel: 'Ersetzen',
    cancelLabel: 'Abbrechen',
    danger: true,
    icon: 'warning'
  });
  return answer === true;
};
