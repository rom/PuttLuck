// Sculpting with signed distance fields. A part is a list of simple shapes
// that melt into each other; mesh() turns it into a smooth triangle mesh with
// exact normals, colours, ambient occlusion and bone weights. All characters
// and figures on the courses are made this way, when the game loads.

const { sqrt, abs, min, max, sin, cos, floor, exp } = Math;
const hypot = (a, b, c = 0) => sqrt(a * a + b * b + c * c); // Math.hypot is many times slower
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

/* ---------------------------------------------------------------- shapes */

export const ball = (x, y, z, r) => (px, py, pz) => hypot(px - x, py - y, pz - z) - r;

/** Ellipsoid with radii a, b, c; rotation rx, ry, rz optional. */
export function egg(x, y, z, a, b, c, rot) {
  const m = min(a, b, c), f = (px, py, pz) => {
    const k0 = hypot(px / a, py / b, pz / c), k1 = hypot(px / (a * a), py / (b * b), pz / (c * c));
    return k1 < 1e-9 ? -m : (k0 * (k0 - 1)) / k1;
  };
  return place(f, x, y, z, rot);
}

/** Round cone from a (radius r1) to b (radius r2). */
export function limb(ax, ay, az, bx, by, bz, r1, r2 = r1) {
  const dx = bx - ax, dy = by - ay, dz = bz - az, L = dx * dx + dy * dy + dz * dz || 1e-9, len = sqrt(L), slope = (r1 - r2) / len;
  const co = sqrt(max(0.01, 1 - slope * slope));
  return (px, py, pz) => {
    const x = px - ax, y = py - ay, z = pz - az, t = (x * dx + y * dy + z * dz) / len;
    const q = sqrt(max(0, x * x + y * y + z * z - t * t));
    const k = clamp((t + (q * slope) / co) / len, 0, 1);
    return hypot(t - k * len, q) - (r1 + (r2 - r1) * k);
  };
}

/** Chain of round cones through points [x, y, z, r]. */
export function tube(points) {
  const segs = [];
  for (let i = 0; i + 1 < points.length; i++) { const a = points[i], b = points[i + 1]; segs.push(limb(a[0], a[1], a[2], b[0], b[1], b[2], a[3], b[3])); }
  // far away, the distance to a ball around the whole chain is good enough
  const c = [0, 1, 2].map((k) => (min(...points.map((p) => p[k])) + max(...points.map((p) => p[k]))) / 2);
  const R = max(...points.map((p) => hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) + p[3])) + 0.02;
  return (x, y, z) => {
    const far = hypot(x - c[0], y - c[1], z - c[2]) - R;
    if (far > 0.08) return far;
    let d = 1e9; for (const s of segs) d = min(d, s(x, y, z)); return d;
  };
}

/** Smooth curve through control points for tube(): Catmull-Rom with n steps per span. */
export function curve(pts, n = 4) {
  const out = [], P = (i) => pts[clamp(i, 0, pts.length - 1)];
  for (let i = 0; i + 1 < pts.length; i++) {
    for (let s = 0; s < n; s++) {
      const t = s / n, a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2);
      out.push(b.map((_, k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t)));
    }
  }
  out.push(pts[pts.length - 1].slice());
  return tube(out);
}

/** Box with half sizes a, b, c and rounded edges r. */
export function box(x, y, z, a, b, c, r = 0.02, rot) {
  return place((px, py, pz) => {
    const qx = abs(px) - a + r, qy = abs(py) - b + r, qz = abs(pz) - c + r;
    return hypot(max(qx, 0), max(qy, 0), max(qz, 0)) + min(max(qx, qy, qz), 0) - r;
  }, x, y, z, rot);
}

/** Cylinder (or cone: r1 at the bottom, r2 at the top) along y, half height h. */
export function can(x, y, z, r1, h, r2 = r1, e = 0.01, rot) {
  return place((px, py, pz) => {
    const q = hypot(px, pz), k = clamp((py + h) / (2 * h), 0, 1), R = r1 + (r2 - r1) * k;
    const co = (2 * h) / hypot(2 * h, r1 - r2);
    const a = (q - R) * co + e, b = abs(py) - h + e;
    return min(max(a, b), 0) + hypot(max(a, 0), max(b, 0)) - e;
  }, x, y, z, rot);
}

