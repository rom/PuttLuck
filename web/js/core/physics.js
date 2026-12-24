// Ball physics. Deterministic: the same start, time and shot give the same
// result, so computer players, aiming guides, replays and tests can look ahead
// with the very code that moves the real ball. Fixed steps of 1/240 s.

import { BALL_R, HOLE_R, MOVING, RAD, WALL_H, blowing, clamp, lerp, movingParts, reach } from './level.js';

export const DT = 1 / 240;
export const MAX_SPEED = 9.5;
export const G = 9.8;
export const ROLL_LIMIT = 24; // seconds; then a ball that is still moving is stopped

/** What the wheel of luck and the difficulty change. */
export const PHYS = {
  gravity: 1, friction: 1, bounce: 1, ball: 1, hole: 1, speed: 1, wind: 0, windDir: 0, catch: 4.4, magnet: 0, ballHits: false,
};
/** Speed of a shot with power 0..1: fine control at the low end. */
export const shotSpeed = (p) => 0.35 + (MAX_SPEED - 0.35) * Math.pow(clamp(p, 0, 1), 1.35);
export const speedToPower = (v) => Math.pow(clamp((v - 0.35) / (MAX_SPEED - 0.35), 0, 1), 1 / 1.35);

export function makeBall(x, y, z = 0) {
  return { x, y, z, vx: 0, vy: 0, vz: 0, mode: 'idle', time: 0, coins: 0, path: null, cool: 0, out: '', still: 0 };
}

const F = {}; // scratch for floor()

export class World {
  constructor(level, phys = {}) {
    this.level = level;
    this.p = { ...PHYS, ...phys };
    this.step = 0; // time in whole steps, so that time never drifts
    this.balls = [];
    this.events = []; // { type, ball, v, o }
    this.taken = new Set(); // coins already collected on this hole, "ball index:coin index"
    this.r = BALL_R * this.p.ball;
    this.holeR = Math.max(HOLE_R * this.p.hole, this.r * 1.15);
    const O = level.objs;
    this.moving = O.filter((o) => MOVING.has(o.t)).map((o) => ({ o, reach: reach(o) + this.r + 0.05 }));
    this.round = O.filter((o) => o.t === 'post' || o.t === 'bumper');
    this.zones = O.filter((o) => ['boost', 'conveyor', 'fan', 'magnet'].includes(o.t)).map((o) => ({ ...o, c: Math.cos(o.rot * RAD || 0), s: Math.sin(o.rot * RAD || 0) }));
    this.takers = O.filter((o) => ['pipe', 'loop', 'cannon', 'spring'].includes(o.t)).map((o) => ({ ...o, c: Math.cos(o.rot * RAD || 0), s: Math.sin(o.rot * RAD || 0) }));
  }

  get t() { return this.step * DT * this.p.speed; }

  add(x, y) {
    const b = makeBall(x, y, this.level.heightAt(x, y) ?? 0);
    b.i = this.balls.length;
    this.balls.push(b);
    return b;
  }

  /** A second world at the same moment with one ball, for looking ahead. */
  fork(ball) {
    const w = Object.create(World.prototype);
    Object.assign(w, this);
    w.events = [];
    w.taken = new Set();
    w.quiet = true;
    w.balls = [{ ...ball, i: 0, path: ball.path && { ...ball.path } }];
    if (this.p.ballHits) for (const b of this.balls) if (b.i !== ball.i && b.mode === 'idle') w.balls.push({ ...b, i: w.balls.length });
    return w;
  }

  shoot(ball, angle, power) {
    const v = shotSpeed(power);
    ball.vx = Math.cos(angle) * v; ball.vy = Math.sin(angle) * v; ball.vz = 0;
    ball.mode = 'roll'; ball.time = 0; ball.cool = 0; ball.still = 0;
  }

  emit(type, ball, v = 0, o = null) { if (!this.quiet) this.events.push({ type, ball, v, o }); }

  get busy() { return this.balls.some((b) => b.mode !== 'idle' && b.mode !== 'holed' && b.mode !== 'out'); }

  /** Advance one step. */
  tick() {
    const t = this.t;
    for (const b of this.balls) this._ball(b, t);
    if (this.p.ballHits && this.balls.length > 1) this._balls();
    this.step++;
  }

