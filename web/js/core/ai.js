// The computer player. A distance field (how far is it to the hole, around
// walls and through pipes) tells it which resting places are good; it tries
// shots with the real physics and takes the best one, blurred by its skill.
// The level tests use the same code, without the blur, to prove that every
// hole can be finished.

import { RAD } from './level.js';
import { G, simulate, speedToPower } from './physics.js';

const N = 4; // nodes per cell

export class Field {
  constructor(level) {
    this.level = level;
    this.w = level.cols * N; this.h = level.rows * N;
    const size = this.w * this.h;
    this.d = new Float64Array(size).fill(1e6);
    const floor = new Float32Array(size).fill(NaN), bad = new Uint8Array(size), F = {};
    for (let j = 0; j < this.h; j++) {
      for (let i = 0; i < this.w; i++) {
        const f = level.floor((i + 0.5) / N, (j + 0.5) / N, F), k = j * this.w + i;
        const cell = level.cellAt((i + 0.5) / N, (j + 0.5) / N);
        if (f) { floor[k] = f.h; bad[k] = f.surf.hazard ? 1 : 0; } else if (cell && cell.open) { floor[k] = 0; bad[k] = 1; }
      }
    }
    // extra ways: from the entrance to the exit of pipes and cannons
    const links = new Map();
    for (const o of level.objs) {
      let to = null;
      if (o.t === 'pipe') to = [o.x2, o.y2];
      if (o.t === 'cannon') { const T = (2 * o.up) / G + 0.1; to = [o.x + Math.cos(o.rot * RAD) * o.power * T, o.y + Math.sin(o.rot * RAD) * o.power * T]; }
      if (!to) continue;
      const b = this.at(...to), a = this.at(o.x, o.y);
      if (b >= 0 && a >= 0) { if (!links.has(b)) links.set(b, []); links.get(b).push(a); }
    }
    // Dijkstra from the hole, backwards
    const heap = [], push = (k, d) => {
      let i = heap.length; heap.push([d, k]);
      while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; }
    };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        for (let i = 0; ;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; }
      }
      return top;
    };
    const start = this.at(level.hole.x, level.hole.y);
    this.d[start] = 0; push(start, 0);
    while (heap.length) {
      const [d, k] = pop();
      if (d > this.d[k]) continue;
      const i = k % this.w, j = (k / this.w) | 0;
      for (const a of links.get(k) || []) if (d + 0.6 < this.d[a]) { this.d[a] = d + 0.6; push(a, d + 0.6); }
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const a = i + di, b = j + dj;
          if (a < 0 || b < 0 || a >= this.w || b >= this.h) continue;
          const q = b * this.w + a;
          if (Number.isNaN(floor[q])) continue;
          let c = Math.hypot(di, dj) / N;
          const up = floor[k] - floor[q]; // travelling from q to k
          if (this.blocked((a + 0.5) / N, (b + 0.5) / N, (i + 0.5) / N, (j + 0.5) / N, floor[q])) { if (up < 0.03 || up > 0.7) continue; c += 5; }
          if (up > 0) c += up * 2;
          if (bad[q] || bad[k]) c *= 6;
          if (d + c < this.d[q]) { this.d[q] = d + c; push(q, d + c); }
        }
      }
    }
  }

  blocked(x1, y1, x2, y2, z) {
    for (const i of this.level.near((x1 + x2) / 2, (y1 + y2) / 2)) {
      const s = this.level.segs[i];
      if ((s.a + s.b) / 2 <= z + 0.02) continue;
      const d = (x2 - x1) * (s.y2 - s.y1) - (y2 - y1) * (s.x2 - s.x1);
      if (Math.abs(d) < 1e-9) continue;
      const u = ((s.x1 - x1) * (s.y2 - s.y1) - (s.y1 - y1) * (s.x2 - s.x1)) / d, v = ((s.x1 - x1) * (y2 - y1) - (s.y1 - y1) * (x2 - x1)) / d;
      if (u >= 0 && u <= 1 && v >= 0 && v <= 1) return true;
    }
    return false;
  }

  at(x, y) { const i = Math.floor(x * N), j = Math.floor(y * N); return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : j * this.w + i; }

  /** Walking distance to the hole. */
  dist(x, y) {
    let best = 1e6;
    for (const [dx, dy] of [[0, 0], [0.12, 0], [-0.12, 0], [0, 0.12], [0, -0.12]]) { const k = this.at(x + dx, y + dy); if (k >= 0) best = Math.min(best, this.d[k]); }
    return best;
  }

  /** Direction in which the distance falls fastest, looking `ahead` units along the way. */
  way(x, y, ahead = 1.5) {
    let px = x, py = y;
    for (let s = 0; s < ahead * N; s++) {
      let bx = px, by = py, bd = this.dist(px, py);
      for (let a = 0; a < 16; a++) {
        const qx = px + Math.cos((a * Math.PI) / 8) / N, qy = py + Math.sin((a * Math.PI) / 8) / N, d = this.dist(qx, qy);
        if (d < bd - 1e-4) { bd = d; bx = qx; by = qy; }
      }
      if (bx === px && by === py) break;
      px = bx; py = by;
    }
    return Math.atan2(py - y, px - x);
  }
}

