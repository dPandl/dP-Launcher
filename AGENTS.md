# AGENTS.md – dP Launcher

Electron-Minecraft-Server-Launcher (React/Vite). Hauptprozess: `main.js` (+ Helfer im Stamm), Renderer: `src/`, Handy-App: `mobile/`, Companion-Brücke: `companion/`.

## Befehle
- Entwickeln: `npm run electron:dev`
- Bauen/Prüfen: `npm run build` (muss fehlerfrei durchlaufen)
- Windows-Build: `npm run dist:win` · Release: `npm run publish-app` (nur auf ausdrücklichen Wunsch)

## Konventionen
- UI-Texte deutsch, einfache Sprache.
- Icons nur aus `lucide-react` (sonst Heroicons); nie Emojis oder Textzeichen als Icons.
- Vorhandene Bausteine nutzen (`src/components/common`, `src/utils/appDialog.js` …); TV-/Controller-Navigation darf nicht brechen.
- Neue IPC-Handler: in `main.js`, `preload.js` und – falls die Handy-App sie braucht – `companion/bridge.js` ergänzen.
- Commits: deutsch, Conventional Commits (`feat:`, `fix:`, `chore:`); Version + Changelog in `src/releaseNotes.js`.

## Verbote
- Nicht ungefragt committen, pushen oder Releases veröffentlichen.
- Server-Manifest (GitHub-Repo des Servers) nie von Hand ändern – nur über die App.
- `.t3/` nicht anfassen oder committen.