  _ball(b, t) {
    if (b.mode === 'holed' || b.mode === 'out') return;
    if (b.mode === 'idle') { this._wake(b, t); if (b.mode === 'idle') return; }
    b.time += DT;
    if (b.cool > 0) b.cool -= DT;
    if (b.mode === 'path') { this._path(b); return; }
    const { level, p, r } = this;
    const g = G * p.gravity;
    let f = level.floor(b.x, b.y, F);

    if (b.mode === 'roll' && f) {
      const sp = Math.hypot(b.vx, b.vy), k = p.friction;
      const s = f.surf;
      let ax = -g * 0.714 * f.gx, ay = -g * 0.714 * f.gy;
      const slope = Math.hypot(ax, ay);
      let fr = s.f * k * Math.sqrt(p.gravity);
      if (this.zones.length) {
        for (const z of this.zones) {
          const dx = b.x - z.x, dy = b.y - z.y, u = dx * z.c + dy * z.s, v = -dx * z.s + dy * z.c;
          if (z.t === 'boost') {
            if (Math.abs(u) < z.w / 2 && Math.abs(v) < z.h / 2) {
              ax += z.c * z.power; ay += z.s * z.power;
              if (b.zone !== z) { b.zone = z; this.emit('boost', b, sp, z); }
            } else if (b.zone === z) b.zone = null;
          } else if (z.t === 'conveyor') {
            if (Math.abs(u) < z.w / 2 && Math.abs(v) < z.h / 2) { ax += (z.c * z.speed - b.vx) * 3; ay += (z.s * z.speed - b.vy) * 3; fr = 0; }
          } else if (z.t === 'fan') {
            if (u > 0 && u < z.len && Math.abs(v) < z.w / 2 && blowing(z, t)) { const q = z.force * (1 - (0.6 * u) / z.len); ax += z.c * q; ay += z.s * q; }
          } else {
            const d = Math.hypot(dx, dy);
            if (d < z.r && d > 0.05) { const q = z.force * (1 - d / z.r); ax -= (dx / d) * q; ay -= (dy / d) * q; }
          }
        }
      }
      if (p.wind) { ax += Math.cos(p.windDir) * p.wind; ay += Math.sin(p.windDir) * p.wind; }
      const hx = level.hole.x - b.x, hy = level.hole.y - b.y, hd = Math.hypot(hx, hy);
      if (p.magnet && hd < 1.3 && hd > 0.01) { ax += (hx / hd) * p.magnet; ay += (hy / hd) * p.magnet; }
      // the cup
      if (hd < this.holeR) {
        const deep = 1 - hd / this.holeR;
        if (sp < p.catch * (0.35 + deep) || sp < 1) {
          b.mode = 'path';
          b.path = { kind: 'sink', t: 0, x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy };
          this.emit('sink', b, sp);
          return;
        }
        ax += (hx / hd) * sp * 14 * (1 - deep) + 0; ay += (hy / hd) * sp * 14 * (1 - deep); // rim
        if (!b.lip) { b.lip = true; this.emit('lip', b, sp); }
      } else if (b.lip) b.lip = false;
      // friction
      const drive = Math.hypot(ax, ay);
      const dec = fr + s.drag * k * sp;
      if (sp < 0.06 && drive <= fr * 1.02 + 0.02) {
        b.still += DT;
        if (b.still > 0.05) { this._rest(b); return; }
      } else b.still = 0;
      if (sp > 1e-6) {
        const q = Math.max(0, sp - dec * DT) / sp;
        b.vx *= q; b.vy *= q;
      }
      if (sp > 0.06 || drive > fr) { b.vx += ax * DT; b.vy += ay * DT; }
      const cap = Math.hypot(b.vx, b.vy);
      if (cap > 13) { b.vx *= 13 / cap; b.vy *= 13 / cap; }
      if (slope > 0 && b.time > ROLL_LIMIT) { this._rest(b); return; }
      if (b.time > ROLL_LIMIT) { this._rest(b); return; }
      b.vz = f.gx * b.vx + f.gy * b.vy; // follow the slope
    } else {
      b.mode = 'air';
      b.vz -= g * DT;
      if (p.wind) { b.vx += Math.cos(p.windDir) * p.wind * DT * 0.6; b.vy += Math.sin(p.windDir) * p.wind * DT * 0.6; }
    }

    b.x += b.vx * DT; b.y += b.vy * DT;
    const z0 = b.z;
    b.z += b.vz * DT;
    this._collide(b, t);
    if (this.takers.length && this._take(b)) return;

    f = level.floor(b.x, b.y, F);
    if (!f) {
      if (b.mode === 'roll') { b.mode = 'air'; }
      const c = level.cellAt(b.x, b.y);
      const low = -1.3;
      if (b.z < low || (!c && b.z < -0.15) || b.time > ROLL_LIMIT) this._out(b, 'oob');
      return;
    }
    if (b.mode === 'roll') {
      if (b.z > f.h + 0.012) { b.mode = 'air'; if (b.z - f.h > 0.05) this.emit('fly', b, Math.hypot(b.vx, b.vy)); } else b.z = f.h;
    } else if (b.z <= f.h) {
      if (z0 < f.h - 0.35) { this._out(b, 'oob'); return; } // slipped in under the edge
      const n = b.vz - (f.gx * b.vx + f.gy * b.vy);
      b.z = f.h;
      if (n < -1.1 && !f.surf.hazard && f.surf.id !== 'sand' && f.surf.id !== 'goo') {
        b.vz = -n * 0.42 * p.bounce + (f.gx * b.vx + f.gy * b.vy);
        const q = 1 - Math.min(0.4, -n * 0.07); b.vx *= q; b.vy *= q;
        this.emit('land', b, -n);
      } else {
        if (n < -0.5) this.emit('land', b, -n);
        b.mode = 'roll';
      }
    }
    if (f.surf.hazard && b.z <= f.h + 0.01) { this._out(b, f.surf.id); return; }
    if (level.coins.length && b.z < f.h + 0.4) {
      for (let i = 0; i < level.coins.length; i++) {
        const c = level.coins[i], key = b.i * 100 + i;
        if (Math.hypot(b.x - c.x, b.y - c.y) < 0.32 && !this.taken.has(key)) { this.taken.add(key); b.coins++; this.emit('coin', b, 0, c); }
      }
    }
    if (b.mode === 'air' && b.time > ROLL_LIMIT) this._rest(b);
  }

