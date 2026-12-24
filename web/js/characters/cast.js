// The eight golfers: names, stories and how they are sculpted.
// Coordinates are those of rig.js: y up, facing +z, their left is +x.

import * as T from '../../vendor/three.bundle.js';
import { and, ball, box, bump, can, curve, cut, egg, limb, noise, plane, ring, shell, tube } from './sdf.js';
import { sculptMaterial, rgb } from './material.js';
import { N_ } from '../i18n.js';

const D = Math.SQRT1_2, { sin, cos, PI, abs } = Math;
const C = rgb;

/* ----------------------------------------------------------- common parts */

/** A cartoon hand, half closed around a grip. */
function hand(p, J, s, { size = 1, col } = {}) {
  const k = s === 'L' ? 1 : -1, W = J[`hand${s}`], q = size;
  const P = (d, n, z) => [W[0] + (k * d * D - k * n * D) * q, W[1] + (-d * D - n * D) * q, z * q];
  const o = { bone: `hand${s}`, k: 0.012, col };
  p.add(limb(...P(-0.012, 0, 0), ...P(0.03, 0.002, 0), 0.03 * q, 0.036 * q), { ...o, k: 0.02 });
  p.add(egg(...P(0.034, 0.003, 0), 0.036 * q, 0.03 * q, 0.043 * q, [0, 0, k * -PI / 4]), o);
  for (const z of [-0.03, 0, 0.03]) p.add(tube([[...P(0.058, 0.0, z), 0.0175 * q], [...P(0.093, 0.014, z * 1.02), 0.0165 * q], [...P(0.096, 0.046, z), 0.0155 * q], [...P(0.07, 0.064, z * 0.95), 0.014 * q]]), { ...o, k: 0.006 });
  p.add(tube([[...P(0.012, 0.004, 0.03), 0.02 * q], [...P(0.038, 0.022, 0.057), 0.0175 * q], [...P(0.06, 0.05, 0.05), 0.0155 * q]]), { ...o, k: 0.01 });
}

function arms(p, J, r1, r2, to = 1, o = {}) {
  for (const s of ['L', 'R']) {
    const a = J[`arm${s}`], b = J[`fore${s}`], c = J[`hand${s}`], m = b.map((v, i) => v + (c[i] - v) * to);
    p.add(limb(...a, ...b, r1, (r1 + r2) / 2), { bone: `arm${s}`, k: 0.05, ...o });
    if (to > 0) p.add(limb(...b, ...m, (r1 + r2) / 2, r2), { bone: `fore${s}`, k: 0.02, ...o });
  }
}
function cuffs(p, J, r, h, at = 0.92, o = {}) {
  for (const s of ['L', 'R']) { const b = J[`fore${s}`], c = J[`hand${s}`], k = s === 'L' ? 1 : -1; p.add(can(b[0] + (c[0] - b[0]) * at, b[1] + (c[1] - b[1]) * at, 0, r, h, r, 0.008, [0, 0, k * PI / 4]), { bone: `fore${s}`, k: 0.006, ...o }); }
}
function legs(p, J, r1, r2, to = 1, o = {}) {
  for (const s of ['L', 'R']) {
    const a = J[`leg${s}`], b = J[`shin${s}`], c = J[`foot${s}`], m = b.map((v, i) => v + (c[i] - v) * to);
    p.add(limb(...a, ...b, r1, (r1 + r2) / 2), { bone: `leg${s}`, k: 0.03, ...o });
    if (to > 0) p.add(limb(...b, ...m, (r1 + r2) / 2, r2), { bone: `shin${s}`, k: 0.02, ...o });
  }
}
/** Shoes: an upper, a toe cap and a welted sole. */
function shoes(up, sole, J, { len = 0.13, w = 0.055, h = 0.05, top = 0.05, lift = 0 } = {}) {
  for (const s of ['L', 'R']) {
    const [x, y, z] = J[`foot${s}`], o = { bone: `foot${s}`, k: 0.025 }, k = s === 'L' ? 1 : -1;
    up.add(egg(x + k * 0.006, 0.045 + lift, z + 0.03, w, h * 0.9, len * 0.75), o).add(egg(x + k * 0.01, 0.042 + lift, z + 0.03 + len * 0.55, w * 1.08, h * 0.85, w * 1.05), o);
    up.add(limb(x, y - 0.03 + lift, z, x, y + top, z - 0.005, w * 0.92, w * 0.85), { ...o, bone: `foot${s}` });
    sole.add(box(x + k * 0.007, 0.011 + lift / 2, z + 0.032, w * 1.06, 0.014 + lift / 2, len * 0.98, 0.013), { bone: `foot${s}`, k: 0.01 });
    sole.add(can(x + k * 0.01, 0.011 + lift / 2, z + 0.03 + len * 0.55, w * 1.16, 0.0135 + lift / 2, w * 1.12, 0.009), { bone: `foot${s}`, k: 0.01 });
  }
}
const eyePair = (x, y, z, r, o = {}) => [{ at: [x, y, z], r, ...o }, { at: [-x, y, z], r, ...o }];
const browPair = (x, y, z, w, r, color, arch = 0.012, dz = 0.018) => [1, -1].map((k) => ({ at: [k * x, y, z], r, color, pts: [[-w, k > 0 ? 0 : -0.006, k > 0 ? 0.004 : -dz], [0, arch, 0.006], [w, k > 0 ? -0.006 : 0, k > 0 ? -dz : 0.004]] }));

/* ----------------------------------------------------------------- clubs */

const M = (o) => sculptMaterial(o);
const phys = (o) => new T.MeshStandardMaterial(o);
/** A club hangs down from the grip at the origin: shaft to y = -len, head facing +z... */
function club(len, { shaft = '#d9dde2', grip = '#2b2b30', r = 0.0095, wood = false, wrap }, head) {
  const g = new T.Group();
  const sh = new T.Mesh(new T.CylinderGeometry(r, r * 0.8, len, 14), phys({ color: shaft, metalness: wood ? 0 : 0.95, roughness: wood ? 0.7 : 0.18 }));
  sh.position.y = -len / 2 + 0.06; g.add(sh);
  const gr = new T.Group();
  gr.add(new T.Mesh(new T.CylinderGeometry(0.0165, 0.0125, 0.25, 18), phys({ color: grip, roughness: 0.85 })));
  const band = new T.TorusGeometry(0.0158, 0.0022, 6, 18);
  for (let i = 0; i < 11; i++) { const b = new T.Mesh(band, phys({ color: wrap || '#0d0d10', roughness: 0.9 })); b.rotation.x = PI / 2 + 0.25; b.position.y = 0.11 - i * 0.022; b.scale.setScalar(1 - i * 0.02); gr.add(b); }
  const cap = new T.Mesh(new T.SphereGeometry(0.019, 16, 12), phys({ color: wrap || '#c9a227', roughness: 0.35, metalness: 0.6 })); cap.position.y = 0.127; gr.add(cap);
  gr.position.y = -0.045; g.add(gr);
  const h = new T.Group(); h.position.y = -len + 0.06; head(h, (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const m = new T.Mesh(geo, mat instanceof T.Material ? mat : phys(mat)); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); h.add(m); return m; });
  g.add(h); g.userData.len = len - 0.06; g.userData.head = h;
  return g;
}
const extrude = (pts, depth, bevel = 0.006) => { const s = new T.Shape(pts.map((p) => new T.Vector2(...p))); return new T.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 10 }).translate(0, 0, -depth / 2); };

const CLUB = 0.78;

/* ------------------------------------------------------------------ cast */

const SKIN = { rough: 0.62, pattern: 'skin' };

