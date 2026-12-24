// Builds the course itself from a Level: floors, hills, borders, the cup.

import * as T from '../../vendor/three.bundle.js';
import { HOLE_R, WALL_H } from '../core/level.js';
import { surface } from './surface.js';

const { sin, cos, PI, max, min, hypot } = Math;
export const GROUND = -0.16; // where the meadow is

/** Collects triangles. */
class Tri {
  constructor() { this.p = []; this.i = []; }
  v(x, y, z) { this.p.push(x, y, z); return this.p.length / 3 - 1; }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  /** Rows x cols grid of points from fn(u, v) → [x, y, z]. */
  grid(n, m, fn) {
    const base = this.p.length / 3;
    for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) this.v(...fn(i / n, j / m));
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = base + j * (n + 1) + i; this.quad(a, a + n + 1, a + n + 2, a + 1); }
  }
  geometry() {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3)); g.setIndex(this.i); g.computeVertexNormals();
    return g;
  }
}

/** Floor height without ramps, which are things of their own. */
export function floorHeight(level, cell, x, y) {
  let h = level.cellHeight(cell, x, y);
  for (const m of level.mounds) { const q = 1 - ((x - m.x) ** 2 + (y - m.y) ** 2) / (m.r * m.r); if (q > 0) h += m.up * q * q; }
  return h;
}

export function buildCourse(level, th, { holeScale = 1, detail = 1 } = {}) {
  const g = new T.Group(), holes = Array.from({ length: 8 }, () => new T.Vector4(0, 0, 0, 0));
  const R = HOLE_R * holeScale; let hn = 0;
  const cutHole = (x, y, r) => { if (hn < 8) holes[hn++].set(x, y, r, 0); };
  cutHole(level.hole.x, level.hole.y, R);
  for (const o of level.objs) if (o.t === 'pipe' && !o.skin) cutHole(o.x, o.y, 0.24); else if (o.t === 'popper') cutHole(o.x, o.y, o.r + 0.03);
  const floors = new Map(), at = (id) => { if (!floors.has(id)) floors.set(id, new Tri()); return floors.get(id); };
  const hilly = (c, r) => level.mounds.some((m) => hypot(m.x - c - 0.5, m.y - r - 0.5) < m.r + 0.75);
  for (const cell of level.cells) {
    if (!cell || cell.open) continue;
    const { c, r } = cell, t = at(cell.surf.id), n = hilly(c, r) ? 8 * detail : cell.shape ? 4 : 1, sunk = cell.surf.hazard ? -0.07 : 0;
    const P = (x, y) => [x, floorHeight(level, cell, x, y) + sunk, y];
    if (!cell.shape) t.grid(n, n, (u, v) => P(c + u, r + v));
    else {
      const [kind, k] = cell.shape, fx = k === 1 || k === 2, fy = k >= 2, flip = fx !== fy;
      const place = (u, v) => P(c + (fx ? 1 - u : u), r + (fy ? 1 - v : v));
      const m = max(4, n);
      t.grid(m, m, (u, v) => { if (flip) u = 1 - u; const [a, b] = kind === 'tri' ? [u * v, (1 - u) * v] : [cos((1 - u) * PI / 2) * v, sin((1 - u) * PI / 2) * v]; return place(kind === 'tri' ? a : a, kind === 'tri' ? b : b); });
      t.fix = true;
    }
  }
  const mats = {};
  for (const [id, t] of floors) {
    const opt = { green: { a: th.turf[0], b: th.turf[1] }, rough: { a: th.rough }, goo: { a: '#d81f7a', b: '#ff7ec0' }, water: { a: th.hazard }, lava: {} }[id] || {};
    const kind = { green: 'green', rough: 'rough', sand: 'sand', ice: 'ice', wood: 'wood', goo: 'goo', water: 'water', lava: 'lava' }[id];
    const m = new T.Mesh(upwards(t.geometry()), (mats[id] = surface(kind, { ...opt, holes })));
    m.receiveShadow = true; g.add(m);
  }

  // cliffs between cells of different height, and the sides
  const side = new Tri(), low = GROUND - 0.5;
  for (const s of level.segs) {
    if (s.kind !== 'cliff' || s.ref) continue;
    const h = (x, y, top) => { const e = 0.02, v = [[e, e], [-e, e], [e, -e], [-e, -e]].map(([a, b]) => { const c = level.cellAt(x + a, y + b); return c && !c.open ? level.cellHeight(c, x, y) : null; }).filter((q) => q !== null); return top ? max(...v) : min(...v); };
    const mx = (s.x1 + s.x2) / 2, my = (s.y1 + s.y2) / 2, k = 0.98, p = [[mx + (s.x1 - mx) * k, my + (s.y1 - my) * k], [mx + (s.x2 - mx) * k, my + (s.y2 - my) * k]];
    const [a, b] = p.map(([x, y]) => [h(x, y, true), h(x, y, false)]);
    const q = [side.v(s.x1, a[0], s.y1), side.v(s.x2, b[0], s.y2), side.v(s.x2, b[1], s.y2), side.v(s.x1, a[1], s.y1)]; side.quad(...q); side.quad(q[3], q[2], q[1], q[0]);
  }
  if (side.i.length) { const m = new T.Mesh(side.geometry(), surface('side', { a: th.side })); m.receiveShadow = m.castShadow = true; g.add(m); }

  // open edges (gaps to jump over) get a face too
  const edge = new Tri();
  for (const cell of level.cells) {
    if (!cell || cell.open || cell.shape) continue;
    const { c, r } = cell;
    for (const [x1, y1, x2, y2, dx, dy] of [[c, r, c + 1, r, 0, -1], [c + 1, r, c + 1, r + 1, 1, 0], [c + 1, r + 1, c, r + 1, 0, 1], [c, r + 1, c, r, -1, 0]]) {
      if (!level.cell(c + dx, r + dy)?.open) continue;
      const q = [edge.v(x1, level.cellHeight(cell, x1, y1), y1), edge.v(x2, level.cellHeight(cell, x2, y2), y2), edge.v(x2, low, y2), edge.v(x1, low, y1)]; edge.quad(...q); edge.quad(q[3], q[2], q[1], q[0]);
    }
  }
  if (edge.i.length) g.add(new T.Mesh(edge.geometry(), surface('side', { a: th.side })));

  g.add(borders(level, th));
  g.add(cup(level, th, R));
  g.userData.holes = holes;
  return g;
}

