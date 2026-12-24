// Scenes without a player: the living title picture, the opening film and the
// choice of rounds for the demo.

import { CHEERS } from './characters/anim.js';
import { CAST } from './characters/cast.js';
import { Level } from './core/level.js';
import { RULE_IDS } from './core/rules.js';
import { t } from './i18n.js';
import { BALL_IDS, COLORS } from './render3d/balls.js';

const { PI, random, floor, max } = Math, pick = (a) => a[floor(random() * a.length)];
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const STOP = Symbol('stop');

/** Something that plays on the stage while time passes. */
class Scene {
  constructor(app) { this.app = app; this.waits = []; this.time = 0; this.state = 'load'; }
  get stage() { return this.app.stage; }
  wait(s, skip = true) { if (this.dead) return Promise.reject(STOP); return new Promise((ok, no) => this.waits.push({ s, ok, no, skip })); }
  skip() { for (const w of this.waits) if (w.skip) w.s = 0; }
  stop() { this.dead = true; for (const w of this.waits) w.no(STOP); this.waits = []; }
  async run() { try { await this.story(); } catch (e) { if (e !== STOP) throw e; } }
  frame(dt) {
    if (this.dead || this.paused || (this.still && this.shown)) return; this.time += dt; if (this.state !== 'load' && this.stage?.level) { this.stage.frame(dt, this.time); this.shown = true; }
    for (const w of [...this.waits]) { if ((w.s -= dt) <= 0) { this.waits.splice(this.waits.indexOf(w), 1); w.ok(); } if (this.dead) return; }
  }
  /** Loads a course with golfers standing in a row in front of it. */
  async set(world, no, who, row = true) {
    const W = this.app.worlds.find((w) => w.id === world), def = W.levels[no]; this.level = new Level(def); this.world = world; this.who = who; this.state = 'load';
    this.cast = who.map((id, i) => ({ character: id, ball: BALL_IDS[i % BALL_IDS.length], color: COLORS[i % 8] })); await this.stage.load(this.level, world, this.cast); if (this.dead) throw STOP; if (row) this.row(); this.state = 'on';
  }
  row() { const L = this.level, n = this.who.length; this.at = { x: L.cols / 2, y: L.rows + 1.7 }; this.at.z = this.stage.standAt(this.at.x, this.at.y); this.who.forEach((_, i) => { this.stage.show(i, true); this.stage.place(i, this.at.x + (i - (n - 1) / 2) * 1.05, this.at.y + (i % 2 ? 0.25 : 0), 0); this.stage.play(i, 'idle'); }); this.stage.setBalls(this.who.map(() => null), -1); this.stage.aim(null); }
  async attach() { await this.stage.load(this.level, this.world, this.cast); this.row(); this.shown = false; }
}

/** Behind the title menu: golfers fooling around. */
export class Attract extends Scene {
  async story() {
    for (;;) {
      const w = pick(this.app.worlds), who = shuffle(CAST.map((c) => c.id)).slice(0, innerWidth < 700 ? 3 : 4); await this.set(w.id, floor(random() * 6), who); document.body.classList.add('live'); const wide = innerWidth > innerHeight * 1.15, off = wide ? -1.9 : 0;
      this.stage.shot('group', { at: { x: this.at.x + off, y: this.at.y, z: this.at.z + (wide ? 0.25 : -0.55) }, w: wide ? 9.5 : 4.4, cut: true, restart: true });
      for (let k = 0; k < 7; k++) { await this.wait(1.4 + random(), false); const i = floor(random() * who.length); this.stage.play(i, random() < 0.7 ? pick(CHEERS[who[i]]) : pick(['wave', 'shrug', 'laugh', 'bow'])); await this.wait(2.2, false); if (this.still) await this.wait(1e9, false); }
      this.stage.shot('orbit', { at: { x: this.level.cols / 2, y: this.level.rows / 2, z: 0 }, d: max(7, this.level.cols * 0.7), up: 4.2, speed: 0.09, restart: true }); await this.wait(8, false);
    }
  }
  pointer() {}
}

