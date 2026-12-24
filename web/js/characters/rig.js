// Skeleton, face and inverse kinematics of a golfer. Characters stand at the
// origin, face +z, y is up, their left is +x; they are about 1.6 units tall.

import * as T from '../../vendor/three.bundle.js';
import { Part, mesh, setGrain } from './sdf.js';
import { rgb, sculptMaterial } from './material.js';

const V = (x, y, z) => new T.Vector3(x, y, z);
const { min, max, sin, cos, abs, PI } = Math;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

export const PARENT = {
  hips: null, spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck',
  armL: 'chest', foreL: 'armL', handL: 'foreL', armR: 'chest', foreR: 'armR', handR: 'foreR',
  legL: 'hips', shinL: 'legL', footL: 'shinL', legR: 'hips', shinR: 'legR', footR: 'shinR',
};

/** Joint positions at rest. p overrides proportions. */
export function joints(p = {}) {
  const { hip = 0.56, waist = 0.68, chest = 0.84, neck = 1.03, head = 1.1, sw = 0.17, sy = 0.985, au = 0.2, al = 0.18, hw = 0.085, knee = 0.32, ankle = 0.09, extra = {} } = p;
  const d = Math.SQRT1_2, j = { hips: [0, hip, 0], spine: [0, waist, 0], chest: [0, chest, 0], neck: [0, neck, 0], head: [0, head, 0] };
  for (const [s, k] of [['L', 1], ['R', -1]]) {
    j[`arm${s}`] = [k * sw, sy, 0];
    j[`fore${s}`] = [k * (sw + au * d), sy - au * d, 0];
    j[`hand${s}`] = [k * (sw + (au + al) * d), sy - (au + al) * d, 0];
    j[`leg${s}`] = [k * hw, hip - 0.01, 0];
    j[`shin${s}`] = [k * (hw + 0.008), knee, 0.012];
    j[`foot${s}`] = [k * (hw + 0.012), ankle, -0.01];
  }
  for (const [n, e] of Object.entries(extra)) j[n] = e.at;
  return j;
}

const cache = new Map();
export const cached = (id, quality) => cache.get(`${id}@${quality}`);

/** The heavy part: plain arrays, so it can run in a worker (see sculptor.js). */
export function sculptData(spec, quality = 1) {
  const J = joints(spec.body), names = Object.keys(J), bones = new Map(names.map((n, i) => [n, i]));
  const parts = new Map();
  const part = (name, mat, cell) => {
    if (!parts.has(name)) { const p = new Part({ ...mat, color: rgb(mat.color) }); p.src = mat; p.cell = (cell || 0.015) / quality; parts.set(name, p); }
    return parts.get(name);
  };
  setGrain(quality);
  spec.sculpt(part, J);
  const all = [...parts.values()], out = [];
  for (const p of all) {
    const g = mesh(p, [-0.95, -0.05, -0.75, 0.95, 2.35, 0.75], bones, all);
    if (g.index.length) out.push({ g, src: p.src });
  }
  // how far forward the face is, for the mouth
  let depth = null;
  if (spec.face?.mouth) {
    const m = spec.face.mouth, w = m.w * 1.9, h = m.w * 1.7;
    depth = new Float32Array((DN + 1) * (DN + 1));
    const layers = [parts.get('skin'), ...(m.on || []).map((n) => parts.get(n))].filter(Boolean);
    for (let j = 0; j <= DN; j++) for (let i = 0; i <= DN; i++) {
      const x = (i / DN - 0.5) * 2 * w, y = m.y + (j / DN - 0.5) * 2 * h;
      let z = 0.55;
      for (let s = 0; s < 40; s++) { let d = 1; for (const l of layers) d = min(d, l.sdf(x, y, z)); if (d < 0.0008) break; z -= d; if (z < 0) { z = 0; break; } }
      depth[j * (DN + 1) + i] = z;
    }
  }
  return { parts: out, depth };
}
const DN = 24;