const birger = {
  id: 'birger', name: 'Birger Bogeyson', color: '#e2602c',
  title: N_('Viking, retired raider'),
  bio: N_('Set out to conquer England in 793, took a wrong turn at the driving range and never looked back. Shouts at the ball. The ball listens.'),
  body: { sw: 0.195, sy: 0.97, hw: 0.095, extra: { beard: { parent: 'head', at: [0, 1.17, 0.17], stiff: 120, gain: 0.02 }, braid: { parent: 'beard', at: [0, 0.95, 0.24], stiff: 60, damp: 5, gain: 0.03 } } },
  face: {
    skin: '#e8ab88', lid: '#dc9a78', lip: '#b9604f',
    eyes: eyePair(0.074, 1.335, 0.168, 0.05, { iris: '#3f86c9' }), brows: browPair(0.078, 1.408, 0.2, 0.062, 0.021, '#b4481a', 0.012),
    mouth: { y: 1.213, w: 0.06, on: [], gape: 1.05 },
  },
  sculpt(part, J) {
    const skin = part('skin', { ...SKIN, color: '#e8ab88' }, 0.011);
    skin.bone = 'head';
    skin.add(egg(0, 1.33, 0, 0.2, 0.2, 0.185)).add(egg(0, 1.25, 0.03, 0.175, 0.13, 0.165), { k: 0.06 });
    skin.both((s) => ball(s * 0.115, 1.27, 0.125, 0.062), { k: 0.05, col: C('#e88f72') });
    skin.add(limb(0, 1.335, 0.185, 0, 1.29, 0.225, 0.024, 0.042), { k: 0.03, col: C('#e58a6b') }).both((s) => ball(s * 0.036, 1.283, 0.2, 0.024), { k: 0.02, col: C('#e58a6b') });
    skin.both((s) => egg(s * 0.2, 1.315, -0.01, 0.02, 0.045, 0.032, [0, s * 0.4, 0]), { k: 0.02 });
    skin.add(limb(...J.neck, 0, 1.15, 0, 0.085), { bone: 'neck' });
    hand(skin, J, 'L', { size: 1.25 }); hand(skin, J, 'R', { size: 1.25 });
    // beard: a moustache, a big fan of locks and a braid with rings
    const hair = part('beard', { color: '#c9531d', pattern: 'hair', c2: '#f0a04a', rough: 0.75 }, 0.011);
    hair.both((s) => curve([[s * 0.004, 1.248, 0.225, 0.02], [s * 0.05, 1.243, 0.222, 0.03], [s * 0.105, 1.215, 0.19, 0.026], [s * 0.15, 1.2, 0.165, 0.017], [s * 0.178, 1.225, 0.165, 0.006]]), { bone: 'head', k: 0.012 });
    for (let i = 0; i < 9; i++) {
      const a = (i / 8 - 0.5) * 2, x = sin(a * 1.45) * 0.185, z = cos(a * 1.45) * 0.17, l = 0.16 * (1 - a * a * 0.55);
      hair.add(curve([[x, 1.24 + abs(a) * 0.06, z * 0.92, 0.03], [x * 1.02, 1.165, z + 0.022, 0.05], [x * 0.7, 1.09 - l * 0.4, z + 0.045, 0.04], [x * 0.35, 1.05 - l, z + 0.06, 0.012]], 4), { bone: 'beard', k: 0.016 });
    }
    for (let i = 0; i < 5; i++) hair.add(egg((i % 2 ? 1 : -1) * 0.012, 0.975 - i * 0.038, 0.235, 0.036 - i * 0.003, 0.03, 0.032 - i * 0.002, [0, 0, (i % 2 ? 1 : -1) * 0.5]), { bone: 'braid', k: 0.006 });
    hair.add(egg(0, 0.775, 0.235, 0.02, 0.032, 0.02), { bone: 'braid', k: 0.01 });
    hair.both((s) => curve([[s * 0.19, 1.36, -0.02, 0.03], [s * 0.215, 1.25, -0.03, 0.035], [s * 0.2, 1.13, -0.02, 0.024], [s * 0.215, 1.05, 0, 0.006]]), { bone: 'head', k: 0.02 });
    hair.add(egg(0, 1.24, -0.09, 0.18, 0.15, 0.13), { bone: 'head', k: 0.03 });
    const gold = part('gold', { color: '#e8b23a', pattern: 'metal', metal: 1, rough: 0.28 }, 0.01);
    gold.add(ring(0, 0.985, 0.235, 0.04, 0.0105), { bone: 'braid' }).add(ring(0, 0.803, 0.235, 0.025, 0.009), { bone: 'braid' });
    // helmet
    const iron = part('iron', { color: '#aab2bd', pattern: 'metal', metal: 1, rough: 0.34 }, 0.012);
    iron.add(and(shell((x, y, z) => egg(0, 1.39, -0.005, 0.217, 0.215, 0.212)(x, y, z), 0.008), plane(0, -1, 0, -1.405)), { bone: 'head' });
    gold.add(ring(0, 1.412, -0.005, 0.218, 0.017, null, 1, 0.98), { bone: 'head' });
    gold.add(and(ring(0, 1.4, -0.005, 0.219, 0.014, [0, 0, PI / 2]), plane(0, -1, 0, -1.4)), { bone: 'head' }).add(limb(0, 1.41, 0.212, 0, 1.345, 0.24, 0.016, 0.011), { bone: 'head', k: 0.01 });
    for (let i = 0; i < 12; i++) { const a = (i / 12) * PI * 2 + 0.26; gold.add(ball(sin(a) * 0.236, 1.413, cos(a) * 0.23, 0.011), { bone: 'head', k: 0.003 }); }
    gold.add(ball(0, 1.62, 0, 0.026), { bone: 'head', k: 0.01 });
    const horn = part('horn', { color: '#efe3c4', pattern: 'wood', rough: 0.45 }, 0.011);
    horn.both((s) => curve([[s * 0.2, 1.455, 0, 0.05], [s * 0.3, 1.475, 0.005, 0.046], [s * 0.375, 1.55, 0.015, 0.033], [s * 0.385, 1.66, 0.03, 0.017], [s * 0.36, 1.73, 0.04, 0.004]], 6), { bone: 'head', k: 0.004, col: C('#efe3c4') });
    horn.both((s) => ball(s * 0.36, 1.735, 0.04, 0.008), { bone: 'head', k: 0.03, col: C('#5b4630') });
    iron.both((s) => can(s * 0.215, 1.455, 0, 0.056, 0.02, 0.05, 0.006, [0, 0, s * PI / 2]), { bone: 'head' });
    // clothes
    const shirt = part('shirt', { color: '#24508c', pattern: 'jumper', c2: '#f4efe2', c3: '#d7402b', rough: 0.95 }, 0.014);
    shirt.add(egg(0, 0.9, 0, 0.205, 0.155, 0.15), { bone: 'chest' }).add(egg(0, 0.735, 0.03, 0.215, 0.17, 0.185), { bone: 'spine', k: 0.06 }).add(egg(0, 0.58, 0.01, 0.2, 0.1, 0.165), { bone: 'hips', k: 0.05 });
    arms(shirt, J, 0.075, 0.056, 0.9);
    const skirt = part('skirt', { color: '#24508c', pattern: 'cloth', rough: 0.95 }, 0.013);
    skirt.add(shell(can(0, 0.5, 0.005, 0.218, 0.07, 0.195, 0.01), 0.008), { bone: 'hips' });
    const trim = part('trim', { color: '#e8b23a', pattern: 'knit', rough: 0.8 }, 0.012);
    trim.add(ring(0, 0.435, 0.005, 0.217, 0.013), { bone: 'hips' }); cuffs(trim, J, 0.062, 0.014);
    const fur = part('fur', { color: '#7a5a3c', pattern: 'fur', c2: '#d8bd92', rough: 1 }, 0.014);
    fur.add(bump(ring(0, 1.005, -0.012, 0.142, 0.06, [0.12, 0, 0], 1.12, 0.92), (x, y, z) => noise(x * 60, y * 60, z * 60) * 0.01), { bone: 'chest' });
    fur.both((s) => bump(egg(s * 0.19, 0.99, -0.01, 0.085, 0.06, 0.09), (x, y, z) => noise(x * 60, y * 60, z * 60) * 0.01), { bone: 'chest', k: 0.03 });
    fur.both((s) => bump(ring(s * 0.107, 0.215, 0, 0.062, 0.032), (x, y, z) => noise(x * 70, y * 70, z * 70) * 0.008), { bone: 'shin*', k: 0.01 });
    const belt = part('leather', { color: '#5a3219', pattern: 'leather', rough: 0.55 }, 0.012);
    belt.add(ring(0, 0.605, 0.012, 0.207, 0.022, null, 1.0, 0.86), { bone: 'hips' });
    gold.add(cut(box(0, 0.605, 0.197, 0.04, 0.036, 0.012, 0.008), box(0, 0.605, 0.21, 0.023, 0.02, 0.03, 0.004)), { bone: 'hips' }).add(limb(-0.024, 0.605, 0.206, 0.018, 0.605, 0.208, 0.006), { bone: 'hips', k: 0.002 });
    belt.add(egg(0.17, 0.565, 0.1, 0.045, 0.055, 0.035, [0, 0.9, 0]), { bone: 'hips', k: 0.01 });
    const pants = part('pants', { color: '#6d4a2f', pattern: 'stripes', c2: '#8c6842', rough: 0.95, scale: 1.6 }, 0.014);
    legs(pants, J, 0.082, 0.062); pants.add(egg(0, 0.53, 0, 0.165, 0.08, 0.13), { bone: 'hips', k: 0.04 });
    shoes(belt, part('sole', { color: '#2a1a10', pattern: 'leather', rough: 0.9 }, 0.012), J, { w: 0.064, len: 0.135, top: 0.1 });
    for (let i = 0; i < 3; i++) gold.both((s) => limb(s * 0.107 - 0.045, 0.1 + i * 0.03, 0.045 - i * 0.012, s * 0.107 + 0.045, 0.115 + i * 0.03, 0.045 - i * 0.012, 0.005), { bone: 'foot*', k: 0.002 });
  },
  club: () => club(CLUB, { shaft: '#8a5a2e', wood: true, r: 0.0125, grip: '#4a2a14', wrap: '#e8b23a' }, (h, add) => {
    const steel = { color: '#c6ccd4', metalness: 1, roughness: 0.22 };
    add(extrude([[-0.02, 0.05], [0.03, 0.045], [0.085, 0.085], [0.1, 0.03], [0.095, -0.03], [0.075, -0.055], [0.03, -0.015], [-0.02, -0.015]], 0.012, 0.005), steel, 0, 0.02, 0.0, 0, -PI / 2, 0);
    add(new T.BoxGeometry(0.05, 0.06, 0.045), { color: '#e8b23a', metalness: 1, roughness: 0.3 }, 0, 0.035, 0);
    add(new T.TorusGeometry(0.022, 0.004, 8, 24), { color: '#e8b23a', metalness: 1, roughness: 0.3 }, 0.009, 0.035, 0.055, 0, PI / 2);
  }),
};

const greta = {
  id: 'greta', name: 'Greta Puttersson', color: '#d66ba8',
  title: N_('Grandmother, card shark'),
  bio: N_('Eighty-four years old, has never lost at anything and keeps emergency cinnamon buns in her handbag. Knits a new head cover on every hole.'),
  body: { hip: 0.5, waist: 0.6, chest: 0.74, neck: 0.91, head: 0.97, sw: 0.15, sy: 0.875, au: 0.18, al: 0.165, knee: 0.28, extra: { bun: { parent: 'head', at: [0, 1.4, -0.06], up: true, stiff: 160, gain: 0.012 }, bag: { parent: 'foreL', at: [0.27, 0.74, 0], stiff: 40, damp: 3, gain: 0.05 } } },
  face: {
    skin: '#f1c3a7', lid: '#d9b0cf', lip: '#c8364d',
    eyes: eyePair(0.07, 1.215, 0.158, 0.046, { iris: '#5f9a6a', lashes: '#6c5a66' }), brows: browPair(0.075, 1.303, 0.182, 0.042, 0.0085, '#cfc8d8', 0.014),
    mouth: { y: 1.092, w: 0.046, lip: 0.009, gape: 0.95 },
  },
  sculpt(part, J) {
    const skin = part('skin', { ...SKIN, color: '#f1c3a7' }, 0.011); skin.bone = 'head';
    skin.add(egg(0, 1.2, 0, 0.187, 0.18, 0.175)).add(egg(0, 1.11, 0.035, 0.14, 0.095, 0.13), { k: 0.06 }).add(ball(0, 1.045, 0.115, 0.036), { k: 0.05 });
    skin.both((s) => ball(s * 0.107, 1.135, 0.122, 0.052), { k: 0.04, col: C('#f29a92') });
    skin.add(limb(0, 1.205, 0.172, 0, 1.165, 0.2, 0.017, 0.028), { k: 0.025, col: C('#ee a58e'.replace(' ', '')) });
    skin.both((s) => egg(s * 0.187, 1.185, -0.01, 0.018, 0.042, 0.03, [0, s * 0.4, 0]), { k: 0.018 });
    // laugh lines
    skin.both((s) => curve([[s * 0.05, 1.155, 0.187, 0.005], [s * 0.075, 1.12, 0.176, 0.0055], [s * 0.078, 1.085, 0.158, 0.004]]), { k: 0.012, col: C('#e0a58b') });
    for (const y of [0.012, 0.03]) skin.both((s) => limb(s * 0.118, 1.215 + y, 0.135, s * 0.142, 1.219 + y * 1.6, 0.11, 0.0035), { k: 0.008, col: C('#dfa58b') });
    skin.add(limb(...J.neck, 0, 1.03, 0.01, 0.058), { bone: 'neck' });
    skin.add(egg(0, 0.86, 0.045, 0.08, 0.07, 0.07), { bone: 'chest', k: 0.03 });
    hand(skin, J, 'L', { size: 1.05 }); hand(skin, J, 'R', { size: 1.05 });
    legs(part('tights', { color: '#d8a98c', pattern: 'cloth', rough: 0.7 }), J, 0.062, 0.043);
    // hair: a wavy set and a bun held by knitting needles
    const hair = part('hair', { color: '#cdbfe0', pattern: 'hair', c2: '#ffffff', rough: 0.7 }, 0.011);
    hair.add(cut(egg(0, 1.235, -0.02, 0.202, 0.18, 0.187), egg(0, 1.15, 0.16, 0.168, 0.158, 0.15)), { bone: 'head' });
    for (let i = 0; i < 9; i++) { const a = (i / 8 - 0.5) * 2.7; hair.add(egg(sin(a) * 0.18, 1.335 - abs(a) * 0.07, cos(a) * 0.145, 0.052, 0.04, 0.045, [0.5, a, 0.4]), { bone: 'head', k: 0.014 }); }
    for (let i = 0; i < 7; i++) { const a = PI + (i / 6 - 0.5) * 2.6; hair.add(egg(sin(a) * 0.165, 1.12 + (i % 2) * 0.05, cos(a) * 0.15, 0.052, 0.045, 0.045), { bone: 'head', k: 0.016 }); }
    hair.add(ball(0, 1.45, -0.065, 0.088), { bone: 'bun', k: 0.012 });
    for (let i = 0; i < 6; i++) hair.add(ring(0, 1.45, -0.065, 0.075 - i * 0.004, 0.018, [i * 0.5, i * 1.05, 0]), { bone: 'bun', k: 0.007 });
    const pink = part('needle', { color: '#e84a8a', pattern: 'cloth', rough: 0.3 }, 0.009);
    pink.add(limb(-0.12, 1.52, -0.03, 0.12, 1.4, -0.1, 0.006), { bone: 'bun' }).add(limb(0.12, 1.53, -0.03, -0.12, 1.4, -0.1, 0.006), { bone: 'bun' }).add(ball(-0.122, 1.522, -0.03, 0.017), { bone: 'bun' }).add(ball(0.122, 1.532, -0.03, 0.017), { bone: 'bun' });
    const gold = part('gold', { color: '#e6b84a', pattern: 'metal', metal: 1, rough: 0.2 }, 0.0075);
    gold.both((s) => ring(s * 0.07, 1.21, 0.205, 0.062, 0.0062, [PI / 2, 0, s * -0.12]), { bone: 'head' });
    gold.add(curve([[-0.014, 1.215, 0.213, 0.005], [0, 1.224, 0.219, 0.005], [0.014, 1.215, 0.213, 0.005]]), { bone: 'head' });
    gold.both((s) => curve([[s * 0.13, 1.215, 0.195, 0.005], [s * 0.18, 1.215, 0.11, 0.005], [s * 0.196, 1.215, 0, 0.005]]), { bone: 'head' });
    const pearl = part('pearl', { color: '#fff6ea', rough: 0.15, pattern: 'none', clearcoat: 1, iridescence: 0.6 }, 0.009);
    for (let i = 0; i < 15; i++) { const a = (i / 14 - 0.5) * 3.7; pearl.add(ball(sin(a) * 0.09, 0.895 - cos(a) * 0.036, 0.03 + cos(a) * 0.09, 0.0145), { bone: 'chest', k: 0.001 }); }
    pearl.both((s) => ball(s * 0.198, 1.128, 0.005, 0.016), { bone: 'head' });
    // cardigan, blouse and a sensible skirt
    const blouse = part('blouse', { color: '#fdfaf2', pattern: 'dots', c2: '#8fb4e8', scale: 2, rough: 0.85 }, 0.013);
    blouse.add(egg(0, 0.76, 0.015, 0.148, 0.14, 0.125), { bone: 'chest' });
    const knit = part('cardigan', { color: '#d9588f', pattern: 'knit', rough: 1 }, 0.013);
    const open = (x, y, z) => (z > 0 ? abs(x) - 0.028 - (y - 0.55) * 0.12 : 1);
    knit.add(cut(egg(0, 0.775, 0, 0.17, 0.135, 0.142), open), { bone: 'chest' }).add(cut(egg(0, 0.65, 0.012, 0.178, 0.14, 0.158), open), { bone: 'spine', k: 0.05 }).add(cut(shell(can(0, 0.54, 0.005, 0.185, 0.045, 0.175, 0.008), 0.014), open), { bone: 'hips', k: 0.03 });
    arms(knit, J, 0.062, 0.05, 0.85); cuffs(knit, J, 0.05, 0.018, 0.86);
    knit.add(ring(0, 0.88, 0.01, 0.098, 0.017, [0.3, 0, 0]), { bone: 'chest', k: 0.02 });
    const btn = part('buttons', { color: '#ffd84d', pattern: 'none', rough: 0.3 }, 0.008);
    for (let i = 0; i < 4; i++) btn.add(egg(0.045, 0.79 - i * 0.065, 0.148 + sin(i * 0.9 + 0.4) * 0.018, 0.0135, 0.0135, 0.008), { bone: i < 2 ? 'chest' : 'spine' });
    const skirt = part('skirt', { color: '#7b4fa0', pattern: 'plaid', c2: '#3c7a5a', c3: '#ffd84d', rough: 0.95 }, 0.014);
    skirt.add(bump(shell(can(0, 0.41, 0.005, 0.212, 0.135, 0.155, 0.012), 0.009), (x, y, z) => sin(Math.atan2(x, z) * 14) * 0.006 * Math.min(1, (0.56 - y) * 8)), { bone: 'hips' });
    skirt.add(egg(0, 0.5, 0, 0.15, 0.06, 0.125), { bone: 'hips', k: 0.03 });
    const slip = part('slippers', { color: '#8fd0e8', pattern: 'fur', c2: '#ffffff', rough: 1 }, 0.013);
    shoes(slip, part('sole', { color: '#a5746a', pattern: 'leather' }, 0.012), J, { w: 0.058, len: 0.12, top: -0.02 });
    slip.both((s) => bump(ball(s * 0.107, 0.098, 0.1, 0.036), (x, y, z) => noise(x * 90, y * 90, z * 90) * 0.008), { bone: 'foot*', k: 0.004, col: C('#ff9ac6') });
    const bag = part('bag', { color: '#8c2f3f', pattern: 'leather', rough: 0.4 }, 0.011);
    bag.add(box(0.27, 0.615, 0.01, 0.028, 0.048, 0.07, 0.02), { bone: 'bag' }).add(and(ring(0.27, 0.665, 0.01, 0.05, 0.007, [0, 0, PI / 2]), plane(0, -1, 0, -0.655)), { bone: 'bag' });
    gold.add(ball(0.302, 0.645, 0.01, 0.012), { bone: 'bag' });
  },
  attach(g) { lenses(g, [[0.07, 1.21, 0.206, 0.06], [-0.07, 1.21, 0.206, 0.06]], '#dff2ff', 0.13); },
  club: () => club(CLUB * 0.93, { shaft: '#6b3a22', wood: true, r: 0.012, grip: '#7d4a2c', wrap: '#e84a8a' }, (h, add) => {
    // a walking cane with a croquet mallet at the business end
    add(new T.CylinderGeometry(0.03, 0.03, 0.13, 28), { color: '#e8c48f', roughness: 0.5 }, 0, 0.025, 0, PI / 2);
    for (const z of [-0.05, 0.05]) add(new T.CylinderGeometry(0.0312, 0.0312, 0.018, 28), { color: '#d9588f', roughness: 0.4 }, 0, 0.025, z, PI / 2);
    for (const z of [-0.065, 0.065]) add(new T.CylinderGeometry(0.031, 0.027, 0.006, 28), { color: '#e6b84a', metalness: 1, roughness: 0.25 }, 0, 0.025, z, PI / 2);
    add(new T.SphereGeometry(0.018, 16, 12), { color: '#e6b84a', metalness: 1, roughness: 0.25 }, 0, 0.058, 0);
  }),
};

