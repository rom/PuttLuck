// Course geometry: turns a level description (web/levels/*.json or a course
// from the editor) into surfaces, walls and obstacles. No DOM, no rendering;
// physics, computer players, both renderers, the editor and the tests use it.
//
// A level is
//   map   rows of cells, one character each (see SURFACES and SHAPES)
//   hgt   optional rows of heights: a digit is that many STEP, and ^ v < > are
//         slopes that rise in the direction of the arrow and join the heights
//         before and after them
//   objs  obstacles and decorations: { t: type, x, y, ... }, 1 unit = 1 cell,
//         rot in degrees clockwise from east (y points down the map)

export const STEP = 0.3;
export const WALL_H = 0.24;
export const BALL_R = 0.11;
export const HOLE_R = 0.2;
export const RAD = Math.PI / 180;

/** Playing surfaces. f = rolling friction (units/s²), drag = speed loss (1/s). */
export const SURFACES = {
  '.': { id: 'green', f: 1.25, drag: 0.1 },
  ',': { id: 'rough', f: 3.0, drag: 0.35 },
  s: { id: 'sand', f: 6.5, drag: 1.6 },
  i: { id: 'ice', f: 0.16, drag: 0.02 },
  d: { id: 'wood', f: 0.75, drag: 0.06 },
  g: { id: 'goo', f: 3.5, drag: 4.2 },
  w: { id: 'water', f: 2, drag: 1, hazard: true },
  l: { id: 'lava', f: 2, drag: 1, hazard: true },
};
/** Green cells that fill only a corner: 1-4 triangles, 5-8 quarter discs (NW, NE, SE, SW). */
export const SHAPES = { 1: ['tri', 0], 2: ['tri', 1], 3: ['tri', 2], 4: ['tri', 3], 5: ['arc', 0], 6: ['arc', 1], 7: ['arc', 2], 8: ['arc', 3] };
const EDGES_OF_CORNER = [[0, 3], [0, 1], [2, 1], [2, 3]]; // edges N E S W covered by corner NW NE SE SW
const DIRS = { '^': [0, -1], v: [0, 1], '<': [-1, 0], '>': [1, 0] };

export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, k) => a + (b - a) * k;

/** Defaults for every object type; the editor builds its forms from this. */
export const OBJECTS = {
  tee: { x: 0, y: 0, rot: 0 },
  hole: { x: 0, y: 0 },
  wall: { x: 0, y: 0, x2: 1, y2: 0 },
  block: { x: 0, y: 0, w: 1, h: 0.5, rot: 0, skin: '' },
  post: { x: 0, y: 0, r: 0.22, skin: '' },
  bumper: { x: 0, y: 0, r: 0.3, skin: '' },
  popper: { x: 0, y: 0, r: 0.24, period: 3, phase: 0, skin: '' },
  orbiter: { x: 0, y: 0, rad: 1, n: 3, r: 0.2, period: 5, phase: 0, skin: '' },
  swinger: { x: 0, y: 0, rot: 0, len: 1.2, r: 0.26, period: 2.6, phase: 0, skin: '' },
  windmill: { x: 0, y: 0, rot: 0, period: 6, phase: 0, skin: '' },
  spinner: { x: 0, y: 0, len: 0.9, arms: 2, period: 4, phase: 0, skin: '' },
  mover: { x: 0, y: 0, w: 0.8, h: 0.4, rot: 0, dx: 2, dy: 0, period: 4, phase: 0, skin: '' },
  gate: { x: 0, y: 0, w: 1, rot: 0, period: 3, duty: 0.5, phase: 0, skin: '' },
  pipe: { x: 0, y: 0, x2: 2, y2: 0, rot: 0, speed: 3, skin: '' },
  loop: { x: 0, y: 0, rot: 0 },
  cannon: { x: 0, y: 0, rot: 0, power: 5, up: 4, skin: '' },
  spring: { x: 0, y: 0, r: 0.35, up: 4.5 },
  boost: { x: 0, y: 0, w: 1, h: 1, rot: 0, power: 12 },
  conveyor: { x: 0, y: 0, w: 2, h: 1, rot: 0, speed: 1.6 },
  fan: { x: 0, y: 0, rot: 0, len: 3, w: 1, force: 4, period: 0, skin: '' },
  magnet: { x: 0, y: 0, r: 1.4, force: 4, skin: '' },
  ramp: { x: 0, y: 0, w: 1, h: 1, rot: 0, up: 0.4 },
  mound: { x: 0, y: 0, r: 1, up: 0.25 },
  coin: { x: 0, y: 0 },
  deco: { x: 0, y: 0, k: 'tree', s: 1, rot: 0 },
};