  _rest(b) {
    b.vx = b.vy = b.vz = 0; b.mode = 'idle'; b.still = 0;
    const h = this.level.heightAt(b.x, b.y);
    if (h !== null) b.z = h;
    this.emit('rest', b);
  }

  _out(b, why) { b.mode = 'out'; b.out = why; this.emit(why === 'oob' ? 'oob' : 'splash', b, Math.hypot(b.vx, b.vy), { surf: why }); }

  /** Obstacles push a resting ball. */
  _wake(b, t) {
    for (const m of this.moving) {
      const dx = b.x - m.o.x, dy = b.y - m.o.y;
      if (dx * dx + dy * dy > m.reach * m.reach) continue;
      movingParts(m.o, t, (x1, y1, x2, y2, r) => {
        const [d] = closest(x1, y1, x2, y2, b.x, b.y);
        if (d < r + this.r && b.mode === 'idle') { b.mode = 'roll'; b.time = 0; b.still = 0; }
      });
    }
  }

  _collide(b, t) {
    const { level, r, p } = this;
    for (const i of level.near(b.x, b.y)) {
      const s = level.segs[i];
      const dx = s.x2 - s.x1, dy = s.y2 - s.y1, L = dx * dx + dy * dy || 1e-9;
      const k = clamp(((b.x - s.x1) * dx + (b.y - s.y1) * dy) / L, 0, 1);
      if (b.z > lerp(s.a, s.b, k) - (s.kind === 'cliff' ? 0.09 : 0.025)) continue; // a cliff is no wall for a ball on top of it
      const nx = b.x - (s.x1 + dx * k), ny = b.y - (s.y1 + dy * k), d = Math.hypot(nx, ny);
      if (d >= r) continue;
      this._hit(b, nx, ny, d, r, 0, 0, 0.74 * p.bounce, 0, 'wall', s.ref);
    }
    for (const o of this.round) {
      const nx = b.x - o.x, ny = b.y - o.y, d = Math.hypot(nx, ny), R = o.r + r;
      if (d >= R || b.z > (level.heightAt(o.x, o.y) ?? 0) + 0.9) continue;
      this._hit(b, nx, ny, d, R, 0, 0, o.t === 'bumper' ? 1 : 0.7 * p.bounce, o.t === 'bumper' ? 2.6 : 0, o.t, o);
    }
    for (const m of this.moving) {
      const ox = b.x - m.o.x, oy = b.y - m.o.y;
      if (ox * ox + oy * oy > m.reach * m.reach) continue;
      movingParts(m.o, t, (x1, y1, x2, y2, pr, vx, vy, w, cx, cy, o) => {
        const [d, px, py] = closest(x1, y1, x2, y2, b.x, b.y), R = pr + r;
        if (d >= R || b.z > (level.heightAt(o.x, o.y) ?? 0) + 0.7) return;
        this._hit(b, b.x - px, b.y - py, d, R, (vx - w * (py - cy)) * p.speed, (vy + w * (px - cx)) * p.speed, 0.6 * p.bounce, 0, 'obstacle', o);
      });
    }
  }

