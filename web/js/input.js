// Keyboard and gamepad input. Keys are mapped to actions through the
// player's bindings (settings.js); the active screen receives actions.
// Held keys are reported too (for smooth aiming), and the left stick and
// triggers of a gamepad give analogue aim and power.

import * as settings from './settings.js';
import { navigate, topModal } from './ui.js';

export const onAny = new Set(); // called on every key, click or pad press
let handler = null; // (action, event) => boolean handled
let capture = null; // key capture for rebinding
const held = new Set(); // actions currently held down

let menuMode = true; // sticks and the d-pad navigate menus; off while playing

/** Set the active screen's action handler and whether it is a menu. */
export function setHandler(fn, isMenu = true) { handler = fn; menuMode = isMenu; }

/** True while an action's key (or pad button) is held. */
export function isHeld(action) { return held.has(action); }

/** Analogue pad state, all -1..1: aim, power, and the camera on the right stick. */
export const pad = { aim: 0, power: 0, camX: 0, camY: 0, active: false };

/** Capture the next key press (for rebinding). Resolves with the code or null (Esc). */
export function captureKey() {
  return new Promise((resolve) => { capture = resolve; });
}

const NAV = { left: 'left', right: 'right', up: 'up', down: 'down' };

function dispatch(action, e) {
  const m = topModal();
  if (m) {
    if ((action === 'menu' || action === 'cancel') && m.dismissable) { m.close(); return true; }
    if (NAV[action]) { navigate(NAV[action], m.el); return true; }
    if (action === 'confirm' && document.activeElement && m.el.contains(document.activeElement)) {
      if (e && e.code === 'Space' && document.activeElement.tagName === 'INPUT' && document.activeElement.type !== 'checkbox') return false;
      document.activeElement.click();
      return true;
    }
    return false;
  }
  return handler ? handler(action, e) === true : false;
}

function typingIn(t) {
  return t && ((t.tagName === 'INPUT' && !['range', 'checkbox', 'radio', 'button'].includes(t.type)) || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');
}

window.addEventListener('pointerdown', (e) => { for (const f of onAny) f(e); }, true);
window.addEventListener('keydown', (e) => {
  for (const f of onAny) f(e);
  if (capture) {
    e.preventDefault();
    const c = capture;
    capture = null;
    c(e.code === 'Escape' ? null : e.code);
    return;
  }
  if (e.target.closest?.('#lang-flags')) return; // the flags are not part of the game
  if (typingIn(e.target) && e.code !== 'Escape' && e.code !== 'Enter') return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const actions = settings.keyMap().get(e.code) || [], first = !e.repeat;
  for (const a of actions) held.add(a);
  if (!first && !topModal() && !menuMode) { if (actions.length) e.preventDefault(); return; }
  for (const a of actions) {
    if (dispatch(a, e)) {
      e.preventDefault();
      return;
    }
  }
}, true);

window.addEventListener('keyup', (e) => {
  const actions = settings.keyMap().get(e.code) || [];
  for (const a of actions) held.delete(a);
}, true);
window.addEventListener('blur', () => held.clear());

// --- gamepad -----------------------------------------------------------------

const PAD = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, select: 8, start: 9, l3: 10, r3: 11, up: 12, down: 13, left: 14, right: 15 };
const PAD_ACTIONS = {
  a: 'confirm', b: 'cancel', x: 'camera', y: 'view', lb: 'fineLeft', rb: 'fineRight', l3: 'mulligan', r3: 'resetCamera',
  start: 'menu', select: 'card', up: 'up', down: 'down', left: 'left', right: 'right',
};
const prev = {};
const repeatAt = {};

function pollPads(t) {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  pad.aim = pad.power = pad.camX = pad.camY = 0;
  for (const p of pads) {
    if (!p || !p.connected) continue;
    pad.active = true;
    const axes = p.axes || [];
    const dz = (v) => (Math.abs(v) < 0.18 ? 0 : (v - Math.sign(v) * 0.18) / 0.82);
    pad.aim += dz(axes[0] || 0);
    pad.camX += dz(axes[2] || 0);
    pad.camY += dz(axes[3] || 0);
    const lt = p.buttons[PAD.lt] ? p.buttons[PAD.lt].value : 0, rt = p.buttons[PAD.rt] ? p.buttons[PAD.rt].value : 0;
    pad.power += rt - lt;
    const stick = { left: axes[0] < -0.6, right: axes[0] > 0.6, up: axes[1] < -0.6, down: axes[1] > 0.6 };
    for (const [name, idx] of Object.entries(PAD)) {
      const b = p.buttons[idx];
      const act = PAD_ACTIONS[name];
      if (!act) continue;
      const down = !!(b && (b.pressed || b.value > 0.6)) || (topModal() || menuMode ? !!stick[name] : false);
      const key = p.index + ':' + name;
      if (down) held.add(act); else if (prev[key]) held.delete(act);
      if (down && !prev[key]) {
        for (const f of onAny) f(null);
        dispatch(act, null);
        repeatAt[key] = t + 380;
      } else if (down && ['up', 'down', 'left', 'right'].includes(name) && t > repeatAt[key]) {
        dispatch(act, null);
        repeatAt[key] = t + 120;
      }
      prev[key] = down;
    }
  }
  requestAnimationFrame(pollPads);
}
requestAnimationFrame(pollPads);

/** Programmatically fire an action (on-screen buttons). */
export function fire(action) { return dispatch(action, null); }
