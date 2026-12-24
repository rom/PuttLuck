// The 2D view: the course seen from above at an angle, drawn on a plain
// canvas with pictures rendered from the 3D models (tools/images.mjs). It has
// the same methods as Stage3D, and the editor uses it to show a course.
//
// Map (x, y, height z) → view plane (u, v) → screen. On upright screens long
// courses are turned a quarter, so that the ball is played upwards.

import { BALL_R, HOLE_R, RAD, WALL_H, blowing, moverPos, phase, shut, spinAngle, swingAngle } from '../core/level.js';
import { drawBall } from '../render3d/balls.js';
import { theme } from '../render3d/themes.js';

const { sin, cos, PI, max, min, hypot, abs, floor, round } = Math, TAU = PI * 2;
const KY = 0.797, KZ = 0.606; // sin and cos of the camera's elevation, 0.92
const GROUND = -0.16, M = 7; // height of the ground, margin of the painted scene
const FW = 168, FH = 196, FFOOT = 44, FPPU = 92, FCOLS = 13; // golfer sheets
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const smooth = (k) => { k = min(1, max(0, k)); return k * k * (3 - 2 * k); };
const rnd = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
const hash = (s) => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
function shade(hex, k) { const n = parseInt(hex.slice(1), 16), f = (v) => round(k < 0 ? v * (1 + k) : v + (255 - v) * k); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; }

const SCENERY = {
  garden: { big: 'cottage', tall: ['tree'], low: ['bush'], small: ['gnome', 'topiary', 'flamingo'] },
  pirate: { big: 'chest', tall: ['palm'], low: ['rock'], small: ['barrel', 'chest'] },
  candy: { big: 'ginger', tall: ['floss'], low: ['gummy0', 'gummy1', 'gummy2', 'gummy3'], small: ['cupcake', 'lollipop0', 'lollipop1'] },
  haunt: { big: 'mansion', tall: ['deadtree'], low: ['grave'], small: ['pumpkin', 'ghost'] },
  frost: { big: 'igloo', tall: ['pine'], low: ['rock'], small: ['snowman', 'penguin', 'elk'] },
  dino: { big: 'longneck', tall: ['palm'], low: ['fern', 'rock'], small: ['egg', 'raptor'] },
  space: { big: 'rocket', tall: ['crater'], low: ['rock', 'asteroid0'], small: ['ufo', 'beacon'] },
  casino: { big: 'slot', tall: ['palm'], low: ['chip0', 'chip1', 'chip2'], small: ['dice1', 'dice3', 'bumper2'] },
};
const FRAMES = { idle: [0, 4, 1.2], jump: [4, 6, 11], despair: [10, 4, 2.2], walk: [14, 6, 9] };
const AS = { wave: 'jump', dance: 'jump', fist: 'jump', bow: 'jump', laugh: 'jump', hero: 'jump', facepalm: 'despair', rage: 'jump', shrug: 'idle', watch: 'idle' };

let sheet = null; const golferSheets = new Map();
const picture = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
const base = new URL('../../img/', import.meta.url).href;
export const loadSprites = () => (sheet ||= Promise.all([picture(`${base}sprites.webp`), fetch(`${base}sprites.json`).then((r) => r.json())]).then(([img, j]) => (sheet = { img, ...j })));
const loadGolfer = (id) => { if (!golferSheets.has(id)) golferSheets.set(id, picture(`${base}golfers/${id}.webp`)); return golferSheets.get(id).then?.((i) => { golferSheets.set(id, i); return i; }) ?? golferSheets.get(id); };

export class Stage2D {
  constructor(canvas) {
    this.canvas = canvas; this.x = canvas.getContext('2d', { alpha: false });
    this.cam = { u: 0, v: 0, s: 50, zoom: 1, px: 0, py: 0, mode: 'top', t: 0, a: {}, snap: true };
    this.golfers = []; this.parts = []; this.time = 0; this.t = 0; this.fxHit = new Map(); this.taken = new Set(); this.resize();
  }
  resize() {
    const w = (this.w = this.canvas.clientWidth || innerWidth), h = (this.h = this.canvas.clientHeight || innerHeight);
    this.dpr = min(devicePixelRatio || 1, w * h > 4e6 ? 1 : 2); this.canvas.width = round(w * this.dpr); this.canvas.height = round(h * this.dpr);
    if (this.level) { this._fit(); this._paint(); this.cam.snap = true; }
  }
  async prepare(level, themeId, cast, onStep = () => {}) { let n = 0; const all = [loadSprites(), ...cast.map((p) => loadGolfer(p.character))]; await Promise.all(all.map((p) => Promise.resolve(p).then(() => onStep(++n / all.length)))); await sheet; }
  async load(level, themeId, cast, { holeScale = 1, ballScale = 1, onStep } = {}) { await this.prepare(level, themeId, cast, onStep); this.set(level, themeId, { holeScale, ballScale }); this._cast(cast); }

  /** Shows a course at once (the pictures must be loaded). */
  set(level, themeId, { holeScale = 1, ballScale = 1 } = {}) {
    this.level = level; this.themeId = themeId; this.th = theme(themeId); this.holeScale = holeScale; this.ballScale = ballScale; this.taken.clear(); this.fxHit.clear(); this.parts = []; this.a = null;
    this._fit(); this._paint(); this.cam.snap = true;
  }
  _cast(cast) {
    this.golfers = cast.map((p) => ({ ...p, sheet: golferSheets.get(p.character), at: { x: 0, y: 0, yaw: 0, h: 0 }, on: true, anim: 'idle', t: 0, args: {}, walk: null, ball: null, tex: ballFrames(p.ball, p.color), roll: 0 }));
  }

  /* -------------------------------------------------------- projection */

  _fit() {
    const L = this.level; this.turn = !this.noTurn && this.w < this.h && L.cols > L.rows * 1.15;
    this.U = this.turn ? L.rows : L.cols; this.V = this.turn ? L.cols : L.rows;
    this.S = max(8, min(this.w / (this.U + 0.9), this.h / (this.V * KY + 2.1)));
    this.S = min(this.S, 150);
  }
  uv(x, y) { return this.turn ? [y, this.level.cols - x] : [x, y]; }
  /** Point of the painted scene, in units. */
  at(x, y, z = 0) { return this.turn ? [y, (this.level.cols - x) * KY - z * KZ] : [x, y * KY - z * KZ]; }
  _toScreen(u, v) { const c = this.cam; return [(u - c.u) * c.s + this.w / 2, (v - c.v) * c.s + this.h / 2]; }
  project(x, y, z = 0) { const [a, b] = this._toScreen(...this.at(x, y, z)); return { x: a, y: b, on: a > -20 && b > -20 && a < this.w + 20 && b < this.h + 20 }; }
  pick(px, py, z = 0) { const c = this.cam, u = (px - this.w / 2) / c.s + c.u, v = ((py - this.h / 2) / c.s + c.v + z * KZ) / KY; return this.turn ? { x: this.level.cols - v, y: u } : { x: u, y: v }; }
  screenAngle(dx, dy) { const a = Math.atan2(dy / KY, dx); return this.turn ? a + PI / 2 : a; }
  /** Direction on the map → direction in the view. */
  _dir(a) { return this.turn ? a - PI / 2 : a; }

  /* ------------------------------------------------- the painted scene */