  /** Push the ball out along n and reflect it off something moving at (ux, uy). */
  _hit(b, nx, ny, d, R, ux, uy, e, kick, type, o) {
    if (d < 1e-6) { nx = -b.vx || 1; ny = -b.vy; d = Math.hypot(nx, ny) || 1; b.x += (nx / d) * R; b.y += (ny / d) * R; } else { b.x += (nx / d) * (R - d); b.y += (ny / d) * (R - d); }
    nx /= d; ny /= d;
    const vn = (b.vx - ux) * nx + (b.vy - uy) * ny;
    if (vn >= 0) return;
    const tx = -ny, ty = nx, vt = (b.vx - ux) * tx + (b.vy - uy) * ty;
    let out = -vn * e;
    if (kick) out = Math.max(out, 0.6) + kick;
    b.vx = ux + nx * out + tx * vt * 0.985; b.vy = uy + ny * out + ty * vt * 0.985;
    if (-vn > 0.12 || kick) this.emit(type, b, -vn, o);
  }

  _balls() {
    const R = this.r * 2;
    for (let i = 0; i < this.balls.length; i++) {
      const a = this.balls[i];
      if (a.mode !== 'roll') continue;
      for (const b of this.balls) {
        if (a === b || (b.mode !== 'roll' && b.mode !== 'idle') || (b.mode === 'roll' && b.i < a.i) || Math.abs(a.z - b.z) > R) continue;
        const nx = b.x - a.x, ny = b.y - a.y, d = Math.hypot(nx, ny);
        if (d >= R || d < 1e-6) continue;
        const ux = nx / d, uy = ny / d, vn = (a.vx - b.vx) * ux + (a.vy - b.vy) * uy, m = (R - d) / 2;
        a.x -= ux * m; a.y -= uy * m; b.x += ux * m; b.y += uy * m;
        if (vn <= 0) continue;
        const j = vn * 0.95;
        a.vx -= ux * j; a.vy -= uy * j; b.vx += ux * j; b.vy += uy * j;
        if (b.mode === 'idle') { b.mode = 'roll'; b.time = 0; b.still = 0; }
        this.emit('ball', a, vn, b);
      }
    }
  }

  /** Pipes, loops, cannons and springs take over the ball. */
  _take(b) {
    if (b.cool > 0) return false;
    const { level } = this;
    for (const o of this.takers) {
      const dx = b.x - o.x, dy = b.y - o.y;
      if (dx * dx + dy * dy > 0.5) continue;
      const h = level.heightAt(o.x, o.y) ?? 0, d = Math.hypot(dx, dy);
      if (b.z > h + 0.35) continue;
      if (o.t === 'pipe' && d < 0.26) {
        const len = Math.hypot(o.x2 - o.x, o.y2 - o.y);
        b.path = { kind: 'pipe', o, t: 0, dur: 0.45 + len / 9, z1: h, z2: level.heightAt(o.x2, o.y2) ?? 0, out: Math.max(o.speed, 0.4) };
        b.mode = 'path'; this.emit('pipe', b, 0, o);
        return true;
      }
      if (o.t === 'cannon' && d < 0.3) {
        b.path = { kind: 'cannon', o, t: 0, dur: 0.9, z: h };
        b.mode = 'path'; b.x = o.x; b.y = o.y; this.emit('load', b, 0, o);
        return true;
      }
      if (o.t === 'spring' && d < o.r && b.z < h + 0.03) {
        b.vz = o.up * Math.sqrt(this.p.gravity); b.z = h + 0.02; b.mode = 'air'; b.cool = 0.15;
        this.emit('spring', b, o.up, o);
        return false;
      }
      if (o.t === 'loop') {
        const u = dx * o.c + dy * o.s, v = -dx * o.s + dy * o.c, vu = b.vx * o.c + b.vy * o.s;
        if (Math.abs(u) > 0.09 || Math.abs(v) > 0.42 || Math.abs(vu) < 0.3) continue;
        const dir = Math.sign(vu);
        b.path = { kind: 'loop', o, a: 0, v: Math.abs(vu), dir, side: v, h };
        b.mode = 'path'; this.emit('loop', b, vu, o);
        return true;
      }
    }
    return false;
  }