/** Turns the arrays into shared geometries and materials. */
export function keep(spec, quality, data) {
  const J = joints(spec.body), out = { J, names: Object.keys(J), meshes: [] };
  for (const { g, src } of data.parts) {
    const geo = new T.BufferGeometry();
    for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3], ['ao', 1], ['skinIndex', 4], ['skinWeight', 4]]) geo.setAttribute(name, new T.BufferAttribute(g[name], size));
    geo.setIndex(new T.BufferAttribute(g.index, 1));
    const { color, ...rest } = src;
    out.meshes.push({ geo, mat: sculptMaterial(rest) });
  }
  if (data.depth) {
    const m = spec.face.mouth, w = m.w * 1.9, h = m.w * 1.7, { depth } = data;
    out.depth = (x, y) => {
      const u = clamp((x / w / 2 + 0.5) * DN, 0, DN - 0.001), v = clamp(((y - m.y) / h / 2 + 0.5) * DN, 0, DN - 0.001), i = u | 0, j = v | 0, a = u - i, b = v - j, q = j * (DN + 1) + i;
      return (depth[q] * (1 - a) + depth[q + 1] * a) * (1 - b) + (depth[q + DN + 1] * (1 - a) + depth[q + DN + 2] * a) * b;
    };
  }
  cache.set(`${spec.id}@${quality}`, out);
  return out;
}
/** Sculpts a character once; every golfer with the same looks shares the meshes. */
export const sculpt = (spec, quality = 1) => cached(spec.id, quality) || keep(spec, quality, sculptData(spec, quality));

/* ------------------------------------------------------------------ eyes */

const irisCache = new Map();
function eyeTexture(iris, pupil = 'round', white = '#fdfbf5') {
  const key = `${iris}${pupil}${white}`;
  if (irisCache.has(key)) return irisCache.get(key);
  const S = 256, c = document.createElement('canvas');
  c.width = S * 2; c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = white; g.fillRect(0, 0, S * 2, S);
  // the pole of the sphere looks forward: the texture is unrolled around it
  const cy = (r) => r * S;
  const R = 0.2;
  const grad = g.createLinearGradient(0, 0, 0, cy(R));
  const col = new T.Color(iris), dark = `#${col.clone().multiplyScalar(0.25).getHexString()}`, light = `#${col.clone().lerp(new T.Color('#fff'), 0.35).getHexString()}`;
  grad.addColorStop(0.4, dark); grad.addColorStop(0.55, iris); grad.addColorStop(0.85, light); grad.addColorStop(1, dark);
  g.fillStyle = grad; g.fillRect(0, 0, S * 2, cy(R));
  for (let i = 0; i < 150; i++) { g.strokeStyle = i % 2 ? 'rgba(255,255,255,.22)' : 'rgba(0,0,0,.25)'; g.lineWidth = 1 + (i % 3); const x = (i / 150) * S * 2; g.beginPath(); g.moveTo(x, cy(0.09)); g.lineTo(x + 3, cy(R * (0.8 + 0.18 * ((i * 7) % 5) / 5))); g.stroke(); }
  g.fillStyle = '#050406';
  if (pupil === 'goat') { for (const x of [0, 1]) { g.beginPath(); g.ellipse(S * (0.5 + x), 0, S * 0.16, cy(0.14), 0, 0, 7); g.fill(); } g.fillRect(0, 0, S * 2, cy(0.05)); } else g.fillRect(0, 0, S * 2, cy(0.1));
  const soft = g.createLinearGradient(0, cy(R - 0.012), 0, cy(R + 0.02));
  soft.addColorStop(0, dark); soft.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = soft; g.fillRect(0, cy(R - 0.012), S * 2, cy(0.032));
  g.strokeStyle = 'rgba(200,60,50,.16)'; g.lineWidth = 1.2;
  for (let i = 0; i < 22; i++) { let x = (i / 22) * S * 2; g.beginPath(); g.moveTo(x, cy(0.52)); for (let k = 0; k < 5; k++) { x += (((i * 31 + k * 17) % 13) - 6); g.lineTo(x, cy(0.46 - k * 0.04)); } g.stroke(); }
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
  irisCache.set(key, t);
  return t;
}
let eyeGeo, lidGeo;