export class Level {
  constructor(def) {
    this.def = def;
    this.rows = def.map.length;
    this.cols = Math.max(...def.map.map((r) => r.length));
    this.objs = (def.objs || []).map((o) => ({ ...OBJECTS[o.t], ...o }));
    this.tee = this.objs.find((o) => o.t === 'tee') || { x: 0.5, y: 0.5, rot: 0 };
    this.hole = this.objs.find((o) => o.t === 'hole') || { x: this.cols - 0.5, y: 0.5 };
    this.mounds = this.objs.filter((o) => o.t === 'mound');
    this.ramps = this.objs.filter((o) => o.t === 'ramp').map((o) => ({ ...o, c: Math.cos(o.rot * RAD), s: Math.sin(o.rot * RAD) }));
    this.coins = this.objs.filter((o) => o.t === 'coin');
    this._cells();
    this._segments();
  }

  /** The cell at column c, row r, or null when outside the course. */
  cell(c, r) { return c < 0 || r < 0 || c >= this.cols || r >= this.rows ? null : this.cells[r * this.cols + c]; }

  _cells() {
    const { map, hgt } = this.def;
    this.cells = [];
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const ch = map[r][c] || ' ';
        if (ch === ' ') { this.cells.push(null); continue; }
        const shape = SHAPES[ch] || null;
        this.cells.push({ c, r, ch, open: ch === '_', surf: SURFACES[ch] || SURFACES['.'], shape, h: 0, gx: 0, gy: 0 });
      }
    }
    if (!hgt) return;
    const raw = (c, r) => (this.cell(c, r) ? (hgt[r] || '')[c] || '0' : null);
    const flat = (ch) => (ch !== null && ch >= '0' && ch <= '9' ? +ch * STEP : null);
    for (const cell of this.cells) {
      if (!cell) continue;
      const ch = raw(cell.c, cell.r), d = DIRS[ch];
      if (!d) { cell.h = flat(ch) ?? 0; continue; }
      // walk to both ends of the slope
      let back = 0, ahead = 0;
      while (raw(cell.c - d[0] * (back + 1), cell.r - d[1] * (back + 1)) === ch) back++;
      while (raw(cell.c + d[0] * (ahead + 1), cell.r + d[1] * (ahead + 1)) === ch) ahead++;
      const n = back + ahead + 1;
      const lo = flat(raw(cell.c - d[0] * (back + 1), cell.r - d[1] * (back + 1)));
      const hi = flat(raw(cell.c + d[0] * (ahead + 1), cell.r + d[1] * (ahead + 1)));
      const a = lo ?? (hi === null ? 0 : hi - n * STEP), b = hi ?? a + n * STEP;
      const g = (b - a) / n;
      cell.slope = ch;
      cell.gx = g * d[0]; cell.gy = g * d[1];
      const start = a + g * back; // height where the slope enters this cell
      cell.h = d[0] + d[1] > 0 ? start : start + g; // height at the NW corner
      if (d[0]) cell.h = d[0] > 0 ? start : start + g;
      if (d[1]) cell.h = d[1] > 0 ? start : start + g;
    }
  }

  /** Height of the cell itself (without mounds and ramps) at a map position. */
  cellHeight(cell, x, y) { return cell.h + cell.gx * (x - cell.c) + cell.gy * (y - cell.r); }

  /** Is (x, y) on the part of the cell that has a floor? */
  inShape(cell, x, y) {
    if (!cell || cell.open) return false;
    if (!cell.shape) return true;
    const [kind, k] = cell.shape;
    const fx = x - cell.c, fy = y - cell.r;
    const u = k === 0 || k === 3 ? fx : 1 - fx, v = k === 0 || k === 1 ? fy : 1 - fy; // from the filled corner
    return kind === 'tri' ? u + v <= 1.0001 : u * u + v * v <= 1.0001;
  }

  cellAt(x, y) { return this.cell(Math.floor(x), Math.floor(y)); }

  /**
   * Floor at a map position: writes h (height), gx, gy (gradient), surf into
   * out and returns it, or null where there is no floor.
   */
  floor(x, y, out) {
    const cell = this.cellAt(x, y);
    if (!cell || !this.inShape(cell, x, y)) return null;
    out.h = this.cellHeight(cell, x, y);
    out.gx = cell.gx; out.gy = cell.gy; out.surf = cell.surf; out.cell = cell;
    for (const m of this.mounds) {
      const dx = x - m.x, dy = y - m.y, q = 1 - (dx * dx + dy * dy) / (m.r * m.r);
      if (q <= 0) continue;
      out.h += m.up * q * q;
      const k = (-4 * m.up * q) / (m.r * m.r);
      out.gx += k * dx; out.gy += k * dy;
    }
    for (const p of this.ramps) {
      const dx = x - p.x, dy = y - p.y;
      const u = (dx * p.c + dy * p.s) / p.w + 0.5, v = (-dx * p.s + dy * p.c) / p.h + 0.5;
      if (u < 0 || u > 1 || v < 0 || v > 1) continue;
      out.h += p.up * u;
      out.gx += (p.up / p.w) * p.c; out.gy += (p.up / p.w) * p.s;
    }
    return out;
  }

  heightAt(x, y) { const f = this.floor(x, y, {}); return f ? f.h : null; }

  _segments() {
    /** Static walls: { x1, y1, x2, y2, a, b: top height at the ends, kind, ref } */
    this.segs = [];
    /** What the renderers draw as the course's border. */
    this.borders = [];
    const add = (x1, y1, x2, y2, a, b, kind, ref) => this.segs.push({ x1, y1, x2, y2, a, b, kind, ref });
    const border = (cell, x1, y1, x2, y2, arc) => {
      const h1 = this.cellHeight(cell, x1, y1), h2 = this.cellHeight(cell, x2, y2);
      add(x1, y1, x2, y2, h1 + WALL_H, h2 + WALL_H, 'wall');
      this.borders.push({ x1, y1, x2, y2, h1, h2, arc: !!arc });
    };
    const covers = (cell, e) => !!cell && !cell.open && (!cell.shape || EDGES_OF_CORNER[cell.shape[1]].includes(e));
    for (const cell of this.cells) {
      if (!cell || cell.open) continue;
      const { c, r } = cell;
      const E = [[c, r, c + 1, r, 0, -1], [c + 1, r, c + 1, r + 1, 1, 0], [c + 1, r + 1, c, r + 1, 0, 1], [c, r + 1, c, r, -1, 0]];
      E.forEach(([x1, y1, x2, y2, dx, dy], e) => {
        if (!covers(cell, e)) return;
        const n = this.cell(c + dx, r + dy);
        if (n && n.open) return;
        if (!covers(n, (e + 2) % 4)) { border(cell, x1, y1, x2, y2); return; }
        const a = this.cellHeight(cell, x1, y1), b = this.cellHeight(cell, x2, y2);
        const na = this.cellHeight(n, x1, y1), nb = this.cellHeight(n, x2, y2);
        if (a - na > 0.02 || b - nb > 0.02) add(x1, y1, x2, y2, Math.max(a, na), Math.max(b, nb), 'cliff');
      });
      if (!cell.shape) continue;
      const [kind, k] = cell.shape;
      // from the end of one covered edge to the end of the other
      const cx = c + (k === 1 || k === 2 ? 1 : 0), cy = r + (k >= 2 ? 1 : 0), sx = cx > c ? -1 : 1, sy = cy > r ? -1 : 1;
      if (kind === 'tri') border(cell, cx + sx, cy, cx, cy + sy);
      else {
        const N = 6;
        for (let i = 0; i < N; i++) {
          const a = (i / N) * Math.PI / 2, b = ((i + 1) / N) * Math.PI / 2;
          border(cell, cx + sx * Math.cos(a), cy + sy * Math.sin(a), cx + sx * Math.cos(b), cy + sy * Math.sin(b), true);
        }
      }
    }
    const top = (x, y, h) => (this.heightAt(clamp(x, 0.001, this.cols - 0.001), clamp(y, 0.001, this.rows - 0.001)) ?? 0) + h;
    for (const o of this.objs) {
      if (o.t === 'wall') {
        const d = Math.hypot(o.x2 - o.x, o.y2 - o.y) || 1, nx = (-(o.y2 - o.y) / d) * 0.06, ny = ((o.x2 - o.x) / d) * 0.06;
        const a = top(o.x, o.y, WALL_H), b = top(o.x2, o.y2, WALL_H);
        add(o.x + nx, o.y + ny, o.x2 + nx, o.y2 + ny, a, b, 'wall', o);
        add(o.x - nx, o.y - ny, o.x2 - nx, o.y2 - ny, a, b, 'wall', o);
        add(o.x + nx, o.y + ny, o.x - nx, o.y - ny, a, a, 'wall', o);
        add(o.x2 + nx, o.y2 + ny, o.x2 - nx, o.y2 - ny, b, b, 'wall', o);
      } else if (o.t === 'block') {
        this._box(o.x, o.y, o.w, o.h, o.rot, 1.2, 'block', o);
      } else if (o.t === 'windmill') {
        // two halves of the mill with a tunnel in between, along rot
        const c = Math.cos(o.rot * RAD), s = Math.sin(o.rot * RAD);
        for (const k of [-1, 1]) this._box(o.x - s * k * 0.62, o.y + c * k * 0.62, 1.1, 0.6, o.rot, 2, 'block', o);
      } else if (o.t === 'loop') {
        const c = Math.cos(o.rot * RAD), s = Math.sin(o.rot * RAD);
        for (const k of [-1, 1]) this._box(o.x - s * k * 0.47, o.y + c * k * 0.47, 0.5, 0.08, o.rot, 2, 'block', o);
      } else if (o.t === 'pipe') {
        const c = Math.cos(o.rot * RAD), s = Math.sin(o.rot * RAD); // the outlet has a hood behind it
        const bx = o.x2 - c * 0.32, by = o.y2 - s * 0.32;
        add(bx - s * 0.3, by + c * 0.3, bx + s * 0.3, by - c * 0.3, 9, 9, 'block', o);
      } else if (o.t === 'ramp') {
        const c = Math.cos(o.rot * RAD), s = Math.sin(o.rot * RAD);
        const p = (u, v) => [o.x + c * u * o.w - s * v * o.h, o.y + s * u * o.w + c * v * o.h];
        const base = top(o.x - c * (o.w / 2 + 0.05), o.y - s * (o.w / 2 + 0.05), 0);
        const q = [p(-0.5, -0.5), p(0.5, -0.5), p(0.5, 0.5), p(-0.5, 0.5)];
        add(...q[0], ...q[1], base, base + o.up, 'cliff', o);
        add(...q[1], ...q[2], base + o.up, base + o.up, 'cliff', o);
        add(...q[2], ...q[3], base + o.up, base, 'cliff', o);
      }
    }
    // spatial index: which segments can a ball in this cell touch?
    this.index = new Map();
    this.segs.forEach((g, i) => {
      const m = 0.3;
      for (let r = Math.floor(Math.min(g.y1, g.y2) - m); r <= Math.floor(Math.max(g.y1, g.y2) + m); r++) {
        for (let c = Math.floor(Math.min(g.x1, g.x2) - m); c <= Math.floor(Math.max(g.x1, g.x2) + m); c++) {
          const k = r * 1000 + c;
          if (!this.index.has(k)) this.index.set(k, []);
          this.index.get(k).push(i);
        }
      }
    });
  }

  _box(x, y, w, h, rot, height, kind, ref) {
    const c = Math.cos(rot * RAD), s = Math.sin(rot * RAD);
    const p = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [x + (c * u * w - s * v * h) / 2, y + (s * u * w + c * v * h) / 2]);
    const t = (this.heightAt(x, y) ?? 0) + height;
    for (let i = 0; i < 4; i++) this.segs.push({ x1: p[i][0], y1: p[i][1], x2: p[(i + 1) % 4][0], y2: p[(i + 1) % 4][1], a: t, b: t, kind, ref });
  }

  near(x, y) { return this.index.get(Math.floor(y) * 1000 + Math.floor(x)) || EMPTY; }
}
const EMPTY = [];

