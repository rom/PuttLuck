// A round of mini golf: turns, aiming, computer players, reactions, replays.
// The story of a round is one async function (run); frame() moves the world
// and lets the waiting parts of the story go on, so that a pause stops all of
// it. The course itself lives in core/, everything visible in the stage.

import { CHEERS, LENGTH, STRIKE, SULKS } from './characters/anim.js';
import { LINES, byId } from './characters/cast.js';
import { Field, SKILL, blur, think } from './core/ai.js';
import { Level } from './core/level.js';
import { DT, World, simulate, speedToPower } from './core/physics.js';
import { DIFFICULTIES, HOUSE, RULESETS, Round, WHEEL, resultName } from './core/rules.js';
import { N_, t } from './i18n.js';
import { isHeld, pad } from './input.js';
import * as settings from './settings.js';
import { face, scorecard, standings } from './cards.js';
import { closeModals, h, toast } from './ui.js';

const QUIT = Symbol('quit');
const { PI, sin, cos, min, max, hypot, abs, floor, random } = Math;
const pick = (a) => a[floor(random() * a.length)];
const turnTo = (a, b) => Math.atan2(sin(b - a), cos(b - a));
/** Computer players. */
export const CPU = { rookie: { name: N_('Rookie'), skill: 'easy' }, regular: { name: N_('Regular'), skill: 'normal' }, pro: { name: N_('Pro'), skill: 'superHard' }, robot: { name: N_('Merciless'), skill: 'insane' } };

/** Difficulty, wheel and course together. */
function physics(diff, wheel, own) {
  const p = {}, mul = ['gravity', 'friction', 'bounce', 'ball', 'hole', 'speed'];
  for (const q of [diff.phys, own || {}, wheel?.phys || {}]) for (const [k, v] of Object.entries(q)) p[k] = mul.includes(k) ? (p[k] ?? 1) * v : k === 'catch' ? min(p[k] ?? 99, v) : (p[k] || 0) + v;
  if (p.wind) p.windDir = random() * PI * 2;
  return p;
}

export class Play {
  /** setup: { rules, house, difficulty, players: [{ name, character, ball, color, cpu }], holes: [{ world, def, ranked }], demo } */
  constructor(app, setup) {
    this.app = app; this.setup = setup; this.demo = !!setup.demo; this.diff = DIFFICULTIES[setup.difficulty]; this.rule = RULESETS[setup.rules];
    this.players = setup.players; this.n = this.players.length;
    this.round = new Round({ rules: setup.rules, house: setup.house, players: this.players, holes: setup.holes.map((x) => ({ id: x.def.id, par: x.def.par })) });
    this.house = this.round.house; this.mulligans = this.players.map(() => this.house.mulligans);
    this.stats = this.players.map(() => ({ splash: 0, walls: 0, bumps: 0, far: 0, coins: 0, aces: 0, lips: 0, air: 0, time: 0 }));
    this.waits = []; this.paused = false; this.acc = 0; this.rate = 1; this.spots = []; this.state = 'load'; this.aim = { angle: 0, power: 0.35 }; this.camAngle = 0;
    this.hud();
  }
  get stage() { return this.app.stage; }

  /* -------------------------------------------------------- time and story */

  /** Resolves after s seconds of game time, sooner when skip is set and the player presses a button. */
  wait(s, skip = false) { if (this.dead) return Promise.reject(QUIT); return new Promise((ok, no) => this.waits.push({ s, ok, no, skip })); }
  /** Resolves when fn() is true (checked every frame). */
  until(fn, skip = false) { if (this.dead) return Promise.reject(QUIT); return new Promise((ok, no) => this.waits.push({ fn, ok, no, skip })); }
  skip() { let any = false; for (const w of this.waits) if (w.skip) { w.s = 0; w.fn = null; any = true; } return any; }
  stop() { this.dead = true; for (const w of this.waits) w.no(QUIT); this.waits = []; closeModals(); this.el.remove(); this.app.caption(); this.app.bars(false); }

  async run() {
    try {
      this.reportStart();
      for (let i = 0; !this.round.over; i++) await this.hole(i);
      await this.finale();
    } catch (e) { if (e !== QUIT) { console.error(e); this.stop(); this.app.oops(e); } }
  }

  async hole(i) {
    const { world, def } = this.setup.holes[i], first = !i || this.setup.holes[i - 1].world !== world, films = settings.get().films;
    this.state = 'load'; this.h = i; this.def = def; this.world0 = world; this.level = new Level(def);
    this.wheel = this.house.wheel ? pick(WHEEL) : null; this.phys = physics(this.diff, this.wheel, def.phys); this.phys.ballHits = this.house.ballHits;
    this.world = new World(this.level, this.phys); this.field = new Field(this.level); this.st = this.players.map(() => null);
    this.head(); this.app.sound.setIntensity(0.15);
    this.app.sound.playMusic(`${world}:${(def.n ?? i) + 1}`);
    await this.app.curtain(async (step) => { await this.loadStage(step); this.stage.shot('top', { cut: true }); }, { title: t(def.name), sub: `${t('Hole {n} of {m}', { n: i + 1, m: this.round.holes.length })} · ${t('Par {n}', { n: def.par })}`, world, id: def.id });
    if (this.dead) throw QUIT;
    this.crowd(-1); this.state = 'intro';
    if (first && films && !this.setup.quick) await this.worldFilm(world);
    if (this.wheel) await this.spinWheel(this.wheel);
    if (films) await this.flyover();
    this.app.bars(false); this.app.caption(); this.el.classList.add('on');
    if (def.tip) { this.hint(t(def.tip), 6); }
    await this.turns();
    const results = this.st.map((s, k) => (this.round.alive(k) && s ? { strokes: s.strokes, coins: s.ball.coins, time: s.time, done: s.done } : null)), log = this.round.finishHole(results);
    this.reportHole(i, results); await this.summary(i, log);
  }

  async loadStage(step) {
    const p = this.phys; await this.stage.load(this.level, this.world0, this.players.map((q) => ({ character: q.character, ball: q.ball, color: q.color })), { holeScale: p.hole || 1, ballScale: p.ball || 1, onStep: step });
    this.spots.forEach((s, k) => s && this.stage.place(k, s.x, s.y, s.yaw, s.h));
  }
  /** After switching between 2D and 3D. */
  async attach() { await this.loadStage(); this.players.forEach((_, k) => this.stage.show(k, this.round.alive(k))); if (this.state === 'aim' || this.state === 'think') { this.stage.address(this.cur, this.ball, this.aim.angle); this.stage.play(this.cur, 'address'); } this.follow(true); this.guideAt = 0; }