/** The opening film. */
export class Intro extends Scene {
  constructor(app, then) { super(app); this.then = then; }
  async run() { try { await this.story(); } catch (e) { if (e !== STOP) { this.app.oops(e); return; } } if (!this.dead) this.then(); }
  async story() {
    const A = this.app, S = () => this.stage, all = CAST.map((c) => c.id); A.sound.playMusic('garden'); await A.curtain((step) => { void step; return this.set('garden', 2, all); }, { title: t('Putt Luck'), sub: t('Based on a true story. Well, based on a story.') });
    A.bars(true); const L = this.level, mid = { x: L.cols / 2, y: L.rows / 2, z: 0 }; this.who.forEach((_, i) => S().show(i, false));
    S().shot('orbit', { at: mid, from: 0.2, d: 10, up: 3.4, look: 0.4, speed: 0.1, cut: true, restart: true }); A.caption(t('Once upon a time there was a quiet little golf course…'), '', 'small'); await this.wait(4.2);
    S().shot('orbit', { at: { x: L.hole.x, y: L.hole.y, z: 0 }, from: 2.4, d: 2.4, up: 1, look: 0.2, speed: 0.12, cut: true, restart: true }); A.caption(t('Then they came.'), '', 'small'); await this.wait(2.6);
    const act = { birger: 'fist', greta: 'dance', bogey: 'laugh', hookshot: 'fist', dolores: 'dance', clanks: 'bow', moose: 'wave', zorp: 'jump' };
    for (const [i, c] of CAST.entries()) { this.who.forEach((_, k) => S().show(k, k === i)); S().place(i, this.at.x, this.at.y, 0); S().shot('hero', { i, d: 2.7, turn: i % 2 ? 0.45 : -0.45, up: 0.15, cut: true, restart: true }); S().play(i, act[c.id]); A.caption(c.name, t(c.title), 'name'); A.sound.sfx('talk', { who: c.id, text: 'hello hello' }); A.sound.setIntensity(0.3 + i * 0.08); await this.wait(2.3); }
    this.who.forEach((_, i) => { S().show(i, true); S().place(i, this.at.x + (i - 3.5) * 1.0 - 9, this.at.y + (i % 2 ? 0.35 : 0), PI / 2); S().walk(i, this.at.x + (i - 3.5) * 1.0, this.at.y + (i % 2 ? 0.35 : 0), 0, undefined, 4); }); S().shot('group', { at: this.at, w: 9, cut: true, restart: true }); A.caption(t('Eight golfers. Forty-eight holes. No common sense.'), '', 'small'); await this.wait(3.6);
    this.who.forEach((id, i) => S().play(i, pick(CHEERS[id]))); S().celebrate(true); A.sound.sfx('bigwin'); A.sound.sfx('cheer', { amount: 1.5 }); A.caption('PUTT LUCK', t('May the wind be with you'), 'logo'); await this.wait(5); A.bars(false); A.caption();
  }
  action(a) { if (this.app.where === 'demo') { this.app.title(); return true; } if (a === 'menu' || a === 'cancel') { this.stop(); this.then(); } else this.skip(); return true; }
  pointer(type) { if (type === 'down') this.action('confirm'); }
}

/** Two to four computer players on three holes. */
export function Demo(app, no) {
  const W = app.worlds[no % 8], who = shuffle(CAST).slice(0, 2 + floor(random() * 3)), from = floor(random() * 4);
  return { demo: true, rules: pick(RULE_IDS.filter((r) => r !== 'teams')), house: {}, difficulty: 'normal', players: who.map((c, i) => ({ name: c.name, character: c.id, ball: pick(BALL_IDS), color: COLORS[i], cpu: pick(['regular', 'pro', 'robot']) })), holes: W.levels.slice(from, from + 3).map((def) => ({ world: W.id, def })) };
}