const T = Math.PI * 2;
/** Phase 0..1 of a periodic obstacle. */
export const phase = (o, t) => { const p = (t / Math.max(0.2, o.period) + (o.phase || 0)) % 1; return p < 0 ? p + 1 : p; };
/** How far a gate is closed (0 open, 1 closed) and a popper is out. */
export function shut(o, t) {
  const p = phase(o, t), d = o.duty ?? 0.5, e = Math.min(0.12, d / 3);
  if (p < d) return Math.min(1, p / e, (d - p) / e);
  return 0;
}
/** Offset of a mover at time t: there and back, easing at the ends. */
export function moverPos(o, t) {
  const k = (1 - Math.cos(phase(o, t) * T)) / 2;
  return [o.x + o.dx * k, o.y + o.dy * k];
}
export const swingAngle = (o, t) => Math.sin(phase(o, t) * T); // -1..1
export const spinAngle = (o, t) => phase(o, t) * T;
/** Is a fan blowing? */
export const blowing = (o, t) => !o.period || phase(o, t) < 0.55;

/**
 * Moving obstacles as round-ended bars: calls fn(x1, y1, x2, y2, r, vx, vy, w, cx, cy, o)
 * where v is the velocity and w the spin around (cx, cy).
 */
export function movingParts(o, t, fn) {
  switch (o.t) {
    case 'popper': {
      const k = shut(o, t);
      if (k > 0.25) fn(o.x, o.y, o.x, o.y, o.r * Math.min(1, 0.4 + k), 0, 0, 0, o.x, o.y, o);
      break;
    }
    case 'orbiter': {
      const w = T / o.period, a0 = spinAngle(o, t);
      for (let i = 0; i < o.n; i++) {
        const a = a0 + (i / o.n) * T, x = o.x + Math.cos(a) * o.rad, y = o.y + Math.sin(a) * o.rad;
        fn(x, y, x, y, o.r, -Math.sin(a) * o.rad * w, Math.cos(a) * o.rad * w, 0, x, y, o);
      }
      break;
    }
    case 'swinger': {
      const w = T / o.period, p = phase(o, t) * T, u = Math.sin(p) * o.len, v = Math.cos(p) * w * o.len;
      const c = Math.cos(o.rot * RAD), s = Math.sin(o.rot * RAD), x = o.x + c * u, y = o.y + s * u;
      fn(x, y, x, y, o.r, c * v, s * v, 0, x, y, o);
      break;
    }
    case 'windmill': {
      // four sails turn in front of the tunnel; near the ground they block it
      const a0 = spinAngle(o, t), w = T / o.period, L = 1.25;
      const c = Math.cos(o.rot * RAD), s = Math.sin(o.rot * RAD);
      for (let i = 0; i < 4; i++) {
        const a = a0 + (i * Math.PI) / 2;
        if (Math.cos(a) < 0.86) continue;
        const u = Math.sin(a) * L, v = Math.cos(a) * L * w, d = -0.72;
        const x = o.x + c * d - s * u, y = o.y + s * d + c * u;
        fn(x, y, x, y, 0.15, -s * v, c * v, 0, x, y, o);
      }
      break;
    }
    case 'spinner': {
      const a0 = spinAngle(o, t), w = T / o.period;
      for (let i = 0; i < o.arms; i++) {
        const a = a0 + (i / o.arms) * T;
        fn(o.x, o.y, o.x + Math.cos(a) * o.len, o.y + Math.sin(a) * o.len, 0.08, 0, 0, w, o.x, o.y, o);
      }
      break;
    }
    case 'mover': {
      const [x, y] = moverPos(o, t), k = Math.sin(phase(o, t) * T) * Math.PI / o.period;
      box(x, y, o.w, o.h, o.rot, o.dx * k, o.dy * k, o, fn);
      break;
    }
    case 'gate': if (shut(o, t) > 0.35) box(o.x, o.y, o.w, 0.2, o.rot, 0, 0, o, fn); break;
    default:
  }
}
function box(x, y, w, h, rot, vx, vy, o, fn) {
  const c = Math.cos(rot * RAD), s = Math.sin(rot * RAD), r = 0.05, a = w / 2 - r, b = h / 2 - r;
  const X = (u, v) => x + c * u - s * v, Y = (u, v) => y + s * u + c * v;
  fn(X(-a, -b), Y(-a, -b), X(a, -b), Y(a, -b), r, vx, vy, 0, x, y, o);
  fn(X(-a, b), Y(-a, b), X(a, b), Y(a, b), r, vx, vy, 0, x, y, o);
  fn(X(-a, -b), Y(-a, -b), X(-a, b), Y(-a, b), r, vx, vy, 0, x, y, o);
  fn(X(a, -b), Y(a, -b), X(a, b), Y(a, b), r, vx, vy, 0, x, y, o);
}
/** Generous reach of a moving obstacle, for a quick distance test. */
export function reach(o) {
  switch (o.t) {
    case 'orbiter': return o.rad + o.r;
    case 'swinger': return o.len + o.r;
    case 'windmill': return 1.7;
    case 'spinner': return o.len + 0.1;
    case 'mover': return Math.hypot(o.w, o.h) / 2 + Math.hypot(o.dx, o.dy);
    case 'gate': return o.w / 2 + 0.1;
    default: return o.r || 0;
  }
}
export const MOVING = new Set(['popper', 'orbiter', 'swinger', 'windmill', 'spinner', 'mover', 'gate']);

/** Checks a course made in the editor (or loaded from a file). Returns a list of problem ids. */
export function problems(def) {
  const out = [];
  if (!def || !Array.isArray(def.map) || !def.map.length || !def.map.some((r) => /\S/.test(r))) return ['empty'];
  if (def.map.length > 24 || def.map.some((r) => r.length > 32)) out.push('size');
  const objs = def.objs || [];
  if (objs.length > 200) out.push('many');
  if (objs.some((o) => !Object.hasOwn(OBJECTS, o.t))) return [...out, 'unknown'];
  const count = (t) => objs.filter((o) => o.t === t).length;
  if (count('tee') !== 1) out.push('tee');
  if (count('hole') !== 1) out.push('hole');
  if (out.length) return out;
  const l = new Level(def);
  const ok = (o) => { const f = l.floor(o.x, o.y, {}); return f && !f.surf.hazard; };
  if (!ok(l.tee)) out.push('teeOff');
  if (!ok(l.hole)) out.push('holeOff');
  if (Math.hypot(l.tee.x - l.hole.x, l.tee.y - l.hole.y) < 0.8) out.push('close');
  return out;
}
