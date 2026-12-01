// Bilder vom Handy für Anleitungen: verkleinern und als Data-URL liefern, wie es der Launcher
// beim Einfügen am PC auch speichert (siehe guides-upload-image in main.js). Fotos vom Handy
// sind sonst mehrere Megabyte groß und würden die Anleitungen aufblähen.
const MAX_SIDE = 1600;
const QUALITY = 0.85;

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Das Bild konnte nicht gelesen werden.')); };
    img.src = url;
  });
}

export async function imageFileToDataUrl(file) {
  if (!file || !/^image\//.test(file.type)) throw new Error('Bitte ein Bild auswählen.');
  // Animierte GIFs bleiben unverändert, beim Verkleinern ginge die Animation verloren
  if (file.type === 'image/gif') {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Das Bild konnte nicht gelesen werden.'));
      reader.readAsDataURL(file);
    });
  }
  const img = await loadImage(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  // PNG behält Transparenz (z. B. Rezept-Screenshots mit Rändern), Fotos werden zu JPEG
  const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
  return canvas.toDataURL(type, QUALITY);
}
