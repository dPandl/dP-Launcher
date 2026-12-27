// Tasten in Anleitungen: gespeichert wird nur die Aktion, angezeigt die Taste, die beim Leser wirklich belegt ist.
//   {{taste:key.jump}}                        Taste der Aktion, Controller-Knopf automatisch dazu
//   {{taste:key.jump|dpc:crafting}}           Controller-Aktion (Mod dPController) selbst gewählt
//   {{taste:key.jump|-}}                      ohne Controller
//   {{taste:|mod:automobility:horn}}          nur Controller
// Ältere Anleitungen nennen noch Aktionen der Mod Controlify ("controlify:jump"), siehe padIds.
import { useEffect, useSyncExternalStore } from 'react';
import { inputsOnPad } from './keyNames.js';

export const KEY_TOKEN_SOURCE = '\\{\\{taste:([a-zA-Z0-9_.\\-]*)(?:\\|([a-zA-Z0-9_.:/\\-]*))?\\}\\}';
export const keyToken = (key, pad) => `{{taste:${key || ''}${pad ? `|${pad}` : ''}}}`;

// Aktionen von Controlify -> dieselbe Aktion bei dPController. Meist ist das einfach die Minecraft-Taste.
const CONTROLIFY = {
  walk_forward: 'key.forward', walk_backward: 'key.back', strafe_left: 'key.left', strafe_right: 'key.right',
  jump: 'key.jump', sneak: 'key.sneak', toggle_sneak: 'key.sneak', sprint: 'key.sprint', toggle_sprint: 'key.sprint', attack: 'key.attack', use: 'key.use',
  drop: 'key.drop', drop_ingame: 'key.drop', drop_stack: 'key.drop', inventory: 'key.inventory', open_chat: 'key.chat', swap_hands: 'key.swapOffhand', pick_block: 'key.pickItem', pick_block_nbt: 'key.pickItem',
  change_perspective: 'key.togglePerspective', show_player_list: 'key.playerlist', take_screenshot: 'key.screenshot', toggle_hud_visibility: 'key.toggleGui',
  pause: 'dpc:pause', next_slot: 'dpc:hotbar_next', prev_slot: 'dpc:hotbar_prev', radial_menu: 'dpc:radial'
};
const VOICECHAT = { mute_microphone: 'key.mute_microphone', ptt_hold: 'key.push_to_talk', ptt_toggle: 'key.push_to_talk', whisper_hold: 'key.whisper', whisper_toggle: 'key.whisper' };
// Tasten der Tastatur, deren Gegenstück am Controller anders heißt
const PAD_ACTIONS = {
  'key.automobility.toggle_vehicle_high_beams': 'mod:automobility:cycle_lights',
  'key.automobility.toggle_vehicle_left_signal': 'mod:automobility:signal_left',
  'key.automobility.toggle_vehicle_right_signal': 'mod:automobility:signal_right',
  'key.automobility.toggle_vehicle_hazards': 'mod:automobility:hazards'
};
export const autoPadAction = (key) => PAD_ACTIONS[key] || key || '';

// Mögliche heutige Namen zu einer Controller-Aktion aus einer Anleitung, der beste zuerst
export function padIds(id) {
  const [, ns, name] = String(id || '').match(/^([^:]+):(.+)$/) || [];
  if (!ns || ns === 'dpc' || ns === 'mod') return id ? [id] : [];
  if (ns === 'controlify') return CONTROLIFY[name] ? [CONTROLIFY[name]] : [];
  if (ns === 'controlify_modded') return [name, `key.${name}`];
  if (ns === 'voicechat' && VOICECHAT[name]) return [VOICECHAT[name]];
  return [`mod:${ns}:${name}`, `mod:${ns}:${name.replace(/_automobile$/, '')}`];
}

// Welche Aktionen und Tasten ein Tastenzeichen in der Anleitung meint
export function resolveKeyRef(data, keyId, padId) {
  const actions = data?.controller?.actions || [];
  const find = (ids) => ids.map(id => actions.find(a => a.id === id)).find(Boolean) || null;
  const action = padId === '-' ? null : (padId && find(padIds(padId))) || (keyId ? find([autoPadAction(keyId)]) : null);
  // Nur für den Controller geschrieben, aber die Aktion gibt es dort nicht: dann wenigstens die Taste der Tastatur
  const key = keyId || (!action && padId && padId !== '-' ? padIds(padId).find(id => data?.bindings?.some(b => b.id === id)) || '' : '');
  return { key, binding: key ? data?.bindings?.find(b => b.id === key) || null : null, action, ...padInputOf(action, data?.controller?.platform) };
}

// Tasten einer Controller-Aktion am Controller des Lesers. hold: Die Taste wird gehalten (z. B. Inventartaste = Handwerk)
export function padInputOf(action, platform) {
  const input = inputsOnPad(action?.inputs, platform).join(',');
  if (input) return { input, hold: false };
  const held = inputsOnPad(action?.hold?.inputs, platform).join(',');
  return { input: held || null, hold: Boolean(held) };
}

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
