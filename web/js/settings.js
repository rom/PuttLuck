// Player settings, stored in localStorage: language, key bindings, look,
// sound and gameplay options, own courses and the last round's setup.

import { N_, t } from './i18n.js';

const KEY = 'puttluck.settings.v1';

/** Bindable actions and their default keys (KeyboardEvent.code). */
export const ACTIONS = [
  { id: 'left', label: N_('Aim left (menus: left)'), group: N_('Putting'), keys: ['ArrowLeft', 'KeyA'] },
  { id: 'right', label: N_('Aim right (menus: right)'), group: N_('Putting'), keys: ['ArrowRight', 'KeyD'] },
  { id: 'fineLeft', label: N_('Fine aim left'), group: N_('Putting'), keys: ['KeyQ', 'Comma'] },
  { id: 'fineRight', label: N_('Fine aim right'), group: N_('Putting'), keys: ['KeyE', 'Period'] },
  { id: 'up', label: N_('More power (menus: up)'), group: N_('Putting'), keys: ['ArrowUp', 'KeyW'] },
  { id: 'down', label: N_('Less power (menus: down)'), group: N_('Putting'), keys: ['ArrowDown', 'KeyS'] },
  { id: 'confirm', label: N_('Putt / confirm / skip'), group: N_('Putting'), keys: ['Space', 'Enter'] },
  { id: 'mulligan', label: N_('Mulligan (take the stroke again)'), group: N_('Putting'), keys: ['Backspace', 'KeyU'] },
  { id: 'view', label: N_('Switch between 2D and 3D'), group: N_('View'), keys: ['KeyV'] },
  { id: 'camera', label: N_('Camera: behind the ball / whole course'), group: N_('View'), keys: ['KeyC'] },
  { id: 'camLeft', label: N_('Turn the camera left'), group: N_('View'), keys: ['KeyJ'] },
  { id: 'camRight', label: N_('Turn the camera right'), group: N_('View'), keys: ['KeyL'] },
  { id: 'zoomIn', label: N_('Zoom in'), group: N_('View'), keys: ['KeyI', 'Equal', 'NumpadAdd'] },
  { id: 'zoomOut', label: N_('Zoom out'), group: N_('View'), keys: ['KeyK', 'Minus', 'NumpadSubtract'] },
  { id: 'resetCamera', label: N_('Reset the camera'), group: N_('View'), keys: ['KeyO'] },
  { id: 'menu', label: N_('Pause menu / back'), group: N_('Other'), keys: ['Escape', 'KeyP'] },
  { id: 'card', label: N_('Scorecard'), group: N_('Other'), keys: ['Tab', 'KeyT'] },
  { id: 'guide', label: N_('Aiming guide on/off'), group: N_('Other'), keys: ['KeyG'] },
  { id: 'speed', label: N_('Fast forward (hold)'), group: N_('Other'), keys: ['ShiftLeft', 'ShiftRight'] },
  { id: 'help', label: N_('Rules and help'), group: N_('Other'), keys: ['KeyH', 'F1'] },
  { id: 'music', label: N_('Sound on/off'), group: N_('Other'), keys: ['KeyM'] },
  { id: 'fullscreen', label: N_('Full screen'), group: N_('Other'), keys: ['KeyF'] },
];

export const QUALITIES = [
  { value: 'auto', label: N_('Automatic') }, { value: 'low', label: N_('Low') }, { value: 'medium', label: N_('Medium') },
  { value: 'high', label: N_('High') }, { value: 'ultra', label: N_('Ultra') },
];
export const UI_THEMES = { clubhouse: N_('Clubhouse'), candy: N_('Candy'), midnight: N_('Midnight'), retro: N_('Arcade 1984'), forest: N_('Forest'), sunset: N_('Sunset'), paper: N_('Paper'), contrast: N_('High contrast') };

/** Set from the server's configuration before the first screen. */
let base = {};
export function defaults() {
  return {
    lang: '', // en | sv | '' = as the browser
    keys: Object.fromEntries(ACTIONS.map((a) => [a.id, [...a.keys]])),
    theme: 'clubhouse', accent: '', textSize: 1, reduceMotion: !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches,
    view: '3d', quality: 'auto', camera: 'follow', guide: true, swing: 'set', drag: 'pull', aimSpeed: 1, films: true, bubbles: true, vibrate: true,
    music: 0.5, sfx: 0.85, voices: true, muted: false,
    seenIntro: false, lastSetup: null, courses: [], secrets: {}, author: '', ...base,
  };
}
let state = load();
const listeners = new Set();

function load() {
  const d = defaults();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (raw && typeof raw === 'object') {
      const s = { ...d, ...raw, keys: { ...d.keys, ...(raw.keys || {}) } };
      for (const a of ACTIONS) if (!Array.isArray(s.keys[a.id])) s.keys[a.id] = [...a.keys];
      if (!Array.isArray(s.courses)) s.courses = [];
      return s;
    }
  } catch { /* damaged: start fresh */ }
  return d;
}
export function setBase(b) { base = Object.fromEntries(Object.entries(b).filter(([, v]) => v)); state = load(); }
export const get = () => state;
export function has(field) { try { return field in JSON.parse(localStorage.getItem(KEY)); } catch { return false; } }

/** Saves only what the player changed, so that new defaults reach everybody else. */
export function set(patch) {
  state = { ...state, ...patch };
  let ok = true;
  try { localStorage.setItem(KEY, JSON.stringify({ ...(JSON.parse(localStorage.getItem(KEY) || 'null') || {}), ...patch })); } catch { ok = false; /* full or private mode */ }
  for (const fn of listeners) fn(state, patch);
  return ok;
}
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function resetKeys() { set({ keys: Object.fromEntries(ACTIONS.map((a) => [a.id, [...a.keys]])) }); }

/** Map of KeyboardEvent.code -> [action ids]. */
export function keyMap() {
  const m = new Map();
  for (const [id, codes] of Object.entries(state.keys)) for (const c of codes) { if (!m.has(c)) m.set(c, []); m.get(c).push(id); }
  return m;
}
/** Human readable name of a key code. */
export function keyName(code) {
  if (!code) return '—';
  const named = { Space: t('Space'), Enter: 'Enter', Escape: 'Esc', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', ShiftLeft: t('L-Shift'), ShiftRight: t('R-Shift'), ControlLeft: t('L-Ctrl'), ControlRight: t('R-Ctrl'), AltLeft: t('L-Alt'), AltRight: t('R-Alt'), Backspace: t('Backspace'), Tab: 'Tab', Equal: '=', Minus: '-', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', Backquote: '`' };
  return named[code] || code.match(/^(?:Key|Digit)(\w)$/)?.[1] || (code.startsWith('Numpad') ? `Num ${{ Add: '+', Subtract: '-' }[code.slice(6)] || code.slice(6)}` : code);
}
export const keyOf = (action) => keyName(state.keys[action]?.[0]);