/** Ring around the y axis; sx/sz stretch it. */
export function ring(x, y, z, R, r, rot, sx = 1, sz = 1) {
  return place((px, py, pz) => hypot(hypot(px / sx, pz / sz) - R, py) - r, x, y, z, rot);
}

export function place(f, x, y, z, rot) {
  if (!rot) return (px, py, pz) => f(px - x, py - y, pz - z);
  const [a, b, c] = rot, ca = cos(-a), sa = sin(-a), cb = cos(-b), sb = sin(-b), cc = cos(-c), sc = sin(-c);
  return (px, py, pz) => {
    let X = px - x, Y = py - y, Z = pz - z, t;
    t = X * cc - Y * sc; Y = X * sc + Y * cc; X = t;
    t = X * cb + Z * sb; Z = -X * sb + Z * cb; X = t;
    t = Y * ca - Z * sa; Z = Y * sa + Z * ca; Y = t;
    return f(X, Y, Z);
  };
}
/** Hollow shell of thickness t. */
export const shell = (f, t) => { t = max(t, thin); return (x, y, z) => abs(f(x, y, z)) - t; };
let thin = 0.0105;
/** Coarser meshes need thicker cloth, or it gets holes. */
export const setGrain = (quality) => { thin = 0.0122 / quality; };
/** Only the part of f where g is inside / outside. */
export const and = (f, g) => (x, y, z) => max(f(x, y, z), g(x, y, z));
export const cut = (f, g) => (x, y, z) => max(f(x, y, z), -g(x, y, z));
/** Half space: everything on the side of the normal is removed. */
export const plane = (nx, ny, nz, d) => { const l = hypot(nx, ny, nz); return (x, y, z) => (x * nx + y * ny + z * nz) / l - d; };
/** Roughens a surface. fn returns the offset. */
export const bump = (f, fn) => (x, y, z) => { const d = f(x, y, z); return d > 0.12 ? d - 0.03 : d + fn(x, y, z); };

/* ------------------------------------------------------------------ part */

/**
 * A part: shapes joined with smooth unions.
 *   add(f, { bone, k, col })  k = how softly it melts into what is there
 *   sub(f, { k })             carves
 */
export class Part {
  constructor(mat) { this.mat = mat; this.prims = []; this.cell = 0.016; }

  add(f, { bone, k = 0.02, col = null } = {}) { this.prims.push({ f, k, bone: bone ?? this.bone ?? 'head', col, sub: false }); return this; }
  sub(f, { k = 0.01 } = {}) { this.prims.push({ f, k, sub: true }); return this; }
  /** Adds a shape and its mirror image, with L and R bones. */
  both(make, { bone, ...o } = {}) {
    for (const s of [1, -1]) this.add(make(s), { ...o, bone: bone && bone.replace(/\*/, s > 0 ? 'L' : 'R') });
    return this;
  }

  sdf(x, y, z, list = this.prims) {
    let d = 1e3;
    for (const p of list) {
      const e = p.f(x, y, z);
      if (p.sub) { const h = clamp(0.5 - (0.5 * (d + e)) / p.k, 0, 1); d = d + (-e - d) * h + p.k * h * (1 - h); } else {
        const h = clamp(0.5 + (0.5 * (e - d)) / p.k, 0, 1);
        d = e + (d - e) * h - p.k * h * (1 - h);
      }
    }
    return d;
  }
}

/**
 * Surface nets over the cells that contain the surface. bounds = [x0, y0, z0,
 * x1, y1, z1]. others: parts that throw ambient occlusion.
 */
