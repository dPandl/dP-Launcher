// Startet die Einführungstour neu (z. B. aus den Einstellungen)
export const TOUR_RESTART_EVENT = 'dp-tour-restart';
export const restartTour = () => window.dispatchEvent(new Event(TOUR_RESTART_EVENT));
