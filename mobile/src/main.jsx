import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
// Das Design des Launchers selbst: Farben, Knöpfe, Karten, Umschalter, Jahreszeit-Effekte
import '../../src/index.css';
// Nur das Layout fürs Handy (kommt danach und passt die Desktop-Regeln an)
import './styles.css';
import { startSegmented } from '../../src/utils/segmented.js';

// Bis die Einstellungen des Launchers da sind, gilt das System-Design (sonst blitzt der helle Modus auf)
document.documentElement.setAttribute('data-theme', window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');

// Gleitende Pille unter dem aktiven Umschalter, wie im Launcher
startSegmented();

createRoot(document.getElementById('root')).render(<ErrorBoundary><App /></ErrorBoundary>);
