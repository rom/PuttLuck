// Everything that is sculpted and is not a golfer: gnomes, flamingos, ghosts,
// trees ... Each model is a recipe of soft shapes (see characters/sdf.js) that
// is turned into meshes once, in a worker, and then shared.
//
// Models stand on y = 0, look towards +z, and are measured in map cells.

import * as T from '../../vendor/three.bundle.js';
import { and, ball, box, bump, can, curve, cut, egg, limb, mesh, noise, Part, place, plane, ring, setGrain, shell } from '../characters/sdf.js';
import { rgb, sculptMaterial } from '../characters/material.js';

const { sin, cos, PI, abs, atan2, min, max, hypot } = Math;
const C = rgb;
const TURN = [PI / 2, 0, 0];

// eyes used all over the place
function eyes(part, x, y, z, r, { col = '#1a1a22', white = '#ffffff', turn = 0.25, look = 0.55, rx } = {}) {
  const w = part('white', { color: white, pattern: 'none', rough: 0.15 }), p = part('pupil', { color: col, pattern: 'none', rough: 0.05 });
  for (const s of [1, -1]) { w.add(ball(s * x, y, z, r), { k: 0.001 }); p.add(egg(s * (x + turn * r * 0.5), y, z + r * 0.62, (rx || r * look), r * look, r * 0.5), { k: 0.001 }); }
}