export function mesh(part, bounds, bones, others = [part]) {
  const s = part.cell, B = 8, S = s * B, rad = S * 0.87;
  const [x0, y0, z0, x1, y1, z1] = bounds;
  const n = [Math.ceil((x1 - x0) / S), Math.ceil((y1 - y0) / S), Math.ceil((z1 - z0) / S)];
  const pos = [], cells = new Map(), quads = [], val = new Float32Array(9 * 9 * 9);
  const lists = [];
  const key = (i, j, k) => i + j * 2048 + k * 4194304;
  // coarse to fine: big boxes first, then blocks of 8 x 8 x 8 cells
  const blocks = [], split = (i, j, k, size, prims) => {
    if (i >= n[0] || j >= n[1] || k >= n[2]) return;
    const w = S * size, r = w * 0.87, cx = x0 + (i + size / 2) * S, cy = y0 + (j + size / 2) * S, cz = z0 + (k + size / 2) * S;
    let D = 1e3;
    const ds = prims.map((p) => { const d = p.f(cx, cy, cz); if (!p.sub) D = min(D, d); return d; });
    if (D > r * 1.25 + 0.03) return;
    const list = prims.filter((p, q) => (p.sub ? ds[q] < r * 1.3 + p.k * 2 : ds[q] < D + 2 * r * 1.1 + p.k * 2));
    if (size === 1) { blocks.push([i, j, k, list]); return; }
    const h = size / 2;
    for (let q = 0; q < 8; q++) split(i + (q & 1) * h, j + ((q >> 1) & 1) * h, k + (q >> 2) * h, h, list);
  };
  for (let k = 0; k < n[2]; k += 8) for (let j = 0; j < n[1]; j += 8) for (let i = 0; i < n[0]; i += 8) split(i, j, k, 8, part.prims);
  for (const [bi, bj, bk, list] of blocks) {
    let lo = 0, hi = 0;
    for (let k = 0, q = 0; k < 9; k++) for (let j = 0; j < 9; j++) for (let i = 0; i < 9; i++, q++) {
      const v = part.sdf(x0 + (bi * B + i) * s, y0 + (bj * B + j) * s, z0 + (bk * B + k) * s, list);
      val[q] = v; if (v < 0) lo++; else hi++;
    }
    if (!lo || !hi) continue;
    for (let k = 0; k < 8; k++) for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
      const q = i + j * 9 + k * 81;
      const c = [val[q], val[q + 1], val[q + 9], val[q + 10], val[q + 81], val[q + 82], val[q + 90], val[q + 91]];
      let m = 0;
      for (let e = 0; e < 8; e++) if (c[e] < 0) m |= 1 << e;
      if (m === 0 || m === 255) continue;
      let vx = 0, vy = 0, vz = 0, cnt = 0;
      for (const [a, b] of EDGES) {
        if ((c[a] < 0) === (c[b] < 0)) continue;
        const t = c[a] / (c[a] - c[b]);
        vx += (a & 1) + ((b & 1) - (a & 1)) * t; vy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; vz += (a >> 2) + ((b >> 2) - (a >> 2)) * t; cnt++;
      }
      const I = bi * B + i, J = bj * B + j, K = bk * B + k;
      cells.set(key(I + 1, J + 1, K + 1), pos.length / 3);
      pos.push(x0 + (I + vx / cnt) * s, y0 + (J + vy / cnt) * s, z0 + (K + vz / cnt) * s);
      lists.push(list);
      const s0 = c[0] < 0;
      if (s0 !== c[1] < 0) quads.push([I + 1, J + 1, K + 1, 0, s0]);
      if (s0 !== c[2] < 0) quads.push([I + 1, J + 1, K + 1, 1, s0]);
      if (s0 !== c[4] < 0) quads.push([I + 1, J + 1, K + 1, 2, s0]);
    }
  }
  const index = [];
  for (const [i, j, k, ax, neg] of quads) {
    const d1 = ax === 0 ? [0, 1, 0] : ax === 1 ? [0, 0, 1] : [1, 0, 0], d2 = ax === 0 ? [0, 0, 1] : ax === 1 ? [1, 0, 0] : [0, 1, 0];
    const a = cells.get(key(i, j, k)), b = cells.get(key(i - d1[0], j - d1[1], k - d1[2]));
    const c = cells.get(key(i - d1[0] - d2[0], j - d1[1] - d2[1], k - d1[2] - d2[2])), d = cells.get(key(i - d2[0], j - d2[1], k - d2[2]));
    if (a === undefined || b === undefined || c === undefined || d === undefined) continue;
    if (neg) index.push(a, b, c, a, c, d); else index.push(a, c, b, a, d, c);
  }
  const N = pos.length / 3, normal = new Float32Array(N * 3), color = new Float32Array(N * 3), ao = new Float32Array(N);
  const skinIndex = new Uint8Array(N * 4), skinWeight = new Float32Array(N * 4), position = new Float32Array(pos);
  const base = part.mat.color, h = s * 0.5;
  // shapes of the other parts near each region, for occlusion
  const occ = new Map(), OC = 0.16;
  const near = (x, y, z) => {
    const k = key(floor(x / OC) + 512, floor(y / OC) + 512, floor(z / OC) + 512);
    let l = occ.get(k);
    if (!l) {
      const ax = (floor(x / OC) + 0.5) * OC, ay = (floor(y / OC) + 0.5) * OC, az = (floor(z / OC) + 0.5) * OC;
      l = others.flatMap((p) => p.prims.filter((q) => !q.sub && q.f(ax, ay, az) < OC * 0.87 + 0.12).map((q) => q.f));
      occ.set(k, l);
    }
    return l;
  };
  for (let v = 0; v < N; v++) {
    const list = lists[v];
    let x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    let nx, ny, nz;
    for (let pass = 0; pass < 2; pass++) {
      const a = part.sdf(x + h, y - h, z - h, list), b = part.sdf(x - h, y - h, z + h, list), c = part.sdf(x - h, y + h, z - h, list), d = part.sdf(x + h, y + h, z + h, list);
      nx = a - b - c + d; ny = -a - b + c + d; nz = -a + b - c + d;
      const l = hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      if (!pass) { const e = clamp((a + b + c + d) / 4, -s, s); x -= nx * e * 0.8; y -= ny * e * 0.8; z -= nz * e * 0.8; }
    }
    position[v * 3] = x; position[v * 3 + 1] = y; position[v * 3 + 2] = z;
    normal[v * 3] = nx; normal[v * 3 + 1] = ny; normal[v * 3 + 2] = nz;
    // weights and colour from the nearest shapes
    let dm = 1e3;
    const ds = list.map((p) => { if (p.sub) return 1e3; const d = p.f(x, y, z); dm = min(dm, d); return d; });
    const w = new Map(); let cr = 0, cg = 0, cb = 0, cw = 0;
    list.forEach((p, i) => {
      if (p.sub) return;
      const e = ds[i] - dm, a = exp(-e / 0.022), q = exp(-e / 0.004);
      if (a > 0.01) w.set(p.bone, (w.get(p.bone) || 0) + a);
      const col = p.col || base;
      cr += col[0] * q; cg += col[1] * q; cb += col[2] * q; cw += q;
    });
    color[v * 3] = cr / cw; color[v * 3 + 1] = cg / cw; color[v * 3 + 2] = cb / cw;
    const top = [...w].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = top.reduce((a, b) => a + b[1], 0);
    top.forEach(([bone, a], i) => { skinIndex[v * 4 + i] = bones.get(bone) ?? 0; skinWeight[v * 4 + i] = a / sum; });
    let o = 0;
    const lst = near(x + nx * 0.05, y + ny * 0.05, z + nz * 0.05);
    for (const [r, g] of [[0.03, 0.5], [0.09, 0.5]]) {
      let d = r;
      for (const f of lst) d = min(d, f(x + nx * r, y + ny * r, z + nz * r));
      o += g * clamp(1 - d / r, 0, 1);
    }
    ao[v] = 1 - 0.75 * clamp(o, 0, 1);
  }
  return { position, normal, color, ao, skinIndex, skinWeight, index: N > 65535 ? new Uint32Array(index) : new Uint16Array(index) };
}
const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];

export const noise = (x, y, z) => sin(x * 1.7 + sin(y * 2.3 + z)) * 0.5 + sin(y * 1.9 + sin(z * 2.7 + x * 1.3)) * 0.5;
