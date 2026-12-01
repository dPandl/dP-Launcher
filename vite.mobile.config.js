import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Eigenständiger Build der Handy-Oberfläche (Companion). Läuft ohne Electron.
export default defineConfig({
  root: 'mobile',
  base: './',
  plugins: [react()],
  build: { outDir: '../dist-mobile', emptyOutDir: true },
  // Die Handy-Oberfläche nutzt Design und Effekte direkt aus src/ des Launchers
  // Beim Entwickeln gegen den echten Launcher (?live in der Adresse) wird /api an ihn weitergeleitet
  server: { port: 5174, host: true, fs: { allow: ['..'] }, proxy: { '/api': 'http://127.0.0.1:47800' } }
});
