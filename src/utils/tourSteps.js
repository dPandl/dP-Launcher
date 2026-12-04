// Schritte der Einführungstour. Jeder Schritt hat eine feste ID, die sich nie ändern darf:
// Gesehene IDs merkt sich der Launcher (Einstellung tourSeen). Kommt in einem Update ein neuer
// Schritt dazu, sehen Spieler, die die Tour schon kennen, nur diesen neuen Schritt.
//
// target: CSS-Selektor des Elements, das hervorgehoben wird (meist [data-tour="..."]).
// when:   optional, ob der Schritt gerade passt (z. B. nur im Admin-Modus). Passt er nicht,
//         gilt er auch nicht als gesehen und kommt, sobald er passt.
// frame:  Begrüßung und Abschluss, nur bei der ganzen Tour, werden nicht gemerkt.

export const TOUR_STEPS = [
  {
    id: 'welcome', frame: 'start',
    title: 'Willkommen im dP Launcher',
    text: 'In einer Minute zeigen wir dir, was wo ist. Du kannst die Tour jederzeit überspringen und später in den Einstellungen noch einmal ansehen.'
  },
  {
    id: 'nav-play', target: '[data-tour="nav-play"]',
    title: 'Spielen',
    text: 'Deine eigenen Instanzen ohne Server: selbst anlegen oder ein Modpack von Modrinth installieren. Über den Schnellstart kommst du direkt zu deinem zuletzt gespielten Server.'
  },
  {
    id: 'nav-servers', target: '[data-tour="nav-servers"]',
    title: 'Server',
    text: 'Deine Server. Hier fügst du einen Server hinzu (zum Beispiel mit der .dpmcserver-Datei von einem Freund) und startest ihn. Der Launcher lädt dabei automatisch alle Mods, die der Server braucht.'
  },
  {
    id: 'nav-guides', target: '[data-tour="nav-guides"]',
    title: 'Anleitungen',
    text: 'Bauanleitungen, Währungssystem, Steuerung und Tipps zu den Server-Mods. Schau hier zuerst, wenn du etwas nicht weißt.'
  },
  {
    id: 'nav-chat', target: '[data-tour="nav-chat"]',
    title: 'Chat & Karte',
    text: 'Den Server-Chat lesen und schreiben, auch ohne im Spiel zu sein, und die Karte der Welt ansehen.'
  },
  {
    id: 'nav-admin', target: '[data-tour="nav-admin"]', when: ({ isAdmin }) => isAdmin,
    title: 'Server-Admin',
    text: 'Modliste zusammenstellen, in der Testinstanz ausprobieren, auf den Server spielen und für alle veröffentlichen.'
  },
  {
    id: 'nav-mods', target: '[data-tour="nav-mods"]',
    title: 'Mods',
    text: 'Alle installierten Mods, Resourcepacks, Shader und Configs. Eigene Mods kannst du hier dazuholen oder ausschalten.'
  },
  {
    id: 'nav-screenshots', target: '[data-tour="nav-screenshots"]',
    title: 'Screenshots',
    text: 'Deine Screenshots aus dem Spiel, sortiert nach Server und Instanz.'
  },
  {
    id: 'nav-settings', target: '[data-tour="nav-settings"]',
    title: 'Einstellungen',
    text: 'Arbeitsspeicher, Aussehen, Verhalten beim Spielstart und mehr. Hier findest du auch diese Tour wieder.'
  },
  {
    id: 'nav-changelog', target: '[data-tour="nav-changelog"]',
    title: 'Changelog',
    text: 'Was sich in jeder Version des Launchers geändert hat.'
  },
  {
    id: 'account', target: '[data-tour="account"]',
    title: 'Dein Konto',
    text: 'Anmelden mit Microsoft und deinen Skin ändern. Ohne Anmeldung kannst du nicht auf dem Server spielen.'
  },
  {
    id: 'companion', target: '[data-tour="companion"]',
    title: 'Handy-Anbindung',
    text: 'Verbinde dein Handy und steuere den Launcher von dort: Spiel starten, Mods und Configs ansehen.'
  },
  {
    id: 'tv-mode', target: '[data-tour="tv-mode"]',
    title: 'TV-Modus',
    text: 'Vollbild für Fernseher und Steam Deck, bedienbar mit Controller. Beenden mit Esc oder Start.'
  },
  {
    id: 'ai', target: '[data-tour="ai"]',
    title: 'KI-Assistent',
    text: 'Frag die KI nach Configs, Abstürzen oder Einstellungen. Sie zeigt dir, wo du etwas änderst.'
  },
  {
    id: 'done', frame: 'end',
    title: 'Das war es schon',
    text: 'Viel Spaß mit dem dP Launcher! Die Tour findest du jederzeit in den Einstellungen.'
  }
];

const isTracked = (step) => !step.frame;
export const trackedIds = (steps) => steps.filter(isTracked).map(s => s.id);

// Welche Schritte jetzt gezeigt werden. full: alles (erster Start oder "Tour erneut ansehen").
// Sonst nur neue Schritte. Schritte, deren Element gerade fehlt, fallen weg.
export function pickTourSteps({ seen, ctx, full, exists }) {
  const available = TOUR_STEPS.filter(s => (!s.when || s.when(ctx)) && (!s.target || exists(s.target)));
  const neverSeen = !Array.isArray(seen) || seen.length === 0;
  if (full || neverSeen) return { steps: available, isNews: false };
  const fresh = available.filter(s => isTracked(s) && !seen.includes(s.id));
  return { steps: fresh, isNews: fresh.length > 0 };
}