function makeEye(e, skinColor) {
  eyeGeo ||= new T.SphereGeometry(1, 40, 28).rotateX(PI / 2);
  lidGeo ||= new T.SphereGeometry(1.07, 32, 14, 0, PI * 2, 0, PI / 2);
  const g = new T.Group(), ballM = new T.Mesh(eyeGeo, new T.MeshPhysicalMaterial({ map: eyeTexture(e.iris || '#4a7ab5', e.pupil, e.white), roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 0.9 }));
  if (e.glow) { ballM.material.emissive = new T.Color(e.glow); ballM.material.emissiveMap = ballM.material.map; ballM.material.emissiveIntensity = 0.5; }
  const look = new T.Group(); look.add(ballM); g.add(look);
  // a catchlight makes eyes look alive in any light
  const spark = new T.Mesh(new T.CircleGeometry(0.17, 16), new T.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: 0.95, depthWrite: false }));
  spark.position.set(0.3, 0.38, 0.93); spark.lookAt(1, 1.3, 4); g.add(spark);
  const mat = new T.MeshStandardMaterial({ color: e.lid || skinColor, roughness: 0.55, side: T.DoubleSide });
  const up = new T.Mesh(lidGeo, mat), low = new T.Mesh(lidGeo, mat);
  up.castShadow = false;
  g.add(up, low);
  g.scale.setScalar(e.r); g.position.set(...e.at);
  const lashes = [];
  if (e.lashes) {
    const lm = new T.MeshStandardMaterial({ color: e.lashes, roughness: 0.6 });
    for (let i = 0; i < 5; i++) {
      const a = (i / 4 - 0.5) * 1.7, m = new T.Mesh(new T.ConeGeometry(0.055, 0.42, 6).translate(0, 0.21, 0), lm);
      m.position.set(sin(a) * 1.05, 0.02, cos(a) * 1.05); m.rotation.set(PI / 2 - 0.55, 0, 0); m.rotation.order = 'YXZ'; m.rotation.y = a;
      up.add(m); lashes.push(m);
    }
  }
  return { g, look, up, low, spark };
}

/* ----------------------------------------------------------------- mouth */