const bogey = {
  id: 'bogey', name: 'Professor Bogey', color: '#57b05a',
  title: N_('Scientist, mostly mad'),
  bio: N_('Has proved that a ball cannot roll uphill, twice, while his rolled uphill. Calculates wind, slope and lunch before every putt.'),
  body: { hip: 0.6, waist: 0.72, chest: 0.88, neck: 1.08, head: 1.15, sw: 0.155, sy: 1.035, au: 0.215, al: 0.195, knee: 0.34, hw: 0.075, extra: { tuftL: { parent: 'head', at: [0.17, 1.42, -0.02], stiff: 110, gain: 0.02 }, tuftR: { parent: 'head', at: [-0.17, 1.42, -0.02], stiff: 110, gain: 0.02 } } },
  face: {
    skin: '#f0c5a5', lid: '#e3b08f', lip: '#b46a58', skew: 0.5,
    eyes: [{ at: [0.07, 1.415, 0.142, 0.06], r: 0.06, iris: '#7ac142' }, { at: [-0.07, 1.405, 0.148], r: 0.048, iris: '#7ac142' }].map((e) => ({ ...e, at: e.at.slice(0, 3) })),
    brows: browPair(0.078, 1.495, 0.182, 0.05, 0.018, '#f4f4f6', 0.02), mouth: { y: 1.262, w: 0.056, gape: 1.1 },
  },
  sculpt(part, J) {
    const skin = part('skin', { ...SKIN, color: '#f0c5a5' }, 0.011); skin.bone = 'head';
    skin.add(egg(0, 1.42, -0.01, 0.168, 0.2, 0.175)).add(egg(0, 1.275, 0.03, 0.115, 0.1, 0.12), { k: 0.06 }).add(egg(0, 1.2, 0.105, 0.04, 0.035, 0.035), { k: 0.04 });
    skin.add(curve([[0, 1.41, 0.165, 0.02], [0, 1.36, 0.215, 0.026], [0, 1.325, 0.245, 0.032], [0, 1.31, 0.232, 0.02]]), { k: 0.02, col: C('#eea98c') }).both((s) => ball(s * 0.026, 1.322, 0.205, 0.018), { k: 0.015, col: C('#eea98c') });
    skin.both((s) => ball(s * 0.098, 1.32, 0.115, 0.036), { k: 0.04, col: C('#ee a48c'.replace(' ', '')) });
    skin.both((s) => egg(s * 0.172, 1.395, -0.01, 0.022, 0.055, 0.04, [0, s * 0.5, 0]), { k: 0.018 });
    for (const y of [0, 0.028]) skin.add(curve([[-0.07, 1.555 + y, 0.105 - y * 0.8, 0.003], [0, 1.563 + y, 0.127 - y * 0.8, 0.004], [0.07, 1.555 + y, 0.105 - y * 0.8, 0.003]]), { k: 0.012, col: C('#dfae90') });
    skin.add(limb(...J.neck, 0, 1.22, 0, 0.052), { bone: 'neck' });
    // electrified hair
    const hair = part('hair', { color: '#f2f3f8', pattern: 'hair', c2: '#b9c4da', rough: 0.8 }, 0.012);
    for (const s of [1, -1]) {
      const bone = s > 0 ? 'tuftL' : 'tuftR';
      hair.add(egg(s * 0.165, 1.43, -0.05, 0.05, 0.09, 0.1), { bone: 'head', k: 0.03 });
      for (let i = 0; i < 11; i++) {
        const a = -0.75 + i * 0.21, l = 0.15 + ((i * 37) % 7) * 0.011, zz = -0.11 + ((i * 53) % 9) * 0.022, dx = cos(a), dy = sin(a);
        hair.add(curve([[s * 0.165, 1.42 + dy * 0.05, zz, 0.036], [s * (0.18 + dx * l * 0.5), 1.42 + dy * l * 0.65 + 0.02, zz * 1.2, 0.03], [s * (0.185 + dx * l), 1.435 + dy * l * 1.15, zz * 1.5 + 0.01, 0.005]], 4), { bone, k: 0.012 });
      }
    }
    hair.add(egg(0, 1.36, -0.13, 0.15, 0.12, 0.07), { bone: 'head', k: 0.04 });
    hair.add(curve([[0, 1.6, 0.03, 0.02], [0.02, 1.67, 0.05, 0.017], [0.06, 1.7, 0.09, 0.011], [0.085, 1.68, 0.11, 0.003]]), { bone: 'head', k: 0.02 });
    hair.both((s) => curve([[s * 0.006, 1.298, 0.21, 0.014], [s * 0.045, 1.297, 0.198, 0.02], [s * 0.095, 1.308, 0.165, 0.014], [s * 0.128, 1.335, 0.15, 0.003]]), { bone: 'head', k: 0.01 });
    // goggles on the forehead
    const brass = part('brass', { color: '#c9853a', pattern: 'metal', metal: 1, rough: 0.3 }, 0.01);
    brass.both((s) => cut(can(s * 0.066, 1.545, 0.128, 0.054, 0.026, 0.05, 0.007, [PI / 2 - 0.55, 0, 0]), can(s * 0.066, 1.55, 0.137, 0.041, 0.04, 0.041, 0.002, [PI / 2 - 0.55, 0, 0])), { bone: 'head' });
    const strap = part('strap', { color: '#3a2a22', pattern: 'leather', rough: 0.7 }, 0.012);
    strap.add(ring(0, 1.52, -0.012, 0.165, 0.014, [-0.2, 0, 0], 0.98, 1.0), { bone: 'head' });
    // lab coat over shirt, waistcoat and bow tie
    const shirt = part('shirt', { color: '#bfe0f4', pattern: 'pinstripe', c2: '#4e7fb0', rough: 0.85 }, 0.013);
    shirt.add(egg(0, 0.93, 0.012, 0.125, 0.15, 0.1), { bone: 'chest' }).add(egg(0, 0.77, 0.012, 0.12, 0.14, 0.1), { bone: 'spine', k: 0.05 });
    const vest = part('vest', { color: '#6a4c8f', pattern: 'argyle', c2: '#8a68b5', c3: '#f0c64a', rough: 0.95, scale: 1.4 }, 0.013);
    const vneck = (x, y, z) => (z > 0 ? Math.max(abs(x) - (y - 0.86) * 0.55, 0.86 - y) : 1);
    vest.add(cut(egg(0, 0.905, 0.014, 0.133, 0.145, 0.108), vneck), { bone: 'chest' }).add(egg(0, 0.76, 0.016, 0.128, 0.13, 0.11), { bone: 'spine', k: 0.05 });
    const coat = part('coat', { color: '#f6f7fa', pattern: 'cloth', rough: 0.85 }, 0.0135);
    const gap = (x, y, z) => (z > 0 ? abs(x) - 0.055 - Math.max(0, y - 0.9) * 0.12 - Math.max(0, 0.7 - y) * 0.22 : 1);
    coat.add(cut(egg(0, 0.945, 0, 0.17, 0.135, 0.128), gap), { bone: 'chest' }).add(cut(egg(0, 0.77, 0.004, 0.155, 0.17, 0.13), gap), { bone: 'spine', k: 0.05 }).add(cut(shell(can(0, 0.52, 0, 0.2, 0.17, 0.145, 0.01), 0.011), gap), { bone: 'hips', k: 0.04 });
    arms(coat, J, 0.056, 0.05, 0.86); cuffs(coat, J, 0.054, 0.016, 0.82);
    coat.both((s) => box(s * 0.066, 0.985, 0.112, 0.026, 0.055, 0.007, 0.006, [-0.25, s * 0.3, s * 0.42]), { bone: 'chest', k: 0.004 });
    coat.both((s) => box(s * 0.13, 0.6, 0.137, 0.035, 0.035, 0.008, 0.006, [0.1, s * 0.6, 0]), { bone: 'hips', k: 0.006 });
    coat.add(box(0.098, 0.905, 0.112, 0.027, 0.028, 0.008, 0.005, [0, 0.55, 0]), { bone: 'chest', k: 0.005 });
    [['#e23b3b', 0], ['#2f6fd8', 1], ['#2aa15a', 2]].forEach(([c, i]) => part('pens', { color: '#ffffff', pattern: 'none', rough: 0.3 }, 0.008).add(limb(0.084 + i * 0.013, 0.92, 0.122 - i * 0.007, 0.084 + i * 0.013, 0.957 + i * 0.004, 0.124 - i * 0.007, 0.0055), { bone: 'chest', k: 0.001, col: C(c) }));
    const bow = part('bow', { color: '#e23b3b', pattern: 'dots', c2: '#fff6d8', scale: 3, rough: 0.6 }, 0.01);
    bow.both((s) => egg(s * 0.038, 1.062, 0.105, 0.034, 0.025, 0.014, [0, 0, s * 0.15]), { bone: 'chest', k: 0.004 }).add(ball(0, 1.062, 0.112, 0.0145), { bone: 'chest', k: 0.004 });
    const glove = part('gloves', { color: '#4fae57', pattern: 'none', rough: 0.32 }, 0.011);
    hand(glove, J, 'L', { size: 1.15 }); hand(glove, J, 'R', { size: 1.15 }); cuffs(glove, J, 0.045, 0.02, 0.98);
    const pants = part('pants', { color: '#4a4f63', pattern: 'pinstripe', c2: '#777f9b', rough: 0.9 }, 0.014);
    legs(pants, J, 0.066, 0.052, 0.94); pants.add(egg(0, 0.59, 0, 0.12, 0.08, 0.1), { bone: 'hips', k: 0.04 });
    shoes(part('shoe', { color: '#6a3b22', pattern: 'leather', rough: 0.35 }, 0.012), part('sole', { color: '#1f1512', pattern: 'leather' }, 0.012), J, { w: 0.052, len: 0.145 });
    // mismatched socks, of course
    for (const [s, c] of [['L', '#e23b3b'], ['R', '#f0c64a']]) part('socks', { color: '#fff', pattern: 'knit', rough: 1 }, 0.011).add(can(J[`foot${s}`][0], 0.135, -0.01, 0.041, 0.03, 0.041, 0.01), { bone: `shin${s}`, col: C(c) });
  },
  attach(g) { lenses(g, [[0.066, 1.558, 0.146, 0.043, -0.55], [-0.066, 1.558, 0.146, 0.043, -0.55]], '#7dfcc0', 0.55); },
  club: () => club(CLUB * 1.03, { shaft: '#c98a4a', r: 0.009, grip: '#26404a', wrap: '#7dfcc0' }, (h, add) => {
    const cop = { color: '#d98242', metalness: 1, roughness: 0.25 };
    add(new T.CapsuleGeometry(0.028, 0.075, 8, 20), { color: '#e6eaf0', metalness: 0.9, roughness: 0.2 }, 0, 0.025, 0, PI / 2);
    for (let i = 0; i < 5; i++) add(new T.TorusGeometry(0.031, 0.0045, 8, 24), cop, 0, 0.025, -0.03 + i * 0.015);
    const bulb = add(new T.SphereGeometry(0.03, 20, 16), new T.MeshPhysicalMaterial({ color: '#7dfcc0', emissive: '#35ff9e', emissiveIntensity: 1.6, roughness: 0.1, transparent: true, opacity: 0.85 }), 0, 0.078, 0); bulb.name = 'glow';
    add(new T.TorusGeometry(0.021, 0.004, 8, 20), cop, 0, 0.1, 0, PI / 2); add(new T.TorusGeometry(0.019, 0.004, 8, 20), cop, 0, 0.055, 0, PI / 2);
    for (let i = 0; i < 6; i++) add(new T.TorusGeometry(0.013, 0.0028, 6, 16), cop, 0, 0.13 + i * 0.014, 0, PI / 2 + 0.2);
    add(new T.CylinderGeometry(0.016, 0.016, 0.012, 20), { color: '#f4f0dc', roughness: 0.4 }, 0.026, 0.028, 0.0, 0, 0, PI / 2);
  }),
};