export const MODELS = {
  /* ------------------------------------------------------------- garden */
  gnome: { box: [-0.36, 0, -0.32, 0.36, 1.02, 0.36], cell: 0.013, make(part) {
    const skin = part('skin', { color: '#f3b890', pattern: 'skin', rough: 0.5 }); skin.add(egg(0, 0.5, 0, 0.13, 0.125, 0.125)).add(ball(0, 0.49, 0.135, 0.044), { k: 0.012, col: C('#ea8566') });
    for (const s of [1, -1]) skin.add(egg(s * 0.135, 0.5, 0, 0.025, 0.045, 0.03), { k: 0.01 }).add(ball(s * 0.085, 0.47, 0.095, 0.04), { k: 0.02, col: C('#ee8d74') }).add(ball(s * 0.185, 0.235, 0.09, 0.045), { k: 0.01 });
    part('hat', { color: '#d9261c', pattern: 'cloth', rough: 0.85 }).add(curve([[0, 0.575, 0, 0.158], [0, 0.7, -0.01, 0.115], [0.012, 0.83, -0.02, 0.066], [0.05, 0.93, -0.03, 0.03], [0.1, 0.965, -0.035, 0.014]])).add(ring(0, 0.555, 0, 0.142, 0.024), { k: 0.01, col: C('#b01a14') });
    part('beard', { color: '#ffffff', pattern: 'hair', c2: '#c9d2e2', rough: 0.9 }).add(egg(0, 0.4, 0.07, 0.125, 0.09, 0.075)).add(curve([[0, 0.36, 0.1, 0.095], [0, 0.26, 0.135, 0.06], [0.01, 0.17, 0.14, 0.012]]), { k: 0.05 }).add(egg(0.06, 0.445, 0.13, 0.06, 0.024, 0.026, [0, 0, -0.3]), { k: 0.01 }).add(egg(-0.06, 0.445, 0.13, 0.06, 0.024, 0.026, [0, 0, 0.3]), { k: 0.01 });
    const coat = part('coat', { color: '#2f63c4', pattern: 'cloth', rough: 0.85 }); coat.add(egg(0, 0.25, 0, 0.175, 0.17, 0.155)).add(can(0, 0.16, 0, 0.185, 0.045, 0.17, 0.02), { k: 0.03 });
    for (const s of [1, -1]) coat.add(curve([[s * 0.13, 0.36, 0, 0.055], [s * 0.215, 0.28, 0.03, 0.052], [s * 0.19, 0.235, 0.075, 0.046]]), { k: 0.03 });
    part('belt', { color: '#4a2a14', pattern: 'leather', rough: 0.5 }).add(ring(0, 0.21, 0, 0.17, 0.02, null, 1, 0.92)).add(egg(0.075, 0.05, 0.04, 0.068, 0.05, 0.105), { k: 0.001 }).add(egg(-0.075, 0.05, 0.04, 0.068, 0.05, 0.105), { k: 0.001 });
    part('gold', { color: '#ffc93a', pattern: 'metal', metal: 0.9, rough: 0.25 }).add(box(0, 0.21, 0.165, 0.034, 0.028, 0.012, 0.008));
    eyes(part, 0.048, 0.535, 0.105, 0.027);
    part('white', {}).add(egg(0.05, 0.578, 0.115, 0.03, 0.011, 0.012, [0, 0, -0.15]), { k: 0.004 }).add(egg(-0.05, 0.578, 0.115, 0.03, 0.011, 0.012, [0, 0, 0.15]), { k: 0.004 });
    part('wood', { color: '#8a5a2c', pattern: 'wood', rough: 0.8 }).add(limb(0.2, 0.02, 0.11, 0.2, 0.6, 0.11, 0.011));
    part('iron', { color: '#9aa4b5', pattern: 'metal', metal: 0.85, rough: 0.35 }).add(box(0.2, 0.67, 0.115, 0.055, 0.07, 0.007, 0.006));
  } },
  topiary: { box: [-0.42, 0, -0.42, 0.42, 1.12, 0.42], cell: 0.019, make(part) {
    const leaf = (f) => bump(f, (x, y, z) => noise(x * 55, y * 55, z * 55) * 0.014 + noise(x * 110, y * 110, z * 110) * 0.007);
    const g = part('hedge', { color: '#3f9a35', pattern: 'fur', c2: '#8fd45a', rough: 0.95 });
    g.add(leaf(egg(0, 0.42, 0, 0.225, 0.22, 0.21))).add(leaf(egg(0, 0.7, 0.03, 0.155, 0.145, 0.15)), { k: 0.03 });
    for (const s of [1, -1]) g.add(leaf(curve([[s * 0.06, 0.8, 0, 0.055], [s * 0.09, 0.95, -0.01, 0.052], [s * 0.13, 1.05, -0.02, 0.028]])), { k: 0.02 }).add(leaf(ball(s * 0.13, 0.33, 0.16, 0.07)), { k: 0.03 }).add(leaf(ball(s * 0.12, 0.48, 0.15, 0.052)), { k: 0.03 });
    g.add(leaf(ball(0, 0.4, -0.22, 0.075)), { k: 0.02 });
    part('nose', { color: '#ff7aa8', pattern: 'none', rough: 0.4 }).add(ball(0, 0.7, 0.185, 0.032)); eyes(part, 0.06, 0.755, 0.15, 0.032);
    part('pot', { color: '#c8643c', pattern: 'leather', rough: 0.8 }).add(can(0, 0.11, 0, 0.17, 0.11, 0.21, 0.015)).add(ring(0, 0.205, 0, 0.2, 0.03), { k: 0.01 });
  } },
  flamingo: { box: [-0.24, 0, -0.34, 0.24, 1.12, 0.36], cell: 0.0125, make(part) {
    const p = part('pink', { color: '#ff6fa5', pattern: 'fur', c2: '#ffb3d0', rough: 0.85 });
    p.add(egg(0, 0.56, -0.03, 0.12, 0.115, 0.19, [0.12, 0, 0])).add(curve([[0, 0.6, 0.12, 0.065], [0, 0.72, 0.2, 0.044], [0, 0.86, 0.15, 0.036], [0, 0.97, 0.09, 0.036], [0, 1.035, 0.13, 0.046]]), { k: 0.04 }).add(egg(0, 1.02, 0.165, 0.052, 0.05, 0.066), { k: 0.02 });
    for (const s of [1, -1]) p.add(egg(s * 0.105, 0.58, -0.06, 0.028, 0.075, 0.16, [0.2, s * 0.12, 0]), { k: 0.01, col: C('#f2478a') }); p.add(curve([[0, 0.6, -0.19, 0.05], [0, 0.64, -0.27, 0.035], [0, 0.7, -0.32, 0.012]]), { k: 0.03, col: C('#f2478a') });
    part('beak', { color: '#fff1d0', pattern: 'none', rough: 0.35 }).add(curve([[0, 1.015, 0.21, 0.032], [0, 0.995, 0.265, 0.026], [0, 0.95, 0.295, 0.016]])).add(curve([[0, 0.965, 0.289, 0.02], [0, 0.93, 0.297, 0.008]]), { k: 0.004, col: C('#1c1c22') });
    const l = part('legs', { color: '#ff8fb0', pattern: 'skin', rough: 0.5 }, 0.0105); l.add(limb(0.02, 0.5, 0, 0.02, 0.27, -0.03, 0.013)).add(ball(0.02, 0.27, -0.03, 0.022), { k: 0.008 }).add(limb(0.02, 0.27, -0.03, 0.015, 0.02, 0, 0.0125), { k: 0.004 }).add(limb(-0.05, 0.47, -0.02, -0.06, 0.32, 0.05, 0.0125)).add(limb(-0.06, 0.32, 0.05, 0, 0.32, -0.07, 0.012), { k: 0.004 });
    for (const a of [-0.5, 0, 0.5]) l.add(limb(0.015, 0.016, 0, 0.015 + sin(a) * 0.09, 0.012, cos(a) * 0.09, 0.012, 0.01), { k: 0.01 });
    eyes(part, 0.042, 1.04, 0.175, 0.021);
    part('can', { color: '#2b2b33', pattern: 'none', rough: 0.1 }, 0.0105).add(ring(0.045, 1.04, 0.2, 0.026, 0.006, [PI / 2, 0, -0.5])).add(ring(-0.045, 1.04, 0.2, 0.026, 0.006, [PI / 2, 0, 0.5]));
  } },
  gopher: { box: [-0.3, -0.12, -0.28, 0.3, 0.62, 0.34], cell: 0.0135, make(part) {
    const f = part('fur', { color: '#9a6334', pattern: 'fur', c2: '#d9a566', rough: 0.95 });
    f.add(egg(0, 0.1, 0, 0.19, 0.24, 0.17)).add(egg(0, 0.34, 0.03, 0.165, 0.145, 0.15), { k: 0.05 }).add(egg(0.055, 0.285, 0.15, 0.065, 0.05, 0.055), { k: 0.02, col: C('#e9c99a') }).add(egg(-0.055, 0.285, 0.15, 0.065, 0.05, 0.055), { k: 0.02, col: C('#e9c99a') }).add(egg(0, 0.08, 0.08, 0.13, 0.17, 0.11), { k: 0.03, col: C('#e9c99a') });
    for (const s of [1, -1]) f.add(egg(s * 0.13, 0.45, -0.01, 0.045, 0.045, 0.025), { k: 0.015 }).add(curve([[s * 0.17, 0.17, 0.04, 0.05], [s * 0.21, 0.1, 0.13, 0.042], [s * 0.15, 0.06, 0.2, 0.045]]), { k: 0.02 });
    part('nose', { color: '#ff7a8c', pattern: 'none', rough: 0.25 }).add(egg(0, 0.325, 0.2, 0.034, 0.024, 0.022)); part('teeth', { color: '#fffbe8', pattern: 'none', rough: 0.2 }, 0.011).add(box(0.017, 0.215, 0.185, 0.0155, 0.038, 0.011, 0.007)).add(box(-0.017, 0.215, 0.185, 0.0155, 0.038, 0.011, 0.007), { k: 0.001 });
    eyes(part, 0.066, 0.4, 0.135, 0.042);
    part('helmet', { color: '#ffd21f', pattern: 'none', rough: 0.3 }).add(cut(egg(0, 0.44, 0, 0.155, 0.13, 0.145), plane(0, 1, 0, 0.47))).add(can(0, 0.475, 0.012, 0.18, 0.012, 0.17, 0.008), { k: 0.01 }).add(can(0, 0.53, 0.115, 0.035, 0.02, 0.035, 0.008, [PI / 2 - 0.3, 0, 0]), { k: 0.004, col: C('#555c6b') });
    part('lamp', { color: '#fffbd0', pattern: 'none', rough: 0.1, emissive: '#fff0a0', emissiveIntensity: 1.5 }).add(ball(0, 0.535, 0.135, 0.026));
  } },
  teapot: { box: [-0.72, 0, -0.42, 0.7, 0.95, 0.42], cell: 0.02, make(part) {
    const p = part('china', { color: '#fdfcf6', pattern: 'none', rough: 0.12, clearcoat: 1 }), blue = C('#2d5fc9');
    p.add(cut(shell(egg(0, 0.38, 0, 0.36, 0.32, 0.36), 0.02), and(can(-0.35, 0.15, 0, 0.17, 0.3, 0.17, 0.001, [0, 0, PI / 2]), plane(1, 0, 0, 0)))).add(can(0, 0.03, 0, 0.22, 0.03, 0.2, 0.012), { k: 0.02, col: blue }).add(curve([[0.28, 0.32, 0, 0.09], [0.44, 0.4, 0, 0.065], [0.52, 0.55, 0, 0.05], [0.6, 0.63, 0, 0.042]]), { k: 0.05 }).add(ring(0.6, 0.635, 0, 0.042, 0.012, [0, 0, -0.75]), { k: 0.004, col: blue });
    p.add(curve([[-0.3, 0.56, 0, 0.032], [-0.5, 0.64, 0, 0.035], [-0.6, 0.52, 0, 0.035], [-0.5, 0.36, 0, 0.032], [-0.34, 0.33, 0, 0.03]]), { k: 0.03, col: blue }).add(can(0, 0.7, 0, 0.17, 0.02, 0.1, 0.012), { k: 0.02, col: blue }).add(ball(0, 0.77, 0, 0.045), { k: 0.02, col: C('#ffd23a') });
    p.add(ring(0, 0.52, 0, 0.332, 0.011), { k: 0.004, col: blue }); for (let i = 0; i < 9; i++) { const a = 0.5 + i * 0.62, r = 0.375; if (abs(a - PI * 1.5) > 0.6) for (let k = 0; k < 5; k++) p.add(ball(sin(a) * (r - 0.0) * 0.99 + cos(a) * cos(k * 1.257) * 0.034, 0.4 + sin(k * 1.257) * 0.034, cos(a) * r * 0.99 - sin(a) * cos(k * 1.257) * 0.034, 0.02), { k: 0.003, col: C(i % 2 ? '#e8447c' : '#3a72e0') }); }
  } },
  tree: { box: [-1.25, 0, -1.25, 1.25, 3.0, 1.25], cell: 0.055, make(part) {
    const leaf = (f) => bump(f, (x, y, z) => noise(x * 17, y * 17, z * 17) * 0.055 + noise(x * 38, y * 38, z * 38) * 0.026);
    const g = part('leaves', { color: '#4fa83a', pattern: 'fur', c2: '#b6e35e', scale: 0.4, rough: 0.95 });
    g.add(leaf(ball(0, 2.05, 0, 0.72))).add(leaf(ball(0.55, 1.75, 0.2, 0.5)), { k: 0.12 }).add(leaf(ball(-0.52, 1.8, 0.15, 0.52)), { k: 0.12 }).add(leaf(ball(0.1, 1.72, 0.55, 0.45)), { k: 0.12 }).add(leaf(ball(0, 1.75, -0.5, 0.5)), { k: 0.12 }).add(leaf(ball(0.2, 2.5, 0.05, 0.42)), { k: 0.12, col: C('#7cc94a') });
    part('bark', { color: '#7a4d2a', pattern: 'wood', scale: 0.4, rough: 0.95 }, 0.04).add(curve([[0, -0.05, 0, 0.2], [0.03, 0.35, 0, 0.125], [0, 0.9, 0.02, 0.11], [0, 1.5, 0, 0.12]])).add(curve([[0, 1.0, 0, 0.07], [0.3, 1.35, 0.1, 0.05], [0.45, 1.6, 0.1, 0.04]]), { k: 0.05 }).add(curve([[0.05, 0.1, 0.05, 0.1], [0.22, 0, 0.15, 0.06]]), { k: 0.08 }).add(curve([[-0.05, 0.1, 0, 0.1], [-0.25, 0, 0.05, 0.05]]), { k: 0.08 });
  } },
  bush: { box: [-0.62, 0, -0.55, 0.62, 0.8, 0.55], cell: 0.036, make(part) {
    const leaf = (f) => bump(f, (x, y, z) => noise(x * 26, y * 26, z * 26) * 0.032 + noise(x * 60, y * 60, z * 60) * 0.015);
    const g = part('leaves', { color: '#3c9440', pattern: 'fur', c2: '#9adf5e', scale: 0.6, rough: 0.95 });
    g.add(leaf(ball(0, 0.32, 0, 0.35))).add(leaf(ball(0.3, 0.22, 0.08, 0.25)), { k: 0.08 }).add(leaf(ball(-0.3, 0.24, 0.05, 0.27)), { k: 0.08 }).add(leaf(ball(0.05, 0.2, 0.25, 0.24)), { k: 0.08 });
    const f = part('bloom', { color: '#ff5fa2', pattern: 'none', rough: 0.6 }, 0.02); for (let i = 0; i < 15; i++) { const a = i * 2.4, b = 0.25 + (i % 5) * 0.23; f.add(egg(sin(a) * cos(b) * 0.46, 0.27 + sin(b) * 0.33, cos(a) * cos(b) * 0.38, 0.045, 0.04, 0.045), { k: 0.002, col: C(['#ff5fa2', '#ffffff', '#ffd23f'][i % 3]) }); }
  } },
  cottage: { box: [-2.4, 0, -1.9, 2.4, 3.9, 2.0], cell: 0.06, make(part) {
    part('wall', { color: '#fff3d6', pattern: 'cloth', scale: 0.4, rough: 0.95 }).add(box(0, 0.95, 0, 1.6, 1, 1.15, 0.08)).add(and(box(0, 2.2, 0, 1.5, 1.0, 1.1, 0.04), and(plane(0, 0.72, 0.7, 2.05), plane(0, 0.72, -0.7, 2.05))), { k: 0.05 });
    const roof = part('thatch', { color: '#d8a24a', pattern: 'hair', c2: '#8a5c1c', scale: 0.25, rough: 1 }); for (const s of [1, -1]) roof.add(bump(box(0, 2.55, s * 0.78, 2.05, 0.13, 1.2, 0.12, [s * 0.78, 0, 0]), (x, y, z) => sin(x * 9) * 0.02 + noise(x * 12, y * 12, z * 12) * 0.02), { k: 0.14 }); roof.add(limb(-1.95, 3.3, 0, 1.95, 3.3, 0, 0.17), { k: 0.1 });
    part('chimney', { color: '#b4553a', pattern: 'leather', scale: 0.3, rough: 0.9 }, 0.045).add(box(0.95, 3.2, 0.2, 0.2, 0.65, 0.2, 0.04)).add(box(0.95, 3.78, 0.2, 0.26, 0.07, 0.26, 0.03), { k: 0.01 });
    const w = part('wood', { color: '#3f8f6b', pattern: 'wood', scale: 0.3, rough: 0.7 }, 0.04); w.add(box(0, 0.7, 1.16, 0.38, 0.68, 0.05, 0.03)); w.add(and(can(0, 1.35, 1.16, 0.38, 0.05, 0.38, 0.02, TURN), plane(0, -1, 0, -1.3)), { k: 0.01 });
    for (const s of [1, -1]) { w.add(ring(s * 1.0, 1.1, 1.16, 0.31, 0.055, TURN)).add(box(s * 1.0, 1.1, 1.19, 0.03, 0.3, 0.03, 0.01), { k: 0.004 }).add(box(s * 1.0, 1.1, 1.19, 0.3, 0.03, 0.03, 0.01), { k: 0.004 }).add(box(s * 1.0, 0.68, 1.28, 0.4, 0.09, 0.11, 0.03), { k: 0.01, col: C('#a8673a') }); }
    part('glass', { color: '#ffe9a0', pattern: 'none', rough: 0.1, emissive: '#ffc95a', emissiveIntensity: 0.5 }).add(can(1.0, 1.1, 1.15, 0.28, 0.02, 0.28, 0.01, TURN)).add(can(-1.0, 1.1, 1.15, 0.28, 0.02, 0.28, 0.01, TURN));
    const f = part('flowers', { color: '#ff4f7d', pattern: 'none', rough: 0.7 }, 0.035); for (let i = 0; i < 12; i++) f.add(ball((i < 6 ? 1 : -1) * (0.68 + (i % 6) * 0.13), 0.81 + (i % 2) * 0.04, 1.3 + (i % 3) * 0.03, 0.07), { k: 0.002, col: C(['#ff4f7d', '#ffd23f', '#b06bff'][i % 3]) });
    part('gold', { color: '#ffd23f', pattern: 'metal', metal: 0.9, rough: 0.2 }, 0.03).add(ball(0.25, 0.7, 1.24, 0.045));
  } },
  /* ------------------------------------------------------------- pirate */
  barrel: { box: [-0.34, 0, -0.34, 0.34, 0.76, 0.34], cell: 0.0165, make(part) {
    part('oak', { color: '#a8693a', pattern: 'wood', rough: 0.75 }).add(bump((x, y, z) => (hypot(x, z) - (0.27 - (y - 0.36) * (y - 0.36) * 0.42)) * 0.95, (x, y, z) => -max(0, abs(sin(atan2(x, z) * 7)) < 0.12 ? 0.006 : 0))).sub((x, y, z) => -(abs(y - 0.36) - 0.345)).sub(can(0, 0.74, 0, 0.2, 0.05, 0.2, 0.005));
    const i = part('iron', { color: '#4c525e', pattern: 'metal', metal: 0.8, rough: 0.45 }); for (const y of [0.1, 0.25, 0.47, 0.62]) i.add(ring(0, y, 0, 0.268 - (y - 0.36) ** 2 * 0.42, 0.017));
    part('mark', { color: '#f5efdc', pattern: 'none', rough: 0.7 }, 0.012).add(egg(0, 0.4, 0.262, 0.05, 0.045, 0.02)).add(box(0, 0.35, 0.262, 0.028, 0.025, 0.016, 0.01), { k: 0.01 }).add(limb(-0.09, 0.29, 0.262, 0.09, 0.36, 0.262, 0.013), { k: 0.002 }).add(limb(0.09, 0.29, 0.262, -0.09, 0.36, 0.262, 0.013), { k: 0.002 }).sub(ball(0.02, 0.4, 0.285, 0.015)).sub(ball(-0.02, 0.4, 0.285, 0.015));
  } },
  anchor: { box: [-0.36, -0.36, -0.1, 0.36, 0.44, 0.1], cell: 0.0155, make(part) {
    part('iron', { color: '#5d6778', pattern: 'metal', metal: 0.85, rough: 0.4 }).add(limb(0, -0.25, 0, 0, 0.28, 0, 0.042, 0.034)).add(ring(0, 0.35, 0, 0.055, 0.02, TURN), { k: 0.01 }).add(limb(-0.17, 0.2, 0, 0.17, 0.2, 0, 0.026), { k: 0.01 }).add(curve([[-0.29, 0, 0, 0.026], [-0.23, -0.17, 0, 0.038], [0, -0.28, 0, 0.05], [0.23, -0.17, 0, 0.038], [0.29, 0, 0, 0.026]]), { k: 0.02 }).add(egg(0.285, 0.02, 0, 0.06, 0.05, 0.026, [0, 0, -0.5]), { k: 0.01 }).add(egg(-0.285, 0.02, 0, 0.06, 0.05, 0.026, [0, 0, 0.5]), { k: 0.01 }).add(ball(0.17, 0.2, 0, 0.036), { k: 0.004, col: C('#c23a2c') }).add(ball(-0.17, 0.2, 0, 0.036), { k: 0.004, col: C('#c23a2c') });
  } },
  tentacle: { box: [-0.3, -0.2, -0.3, 0.42, 1.3, 0.5], cell: 0.0165, make(part) {
    const P = [[0, -0.15, 0, 0.17], [0, 0.2, -0.05, 0.145], [0.02, 0.55, -0.06, 0.112], [0.05, 0.85, 0.02, 0.08], [0.09, 1.05, 0.15, 0.056], [0.12, 1.06, 0.3, 0.04], [0.12, 0.93, 0.36, 0.028], [0.11, 0.87, 0.28, 0.018]];
    const p = part('flesh', { color: '#8d4fd0', pattern: 'leather', rough: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.2, rim: '#ff7ae0' }); p.add(curve(P)).add(place(egg(0, 0, 0, 0.062, 0.5, 0.05), 0, 0.36, 0.062, [-0.06, 0, 0]), { k: 0.02, col: C('#ffc2dc') });
    const s = part('cups', { color: '#ffd7e6', pattern: 'none', rough: 0.35 }, 0.0125); for (let i = 0; i < 7; i++) { const y = 0.06 + i * 0.12, r = 0.036 - i * 0.003, z = [0.118, 0.105, 0.09, 0.075, 0.062, 0.062, 0.085][i]; for (const k of [1, -1]) s.add(ring(k * (0.058 - i * 0.004) + i * 0.006, y, z + 0.012, r * 0.75, r * 0.38, TURN)); }
    for (let i = 0; i < 9; i++) p.add(ball(sin(i * 2.1) * 0.13, 0.05 + i * 0.09, -0.05 - abs(cos(i * 2.1)) * (0.12 - i * 0.008), 0.02), { k: 0.012, col: C('#5a2b9c') });
  } },
  palm: { box: [-1.5, 0, -1.5, 1.5, 3.3, 1.5], cell: 0.045, make(part) {
    part('bark', { color: '#a87b4a', pattern: 'wood', scale: 0.4, rough: 0.95 }).add(bump(curve([[0, -0.1, 0, 0.17], [0.12, 0.7, 0, 0.115], [0.32, 1.5, 0.04, 0.1], [0.4, 2.35, 0.05, 0.095]]), (x, y) => (sin(y * 34) > 0.3 ? 0.012 : -0.008)));
    const g = part('frond', { color: '#3f9d3c', pattern: 'hair', c2: '#a4dc4c', scale: 0.4, rough: 0.8 }, 0.032);
    for (let i = 0; i < 9; i++) { const a = i * 0.698 + 0.2, c = cos(a), s = sin(a), up = i % 2 ? 0.26 : 0.02, L = i % 2 ? 0.95 : 1.12; const f = (x, y, z) => { const X = x - 0.4, Z = z - 0.05, u = X * c + Z * s, v = -X * s + Z * c, k = min(1, max(0, u / L)); const h = 2.42 + up * sin(k * PI) + k * 0.22 - k * k * 0.95, w = 0.2 * Math.pow(sin(min(1, k * 0.93 + 0.07) * PI), 0.7) * (0.84 + 0.16 * sin(u * 42)); const dy = y - h + abs(v) * 0.55, du = max(-u, u - L, 0); return hypot(max(abs(v) - w, 0), max(abs(dy) - 0.022, 0), du) * 0.75 - 0.012; }; g.add(f, { k: 0.02 }); }
    const n = part('nuts', { color: '#6b4020', pattern: 'fur', rough: 0.9 }, 0.03); for (const [x, y, z] of [[0.5, 2.28, 0.15], [0.3, 2.27, 0.14], [0.42, 2.26, -0.09]]) n.add(ball(x, y, z, 0.105), { k: 0.002 });
  } },
  chest: { box: [-0.5, 0, -0.36, 0.5, 0.78, 0.4], cell: 0.021, make(part) {
    part('oak', { color: '#96562a', pattern: 'wood', rough: 0.7 }).add(box(0, 0.19, 0, 0.42, 0.19, 0.26, 0.02)).add(and(shell(can(0, 0.52, -0.2, 0.26, 0.42, 0.26, 0.01, [0, 0, PI / 2]), 0.022), plane(0, -0.55, 0.83, 0.12 - 0.28)), { k: 0.004 });
    const g = part('gold', { color: '#ffc83a', pattern: 'metal', metal: 0.95, rough: 0.22 }); for (const x of [-0.36, 0.36]) g.add(box(x, 0.19, 0, 0.035, 0.2, 0.275, 0.01)); g.add(box(0, 0.36, 0, 0.435, 0.022, 0.275, 0.01), { k: 0.004 }).add(box(0, 0.29, 0.27, 0.06, 0.07, 0.02, 0.01), { k: 0.002 });
    for (let i = 0; i < 40; i++) { const a = i * 2.4, r = 0.03 + (i / 40) * 0.24; g.add(can(cos(a) * r * 1.35, 0.38 + (1 - i / 40) * 0.1 + (i % 3) * 0.01, sin(a) * r * 0.85, 0.05, 0.009, 0.05, 0.004, [sin(i) * 0.7, 0, cos(i * 1.7) * 0.7]), { k: 0.002 }); }
    const j = part('gems', { color: '#ff3b6b', pattern: 'none', rough: 0.05, clearcoat: 1 }, 0.014); [[0.12, 0.5, 0.06, '#ff2f5e'], [-0.15, 0.47, 0.1, '#2fd9ff'], [0, 0.46, 0.17, '#54ff8a']].forEach(([x, y, z, c]) => j.add(egg(x, y, z, 0.04, 0.034, 0.04), { col: C(c), k: 0.001 }));
  } },
  rock: { box: [-0.8, -0.2, -0.7, 0.8, 0.85, 0.7], cell: 0.045, make(part) {
    part('stone', { color: '#ffffff', pattern: 'leather', scale: 0.4, rough: 0.95 }).add(bump(egg(0, 0.1, 0, 0.6, 0.5, 0.48), (x, y, z) => noise(x * 4, y * 4, z * 4) * 0.09 + abs(noise(x * 9 + 3, y * 9, z * 9)) * 0.04)).add(bump(egg(0.32, 0.06, 0.25, 0.32, 0.26, 0.28), (x, y, z) => noise(x * 6, y * 6, z * 6) * 0.06), { k: 0.03 });
  } },
  /* ------------------------------------------------------------- candy */
  cupcake: { box: [-0.42, 0, -0.42, 0.42, 0.86, 0.42], cell: 0.017, make(part) {
    part('paper', { color: '#5fd0f0', pattern: 'none', rough: 0.7 }).add(bump(can(0, 0.15, 0, 0.215, 0.15, 0.3, 0.012), (x, y, z) => sin(atan2(x, z) * 22) * 0.013));
    const swirl = []; for (let i = 0; i <= 26; i++) { const k = i / 26, a = k * PI * 5.4, r = 0.235 * (1 - k) ** 0.85; swirl.push([cos(a) * r, 0.34 + k * 0.33, sin(a) * r, 0.085 * (1 - k * 0.72)]); }
    const f = part('frosting', { color: '#ff9ac8', pattern: 'none', rough: 0.35, clearcoat: 0.5 }); f.add(can(0, 0.33, 0, 0.27, 0.05, 0.2, 0.03)).add(curve(swirl, 2), { k: 0.012 });
    part('cherry', { color: '#e3122d', pattern: 'none', rough: 0.08, clearcoat: 1 }).add(ball(0, 0.725, 0, 0.062)); part('stem', { color: '#3c7a28', pattern: 'none' }, 0.0105).add(curve([[0, 0.76, 0, 0.011], [0.02, 0.81, 0, 0.0105], [0.06, 0.84, 0.01, 0.0105]]));
    const s = part('sprinkles', { color: '#ffe14d', pattern: 'none', rough: 0.3 }, 0.0105), cols = ['#ffe14d', '#4dd2ff', '#ffffff', '#8cff5a', '#a35cff']; for (let i = 0; i < 34; i++) { const a = i * 2.4, k = (i + 1) / 36, r = 0.315 * (1 - k) ** 0.7, y = 0.36 + k * 0.32; s.add(limb(cos(a) * r - 0.014, y + 0.01, sin(a) * r, cos(a) * r + 0.014, y + 0.02, sin(a) * r + sin(i) * 0.014, 0.0115), { k: 0.001, col: C(cols[i % 5]) }); }
    eyes(part, 0.075, 0.2, 0.245, 0.042); part('pupil', {}).add(curve([[-0.045, 0.125, 0.232, 0.01], [0, 0.103, 0.236, 0.012], [0.045, 0.125, 0.232, 0.01]]));
  } },
  gummy: { box: [-0.36, 0, -0.26, 0.36, 0.84, 0.3], cell: 0.0165, make(part) {
    const g = part('jelly', { color: '#ffffff', pattern: 'none', rough: 0.12, clearcoat: 1, transparent: true, opacity: 0.86, emissive: '#ffffff', emissiveIntensity: 0.06 }); g.add(egg(0, 0.29, 0, 0.205, 0.23, 0.165)).add(egg(0, 0.6, 0.015, 0.165, 0.15, 0.14), { k: 0.04 }).add(egg(0, 0.555, 0.13, 0.075, 0.058, 0.055), { k: 0.02 });
    for (const s of [1, -1]) g.add(ball(s * 0.125, 0.73, 0, 0.062), { k: 0.015 }).add(egg(s * 0.17, 0.37, 0.12, 0.065, 0.06, 0.095, [0.3, 0, 0]), { k: 0.02 }).add(egg(s * 0.125, 0.09, 0.1, 0.085, 0.085, 0.13), { k: 0.02 });
    part('pupil', { color: '#40102c', pattern: 'none', rough: 0.1 }, 0.011).add(ball(0.06, 0.63, 0.135, 0.02)).add(ball(-0.06, 0.63, 0.135, 0.02)).add(egg(0, 0.585, 0.185, 0.024, 0.016, 0.012)).add(curve([[-0.04, 0.535, 0.175, 0.0105], [0, 0.518, 0.183, 0.0105], [0.04, 0.535, 0.175, 0.0105]]));
  } },
  ginger: { box: [-1.9, 0, -1.6, 1.9, 3.2, 1.6], cell: 0.052, make(part) {
    part('biscuit', { color: '#b8703a', pattern: 'leather', scale: 0.5, rough: 0.85 }).add(box(0, 0.8, 0, 1.25, 0.85, 0.95, 0.06)).add(and(box(0, 1.95, 0, 1.2, 0.9, 0.92, 0.04), and(plane(0.74, 0.67, 0, 1.78), plane(-0.74, 0.67, 0, 1.78))), { k: 0.03 });
    const r = part('roof', { color: '#7c4322', pattern: 'leather', scale: 0.5, rough: 0.8 }); for (const s of [1, -1]) r.add(box(s * 0.72, 2.05, 0, 1.15, 0.09, 1.25, 0.05, [0, 0, s * -0.835]), { k: 0.04 });
    const ic = part('icing', { color: '#ffffff', pattern: 'none', rough: 0.35, clearcoat: 0.4 }, 0.04); for (const z of [1.22, -1.22]) for (const s of [1, -1]) for (let i = 0; i < 9; i++) ic.add(ball(s * (0.08 + i * 0.185), 2.82 - i * 0.205, z, 0.105), { k: 0.05 }); for (let i = 0; i < 13; i++) ic.add(ball(0, 2.84, -1.2 + i * 0.2, 0.12), { k: 0.06 });
    for (const s of [1, -1]) ic.add(box(s * 0.75, 0.95, 0.96, 0.24, 0.24, 0.02, 0.02), { k: 0.004 }).add(curve([[s * 1.27, 0.05, 0.95, 0.06], [s * 1.27, 1.5, 0.95, 0.06]]), { k: 0.01 }); ic.add(ring(0, 2.0, 0.93, 0.2, 0.04, TURN), { k: 0.01 });
    part('glass', { color: '#ffd76a', pattern: 'none', rough: 0.1, emissive: '#ffb02a', emissiveIntensity: 0.7 }).add(box(0.75, 0.95, 0.975, 0.18, 0.18, 0.02, 0.02)).add(box(-0.75, 0.95, 0.975, 0.18, 0.18, 0.02, 0.02)).add(can(0, 2.0, 0.93, 0.18, 0.02, 0.18, 0.01, TURN));
    part('door', { color: '#e63a5c', pattern: 'none', rough: 0.3, clearcoat: 1 }).add(box(0, 0.55, 0.96, 0.28, 0.55, 0.04, 0.04)).add(can(0, 1.08, 0.96, 0.28, 0.04, 0.28, 0.02, TURN), { k: 0.02 });
    const s = part('smarties', { color: '#fff', pattern: 'none', rough: 0.15, clearcoat: 1 }, 0.034), cols = ['#ff3b5c', '#ffd23f', '#3fb6ff', '#59d64c', '#b05cff', '#ff8a2a']; let n = 0; for (const k of [1, -1]) for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const t = 0.3 + i * 0.4; s.add(egg(k * (0.05 + t * 0.67 + 0.07), 2.93 - t * 0.74 - 0.0, -0.9 + j * 0.6, 0.12, 0.05, 0.12, [0, 0, k * -0.835]), { k: 0.001, col: C(cols[n++ % 6]) }); } for (let i = 0; i < 6; i++) s.add(egg(-0.42 + (i % 2) * 0.84, 0.25 + (i >> 1) * 0.42, 0.97, 0.075, 0.075, 0.04), { k: 0.001, col: C(cols[i]) });
  } },
  floss: { box: [-0.8, 0, -0.8, 0.8, 2.3, 0.8], cell: 0.045, make(part) {
    const f = (g) => bump(g, (x, y, z) => noise(x * 13, y * 13, z * 13) * 0.05); part('sugar', { color: '#ffffff', pattern: 'hair', c2: '#ffffff', scale: 0.4, rough: 1 }).add(f(ball(0, 1.55, 0, 0.52))).add(f(ball(0.32, 1.3, 0.1, 0.36)), { k: 0.12 }).add(f(ball(-0.33, 1.32, 0.05, 0.36)), { k: 0.12 }).add(f(ball(0, 1.28, 0.33, 0.33)), { k: 0.12 }).add(f(ball(0.05, 1.9, 0, 0.32)), { k: 0.12 });
    part('stick', { color: '#fff6e2', pattern: 'wood', rough: 0.8 }, 0.03).add(limb(0, -0.1, 0, 0, 1.2, 0, 0.065));
  } },
  /* ------------------------------------------------------------- haunt */
  grave: { box: [-0.5, 0, -0.18, 0.5, 0.92, 0.2], cell: 0.018, make(part) {
    const s = part('stone', { color: '#8d93a4', pattern: 'leather', rough: 0.95 }); s.add(bump(box(0, 0.36, 0, 0.36, 0.36, 0.09, 0.03), (x, y, z) => noise(x * 14, y * 14, z * 14) * 0.008)).add(can(0, 0.55, 0, 0.36, 0.09, 0.36, 0.03, TURN), { k: 0.02 }).add(box(0, 0.05, 0, 0.45, 0.06, 0.15, 0.03), { k: 0.02 });
    for (const [x, y, a, b] of [[-0.17, 0.6, 0.014, 0.075], [-0.12, 0.655, 0.045, 0.013], [-0.12, 0.6, 0.045, 0.013], [-0.085, 0.625, 0.013, 0.03], [-0.1, 0.555, 0.013, 0.035], [0, 0.6, 0.014, 0.075], [0.09, 0.6, 0.014, 0.075], [0.135, 0.655, 0.045, 0.013], [0.135, 0.6, 0.045, 0.013], [0.17, 0.627, 0.013, 0.03]]) s.sub(box(x, y, 0.1, a, b, 0.03, 0.004), { k: 0.004 });
    const m = part('moss', { color: '#5f9a3e', pattern: 'fur', c2: '#a8d85a', rough: 1 }); m.add(bump(egg(0.28, 0.82, 0, 0.13, 0.045, 0.1, [0, 0, -0.7]), (x, y, z) => noise(x * 40, y * 40, z * 40) * 0.012)).add(bump(egg(-0.3, 0.1, 0.1, 0.12, 0.05, 0.07), (x, y, z) => noise(x * 40, y * 40, z * 40) * 0.012));
  } },
  ghost: { box: [-0.42, 0, -0.36, 0.42, 1.12, 0.42], cell: 0.0185, make(part) {
    const g = part('sheet', { color: '#eef6ff', pattern: 'cloth', rough: 0.6, transparent: true, opacity: 0.9, emissive: '#8fc4ff', emissiveIntensity: 0.35 }); g.add(bump((x, y, z) => { const a = atan2(x, z), k = max(0, 0.72 - y), r = 0.225 + k * 0.17 + sin(a * 6) * 0.03 * k; return max((hypot(x, z) - r) * 0.8, 0.1 + sin(a * 6) * 0.05 - y, y - 0.78); }, () => 0)).add(egg(0, 0.76, 0, 0.225, 0.27, 0.215), { k: 0.05 });
    for (const s of [1, -1]) g.add(curve([[s * 0.2, 0.62, 0.05, 0.08], [s * 0.31, 0.68, 0.16, 0.062], [s * 0.33, 0.62, 0.26, 0.05]]), { k: 0.05 });
    const d = part('dark', { color: '#1b1730', pattern: 'none', rough: 0.2 }); d.add(egg(0.085, 0.82, 0.19, 0.045, 0.065, 0.035)).add(egg(-0.085, 0.82, 0.19, 0.045, 0.065, 0.035)).add(egg(0, 0.67, 0.215, 0.055, 0.075, 0.03)); part('glint', { color: '#fff', pattern: 'none' }, 0.011).add(ball(0.1, 0.845, 0.222, 0.0145)).add(ball(-0.07, 0.845, 0.222, 0.0145)); part('blush', { color: '#ff9ec2', pattern: 'none' }).add(egg(0.15, 0.74, 0.17, 0.032, 0.02, 0.02)).add(egg(-0.15, 0.74, 0.17, 0.032, 0.02, 0.02));
  } },
  pumpkin: { box: [-0.42, 0, -0.42, 0.42, 0.76, 0.42], cell: 0.018, make(part) {
    const p = part('rind', { color: '#ff7a12', pattern: 'none', rough: 0.45 }); const rib = (x, y, z) => { const a = atan2(x, z), r = 0.3 * (1 + 0.075 * abs(cos(a * 5)) - 0.05); const q = hypot(x, z); return (hypot(q / r, (y - 0.27) / 0.25) - 1) * 0.22; }; p.add(cut(rib, (x, y, z) => hypot(x / 0.24, (y - 0.27) / 0.19, z / 0.24) * 0.2 - 0.2));
    const tri = (x, y) => and(and(plane(0.86, 0.5, 0, 0.86 * x + 0.5 * y + 0.036), plane(-0.86, 0.5, 0, -0.86 * x + 0.5 * y + 0.036)), plane(0, -1, 0, -y + 0.036));
    const front = plane(0, 0, -1, -0.05); p.sub(and(tri(0.1, 0.33), front), { k: 0.004 }).sub(and(tri(-0.1, 0.33), front), { k: 0.004 }).sub(and(cut(can(0, 0.24, 0.25, 0.15, 0.2, 0.15, 0.004, TURN), can(0, 0.31, 0.25, 0.17, 0.3, 0.17, 0.004, TURN)), front), { k: 0.004 });
    part('glow', { color: '#ffe26a', pattern: 'none', emissive: '#ffb020', emissiveIntensity: 2.4 }).add(egg(0, 0.27, 0, 0.225, 0.175, 0.225)); part('stem', { color: '#5a7a2a', pattern: 'wood', rough: 0.9 }).add(curve([[0, 0.48, 0, 0.05], [0.01, 0.57, 0, 0.036], [0.06, 0.65, 0.01, 0.032]]));
  } },
  spider: { box: [-0.36, 0, -0.42, 0.36, 0.62, 0.42], cell: 0.0155, make(part) {
    part('fur', { color: '#3b2a55', pattern: 'fur', c2: '#7a5cb0', rough: 0.95 }).add(egg(0, 0.32, -0.1, 0.2, 0.18, 0.23)).add(egg(0, 0.28, 0.16, 0.135, 0.12, 0.125), { k: 0.03 }); const e = part('white', { color: '#fff', pattern: 'none', rough: 0.1 }), p = part('pupil', { color: '#c01030', pattern: 'none', rough: 0.1 });
    for (const [x, y, z, r] of [[0.06, 0.34, 0.25, 0.042], [-0.06, 0.34, 0.25, 0.042], [0.12, 0.29, 0.23, 0.026], [-0.12, 0.29, 0.23, 0.026], [0.035, 0.265, 0.275, 0.02], [-0.035, 0.265, 0.275, 0.02]]) { e.add(ball(x, y, z, r), { k: 0.001 }); p.add(ball(x * 1.05, y, z + r * 0.75, r * 0.5), { k: 0.001 }); }
    part('fang', { color: '#ffffff', pattern: 'none', rough: 0.2 }).add(limb(0.035, 0.22, 0.27, 0.03, 0.15, 0.285, 0.018, 0.006)).add(limb(-0.035, 0.22, 0.27, -0.03, 0.15, 0.285, 0.018, 0.006)); part('hat', { color: '#c8263c', pattern: 'cloth' }).add(can(0, 0.415, 0.15, 0.1, 0.012, 0.1, 0.006, [-0.1, 0, 0])).add(can(0, 0.48, 0.145, 0.06, 0.06, 0.066, 0.01, [-0.1, 0, 0]), { k: 0.004 });
  } },
  deadtree: { box: [-1.2, 0, -0.9, 1.3, 3.0, 0.9], cell: 0.042, make(part) {
    const b = part('bark', { color: '#4a3d50', pattern: 'wood', scale: 0.4, rough: 1 }); b.add(curve([[0, -0.1, 0, 0.26], [0.05, 0.5, 0, 0.17], [-0.06, 1.1, 0.04, 0.14], [0.06, 1.7, 0, 0.1], [0.02, 2.3, 0.02, 0.06], [0.16, 2.85, 0, 0.02]]));
    for (const l of [[[0, 1.1, 0, 0.1], [0.45, 1.5, 0.1, 0.07], [0.7, 1.45, 0.15, 0.05], [1.05, 1.85, 0.1, 0.02]], [[0, 1.35, 0, 0.09], [-0.45, 1.7, -0.1, 0.06], [-0.6, 2.1, -0.15, 0.045], [-1.0, 2.35, -0.1, 0.018]], [[0.45, 1.5, 0.1, 0.05], [0.5, 1.95, 0.2, 0.036], [0.75, 2.3, 0.25, 0.016]], [[0.05, 1.8, 0, 0.06], [0.35, 2.2, -0.2, 0.04], [0.5, 2.65, -0.35, 0.016]], [[-0.55, 1.9, -0.1, 0.04], [-0.35, 2.35, 0.1, 0.03], [-0.45, 2.7, 0.2, 0.016]], [[0.1, 0.15, 0.1, 0.13], [0.4, -0.02, 0.3, 0.06]], [[-0.1, 0.15, 0, 0.13], [-0.45, -0.02, 0.15, 0.06]]]) b.add(curve(l), { k: 0.05 });
    b.sub(egg(0.08, 0.95, 0.16, 0.05, 0.075, 0.06), { k: 0.02 }).sub(egg(-0.09, 0.95, 0.16, 0.05, 0.075, 0.06), { k: 0.02 }).sub(egg(0, 0.72, 0.18, 0.09, 0.06, 0.07), { k: 0.02 }); part('glow', { color: '#ffe08a', pattern: 'none', emissive: '#ffa51f', emissiveIntensity: 1.6 }, 0.03).add(ball(0.08, 0.94, 0.09, 0.035)).add(ball(-0.09, 0.94, 0.09, 0.035));
  } },
  mansion: { box: [-2.8, 0, -1.8, 2.8, 5.6, 1.9], cell: 0.075, make(part) {
    const w = part('wall', { color: '#5a4f78', pattern: 'wood', scale: 0.25, rough: 0.95 }); w.add(box(0, 1.3, 0, 1.5, 1.35, 1.1, 0.04)).add(box(1.75, 1.9, 0.2, 0.62, 1.95, 0.62, 0.04), { k: 0.02 }).add(box(-1.6, 1.1, 0.3, 0.7, 1.1, 0.8, 0.04), { k: 0.02 }).add(box(0, 3.1, 0, 0.75, 0.7, 0.75, 0.04), { k: 0.02 });
    const r = part('roof', { color: '#2e2748', pattern: 'scales', c2: '#4a3f72', scale: 0.18, rough: 0.8 }); r.add(can(1.75, 4.55, 0.2, 0.98, 0.75, 0.05, 0.03)).add(can(0, 4.35, 0, 1.12, 0.6, 0.35, 0.03)).add(can(-1.6, 2.65, 0.3, 1.2, 0.5, 0.4, 0.03)).add(box(0, 2.62, 0, 1.68, 0.09, 1.28, 0.04)).add(limb(1.75, 5.2, 0.2, 1.75, 5.55, 0.2, 0.05, 0.01), { k: 0.02 });
    const g = part('glass', { color: '#ffe27a', pattern: 'none', emissive: '#ffb52a', emissiveIntensity: 1.9 }, 0.05), f = part('frame', { color: '#241d3a', pattern: 'none', rough: 0.8 }, 0.05); for (const [x, y, z, a, b] of [[-0.75, 1.7, 1.12, 0.2, 0.34], [0.75, 1.7, 1.12, 0.2, 0.34], [1.75, 2.8, 0.84, 0.2, 0.34], [1.75, 1.2, 0.84, 0.2, 0.3], [-1.6, 1.3, 1.12, 0.24, 0.3], [0, 3.2, 0.77, 0.28, 0.28]]) { g.add(box(x, y, z, a, b, 0.02, 0.01), { k: 0.001 }); f.add(box(x, y, z + 0.03, 0.03, b, 0.03, 0.01), { k: 0.001 }).add(box(x, y, z + 0.03, a, 0.03, 0.03, 0.01), { k: 0.001 }).add(box(x, y - b - 0.05, z + 0.05, a + 0.08, 0.05, 0.08, 0.02), { k: 0.001 }).add(box(x, y + b + 0.05, z + 0.03, a + 0.06, 0.05, 0.05, 0.02), { k: 0.001 }); }
    f.add(box(0, 0.6, 1.12, 0.36, 0.62, 0.05, 0.03)).add(box(0, 0.05, 1.4, 0.7, 0.08, 0.35, 0.03)); part('gold', { color: '#d9a23a', pattern: 'metal', metal: 0.9, rough: 0.3 }, 0.04).add(ring(0.0, 0.75, 1.19, 0.09, 0.025, TURN));
  } },
  /* ------------------------------------------------------------- frost */
  snowman: { box: [-0.45, 0, -0.36, 0.45, 1.28, 0.42], cell: 0.0185, make(part) {
    const s = part('snow', { color: '#f6fbff', pattern: 'cloth', rough: 0.85, rim: '#9fd2ff' }); const n = (f) => bump(f, (x, y, z) => noise(x * 20, y * 20, z * 20) * 0.006); s.add(n(ball(0, 0.25, 0, 0.29))).add(n(ball(0, 0.62, 0, 0.21)), { k: 0.03 }).add(n(ball(0, 0.92, 0.01, 0.16)), { k: 0.02 });
    part('carrot', { color: '#ff7a1a', pattern: 'leather', rough: 0.6 }).add(limb(0, 0.92, 0.15, 0.01, 0.9, 0.36, 0.034, 0.008)); const c = part('coal', { color: '#17181d', pattern: 'leather', rough: 0.4 }, 0.0125); for (const [x, y, z, r] of [[0.06, 0.98, 0.145, 0.025], [-0.06, 0.98, 0.145, 0.025], [0, 0.7, 0.2, 0.024], [0, 0.6, 0.212, 0.024], [0, 0.5, 0.18, 0.024]]) c.add(ball(x, y, z, r), { k: 0.001 }); for (let i = -2; i < 3; i++) c.add(ball(i * 0.03, 0.845 + i * i * 0.006, 0.158 - i * i * 0.004, 0.0125), { k: 0.001 });
    const r = part('scarf', { color: '#d9263c', pattern: 'stripes', c2: '#ffffff', scale: 2, rough: 0.95 }); r.add(ring(0, 0.785, 0, 0.145, 0.045)).add(curve([[0.09, 0.78, 0.13, 0.045], [0.13, 0.65, 0.2, 0.05], [0.12, 0.52, 0.225, 0.045]]), { k: 0.02 });
    const h = part('hat', { color: '#22222c', pattern: 'cloth', rough: 0.7 }); h.add(can(0, 1.055, 0, 0.185, 0.013, 0.185, 0.01, [0.05, 0, 0.12])).add(can(-0.015, 1.15, 0, 0.115, 0.1, 0.13, 0.015, [0.05, 0, 0.12]), { k: 0.01 }); part('band', { color: '#3f7fe0', pattern: 'cloth' }).add(ring(-0.004, 1.085, 0, 0.113, 0.018, [0.05, 0, 0.12]));
    const t = part('twig', { color: '#6b4526', pattern: 'wood', rough: 1 }, 0.0125); for (const k of [1, -1]) t.add(curve([[k * 0.17, 0.67, 0, 0.018], [k * 0.31, 0.76, 0.04, 0.016], [k * 0.41, 0.88, 0.06, 0.0125]])).add(limb(k * 0.33, 0.79, 0.045, k * 0.42, 0.79, 0.1, 0.0135, 0.0125), { k: 0.004 });
  } },
  elk: { box: [-0.62, 0, -0.75, 0.62, 1.65, 0.85], cell: 0.0235, make(part) {
    const f = part('fur', { color: '#7a4c2a', pattern: 'fur', c2: '#b98552', rough: 0.95 }); f.add(egg(0, 0.8, -0.1, 0.23, 0.24, 0.42)).add(egg(0, 0.93, 0.18, 0.2, 0.22, 0.22), { k: 0.06 }).add(curve([[0, 0.95, 0.25, 0.16], [0, 1.1, 0.4, 0.13], [0, 1.2, 0.48, 0.115]]), { k: 0.05 }).add(egg(0, 1.18, 0.56, 0.105, 0.105, 0.17, [0.4, 0, 0]), { k: 0.04 }).add(egg(0, 1.09, 0.7, 0.095, 0.085, 0.1), { k: 0.03, col: C('#c9a37c') });
    for (const [x, z, a] of [[0.13, 0.2, 0.05], [-0.13, 0.22, -0.05], [0.14, -0.4, -0.06], [-0.14, -0.38, 0.04]]) f.add(curve([[x, 0.72, z, 0.1], [x, 0.42, z + a, 0.055], [x, 0.08, z, 0.045]]), { k: 0.04, col: C('#8f6a48') });
    part('hoof', { color: '#2c2320', pattern: 'none', rough: 0.4 }).add(can(0.13, 0.05, 0.21, 0.062, 0.05, 0.05, 0.01)).add(can(-0.13, 0.05, 0.23, 0.062, 0.05, 0.05, 0.01)).add(can(0.14, 0.05, -0.4, 0.062, 0.05, 0.05, 0.01)).add(can(-0.14, 0.05, -0.38, 0.062, 0.05, 0.05, 0.01)).add(egg(0, 1.13, 0.785, 0.055, 0.036, 0.028));
    for (const s of [1, -1]) f.add(egg(s * 0.15, 1.31, 0.4, 0.075, 0.035, 0.04, [0, 0, s * 0.4]), { k: 0.02 }); f.add(limb(0, 1.0, 0.45, 0, 0.86, 0.47, 0.05, 0.02), { k: 0.03 }).add(ball(0, 0.88, -0.53, 0.05), { k: 0.02 });
    const h = part('horn', { color: '#e2cfa6', pattern: 'wood', rough: 0.7 }); for (const s of [1, -1]) { h.add(curve([[s * 0.06, 1.32, 0.42, 0.032], [s * 0.2, 1.38, 0.38, 0.034], [s * 0.34, 1.42, 0.38, 0.06]])).add(egg(s * 0.42, 1.46, 0.36, 0.14, 0.1, 0.03, [0, 0, s * 0.5]), { k: 0.03 }); for (let i = 0; i < 4; i++) h.add(limb(s * (0.36 + i * 0.055), 1.48 + i * 0.012, 0.36, s * (0.36 + i * 0.075), 1.6 - abs(i - 1) * 0.02, 0.38, 0.024, 0.01), { k: 0.02 }); }
    eyes(part, 0.07, 1.26, 0.585, 0.036, { col: '#2a1408' });
  } },
  penguin: { box: [-0.32, 0, -0.26, 0.32, 0.82, 0.32], cell: 0.015, make(part) {
    const b = part('coat', { color: '#232b42', pattern: 'fur', c2: '#4c5c88', rough: 0.7 }); b.add(egg(0, 0.32, 0, 0.2, 0.28, 0.18)).add(egg(0, 0.62, 0.01, 0.145, 0.14, 0.135), { k: 0.06 }).add(egg(0, 0.3, 0.05, 0.155, 0.23, 0.16), { k: 0.004, col: C('#ffffff') }).add(egg(0.055, 0.63, 0.075, 0.068, 0.075, 0.085), { k: 0.012, col: C('#ffffff') }).add(egg(-0.055, 0.63, 0.075, 0.068, 0.075, 0.085), { k: 0.012, col: C('#ffffff') });
    for (const s of [1, -1]) b.add(egg(s * 0.215, 0.34, 0, 0.03, 0.16, 0.075, [0, 0, s * 0.4]), { k: 0.012 }); const o = part('orange', { color: '#ffa01f', pattern: 'none', rough: 0.4 }); o.add(limb(0, 0.6, 0.135, 0, 0.58, 0.23, 0.036, 0.01)).add(egg(0.085, 0.025, 0.08, 0.075, 0.028, 0.105)).add(egg(-0.085, 0.025, 0.08, 0.075, 0.028, 0.105)); eyes(part, 0.05, 0.665, 0.125, 0.03);
    const h = part('knit', { color: '#e0304a', pattern: 'knit', rough: 0.95 }); h.add(cut(egg(0, 0.68, -0.005, 0.155, 0.14, 0.145), plane(0, 1, 0, 0.71))).add(ring(0, 0.715, 0, 0.143, 0.024, null, 1, 0.94), { k: 0.004, col: C('#ffffff') }).add(ring(0, 0.475, 0, 0.142, 0.034), { k: 0.004 }).add(curve([[-0.07, 0.47, 0.13, 0.034], [-0.1, 0.36, 0.17, 0.038]]), { k: 0.01 }); part('pom', { color: '#fff', pattern: 'fur', c2: '#cfe4ff' }).add(ball(0, 0.795, -0.01, 0.04));
  } },
  pine: { box: [-1.0, 0, -1.0, 1.0, 3.1, 1.0], cell: 0.05, make(part) {
    const cone = (y, r, h) => (x, Y, z) => { const a = atan2(x, z), q = hypot(x, z), k = min(1, max(0, (Y - y) / h)); return max((q - r * (1 - k) ** 0.9 * (1 + 0.1 * sin(a * 9 + y * 5))) * 0.62, y + 0.07 * sin(a * 9 + y * 5) - Y - 0.0, Y - y - h) - 0.02; };
    const g = part('needles', { color: '#2d6a4a', pattern: 'fur', c2: '#5fae7a', scale: 0.45, rough: 0.95 }), s = part('snow', { color: '#f4faff', pattern: 'cloth', scale: 0.5, rough: 0.85, rim: '#8cc6ff' }); [[0.45, 0.85, 0.95], [1.05, 0.68, 0.85], [1.62, 0.5, 0.75], [2.12, 0.33, 0.7]].forEach(([y, r, h]) => { g.add(cone(y, r, h), { k: 0.02 }); s.add(place(cone(y + 0.16, r * 0.83, h * 0.86), 0, 0.055, 0), { k: 0.02 }); });
    part('bark', { color: '#6a4630', pattern: 'wood', rough: 1 }).add(can(0, 0.25, 0, 0.13, 0.35, 0.1, 0.02));
  } },
  igloo: { box: [-1.15, 0, -1.1, 1.15, 1.2, 1.75], cell: 0.045, make(part) {
    const s = part('ice', { color: '#dff2ff', pattern: 'none', rough: 0.45, rim: '#5fb4ff' }); const brick = (x, y, z) => { const a = atan2(x, z) * 3.5, r = y * 5.4; const off = Math.floor(r) % 2 * 0.5; const e = min(abs(((r % 1) + 1) % 1 - 0.5), 9), f = abs((((a + off) % 1) + 1) % 1 - 0.5); return e > 0.44 || f > 0.46 ? 0.02 : 0; }; s.add(bump(and(cut(ball(0, 0, 0, 1.0), ball(0, 0, 0, 0.88)), plane(0, -1, 0, 0)), brick)).add(and(cut(can(0, 0, 1.2, 0.5, 0.42, 0.5, 0.02, TURN), can(0, 0, 1.2, 0.38, 0.6, 0.38, 0.01, TURN)), plane(0, -1, 0, 0)), { k: 0.02 }).sub(can(0, 0, 1.0, 0.38, 0.4, 0.38, 0.01, TURN)); part('dark', { color: '#ffcf7a', pattern: 'none', emissive: '#ff9a2a', emissiveIntensity: 0.9 }).add(ball(0, 0.1, 0.4, 0.4));
  } },
  /* ------------------------------------------------------------- dino */
  fern: { box: [-0.62, 0, -0.62, 0.62, 0.95, 0.62], cell: 0.02, make(part) {
    const g = part('leaf', { color: '#3f9d3f', pattern: 'hair', c2: '#a6e055', rough: 0.8 }); for (let i = 0; i < 9; i++) { const a = i * 0.698, c = cos(a), s = sin(a), L = i % 2 ? 0.42 : 0.56, H = i % 2 ? 0.8 : 0.5; g.add((x, y, z) => { const u = x * c + z * s, v = -x * s + z * c, k = min(1, max(0, u / L)), h = 0.08 + H * sin(k * 2.3) - k * k * 0.12, w = 0.115 * Math.pow(sin(min(1, k * 0.94 + 0.06) * PI), 0.8) * (0.7 + 0.3 * abs(sin(u * 40))); return hypot(max(abs(v) - w, 0), max(abs(y - h + abs(v) * 0.4) - 0.006, 0) * 0.6, max(-u, u - L, 0)) * 0.75 - 0.0125; }, { k: 0.012 }); } g.add(can(0, 0.08, 0, 0.1, 0.09, 0.07, 0.02), { k: 0.03, col: C('#7a5a30') });
  } },
  egg: { box: [-0.34, 0, -0.34, 0.34, 0.8, 0.34], cell: 0.0165, make(part) {
    const e = part('shell', { color: '#fff3d2', pattern: 'leather', rough: 0.45, clearcoat: 0.5 }); e.add((x, y, z) => (hypot(hypot(x, z) / (0.265 - (y - 0.36) * 0.09), (y - 0.36) / 0.36) - 1) * 0.24); const col = ['#3fb8a5', '#ff7d5c', '#7a6bff']; for (let i = 0; i < 16; i++) { const y = 0.12 + (i % 5) * 0.12, a = i * 2.4, R = 0.265 * Math.sqrt(max(0.05, 1 - ((y - 0.36) / 0.36) ** 2)) * (1 - (y - 0.36) * 0.34); e.add(egg(sin(a) * R, y, cos(a) * R, 0.045, 0.05, 0.045), { k: 0.001, col: C(col[i % 3]) }); }
    e.sub(ball(0, 0.72, 0.17, 0.115), { k: 0.004 }); const d = part('baby', { color: '#59c44f', pattern: 'leather', rough: 0.4 }); d.add(egg(0, 0.62, 0.1, 0.1, 0.095, 0.1)).add(egg(0, 0.6, 0.19, 0.06, 0.045, 0.05), { k: 0.02, col: C('#a7ec7c') }); eyes(part, 0.045, 0.665, 0.165, 0.032);
  } },
  raptor: { box: [-0.36, 0, -0.85, 0.36, 1.25, 0.62], cell: 0.0195, make(part) {
    const g = part('hide', { color: '#4fae55', pattern: 'leather', rough: 0.55, rim: '#c8ff7a' }), be = C('#d9efa0'), st = C('#c4502f'); g.add(egg(0, 0.62, -0.02, 0.155, 0.165, 0.27, [-0.2, 0, 0])).add(curve([[0, 0.7, 0.16, 0.115], [0, 0.88, 0.24, 0.085], [0, 1.02, 0.25, 0.085]]), { k: 0.04 }).add(egg(0, 1.06, 0.3, 0.095, 0.085, 0.13), { k: 0.03 }).add(egg(0, 1.05, 0.44, 0.062, 0.045, 0.12), { k: 0.02 }).add(egg(0, 0.985, 0.4, 0.052, 0.022, 0.12, [0.16, 0, 0]), { k: 0.006 }).add(curve([[0, 0.62, -0.22, 0.11], [0, 0.65, -0.45, 0.06], [0, 0.78, -0.7, 0.03], [0, 0.88, -0.8, 0.012]]), { k: 0.05 }).add(egg(0, 0.56, 0.08, 0.115, 0.12, 0.2), { k: 0.02, col: be });
    for (const s of [1, -1]) { g.add(egg(s * 0.13, 0.52, -0.05, 0.07, 0.14, 0.1, [0.4, 0, 0]), { k: 0.03 }).add(curve([[s * 0.14, 0.42, 0.02, 0.05], [s * 0.145, 0.25, -0.1, 0.034], [s * 0.145, 0.06, 0, 0.032]]), { k: 0.02 }).add(egg(s * 0.145, 0.035, 0.06, 0.05, 0.034, 0.09), { k: 0.012 }).add(curve([[s * 0.12, 0.72, 0.2, 0.036], [s * 0.16, 0.62, 0.28, 0.026], [s * 0.13, 0.62, 0.38, 0.024]]), { k: 0.02 }); }
    for (let i = 0; i < 7; i++) g.add(egg(0, 0.79 + (i < 3 ? (3 - i) * 0.09 : -(i - 3) * 0.025), 0.17 - i * 0.12 - (i < 3 ? 0.05 : 0), 0.02, 0.055, 0.045), { k: 0.008, col: st }); const t = part('teeth', { color: '#fff', pattern: 'none', rough: 0.2 }, 0.0125); for (let i = 0; i < 5; i++) for (const s of [1, -1]) t.add(limb(s * 0.045, 1.02, 0.37 + i * 0.035, s * 0.043, 0.99, 0.37 + i * 0.035, 0.0125, 0.006)); for (const s of [1, -1]) for (const k of [-0.025, 0.025]) t.add(limb(s * 0.145 + k, 0.03, 0.13, s * 0.145 + k, 0.02, 0.175, 0.0145, 0.006)); eyes(part, 0.07, 1.115, 0.345, 0.038, { col: '#101010', white: '#fff36a', look: 0.45 });
  } },
  trexhead: { box: [-0.52, -0.1, -0.7, 0.52, 0.95, 0.8], cell: 0.0235, make(part) {
    const g = part('hide', { color: '#c25a35', pattern: 'leather', rough: 0.6, rim: '#ffc27a' }); g.add(egg(0, 0.52, -0.12, 0.36, 0.32, 0.4)).add(egg(0, 0.42, 0.36, 0.26, 0.2, 0.34), { k: 0.08 }).add(curve([[0, 0.5, -0.3, 0.3], [0, 0.62, -0.65, 0.3]]), { k: 0.08 }); for (const s of [1, -1]) g.add(egg(s * 0.19, 0.72, 0.06, 0.12, 0.09, 0.14, [0.2, 0, s * -0.3]), { k: 0.04 }).add(ball(s * 0.09, 0.57, 0.62, 0.05), { k: 0.03 }).sub(ball(s * 0.095, 0.575, 0.665, 0.025), { k: 0.01 }); for (let i = 0; i < 5; i++) g.add(egg(0, 0.86 - i * 0.012, 0.1 - i * 0.17, 0.035, 0.09, 0.07), { k: 0.02, col: C('#6b2a1c') });
    g.sub(box(0, 0.16, 0.2, 0.6, 0.1, 0.62, 0.04), { k: 0.02 }); const t = part('teeth', { color: '#fffbe6', pattern: 'none', rough: 0.2 }, 0.0165); for (let i = 0; i < 7; i++) for (const s of [1, -1]) t.add(limb(s * (0.23 - max(0, i - 4) * 0.055), 0.28, 0.08 + i * 0.087, s * (0.22 - max(0, i - 4) * 0.055), 0.15 - (i % 2) * 0.03, 0.09 + i * 0.087, 0.034, 0.009)); eyes(part, 0.2, 0.7, 0.16, 0.07, { white: '#fff27a', col: '#1b0d05', look: 0.4 });
  } },
  trexjaw: { box: [-0.4, -0.22, -0.4, 0.4, 0.2, 0.8], cell: 0.0225, make(part) {
    part('hide', { color: '#a84a2c', pattern: 'leather', rough: 0.6, rim: '#ffc27a' }).add(egg(0, -0.03, 0.2, 0.24, 0.1, 0.48)).sub(box(0, 0.09, 0.25, 0.17, 0.09, 0.42, 0.05), { k: 0.02 }); part('tongue', { color: '#ff6a86', pattern: 'leather', rough: 0.25 }).add(egg(0, 0.0, 0.28, 0.12, 0.035, 0.3)); const t = part('teeth', { color: '#fffbe6', pattern: 'none', rough: 0.2 }, 0.0165); for (let i = 0; i < 6; i++) for (const s of [1, -1]) t.add(limb(s * (0.2 - max(0, i - 3) * 0.055), 0.02, 0.1 + i * 0.09, s * (0.2 - max(0, i - 3) * 0.055), 0.12, 0.1 + i * 0.09, 0.03, 0.008));
  } },
  foot: { box: [-0.42, -0.02, -0.5, 0.42, 1.9, 0.55], cell: 0.027, make(part) {
    part('hide', { color: '#6f9e58', pattern: 'leather', rough: 0.7, rim: '#d6ff9a' }).add(bump(curve([[0, 0.15, -0.05, 0.27], [0, 0.6, -0.08, 0.21], [0, 1.2, -0.02, 0.24], [0, 1.95, 0, 0.32]]), (x, y) => sin(y * 26) * 0.008)).add(egg(0, 0.12, 0.08, 0.3, 0.13, 0.32), { k: 0.08 }).add(egg(0.17, 0.09, 0.3, 0.1, 0.1, 0.13), { k: 0.03 }).add(egg(-0.17, 0.09, 0.3, 0.1, 0.1, 0.13), { k: 0.03 }).add(egg(0, 0.09, 0.36, 0.1, 0.1, 0.13), { k: 0.03 }); const n = part('nails', { color: '#f3e6c0', pattern: 'none', rough: 0.3 }); for (const [x, z] of [[0.17, 0.4], [-0.17, 0.4], [0, 0.46]]) n.add(egg(x, 0.08, z, 0.06, 0.055, 0.05)); part('ring', { color: '#ffcf3a', pattern: 'metal', metal: 0.9, rough: 0.25 }, 0.02).add(ring(0, 0.42, -0.07, 0.235, 0.035));
  } },
  longneck: { box: [-1.0, 0, -2.6, 1.0, 5.2, 2.6], cell: 0.07, make(part) {
    const g = part('hide', { color: '#7f9ad0', pattern: 'leather', scale: 0.4, rough: 0.7, rim: '#d6e6ff' }); g.add(egg(0, 1.75, -0.2, 0.72, 0.68, 1.15)).add(curve([[0, 2.0, 0.6, 0.45], [0, 2.9, 1.25, 0.28], [0, 3.9, 1.5, 0.21], [0, 4.6, 1.65, 0.2]]), { k: 0.2 }).add(egg(0, 4.72, 1.85, 0.24, 0.23, 0.33), { k: 0.08 }).add(egg(0, 4.62, 2.1, 0.19, 0.15, 0.2), { k: 0.06 }).add(curve([[0, 1.7, -1.1, 0.4], [0, 1.2, -1.8, 0.2], [0, 0.85, -2.5, 0.04]]), { k: 0.2 }); for (const [x, z] of [[0.42, 0.5], [-0.42, 0.42], [0.42, -0.8], [-0.42, -0.9]]) g.add(curve([[x, 1.4, z, 0.32], [x, 0.6, z, 0.23], [x, 0.1, z, 0.25]]), { k: 0.1 }); for (let i = 0; i < 10; i++) g.add(egg(sin(i * 2) * 0.5, 2.2 + (i % 3) * 0.05, 0.4 - i * 0.16, 0.18, 0.12, 0.17), { k: 0.03, col: C('#5a72b8') }); eyes(part, 0.16, 4.83, 1.98, 0.085); g.sub(curve([[-0.13, 4.57, 2.22, 0.02], [0, 4.52, 2.29, 0.025], [0.13, 4.57, 2.22, 0.02]]), { k: 0.02 });
  } },
  /* ------------------------------------------------------------- space */
  asteroid: { box: [-1.2, -1.2, -1.2, 1.2, 1.2, 1.2], cell: 0.06, make(part) { const r = part('stone', { color: '#9a8d86', pattern: 'leather', scale: 0.5, rough: 0.95 }); r.add(bump(ball(0, 0, 0, 0.92), (x, y, z) => noise(x * 3, y * 3, z * 3) * 0.13)); for (let i = 0; i < 12; i++) { const a = i * 2.4, y = 1 - (i + 0.5) / 6, q = Math.sqrt(1 - y * y), k = 0.17 + (i % 4) * 0.05; r.sub(ball(cos(a) * q * 1.06, y * 1.06, sin(a) * q * 1.06, k), { k: 0.06 }); } } },
  crater: { box: [-1.3, -0.3, -1.3, 1.3, 0.35, 1.3], cell: 0.055, make(part) { part('dust', { color: '#b9b6c4', pattern: 'leather', scale: 0.4, rough: 1 }).add(bump((x, y, z) => { const q = hypot(x, z), h = 0.24 * Math.exp(-(((q - 0.8) / 0.17) ** 2)) - 0.1 * max(0, 1 - q / 0.7) - (q > 0.95 ? (q - 0.95) * 0.5 : 0); return (y - h) * 0.6; }, (x, y, z) => noise(x * 9, y * 9, z * 9) * 0.02)).sub((x, y, z) => -(hypot(x, z) - 1.2)).sub((x, y) => y + 0.2); } },
  rocket: { box: [-0.95, 0, -0.95, 0.95, 4.0, 0.95], cell: 0.045, make(part) {
    const b = part('hull', { color: '#f4f5fa', pattern: 'none', rough: 0.25, clearcoat: 0.7 }), red = C('#e8303f'); b.add((x, y, z) => { const k = (y - 0.55) / 2.9, r = k < 0 || k > 1 ? 0.02 : 0.5 * Math.pow(sin((0.16 + k * 0.84) * PI), 0.62); return max((hypot(x, z) - r) * 0.7, 0.55 - y, y - 3.5); }).add(ring(0, 1.05, 0, 0.45, 0.035), { k: 0.01, col: red }).add(ring(0, 2.75, 0, 0.38, 0.03), { k: 0.01, col: red }).add(limb(0, 3.35, 0, 0, 3.9, 0, 0.05, 0.012), { k: 0.03, col: red }); const f = part('fins', { color: '#e8303f', pattern: 'none', rough: 0.25, clearcoat: 0.7 }); for (let i = 0; i < 3; i++) { const a = i * 2.094 + PI; f.add(place(curve([[0, 1.5, 0.42, 0.05], [0, 0.9, 0.72, 0.07], [0, 0.1, 0.85, 0.05]]), 0, 0, 0, [0, a, 0])).add(place(curve([[0, 1.0, 0.42, 0.05], [0, 0.7, 0.65, 0.07], [0, 0.35, 0.8, 0.05]]), 0, 0, 0, [0, a, 0]), { k: 0.09 }); } part('nozzle', { color: '#5b6272', pattern: 'metal', metal: 0.85, rough: 0.4 }).add(can(0, 0.42, 0, 0.36, 0.15, 0.24, 0.02));
    part('ring', { color: '#ffc93a', pattern: 'metal', metal: 0.9, rough: 0.25 }).add(ring(0, 2.2, 0.47, 0.18, 0.045, TURN)); part('glass', { color: '#8fe3ff', pattern: 'none', rough: 0.05, clearcoat: 1, emissive: '#2a9bff', emissiveIntensity: 0.5 }).add(egg(0, 2.2, 0.46, 0.17, 0.17, 0.05));
  } },
  ufo: { box: [-0.62, -0.05, -0.62, 0.62, 0.62, 0.62], cell: 0.02, make(part) {
    part('hull', { color: '#c9d2e6', pattern: 'metal', metal: 0.85, rough: 0.25 }).add(egg(0, 0.2, 0, 0.5, 0.095, 0.5)).add(can(0, 0.12, 0, 0.18, 0.06, 0.28, 0.02), { k: 0.03 }).add(ring(0, 0.27, 0, 0.23, 0.03), { k: 0.02, col: C('#ff5fa2') }); const l = part('lamps', { color: '#fff', pattern: 'none', emissive: '#fff', emissiveIntensity: 0.9 }); for (let i = 0; i < 10; i++) { const a = i * 0.6283; l.add(ball(sin(a) * 0.44, 0.19, cos(a) * 0.44, 0.04), { k: 0.001, col: C(['#ff3b5c', '#ffe14d', '#4dffa0', '#4dc8ff', '#d24dff'][i % 5]) }); }
    const z = part('zorp', { color: '#59d64c', pattern: 'leather', rough: 0.4 }); z.add(egg(0, 0.38, 0, 0.095, 0.1, 0.09)); eyes(part, 0.04, 0.41, 0.07, 0.036); part('dome', { color: '#bfeaff', pattern: 'none', rough: 0.02, transparent: true, opacity: 0.28, clearcoat: 1, depthWrite: false }).add(and(ball(0, 0.27, 0, 0.225), plane(0, -1, 0, -0.27)));
  } },
  /* ------------------------------------------------------------- casino */
  dice: { box: [-0.36, -0.36, -0.36, 0.36, 0.36, 0.36], cell: 0.019, make(part) { const d = part('body', { color: '#ee2238', pattern: 'none', rough: 0.1, clearcoat: 1 }); d.add(box(0, 0, 0, 0.32, 0.32, 0.32, 0.07)); const p = part('pips', { color: '#ffffff', pattern: 'none', rough: 0.2 }), F = [[[0, 0]], [[-1, -1], [1, 1]], [[-1, -1], [0, 0], [1, 1]], [[-1, -1], [1, 1], [-1, 1], [1, -1]], [[-1, -1], [1, 1], [-1, 1], [1, -1], [0, 0]], [[-1, -1], [1, 1], [-1, 1], [1, -1], [-1, 0], [1, 0]]]; const at = [(a, b) => [a, 0.32, b], (a, b) => [a, b, 0.32], (a, b) => [0.32, a, b], (a, b) => [-0.32, a, b], (a, b) => [a, b, -0.32], (a, b) => [a, -0.32, b]]; const R = [[0.055, 0.012, 0.055], [0.055, 0.055, 0.012], [0.012, 0.055, 0.055], [0.012, 0.055, 0.055], [0.055, 0.055, 0.012], [0.055, 0.012, 0.055]]; F.forEach((f, i) => f.forEach(([a, b]) => p.add(egg(...at[i](a * 0.16, b * 0.16), ...R[i]), { k: 0.001 }))); } },
};