const MU = 16;
function makeMouth(m, depth, lip) {
  const g = new T.Group();
  const strip = (rows, mat) => {
    const geo = new T.BufferGeometry(), n = (MU + 1) * rows;
    geo.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3));
    const nor = new Float32Array(n * 3); for (let i = 0; i < n; i++) nor[i * 3 + 2] = 1;
    geo.setAttribute('normal', new T.BufferAttribute(nor, 3));
    const idx = [];
    for (let j = 0; j + 1 < rows; j++) for (let i = 0; i < MU; i++) { const a = j * (MU + 1) + i, b = a + 1, c = a + MU + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
    geo.setIndex(idx);
    const me = new T.Mesh(geo, mat); me.frustumCulled = false; g.add(me);
    return me;
  };
  const basic = (color, o = {}) => new T.MeshStandardMaterial({ color, roughness: 0.4, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, ...o });
  const inside = strip(5, basic('#3a0a12', { roughness: 0.9 })), tongue = strip(4, basic('#e0566a')), teeth = strip(3, basic(m.teeth || '#fffdf4', { roughness: 0.2 }));
  const N = MU * 2, R = 6, lipGeo = new T.BufferGeometry();
  lipGeo.setAttribute('position', new T.BufferAttribute(new Float32Array((N + 1) * (R + 1) * 3), 3));
  const li = [];
  for (let i = 0; i < N; i++) for (let k = 0; k < R; k++) { const a = i * (R + 1) + k, b = a + 1, c = a + R + 1, d = c + 1; li.push(a, b, c, b, d, c); }
  lipGeo.setIndex(li);
  const lips = new T.Mesh(lipGeo, new T.MeshStandardMaterial({ color: lip, roughness: 0.45 })); lips.frustumCulled = false; g.add(lips);
  const set = (s) => {
    // s: smile -1..1, open 0..1, wide -1..1, skew -1..1
    const W = m.w * (1 + 0.25 * s.wide - 0.12 * s.open), open = s.open * m.w * (m.gape || 1), th = m.lip || 0.0065;
    const U = new Float32Array(MU + 1), L = new Float32Array(MU + 1), X = new Float32Array(MU + 1);
    for (let i = 0; i <= MU; i++) {
      const u = (i / MU) * 2 - 1, arch = Math.sqrt(max(0, 1 - u * u * 0.999));
      X[i] = u * W;
      const corner = (s.smile * u * u * 0.42 + s.skew * u * 0.18) * m.w;
      const base = m.y + corner - s.smile * m.w * 0.16;
      U[i] = base + open * 0.34 * arch; L[i] = base - open * (s.smile > 0 ? 0.95 : 0.75) * arch;
    }
    const put = (me, rows, f, off) => {
      const p = me.geometry.attributes.position;
      for (let j = 0; j < rows; j++) for (let i = 0; i <= MU; i++) { const [x, y] = f(i, j / (rows - 1)); p.setXYZ(j * (MU + 1) + i, x, y, depth(x, y) + off); }
      p.needsUpdate = true;
    };
    put(inside, 5, (i, k) => [X[i], U[i] + (L[i] - U[i]) * k], 0.0012);
    const tl = s.teeth ?? 0.42;
    teeth.visible = tl > 0 && s.open > 0.06;
    put(teeth, 3, (i, k) => { const q = min(1, (tl * m.w * 0.62) / max(1e-4, U[i] - L[i])); return [X[i] * 0.97, U[i] + (L[i] - U[i]) * q * k]; }, 0.0024);
    tongue.visible = s.open > 0.3;
    put(tongue, 4, (i, k) => { const u = X[i] / W, a = max(0, 1 - (u / 0.62) ** 2), top = L[i] + (U[i] - L[i]) * 0.36 * Math.sqrt(a); return [clamp(X[i], -W * 0.62, W * 0.62), L[i] + (top - L[i]) * k]; }, 0.0019);
    const p = lipGeo.attributes.position, pt = (i) => { i = ((i % N) + N) % N; return i <= MU ? [X[i], U[i]] : [X[N - i], L[N - i]]; };
    for (let i = 0; i <= N; i++) {
      const [x, y] = pt(i), [ax, ay] = pt(i - 1), [bx, by] = pt(i + 1);
      let nx = -(by - ay), ny = bx - ax; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
      const z = depth(x, y), e = abs(x) / W, r = th * (1.25 - 0.55 * e);
      for (let k = 0; k <= R; k++) { const a = (k / R) * PI * 2; p.setXYZ(i * (R + 1) + k, x + nx * cos(a) * r, y + ny * cos(a) * r, z + 0.002 + sin(a) * r * 0.9); }
    }
    p.needsUpdate = true; lipGeo.computeVertexNormals();
  };
  return { g, set };
}

/* ------------------------------------------------------------- character */

const HAND = { reach: 0.055, palm: 0.03 };

export class Golfer {
  constructor(spec, quality = 1) {
    this.spec = spec;
    const S = sculpt(spec, quality);
    this.J = S.J;
    this.group = new T.Group();
    this.group.name = spec.id;
    this.bones = {};
    const list = S.names.map((n) => { const b = new T.Bone(); b.name = n; this.bones[n] = b; return b; });
    for (const n of S.names) {
      const p = PARENT[n] !== undefined ? PARENT[n] : spec.body.extra[n].parent, a = S.J[n], q = p ? S.J[p] : [0, 0, 0];
      this.bones[n].position.set(a[0] - q[0], a[1] - q[1], a[2] - q[2]);
      (p ? this.bones[p] : this.group).add(this.bones[n]);
    }
    this.group.updateMatrixWorld(true);
    this.skeleton = new T.Skeleton(list);
    this.meshes = [];
    for (const { geo, mat } of S.meshes) {
      const m = new T.SkinnedMesh(geo, mat);
      m.bind(this.skeleton, new T.Matrix4());
      m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
      this.group.add(m); this.meshes.push(m);
    }
    this.restHips = this.bones.hips.position.clone();
    this._face(S);
    this.club = spec.club();
    this.club.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
    this.group.add(this.club);
    this.extras = Object.entries(spec.body?.extra || {}).map(([n, e]) => ({ b: this.bones[n], e, a: V(0, 0, 0), v: V(0, 0, 0) }));
    this.headPos = V(0, 0, 0); this.headVel = V(0, 0, 0);
    if (spec.attach) spec.attach(this, T);
    this.legLen = [S.J.legL, S.J.shinL, S.J.footL];
    this.blinkAt = 1 + Math.random() * 3; this.time = Math.random() * 10; this.lookAt = null; this.look = [0, 0];
  }