  _paint() {
    if (!sheet?.map) return; const L = this.level, th = this.th, sw = max(this.w / this.S, this.U) + 3, sh = max(this.h / this.S, this.V * KY) + 3;
    this.x0 = this.U / 2 - sw / 2; this.y0 = (this.V * KY) / 2 - sh / 2 - 0.3; this.sw = sw; this.sh = sh;
    const P = (this.ppu = min(this.S * this.dpr * 1.15, 130, 4096 / sw, 4096 / sh)), c = (this.layer ||= document.createElement('canvas')); c.width = round(sw * P); c.height = round(sh * P);
    const x = c.getContext('2d'); x.setTransform(P, 0, 0, P, -this.x0 * P, -this.y0 * P); x.lineJoin = x.lineCap = 'round';
    this._ground(x); this._scenery(x);
    const cells = L.cells.filter((q) => q && !q.open).map((q) => ({ q, v: this.uv(q.c + 0.5, q.r + 0.5)[1] })).sort((a, b) => a.v - b.v);
    // the shadow of the whole course on the ground
    x.save(); x.fillStyle = 'rgba(0,10,20,.28)'; for (const { q } of cells) { x.beginPath(); for (const p of outline(q)) { const [a, b] = this.at(p[0], p[1], GROUND); x.lineTo(a + 0.14 + q.h * 0.4, b + 0.2 + q.h * 0.2); } x.fill(); } x.restore();
    for (const { q } of cells) this._cell(x, q);
    for (const m of L.mounds) this._mound(x, m);
    for (const o of L.ramps) this._ramp(x, o);
    this._borders(x);
    for (const o of L.objs) this._flat(x, o);
  }
  _ground(x) {
    const th = this.th, r = rnd(hash(this.level.def.name || this.themeId)), { x0, y0, sw, sh } = this, g = x.createRadialGradient(this.U / 2, this.V * 0.35, 1, this.U / 2, this.V * 0.4, max(sw, sh) * 0.75);
    g.addColorStop(0, th.g2); g.addColorStop(1, th.g1); x.fillStyle = g; x.fillRect(x0, y0, sw, sh);
    const n = sw * sh, dots = (k, fn) => { for (let i = 0; i < n * k; i++) fn(x0 + r() * sw, y0 + r() * sh, r()); };
    switch (th.ground) {
      case 'grass': dots(0.25, (a, b, k) => { x.fillStyle = k < 0.5 ? 'rgba(255,255,180,.05)' : 'rgba(0,40,0,.06)'; x.beginPath(); x.ellipse(a, b, 0.7 + k, 0.4 + k * 0.6, 0, 0, TAU); x.fill(); }); x.lineWidth = 0.025; dots(9, (a, b, k) => { x.strokeStyle = k < 0.5 ? shade(th.g2, 0.18) : shade(th.g1, -0.22); x.beginPath(); x.moveTo(a, b); x.lineTo(a + (k - 0.5) * 0.09, b - 0.06 - k * 0.07); x.stroke(); }); if (!th.night) dots(0.35, (a, b, k) => { x.fillStyle = ['#fff', '#ffe14d', '#ff9fc8'][floor(k * 3)]; for (let i = 0; i < 5; i++) { x.beginPath(); x.arc(a + cos(i * 1.256) * 0.035, b + sin(i * 1.256) * 0.03, 0.022, 0, TAU); x.fill(); } }); break;
      case 'sand': x.lineWidth = 0.03; dots(0.8, (a, b, k) => { x.strokeStyle = k < 0.5 ? 'rgba(255,255,255,.28)' : 'rgba(150,100,40,.15)'; x.beginPath(); x.moveTo(a, b); x.quadraticCurveTo(a + 0.35, b - 0.12, a + 0.8, b + 0.03); x.stroke(); }); dots(8, (a, b, k) => { x.fillStyle = k < 0.5 ? 'rgba(255,255,255,.3)' : 'rgba(130,85,30,.25)'; x.fillRect(a, b, 0.025, 0.02); }); break;
      case 'snow': dots(0.4, (a, b, k) => { x.fillStyle = k < 0.55 ? 'rgba(255,255,255,.4)' : 'rgba(120,160,210,.13)'; x.beginPath(); x.ellipse(a, b, 0.5 + k, 0.2 + k * 0.3, 0, 0, TAU); x.fill(); }); dots(2, (a, b, k) => { x.fillStyle = '#fff'; x.fillRect(a, b, 0.02 + k * 0.02, 0.02 + k * 0.02); }); break;
      case 'frosting': x.lineWidth = 0.07; dots(0.5, (a, b, k) => { x.strokeStyle = k < 0.6 ? 'rgba(255,255,255,.4)' : 'rgba(220,90,150,.12)'; x.beginPath(); x.arc(a, b, 0.2 + k * 0.5, PI * 1.1, PI * 1.8); x.stroke(); }); x.lineWidth = 0.035; dots(1.7, (a, b, k) => { x.strokeStyle = ['#ff5fa2', '#4fc3ff', '#ffd23f', '#7ed957', '#b983ff'][floor(k * 5)]; x.beginPath(); x.moveTo(a, b); x.lineTo(a + cos(k * 40) * 0.08, b + sin(k * 40) * 0.06); x.stroke(); }); break;
      case 'dirt': x.lineWidth = 0.028; dots(1.1, (a, b, k) => { x.strokeStyle = 'rgba(70,30,10,.4)'; x.beginPath(); x.moveTo(a, b); let q = k * 20; for (let i = 0; i < 4; i++) { q += (r() - 0.5) * 2; a += cos(q) * 0.3; b += sin(q) * 0.22; x.lineTo(a, b); } x.stroke(); }); dots(3, (a, b, k) => { x.fillStyle = k < 0.5 ? 'rgba(255,220,160,.18)' : 'rgba(60,25,5,.22)'; x.beginPath(); x.ellipse(a, b, 0.03 + k * 0.05, 0.02 + k * 0.03, 0, 0, TAU); x.fill(); }); break;
      case 'moon': dots(0.55, (a, b, k) => { const q = 0.12 + k * k * 0.7; x.fillStyle = 'rgba(40,35,70,.22)'; x.beginPath(); x.ellipse(a, b, q, q * KY, 0, 0, TAU); x.fill(); x.strokeStyle = 'rgba(255,255,255,.28)'; x.lineWidth = q * 0.14; x.beginPath(); x.ellipse(a, b, q, q * KY, 0, 0.2, PI - 0.3); x.stroke(); }); break;
      default: { const d = 1.2; for (let j = floor(y0 / (d * KY)) - 1; j * d * KY < y0 + sh; j++) for (let i = floor(x0 / d) - 1; i * d < x0 + sw; i++) { const a = i * d + (j % 2 ? d / 2 : 0), b = j * d * KY; x.fillStyle = (i + j) % 2 ? '#8d1848' : '#6d1034'; x.beginPath(); x.moveTo(a, b - 0.48); x.lineTo(a + 0.6, b); x.lineTo(a, b + 0.48); x.lineTo(a - 0.6, b); x.fill(); x.fillStyle = '#cf9f35'; for (let k = 0; k < 4; k++) { x.beginPath(); x.ellipse(a + cos(k * PI / 2) * 0.14, b + sin(k * PI / 2) * 0.11, 0.11, 0.075, k * PI / 2, 0, TAU); x.fill(); } } }
    }
  }
  _scenery(x) {
    const S = SCENERY[this.themeId] || SCENERY.garden, r = rnd(hash(`${this.level.def.name}${this.themeId}`) + 5), W = this.U, H = this.V, out = [], add = (k, u, v, s) => out.push({ k, u, v, s }), away = (u, v) => hypot(max(0, -u, u - W), max(0, -v, v - H));
    const top = this.y0 / KY, bot = (this.y0 + this.sh) / KY, L = this.x0, R = L + this.sw, busy = []; const free = (u, v, q) => { if (busy.some((b) => hypot(b[0] - u, b[1] - v) < b[2] + q)) return false; busy.push([u, v, q]); return true; };
    if (top < -2.6) { const u = W * (0.3 + r() * 0.45); add(S.big, u, max(top + 1.6, -2.3), S.big === 'chest' ? 1.6 : S.big === 'slot' ? 1.5 : 0.85); busy.push([u, -3, 2.6]); }
    for (const k of [-6, -3, 0, 3, 6]) free(W / 2 + k, H + 2.2, 1.45); const scatter = (set, n, near, rad, s0, s1) => { for (let i = 0, k = 0; i < n * 12 && k < n; i++) { const u = L + r() * (R - L), v = top + r() * (bot - top), d = away(u, v); if (d < near || (v > H && d < near + 0.5) || !free(u, v, rad)) continue; add(set[floor(r() * set.length)], u, v, s0 + r() * (s1 - s0)); k++; } }, area = (R - L) * (bot - top) - W * H;
    scatter(S.small, 5, 0.75, 0.5, 0.85, 1); scatter(S.tall, area * 0.06, 1.7, 0.85, 0.6, 0.95); scatter(S.low, area * 0.09, 0.9, 0.55, 0.5, 0.95);
    for (const o of this.level.objs) if (o.t === 'deco') { const [u, v] = this.uv(o.x, o.y); if (sheet.map[o.k]) add(o.k, u, v, o.s); }
    out.sort((a, b) => a.v - b.v); for (const o of out) { this._shadow(x, o.u, o.v * KY - GROUND * KZ, 0.42 * o.s * (sheet.map[o.k]?.[2] || 80) / 100); this._spr(x, o.k, o.u, o.v * KY - GROUND * KZ, o.s); }
  }
  _cell(x, q) {
    const pts = outline(q), th = this.th, low = (px, py) => this.at(px, py, GROUND), up = (px, py) => this.at(px, py, this.level.cellHeight(q, px, py));
    x.fillStyle = shade(th.side, -0.15); for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length], A = up(...a), B = up(...b), C = low(...b), D = low(...a); const g = x.createLinearGradient(0, min(A[1], B[1]), 0, max(C[1], D[1])); g.addColorStop(0, th.side); g.addColorStop(1, shade(th.side, -0.5)); x.fillStyle = g; x.beginPath(); x.moveTo(...A); x.lineTo(...B); x.lineTo(...C); x.lineTo(...D); x.fill(); }
    const path = () => { x.beginPath(); for (const p of pts) x.lineTo(...up(...p)); x.closePath(); }, odd = (q.c + q.r) & 1, id = q.surf.id, col = { green: th.turf[odd], rough: th.rough, sand: '#ecd49a', ice: '#cfefff', wood: '#b9844f', goo: th.accent, water: th.hazard, lava: '#ff6a1f' }[id];
    const r = rnd(q.c * 97 + q.r * 13 + 5); path(); x.fillStyle = col; x.strokeStyle = col; x.lineWidth = 0.02; x.fill(); x.stroke(); x.save(); path(); x.clip();
    const [a0, b0] = this.at(q.c + (this.turn ? 1 : 0), q.r, this.level.cellHeight(q, q.c + 0.5, q.r + 0.5)), p = () => [a0 + r(), b0 + r() * KY];
    switch (id) {
      case 'green': x.lineWidth = 0.018; for (let i = 0; i < 26; i++) { const [a, b] = p(); x.strokeStyle = i & 1 ? 'rgba(255,255,255,.07)' : 'rgba(0,40,20,.09)'; x.beginPath(); x.moveTo(a, b); x.lineTo(a + 0.02, b - 0.05); x.stroke(); } break;
      case 'rough': x.lineWidth = 0.03; for (let i = 0; i < 60; i++) { const [a, b] = p(); x.strokeStyle = i & 1 ? shade(th.rough, 0.25) : shade(th.rough, -0.3); x.beginPath(); x.moveTo(a, b); x.lineTo(a + (r() - 0.5) * 0.08, b - 0.13); x.stroke(); } break;
      case 'sand': for (let i = 0; i < 70; i++) { const [a, b] = p(); x.fillStyle = i & 1 ? 'rgba(150,105,45,.35)' : 'rgba(255,255,255,.5)'; x.fillRect(a, b, 0.025, 0.02); } x.strokeStyle = 'rgba(150,105,45,.25)'; x.lineWidth = 0.02; for (let i = 0; i < 4; i++) { x.beginPath(); x.moveTo(a0, b0 + i * 0.22); x.quadraticCurveTo(a0 + 0.5, b0 + i * 0.22 + 0.1, a0 + 1, b0 + i * 0.22); x.stroke(); } break;
      case 'ice': x.strokeStyle = 'rgba(255,255,255,.75)'; x.lineWidth = 0.025; for (let i = 0; i < 4; i++) { const [a, b] = p(); x.beginPath(); x.moveTo(a, b); x.lineTo(a + 0.35, b - 0.25); x.stroke(); } break;
      case 'wood': for (let i = 0; i < 4; i++) { x.fillStyle = shade('#b9844f', (r() - 0.6) * 0.25); x.fillRect(a0, b0 + (i * KY) / 4 - 0.02, 1, KY / 4 - 0.015); } break;
      case 'goo': for (let i = 0; i < 6; i++) { const [a, b] = p(); x.fillStyle = 'rgba(255,255,255,.25)'; x.beginPath(); x.ellipse(a, b, 0.05 + r() * 0.08, 0.04 + r() * 0.05, 0, 0, TAU); x.fill(); } break;
      default: x.fillStyle = id === 'lava' ? 'rgba(140,10,0,.35)' : 'rgba(0,20,70,.2)'; for (let i = 0; i < 3; i++) { const [a, b] = p(); x.beginPath(); x.ellipse(a, b, 0.3, 0.14, 0, 0, TAU); x.fill(); }
    }
    if (q.gx || q.gy) { // slopes: light and small arrows pointing downhill
      const [gu, gv] = this.turn ? [q.gy, -q.gx] : [q.gx, q.gy], l = (gu + gv) * 0.55; x.fillStyle = l > 0 ? `rgba(255,255,230,${min(0.32, l)})` : `rgba(0,15,40,${min(0.34, -l)})`; x.fillRect(a0 - 1, b0 - 1, 3, 3);
      const n = hypot(gu, gv), du = -gu / n, dv = -gv / n, [mu, mv] = [a0 + 0.5, b0 + KY / 2]; x.strokeStyle = 'rgba(255,255,255,.4)'; x.lineWidth = 0.045; x.beginPath(); x.moveTo(mu - du * 0.12 - dv * 0.16, mv - (dv * 0.12 - du * 0.16) * KY); x.lineTo(mu + du * 0.12, mv + dv * 0.12 * KY); x.lineTo(mu - du * 0.12 + dv * 0.16, mv - (dv * 0.12 + du * 0.16) * KY); x.stroke();
    }
    x.restore();
  }
  _mound(x, m) { const [a, b] = this.at(m.x, m.y, m.up * 0.6), k = m.up > 0; x.save(); x.translate(a, b); x.scale(1, KY); const g = x.createRadialGradient(-m.r * 0.25 * (k ? 1 : -1), -m.r * 0.3 * (k ? 1 : -1), 0.02, 0, 0, m.r); g.addColorStop(0, k ? 'rgba(255,255,220,.45)' : 'rgba(0,20,30,.4)'); g.addColorStop(0.6, k ? 'rgba(0,30,20,.14)' : 'rgba(0,20,30,.18)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.beginPath(); x.arc(0, 0, m.r, 0, TAU); x.fill(); x.strokeStyle = 'rgba(255,255,255,.16)'; x.lineWidth = 0.03; for (const q of [0.45, 0.75]) { x.beginPath(); x.arc(0, 0, m.r * q, 0, TAU); x.stroke(); } x.restore(); }
  _ramp(x, o) {
    const h = this.level.heightAt(o.x - o.c * (o.w / 2 + 0.05), o.y - o.s * (o.w / 2 + 0.05)) ?? 0, p = (u, v, z) => this.at(o.x + o.c * u * o.w - o.s * v * o.h, o.y + o.s * u * o.w + o.c * v * o.h, h + z);
    const quad = (a, col) => { x.fillStyle = col; x.beginPath(); for (const q of a) x.lineTo(...q); x.fill(); }; quad([p(0.5, -0.5, 0), p(0.5, 0.5, 0), p(0.5, 0.5, o.up), p(0.5, -0.5, o.up)], '#6b4526'); for (const v of [-0.5, 0.5]) quad([p(-0.5, v, 0), p(0.5, v, 0), p(0.5, v, o.up)], '#7d5230');
    for (let i = 0; i < 6; i++) quad([p(-0.5 + i / 6, -0.5, (o.up * i) / 6), p(-0.5 + i / 6, 0.5, (o.up * i) / 6), p(-0.5 + (i + 1) / 6, 0.5, (o.up * (i + 1)) / 6), p(-0.5 + (i + 1) / 6, -0.5, (o.up * (i + 1)) / 6)], i & 1 ? '#d9a468' : '#cb9355'); x.strokeStyle = 'rgba(255,255,255,.75)'; x.lineWidth = 0.05; for (const u of [-0.15, 0.15]) { x.beginPath(); x.moveTo(...p(u - 0.12, -0.2, o.up * (u + 0.38))); x.lineTo(...p(u + 0.08, 0, o.up * (u + 0.58))); x.lineTo(...p(u - 0.12, 0.2, o.up * (u + 0.38))); x.stroke(); }
  }
  /** The kerb: strokes stacked from the floor to its top. */
  _borders(x) {
    const b = this.th.border, L = this.level, list = [...L.borders, ...L.objs.filter((o) => o.t === 'wall').map((o) => ({ x1: o.x, y1: o.y, x2: o.x2, y2: o.y2, h1: L.heightAt(o.x, o.y) ?? 0, h2: L.heightAt(o.x2, o.y2) ?? 0, inner: 1 }))].sort((p, q) => this.uv(0.5 * (p.x1 + p.x2), 0.5 * (p.y1 + p.y2))[1] - this.uv(0.5 * (q.x1 + q.x2), 0.5 * (q.y1 + q.y2))[1]);
    const out = (s, z, k = 0.055) => { let nx = s.y2 - s.y1, ny = -(s.x2 - s.x1); const n = hypot(nx, ny) || 1; if (s.inner) k = 0; else if (s.flip === undefined) s.flip = L.heightAt((s.x1 + s.x2) / 2 + (nx / n) * 0.03, (s.y1 + s.y2) / 2 + (ny / n) * 0.03) !== null ? -1 : 1; if (!s.inner) k *= s.flip; nx *= k / n; ny *= k / n; return [this.at(s.x1 + nx, s.y1 + ny, s.h1 + z), this.at(s.x2 + nx, s.y2 + ny, s.h2 + z)]; };
    const line = (s, z, col, w) => { const [A, B] = out(s, z); x.strokeStyle = col; x.lineWidth = w; x.beginPath(); x.moveTo(...A); x.lineTo(...B); x.stroke(); }, n = 5;
    x.globalAlpha = 0.25; for (const s of list) { const [A, B] = out(s, 0, 0); x.strokeStyle = '#00141e'; x.lineWidth = 0.2; x.beginPath(); x.moveTo(A[0] + 0.07, A[1] + 0.06); x.lineTo(B[0] + 0.07, B[1] + 0.06); x.stroke(); } x.globalAlpha = 1;
    for (let k = 0; k <= n; k++) for (const s of list) line(s, (WALL_H * k) / n, k < n ? shade(b.color, -0.5 + k * 0.05) : shade(b.color, 0.02), 0.17);
    const r = rnd(7); for (const s of list) { const [A, B] = out(s, WALL_H), d = hypot(B[0] - A[0], B[1] - A[1]); x.lineCap = 'butt';
      if (b.kind === 'candy') { x.strokeStyle = b.c2; x.lineWidth = 0.17; const m = max(1, round(d / 0.34)); for (let i = 0; i < m; i++) { const u = (i + 0.25) / m, v = (i + 0.7) / m; x.beginPath(); x.moveTo(A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u); x.lineTo(A[0] + (B[0] - A[0]) * v, A[1] + (B[1] - A[1]) * v); x.stroke(); } } else if (b.kind === 'neon') { x.strokeStyle = b.c2; x.lineWidth = 0.035; x.beginPath(); x.moveTo(...A); x.lineTo(...B); x.stroke(); const m = max(1, round(d / 0.25)); for (let i = 0; i < m; i++) { const u = (i + 0.5) / m; x.fillStyle = '#fff3c4'; x.beginPath(); x.arc(A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u, 0.032, 0, TAU); x.fill(); } } else { const m = max(1, round(d / (b.kind === 'planks' ? 0.9 : 0.3))); x.strokeStyle = shade(b.c2, -0.2); x.lineWidth = 0.022; for (let i = 0; i < m; i++) { const u = (i + (b.kind === 'stone' ? 0.3 + r() * 0.4 : 0.02)) / m, a = A[0] + (B[0] - A[0]) * u, c = A[1] + (B[1] - A[1]) * u, nx = (-(B[1] - A[1]) / d) * 0.08, ny = ((B[0] - A[0]) / d) * 0.08; if (b.kind !== 'ice' && b.kind !== 'metal') { x.beginPath(); x.moveTo(a - nx, c - ny); x.lineTo(a + nx, c + ny); x.stroke(); } } x.strokeStyle = b.kind === 'metal' ? b.c2 : 'rgba(255,255,255,.35)'; x.lineWidth = b.kind === 'ice' ? 0.06 : 0.03; x.beginPath(); x.moveTo(A[0], A[1] - 0.03); x.lineTo(B[0], B[1] - 0.03); x.stroke(); } x.lineCap = 'round'; }
  }
  /** Things that lie flat and never move. */
  _flat(x, o) {
    const z = this.level.heightAt(o.x, o.y) ?? 0, [a, b] = this.at(o.x, o.y, z), oval = (r, col, dy = 0) => { x.fillStyle = col; x.beginPath(); x.ellipse(a, b + dy, r, r * KY, 0, 0, TAU); x.fill(); };
    switch (o.t) {
      case 'tee': x.save(); x.translate(a, b); x.scale(1, KY); x.rotate(this._dir((o.rot || 0) * RAD)); x.fillStyle = '#23242c'; round2(x, -0.45, -0.45, 0.9, 0.9, 0.07); x.fill(); x.strokeStyle = 'rgba(255,255,255,.25)'; x.lineWidth = 0.02; for (let i = -3; i <= 3; i++) { x.beginPath(); x.moveTo(-0.4, i * 0.12); x.lineTo(0.4, i * 0.12); x.stroke(); } x.strokeStyle = '#fff'; x.lineWidth = 0.025; x.beginPath(); x.arc(0, 0, 0.2, 0, TAU); x.stroke(); for (const v of [-0.33, 0.33]) { x.fillStyle = this.th.accent; x.beginPath(); x.arc(0.22, v, 0.07, 0, TAU); x.fill(); } x.restore(); break;
      case 'hole': { const r = HOLE_R * this.holeScale; oval(r + 0.035, '#f7f7f2'); const g = x.createLinearGradient(0, b - r, 0, b + r); g.addColorStop(0, '#000'); g.addColorStop(1, '#3a3f46'); oval(r, g); break; }
      case 'boost': case 'conveyor': x.save(); x.translate(a, b); x.scale(1, KY); x.rotate(this._dir(o.rot * RAD)); x.fillStyle = o.t === 'boost' ? '#1b2440' : '#3c4048'; round2(x, -o.w / 2, -o.h / 2, o.w, o.h, 0.06); x.fill(); x.strokeStyle = o.t === 'boost' ? this.th.accent : '#8b909c'; x.lineWidth = 0.04; x.stroke(); x.restore(); break;
      case 'magnet': { const g = x.createRadialGradient(a, b, 0.05, a, b, o.r); const c = o.skin === 'blackhole' ? '80,20,190' : '255,79,107'; g.addColorStop(0, `rgba(${c},.55)`); g.addColorStop(1, `rgba(${c},0)`); oval(o.r, g); break; }
      case 'pipe': if (o.skin === 'portal') break; oval(0.32, '#1d2a22'); oval(0.27, '#000', 0.02); break;
      default:
    }
  }

  /* ------------------------------------------------------------ pictures */

  /** Draws sprite k with its foot at (u, v) of the painted scene. */
  _spr(x, k, u, v, s = 1, flip = 1, sx = 1, sy = 1, rot = 0) {
    const m = sheet.map[k]; if (!m) return; const q = s / sheet.ppu; x.save(); x.translate(u, v); if (rot) x.rotate(rot); x.scale(q * flip * sx, q * sy); x.drawImage(sheet.img, m[0], m[1], m[2], m[3], -m[2] / 2, -(m[3] - m[4]), m[2], m[3]); x.restore();
  }
  /** Draws a picture taken from straight above, turned. */
  _top(x, k, u, v, a, s = 1) { const m = sheet.map[`top-${k}`]; if (!m) return; const q = s / sheet.ppu; x.save(); x.translate(u, v); x.scale(q, q * KY); x.rotate(a); x.drawImage(sheet.img, m[0], m[1], m[2], m[3], -m[2] / 2, -m[3] / 2, m[2], m[3]); x.restore(); }
  _shadow(x, u, v, r, a = 0.26) { x.fillStyle = `rgba(0,12,24,${a})`; x.beginPath(); x.ellipse(u + r * 0.28, v + r * 0.06, r, r * 0.55, 0, 0, TAU); x.fill(); }

  _object(x, o, i, t) {
    const z = this.level.heightAt(o.x, o.y) ?? 0, [a, b] = this.at(o.x, o.y, z), dir = this._dir((o.rot || 0) * RAD), hit = this.fxHit.get(o) || 0, q = 1 + sin(hit * 30) * 0.18 * hit, th = this.themeId, spr = (k, s = 1, f = 1) => { this._shadow(x, a, b, (o.r || 0.25) * 1.1); this._spr(x, k, a, b, s, f, q, 2 - q); };
    const V = this._dir(0) ? [0, -1, 1, 0] : [1, 0, 0, 1], off = (dx, dy) => [dx * V[0] + dy * V[2], (dx * V[1] + dy * V[3]) * KY];
    switch (o.t) {
      case 'post': case 'block': {
        if (o.skin === 'lollipop') return spr(`lollipop${i % 4}`, o.r / 0.2); if (o.skin === 'gummy') return spr(`gummy${i % 4}`, o.r / 0.2 || 1); if (o.t === 'block' && o.skin !== 'grave') { x.save(); x.translate(a, b - 0.25); x.scale(1, KY); x.rotate(dir); x.fillStyle = shade(this.th.border.color, -0.45); round2(x, -o.w / 2, -o.h / 2 + 0.3, o.w, o.h, 0.06); x.fill(); x.fillStyle = this.th.border.color; round2(x, -o.w / 2, -o.h / 2, o.w, o.h, 0.06); x.fill(); x.restore(); return; }
        if (o.skin === 'grave') { const wide = max(abs(cos(dir)) * o.w + abs(sin(dir)) * o.h, 0.5); this._shadow(x, a, b, wide * 0.5); return this._spr(x, 'grave', a, b, 1, 1, wide / 0.92, 1); }
        return spr(sheet.map[o.skin] ? o.skin : 'cone', { mast: 1, singularity: 1, beacon: 1, barrel: 0.95 }[o.skin] || max(0.75, o.r / 0.24));
      }
      case 'bumper': return o.skin === 'egg' ? spr('egg', o.r / 0.26) : spr(`bumper${i % 5}`, o.r / 0.3);
      case 'popper': { const k = shut(o, t), s = o.skin === 'tentacle' ? o.r / 0.2 : o.r / 0.21; x.fillStyle = '#1f130c'; x.beginPath(); x.ellipse(a, b, o.r + 0.05, (o.r + 0.05) * KY, 0, 0, TAU); x.fill(); x.strokeStyle = '#8a5c34'; x.lineWidth = 0.05; x.stroke(); if (k > 0.02) { x.save(); x.beginPath(); x.rect(a - 1, b - 3, 2, 3); x.ellipse(a, b, o.r + 0.05, (o.r + 0.05) * KY, 0, 0, PI); x.clip(); this._spr(x, o.skin === 'tentacle' ? 'tentacle' : 'gopher', a, b + (1 - k) * 0.95 * s, s, 1, 1, 1, sin(t * 4) * 0.06); x.restore(); } return; }
      case 'orbiter': { x.strokeStyle = 'rgba(255,255,255,.18)'; x.lineWidth = 0.03; x.beginPath(); x.ellipse(a, b, o.rad, o.rad * KY, 0, 0, TAU); x.stroke(); const list = []; for (let k = 0; k < o.n; k++) { const w = spinAngle(o, t) + (k / o.n) * TAU, [du, dv] = off(cos(w) * o.rad, sin(w) * o.rad); list.push([dv, du, k]); } list.sort((p, r) => p[0] - r[0]); for (const [dv, du, k] of list) { const s = { penguin: o.r / 0.2, barrel: o.r / 0.24, chip: o.r / 0.24, asteroid: o.r / 0.3 }[o.skin] || 1, n = { chip: `chip${k % 4}`, asteroid: `asteroid${(floor(t * 3) + k) % 6}`, penguin: 'penguin', barrel: 'barrel' }[o.skin] || 'ball'; this._shadow(x, a + du, b + dv, o.r); this._spr(x, n, a + du, b + dv, s, 1, 1, 1, o.skin === 'penguin' ? sin(t * 6 + k) * 0.12 : 0); } return; }
      case 'swinger': { const k = swingAngle(o, t), [du, dv] = off(cos(o.rot * RAD) * o.len, sin(o.rot * RAD) * o.len), H = 1.35, A = [a - du * 1.2, b - dv * 1.2], B = [a + du * 1.2, b + dv * 1.2], cx = a + du * k, cy = b + dv * k; x.strokeStyle = 'rgba(0,12,24,.2)'; x.lineWidth = 0.09; x.beginPath(); x.moveTo(A[0] + 0.15, A[1] + 0.12); x.lineTo(B[0] + 0.15, B[1] + 0.12); x.stroke(); x.strokeStyle = shade(this.th.side, -0.1); x.lineWidth = 0.1; x.beginPath(); x.moveTo(...A); x.lineTo(A[0], A[1] - H); x.lineTo(B[0], B[1] - H); x.lineTo(...B); x.stroke(); x.strokeStyle = '#c3cad8'; x.lineWidth = 0.035; x.beginPath(); x.moveTo(a, b - H); x.lineTo(cx, cy - 0.35); x.stroke(); this._shadow(x, cx, cy, o.r * 1.2, 0.34); this._spr(x, { anchor: 'anchor', foot: 'foot', scythe: 'scythe', chip: `chip${i % 4}` }[o.skin] || 'ball', cx, cy - (o.skin === 'chip' ? 0.15 : 0.03), { foot: o.r / 0.3, chip: o.r / 0.24, anchor: o.r / 0.24 }[o.skin] || 1); return; }
      case 'windmill': { this._shadow(x, a, b, 1.1, 0.3); this._top(x, o.skin === 'house' ? 'house' : 'windmill', a, b - 0.3, dir); const [du, dv] = off(cos(o.rot * RAD) * -0.72, sin(o.rot * RAD) * -0.72), [su, sv] = off(-sin(o.rot * RAD), cos(o.rot * RAD)), w = spinAngle(o, t); for (let k = 0; k < 4; k++) { const p = w + (k * PI) / 2, S = sin(p) * 1.1, C = -cos(p) * 1.1, u0 = a + du, v0 = b + dv - 0.75, u1 = u0 + su * S, v1 = v0 + sv * S - C * KZ; x.strokeStyle = 'rgba(0,0,0,.25)'; x.lineWidth = 0.26; x.lineCap = 'butt'; x.beginPath(); x.moveTo(u0 + (u1 - u0) * 0.25, v0 + (v1 - v0) * 0.25 + 0.04); x.lineTo(u1, v1 + 0.04); x.stroke(); x.strokeStyle = o.skin === 'house' ? '#8878b8' : k & 1 ? '#ffffff' : '#e8433f'; x.lineWidth = 0.22; x.beginPath(); x.moveTo(u0 + (u1 - u0) * 0.25, v0 + (v1 - v0) * 0.25); x.lineTo(u1, v1); x.stroke(); x.strokeStyle = '#7a4a28'; x.lineWidth = 0.05; x.beginPath(); x.moveTo(u0, v0); x.lineTo(u1, v1); x.stroke(); x.lineCap = 'round'; } x.fillStyle = '#ffd23f'; x.beginPath(); x.arc(a + du, b + dv - 0.75, 0.09, 0, TAU); x.fill(); return; }
      case 'spinner': { const w = this._dir(spinAngle(o, t)); if (o.skin === 'roulette') { this._shadow(x, a, b, 0.7); this._top(x, 'roulette', a, b, w, o.len / 0.9); return; } if (o.skin === 'spider') { x.strokeStyle = '#2a1838'; x.lineWidth = 0.1; for (let k = 0; k < o.arms; k++) { const p = w + (k / o.arms) * TAU, m = [a + cos(p) * o.len * 0.5, b + sin(p) * o.len * 0.5 * KY - 0.32]; x.beginPath(); x.moveTo(a, b - 0.15); x.quadraticCurveTo(...m, a + cos(p) * o.len, b + sin(p) * o.len * KY); x.stroke(); } return spr('spider', 1); } this._shadow(x, a, b, 0.4); for (let k = 0; k < o.arms; k++) { const p = w + (k / o.arms) * TAU, e = [a + cos(p) * o.len, b + sin(p) * o.len * KY]; x.strokeStyle = 'rgba(0,12,24,.25)'; x.lineWidth = 0.16; x.beginPath(); x.moveTo(a + 0.06, b + 0.06); x.lineTo(e[0] + 0.06, e[1] + 0.06); x.stroke(); x.strokeStyle = '#eef2fb'; x.beginPath(); x.moveTo(a, b - 0.08); x.lineTo(e[0], e[1] - 0.08); x.stroke(); x.strokeStyle = this.th.accent; x.lineWidth = 0.05; x.beginPath(); x.moveTo(a, b - 0.1); x.lineTo(e[0], e[1] - 0.1); x.stroke(); } x.fillStyle = '#5a6172'; x.beginPath(); x.arc(a, b - 0.1, 0.15, 0, TAU); x.fill(); x.fillStyle = this.th.accent; x.beginPath(); x.arc(a, b - 0.12, 0.08, 0, TAU); x.fill(); return; }
      case 'mover': { const [px, py] = moverPos(o, t), [c, d] = this.at(px, py, z), fwd = phase(o, t) < 0.5 ? 1 : -1, [du] = off(o.dx * fwd, o.dy * fwd), side = abs(off(o.dx, o.dy)[0]) > 0.4, f = du < 0 ? -1 : 1, bob = abs(sin(t * 7)) * 0.05, s = o.skin, w = max(o.w, o.h); this._shadow(x, c, d, w * 0.55); if (s === 'moose') this._spr(x, side ? 'elkside' : 'elk', c, d - bob, w / 1.15, f); else if (s === 'raptor') this._spr(x, side ? 'raptorside' : 'raptor', c, d - bob, w / 1.1, f); else if (s === 'dice') this._spr(x, `dice${floor(t * 5) % 6}`, c, d, w / 0.66); else if (s === 'ufo') this._spr(x, 'ufo', c, d - 0.18 - sin(t * 3) * 0.05, w / 0.95); else if (s === 'ghost') { x.globalAlpha = 0.88; this._spr(x, 'ghost', c, d - 0.06 - sin(t * 3) * 0.06, max(1, w / 0.75)); x.globalAlpha = 1; } else this._spr(x, sheet.map[s] ? s : 'block', c, d - bob, max(1, w / 0.8)); return; }
      case 'gate': {
        const k = shut(o, t); if (o.skin === 'trex') { this._spr(x, 'trexhead', a, b - 0.25 + k * 0.25, o.w / 0.85); x.fillStyle = '#fff'; return; }
        const alongU = abs(cos(dir)) > 0.6; if (o.skin === 'slot' && alongU) { this._shadow(x, a, b, 0.4 * k); x.save(); x.beginPath(); x.rect(a - 1, b - 2, 2, 2.03); x.clip(); this._spr(x, 'slot', a, b + (1 - k) * 0.8, o.w / 0.9); x.restore(); return; }
        const [du, dv] = off(cos(o.rot * RAD) * o.w / 2, sin(o.rot * RAD) * o.w / 2), H = 0.62 * k, col = o.skin === 'slot' ? '#d9263f' : '#6d7688', p = [[a - du, b - dv], [a + du, b + dv]]; x.lineCap = 'butt'; x.fillStyle = shade(col, -0.35); x.strokeStyle = '#ffcf3a'; if (k > 0.03) { x.beginPath(); x.moveTo(p[0][0] - 0.09, p[0][1]); x.lineTo(p[1][0] - 0.09, p[1][1]); x.lineTo(p[1][0] + 0.09, p[1][1]); x.lineTo(p[1][0] + 0.09, p[1][1] - H); x.lineTo(p[0][0] + 0.09, p[0][1] - H); x.lineTo(p[0][0] - 0.09, p[0][1] - H); x.closePath(); x.fill(); x.lineWidth = 0.18; x.strokeStyle = col; x.beginPath(); x.moveTo(p[0][0], p[0][1] - H); x.lineTo(p[1][0], p[1][1] - H); x.stroke(); x.lineWidth = 0.03; x.strokeStyle = '#ffcf3a'; x.beginPath(); x.moveTo(p[0][0], p[0][1] - H); x.lineTo(p[1][0], p[1][1] - H); x.stroke(); } x.lineCap = 'round'; for (const e of p) { x.strokeStyle = shade(this.th.border.color, -0.2); x.lineWidth = 0.13; x.beginPath(); x.moveTo(...e); x.lineTo(e[0], e[1] - 0.62); x.stroke(); x.fillStyle = k > 0.35 ? '#ff4040' : '#3fe070'; x.beginPath(); x.arc(e[0], e[1] - 0.68, 0.07, 0, TAU); x.fill(); } return;
      }
      case 'pipe': {
        const [c, d] = this.at(o.x2, o.y2, this.level.heightAt(o.x2, o.y2) ?? 0); if (o.skin === 'portal') { for (const [p, r, h] of [[a, b, 195], [c, d, 28]]) { x.save(); x.translate(p, r); x.scale(1, KY); for (let k = 0; k < 5; k++) { x.strokeStyle = `hsla(${h + k * 9},100%,${50 + k * 8}%,${0.9 - k * 0.12})`; x.lineWidth = 0.055; x.beginPath(); x.arc(0, 0, 0.34 - k * 0.06, t * (3 + k) + k, t * (3 + k) + k + 4.4); x.stroke(); } x.restore(); } return; }
        const od = this._dir((o.rot || 0) * RAD); this._top(x, { teapot: 'teacup', barrel: 'keg' }[o.skin] || 'pipe', c, d - 0.12, od); if (o.skin === 'teapot') this._spr(x, 'teapot', a, b + 0.12, 1.05); return;
      }
      case 'loop': this._shadow(x, a, b, 0.7); this._top(x, 'loop', a, b - 0.55, dir); return;
      case 'cannon': this._shadow(x, a, b, 0.55); { const r = hit ? -hit * 0.25 : 0, [du, dv] = [cos(dir) * r, sin(dir) * r * KY]; this._top(x, 'cannon', a + du, b + dv - 0.12, dir); } return;
      case 'spring': this._top(x, 'spring', a, b - 0.05 - hit * 0.2, 0, o.r / 0.35 * (1 + hit * 0.2)); return;
      case 'boost': case 'conveyor': { x.save(); x.translate(a, b); x.scale(1, KY); x.rotate(dir); round2(x, -o.w / 2 + 0.03, -o.h / 2 + 0.03, o.w - 0.06, o.h - 0.06, 0.05); x.clip(); x.strokeStyle = o.t === 'boost' ? this.th.accent : '#aeb4c0'; x.lineWidth = o.t === 'boost' ? 0.09 : 0.05; const st = o.t === 'boost' ? 0.36 : 0.3, sp = o.t === 'boost' ? 1.6 : o.speed, w = min(0.3, o.h * 0.3); for (let k = -o.w / 2 - st + ((t * sp) % st); k < o.w / 2 + st; k += st) { x.beginPath(); x.moveTo(k - w * 0.7, -w); x.lineTo(k, 0); x.lineTo(k - w * 0.7, w); x.stroke(); } x.restore(); return; }
      case 'fan': {
        const on = blowing(o, t); if (on) { x.save(); x.translate(a, b); x.scale(1, KY); x.rotate(dir); x.lineWidth = 0.035; for (let k = 0; k < 9; k++) { const u = ((t * 1.6 + k * 0.37) % 1) * o.len, v = (((k * 0.618) % 1) - 0.5) * o.w; x.strokeStyle = `rgba(255,255,255,${0.55 * sin((u / o.len) * PI)})`; x.beginPath(); x.moveTo(u, v); x.quadraticCurveTo(u + 0.2, v + 0.06, u + 0.4, v); x.stroke(); } x.restore(); }
        this._shadow(x, a, b, 0.4); if (o.skin === 'ufo') this._spr(x, 'ufo', a, b - 0.5 - sin(t * 2) * 0.06, 0.9); else if (o.skin === 'horn') this._top(x, 'horn', a, b - 0.2, dir, 0.7 * (on ? 1 + 0.03 * sin(t * 30) : 1)); else this._top(x, 'fan', a, b - 0.2, dir); return;
      }
      case 'magnet': { x.save(); x.translate(a, b); x.scale(1, KY); const c = o.skin === 'blackhole' ? '190,110,255' : '255,110,130'; for (let k = 0; k < 4; k++) { const r = o.r * (1 - ((t * 0.35 + k / 4) % 1)); x.strokeStyle = `rgba(${c},${0.55 * (1 - r / o.r) + 0.08})`; x.lineWidth = 0.04; x.beginPath(); x.arc(0, 0, r, t * 2 + k, t * 2 + k + 4.6); x.stroke(); } x.restore(); return; }
      case 'coin': if (!this.taken.has(o)) { this._shadow(x, a, b, 0.12); this._spr(x, `coin${floor(t * 7 + i) % 6}`, a, b - 0.08 - sin(t * 3 + i) * 0.03, 1.1); } return;
      default:
    }
  }
  _flag(x, t) {
    const h = this.level.hole, [a, b] = this.at(h.x, h.y, this.level.heightAt(h.x, h.y) ?? 0), near = this.golfers.some((g) => g.ball && hypot(g.ball.x - h.x, g.ball.y - h.y) < 1.1) || this.cam.mode === 'cup'; this.lift = damp(this.lift || 0, near ? 0.9 : 0, 5, 1 / 60); x.globalAlpha = 1 - this.lift * 0.75; const y = b - this.lift;
    x.strokeStyle = 'rgba(0,12,24,.25)'; x.lineWidth = 0.04; x.beginPath(); x.moveTo(a, b); x.lineTo(a + 0.5, b - 0.2); x.stroke(); x.strokeStyle = '#f5f5f5'; x.lineWidth = 0.045; x.beginPath(); x.moveTo(a, y); x.lineTo(a, y - 0.95); x.stroke(); x.fillStyle = this.th.accent; x.beginPath(); x.moveTo(a, y - 0.97); for (let k = 0; k <= 8; k++) x.lineTo(a + k * 0.065, y - 0.97 + sin(t * 5 - k * 0.8) * 0.02 * k * 0.4 + k * 0.012); for (let k = 8; k >= 0; k--) x.lineTo(a + k * 0.065, y - 0.62 + sin(t * 5 - k * 0.8) * 0.02 * k * 0.4 - k * 0.014); x.fill(); x.globalAlpha = 1;
  }

  /* ------------------------------------------------------------- golfers */

  standAt(x, y) { return this.level.heightAt(x, y) ?? GROUND; }
  place(i, x, y, yaw, h) { const g = this.golfers[i]; if (g) { g.at = { x, y, yaw, h: h ?? this.standAt(x, y) }; g.walk = null; } }
  stance(i, ball, angle) { const R = 0.5; return { x: ball.x + sin(angle) * R, y: ball.y - cos(angle) * R, yaw: -angle, h: ball.z }; }
  address(i, ball, angle) { const s = this.stance(i, ball, angle); this.place(i, s.x, s.y, s.yaw, s.h); this.golfers[i].dir = angle; }
  play(i, name, args = {}) { const g = this.golfers[i]; if (g) { g.anim = name; g.args = args || {}; g.t = 0; } }
  walk(i, x, y, yaw, h, speed = 2.6) { const g = this.golfers[i], d = hypot(x - g.at.x, y - g.at.y); if (d < 0.05) { this.place(i, x, y, yaw, h); return Promise.resolve(); } this.play(i, 'walk'); return new Promise((ok) => { g.walk = { x0: g.at.x, y0: g.at.y, x, y, yaw, h, t: 0, T: min(d / speed, 2.2), ok }; }); }
  show(i, on) { const g = this.golfers[i]; if (g) g.on = on; }
  headOf(i) { const g = this.golfers[i]; return g ? this.project(g.at.x, g.at.y, g.at.h + 2.3) : null; }
  aim(a) { this.a = a; }
  setBalls(list, active, ghost) { this.active = active; this.golfers.forEach((g, i) => { const b = list[i], was = g.ball; g.ball = b && b.mode !== 'out' && b.mode !== 'holed' && !(b.mode === 'path' && b.path?.kind === 'cannon') ? b : null; g.ghost = !!ghost && i !== active; if (b && was === b && g.lx !== undefined) g.roll += hypot(b.x - g.lx, b.y - g.ly) / BALL_R; if (b) { const d = hypot(b.x - (g.lx ?? b.x), b.y - (g.ly ?? b.y)); if (d > 1e-4) g.ra = this._dir(Math.atan2(b.y - g.ly, b.x - g.lx)); if (g.ball && d > 0.035) this._part(b.x, b.y, b.z + 0.1, { n: 1, v: 0, up: 0, c: ['#ffffff'], s: 0.05, life: 0.3, a: 0.5 }); g.lx = b.x; g.ly = b.y; } }); }

  _golfer(x, g) {
    if (!g.on || !g.sheet) return; const [a, b] = this.at(g.at.x, g.at.y, g.at.h); let f = 0, flip = 1;
    if (g.anim === 'address' || g.anim === 'putt') { const d = this._dir(g.dir ?? -g.at.yaw), k = ((round(d / (PI / 4)) % 8) + 8) % 8; f = 20 + k * 4 + (g.anim === 'address' ? 0 : g.t < 0.17 ? 1 : g.t < 0.3 ? 2 : 3); } else { const n = FRAMES[g.anim] ? g.anim : AS[g.anim] || 'idle', [s, c, fps] = FRAMES[n]; const q = g.anim === 'despair' || AS[g.anim] === 'despair' ? min(c - 1, floor(g.t * fps)) : floor((g.t + (n === 'idle' ? g.at.x * 0.37 : 0)) * fps) % c; f = s + q; if (g.walk) { const [u0] = this.at(g.walk.x0, g.walk.y0), [u1] = this.at(g.walk.x, g.walk.y); flip = u1 < u0 ? -1 : 1; } }
    const s = 1 / FPPU; this._shadow(x, a, b, 0.32); if (g.at.h - this.standAt(g.at.x, g.at.y) > 0.08) { x.fillStyle = '#8d633a'; const H = (g.at.h - this.standAt(g.at.x, g.at.y)) * KZ; x.fillRect(a - 0.3, b + 0.14, 0.6, H); x.fillStyle = '#c0925c'; x.fillRect(a - 0.3, b - 0.2, 0.6, 0.36); } x.save(); x.translate(a, b); x.scale(s * flip, s); x.drawImage(g.sheet, (f % FCOLS) * FW, floor(f / FCOLS) * FH, FW, FH, -FW / 2, -(FH - FFOOT), FW, FH); x.restore();
  }
  _ball(x, g, i) {
    const b = g.ball; if (!b) return; const r = BALL_R * this.ballScale * 1.12, fl = this.level.heightAt(b.x, b.y) ?? GROUND, [u, v0] = this.at(b.x, b.y, fl), [, v] = this.at(b.x, b.y, b.z); x.globalAlpha = g.ghost ? 0.45 : 1; this._shadow(x, u, v0, r * (1 + (b.z - fl) * 0.4), 0.36);
    if (i === this.active && b.mode === 'idle') { x.strokeStyle = g.color; x.lineWidth = 0.035; x.beginPath(); x.ellipse(u, v0, r * 1.75 * (1 + 0.07 * sin(this.time * 5)), r * 1.75 * KY, 0, 0, TAU); x.stroke(); }
    const n = g.tex.length, f = ((floor((g.roll / TAU) * n) % n) + n) % n; x.save(); x.translate(u, v - r * 0.75); x.rotate((g.ra || 0) + PI / 2); x.drawImage(g.tex[f], -r, -r, r * 2, r * 2); x.restore(); const q = x.createRadialGradient(u - r * 0.35, v - r * 1.2, 0, u, v - r * 0.75, r); q.addColorStop(0, 'rgba(255,255,255,.75)'); q.addColorStop(0.3, 'rgba(255,255,255,.08)'); q.addColorStop(0.7, 'rgba(0,0,0,0)'); q.addColorStop(1, 'rgba(0,0,0,.4)'); x.fillStyle = q; x.beginPath(); x.arc(u, v - r * 0.75, r, 0, TAU); x.fill(); x.globalAlpha = 1;
  }
  _aim(x) {
    const a = this.a; if (!a) return; const col = `hsl(${max(0, 130 - a.power * 130)},95%,55%)`; x.fillStyle = col; (a.pts || []).forEach((p, i, l) => { const [u, v] = this.at(p[0], p[1], p[2]), s = 0.04 * (1 - (i / l.length) * 0.6); x.beginPath(); x.ellipse(u, v, s, s * KY, 0, 0, TAU); x.fill(); });
    const [u, v] = this.at(a.x, a.y, a.z), L = 0.45 + a.power * 1.35, w = 0.8 + a.power * 0.5; x.save(); x.translate(u, v); x.scale(1, KY); x.rotate(this._dir(a.angle)); x.scale(L, w); x.globalAlpha = 0.9; x.beginPath(); x.moveTo(0.12, 0.05); x.lineTo(0.62, 0.05); x.lineTo(0.62, 0.17); x.lineTo(1, 0); x.lineTo(0.62, -0.17); x.lineTo(0.62, -0.05); x.lineTo(0.12, -0.05); x.closePath(); x.fill(); x.restore(); x.strokeStyle = 'rgba(0,0,0,.45)'; x.lineWidth = 0.02; x.globalAlpha = 1;
  }

  /* ------------------------------------------------------------- effects */

  _part(x, y, z, { n = 8, v = 1.4, up = 1.6, c = ['#fff'], s = 0.06, life = 0.5, g = 5, star = 0, a = 1, ring = 0 }) { for (let i = 0; i < n && this.parts.length < 500; i++) { const q = Math.random() * TAU, w = v * (0.4 + Math.random() * 0.6); this.parts.push({ x, y, z, vx: cos(q) * w, vy: sin(q) * w, vz: up * (0.5 + Math.random() * 0.7), g: ring ? 0 : g, c: c[floor(Math.random() * c.length)], s: s * (0.6 + Math.random() * 0.7), t: 0, life: life * (0.7 + Math.random() * 0.5), star, r: Math.random() * 6, a, ring }); } }
  event(e) {
    const b = e.ball, hit = (o) => { const q = this.level.objs.find((p) => p === o || (o && p.t === o.t && p.x === o.x && p.y === o.y)); if (q) this.fxHit.set(q, 1); return q; }, P = (n, o) => this._part(b.x, b.y, b.z + 0.1, { n, ...o });
    switch (e.type) {
      case 'wall': if (e.v > 1.5) P(min(8, e.v * 1.5) | 0, { v: 1, c: ['#fff', this.th.border.color], life: 0.3, s: 0.035 }); break; case 'post': case 'obstacle': hit(e.o); P(7, { c: ['#fff2a0', '#fff'], star: 1 }); break; case 'bumper': hit(e.o); P(14, { v: 2.4, c: ['#ffe14d', '#ff5fa2', '#fff'], star: 1, s: 0.09 }); P(1, { v: 0, up: 0, ring: 0.6, c: ['#ffe14d'], life: 0.4 }); break;
      case 'coin': { const q = hit(e.o); if (q) this.taken.add(q); P(14, { up: 2.4, c: ['#ffd23f', '#fff4b0'], star: 1, s: 0.08 }); break; } case 'splash': P(26, { v: 1.3, up: 3, c: e.o.surf === 'lava' ? ['#ff5a1f', '#ffc83a'] : ['#fff', '#bfeaff', this.th.hazard], life: 0.7 }); P(1, { v: 0, up: 0, ring: 0.8, c: ['#fff'], life: 0.7 }); break;
      case 'land': P(5, { v: 0.8, up: 0.6, g: 1, a: 0.6 }); break; case 'sink': P(1, { v: 0, up: 0, ring: 0.7, life: 0.5 }); break; case 'cannon': hit(e.o); P(24, { v: 1.8, up: 1, g: -0.2, s: 0.18, c: ['#ddd', '#99a', '#ffb03a'], life: 0.9, a: 0.7 }); this.shake = 0.35; break; case 'spring': hit(e.o); P(1, { v: 0, up: 0, ring: 0.7, life: 0.4 }); break; case 'pipeout': case 'looped': case 'boost': P(10, { c: ['#8ff0ff', '#fff'] }); break; default:
    }
  }
  celebrate(big) { const h = this.level.hole; this._part(h.x, h.y, 0.3, { n: big ? 200 : 70, v: 2.6, up: 5.5, g: 5, c: ['#ff4d5e', '#2f8fff', '#ffc21f', '#2fc46b', '#b05cff', '#fff'], s: 0.07, life: 1.7, star: 2 }); }
  poof(x, y, z) { this._part(x, y, z + 0.3, { n: 12, v: 0.8, up: 0.8, g: 0, s: 0.16, a: 0.6, life: 0.5 }); }
  _effects(x, dt) {
    this.parts = this.parts.filter((p) => (p.t += dt) < p.life);
    for (const p of this.parts) { const k = 1 - p.t / p.life; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vz -= p.g * dt; const [u, v] = this.at(p.x, p.y, max(p.z, GROUND)); x.globalAlpha = p.a * min(1, k * 2); if (p.ring) { x.strokeStyle = p.c; x.lineWidth = 0.06 * k; x.beginPath(); x.ellipse(u, v, p.ring * (1 - k * 0.8), p.ring * (1 - k * 0.8) * KY, 0, 0, TAU); x.stroke(); continue; } x.fillStyle = p.c; if (p.star === 1) { x.beginPath(); for (let i = 0; i < 10; i++) { const r = p.s * (i & 1 ? 0.45 : 1), q = p.r + p.t * 5 + (i * PI) / 5; x.lineTo(u + cos(q) * r, v + sin(q) * r); } x.fill(); } else if (p.star) { x.save(); x.translate(u, v); x.rotate(p.r + p.t * 6); x.fillRect(-p.s / 2, (-p.s / 2) * cos(p.t * 9 + p.r), p.s, p.s * abs(cos(p.t * 9 + p.r)) + 0.01); x.restore(); } else { x.beginPath(); x.arc(u, v, p.s * (0.4 + k * 0.6), 0, TAU); x.fill(); } } x.globalAlpha = 1;
  }
  _water(x, t) { const L = this.level; for (const q of L.cells) { if (!q || !q.surf.hazard) continue; const [a, b] = this.at(q.c + (this.turn ? 1 : 0), q.r, q.h), s = q.c * 1.7 + q.r * 2.3; x.lineWidth = 0.035; for (let k = 0; k < 2; k++) { const u = (t * 0.12 + s * 0.37 + k * 0.5) % 1, al = sin(u * PI) * (q.surf.id === 'lava' ? 0.75 : 0.6); x.strokeStyle = q.surf.id === 'lava' ? `rgba(255,214,70,${al})` : `rgba(255,255,255,${al})`; const y = b + (0.2 + k * 0.36 + sin(s + k) * 0.08) * KY, w = 0.14 + 0.06 * sin(s * 3 + k), c = a + 0.28 + 0.44 * abs(sin(s * 1.3 + k * 2)); x.beginPath(); x.moveTo(c - w, y); x.quadraticCurveTo(c - w / 2, y - 0.07, c, y); x.quadraticCurveTo(c + w / 2, y + 0.07, c + w, y); x.stroke(); } } }
  _weather(x, t) {
    const d = this.th.drift, C = { petals: '#ffc4dc', snow: '#ffffff', embers: '#ffb23a', fireflies: '#d8ff6a', sprinkles: '#ff8ac0', dust: '#cfd4ff', glitter: '#ffe27a' }[d]; if (!C) return; x.fillStyle = C; const n = d === 'snow' ? 70 : 32; for (let i = 0; i < n; i++) { const s = i * 12.9898, fr = (k) => ((sin(s * k) * 43758.5453) % 1 + 1) % 1, up = d === 'embers' || d === 'fireflies' ? -1 : 1, v = ((fr(1) + t * (0.02 + fr(2) * 0.04) * up) % 1 + 1) % 1, u = (fr(3) + sin(t * 0.4 + i) * 0.02 + t * 0.008) % 1; x.globalAlpha = d === 'fireflies' || d === 'glitter' ? 0.25 + 0.6 * abs(sin(t * 1.7 + i)) : 0.7; const X = this.x0 + u * this.sw, Y = this.y0 + v * this.sh, r = 0.025 + fr(4) * 0.03; x.beginPath(); x.ellipse(X, Y, r * (d === 'petals' ? 1.7 : 1), r, t + i, 0, TAU); x.fill(); } x.globalAlpha = 1;
  }

  /* ------------------------------------------------------------- cameras */

  shot(mode, a = {}) { const c = this.cam; if (c.mode !== mode || a.restart) c.t = 0; c.mode = mode; c.a = a; if (a.cut) c.snap = true; }
  orbit(dx, dy) { const c = this.cam; if (c.zoom > 1) { c.px += dx * 4 / c.zoom; c.py += dy * 4 / c.zoom; } }
  zoom(k) { this.cam.zoom = min(3, max(1, this.cam.zoom / k)); if (this.cam.zoom === 1) this.cam.px = this.cam.py = 0; }
  resetView() { Object.assign(this.cam, { zoom: 1, px: 0, py: 0 }); }
  _camera(dt) {
    const c = this.cam, a = c.a, L = this.level, mid = [this.U / 2, (this.V * KY) / 2 - 0.3]; c.t += dt; let [u, v] = mid, z = 1, k = 4;
    const on = (x, y, h, q) => { [u, v] = this.at(x, y, h); z = q; };
    switch (c.mode) {
      case 'follow': if (c.zoom > 1.01) { on(a.ball.x, a.ball.y, a.ball.z, c.zoom); u += c.px; v += c.py; } break;
      case 'hero': { const g = this.golfers[a.i]; if (g) { on(g.at.x, g.at.y, g.at.h + 0.7, min(3, 190 / this.S) + c.t * 0.03); k = 6; } break; }
      case 'cup': on(L.hole.x, L.hole.y, L.heightAt(L.hole.x, L.hole.y) ?? 0, min(2.4, 200 / this.S)); break;
      case 'fly': { const q = smooth(c.t / (a.T || 5)); on(L.hole.x + (L.tee.x - L.hole.x) * q, L.hole.y + (L.tee.y - L.hole.y) * q, 0.3, 1.9 - 0.3 * sin(q * PI)); k = 9; break; }
      case 'orbit': if (a.at) on(a.at.x, a.at.y, a.at.z || 0, 1.5 + sin(c.t * 0.3) * 0.15); break;
      case 'group': on(a.at.x, a.at.y, a.at.z + 1.15, max(1, min(1.6, this.w / this.S / ((a.w || 4) * 1.2)))); break;
      default: z = max(1, c.zoom); u += c.px; v += c.py;
    }
    const s = this.S * z, hw = this.w / 2 / s, hh = this.h / 2 / s; u = min(this.x0 + this.sw - hw, max(this.x0 + hw, u)); v = min(this.y0 + this.sh - hh, max(this.y0 + hh, v));
    if (c.snap) { c.u = u; c.v = v; c.s = s; c.snap = false; } else { c.u = damp(c.u, u, k, dt); c.v = damp(c.v, v, k, dt); c.s = damp(c.s, s, k, dt); }
  }

  frame(dt, t = this.time) {
    if (!this.level || !sheet?.map) return; this.time += dt; const x = this.x, c = this.cam, D = this.dpr; this._camera(dt);
    for (const [o, v] of this.fxHit) { if (v <= 0.02) this.fxHit.delete(o); else this.fxHit.set(o, v - dt * 3); }
    let su = 0, sv = 0; if (this.shake > 0) { this.shake -= dt; su = (Math.random() - 0.5) * this.shake * 14; sv = (Math.random() - 0.5) * this.shake * 14; }
    x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = this.th.g1; x.fillRect(0, 0, this.canvas.width, this.canvas.height); x.setTransform(c.s * D, 0, 0, c.s * D, (this.w / 2 - c.u * c.s + su) * D, (this.h / 2 - c.v * c.s + sv) * D); x.lineJoin = x.lineCap = 'round'; x.imageSmoothingQuality = 'high';
    x.drawImage(this.layer, this.x0, this.y0, this.sw, this.sh); this._water(x, t);
    const L = this.level, FLAT = { boost: 1, conveyor: 1, magnet: 1, spring: 1 }, list = [];
    L.objs.forEach((o, i) => { if (['tee', 'hole', 'wall', 'mound', 'ramp', 'deco'].includes(o.t)) return; const p = o.t === 'mover' ? moverPos(o, t) : [o.x, o.y]; list.push([FLAT[o.t] || (o.t === 'pipe' && o.skin === 'portal') ? -99 : this.uv(...p)[1], () => this._object(x, o, i, t)]); });
    list.push([this.uv(L.hole.x, L.hole.y)[1], () => this._flag(x, this.time)]);
    this.golfers.forEach((g, i) => { g.t += dt; const w = g.walk; if (w) { w.t += dt; const k = min(1, w.t / w.T); g.at.x = w.x0 + (w.x - w.x0) * k; g.at.y = w.y0 + (w.y - w.y0) * k; g.at.h = this.standAt(g.at.x, g.at.y); if (k >= 1) { g.walk = null; g.at = { x: w.x, y: w.y, yaw: w.yaw, h: w.h ?? this.standAt(w.x, w.y) }; this.play(i, 'idle'); w.ok(); } } if (g.on) list.push([this.uv(g.at.x, g.at.y)[1], () => this._golfer(x, g)]); if (g.ball && g.on) list.push([this.uv(g.ball.x, g.ball.y)[1] + 0.02, () => this._ball(x, g, i)]); });
    list.sort((a, b) => a[0] - b[0]); let aimed = false; for (const [v, f] of list) { if (!aimed && v > -90) { this._aim(x); aimed = true; } f(); } this._effects(x, dt); this._weather(x, this.time);
    if (this.th.night) { x.setTransform(D, 0, 0, D, 0, 0); const g = x.createRadialGradient(this.w / 2, this.h / 2, min(this.w, this.h) * 0.4, this.w / 2, this.h / 2, max(this.w, this.h) * 0.75); g.addColorStop(0, 'rgba(10,6,40,0)'); g.addColorStop(1, 'rgba(10,6,40,.6)'); x.fillStyle = g; x.fillRect(0, 0, this.w, this.h); }
  }
  dispose() { this.level = null; this.golfers = []; this.layer = null; }
}

/** Outline of a cell on the map. */
function outline(q) {
  const { c, r } = q; if (!q.shape) return [[c, r], [c + 1, r], [c + 1, r + 1], [c, r + 1]]; const [kind, k] = q.shape, cx = c + (k === 1 || k === 2 ? 1 : 0), cy = r + (k >= 2 ? 1 : 0), sx = cx > c ? -1 : 1, sy = cy > r ? -1 : 1; if (kind === 'tri') return [[cx, cy], [cx + sx, cy], [cx, cy + sy]]; const p = [[cx, cy]]; for (let i = 0; i <= 10; i++) p.push([cx + sx * cos((i / 20) * PI), cy + sy * sin((i / 20) * PI)]); return p;
}
function round2(x, a, b, w, h, r) { x.beginPath(); x.roundRect(a, b, w, h, r); }

const ballCache = new Map();
/** The ball seen while it rolls: 12 pictures, rolling upwards. */
function ballFrames(id, color) {
  const key = id + color; if (ballCache.has(key)) return ballCache.get(key); const W = 128, H = 64, src = drawBall(id, color, W).getContext('2d').getImageData(0, 0, W, H).data, N = 44, out = [];
  for (let f = 0; f < 12; f++) { const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), im = g.createImageData(N, N), a = (f / 12) * TAU, ca = cos(a), sa = sin(a); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = ((i + 0.5) / N) * 2 - 1, y = 1 - ((j + 0.5) / N) * 2, d = x * x + y * y; if (d > 1) continue; const z = Math.sqrt(1 - d), Y = y * ca - z * sa, Z = y * sa + z * ca, u = (Math.atan2(x, Z) / TAU + 0.75) % 1, v = Math.acos(max(-1, min(1, Y))) / PI, p = (min(H - 1, floor(v * H)) * W + floor(u * W)) * 4, q = (j * N + i) * 4; im.data[q] = src[p]; im.data[q + 1] = src[p + 1]; im.data[q + 2] = src[p + 2]; im.data[q + 3] = d > 0.93 ? 160 : 255; } g.putImageData(im, 0, 0); out.push(c); }
  ballCache.set(key, out); return out;
}

/** A sprite on a canvas of its own, for buttons and the help. */
export function spritePicture(name, size = 72) {
  const c = document.createElement('canvas'); c.width = c.height = size * 2; c.className = 'sprite'; Promise.resolve(loadSprites()).then(() => { const m = sheet.map[name]; if (!m) return; const k = Math.min((size * 2 - 4) / m[2], (size * 2 - 4) / m[3], 2.2), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(sheet.img, m[0], m[1], m[2], m[3], size - (m[2] * k) / 2, size - (m[3] * k) / 2, m[2] * k, m[3] * k); }); return c;
}