const hookshot = {
  id: 'hookshot', name: 'Captain Hookshot', color: '#b5273a',
  title: N_('Pirate, menace to shipping'),
  bio: N_('Lost a hand to a crocodile, an eye to a champagne cork and a ship to a bet on the ninth hole. Still claims to be ahead.'),
  body: { sw: 0.165, sy: 0.985, hw: 0.082, extra: { feather: { parent: 'head', at: [-0.12, 1.53, -0.05], up: true, stiff: 60, damp: 4, gain: 0.03 }, curls: { parent: 'head', at: [0, 1.25, -0.1], stiff: 70, damp: 5, gain: 0.03 } } },
  face: {
    skin: '#d99c78', lid: '#7fa8a0', lip: '#a83246', skew: -0.6,
    eyes: [{ at: [-0.072, 1.33, 0.162], r: 0.05, iris: '#2f9e8a', lashes: '#2a1410' }], brows: browPair(0.077, 1.402, 0.19, 0.05, 0.0115, '#7a2413', 0.014),
    mouth: { y: 1.202, w: 0.056, lip: 0.0085 }, 
  },
  sculpt(part, J) {
    const skin = part('skin', { ...SKIN, color: '#d99c78' }, 0.011); skin.bone = 'head';
    skin.add(egg(0, 1.325, 0, 0.18, 0.195, 0.175)).add(egg(0, 1.22, 0.035, 0.13, 0.105, 0.125), { k: 0.06 }).add(ball(0, 1.145, 0.118, 0.036), { k: 0.045 });
    skin.both((s) => ball(s * 0.105, 1.262, 0.12, 0.045), { k: 0.045, col: C('#d97f64') });
    skin.add(curve([[0, 1.33, 0.17, 0.016], [0, 1.285, 0.2, 0.021], [0, 1.262, 0.214, 0.025]]), { k: 0.02, col: C('#d28d6a') }).both((s) => ball(s * 0.022, 1.258, 0.194, 0.015), { k: 0.012 });
    skin.both((s) => egg(s * 0.178, 1.305, -0.01, 0.018, 0.043, 0.03, [0, s * 0.4, 0]), { k: 0.018 });
    skin.add(curve([[-0.13, 1.255, 0.125, 0.0035], [-0.105, 1.225, 0.152, 0.005], [-0.085, 1.195, 0.155, 0.0035]]), { k: 0.004, col: C('#f0c3a8') }); // the scar has a story
    for (let i = 0; i < 14; i++) skin.add(ball((i % 2 ? 1 : -1) * (0.04 + ((i * 29) % 7) * 0.011), 1.272 + ((i * 13) % 5) * 0.008, 0.166 - ((i * 29) % 7) * 0.005, 0.0045), { k: 0.004, col: C('#a8623f') });
    skin.add(limb(...J.neck, 0, 1.15, 0.01, 0.06), { bone: 'neck' }).add(egg(0, 0.975, 0.04, 0.095, 0.075, 0.075), { bone: 'chest', k: 0.03 });
    hand(skin, J, 'R', { size: 1.1 });
    const patch = part('patch', { color: '#16161c', pattern: 'leather', rough: 0.5 }, 0.0095);
    patch.add(egg(0.072, 1.33, 0.166, 0.053, 0.05, 0.034, [0, 0.35, 0]), { bone: 'head' }).add(ring(0, 1.368, 0, 0.187, 0.006, [0.1, 0, 0.3], 1.0, 0.98), { bone: 'head' });
    // a cloud of red curls
    const hair = part('hair', { color: '#a8321a', pattern: 'hair', c2: '#f07a35', rough: 0.65 }, 0.0125);
    hair.add(cut(egg(0, 1.35, -0.025, 0.2, 0.2, 0.19), egg(0, 1.27, 0.17, 0.162, 0.185, 0.16)), { bone: 'head' });
    for (let i = 0; i < 26; i++) {
      const a = (i / 25 - 0.5) * 4.6 + PI, r = 0.205 + (i % 3) * 0.018, y0 = 1.27 - (i % 3) * 0.045, l = 0.17 + ((i * 7) % 5) * 0.016, bx = sin(a) * r, bz = cos(a) * r * 0.86;
      if (bz > 0.1) continue;
      const pts = []; for (let k = 0; k < 7; k++) { const q = k / 6; pts.push([bx * (1 + q * 0.14) + sin(q * 9 + i) * 0.021, y0 - q * l, bz * (1 + q * 0.12) + cos(q * 9 + i) * 0.021, 0.033 * (1 - q * 0.72)]); }
      hair.add(curve(pts, 3), { bone: 'curls', k: 0.007 });
    }
    // tricorn
    const hat = part('hat', { color: '#26202c', pattern: 'leather', rough: 0.75 }, 0.0125);
    hat.add(egg(0, 1.485, -0.01, 0.17, 0.125, 0.165), { bone: 'head' });
    hat.add(bump((x, y, z) => { const a = Math.atan2(x, z), r = Math.hypot(x, z + 0.01), w = 0.27 + 0.035 * cos(a * 3 + PI), up = 0.075 + 0.055 * cos(a * 3 + PI); const lift = Math.max(0, r - 0.165), h = 1.455 + lift * (1.15 - up * 5) + lift * lift * 4.2; return Math.max((abs(y - h) - 0.0095) * 0.72, r - w + 0.02, 0.13 - r); }, () => 0), { bone: 'head', k: 0.018 });
    const gold = part('gold', { color: '#e8b23a', pattern: 'metal', metal: 1, rough: 0.25 }, 0.0095);
    for (let i = 0; i < 48; i++) { const f = (j) => { const a = (j / 48) * PI * 2, r = 0.25 + 0.035 * cos(a * 3 + PI), lift = r - 0.165, up = 0.075 + 0.055 * cos(a * 3 + PI); return [sin(a) * r, 1.455 + lift * (1.15 - up * 5) + lift * lift * 4.2, cos(a) * r - 0.01, 0.0085]; }; gold.add(tube([f(i), f(i + 1)]), { bone: 'head', k: 0.002 }); }
    const bone = part('skull', { color: '#f6f0df', pattern: 'none', rough: 0.5 }, 0.0085);
    bone.add(cut(egg(0, 1.53, 0.158, 0.038, 0.034, 0.02), (x, y, z) => Math.min(ball(0.014, 1.527, 0.18, 0.0115)(x, y, z), ball(-0.014, 1.527, 0.18, 0.0115)(x, y, z))), { bone: 'head' }).add(box(0, 1.5, 0.163, 0.02, 0.012, 0.013, 0.006), { bone: 'head', k: 0.008 });
    bone.both((s) => limb(s * 0.052, 1.557, 0.155, s * -0.052, 1.487, 0.16, 0.0068), { bone: 'head', k: 0.002 }).both((s) => ball(s * 0.055, 1.559, 0.155, 0.0105), { bone: 'head' }).both((s) => ball(s * 0.055, 1.485, 0.16, 0.0105), { bone: 'head' });
    const fe = part('feather', { color: '#f4f4f0', pattern: 'hair', c2: '#d63a4a', rough: 0.9 }, 0.0115);
    for (let i = 0; i < 12; i++) { const q = i / 11, x = -0.12 - q * 0.17 - q * q * 0.05, y = 1.53 + sin(q * 2.3) * 0.17, w = 0.05 * sin((q * 0.88 + 0.1) * PI); fe.add(egg(x, y, -0.05 - q * 0.07, 0.035, w, 0.012, [0, 0.4, -0.5 - q * 1.8]), { bone: 'feather', k: 0.008 }); }
    // striped shirt and a captain's coat
    const shirt = part('shirt', { color: '#f7f3ea', pattern: 'stripes', c2: '#c0303f', rough: 0.9, scale: 1.5 }, 0.013);
    shirt.add(egg(0, 0.87, 0.012, 0.145, 0.135, 0.115), { bone: 'chest' }).add(egg(0, 0.735, 0.012, 0.13, 0.15, 0.11), { bone: 'spine', k: 0.05 }).add(egg(0, 0.58, 0.005, 0.145, 0.08, 0.12), { bone: 'hips', k: 0.04 });
    const coat = part('coat', { color: '#1f3358', pattern: 'cloth', rough: 0.85 }, 0.0135);
    const gap = (x, y, z) => (z > 0 ? abs(x) - 0.068 - Math.max(0, 0.72 - y) * 0.3 : 1);
    coat.add(cut(egg(0, 0.9, 0, 0.178, 0.135, 0.138), gap), { bone: 'chest' }).add(cut(egg(0, 0.735, 0.002, 0.155, 0.16, 0.135), gap), { bone: 'spine', k: 0.05 }).add(cut(bump(shell(can(0, 0.46, -0.01, 0.235, 0.17, 0.15, 0.01), 0.0115), (x, y, z) => sin(Math.atan2(x, z) * 9) * 0.008 * Math.max(0, 0.6 - y) * 3), gap), { bone: 'hips', k: 0.04 });
    arms(coat, J, 0.06, 0.054, 0.8);
    const red = part('red', { color: '#b5273a', pattern: 'cloth', rough: 0.8 }, 0.0125);
    cuffs(red, J, 0.068, 0.032, 0.72); red.add(cut(ring(0, 0.985, -0.012, 0.115, 0.028, [0.35, 0, 0], 1.1, 0.95), (x, y, z) => (z > 0.05 ? abs(x) - 0.06 : 1)), { bone: 'chest', k: 0.01 });
    red.both((s) => box(s * 0.092, 0.88, 0.118, 0.022, 0.085, 0.008, 0.007, [-0.1, s * 0.5, s * 0.12]), { bone: 'chest', k: 0.006 });
    red.add(ring(0, 0.625, 0.004, 0.15, 0.028, null, 1, 0.86), { bone: 'hips' }).add(curve([[0.1, 0.62, 0.125, 0.02], [0.12, 0.54, 0.145, 0.026], [0.105, 0.47, 0.15, 0.018]]), { bone: 'hips', k: 0.012 });
    for (let i = 0; i < 4; i++) gold.both((s) => egg(s * 0.106, 0.945 - i * 0.05, 0.127 - (i === 0 ? 0.012 : 0), 0.0135, 0.0135, 0.008), { bone: 'chest', k: 0.001 });
    gold.both((s) => ring(s * 0.186, 1.243, 0.005, 0.024, 0.0055, [PI / 2, 0, 0]), { bone: 'head' });
    gold.both((s) => egg(s * 0.175, 1.01, 0, 0.06, 0.02, 0.055), { bone: 'chest' });
    for (let i = 0; i < 9; i++) gold.both((s) => limb(s * (0.215 - Math.abs(i - 4) * 0.004), 1.0, (i - 4) * 0.0125, s * (0.236 - Math.abs(i - 4) * 0.004), 0.96, (i - 4) * 0.014, 0.0055), { bone: 'arm*', k: 0.002 });
    // hook
    const W = J.handL, steel = part('steel', { color: '#cdd4dc', pattern: 'metal', metal: 1, rough: 0.2 }, 0.0095);
    steel.add(can(W[0] - 0.004, W[1] + 0.004, 0, 0.042, 0.022, 0.05, 0.008, [0, 0, PI / 4]), { bone: 'handL' });
    steel.add(curve([[W[0] + 0.02, W[1] - 0.02, 0, 0.015], [W[0] + 0.05, W[1] - 0.05, 0, 0.0145], [W[0] + 0.075, W[1] - 0.095, 0, 0.0135], [W[0] + 0.045, W[1] - 0.135, 0, 0.012], [W[0] + 0.0, W[1] - 0.115, 0, 0.0095], [W[0] - 0.01, W[1] - 0.085, 0, 0.003]], 6), { bone: 'handL', k: 0.008 });
    const pants = part('pants', { color: '#3a2d2a', pattern: 'cloth', rough: 0.9 }, 0.014);
    legs(pants, J, 0.072, 0.058, 0.5); pants.add(egg(0, 0.55, 0, 0.135, 0.075, 0.115), { bone: 'hips', k: 0.04 });
    const boot = part('boot', { color: '#4a2716', pattern: 'leather', rough: 0.42 }, 0.0125);
    shoes(boot, part('sole', { color: '#1c100a', pattern: 'leather' }, 0.012), J, { w: 0.056, len: 0.14, top: 0.1 });
    boot.both((s) => limb(s * 0.094, 0.18, -0.006, s * 0.093, 0.29, 0.004, 0.058, 0.07), { bone: 'shin*', k: 0.03 }).both((s) => ring(s * 0.093, 0.305, 0.006, 0.068, 0.018), { bone: 'shin*', k: 0.012 });
    gold.both((s) => cut(box(s * 0.1, 0.075, 0.085, 0.024, 0.02, 0.012, 0.005, [-0.7, 0, 0]), box(s * 0.1, 0.08, 0.09, 0.013, 0.01, 0.03, 0.002, [-0.7, 0, 0])), { bone: 'foot*' });
  },
  attach(g) { parrot(g); },
  club: () => club(CLUB, { shaft: '#7a4a26', wood: true, r: 0.0125, grip: '#26202c', wrap: '#e8b23a' }, (h, add) => {
    const iron = { color: '#5a626e', metalness: 0.95, roughness: 0.35 };
    add(new T.CylinderGeometry(0.013, 0.013, 0.12, 14), iron, 0, 0.06, 0);
    add(new T.TorusGeometry(0.075, 0.0135, 12, 30, PI), iron, 0, 0.078, 0, 0, PI / 2, PI);
    for (const s of [1, -1]) add(new T.ConeGeometry(0.03, 0.045, 4), iron, 0, 0.09, s * 0.075, 0, 0.78, 0);
    add(new T.CylinderGeometry(0.011, 0.011, 0.12, 12), iron, 0, 0.12, 0, PI / 2);
    add(new T.TorusGeometry(0.02, 0.0045, 8, 20), { color: '#e8b23a', metalness: 1, roughness: 0.3 }, 0, 0.145, 0);
  }),
};