  _face(S) {
    const f = this.spec.face, J = S.J.head, head = this.bones.head;
    this.face = new T.Group(); this.face.position.set(-J[0], -J[1], -J[2]); head.add(this.face);
    this.eyes = f.eyes.map((e) => { const y = makeEye(e, f.lid || f.skin); this.face.add(y.g); return y; });
    this.brows = (f.brows || []).map((b) => {
      const g = new T.Group();
      const c = new T.CatmullRomCurve3(b.pts.map((p) => V(...p)));
      const m = new T.Mesh(taper(c, b.r, 18, 8), new T.MeshStandardMaterial({ color: b.color, roughness: 0.95 }));
      m.castShadow = true;
      g.add(m); g.position.set(...b.at); this.face.add(g);
      return { g, y: b.at[1], side: Math.sign(b.at[0]) || 1 };
    });
    if (f.mouth) { this.mouth = makeMouth(f.mouth, S.depth, f.lip || f.skin); this.face.add(this.mouth.g); this.setMouth({}); }
  }

  setMouth({ smile = 0.4, open = 0, wide = 0, skew = 0, teeth }) { this.mouth?.set({ smile, open, wide, skew, teeth }); }

  /**
   * Puts the body in a pose (see anim.js): numbers only, so poses can be mixed.
   */
  pose(p, dt = 0) {
    const B = this.bones;
    this.time += dt;
    B.hips.position.copy(this.restHips).add(TMP.set(p.hips[0], p.hips[1], p.hips[2]));
    B.hips.rotation.set(p.hipsR[0], p.hipsR[1], p.hipsR[2]);
    B.spine.rotation.set(p.spine[0], p.spine[1], p.spine[2]);
    B.chest.rotation.set(p.chest[0], p.chest[1], p.chest[2]);
    B.neck.rotation.set(p.head[0] * 0.35, p.head[1] * 0.35, p.head[2] * 0.35);
    B.head.rotation.set(p.head[0] * 0.65, p.head[1] * 0.65, p.head[2] * 0.65);
    this.group.updateWorldMatrix(true, false);
    B.hips.updateWorldMatrix(false, true);
    const sh = V(p.shaft[0], p.shaft[1], p.shaft[2]).normalize(), grip = V(...p.grip);
    this._limb('arm', 'fore', 'hand', 'R', p.hR, p.one, grip, sh, p.poleR, p.palmR);
    this._limb('arm', 'fore', 'hand', 'L', p.hL, p.two, grip.clone().addScaledVector(sh, -0.085), sh, p.poleL, p.palmL);
    for (const s of ['L', 'R']) this._leg(s, s === 'L' ? p.footL : p.footR);
    // the club
    this.club.visible = p.club > 0.5;
    this.club.position.copy(grip);
    this.club.quaternion.setFromUnitVectors(DOWN, sh);
    this.club.rotateY(p.clubTurn || 0);
    this._expression(p, dt);
    this._jiggle(dt);
  }