  /* --------------------------------------------------------------- people */

  put(i, x, y, yaw, hgt) { this.spots[i] = { x, y, yaw, h: hgt }; this.stage.place(i, x, y, yaw, hgt); }
  async walk(i, x, y, yaw, hgt) {
    const a = this.spots[i], d = a ? hypot(a.x - x, a.y - y) : 99; this.spots[i] = { x, y, yaw, h: hgt };
    if (d > 4.5) { if (a) this.stage.poof(a.x, a.y, this.stage.standAt(a.x, a.y)); this.sfx('poof', x); this.stage.place(i, x, y, yaw, hgt); this.stage.play(i, 'idle'); this.stage.poof(x, y, hgt ?? this.stage.standAt(x, y)); await this.wait(0.3, true); return; }
    if (d < 0.08) { this.stage.place(i, x, y, yaw, hgt); return; }
    let there = false; this.stage.walk(i, x, y, yaw, hgt, 3.6).then(() => { there = true; }); const s = this.time || 0; let step = 0;
    await this.until(() => { const e = (this.time || 0) - s; if (e > step) { step += 0.33; this.sfx('step', x); } return there || e > 2.5; });
    this.stage.place(i, x, y, yaw, hgt);
  }
  /** The others wait beside the course. */
  crowd(active, near = this.level.tee) {
    const L = this.level, list = this.players.map((_, k) => k).filter((k) => k !== active && this.round.alive(k)); const w = 0.95, x0 = max(0.4, min(near.x + 0.9, L.cols - list.length * w));
    list.forEach((k, j) => { const x = x0 + j * w, y = -0.95; this.put(k, x, y, turnTo(0, Math.atan2(near.x + 1.5 - x, near.y - y)) * 0.6); this.stage.show(k, true); this.stage.play(k, 'idle'); });
    this.players.forEach((_, k) => { if (!this.round.alive(k)) this.stage.show(k, false); });
  }
  say(i, text, s = 2.6) {
    if (!text) return; const b = this.bubble; b.textContent = t(text); b.dataset.i = i; b.hidden = !settings.get().bubbles; b.classList.remove('in'); void b.offsetWidth; b.classList.add('in'); this.bubbleT = s;
    if (settings.get().voices) this.sfx('talk', this.spots[i]?.x, { who: this.players[i].character, text: t(text) });
  }
  sfx(name, x, o = {}) { const L = this.level; this.app.sound.sfx(name, { pan: x === undefined || !L ? 0 : max(-0.7, min(0.7, (x / L.cols) * 1.4 - 0.7)), ...o }); }

  /* ---------------------------------------------------------------- turns */

  tee(i) { const b = this.world.add(this.level.tee.x, this.level.tee.y); this.st[i] = { ball: b, strokes: 0, time: 0, done: false, over: false, at: { x: b.x, y: b.y } }; return this.st[i]; }
  async turns() {
    const alternate = this.house.order === 'alternate' && this.n > 1, order = this.round.order();
    if (!alternate) { for (const i of order) { const s = this.tee(i); let go = true; while (!s.over) { await this.stroke(i, go); go = false; } s.ball.mode = 'out'; if (i !== order[order.length - 1]) this.crowd(-1); } return; }
    for (;;) {
      const fresh = order.find((i) => !this.st[i]); let i = fresh;
      if (fresh === undefined) { const open = order.filter((k) => !this.st[k].over); if (!open.length) return; i = open.sort((a, b) => this.field.dist(this.st[b].ball.x, this.st[b].ball.y) - this.field.dist(this.st[a].ball.x, this.st[a].ball.y))[0]; } else this.tee(i);
      await this.stroke(i, true); if (this.st[i].over) this.st[i].ball.mode = 'out';
    }
  }