const dolores = {
  id: 'dolores', name: 'Disco Dolores', color: '#b64fe0',
  title: N_('Dance floor royalty'),
  bio: N_('Won the 1977 world disco finals and has not stopped moving since. Putts on the two and the four. Her hair has its own postcode.'),
  body: { hip: 0.62, waist: 0.73, chest: 0.88, neck: 1.07, head: 1.135, sw: 0.155, sy: 1.02, au: 0.205, al: 0.185, knee: 0.36, ankle: 0.13, hw: 0.082, extra: { afro: { parent: 'head', at: [0, 1.4, -0.02], up: true, stiff: 130, damp: 6, gain: 0.02 } } },
  face: {
    skin: '#8a5233', lid: '#c65fd6', lip: '#e0317a',
    eyes: eyePair(0.07, 1.36, 0.155, 0.052, { iris: '#a5662a', lashes: '#140a0c' }), brows: browPair(0.077, 1.442, 0.18, 0.047, 0.0095, '#24120c', 0.018),
    mouth: { y: 1.225, w: 0.056, lip: 0.0115, gape: 1.05 },
  },
  sculpt(part, J) {
    const skin = part('skin', { ...SKIN, color: '#8a5233', rough: 0.5 }, 0.011); skin.bone = 'head';
    skin.add(egg(0, 1.355, 0, 0.175, 0.19, 0.17)).add(egg(0, 1.25, 0.035, 0.125, 0.105, 0.12), { k: 0.06 }).add(ball(0, 1.17, 0.112, 0.034), { k: 0.045 });
    skin.both((s) => ball(s * 0.103, 1.292, 0.115, 0.046), { k: 0.045, col: C('#a8553c') });
    skin.add(limb(0, 1.35, 0.163, 0, 1.31, 0.188, 0.015, 0.024), { k: 0.022 }).both((s) => ball(s * 0.026, 1.3, 0.175, 0.0175), { k: 0.013 });
    skin.both((s) => egg(s * 0.172, 1.335, -0.01, 0.018, 0.042, 0.03, [0, s * 0.4, 0]), { k: 0.018 });
    skin.add(limb(...J.neck, 0, 1.18, 0.005, 0.052), { bone: 'neck' }).add(egg(0, 0.985, 0.035, 0.1, 0.085, 0.07), { bone: 'chest', k: 0.03 });
    hand(skin, J, 'L', { size: 1.05 }); hand(skin, J, 'R', { size: 1.05 });
    const afro = part('afro', { color: '#2b1410', pattern: 'fur', c2: '#7a3a22', rough: 1 }, 0.0165);
    const puff = (x, y, z) => noise(x * 34, y * 34, z * 34) * 0.017 + noise(x * 80, y * 80, z * 80) * 0.007;
    afro.add(cut(bump(egg(0, 1.5, -0.055, 0.335, 0.3, 0.29), puff), egg(0, 1.3, 0.25, 0.158, 0.185, 0.225)), { bone: 'afro' });
    const band = part('band', { color: '#ffcf3a', pattern: 'sparkle', c2: '#fff6c8', rough: 0.4, metal: 0.4 }, 0.0105);
    band.add(ring(0, 1.468, 0.0, 0.176, 0.016, [-0.28, 0, 0], 1.0, 1.0), { bone: 'head' });
    const pink = part('flower', { color: '#ff5fae', pattern: 'none', rough: 0.6 }, 0.0105);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * PI * 2; pink.add(egg(0.225 + cos(a) * 0.012, 1.47 + sin(a) * 0.042, 0.135 + cos(a) * 0.042, 0.016, 0.029, 0.029, [a, -0.8, 0]), { bone: 'afro', k: 0.005 }); }
    pink.add(ball(0.238, 1.47, 0.146, 0.023), { bone: 'afro', k: 0.002, col: C('#ffe14d') });
    const gold = part('gold', { color: '#ffcb45', pattern: 'metal', metal: 1, rough: 0.16 }, 0.009);
    gold.both((s) => ring(s * 0.182, 1.23, 0.005, 0.05, 0.0065, [PI / 2, 0, 0]), { bone: 'head' });
    for (const [r, y] of [[0.075, 1.055], [0.09, 1.02]]) gold.add(ring(0, y, 0.022, r, 0.0065, [0.5, 0, 0]), { bone: 'chest' });
    gold.add(ball(0, 0.955, 0.128, 0.022), { bone: 'chest', k: 0.008 });
    // the jumpsuit
    const suit = part('suit', { color: '#a83be0', pattern: 'sequins', c2: '#ff8af0', c3: '#5c1fa8', rough: 0.28, metal: 0.55 }, 0.0135);
    const neck = (x, y, z) => (z > 0 ? Math.max(abs(x) - (y - 0.86) * 0.5, 0.86 - y) : 1);
    suit.add(cut(egg(0, 0.92, 0.01, 0.153, 0.13, 0.12), neck), { bone: 'chest' }).add(egg(0, 0.775, 0.002, 0.122, 0.13, 0.1), { bone: 'spine', k: 0.06 }).add(egg(0, 0.62, -0.002, 0.155, 0.1, 0.125), { bone: 'hips', k: 0.05 });
    arms(suit, J, 0.052, 0.046, 0.55);
    for (const s of ['L', 'R']) { const k = s === 'L' ? 1 : -1, b = J[`fore${s}`], c = J[`hand${s}`], m = b.map((v, i) => v + (c[i] - v) * 0.68); suit.add(shell(can(m[0], m[1], 0, 0.085, 0.052, 0.043, 0.006, [0, 0, k * PI / 4]), 0.007), { bone: `fore${s}`, k: 0.012 }); }
    for (const s of ['L', 'R']) {
      const a = J[`leg${s}`], b = J[`shin${s}`];
      suit.add(limb(...a, ...b, 0.078, 0.06), { bone: `leg${s}`, k: 0.03 }).add(shell(can(b[0], b[1] - 0.115, -0.002, 0.125, 0.125, 0.058, 0.01), 0.009), { bone: `shin${s}`, k: 0.02 });
    }
    gold.add(ring(0, 0.695, 0, 0.135, 0.015, null, 1, 0.84), { bone: 'hips' }).add(egg(0, 0.695, 0.118, 0.04, 0.032, 0.013), { bone: 'hips', k: 0.004 });
    const boot = part('boot', { color: '#ffcb45', pattern: 'sparkle', c2: '#ffffff', rough: 0.2, metal: 0.75 }, 0.012);
    shoes(boot, part('sole', { color: '#f3f0ff', pattern: 'sparkle', c2: '#ff8af0', rough: 0.35 }, 0.012), J, { w: 0.053, len: 0.13, lift: 0.05, top: 0.02 });
  },
  attach(g) { starGlasses(g); },
  club: () => club(CLUB, { shaft: '#ffcb45', grip: '#a83be0', wrap: '#ff8af0' }, (h, add) => {
    add(mirrorBall(0.062), new T.MeshStandardMaterial({ color: '#ffffff', metalness: 1, roughness: 0.08, flatShading: true, vertexColors: true }), 0, 0.055, 0);
    add(new T.CylinderGeometry(0.018, 0.026, 0.02, 18), { color: '#ffcb45', metalness: 1, roughness: 0.2 }, 0, 0.12, 0);
  }),
};