/** Makes sure that all floor triangles look up. */
function upwards(geo) {
  const p = geo.attributes.position, ix = geo.index.array;
  for (let i = 0; i < ix.length; i += 3) {
    const [a, b, c] = [ix[i], ix[i + 1], ix[i + 2]], ux = p.getX(b) - p.getX(a), uz = p.getZ(b) - p.getZ(a), vx = p.getX(c) - p.getX(a), vz = p.getZ(c) - p.getZ(a);
    if (uz * vx - ux * vz < 0) { ix[i + 1] = c; ix[i + 2] = b; }
  }
  geo.computeVertexNormals();
  return geo;
}

function chains(level) {
  // every piece with the outside on its left
  const key = (x, y, h) => `${Math.round(x * 1000)},${Math.round(y * 1000)},${Math.round(h * 50)}`;
  const list = level.borders.map((b) => {
    const dx = b.x2 - b.x1, dy = b.y2 - b.y1, l = hypot(dx, dy) || 1, mx = (b.x1 + b.x2) / 2, my = (b.y1 + b.y2) / 2;
    const f = level.floor(mx + (dy / l) * 0.04, my - (dx / l) * 0.04, {});
    return f ? { x1: b.x2, y1: b.y2, h1: b.h2, x2: b.x1, y2: b.y1, h2: b.h1 } : b;
  });
  const start = new Map(); list.forEach((b) => { const k = key(b.x1, b.y1, b.h1); if (!start.has(k)) start.set(k, []); start.get(k).push(b); });
  const ends = new Set(list.map((b) => key(b.x2, b.y2, b.h2))), used = new Set(), out = [];
  const run = (b) => {
    const pts = [[b.x1, b.y1, b.h1]];
    while (b && !used.has(b)) { used.add(b); pts.push([b.x2, b.y2, b.h2]); b = (start.get(key(b.x2, b.y2, b.h2)) || []).find((q) => !used.has(q)); }
    const a = pts[0], z = pts[pts.length - 1], closed = pts.length > 3 && key(...a) === key(...z);
    if (closed) pts.pop();
    out.push({ pts, closed });
  };
  for (const b of list) if (!ends.has(key(b.x1, b.y1, b.h1))) run(b);
  for (const b of list) if (!used.has(b)) run(b);
  return out;
}