  /** One stroke of player i, with everything that comes after it. */
  async stroke(i, fresh) {
    const p = this.players[i], s = this.st[i], b = s.ball; this.cur = i; this.ball = b;
    if (b.mode === 'out' && !s.over) this.drop(s);
    if (fresh) { this.crowd(i, b); if (this.n > 1 && !this.demo) { this.banner(t('{name} to play', { name: p.name }), '', 1.3); } }
    this.chips(); this.aim.angle = this.look(b); this.aim.power = this.aim.power || 0.35; if (!fresh || s.strokes) this.aim.power = min(0.9, max(0.12, speedToPower(1.4 + this.field.dist(b.x, b.y) * 0.95))); else this.aim.power = 0.45;
    if (abs(turnTo(this.camAngle, this.aim.angle)) > 2 || fresh) this.camAngle = this.aim.angle; this.follow(fresh && !this.setup.demo);
    const st = this.stage.stance(i, b, this.aim.angle); if (fresh && !this.spots[i]) this.put(i, st.x, st.y, st.yaw, st.h); else await this.walk(i, st.x, st.y, st.yaw, st.h);
    this.stage.address(i, b, this.aim.angle); this.stage.play(i, 'address');
    const start = this.time, before = { x: b.x, y: b.y, coins: b.coins, strokes: s.strokes, time: s.time }, taken = [...this.world.taken];
    this.moved = false; const shot = p.cpu ? await this.cpuAim(i) : await this.humanAim(i);
    if (shot.redo) { this.st[i].ball = this.ball; return; }
    // the swing
    this.state = 'swing'; this.stage.aim(null); this.power(null); this.stage.address(i, b, shot.angle); this.stage.play(i, 'putt', { power: shot.power }); this.spots[i] = this.stage.stance(i, b, shot.angle);
    await (shot.step ? this.until(() => this.world.step >= shot.step) : this.wait(STRIKE));
    if (b.mode !== 'idle') await this.until(() => b.mode === 'idle' || b.mode === 'out'); if (b.mode === 'out') this.drop(s);
    s.at = { x: b.x, y: b.y }; s.strokes++; s.last = before; s.taken = taken; this.rec = []; this.state = 'roll'; this.why = ''; this.far = { x: b.x, y: b.y };
    const seen = simulate(this.world, b, shot.angle, shot.power), good = seen.mode === 'holed' && !this.phys.ballHits, T = seen.time; this.cupAt = good && (s.strokes === 1 || random() < 0.45) && T > 1 ? T - (s.strokes === 1 ? 1.3 : 0.9) : 0;
    this.world.shoot(b, shot.angle, shot.power); this.sfx('putt', b.x, { v: shot.power }); if (navigator.vibrate && settings.get().vibrate && !p.cpu) navigator.vibrate(12); this.chips();
    await this.until(() => !this.world.busy); this.rate = 1; this.cupAt = 0; s.time += min(this.time - start, 600); this.stats[i].time += this.time - start;
    this.stats[i].far = max(this.stats[i].far, hypot(b.x - this.far.x, b.y - this.far.y));
    if (b.mode === 'holed') { s.done = s.over = true; await this.holed(i, s); return; }
    if (b.mode === 'out') await this.splashed(i, s); else { const near = hypot(b.x - this.level.hole.x, b.y - this.level.hole.y); this.state = 'rest'; if (near < 0.6 && s.strokes === 1) { this.sfx('aww'); this.say(i, pick([N_('SO close!'), N_('It was in! It was IN!'), N_('Who breathed on it?')]), 2); } await this.wait(0.45, true); }
    const cap = this.round.cap; if (cap && s.strokes >= cap - 1 && !s.done) { s.strokes = cap; s.over = true; this.chips(); this.banner(t('Stroke limit'), t('Pick it up. Nobody saw anything.'), 2); this.stage.play(i, pick(SULKS[p.character])); await this.wait(2, true); }
  }
  /** First guess of the direction: along the shortest way. */
  look(b) { const L = this.level, H = L.hole; let best = Math.atan2(H.y - b.y, H.x - b.x), d0 = this.field.dist(b.x, b.y); if (d0 > hypot(H.x - b.x, H.y - b.y) * 1.25 + 0.4) { let bd = 1e9; for (let k = 0; k < 24; k++) { const a = (k / 24) * PI * 2; let r = 0.3; for (; r < 3; r += 0.3) if (!L.floor(b.x + cos(a) * r, b.y + sin(a) * r, {}) || L.floor(b.x + cos(a) * r, b.y + sin(a) * r, {}).surf.hazard) break; r -= 0.3; if (r < 0.6) continue; const d = this.field.dist(b.x + cos(a) * r, b.y + sin(a) * r) + (3 - r) * 0.1; if (d < bd) { bd = d; best = a; } } } return best; }
  drop(s) { const b = s.ball; b.x = s.at.x; b.y = s.at.y; b.z = this.level.heightAt(b.x, b.y) ?? 0; b.vx = b.vy = b.vz = 0; b.mode = 'idle'; b.path = null; b.out = ''; }

  /* --------------------------------------------------------------- aiming */

  async humanAim(i) {
    this.state = 'aim'; this.fire = null; this.meter = 0; this.redo = false; this.guideAt = 0; const lim = this.diff.limit; this.left = lim || 0;
    this.hint(matchMedia('(pointer: coarse)').matches ? t(settings.get().drag === 'pull' ? N_('Pull back and let go') : N_('Drag forwards and let go')) : t('Drag back with the mouse and let go, or aim with {l} {r} {u} {d} and putt with {p}', { l: settings.keyOf('left'), r: settings.keyOf('right'), u: settings.keyOf('up'), d: settings.keyOf('down'), p: settings.keyOf('confirm') }), this.h || this.st[i].strokes ? 0.01 : 9);
    this.power(this.aim.power); this.tools();
    await this.until(() => this.fire || this.redo); this.hint(''); this.clock.hidden = true;
    if (this.redo) return { redo: true };
    return { angle: this.fire.angle, power: this.fire.power };
  }
  async cpuAim(i) {
    this.state = 'think'; const sk = SKILL[CPU[this.players[i].cpu]?.skill || 'normal'], w = this.world.fork(this.ball), moving = this.world.moving.length > 0; if (random() < 0.12 && !this.demo) this.say(i, pick(LINES[this.players[i].character].idle));
    const lead = floor(2.2 / DT), g = think(w, this.ball, this.field, { tries: sk.tries, waits: moving ? [0, 100, 200, 320, 440] : [0] }), goal = this.world.step + lead; w.step = goal; let out = null; this.tools();
    const min0 = this.time + (this.demo ? 0.7 : 0.9);
    await this.until(() => { const t0 = performance.now(); while (!out && performance.now() - t0 < 5) { const r = g.next(); if (r.done) out = r.value; } return out && this.time > min0; });
    let shot = blur(out, sk); if (this.house.maxStrokes && this.st[i].strokes > 4) shot = out; // mercy
    const from = this.aim.angle, turn = turnTo(from, shot.angle), p0 = this.aim.power, t0 = this.time, T = 0.35 + abs(turn) * 0.25;
    await this.until(() => { const k = min(1, (this.time - t0) / T), e = k * k * (3 - 2 * k); this.aim.angle = from + turn * e; this.aim.power = p0 + (shot.power - p0) * e; this.power(this.aim.power); return k >= 1; });
    const step = goal + (shot.wait || 0); if (moving && this.world.step < step - STRIKE / DT) await this.until(() => this.world.step >= step - STRIKE / DT);
    return { angle: shot.angle, power: shot.power, step: moving && this.world.step < step ? step : 0 };
  }
  /** Aim with the unsteady hand of the harder levels. */
  shaken() { const s = this.diff.sway, q = this.time || 0; return { angle: this.aim.angle + (s && this.state === 'aim' ? s * (sin(q * 2.1) + 0.6 * sin(q * 3.7 + 1)) : 0), power: this.aim.power }; }

