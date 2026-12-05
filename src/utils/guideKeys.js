// Tasten in Anleitungen: gespeichert wird nur die Aktion, angezeigt die Taste, die beim Leser wirklich belegt ist.
//   {{taste:key.jump}}                        Taste der Aktion, Controller-Knopf automatisch dazu
//   {{taste:key.jump|controlify:jump}}        Controller-Aktion selbst gewählt
//   {{taste:key.jump|-}}                      ohne Controller
//   {{taste:|automobility:horn_automobile}}   nur Controller
import { useEffect, useSyncExternalStore } from 'react';

export const KEY_TOKEN_SOURCE = '\\{\\{taste:([a-zA-Z0-9_.\\-]*)(?:\\|([a-z0-9_.:/\\-]*))?\\}\\}';
export const keyToken = (key, pad) => `{{taste:${key || ''}${pad ? `|${pad}` : ''}}}`;

// Controlify benennt viele Aktionen anders als Minecraft und die Mods
const PAD_ACTIONS = {
  'key.forward': 'controlify:walk_forward', 'key.back': 'controlify:walk_backward', 'key.left': 'controlify:strafe_left', 'key.right': 'controlify:strafe_right',
  'key.jump': 'controlify:jump', 'key.sneak': 'controlify:sneak', 'key.sprint': 'controlify:sprint', 'key.attack': 'controlify:attack', 'key.use': 'controlify:use',
  'key.drop': 'controlify:drop', 'key.inventory': 'controlify:inventory', 'key.chat': 'controlify:open_chat', 'key.swapOffhand': 'controlify:swap_hands',
  'key.pickItem': 'controlify:pick_block', 'key.togglePerspective': 'controlify:change_perspective', 'key.playerlist': 'controlify:show_player_list',
  'key.screenshot': 'controlify:take_screenshot', 'key.toggleGui': 'controlify:toggle_hud_visibility',
  'key.automobility.toggle_vehicle_high_beams': 'automobility:cycle_lights_automobile',
  'key.automobility.toggle_vehicle_left_signal': 'automobility:signal_left_automobile',
  'key.automobility.toggle_vehicle_right_signal': 'automobility:signal_right_automobile',
  'key.automobility.toggle_vehicle_hazards': 'automobility:hazards_automobile',
  'key.mute_microphone': 'voicechat:mute_microphone'
};
export const autoPadAction = (key) => PAD_ACTIONS[key] || '';

// dPAutomobility legt seine Controller-Standards erst im Spiel fest (ModernControlifyAdapter.java), in den Dateien steht nichts
const CODE_DEFAULTS = Object.fromEntries(Object.entries({
  accelerate: 'axis/right_trigger', brake: 'axis/left_trigger', drift: 'button/south', steer_left: 'axis/left_stick_left', steer_right: 'axis/left_stick_right',
  horn: 'button/left_stick', cycle_lights: 'button/dpad_up', signal_left: 'button/west', signal_right: 'button/east', hazards: 'button/dpad_down', change_camera: 'button/right_shoulder'
}).map(([name, input]) => [`automobility:${name}_automobile`, `controlify:${input}`]));

// Belegung einer Controller-Aktion: die eigene, sonst der bekannte Standard der Mod
export const padInputOf = (action) => {
  const input = action ? action.input ?? CODE_DEFAULTS[action.id] : null;
  return input && input !== 'empty' ? input : null;
};

let state = { data: null, loadedAt: 0 };
let loading = false;
let fetcher = () => window.electronAPI?.getGuideKeys?.();
const listeners = new Set();

// Die Handy-Seite holt die Daten über ihre Verbindung zum PC
export function setGuideKeyFetcher(next) { fetcher = next; }

export async function refreshGuideKeys(force = false) {
  if (loading || (!force && Date.now() - state.loadedAt < 15000)) return;
  loading = true;
  try {
    const res = await fetcher();
    state = { data: res?.success ? res : state.data, loadedAt: Date.now() };
  } catch (err) {
    console.warn('Tastenbelegung nicht lesbar:', err.message);
    state = { ...state, loadedAt: Date.now() };
  } finally {
    loading = false;
    listeners.forEach(listener => listener());
  }
}

const subscribe = (listener) => { listeners.add(listener); return () => listeners.delete(listener); };

export function useGuideKeys() {
  const snapshot = useSyncExternalStore(subscribe, () => state);
  useEffect(() => {
    refreshGuideKeys();
    // Nach dem Spielen oder Umbelegen steht beim Zurückkommen die neue Taste da
    const onFocus = () => refreshGuideKeys();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);
  return snapshot.data;
}
