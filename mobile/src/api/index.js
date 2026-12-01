// Die Handy-Seite benutzt dasselbe window.electronAPI wie die Launcher-Oberfläche am PC.
// Im echten Betrieb (die Seite kommt vom Launcher) läuft es über remote.js zum PC.
// Mit ?demo in der Adresse, oder beim Entwickeln mit "npm run dev:mobile", zeigt der Mock Beispieldaten.
// Beim Entwickeln gegen den echten Launcher: ?live anhängen (der Entwicklungsserver leitet /api an ihn weiter).
import { createMockApi } from './mock.js';
import { createRemoteApi } from './remote.js';

const params = new URLSearchParams(location.search);
const useMock = params.has('demo') || (import.meta.env.DEV && !params.has('live'));

export const api = useMock ? createMockApi() : createRemoteApi();

// Module aus dem Launcher (z. B. der Chat) greifen auf window.electronAPI zu und funktionieren so unverändert
window.electronAPI = api;