/* --------------------------------------------------------------- making */

const store = new Map();
/** The slow part, for the worker. */
export function modelData(key) {
  const m = MODELS[key], parts = new Map();
  setGrain(0.72);
  m.make((name, mat, cell) => {
    if (!parts.has(name)) { const p = new Part({ ...mat, color: C(mat.color || '#fff') }); p.src = mat; p.cell = cell || m.cell; p.bone = 'b'; parts.set(name, p); }
    return parts.get(name);
  });
  const all = [...parts.values()], bones = new Map([['b', 0]]), out = [];
  for (const p of all) { const g = mesh(p, m.box, bones, all); if (g.index.length) { delete g.skinIndex; delete g.skinWeight; out.push({ g, src: p.src }); } }
  return { parts: out };
}
export const hasModel = (key) => store.has(key);
export function keepModel(key, data) {
  store.set(key, data.parts.map(({ g, src }) => {
    const geo = new T.BufferGeometry();
    for (const [n, s] of [['position', 3], ['normal', 3], ['color', 3], ['ao', 1]]) geo.setAttribute(n, new T.BufferAttribute(g[n], s));
    geo.setIndex(new T.BufferAttribute(g.index, 1));
    const { color, ...rest } = src;
    return { geo, src: rest, mat: sculptMaterial(rest) };
  }));
}
const parts = (key) => { if (!store.has(key)) keepModel(key, modelData(key)); return store.get(key); };