  _limb(a, b, c, s, target, onClub, grip, shaft, pole, palm) {
    const k = s === 'L' ? 1 : -1, A = this.bones[a + s], F = this.bones[b + s], H = this.bones[c + s], chest = A.parent;
    const toChest = MAT.copy(chest.matrixWorld).invert().multiply(this.group.matrixWorld);
    const sh = V(0, 0, 0).copy(shaft).transformDirection(toChest);
    const free = V(...target).applyMatrix4(toChest), onG = V(0, 0, 0).copy(grip).applyMatrix4(toChest);
    const S0 = A.position;
    // where the wrist must be so that the fingers close around the shaft
    const dir = onG.clone().sub(S0).normalize(); dir.addScaledVector(sh, -dir.dot(sh) * 0.85).normalize();
    const pn = V(0, 0, 0).crossVectors(dir, sh).multiplyScalar(-k);
    const wrist = onG.clone().addScaledVector(dir, -HAND.reach).addScaledVector(pn, -HAND.palm);
    const W = free.lerp(wrist, onClub);
    const P = V(pole[0] * k, pole[1], pole[2]).applyMatrix4(MAT2.extractRotation(toChest));
    const d0 = REST_ARM[s], p0 = BACK;
    const [r1, r2, fd] = ik(S0, W, F.position.length(), H.position.length(), P, d0, p0);
    A.quaternion.copy(r1);
    F.quaternion.copy(r1.clone().invert().multiply(r2));
    let r3 = r2;
    if (onClub > 0.01) {
      const d = fd.clone().addScaledVector(sh, -fd.dot(sh)).normalize();
      const g = frame(d, sh.clone().negate()).multiply(frame(d0, FWD).invert());
      r3 = r2.clone().slerp(new T.Quaternion().setFromRotationMatrix(g), onClub);
    }
    if (palm && onClub < 0.99) { const q = new T.Quaternion().setFromEuler(new T.Euler(palm[0], palm[1] * k, palm[2] * k)); r3 = r3.clone().multiply(q.slerp(new T.Quaternion(), onClub)); }
    H.quaternion.copy(r2.clone().invert().multiply(r3));
  }

  _leg(s, t) {
    const k = s === 'L' ? 1 : -1, A = this.bones[`leg${s}`], F = this.bones[`shin${s}`], H = this.bones[`foot${s}`], hips = A.parent, J = this.J[`foot${s}`];
    const toHips = MAT.copy(hips.matrixWorld).invert().multiply(this.group.matrixWorld);
    const W = V(J[0] + t[0] * 1, J[1] + t[1], J[2] + t[2]).applyMatrix4(toHips);
    const yaw = t[3] || 0, pitch = t[4] || 0;
    const P = V(sin(yaw) * 0.7 + k * 0.18, 0, 1).applyMatrix4(MAT2.extractRotation(toHips));
    const d0 = F.position.clone().normalize();
    const [r1, r2] = ik(A.position, W, F.position.length(), H.position.length(), P, d0, FWD, H.position.clone().normalize());
    A.quaternion.copy(r1);
    F.quaternion.copy(r1.clone().invert().multiply(r2));
    const foot = new T.Quaternion().setFromRotationMatrix(MAT2.extractRotation(toHips)).multiply(new T.Quaternion().setFromEuler(new T.Euler(pitch, yaw, 0, 'YXZ')));
    H.quaternion.copy(r2.clone().invert().multiply(foot));
  }

  _expression(p, dt) {
    const f = p.face;
    this.blinkAt -= dt;
    let blink = 0;
    if (this.blinkAt < 0) { blink = sin(clamp(-this.blinkAt / 0.16, 0, 1) * PI); if (this.blinkAt < -0.16) this.blinkAt = 0.8 + Math.random() * 4; }
    const lx = f[7], ly = f[8];
    this.eyes.forEach((e, i) => {
      const spec = this.spec.face.eyes[i], lid = clamp(max(f[0] + (spec.droop || 0), blink), 0, 1.15);
      e.look.rotation.set(-ly * 0.5, lx * 0.6, 0);
      e.up.rotation.set(-0.95 + lid * 1.35, 0, (spec.slant || 0));
      e.low.rotation.set(PI + 0.8 - clamp(f[1] + blink * 0.4, 0, 1) * 0.75, 0, 0);
      e.spark.visible = lid < 0.75;
    });
    for (const b of this.brows) { b.g.position.y = b.y + f[2] * 0.035; b.g.rotation.z = -b.side * f[3] * 0.45; }
    const key = `${f[4].toFixed(2)}${f[5].toFixed(2)}${f[6].toFixed(2)}`;
    if (key !== this.mouthKey) { this.mouthKey = key; this.setMouth({ smile: f[4], open: max(0, f[5]), wide: f[6], skew: this.spec.face.skew || 0, teeth: this.spec.face.teeth }); }
  }