  steer(dt) {
    const S = settings.get(), k = S.aimSpeed, turn = (isHeld('right') ? 1 : 0) - (isHeld('left') ? 1 : 0), fine = (isHeld('fineRight') ? 1 : 0) - (isHeld('fineLeft') ? 1 : 0), pw = (isHeld('up') ? 1 : 0) - (isHeld('down') ? 1 : 0) + pad.power;
    this.held = turn ? min(2.2, (this.held || 0.35) + dt * 1.8) : 0; const d = turn * this.held + fine * 0.12 + pad.aim * abs(pad.aim) * 1.8; if (d) { this.aim.angle += d * dt * k; this.moved = true; } if (pw && !this.meter) { this.aim.power = min(1, max(0.03, this.aim.power + pw * dt * 0.55 * k)); }
    if (this.meter) { this.meter += dt; const q = (this.meter / 1.3) % 2; this.aim.power = max(0.03, q < 1 ? q : 2 - q); }
    if (this.left > 0) { const was = this.left; this.left -= dt; this.clock.hidden = false; this.clock.textContent = Math.ceil(this.left); this.clock.classList.toggle('low', this.left < 6); if (this.left < 6 && floor(was) !== floor(this.left)) this.sfx('tick'); if (this.left <= 0) { this.banner(t('Time!'), t('The ball got bored and left without you.'), 1.5); this.shoot(); } }
    if (!this.drag) this.camAngle += turnTo(this.camAngle, this.aim.angle) * min(1, dt * 5);
  }
  shoot() { if (this.state === 'aim' && !this.fire) { this.fire = this.shaken(); this.drag = null; } }
  camera(dt) {
    const r = (isHeld('camRight') ? 1 : 0) - (isHeld('camLeft') ? 1 : 0) + pad.camX, z = (isHeld('zoomOut') ? 1 : 0) - (isHeld('zoomIn') ? 1 : 0); if (r || pad.camY) this.stage.orbit(r * dt * 1.8, pad.camY * dt * 1.4); if (z) this.stage.zoom(1 + z * dt * 1.4);
  }
  follow(cut) { const whole = settings.get().camera === 'top'; if (!this.ball) return; if (whole) this.stage.shot('top', { cut }); else this.stage.shot('follow', { ball: this.ball, angle: this.camAngle, rolling: this.state === 'roll', cut }); }

  /** Dots along the first part of the way. */
  drawAim() {
    const a = this.shaken(), b = this.ball, max0 = settings.get().guide || this.players[this.cur].cpu ? this.diff.guide : 0;
    if (this.time > (this.guideAt || 0) || this.lastA !== a.angle || this.lastP !== a.power) {
      this.guideAt = this.time + 0.12; this.lastA = a.angle; this.lastP = a.power; const pts = []; if (max0) { const w = this.world.fork(b), q = w.balls[0]; w.shoot(q, a.angle, a.power); let d = 0, x = q.x, y = q.y, next = 0.16; for (let k = 0; k < 1100 && d < max0; k++) { w.tick(); d += hypot(q.x - x, q.y - y); x = q.x; y = q.y; if (d >= next) { next += 0.16; pts.push([q.x, q.y, q.z]); } if (q.mode !== 'roll' && q.mode !== 'air') break; } } this.pts = pts;
    }
    this.stage.address(this.cur, b, a.angle); this.stage.aim({ x: b.x, y: b.y, z: b.z, angle: a.angle, power: a.power, pts: this.pts });
  }

  /* -------------------------------------------------------------- results */

  async holed(i, s) {
    this.state = 'holed'; const p = this.players[i], par = this.def.par, d = s.strokes - par, ace = s.strokes === 1; this.chips(); this.stage.celebrate(ace); if (ace) this.stats[i].aces++;
    this.app.sound.setIntensity(ace ? 1 : 0.4); const name = t(resultName(s.strokes, par)); this.sfx(ace ? 'bigwin' : d <= 0 ? 'win' : 'land'); if (ace || d < 0) this.sfx('cheer', undefined, { amount: ace ? 1.6 : 0.8 }); else if (d >= 3) this.sfx('bust');
    this.banner(name, ace ? t('{name} needs no second chance', { name: p.name }) : t('{n} strokes', { n: s.strokes }), ace ? 3 : 2.2, ace ? 'ace' : d < 0 ? 'good' : d > 1 ? 'bad' : '');
    this.players.forEach((_, k) => { if (k !== i && this.round.alive(k)) this.stage.play(k, d <= 0 ? pick(['wave', 'shrug', 'jump']) : pick(['laugh', 'shrug'])); });
    const act = pick((d <= 0 ? CHEERS : SULKS)[p.character]); await this.wait(0.35, true); this.stage.play(i, act); this.stage.shot('hero', { i, d: 2.7, restart: true }); this.say(i, pick(LINES[p.character][d <= 0 ? 'good' : 'bad']), 2.6);
    await this.wait(ace ? 3 : min(2.5, LENGTH[act] || 2), true); if (ace && settings.get().films) await this.replay(i); this.app.sound.setIntensity(0.15); this.bubble.hidden = true;
  }
  async splashed(i, s) {
    this.state = 'rest'; const p = this.players[i], cost = this.house.penalty; this.stats[i].splash++; s.strokes += cost; this.chips(); const lava = this.why === 'lava', wet = this.why === 'water';
    this.banner(t(lava ? pick([N_('Extra crispy!'), N_('Well done. Very well done.')]) : wet ? pick([N_('Splash!'), N_('Glug, glug, glug.'), N_('Fish: 1. You: 0.')]) : pick([N_('Out of bounds!'), N_('It has left the building.'), N_('Gone. Reduced to atoms.')])), cost ? t('Penalty: +{n}', { n: cost }) : t('Free drop'), 2, 'bad');
    const act = pick(SULKS[p.character]); this.stage.play(i, act); if (random() < 0.7) this.say(i, pick(LINES[p.character].bad)); await this.wait(0.5, true); if (settings.get().camera !== 'top') this.stage.shot('hero', { i, d: 2.9, restart: true }); await this.wait(1.7, true); this.drop(s); this.bubble.hidden = true;
  }
  /** Shows the last seconds of the stroke again, slowly and from the side. */
  async replay(i) {
    const R = this.rec; if (R.length < 20) return; let k = max(0, R.findIndex((r) => r.time > R[R.length - 1].time - 4.2)); const ball = { ...R[k], path: null }; this.app.bars(true); this.app.caption(t('Replay'), t('Because it was beautiful'), 'small'); this.stage.play(i, 'address'); this.show0 = { ball, i, t: R[k].t }; let q = R[k].time;
    this.stage.shot('orbit', { at: ball, from: this.camAngle + 2.2, d: 2.1, up: 0.8, look: 0.1, speed: 0.16, cut: true, restart: true });
    await this.until(() => { q += this.dt * 0.55; while (k < R.length - 1 && R[k].time < q) k++; Object.assign(ball, R[k]); this.show0.t = R[k].t; return k >= R.length - 1; }, true); this.sfx('sink'); this.stage.celebrate(true); await this.wait(0.8, true); this.show0 = null; this.app.bars(false); this.app.caption();
  }
  async summary(i, log) {
    this.state = 'card'; this.el.classList.remove('on'); const last = this.round.over; let note = '';
    if (this.round.rules === 'skins') note = log.winner !== null ? t('{name} takes {n} skins', { name: this.players[log.winner].name, n: log.pot }) : t('Tied. The next hole is worth {n} skins', { n: this.round.pot }); else if (this.round.rules === 'match') note = log.winner !== null ? t('{name} wins the hole', { name: this.players[log.winner].name }) : t('Hole halved'); else if (log.lost.length) note = `${log.lost.map((k) => this.players[k].name).join(', ')}: ${t('one life less')}`;
    this.stage.shot('orbit', { at: { x: this.level.cols / 2, y: this.level.rows / 2, z: 0 }, d: max(6, this.level.cols * 0.75), up: 4, look: 0, speed: 0.05, restart: true });
    if (last || (this.n === 1 && this.demo)) return;
    const el = h('div', { class: 'sheet card-sheet' }, h('h2', {}, t('After {n} of {m} holes', { n: i + 1, m: this.round.holes.length })), note && h('p', { class: 'note' }, note), scorecard(this.round), this.n > 1 && standings(this.round), h('button', { type: 'button', class: 'btn btn-primary next', onClick: () => this.skip() }, t('Next hole')));
    this.app.sheet(el); await this.wait(this.demo ? 4 : 3600, true); this.app.sheet(null);
  }