const W = 0.17;
function borders(level, th) {
  const g = new T.Group(), B = th.border, t = new Tri(), trim = new Tri(), bulbs = [];
  // profile: distance outwards, height above the floor
  const H = WALL_H, low = GROUND - 0.5, prof = [[0, -0.02], [0, H - 0.05], [0.015, H - 0.015], [0.05, H], [W - 0.05, H], [W - 0.012, H - 0.015], [W, H - 0.05], [W, 'low']];
  const strip = [[-0.004, 0.09], [-0.004, 0.125]];
  for (const { pts: raw, closed } of chains(level)) {
    // drop points on straight lines, but keep pieces short enough for slopes
    const n0 = raw.length, pts = raw.filter((p, i) => {
      if (!closed && (i === 0 || i === n0 - 1)) return true;
      const a = raw[(i + n0 - 1) % n0], b = raw[(i + 1) % n0], u = [p[0] - a[0], p[1] - a[1]], v = [b[0] - p[0], b[1] - p[1]];
      return Math.abs(u[0] * v[1] - u[1] * v[0]) > 1e-4 || Math.abs((p[2] - a[2]) / (hypot(...u) || 1) - (b[2] - p[2]) / (hypot(...v) || 1)) > 1e-3;
    });
    const n = pts.length, row = (tri, P, dy = 0) => {
      const rows = pts.map((p, i) => {
        const a = closed || i > 0 ? pts[(i + n - 1) % n] : null, b = closed || i < n - 1 ? pts[(i + 1) % n] : null;
        const nr = (q, r) => { const l = hypot(r[0] - q[0], r[1] - q[1]) || 1; return [(r[1] - q[1]) / l, -(r[0] - q[0]) / l]; };
        const u = a ? nr(a, p) : nr(p, b), v = b ? nr(p, b) : u, k = max(0.35, 1 + u[0] * v[0] + u[1] * v[1]), mx = (u[0] + v[0]) / k, my = (u[1] + v[1]) / k;
        return P.map(([d, h]) => tri.v(p[0] + mx * d, h === 'low' ? low : p[2] + h + dy, p[1] + my * d));
      });
      for (let i = 0; i < (closed ? n : n - 1); i++) { const a = rows[i], b = rows[(i + 1) % n]; for (let k = 0; k < P.length - 1; k++) tri.quad(a[k], b[k], b[k + 1], a[k + 1]); }
      return rows;
    };
    const rows = row(t, prof);
    if (!closed) for (const [r, f] of [[rows[0], 1], [rows[n - 1], 0]]) for (let k = 1; k < prof.length - 1; k++) t.i.push(...(f ? [r[0], r[k], r[k + 1]] : [r[0], r[k + 1], r[k]]));
    if (B.kind === 'metal' || B.kind === 'neon') row(trim, strip);
    if (B.kind === 'neon') for (let i = 0; i < (closed ? n : n - 1); i++) { const a = pts[i], b = pts[(i + 1) % n], l = hypot(b[0] - a[0], b[1] - a[1]), m = max(1, Math.round(l / 0.34)), nx = (b[1] - a[1]) / (l || 1), ny = -(b[0] - a[0]) / (l || 1); if (l > 0.3) for (let k = 0; k < m; k++) { const q = (k + 0.5) / m; bulbs.push([a[0] + (b[0] - a[0]) * q + nx * W / 2, a[2] + (b[2] - a[2]) * q + H + 0.015, a[1] + (b[1] - a[1]) * q + ny * W / 2]); } }
  }
  const kind = { stone: 'stone', planks: 'planks', candy: 'candy', ice: 'iceblocks', bone: 'bone', metal: 'metal', neon: 'neon' }[B.kind];
  // crisp edges: no smoothing between faces, except along the round top
  const geo = t.geometry().toNonIndexed(); geo.computeVertexNormals();
  const m = new T.Mesh(geo, surface(kind, { a: B.color, b: B.c2, side: T.DoubleSide })); m.castShadow = m.receiveShadow = true; g.add(m);
  if (trim.i.length) g.add(new T.Mesh(trim.geometry(), new T.MeshStandardMaterial({ color: '#000', emissive: B.c2, emissiveIntensity: 1.8, side: T.DoubleSide })));
  if (bulbs.length) {
    const im = new T.InstancedMesh(new T.SphereGeometry(0.034, 12, 8), new T.MeshStandardMaterial({ color: '#fff', roughness: 0.2, emissive: '#ffffff', emissiveIntensity: 1 }), bulbs.length), M = new T.Matrix4();
    bulbs.forEach((b, i) => { im.setMatrixAt(i, M.makeTranslation(...b)); im.setColorAt(i, new T.Color('#fff')); });
    im.material.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= diffuseColor.rgb;'); };
    g.add(im); g.userData.bulbs = im;
  }
  return g;
}

