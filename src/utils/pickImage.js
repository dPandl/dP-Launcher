// Für <input type="file">-Bildfelder: Im TV-Modus und im Gaming Mode die eigene Dateiauswahl statt des Systemfensters.
// Als onClick des Feldes benutzen; sonst öffnet das Feld wie gewohnt.
export async function pickImageOnClick(event, onFile, onError) {
  if (window.electronAPI?.useOwnFilePicker?.() !== true) return;
  event.preventDefault();
  const result = await window.electronAPI.pickImageFile();
  if (result?.error) onError?.(result.error);
  else if (result?.data) onFile(new File([result.data], result.name, { type: result.type }));
}