  /* ---------------------------------------------------------------- films */

  async flyover() {
    this.app.bars(true); const d = this.def; this.app.caption(t(d.name), d.tip ? t(d.tip) : '', '', `${t('Hole {n}', { n: this.h + 1 })} · ${t('Par {n}', { n: d.par })}`); this.stage.shot('fly', { T: 4.6, cut: true, restart: true }); await this.wait(5, true);
  }
  async worldFilm(world) {
    const W = this.app.worlds.find((w) => w.id === world), L = this.level, who = this.round.active, c = { x: min(L.cols - 1.5, max(1.5, L.cols / 2)), y: L.rows + 1.7 }; if (!W) return;
    this.app.bars(true); this.stage.shot('orbit', { at: { x: L.cols / 2, y: L.rows / 2, z: 0 }, from: 0.9, d: max(6, L.cols * 0.62), up: 2.6, look: 0.3, speed: 0.12, cut: true, restart: true }); this.app.caption(t(W.name), '', 'big', t('Welcome to')); await this.wait(3.2, true);
    const w = who.length; who.forEach((i, k) => { const x = c.x + (k - (w - 1) / 2) * 0.95; this.stage.place(i, x - 3.4, c.y, PI / 2); this.stage.walk(i, x, c.y, 0, undefined, 2).then(() => { if (!this.dead) this.stage.play(i, pick(['wave', 'hero', 'fist', 'bow'])); }); });
    this.stage.shot('group', { at: { x: c.x, y: c.y, z: this.stage.standAt(c.x, c.y) }, w: max(3.2, w * 1.05), cut: true, restart: true }); this.app.caption(); await this.wait(2.3, true); const i = pick(who); this.say(i, pick(LINES[this.players[i].character].idle), 2.6); await this.wait(2.2, true); this.bubble.hidden = true; this.spots = []; this.crowd(-1);
  }
  async spinWheel(win) {
    const N = WHEEL.length, idx = WHEEL.indexOf(win), c = h('canvas', { class: 'wheel', width: 720, height: 720 }), x = c.getContext('2d'), say = h('p', { class: 'wheel-text' }), el = h('div', { class: 'sheet wheel-sheet' }, h('h2', {}, t('Wheel of Luck')), c, say); this.app.sheet(el); const goal = PI * 2 * 5 - ((idx + 0.5) / N) * PI * 2 + (random() - 0.5) * (0.7 / N) * PI * 2, col = ['#ff4d5e', '#ffc21f', '#2f8fff', '#2fc46b', '#b05cff', '#ff8a2a'];
    const draw = (a) => { x.clearRect(0, 0, 720, 720); x.save(); x.translate(360, 372); for (let k = 0; k < N; k++) { const q = a - PI / 2 + (k / N) * PI * 2, e = q + (PI * 2) / N; x.beginPath(); x.moveTo(0, 0); x.arc(0, 0, 330, q, e); x.closePath(); x.fillStyle = col[k % 6]; x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 5; x.stroke(); x.save(); x.rotate((q + e) / 2); x.translate(238, 0); x.rotate(PI / 2); x.font = '82px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff'; x.fillText(WHEEL[k].icon, 0, 0); x.restore(); } x.beginPath(); x.arc(0, 0, 330, 0, PI * 2); x.lineWidth = 18; x.strokeStyle = '#3a1d10'; x.stroke(); for (let k = 0; k < 24; k++) { x.beginPath(); x.arc(cos((k / 24) * PI * 2) * 330, sin((k / 24) * PI * 2) * 330, 6, 0, 7); x.fillStyle = (k + floor(this.time * 5)) % 2 ? '#fff3b0' : '#ff9d00'; x.fill(); } x.beginPath(); x.arc(0, 0, 58, 0, 7); x.fillStyle = '#fff'; x.fill(); x.lineWidth = 8; x.stroke(); x.fillStyle = '#e33'; x.font = '64px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('⛳', 0, 4); x.restore(); x.beginPath(); x.moveTo(330, 4); x.lineTo(390, 4); x.lineTo(360, 78); x.closePath(); x.fillStyle = '#fff'; x.fill(); x.lineWidth = 6; x.strokeStyle = '#3a1d10'; x.stroke(); };
    const s = this.time || 0, T = settings.get().reduceMotion ? 0.8 : 3.8; let slot = -1; draw(0); await this.until(() => { const k = min(1, ((this.time || 0) - s) / T), e = 1 - (1 - k) ** 3, a = goal * e, q = floor((a / (PI * 2)) * N); if (q !== slot) { slot = q; this.sfx('wheel'); } draw(a); return k >= 1; }, true);
    draw(goal); this.sfx('levelup'); say.replaceChildren(h('b', {}, `${win.icon} ${t(win.name)}`), h('br'), t(win.text)); await this.wait(2.6, true); this.app.sheet(null);
  }
  /** The winners climb the podium. */
  async finale() {
    this.state = 'finale'; this.app.sheet(null); const R = this.round, S = R.standings(), L = this.level, z = this.stage.standAt(L.cols / 2, L.rows + 2), cx = L.cols / 2, cy = L.rows + 2; this.el.classList.remove('on'); this.stage.setBalls(this.players.map(() => null), -1); this.stage.aim(null);
    if (this.n > 1 || !this.demo) {
      const at = [[0, 0.75], [-1.05, 0.5], [1.05, 0.3]]; S.forEach((s, k) => { this.stage.show(s.i, true); const [dx, up] = at[k] || [(k % 2 ? -1 : 1) * (2.1 + floor((k - 3) / 2) * 0.95), 0]; this.stage.place(s.i, cx + dx, cy + (k > 2 ? 0.2 : 0), 0, up ? z + up : undefined); this.stage.play(s.i, k ? 'idle' : 'wave'); });
      this.app.bars(true); this.app.sound.playMusic('title'); this.app.sound.setIntensity(0.9); this.stage.shot('group', { at: { x: cx, y: cy, z: z + 0.6 }, w: max(7.6, min(this.n, 8) * 1.35), cut: true, restart: true }); this.sfx('bigwin'); const w = this.players[S[0].i]; const tie = S.filter((s) => s.rank === 1).map((s) => this.players[s.i].name).join(' & ');
      this.app.caption(this.n > 1 ? (tie.includes(' & ') ? t('{name} share the victory!', { name: tie }) : t('{name} wins!', { name: tie })) : t('Round complete!'), '', 'big prize', t('The award ceremony')); await this.wait(1.2, true); S.forEach((s, k) => this.stage.play(s.i, k < 1 ? pick(CHEERS[this.players[s.i].character]) : k < 3 ? pick(['wave', 'bow', 'shrug']) : pick(SULKS[this.players[s.i].character])));
      this.stage.celebrate(true); this.sfx('applause', undefined, { amount: 1.8 }); this.say(S[0].i, pick(LINES[w.character].good), 3); await this.wait(1.6, true); this.stage.shot('hero', { i: S[0].i, d: 3.5, restart: true }); this.stage.play(S[0].i, pick(CHEERS[w.character])); await this.wait(3, true); this.stage.shot('group', { at: { x: cx, y: cy, z: z + 0.6 }, w: max(7.6, min(this.n, 8) * 1.35), restart: true }); this.app.bars(false); this.app.caption(); this.bubble.hidden = true;
    }
    this.done = true; if (this.demo) { this.app.next(); return; } this.app.results(this, S);
  }
  /** Prizes nobody asked for. */
  awards() {
    if (this.n < 2) return []; const A = [['splash', '🐟', N_('Friend of the fishes')], ['walls', '🧱', N_('Wall whisperer')], ['bumps', '🤕', N_('Headache of the day')], ['coins', '🪙', N_('Money first')], ['lips', '💋', N_('So close, so often')], ['air', '✈️', N_('Frequent flyer')], ['far', '📏', N_('Longest putt')], ['time', '🐌', N_('Thinker of the round')]], out = [], used = new Set();
    for (const [k, icon, name] of A) { const v = this.stats.map((s) => s[k]), m = max(...v), i = v.indexOf(m); if (m > (k === 'time' ? 20 : 0) && v.filter((x) => x === m).length === 1 && !used.has(i)) { used.add(i); out.push({ i, icon, name }); } } return out;
  }

  /* --------------------------------------------------------------- server */

  reportStart() {
    if (this.demo || !this.setup.holes.every((x) => x.ranked) || !this.players.some((p) => !p.cpu)) return; const { api } = this.app;
    this.online = api.startRound({ rules: this.setup.rules, difficulty: this.setup.difficulty, holes: this.setup.holes.map((x) => x.def.id), players: this.players.map((p) => ({ name: p.name, character: p.character, cpu: !!p.cpu })) }).then((r) => r.id, (e) => { console.warn('round not registered:', e.message); return null; });
  }
  reportHole(i, res) { if (!this.online) return; const results = res.map((r, player) => r && { player, strokes: r.strokes, coins: r.coins, seconds: Math.round(r.time * 10) / 10, done: r.done }).filter(Boolean); this.online = this.online.then((id) => id && this.app.api.finishHole(id, { hole: i, results }).then(() => id, (e) => { console.warn('hole not registered:', e.message); return null; })); }
  score(i) { return Math.round(this.round.points(i) * this.diff.score); }
  async submit() { const id = await this.online; if (!id) return null; const best = this.players.map((p, i) => i).filter((i) => !this.players[i].cpu).sort((a, b) => this.score(b) - this.score(a))[0]; return this.app.api.submit(id, this.players[best].name, this.score(best), this.setup.difficulty).then((r) => r.places, () => null); }

  /* ----------------------------------------------------------------- frame */

  frame(dt) {
    if (this.dead) return; if (this.paused) { this.stage?.frame(0.0001, this.world?.t ?? 0); return; }
    const fast = isHeld('speed') && ['think', 'roll', 'swing', 'rest', 'holed'].includes(this.state) ? 4 : 1, d = dt * fast; this.dt = d; this.time = (this.time || 0) + d;
    if (this.world && this.state !== 'load' && this.level && this.stage.level === this.level) {
      if (this.state === 'aim') this.steer(dt); if (this.state !== 'load') this.camera(dt);
      const b = this.ball; if (this.cupAt && b?.time > this.cupAt && this.state === 'roll') { if (this.rate === 1) { this.rate = 0.4; this.stage.shot('cup', { angle: Math.atan2(b.vy, b.vx) }); } }
      this.acc = min(this.acc + d * this.rate, 0.25); const n = floor(this.acc / DT); this.acc -= n * DT; for (let k = 0; k < n; k++) { this.world.tick(); if (this.state === 'roll' && b && !(k & 1)) this.rec.push({ time: b.time, t: this.world.t, x: b.x, y: b.y, z: b.z, mode: b.mode, vx: b.vx, vy: b.vy }); }
      if (this.world.events.length) for (const e of this.world.events.splice(0)) this.event(e);
      if ((this.state === 'aim' || this.state === 'think') && b) { if (b.mode === 'out') { this.drop(this.st[this.cur]); toast(t('Pushed off the course. Free drop!')); } if (b.mode === 'idle') this.drawAim(); }
      if (this.state === 'aim') this.power(this.aim.power); if (['aim', 'think', 'swing', 'roll'].includes(this.state) && !(this.rate < 1)) this.follow();
      const show = this.show0; if (show) this.stage.setBalls(this.players.map((_, k) => (k === show.i ? show.ball : null)), show.i); else this.stage.setBalls(this.st.map((s) => (s && !s.over ? s.ball : s?.ball.mode === 'path' ? s.ball : null)), this.cur, !this.phys.ballHits);
    }
    this.stage?.frame(dt, this.show0 ? this.show0.t : this.world?.t ?? 0); this.overlay(dt);
    for (const w of [...this.waits]) { if (w.fn ? w.fn() : (w.s -= w.skip && fast > 1 ? d : d) <= 0) { this.waits.splice(this.waits.indexOf(w), 1); w.ok(); } if (this.dead) break; }
  }
  event(e) {
    const b = e.ball, i = this.st.findIndex((s) => s?.ball === b), S = this.stats[i] || {}; this.stage.event(e); const v = min(1, e.v / 6), at = { v };
    switch (e.type) {
      case 'wall': if (e.v > 0.25) this.sfx('wall', b.x, at); S.walls++; break; case 'post': case 'obstacle': this.sfx('post', b.x, at); S.bumps++; if (e.v > 5 && random() < 0.3) this.sfx('aww'); break; case 'bumper': this.sfx('bumper', b.x); S.bumps++; break; case 'ball': this.sfx('ball', b.x, at); break;
      case 'coin': this.sfx('coin', b.x); S.coins++; this.chips(); break; case 'sink': this.sfx('sink', b.x); break; case 'lip': this.sfx('lip', b.x); S.lips++; if (this.state === 'roll') this.sfx('aww'); break; case 'splash': this.why = e.o?.surf === 'lava' ? 'lava' : 'water'; this.sfx(this.why === 'lava' ? 'sizzle' : 'splash', b.x); break; case 'oob': this.why = 'oob'; this.sfx('oob', b.x); break;
      case 'fly': this.sfx('fly', b.x); S.air++; break; case 'land': this.sfx('land', b.x, at); break; case 'pipe': this.sfx('pipe', b.x); break; case 'pipeout': case 'pipeOut': this.sfx('pipeout', b.x); break; case 'load': this.sfx('load', b.x); break; case 'cannon': this.sfx('cannon', b.x); if (navigator.vibrate && settings.get().vibrate) navigator.vibrate(60); break; case 'spring': case 'boost': case 'loop': case 'loopfail': this.sfx(e.type, b.x); break; case 'looped': this.sfx('cheer', undefined, { amount: 0.5 }); break; default:
    }
  }

  /* --------------------------------------------------------------- input */

  /** A bound key or pad button. */
  action(a) {
    if (this.demo) { this.app.title(); return true; }
    switch (a) {
      case 'confirm': if (this.state === 'aim' && !this.drag) { if (settings.get().swing === 'meter' && !this.meter) this.meter = 0.001; else this.shoot(); return true; } return this.skip() || true;
      case 'left': case 'right': case 'up': case 'down': return this.state === 'aim'; case 'cancel': if (this.drag || this.meter) { this.drag = null; this.meter = 0; } else this.app.pause(); return true;
      case 'menu': this.app.pause(); return true; case 'view': this.app.toggleView(); return true; case 'camera': this.toggleCamera(); return true; case 'resetCamera': this.stage.resetView(); return true; case 'mulligan': this.mulligan(); return true;
      case 'guide': { const g = !settings.get().guide; settings.set({ guide: g }); this.guideAt = 0; toast(g ? t('Aiming guide on') : t('Aiming guide off')); return true; } case 'card': this.app.showCard(this); return true; case 'help': this.app.help(this.setup.rules); return true; default: return false;
    }
  }
  toggleCamera() { settings.set({ camera: settings.get().camera === 'top' ? 'follow' : 'top' }); this.stage.resetView(); this.follow(); this.tools(); }
  mulligan() {
    const s = this.st?.[this.cur]; if (this.state !== 'aim' || !s?.last || this.players[this.cur].cpu) return; if (this.mulligans[this.cur] <= 0) { toast(t('No mulligans left')); return; }
    this.mulligans[this.cur]--; const b = s.ball, l = s.last; s.at = { x: l.x, y: l.y }; this.drop(s); b.coins = l.coins; s.strokes = l.strokes; this.world.taken = new Set(s.taken); s.last = null; this.stats[this.cur].coins = b.coins; this.redo = true; this.sfx('poof', b.x); toast(t('That one never happened')); this.chips(); this.stage.load(this.level, this.world0, this.players, { holeScale: this.phys.hole || 1, ballScale: this.phys.ball || 1 });
  }
  pointer(type, e) {
    if (this.demo) { if (type === 'down') this.app.title(); return; }
    const P = (this.fingers ||= new Map()), S = settings.get();
    if (type === 'down') {
      P.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, b: e.button }); if (P.size > 1) { this.drag = null; this.pinch = null; this.power(this.aim.power); return; } if (this.state === 'aim' && !e.button) this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, p: this.aim.power, a: this.aim.angle }; else if (!e.button) this.skip();
    } else if (type === 'move') {
      const f = P.get(e.pointerId); if (!f) return; const dx = e.clientX - f.x, dy = e.clientY - f.y; f.x = e.clientX; f.y = e.clientY;
      if (P.size === 2) { const [a, b] = [...P.values()], d = hypot(a.x - b.x, a.y - b.y); if (this.pinch) this.stage.zoom(this.pinch / d); this.pinch = d; this.stage.orbit(-dx * 0.004, dy * 0.004); return; }
      if (f.b === 2 || f.b === 1) { this.stage.orbit(-dx * 0.006, dy * 0.006); return; }
      const g = this.drag; if (g && g.id === e.pointerId && this.state === 'aim') { const k = S.drag === 'pull' ? -1 : 1, vx = (f.x - g.x) * k, vy = (f.y - g.y) * k, d = hypot(vx, vy); g.on = d > 12; if (g.on) { this.aim.angle = this.stage.screenAngle(vx, vy); this.aim.power = min(1, max(0.02, (d - 10) / (min(innerWidth, innerHeight) * 0.42))); this.meter = 0; } else { this.aim.angle = g.a; this.aim.power = g.p; } }
    } else { P.delete(e.pointerId); if (P.size < 2) this.pinch = null; const g = this.drag; if (g && g.id === e.pointerId) { this.drag = null; if (type === 'up' && g.on) this.shoot(); else if (g.on) { this.aim.angle = g.a; this.aim.power = g.p; } } }
  }
  wheelZoom(e) { this.stage?.zoom(e.deltaY > 0 ? 1.1 : 0.91); }

  /* ----------------------------------------------------------------- HUD */

  hud() {
    const btn = (id, icon, label, fn) => h('button', { type: 'button', class: `hud-btn hud-${id}`, title: t(label), 'aria-label': t(label), onClick: (e) => { e.currentTarget.blur(); fn(); } }, icon);
    this.title = h('div', { class: 'hud-hole' }); this.list = h('div', { class: 'hud-players' }); this.bar = h('div', { class: 'power', hidden: true }, h('i'), h('span')); this.tipEl = h('div', { class: 'hud-hint', role: 'status' }); this.bannerEl = h('div', { class: 'banner', role: 'status' }); this.bubble = h('div', { class: 'bubble', hidden: true }); this.clock = h('div', { class: 'hud-clock', hidden: true }); this.twist = h('div', { class: 'hud-twist', hidden: true });
    this.btnView = btn('view', '2D', N_('Switch between 2D and 3D'), () => this.app.toggleView()); this.btnCam = btn('cam', '🎥', N_('Camera: behind the ball / whole course'), () => this.toggleCamera()); this.btnMul = btn('mul', '↩', N_('Mulligan (take the stroke again)'), () => this.mulligan());
    this.el = h('div', { class: `hud ${this.demo ? 'demo' : ''}` }, h('div', { class: 'hud-left' }, this.title, this.twist, this.list), h('div', { class: 'hud-right' }, btn('menu', '☰', N_('Pause menu / back'), () => this.app.pause()), this.btnView, this.btnCam, this.btnMul, btn('card', '📋', N_('Scorecard'), () => this.app.showCard(this)), btn('help', '?', N_('Rules and help'), () => this.app.help(this.setup.rules))), this.clock, this.bannerEl, h('div', { class: 'hud-bottom' }, this.tipEl, this.bar), this.bubble, this.demo && h('div', { class: 'demo-tag' }, h('b', {}, t('DEMO')), t('Press any key to play')));
    this.app.hud.append(this.el); this.tools();
  }
  relabel() { const old = this.el; const on = old.classList.contains('on'); this.hud(); old.remove(); this.el.classList.toggle('on', on); if (this.def) { this.head(); this.chips(); } }
  tools() { this.btnView.textContent = settings.get().view === '3d' ? '2D' : '3D'; this.btnCam.classList.toggle('on', settings.get().camera === 'top'); const k = this.mulligans?.[this.cur] ?? 0; this.btnMul.hidden = !(this.state === 'aim' && this.st?.[this.cur]?.last && k > 0); this.btnMul.dataset.n = k; }
  head() {
    const d = this.def; this.title.replaceChildren(h('b', {}, `${this.h + 1}/${this.round.holes.length}`), h('span', {}, h('strong', {}, t(d.name)), h('small', {}, `${t('Par {n}', { n: d.par })} · ${t(this.rule.name)} · ${this.diff.icon} ${t(this.diff.name)}`)));
    this.twist.hidden = !this.wheel || this.wheel.id === 'free'; if (this.wheel) this.twist.replaceChildren(h('b', {}, this.wheel.icon), h('span', {}, t(this.wheel.name)), this.phys.wind ? (this.windEl = h('i', { class: 'wind' }, '➤')) : ''); if (!this.wheel && this.phys.wind) { this.twist.hidden = false; this.twist.replaceChildren(h('b', {}, '🌬️'), (this.windEl = h('i', { class: 'wind' }, '➤'))); } this.chips();
  }
  chips() {
    const many = this.n > 4; this.list.classList.toggle('many', many); this.list.replaceChildren(...this.players.map((p, i) => { const s = this.st?.[i], R = this.round; if (!R.alive(i) && !s) return null; const extra = this.round.rules === 'survivor' ? '❤'.repeat(R.lives[i]) : R.rules === 'match' || R.rules === 'skins' ? `${R.won[i]}` : R.rules === 'stableford' ? `${R.value(i)}` : ''; const el = h('div', { class: `chip ${i === this.cur && this.state !== 'card' ? 'on' : ''} ${s?.over ? 'over' : ''}` }, face(p), h('span', { class: 'chip-name' }, p.name), extra && h('small', {}, extra), s?.ball.coins ? h('em', {}, `●${s.ball.coins}`) : null, h('b', {}, s ? s.strokes : '–')); el.style.setProperty('--pc', p.color); return el; }).filter(Boolean));
  }
  power(v) { this.bar.hidden = v === null; if (v !== null) { this.bar.firstChild.style.transform = `scaleX(${v})`; this.bar.lastChild.textContent = `${Math.round(v * 100)}`; } }
  hint(text, s = 5) { this.tipEl.textContent = text; this.tipT = text ? s : 0; this.tipEl.classList.toggle('in', !!text); }
  banner(a, b, s = 2, cls = '') { const el = this.bannerEl; el.className = `banner ${cls}`; void el.offsetWidth; el.replaceChildren(h('b', {}, a), b ? h('span', {}, b) : ''); el.classList.add('in'); this.bannerT = s; }
  overlay(dt) {
    if (this.bannerT > 0 && (this.bannerT -= dt) <= 0) this.bannerEl.classList.remove('in'); if (this.tipT > 0 && (this.tipT -= dt) <= 0) this.tipEl.classList.remove('in');
    if (!this.bubble.hidden) { if ((this.bubbleT -= dt) <= 0) this.bubble.hidden = true; else { const p = this.stage.headOf?.(+this.bubble.dataset.i); if (p) { this.bubble.style.left = `${min(innerWidth - 130, max(130, p.x))}px`; this.bubble.style.top = `${min(innerHeight - 90, max(this.bubble.offsetHeight + innerHeight * (this.app.film.classList.contains('on') ? 0.13 : 0.02), p.y))}px`; this.bubble.style.visibility = p.on ? '' : 'hidden'; } } }
    if (this.windEl && this.phys?.wind && this.ball) { const a = this.stage.project(this.ball.x, this.ball.y, this.ball.z), b = this.stage.project(this.ball.x + cos(this.phys.windDir) * 0.5, this.ball.y + sin(this.phys.windDir) * 0.5, this.ball.z); this.windEl.style.transform = `rotate(${Math.atan2(b.y - a.y, b.x - a.x)}rad)`; }
  }
}
export { HOUSE, byId };