/** A copy of the model. tint colours the white parts (gummy bears, rocks). */
export function model(key, { tint, scale = 1, shadow = true } = {}) {
  const g = new T.Group();
  for (const p of parts(key)) {
    let mat = p.mat;
    if (tint) { p.tints ||= new Map(); if (!p.tints.has(tint)) { const m = sculptMaterial(p.src); m.color.set(tint); if (p.src.emissive === '#ffffff') m.emissive.set(tint); p.tints.set(tint, m); } if (p.src.tint !== false && !['pupil', 'white'].includes(p.name)) mat = p.tints.get(tint); }
    const m = new T.Mesh(p.geo, mat); m.castShadow = shadow; m.receiveShadow = true; g.add(m);
  }
  g.scale.setScalar(scale);
  return g;
}

/** Many copies of one model: list of { x, y, z, s, r, c }. */
export function crowd(key, list, { shadow = true, tint } = {}) {
  const g = new T.Group(), M = new T.Matrix4(), q = new T.Quaternion(), up = new T.Vector3(0, 1, 0), c = new T.Color();
  if (!list.length) return g;
  for (const p of parts(key)) {
    const m = new T.InstancedMesh(p.geo, p.mat, list.length);
    list.forEach((o, i) => {
      M.compose(new T.Vector3(o.x, o.y || 0, o.z), q.setFromAxisAngle(up, o.r || 0), new T.Vector3(o.s || 1, (o.s || 1) * (o.sy || 1), o.s || 1)); m.setMatrixAt(i, M);
      m.setColorAt(i, c.set(tint === false ? '#fff' : o.c || '#fff'));
    });
    m.castShadow = shadow; m.receiveShadow = true; m.frustumCulled = false; g.add(m);
  }
  return g;
}