/** The hole with its cup, white rim and flag. */
function cup(level, th, R) {
  const g = new T.Group(), { x, y } = level.hole, h = level.heightAt(x, y) ?? 0;
  g.position.set(x, h, y);
  const wall = new T.Mesh(new T.CylinderGeometry(R, R, 0.34, 40, 1, true).translate(0, -0.17, 0), new T.MeshStandardMaterial({ color: '#f4f4ee', roughness: 0.6, side: T.BackSide }));
  const floor = new T.Mesh(new T.CircleGeometry(R, 32).rotateX(-PI / 2).translate(0, -0.33, 0), new T.MeshStandardMaterial({ color: '#2a2a2a', roughness: 1 }));
  const rim = new T.Mesh(new T.RingGeometry(R - 0.004, R + 0.022, 48).rotateX(-PI / 2).translate(0, 0.004, 0), new T.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 }));
  wall.receiveShadow = floor.receiveShadow = rim.receiveShadow = true;
  g.add(wall, floor, rim);
  const flag = new T.Group(), pole = new T.Mesh(new T.CylinderGeometry(0.016, 0.018, 1.75, 12).translate(0, 0.6, 0), new T.MeshStandardMaterial({ color: '#ffffff', roughness: 0.35 }));
  const cloth = new T.PlaneGeometry(0.62, 0.38, 18, 8).translate(0.33, 1.25, 0);
  const mat = new T.MeshStandardMaterial({ color: th.accent, roughness: 0.7, side: T.DoubleSide });
  const c = new T.Mesh(cloth, mat), ball = new T.Mesh(new T.SphereGeometry(0.034, 16, 12).translate(0, 1.5, 0), new T.MeshStandardMaterial({ color: '#ffd23f', metalness: 0.9, roughness: 0.2 }));
  pole.castShadow = c.castShadow = true;
  flag.add(pole, c, ball); g.add(flag);
  const rest = cloth.attributes.position.array.slice();
  g.userData.flag = flag; flag.userData.c = c; flag.userData.up = 0;
  g.userData.wave = (t) => {
    const p = cloth.attributes.position;
    for (let i = 0; i < p.count; i++) { const X = rest[i * 3], k = (X - 0.02) / 0.62, top = rest[i * 3 + 1]; p.setXYZ(i, X - k * 0.03, 1.25 + (top - 1.25) * (1 - k * 0.55) + sin(t * 3 + k * 4) * 0.025 * k, sin(t * 6 - k * 6.5) * 0.06 * k); }
    p.needsUpdate = true; cloth.computeVertexNormals();
  };
  g.name = 'cup';
  return g;
}