  /** Beards, braids and antennae swing with the head. */
  _jiggle(dt) {
    if (!this.extras.length || !dt) return;
    this.bones.head.getWorldPosition(TMP);
    const s = this.group.getWorldScale(TMP2).x || 1, h = min(dt, 0.05);
    const vel = TMP.clone().sub(this.headPos).divideScalar(h * s); this.headPos.copy(TMP);
    if (vel.length() > 12) vel.set(0, 0, 0);
    const acc = vel.clone().sub(this.headVel).divideScalar(h).clampLength(0, 40); this.headVel.copy(vel);
    acc.applyQuaternion(this.bones.head.getWorldQuaternion(Q).invert());
    for (const x of this.extras) {
      const k = x.e.stiff || 90, c = x.e.damp || 7, g = x.e.gain || 0.03;
      x.v.x += (-x.a.x * k - x.v.x * c + (acc.z * g + 0) * 60 * (x.e.up ? -1 : 1)) * h;
      x.v.z += (-x.a.z * k - x.v.z * c - acc.x * g * 60 * (x.e.up ? -1 : 1)) * h;
      x.a.addScaledVector(x.v, h); x.a.clampScalar(-0.7, 0.7);
      x.b.rotation.set(x.a.x, 0, x.a.z);
    }
  }

  dispose() { this.group.removeFromParent(); this.skeleton.dispose(); }
}

const DOWN = V(0, -1, 0), FWD = V(0, 0, 1), BACK = V(0, 0, -1), TMP = V(0, 0, 0), TMP2 = V(0, 0, 0), MAT = new T.Matrix4(), MAT2 = new T.Matrix4(), Q = new T.Quaternion();
const REST_ARM = { L: V(1, -1, 0).normalize(), R: V(-1, -1, 0).normalize() };

/** Rotation matrix with x along d and the second axis towards n. */
function frame(d, n) {
  const x = d.clone().normalize(), y = n.clone().addScaledVector(x, -n.dot(x)).normalize(), z = V(0, 0, 0).crossVectors(x, y);
  return new T.Matrix4().makeBasis(x, y, z);
}

/** Two-bone inverse kinematics; pole: where the joint points. */
function ik(S, W, a, b, pole, d0, p0, e0 = d0) {
  const to = W.clone().sub(S), L = clamp(to.length(), abs(a - b) + 0.01, (a + b) * 0.998);
  to.normalize();
  const p = pole.clone().addScaledVector(to, -pole.dot(to)).normalize();
  const ca = clamp((a * a + L * L - b * b) / (2 * a * L), -1, 1), sa = Math.sqrt(1 - ca * ca);
  const u = to.clone().multiplyScalar(ca).addScaledVector(p, sa);
  const v = to.clone().multiplyScalar(L).addScaledVector(u, -a).normalize();
  // the hinge stays perpendicular to the plane of the limb, so nothing twists
  const n = V(0, 0, 0).crossVectors(to, p), n0 = V(0, 0, 0).crossVectors(d0, p0);
  const q1 = new T.Quaternion().setFromRotationMatrix(frame(u, n).multiply(frame(d0, n0).invert()));
  const q2 = new T.Quaternion().setFromRotationMatrix(frame(v, n).multiply(frame(e0, n0).invert()));
  return [q1, q2, v];
}

/** A tube that gets thinner at both ends. */
export function taper(curve, r, n = 20, k = 8, end = 0.25) {
  const g = new T.TubeGeometry(curve, n, 1, k, false), p = g.attributes.position, c = V(0, 0, 0);
  for (let i = 0; i <= n; i++) {
    curve.getPointAt(i / n, c);
    const w = r * (end + (1 - end) * Math.pow(sin((0.04 + 0.92 * (i / n)) * PI), 0.6));
    for (let j = 0; j <= k; j++) { const q = i * (k + 1) + j; p.setXYZ(q, c.x + (p.getX(q) - c.x) * w, c.y + (p.getY(q) - c.y) * w, c.z + (p.getZ(q) - c.z) * w); }
  }
  g.computeVertexNormals();
  return g;
}