const clanks = {
  id: 'clanks', name: 'Sir Clanks-a-Lot', color: '#8f9bb0',
  title: N_('Knight, needs oil'),
  bio: N_('Sworn to protect the kingdom, the damsel and his handicap. Rusts in water hazards. Do not ask how he goes to the bathroom.'),
  body: { sw: 0.195, sy: 0.985, hw: 0.092, extra: { plume: { parent: 'head', at: [0, 1.6, -0.06], up: true, stiff: 55, damp: 4, gain: 0.03 } } },
  face: {
    skin: '#f3cdb2', lid: '#e5b899', lip: '#b56a5a',
    eyes: eyePair(0.066, 1.335, 0.13, 0.05, { iris: '#7a5a38', droop: 0.18 }), brows: browPair(0.072, 1.402, 0.162, 0.045, 0.012, '#8a5a2c', 0.006),
    mouth: { y: 1.205, w: 0.045, gape: 1 },
  },
  sculpt(part, J) {
    const skin = part('skin', { ...SKIN, color: '#f3cdb2' }, 0.0105); skin.bone = 'head';
    skin.add(egg(0, 1.32, -0.01, 0.162, 0.185, 0.16)).add(egg(0, 1.215, 0.03, 0.115, 0.1, 0.105), { k: 0.05 }).add(ball(0, 1.135, 0.1, 0.04), { k: 0.04 });
    skin.both((s) => ball(s * 0.09, 1.262, 0.1, 0.042), { k: 0.04, col: C('#ee9d86') });
    skin.add(curve([[0, 1.345, 0.14, 0.016], [0, 1.3, 0.188, 0.023], [0, 1.27, 0.202, 0.027]]), { k: 0.018, col: C('#efb096') });
    skin.add(limb(...J.neck, 0, 1.13, 0, 0.06), { bone: 'neck' });
    const mo = part('moustache', { color: '#9a6430', pattern: 'hair', c2: '#dca45c', rough: 0.7 }, 0.0095);
    mo.both((s) => curve([[s * 0.004, 1.24, 0.183, 0.016], [s * 0.045, 1.232, 0.18, 0.021], [s * 0.095, 1.226, 0.155, 0.013], [s * 0.125, 1.255, 0.15, 0.009], [s * 0.113, 1.278, 0.155, 0.004]], 6), { bone: 'head', k: 0.008 });
    mo.add(curve([[0, 1.165, 0.138, 0.016], [0, 1.12, 0.148, 0.02], [0, 1.075, 0.16, 0.004]]), { bone: 'head', k: 0.012 });
    // armour
    const steel = part('steel', { color: '#c3cad6', pattern: 'metal', metal: 1, rough: 0.24 }, 0.012);
    const face = (x, y, z) => Math.max(egg(0, 1.265, 0.19, 0.125, 0.165, 0.16)(x, y, z), -z + 0.03);
    steel.add(cut(shell(egg(0, 1.33, -0.012, 0.212, 0.24, 0.205), 0.009), face), { bone: 'head' });
    steel.add(cut(egg(0, 1.485, 0.045, 0.207, 0.1, 0.19, [-0.4, 0, 0]), egg(0, 1.45, 0.02, 0.2, 0.105, 0.185, [-0.4, 0, 0])), { bone: 'head', k: 0.004 }); // raised visor
    for (let i = -3; i <= 3; i++) steel.sub(box(i * 0.034, 1.545, 0.185, 0.0065, 0.026, 0.05, 0.004, [-0.7, i * 0.16, 0]), { k: 0.004 });
    const gold = part('gold', { color: '#e2b04a', pattern: 'metal', metal: 1, rough: 0.26 }, 0.0105);
    gold.both((s) => can(s * 0.213, 1.4, 0.005, 0.034, 0.012, 0.03, 0.006, [0, 0, PI / 2]), { bone: 'head' });
    gold.add(and(ring(0, 1.33, -0.012, 0.222, 0.0095, [0, 0, PI / 2], 1.08, 0.97), plane(0, 0, 1, 0.02)), { bone: 'head' });
    gold.add(can(0, 1.585, -0.05, 0.028, 0.025, 0.02, 0.006), { bone: 'head' });
    const plume = part('plume', { color: '#d5263c', pattern: 'hair', c2: '#ff8a7a', rough: 0.9 }, 0.0125);
    for (let i = 0; i < 13; i++) { const q = i / 12; plume.add(egg(sin(i * 2.4) * 0.018, 1.62 + sin(q * 2.5) * 0.15, -0.055 - q * 0.25, 0.045 * (1 - q * 0.45), 0.055, 0.045, [q * 2, 0, 0]), { bone: 'plume', k: 0.016 }); }
    steel.add(ring(0, 1.055, 0, 0.115, 0.032, [0.08, 0, 0], 1.1, 0.95), { bone: 'neck', k: 0.012 });
    steel.add(egg(0, 0.89, 0.008, 0.2, 0.155, 0.158), { bone: 'chest', k: 0.012 }).add(limb(0, 0.97, 0.15, 0, 0.79, 0.165, 0.008, 0.012), { bone: 'chest', k: 0.03 });
    for (let i = 0; i < 3; i++) steel.add(ring(0, 0.735 - i * 0.04, 0.004, 0.148 + i * 0.005, 0.026, null, 1.08, 0.94), { bone: i < 2 ? 'spine' : 'hips', k: 0.004 });
    for (const s of ['L', 'R']) {
      const k = s === 'L' ? 1 : -1, a = J[`arm${s}`], b = J[`fore${s}`], c = J[`hand${s}`];
      for (let i = 0; i < 3; i++) steel.add(egg(a[0] + k * i * 0.024, a[1] + 0.02 - i * 0.028, 0, 0.085 - i * 0.006, 0.052, 0.088 - i * 0.005, [0, 0, -k * (0.35 + i * 0.12)]), { bone: `arm${s}`, k: 0.003 });
      steel.add(limb(...a, ...b, 0.055, 0.05), { bone: `arm${s}`, k: 0.01 }).add(limb(...b, ...c, 0.05, 0.05), { bone: `fore${s}`, k: 0.01 });
      gold.add(ball(...b, 0.051), { bone: `fore${s}`, k: 0.01 });
      const m = b.map((v, i) => v + (c[i] - v) * 0.78); steel.add(can(m[0], m[1], 0, 0.05, 0.034, 0.066, 0.006, [0, 0, k * PI / 4]), { bone: `fore${s}`, k: 0.004 });
      const L = J[`leg${s}`], N = J[`shin${s}`], F = J[`foot${s}`];
      steel.add(limb(...L, ...N, 0.076, 0.062), { bone: `leg${s}`, k: 0.012 }).add(limb(...N, ...F, 0.06, 0.054), { bone: `shin${s}`, k: 0.012 });
      gold.add(egg(N[0], N[1], N[2] + 0.034, 0.05, 0.05, 0.038), { bone: `shin${s}`, k: 0.006 }).add(egg(N[0] + k * 0.045, N[1], N[2], 0.022, 0.034, 0.034), { bone: `shin${s}`, k: 0.01 });
      for (let i = 0; i < 4; i++) steel.add(egg(F[0] + k * 0.006, 0.05 - i * 0.004, F[2] + 0.02 + i * 0.036, 0.062 - i * 0.003, 0.044 - i * 0.005, 0.036), { bone: `foot${s}`, k: 0.003 });
    }
    const mail = part('gauntlet', { color: '#9aa3b2', pattern: 'metal', metal: 1, rough: 0.32 }, 0.0105);
    hand(mail, J, 'L', { size: 1.25 }); hand(mail, J, 'R', { size: 1.25 });
    // surcoat with a golf ball rampant
    const cloth = part('surcoat', { color: '#2d5fb8', pattern: 'argyle', c2: '#f3ead0', c3: '#e2b04a', rough: 0.9, scale: 0.75 }, 0.0125);
    cloth.add(bump(cut(shell(can(0, 0.505, 0.004, 0.218, 0.095, 0.175, 0.008), 0.0085), (x, y, z) => abs(x) - 0.0 > 0.15 && y < 0.52 ? -0.01 : 0.05), (x, y, z) => sin(Math.atan2(x, z) * 12) * 0.005), { bone: 'hips' });
    const belt = part('belt', { color: '#6b3a1e', pattern: 'leather', rough: 0.5 }, 0.0115);
    belt.add(ring(0, 0.61, 0.004, 0.18, 0.017, null, 1.02, 0.92), { bone: 'hips' }); gold.add(box(0, 0.61, 0.172, 0.03, 0.026, 0.01, 0.006), { bone: 'hips' });
    gold.add(and(egg(0, 0.9, 0.158, 0.055, 0.065, 0.012), (x, y) => y - 0.945), { bone: 'chest', k: 0.004 });
    part('crest', { color: '#ffffff', pattern: 'none', rough: 0.35 }, 0.009).add(egg(0, 0.905, 0.17, 0.028, 0.028, 0.012), { bone: 'chest' });
    for (let i = 0; i < 6; i++) gold.both((s) => ball(s * (0.075 + i * 0.018), 0.985 - i * i * 0.0038, 0.127 - i * 0.012, 0.0085), { bone: 'chest', k: 0.002 });
  },
  club: () => club(CLUB, { shaft: '#dfe5ec', grip: '#6b3a1e', wrap: '#e2b04a', r: 0.008 }, (h, add) => {
    // Excalibogey
    const steel = { color: '#e6ebf2', metalness: 1, roughness: 0.12 };
    const blade = add(extrude([[-0.02, 0], [0.02, 0], [0.024, 0.42], [-0.024, 0.42]], 0.004, 0.004), steel, 0, 0.02, 0);
    blade.rotation.y = PI / 2;
    add(new T.BoxGeometry(0.03, 0.03, 0.11), { color: '#c3cad6', metalness: 1, roughness: 0.22 }, 0, 0.015, 0.02);
    add(new T.CapsuleGeometry(0.0125, 0.15, 6, 14), { color: '#e2b04a', metalness: 1, roughness: 0.25 }, 0, 0.47, 0, PI / 2);
    for (const z of [-0.09, 0.09]) add(new T.SphereGeometry(0.02, 18, 14), { color: '#e2b04a', metalness: 1, roughness: 0.25 }, 0, 0.47, z);
    add(new T.OctahedronGeometry(0.02), { color: '#d5263c', roughness: 0.05, metalness: 0.2, emissive: '#5a0010' }, 0.012, 0.47, 0);
  }),
};