  _path(b) {
    const p = b.path;
    p.t = (p.t || 0) + DT;
    if (p.kind === 'sink') {
      const h = this.level.hole, k = Math.min(1, p.t / 0.12);
      const damp = Math.max(0, 1 - p.t / 0.35);
      p.x += p.vx * DT * damp * 0.4; p.y += p.vy * DT * damp * 0.4;
      const dx = p.x - h.x, dy = p.y - h.y, d = Math.hypot(dx, dy), R = Math.max(0.02, this.holeR - this.r);
      if (d > R) { p.x = h.x + (dx / d) * R; p.y = h.y + (dy / d) * R; p.vx *= 0.8; p.vy *= 0.8; }
      b.x = lerp(b.x, p.x, k); b.y = lerp(b.y, p.y, k);
      b.z = Math.max(p.z - 0.3, p.z - 5 * p.t * p.t * 1.6);
      if (p.t > 0.45) { b.mode = 'holed'; b.vx = b.vy = b.vz = 0; b.path = null; this.emit('hole', b); }
      return;
    }
    if (p.kind === 'pipe') {
      const k = Math.min(1, p.t / p.dur), { o } = p;
      b.x = lerp(o.x, o.x2, k); b.y = lerp(o.y, o.y2, k); b.z = lerp(p.z1, p.z2, k);
      if (k >= 1) {
        b.vx = o.c * p.out; b.vy = o.s * p.out; b.vz = 0; b.mode = 'roll'; b.path = null; b.cool = 0.5;
        this.emit('pipeout', b, p.out, o);
      }
      return;
    }
    if (p.kind === 'cannon') {
      if (p.t >= p.dur) {
        const { o } = p, q = Math.sqrt(this.p.gravity);
        b.vx = o.c * o.power * q; b.vy = o.s * o.power * q; b.vz = o.up * q; b.z = p.z + 0.5; b.mode = 'air'; b.path = null; b.cool = 0.4;
        this.emit('cannon', b, o.power, o);
      }
      return;
    }
    // loop-the-loop: an energy balance on a circle of radius R
    const R = LOOP_R, g = G * this.p.gravity * 0.55, { o } = p;
    const v2 = p.v * p.v - 2 * g * R * (1 - Math.cos(p.a));
    const need = Math.cos(p.a) < 0 ? -g * R * Math.cos(p.a) * 0.5 : 0.02;
    if (!p.back && v2 < need) { p.back = true; this.emit('loopfail', b, 0, o); }
    const v = Math.sqrt(Math.max(v2, 0.15));
    p.a += (p.back ? -1 : 1) * (v / R) * DT;
    const shift = p.side + (p.a / (Math.PI * 2)) * 0;
    const u = Math.sin(p.a) * R * p.dir;
    b.x = o.x + o.c * u - o.s * shift; b.y = o.y + o.s * u + o.c * shift; b.z = p.h + R * (1 - Math.cos(p.a));
    if (p.a >= Math.PI * 2 || p.a <= 0) {
      const k = (p.back ? -0.7 : 0.94) * p.v * p.dir;
      b.x = o.x + o.c * 0.12 * Math.sign(k) - o.s * shift; b.y = o.y + o.s * 0.12 * Math.sign(k) + o.c * shift; b.z = p.h;
      b.vx = o.c * k; b.vy = o.s * k; b.vz = 0; b.mode = 'roll'; b.path = null; b.cool = 0.12;
      if (!p.back) this.emit('looped', b, Math.abs(k), o);
    }
  }
}
export const LOOP_R = 0.62;

const C = [0, 0, 0];
function closest(x1, y1, x2, y2, x, y) {
  const dx = x2 - x1, dy = y2 - y1, L = dx * dx + dy * dy;
  const k = L < 1e-9 ? 0 : clamp(((x - x1) * dx + (y - y1) * dy) / L, 0, 1);
  C[1] = x1 + dx * k; C[2] = y1 + dy * k; C[0] = Math.hypot(x - C[1], y - C[2]);
  return C;
}

/** Runs a shot to its end in a forked world. Calls each(ball, i) every `every` steps. */
export function simulate(world, ball, angle, power, { limit = 14, every = 0, each } = {}) {
  const w = world.fork(ball), b = w.balls[0];
  w.shoot(b, angle, power);
  const n = limit / DT;
  for (let i = 0; i < n; i++) {
    w.tick();
    if (every && i % every === 0) each(b, i);
    if (b.mode === 'idle' || b.mode === 'holed' || b.mode === 'out') break;
  }
  return b;
}
export { WALL_H };