/** How good is a result: lower is better. 0 = holed. */
export function rate(field, b, from) {
  if (b.mode === 'holed' || (b.path && b.path.kind === 'sink')) return -20 - b.coins * 0.01;
  if (b.mode === 'out') return from + 4;
  return field.dist(b.x, b.y) + (b.mode !== 'idle' ? 0.8 : 0) - b.coins * 0.15;
}

/**
 * Looks for the best shot. A generator, so that the game can spread the work
 * over frames: it yields after every simulated shot and returns
 * { angle, power, wait (steps), cost }.
 */
export function* think(world, ball, field, { tries = 160, rng = Math.random, waits = [0] } = {}) {
  const from = field.dist(ball.x, ball.y), { hole } = world.level;
  const direct = Math.atan2(hole.y - ball.y, hole.x - ball.x), reachD = Math.hypot(hole.x - ball.x, hole.y - ball.y);
  let best = null;
  const top = [];
  const step0 = world.step;
  const test = (angle, power, wait) => {
    world.step = step0 + wait;
    const b = simulate(world, ball, angle, power);
    world.step = step0;
    const s = { angle, power, wait, cost: rate(field, b, from) + power * 0.05 + wait * 1e-5 };
    if (!best || s.cost < best.cost) best = s;
    top.push(s);
    return s;
  };
  const pw = [0.12, 0.2, 0.3, 0.4, 0.5, 0.62, 0.75, 0.88, 1];
  const need = speedToPower(Math.sqrt(2 * 1.5 * (reachD + 0.6)));
  const w0 = waits[0];
  // straight at it, and along the way
  for (const a of [direct, field.way(ball.x, ball.y, 1), field.way(ball.x, ball.y, 2.2), field.way(ball.x, ball.y, 4)]) {
    for (const p of [need, need * 1.25, need * 0.85, 1, 0.6]) { test(a, Math.min(1, p), w0); yield best; if (best.cost < -15) return best; }
  }
  let n = 20;
  const spread = Math.max(24, Math.round(tries * 0.45));
  for (let i = 0; i < spread; i++, n++) {
    const a = rng() < 0.35 ? rng() * Math.PI * 2 : field.way(ball.x, ball.y, 1 + rng() * 4) + (rng() - 0.5) * 1.5;
    test(a, pw[Math.floor(rng() * pw.length)], waits[Math.floor(rng() * waits.length)]);
    yield best;
    if (best.cost < -15) return best;
  }
  for (let round = 0; n < tries; round++) {
    top.sort((a, b) => a.cost - b.cost);
    top.length = Math.min(top.length, 6);
    const k = 1 / (1 + round * 0.7);
    for (const s of top.slice(0, 4)) {
      for (let j = 0; j < 3 && n < tries; j++, n++) {
        test(s.angle + (rng() - 0.5) * 0.3 * k, Math.min(1, Math.max(0.03, s.power + (rng() - 0.5) * 0.22 * k)), rng() < 0.7 ? s.wait : waits[Math.floor(rng() * waits.length)]);
        yield best;
        if (best.cost < -15) return best;
      }
    }
  }
  return best;
}

/** Skill of a computer player per difficulty: how much it looks for, and how badly it aims. */
export const SKILL = {
  superEasy: { tries: 40, aim: 0.16, power: 0.16, oops: 0.25 },
  easy: { tries: 60, aim: 0.09, power: 0.11, oops: 0.14 },
  normal: { tries: 100, aim: 0.05, power: 0.07, oops: 0.07 },
  hard: { tries: 160, aim: 0.025, power: 0.04, oops: 0.03 },
  superHard: { tries: 240, aim: 0.012, power: 0.02, oops: 0.01 },
  insane: { tries: 360, aim: 0.004, power: 0.008, oops: 0 },
};
const gauss = (rng) => Math.sqrt(-2 * Math.log(1 - rng() * 0.9999)) * Math.cos(6.2832 * rng());
/** Blurs a shot the way a player of this skill would. */
export function blur(shot, skill, rng = Math.random) {
  const oops = rng() < skill.oops ? 3 : 1;
  return { ...shot, angle: shot.angle + gauss(rng) * skill.aim * oops, power: Math.min(1, Math.max(0.03, shot.power * (1 + gauss(rng) * skill.power * oops))) };
}
/** Seeded random numbers (mulberry32). */
export function rngFrom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