const moose = {
  id: 'moose', name: 'Älgot', color: '#8a5a34',
  title: N_('Moose, local celebrity'),
  bio: N_('Walked out of the forest during a tournament in Småland, holed a forty-foot putt and asked for the way to the sauna. Undefeated in autumn.'),
  body: { hip: 0.58, waist: 0.7, chest: 0.86, neck: 1.03, head: 1.09, sw: 0.185, sy: 0.985, hw: 0.092, extra: { earL: { parent: 'head', at: [0.17, 1.43, -0.05], stiff: 90, damp: 5, gain: 0.03 }, earR: { parent: 'head', at: [-0.17, 1.43, -0.05], stiff: 90, damp: 5, gain: 0.03 }, bell: { parent: 'head', at: [0, 1.12, 0.12], stiff: 50, damp: 4, gain: 0.04 } } },
  face: {
    skin: '#6f4426', lid: '#5e3820', lip: '#3c2418',
    eyes: eyePair(0.082, 1.41, 0.112, 0.055, { iris: '#7a4a1e', droop: 0.22 }), brows: browPair(0.087, 1.488, 0.142, 0.05, 0.016, '#3a2214', 0.01),
    mouth: { y: 1.185, w: 0.085, on: ['muzzle'], gape: 0.62, lip: 0.006 }, teeth: 0.75,
  },
  sculpt(part, J) {
    const fur = { pattern: 'fur', c2: '#c08a55', rough: 1 };
    const skin = part('skin', { ...fur, color: '#6f4426' }, 0.012); skin.bone = 'head';
    skin.add(egg(0, 1.38, -0.02, 0.16, 0.165, 0.155)).add(limb(0, 1.36, 0.04, 0, 1.26, 0.17, 0.13, 0.12), { k: 0.05 });
    skin.both((s) => egg(s * 0.082, 1.43, 0.085, 0.062, 0.05, 0.05), { k: 0.03 });
    skin.add(limb(...J.neck, 0, 1.25, -0.02, 0.105, 0.12), { bone: 'neck', k: 0.05 });
    skin.both((s) => curve([[s * 0.15, 1.44, -0.05, 0.028], [s * 0.21, 1.45, -0.045, 0.042], [s * 0.275, 1.43, -0.04, 0.034], [s * 0.325, 1.4, -0.03, 0.008]]), { bone: 'ear*', k: 0.02 });
    skin.both((s) => egg(s * 0.235, 1.443, -0.012, 0.055, 0.022, 0.012, [0, 0, s * -0.2]), { bone: 'ear*', k: 0.006, col: C('#d8a48a') });
    skin.add(curve([[0, 1.13, 0.13, 0.032], [0, 1.08, 0.145, 0.034], [0.005, 1.02, 0.155, 0.02], [0, 0.97, 0.16, 0.006]]), { bone: 'bell', k: 0.02, col: C('#55331c') });
    const muz = part('muzzle', { color: '#a87850', pattern: 'fur', c2: '#e2bd92', rough: 0.95 }, 0.0115); muz.bone = 'head';
    muz.add(egg(0, 1.235, 0.205, 0.138, 0.1, 0.12)).add(egg(0, 1.165, 0.185, 0.112, 0.062, 0.1), { k: 0.03 });
    const nose = part('nose', { color: '#2e1c14', pattern: 'leather', rough: 0.35 }, 0.0105); nose.bone = 'head';
    nose.add(egg(0, 1.288, 0.282, 0.082, 0.036, 0.034, [-0.4, 0, 0])); nose.both((s) => ball(s * 0.055, 1.272, 0.288, 0.024), { k: 0.02 });
    nose.both((s) => egg(s * 0.05, 1.268, 0.314, 0.013, 0.011, 0.012), { k: 0.004, col: C('#090504') });
    const mop = part('mop', { color: '#4a2b16', pattern: 'hair', c2: '#9c6434', rough: 0.9 }, 0.0115);
    for (let i = 0; i < 9; i++) { const a = (i / 8 - 0.5) * 1.7; mop.add(curve([[sin(a) * 0.05, 1.525, -0.02, 0.034], [sin(a) * 0.12, 1.55, 0.075, 0.03], [sin(a) * 0.15 + 0.01, 1.5 - (i % 3) * 0.012, 0.142, 0.006]], 4), { bone: 'head', k: 0.012 }); }
    // antlers
    const ant = part('antler', { color: '#d9bd8e', pattern: 'wood', rough: 0.6 }, 0.013);
    ant.both((s) => curve([[s * 0.085, 1.5, -0.04, 0.032], [s * 0.18, 1.565, -0.045, 0.03], [s * 0.28, 1.61, -0.04, 0.032]]), { bone: 'head', k: 0.01 });
    ant.both((s) => egg(s * 0.4, 1.7, -0.045, 0.14, 0.085, 0.02, [0, 0, s * 0.62]), { bone: 'head', k: 0.03 });
    for (const [a, b, c, d] of [[0.27, 1.63, 0.24, 1.76], [0.33, 1.7, 0.3, 1.86], [0.41, 1.77, 0.4, 1.93], [0.49, 1.79, 0.53, 1.92], [0.52, 1.74, 0.62, 1.8], [0.47, 1.66, 0.59, 1.67]]) ant.both((s) => limb(s * a, b, -0.045, s * c, d, -0.02, 0.029, 0.009), { bone: 'head', k: 0.022 });
    // jumper with a pattern grandmother would approve of
    const shirt = part('shirt', { color: '#b8242e', pattern: 'jumper', c2: '#fbf5e6', c3: '#1f5a3a', rough: 1 }, 0.0135);
    shirt.add(egg(0, 0.905, 0, 0.195, 0.15, 0.15), { bone: 'chest' }).add(egg(0, 0.745, 0.018, 0.19, 0.17, 0.165), { bone: 'spine', k: 0.06 }).add(egg(0, 0.625, 0.01, 0.182, 0.08, 0.152), { bone: 'hips', k: 0.04 });
    arms(shirt, J, 0.07, 0.056, 0.88); cuffs(shirt, J, 0.06, 0.02, 0.86);
    shirt.add(bump(ring(0, 1.02, 0, 0.108, 0.034, [0.08, 0, 0], 1.05, 1), (x, y, z) => sin(Math.atan2(x, z) * 36) * 0.0035), { bone: 'chest', k: 0.012 });
    const short = part('shorts', { color: '#c39a52', pattern: 'leather', rough: 0.7 }, 0.0135);
    short.add(egg(0, 0.575, 0.004, 0.185, 0.09, 0.158), { bone: 'hips' });
    for (const s of ['L', 'R']) { const a = J[`leg${s}`], b = J[`shin${s}`]; short.add(limb(a[0], a[1], a[2], b[0], b[1] + 0.07, b[2], 0.092, 0.084), { bone: `leg${s}`, k: 0.03 }); }
    const brace = part('brace', { color: '#2d6b45', pattern: 'cloth', rough: 0.7 }, 0.0115);
    brace.both((s) => curve([[s * 0.095, 0.62, 0.162, 0.016], [s * 0.098, 0.76, 0.166, 0.016], [s * 0.1, 0.9, 0.135, 0.016], [s * 0.1, 1.01, 0.05, 0.016], [s * 0.095, 1.01, -0.06, 0.016], [s * 0.07, 0.85, -0.146, 0.016], [s * 0.05, 0.64, -0.15, 0.016]], 5), { bone: 'chest', k: 0.003 }).add(limb(-0.09, 0.845, 0.156, 0.09, 0.845, 0.156, 0.016), { bone: 'chest', k: 0.004 });
    const gold = part('gold', { color: '#f0c13a', pattern: 'metal', metal: 0.9, rough: 0.25 }, 0.0095);
    gold.both((s) => egg(s * 0.095, 0.635, 0.17, 0.017, 0.017, 0.009), { bone: 'hips' });
    const leg = part('legs', { ...fur, color: '#d9c3a0', c2: '#f4e6cc' }, 0.0135);
    legs(leg, J, 0.07, 0.052);
    const hoof = part('hooves', { color: '#2c1f18', pattern: 'wood', rough: 0.35 }, 0.0115);
    hoof.both((s) => cut(limb(s * 0.104, 0.075, 0.0, s * 0.106, 0.035, 0.045, 0.058, 0.066), (x, y, z) => Math.max(abs(x - s * 0.106) - 0.007, 0.05 - z)), { bone: 'foot*', k: 0.01 }).sub((x, y) => y);
    leg.both((s) => bump(ring(s * 0.104, 0.115, -0.004, 0.044, 0.026), (x, y, z) => noise(x * 80, y * 80, z * 80) * 0.008), { bone: 'shin*', k: 0.012 });
    const paw = part('hands', { ...fur, color: '#6f4426' }, 0.0115); hand(paw, J, 'L', { size: 1.25 }); hand(paw, J, 'R', { size: 1.25 });
    skin.add(egg(0, 0.6, -0.175, 0.035, 0.05, 0.035, [0.6, 0, 0]), { bone: 'hips', k: 0.01 });
  },
  club: () => club(CLUB, { shaft: '#e8cf9a', wood: true, r: 0.013, grip: '#f4f4f0', wrap: '#b8242e' }, (h, add) => {
    // a hockey stick, because why change a winning team
    add(extrude([[-0.02, 0.1], [0.012, 0.1], [0.022, 0.045], [0.06, 0.028], [0.13, 0.03], [0.133, -0.012], [0.05, -0.016], [-0.005, 0.0], [-0.018, 0.04]], 0.011, 0.004), { color: '#e8cf9a', roughness: 0.55 }, 0, 0.012, 0, 0, -PI / 2, 0);
    for (let i = 0; i < 4; i++) add(new T.BoxGeometry(0.024, 0.05, 0.011), { color: '#22252b', roughness: 0.9 }, 0, 0.022, 0.05 + i * 0.02);
    add(new T.BoxGeometry(0.0255, 0.012, 0.03), { color: '#b8242e', roughness: 0.6 }, 0, 0.085, 0.004); 
  }),
};

