// PuttLuck: starts everything and joins the parts. `app` owns the stage (2D or
// 3D), the sound, the loop and the layers on top of the picture; the screens
// are in screens.js, a round of golf is in play.js, the films in films.js.

import { api, errorText } from './api.js';
import { canExit, exitGame } from './arcade.js';
import { AudioEngine } from './audio.js';
import { face, scorecard, standings } from './cards.js';
import { mountFlags, showFlags } from './flags.js';
import { Demo, Intro, Attract } from './films.js';
import { helpScreen } from './help.js';
import { N_, onLang, pickLang, setLang, t } from './i18n.js';
import * as input from './input.js';
import { Play } from './play.js';
import { Stage2D } from './render2d/stage.js';
import { Screens } from './screens.js';
import * as settings from './settings.js';
import { $, closeModals, h, modal, navigate, toast, topModal } from './ui.js';

const WORLDS = ['garden', 'pirate', 'candy', 'haunt', 'frost', 'dino', 'space', 'casino'];

/** Loads follow each other, and one that is no longer wanted is left out. */
function queued(stage) { const load = stage.load.bind(stage); let last = Promise.resolve(), no = 0; stage.load = (...a) => { const my = ++no, p = last.then(() => (my === no ? load(...a) : undefined)); last = p.catch(() => {}); return p; }; }

class App {
  constructor() {
    this.api = api; this.view = $('#view'); this.hud = $('#hud'); this.main = $('#app'); this.film = $('#film'); this.sheetEl = $('#sheet'); this.curtainEl = $('#curtain');
    this.worlds = []; this.info = { title: 'Putt Luck', exitUrl: '', courseSharing: false, demoIdleSeconds: 75, kiosk: false, defaults: {} }; this.scene = null; this.stage = null; this.idle = 0;
    this.sound = new AudioEngine();
  }

  async start() {
    let info = null; try { info = await api.info(); } catch { /* played from a plain file server */ }
    if (info) { this.info = { ...this.info, ...info }; const d = info.defaults || {}; settings.setBase({ lang: d.lang === 'auto' ? '' : d.lang, theme: d.theme, view: d.view, quality: d.quality }); }
    setLang(pickLang(settings.get().lang)); this.look(); settings.onChange((s, p) => { if ('theme' in p || 'textSize' in p || 'accent' in p || 'reduceMotion' in p) this.look(); if ('music' in p || 'sfx' in p || 'muted' in p) this.volumes(); if ('quality' in p && this.stage) this.setView(settings.get().view, true); });
    mountFlags((lang) => settings.set({ lang })); onLang(() => { document.title = 'Putt Luck'; this.scene?.relabel?.(); this.screens?.refresh(); });
    this.worlds = await Promise.all(WORLDS.map((id) => fetch(`levels/${id}.json`).then((r) => r.json()))); for (const w of this.worlds) w.levels.forEach((l, n) => { l.n = n; });
    this.screens = new Screens(this); this.volumes(); this.listen();
    try { await this.setView(settings.get().view); } catch (e) { console.warn(e); await this.setView('2d'); }
    let last = performance.now(); const loop = (now) => { const dt = Math.min(0.1, (now - last) / 1000); last = now; this.tick(dt); requestAnimationFrame(loop); }; requestAnimationFrame(loop);
    document.body.classList.add('ready');
    const q = new URLSearchParams(location.search); if (this.info.kiosk || q.has('demo')) this.demo(); else if (q.get('hole')) this.quick(q.get('hole')); else this.title();
  }
  tick(dt) {
    if (document.hidden) return;
    try { if (this.scene) this.scene.frame(dt); } catch (e) { this.oops(e); }
    if (this.where === 'title' && !topModal() && this.info.demoIdleSeconds > 0) { this.idle += dt; if (this.idle > this.info.demoIdleSeconds) this.demo(); }
  }
  oops(e) { console.error(e); if (this.failed) return; this.failed = true; setTimeout(() => { this.failed = false; }, 4000); toast(t('Something tripped over a gnome. Back to the clubhouse!'), 'error', 5000); this.scene = null; setTimeout(() => this.title(), 50); }

  look() { const s = settings.get(), r = document.documentElement; r.dataset.theme = s.theme; r.style.setProperty('--size', s.textSize); r.classList.toggle('calm', !!s.reduceMotion); if (s.accent) r.style.setProperty('--accent', s.accent); else r.style.removeProperty('--accent'); }
  volumes() { const s = settings.get(); this.sound.setMusicVolume(s.music); this.sound.setSfxVolume(s.sfx); this.sound.setMuted(s.muted); }