const zorp = {
  id: 'zorp', name: 'Zorp from Blorp', color: '#59d64c',
  title: N_('Alien, on holiday'),
  bio: N_('Came to invade the planet, found mini golf and cancelled the invasion. Has three eyes on the prize. Thinks par is a kind of snack.'),
  body: { hip: 0.46, waist: 0.56, chest: 0.7, neck: 0.87, head: 0.93, sw: 0.135, sy: 0.83, au: 0.19, al: 0.18, knee: 0.27, hw: 0.075, extra: { antL: { parent: 'head', at: [0.09, 1.48, 0], up: true, stiff: 45, damp: 3, gain: 0.05 }, antR: { parent: 'head', at: [-0.09, 1.48, 0], up: true, stiff: 45, damp: 3, gain: 0.05 } } },
  face: {
    skin: '#59d64c', lid: '#36ad35', lip: '#1f7f2c',
    eyes: [{ at: [0.105, 1.255, 0.17], r: 0.057, iris: '#b03be8' }, { at: [-0.105, 1.255, 0.17], r: 0.057, iris: '#b03be8' }, { at: [0, 1.345, 0.187], r: 0.062, iris: '#ff8a1f' }],
    mouth: { y: 1.095, w: 0.072, gape: 1.0, teeth: '#f4ffe6' },
  },
  sculpt(part, J) {
    const skin = part('skin', { color: '#59d64c', pattern: 'leather', c2: '#2fa84a', rough: 0.38, rim: '#1c5a10', scale: 1.1 }, 0.0115); skin.bone = 'head';
    skin.add(egg(0, 1.27, -0.01, 0.235, 0.215, 0.205)).add(egg(0, 1.11, 0.03, 0.15, 0.105, 0.145), { k: 0.08 });
    skin.both((s) => ball(s * 0.12, 1.15, 0.13, 0.045), { k: 0.05, col: C('#a6f06a') });
    skin.both((s) => egg(s * 0.008, 1.2, 0.208, 0.004, 0.009, 0.006), { k: 0.004, col: C('#1f7f2c') });
    skin.both((s) => curve([[s * 0.21, 1.24, -0.03, 0.03], [s * 0.29, 1.28, -0.05, 0.028], [s * 0.36, 1.35, -0.07, 0.004]]), { k: 0.03 });
    for (const [x, y, z, r] of [[0.1, 1.42, 0.08, 0.02], [-0.13, 1.39, 0.09, 0.024], [0.16, 1.36, 0.06, 0.015], [-0.07, 1.455, 0.04, 0.017], [-0.18, 1.31, 0.07, 0.016]]) skin.add(ball(x, y, z, r), { k: 0.012, col: C('#1f8f3a') });
    skin.both((s) => curve([[s * 0.085, 1.45, 0, 0.017], [s * 0.1, 1.54, 0.005, 0.0115], [s * 0.135, 1.63, 0.02, 0.0105]], 5), { bone: 'ant*', k: 0.02 });
    skin.add(limb(...J.neck, 0, 1.03, 0, 0.055), { bone: 'neck' });
    hand(skin, J, 'L', { size: 1.25 }); hand(skin, J, 'R', { size: 1.25 });
    const glow = part('glow', { color: '#fff27a', pattern: 'none', rough: 0.3, emissive: '#ffcf3a', emissiveIntensity: 1.1 }, 0.0095);
    glow.both((s) => ball(s * 0.14, 1.655, 0.022, 0.034), { bone: 'ant*' });
    const suit = part('suit', { color: '#d7dce8', pattern: 'metal', metal: 0.75, rough: 0.3 }, 0.0125);
    suit.add(egg(0, 0.76, 0.004, 0.145, 0.12, 0.118), { bone: 'chest' }).add(egg(0, 0.62, 0.014, 0.158, 0.14, 0.142), { bone: 'spine', k: 0.05 }).add(egg(0, 0.49, 0.004, 0.148, 0.08, 0.125), { bone: 'hips', k: 0.04 });
    arms(suit, J, 0.054, 0.046, 0.88); legs(suit, J, 0.066, 0.054);
    for (let i = 1; i < 4; i++) for (const s of ['L', 'R']) { const a = J[`fore${s}`], b = J[`hand${s}`], k = s === 'L' ? 1 : -1; suit.add(ring(a[0] + (b[0] - a[0]) * i * 0.24, a[1] + (b[1] - a[1]) * i * 0.24, 0, 0.041, 0.013, [0, 0, k * PI / 4]), { bone: `fore${s}`, k: 0.004 }); }
    const org = part('orange', { color: '#ff7a1f', pattern: 'leather', rough: 0.4 }, 0.0115);
    org.add(ring(0, 0.865, 0.004, 0.095, 0.027, [0.05, 0, 0], 1.08, 1), { bone: 'chest' }); cuffs(org, J, 0.052, 0.016, 0.95);
    org.add(ring(0, 0.525, 0.006, 0.15, 0.02, null, 1, 0.88), { bone: 'hips' });
    org.both((s) => egg(s * 0.137, 0.845, 0, 0.056, 0.027, 0.062, [0, 0, s * -0.4]), { bone: 'chest', k: 0.006 });
    const dark = part('panel', { color: '#2b3148', pattern: 'none', rough: 0.3 }, 0.0095);
    dark.add(box(0, 0.735, 0.121, 0.066, 0.046, 0.015, 0.012, [-0.02, 0, 0]), { bone: 'chest' });
    [['#ff3b5c', -0.04, 0.755], ['#ffe14d', 0, 0.755], ['#4dffa0', 0.04, 0.755]].forEach(([c, x, y]) => part('lamps', { color: '#fff', pattern: 'none', rough: 0.2, emissive: '#ffffff', emissiveIntensity: 0.12 }, 0.0085).add(ball(x, y, 0.137, 0.0115), { bone: 'chest', col: C(c), k: 0.001 }));
    part('lamps', { color: '#fff' }).add(box(0, 0.716, 0.135, 0.045, 0.0115, 0.005, 0.004), { bone: 'chest', col: C('#3fd0ff'), k: 0.001 });
    shoes(org, part('sole', { color: '#3b4260', pattern: 'metal', metal: 0.8, rough: 0.35 }, 0.0115), J, { w: 0.062, len: 0.12, top: 0.06, lift: 0.015 });
    suit.add(box(0, 0.74, -0.15, 0.085, 0.09, 0.045, 0.03), { bone: 'chest', k: 0.01 }); org.both((s) => can(s * 0.05, 0.63, -0.155, 0.032, 0.03, 0.02, 0.006), { bone: 'chest' });
  },
  club: () => club(CLUB * 0.9, { shaft: '#aeb8d0', grip: '#ff7a1f', wrap: '#59d64c', r: 0.0085 }, (h, add) => {
    add(new T.TorusGeometry(0.048, 0.0085, 10, 30), { color: '#d7dce8', metalness: 0.95, roughness: 0.18 }, 0, 0.048, 0, 0, PI / 2);
    const orb = add(new T.SphereGeometry(0.031, 24, 18), new T.MeshPhysicalMaterial({ color: '#7af7ff', emissive: '#22d5ff', emissiveIntensity: 1.5, roughness: 0.05, clearcoat: 1 }), 0, 0.048, 0); orb.name = 'glow';
    add(new T.BoxGeometry(0.02, 0.02, 0.1), { color: '#ff7a1f', roughness: 0.4 }, 0, 0.002, 0);
    for (let i = 0; i < 3; i++) add(new T.TorusGeometry(0.014 + i * 0.004, 0.0032, 8, 18), { color: '#59d64c', roughness: 0.3, emissive: '#1d7a14' }, 0, 0.16 - i * 0.018, 0, PI / 2);
  }),
};

/* ----------------------------------------------------------- accessories */

function onHead(g) { return g.face; }
function lenses(g, list, color, opacity) {
  const mat = new T.MeshPhysicalMaterial({ color, transparent: true, opacity, roughness: 0.03, clearcoat: 1, envMapIntensity: 1.6, depthWrite: false });
  for (const [x, y, z, r, tilt = 0] of list) { const m = new T.Mesh(new T.SphereGeometry(r * 2.2, 24, 10, 0, PI * 2, 0, Math.asin(1 / 2.2)).translate(0, -r * 1.95, 0).rotateX(PI / 2), mat); m.position.set(x, y, z); m.rotation.x = tilt; onHead(g).add(m); }
}
function starGlasses(g) {
  // pushed up into the hair: eyes are too good to hide
  const s = new T.Shape(), N = 5;
  for (let i = 0; i <= N * 2; i++) { const a = (i / (N * 2)) * PI * 2 + PI / 2, r = i % 2 ? 0.032 : 0.07; s[i ? 'lineTo' : 'moveTo'](cos(a) * r, sin(a) * r); }
  const frame = new T.ExtrudeGeometry(s, { depth: 0.01, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.006, bevelSegments: 4 });
  const s2 = new T.Shape(); for (let i = 0; i <= N * 2; i++) { const a = (i / (N * 2)) * PI * 2 + PI / 2, r = i % 2 ? 0.024 : 0.053; s2[i ? 'lineTo' : 'moveTo'](cos(a) * r, sin(a) * r); }
  const lens = new T.ExtrudeGeometry(s2, { depth: 0.012, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.007, bevelSegments: 3 });
  const fm = new T.MeshPhysicalMaterial({ color: '#ff4fa3', roughness: 0.2, clearcoat: 1 }), lm = new T.MeshPhysicalMaterial({ color: '#3a1050', roughness: 0.03, metalness: 0.6, clearcoat: 1, envMapIntensity: 2 });
  const h = new T.Group();
  for (const k of [1, -1]) { const a = new T.Mesh(frame, fm), b = new T.Mesh(lens, lm); a.castShadow = true; for (const m of [a, b]) { m.position.set(k * 0.079, 0, 0); m.rotation.y = k * 0.22; h.add(m); } }
  const br = new T.Mesh(new T.CapsuleGeometry(0.0075, 0.03, 4, 8).rotateZ(PI / 2), fm); br.position.z = 0.01; h.add(br);
  h.position.set(0, 1.55, 0.262); h.rotation.x = -0.42;
  onHead(g).add(h);
}
function mirrorBall(r) {
  const geo = new T.SphereGeometry(r, 22, 14).toNonIndexed(), n = geo.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i += 6) { const c = new T.Color().setHSL(((i * 0.37) % 1), 0.55, 0.72 + ((i * 7) % 5) * 0.05); for (let k = 0; k < 6; k++) c.toArray(col, (i + k) * 3); }
  geo.setAttribute('color', new T.BufferAttribute(col, 3)); geo.computeVertexNormals();
  return geo;
}
function parrot(g) {
  const p = new T.Group(), m = (c, o = {}) => new T.MeshStandardMaterial({ color: c, roughness: 0.75, ...o });
  const add = (geo, mat, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0, to = p) => { const q = new T.Mesh(geo, mat); q.position.set(x, y, z); q.scale.set(sx, sy, sz); q.rotation.set(rx, ry, rz); q.castShadow = true; to.add(q); return q; };
  const s = new T.SphereGeometry(1, 22, 16), green = m('#2fb24a'), yellow = m('#ffd23a'), red = m('#e8402f'), blue = m('#2f6fe0');
  add(s, green, 0, 0.07, 0, 0.042, 0.062, 0.045, 0.25); add(s, yellow, 0, 0.066, 0.016, 0.034, 0.048, 0.034, 0.25);
  const head = new T.Group(); head.position.set(0, 0.137, 0.012); p.add(head); g.parrotHead = head;
  add(s, red, 0, 0, 0, 0.036, 0.036, 0.036, 0, 0, 0, head); add(s, m('#fff'), 0, -0.004, 0.016, 0.03, 0.022, 0.024, 0, 0, 0, head);
  for (const k of [1, -1]) { add(s, m('#fff', { roughness: 0.2 }), k * 0.021, 0.008, 0.024, 0.0125, 0.0125, 0.008, 0, k * 0.5, 0, head); add(s, m('#111', { roughness: 0.1 }), k * 0.0235, 0.008, 0.03, 0.006, 0.006, 0.004, 0, k * 0.5, 0, head); }
  add(new T.ConeGeometry(0.0145, 0.042, 12), m('#2c2c33', { roughness: 0.3 }), 0, -0.011, 0.047, 1, 1, 1.2, 2.4, 0, 0, head);
  for (let i = 0; i < 3; i++) add(s, i === 1 ? yellow : red, (i - 1) * 0.008, 0.038, -0.008, 0.005, 0.022, 0.005, -0.5, 0, (1 - i) * 0.35, head);
  for (const k of [1, -1]) { add(s, green, k * 0.04, 0.072, -0.006, 0.012, 0.05, 0.034, 0.35); add(s, blue, k * 0.043, 0.05, -0.02, 0.009, 0.036, 0.022, 0.6); add(new T.CapsuleGeometry(0.004, 0.012, 3, 8), m('#e09a3a'), k * 0.016, 0.006, 0.006); }
  for (let i = -1; i <= 1; i++) add(s, [blue, red, yellow][i + 1], i * 0.012, 0.0, -0.055, 0.008, 0.062, 0.006, 0.55, 0, i * 0.12);
  const J = g.J.chest; p.position.set(-0.185 - J[0], 1.032 - J[1], -0.005); p.rotation.y = 0.35; p.scale.setScalar(1.25);
  g.bones.chest.add(p); g.parrot = p;
}

export const CAST = [birger, greta, bogey, hookshot, dolores, clanks, moose, zorp];
export const byId = Object.fromEntries(CAST.map((c) => [c.id, c]));
/** What they say. Shown as speech bubbles, translated by i18n. */
export const LINES = {
  birger: { good: [N_('VALHALLA!'), N_('The gods have a green jacket!')], bad: [N_('I shall burn this hole. After lunch.'), N_('Loki did that.')], idle: [N_('In my day we putted with skulls.')] },
  greta: { good: [N_('Bingo! Oh, wrong game.'), N_('Still got it, dearie.')], bad: [N_('Oh, sugar lumps.'), N_('My glasses were dirty.')], idle: [N_('Would you like a cinnamon bun?')] },
  bogey: { good: [N_('Eureka! And also: ha!'), N_('Exactly as calculated.')], bad: [N_('Impossible! I carried the two!'), N_('Interesting. Terrible, but interesting.')], idle: [N_('Nobody touch the big red button.')] },
  hookshot: { good: [N_('Yarr! Straight to the treasure!'), N_('That be going in me logbook.')], bad: [N_('Blast! Who moved the hole?'), N_('The parrot did it.')], idle: [N_('Polly wants a birdie.')] },
  dolores: { good: [N_('Oh yeah! Can you feel it?'), N_('That one had rhythm, baby!')], bad: [N_('Somebody stop the music.'), N_('Wrong beat, wrong street.')], idle: [N_('Stayin’ on par, stayin’ on par.').replace('’', '’')] },
  clanks: { good: [N_('For honour! And for par!'), N_('A noble putt, if I may say so.')], bad: [N_('My visor fell down. Again.'), N_('Forsooth. And bother.')], idle: [N_('Has anyone seen my oil can?')] },
  moose: { good: [N_('Mooo... I mean: yes!'), N_('Now we have fika.')], bad: [N_('In the forest, that would have gone in.'), N_('Typical. Just typical.')], idle: [N_('Nice antlers. No, wait, those are mine.')] },
  zorp: { good: [N_('Take me to your leaderboard!'), N_('Resistance is putt-ile!')], bad: [N_('Your gravity is defective.'), N_('On Blorp, that counts as a win.')], idle: [N_('Is the windmill your king?')] },
};