  listen() {
    const unlock = () => { this.sound.unlock(); this.idle = 0; }; input.onAny.add(unlock); addEventListener('pointermove', () => { this.idle = 0; }, { passive: true });
    let timer; addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(() => this.stage?.resize(), 80); });
    const v = this.view; v.addEventListener('pointerdown', (e) => { if (this.scene?.pointer) { try { v.setPointerCapture(e.pointerId); } catch { /* synthetic */ } this.scene.pointer('down', e); } }); v.addEventListener('pointermove', (e) => this.scene?.pointer?.('move', e)); v.addEventListener('pointerup', (e) => this.scene?.pointer?.('up', e)); v.addEventListener('pointercancel', (e) => this.scene?.pointer?.('cancel', e));
    v.addEventListener('contextmenu', (e) => e.preventDefault()); v.addEventListener('wheel', (e) => { e.preventDefault(); this.scene?.wheelZoom?.(e); }, { passive: false });
    document.addEventListener('click', (e) => { if (e.target.closest?.('button, .toggle, summary')) this.sound.sfx('click'); }); document.addEventListener('visibilitychange', () => { if (document.hidden && this.scene instanceof Play && !this.scene.demo && !this.scene.done) this.pause(true); });
    input.setHandler((a, e) => this.action(a, e), true);
  }
  action(a, e) {
    if (a === 'fullscreen') { this.fullscreen(); return true; } if (a === 'music') { const m = !settings.get().muted; settings.set({ muted: m }); toast(m ? t('Sound off') : t('Sound on')); return true; }
    if (!this.sheetEl.hidden) { const b = $('.btn-primary, .next', this.sheetEl); if (a === 'confirm') { (this.sheetEl.contains(document.activeElement) && document.activeElement.tagName === 'BUTTON' ? document.activeElement : b)?.click?.(); if (!b) this.scene?.skip?.(); return true; } if (a === 'menu' && this.scene?.action) return this.scene.action('menu'); if (['left', 'right', 'up', 'down'].includes(a)) { navigate(a, this.sheetEl); return true; } return false; }
    if (this.scene?.action && !this.screens.open) return this.scene.action(a, e);
    if (this.screens.open) return this.screens.action(a, e); return false;
  }
  fullscreen() { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => {}); }

  /* --------------------------------------------------------------- stage */

  async setView(view, force) {
    if (this.switching) return; const is3 = !!this.stage && !(this.stage instanceof Stage2D); if (this.stage && !force && (view === '3d') === is3) return; this.switching = true;
    try {
      const c = h('canvas', { 'aria-hidden': 'true' }); this.view.append(c); let s = null;
      if (view === '3d') { try { const m = await import('./render3d/stage.js'); if (!m.hasWebGL()) throw new Error('no WebGL'); s = new m.Stage3D(c, { quality: settings.get().quality }); c.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (s === this.stage) { toast(t('The graphics card gave up. Switching to 2D.')); settings.set({ view: '2d' }); this.setView('2d'); } }); } catch (e) { console.warn('3D is not available:', e.message); settings.set({ view: '2d' }); toast(t('3D needs WebGL 2. Showing the 2D view.')); c.remove(); this.switching = false; return void (await this.setView('2d', force)); } } else s = new Stage2D(c);
      queued(s); const old = this.stage, oldC = old?.canvas; this.stage = s; if (this.scene?.attach && !(this.scene.state === 'load')) { await this.scene.attach(); } oldC?.remove(); old?.dispose();
    } finally { this.switching = false; }
  }
  async toggleView() { if (this.switching || this.scene?.state === 'load') return; const v = settings.get().view === '3d' ? '2d' : '3d'; settings.set({ view: v }); const p = this.scene; if (p) p.paused = true; this.busy(true); try { await this.setView(v); } finally { if (p) p.paused = false; this.busy(false); p?.tools?.(); } }
  busy(on) { document.body.classList.toggle('busy', on); }

  /* -------------------------------------------------------------- layers */

  /** Covers the change of holes. fn(step) does the work. */
  async curtain(fn, { title, sub, id, world }) {
    const el = this.curtainEl, bar = h('i'), W = this.worlds.find((w) => w.id === world); el.replaceChildren(h('div', { class: 'curtain-card' }, id && W && !id.startsWith('own-') ? h('img', { src: `img/levels/${id}.webp`, alt: '', onError: (e) => e.target.remove() }) : h('div', { class: 'ball-spin' }, '⛳'), h('h2', {}, title), h('p', {}, sub), h('div', { class: 'progress' }, bar), h('p', { class: 'wisdom' }, t(this.wisdom())))); el.hidden = false; requestAnimationFrame(() => el.classList.add('in'));
    const t0 = performance.now(); await new Promise((r) => setTimeout(r, 260)); try { await fn((k) => { bar.style.transform = `scaleX(${k})`; }); } finally { await new Promise((r) => setTimeout(r, Math.max(0, 900 - (performance.now() - t0)))); el.classList.remove('in'); setTimeout(() => { if (!el.classList.contains('in')) el.hidden = true; }, 450); }
  }
  wisdom() { const W = [N_('Tip: the ball does not know that you are angry with it.'), N_('Tip: hold the fast forward key when the computer is thinking too hard.'), N_('Tip: water is wet. Lava is worse.'), N_('Tip: press V to switch between 2D and 3D at any time.'), N_('Tip: the wheel of luck is perfectly fair. We asked it.'), N_('Tip: zoom with the mouse wheel or two fingers.'), N_('Tip: coins are worth 50 points. Dignity is worth nothing.'), N_('Tip: walls are your friends. Bounce off your friends.'), N_('Tip: a gopher sees its shadow. You see a double bogey.'), N_('Tip: build your own course in the editor and be mean to your friends.')]; return W[(this.tip = ((this.tip ?? Math.floor(Math.random() * W.length)) + 1) % W.length)]; }
  bars(on) { this.film.classList.toggle('on', on); }
  caption(title = '', sub = '', cls = '', over = '') { const c = $('.caption', this.film); c.className = `caption ${cls}`; c.replaceChildren(over ? h('small', {}, over) : '', title ? h('b', {}, title) : '', sub ? h('span', {}, sub) : ''); if (title) { void c.offsetWidth; c.classList.add('in'); } }
  sheet(el) { this.sheetEl.replaceChildren(...(el ? [el] : [])); this.sheetEl.hidden = !el; if (el) $('.btn-primary, .next', el)?.focus({ preventScroll: true }); }

  /* --------------------------------------------------------------- places */

  leave() { const s = this.scene; this.scene = null; s?.stop?.(); this.sheet(null); this.bars(false); this.caption(); closeModals(); this.idle = 0; }
  title() { this.leave(); this.where = 'title'; this.sound.playMusic('title'); this.sound.setIntensity(0.3); showFlags(true); this.screens.show('title'); input.setHandler((a, e) => this.action(a, e), true); const s = new Attract(this); this.scene = s; s.run(); }
  /** A screen that covers the picture; it stands still meanwhile. */
  goto(name, arg) { if (this.scene && !(this.scene instanceof Attract)) this.leave(); this.where = name; showFlags(true); this.bars(false); this.caption(); this.screens.show(name, arg); input.setHandler((a, e) => this.action(a, e), true); if (this.scene) this.scene.still = true; }
  play(setup) { this.leave(); this.where = 'play'; this.last = setup; this.screens.hide(); showFlags(false); input.setHandler((a, e) => this.action(a, e), false); const p = new Play(this, setup); this.scene = p; p.run(); }
  quick(id) { const [w] = id.split('-'), W = this.worlds.find((x) => x.id === w), d = W?.levels.find((l) => l.id === id); if (!d) return this.title(); this.play({ rules: 'stroke', house: {}, difficulty: 'normal', quick: true, players: this.screens.players().slice(0, 1), holes: [{ world: w, def: d, ranked: true }] }); }
  demo() { this.leave(); this.where = 'demo'; this.screens.hide(); showFlags(true); input.setHandler((a, e) => this.action(a, e), false); this.demoNo = 0; this.sound.playMusic('title'); const s = new Intro(this, () => this.next()); this.scene = s; s.run(); }
  next() { this.leave(); this.where = 'demo'; showFlags(true); const p = new Play(this, Demo(this, this.demoNo++)); this.scene = p; p.run(); }
  intro(then) { this.leave(); this.where = 'film'; this.screens.hide(); showFlags(false); input.setHandler((a, e) => this.action(a, e), false); settings.set({ seenIntro: true }); const s = new Intro(this, then || (() => this.title())); this.scene = s; s.run(); }
  canExit() { return !this.info.kiosk && canExit(this.info.exitUrl); }
  exit() { this.sound.stopMusic(); if (!exitGame(this.info.exitUrl)) this.title(); }

  pause() {
    const p = this.scene; if (!p || p.paused || p.done || topModal() || !(p instanceof Play)) return; p.paused = true; const re = () => { p.paused = false; }; let after = re;
    modal({ className: 'pause', onClose: () => { const f = after; after = null; f?.(); } }, () => { const go = (label, fn, cls = '') => h('button', { type: 'button', class: `btn ${cls}`, onClick: fn }, label), m = () => topModal(); return { title: t('Taking a breather'), actions: [], body: h('div', { class: 'stack' }, go(t('Continue'), () => m().close(), 'btn-primary'), go(t('Scorecard'), () => this.showCard(p)), go(t('Settings'), () => this.settings()), go(t('Help and rules'), () => this.help(p.setup.rules)), go(t('Start the round again'), () => { after = null; m().close(); this.play(this.last); }), go(t('Give up and go to the clubhouse'), () => { after = null; m().close(); if (p.setup.back) p.setup.back(); else this.title(); }), this.canExit() && go(t('Exit the game'), () => this.exit(), 'btn-danger')) }; });
  }
  showCard(p) { const was = p.paused; p.paused = true; modal({ className: 'wide', onClose: () => { p.paused = was; } }, () => ({ title: t('Scorecard'), body: h('div', {}, scorecard(p.round), p.n > 1 ? standings(p.round) : ''), actions: [{ label: t('Back'), primary: true }] })); }
  help(topic) { const p = this.scene, was = p?.paused; if (p) p.paused = true; const el = helpScreen(this, topic); modal({ className: 'help', onClose: () => { if (p) p.paused = was; } }, () => ({ title: t('Help and rules'), body: el(), actions: [{ label: t('Close'), primary: true }] })); }
  settings() { const p = this.scene, was = p?.paused; if (p) p.paused = true; const el = this.screens.settingsBody(); modal({ className: 'help', onClose: () => { if (p) { p.paused = was; p.tools?.(); } } }, () => ({ title: t('Settings'), body: el(), actions: [{ label: t('Done'), primary: true }] })); }

  /** The end of a round. */
  async results(p, S) {
    const R = p.round, solo = p.n === 1, prizes = p.awards(), list = h('ol', { class: 'places' }), test = !!p.setup.back;
    const again = h('button', { type: 'button', class: 'btn btn-primary', onClick: () => this.play(this.last) }, t('Play again')), home = h('button', { type: 'button', class: 'btn', onClick: () => (test ? p.setup.back() : this.title()) }, test ? t('Back to the editor') : t('To the clubhouse'));
    const pts = h('div', { class: 'points' }, p.players.map((q, i) => (q.cpu ? null : h('div', {}, face(q), h('span', {}, q.name), h('b', {}, p.score(i).toLocaleString())))));
    this.sheet(h('div', { class: 'sheet result' }, h('h2', {}, solo ? t(R.toPar(0) <= 0 ? N_('Splendid!') : R.toPar(0) < 6 ? N_('Not bad at all!') : N_('What an adventure!')) : t('Final result')), !solo && standings(R), scorecard(R), prizes.length ? h('div', { class: 'awards' }, prizes.map((a) => h('div', {}, h('b', {}, a.icon), h('span', {}, h('strong', {}, t(a.name)), p.players[a.i].name)))) : null, !test && p.players.some((q) => !q.cpu) && [h('h3', {}, t('Points'), ' ', h('small', {}, `${p.diff.icon} ×${p.diff.score}`)), pts, list], h('div', { class: 'row' }, again, home, !test && h('button', { type: 'button', class: 'btn', onClick: () => this.goto('scores') }, t('Top 10')))));
    if (!p.online) return; list.replaceChildren(h('li', { class: 'muted' }, t('Asking the clubhouse…'))); const places = await p.submit().catch(() => null); if (this.scene !== p) return;
    if (!places) { list.replaceChildren(h('li', { class: 'muted' }, t('The clubhouse did not answer. The score only counts in your heart.'))); return; }
    const top = places.filter((x) => x.rank > 0 && x.rank <= (this.info.topN || 10)); list.replaceChildren(...(top.length ? top.map((x) => h('li', {}, `🏆 ${t('{name} is number {n} on the top list!', { name: p.players[x.player].name, n: x.rank })}`)) : [h('li', { class: 'muted' }, t('Not on the top list this time. The gnome believes in you.'))])); if (top.length) { this.sound.sfx('levelup'); this.stage.celebrate(true); }
  }
}
export { errorText };

const app = new App(); app.start().catch((e) => { console.error(e); document.body.classList.add('ready'); $('#app').textContent = t('The game could not be started. Reload the page to try again.'); });
if (new URLSearchParams(location.search).has('debug')) window.app = app;
