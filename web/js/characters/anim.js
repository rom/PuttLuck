// How the golfers move. An animation is a function of time that returns a
// pose: plain numbers, so any two can be blended. Hands and feet are targets
// for the inverse kinematics in rig.js; when `one` / `two` are 1, the right /
// left hand holds the club wherever the club goes.

const { sin, cos, PI, min, max, abs, pow } = Math;
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ease = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
const out = (t) => 1 - pow(1 - clamp(t), 3);
/** Piecewise curve through [time, value] with smooth steps. */
const key = (t, ...k) => { if (t <= k[0][0]) return k[0][1]; for (let i = 1; i < k.length; i++) if (t < k[i][0]) return k[i - 1][1] + (k[i][1] - k[i - 1][1]) * ease((t - k[i - 1][0]) / (k[i][0] - k[i - 1][0])); return k[k.length - 1][1]; };

// face: upper lid, lower lid, brow height, brow anger, smile, open, wide, look x, look y
export const FACES = {
  calm: [0.12, 0.05, 0, 0, 0.45, 0, 0, 0, 0], happy: [0.1, 0.45, 0.5, -0.2, 1, 0.5, 0.25, 0, 0], ecstatic: [0, 0.6, 1, -0.3, 1, 1, 0.4, 0, 0.1],
  focus: [0.4, 0.45, -0.35, 0.55, 0.05, 0, -0.25, 0, -0.5], sad: [0.35, 0, 0.45, -0.9, -0.9, 0.12, 0, 0, -0.4], angry: [0.25, 0.5, -0.5, 1, -0.7, 0.45, 0.2, 0, 0],
  shock: [-0.35, -0.3, 1.2, -0.2, -0.3, 0.95, -0.35, 0, 0], smug: [0.45, 0.4, 0.3, 0.2, 0.9, 0, 0.1, 0.5, 0], sing: [0.6, 0.4, 0.8, -0.3, 0.5, 0.8, -0.2, 0, 0.2],
};

export function base() {
  return {
    hips: [0, 0, 0], hipsR: [0, 0, 0], spine: [0, 0, 0], chest: [0, 0, 0], head: [0, 0, 0],
    hL: [0.33, 0.52, 0.06], hR: [-0.33, 0.52, 0.06], poleL: [0.5, -0.3, -1], poleR: [0.5, -0.3, -1], palmL: [0, 0, 0], palmR: [0, 0, 0],
    footL: [0.02, 0, 0.0, 0.2, 0], footR: [-0.02, 0, 0.0, -0.2, 0],
    grip: [-0.33, 0.6, 0.12], shaft: [-0.1, -1, 0.12], one: 0, two: 0, club: 1, clubTurn: 0, root: [0, 0, 0], face: FACES.calm.slice(),
  };
}
const set = (p, o) => Object.assign(p, o);

/**
 * Every animation gets (t, s, a): seconds, the size of this golfer's body
 * (s.y: height of the hips, s.sh: shoulder height, s.arm: arm length) and
 * arguments. Animations with a length end; the others go on.
 */
export const ANIMS = {
  /** Waiting, leaning on the club. */
  idle(t, s) {
    const p = base(), b = sin(t * 1.9), w = sin(t * 0.43), q = sin(t * 0.31 + 1);
    const lean = 0.35;
    set(p, { hips: [w * 0.018, -0.006 + b * 0.004, 0], hipsR: [0, w * 0.06, w * 0.03], spine: [0.02 + b * 0.012, 0, -w * 0.03], chest: [b * 0.018, -w * 0.05, -w * 0.02], head: [0.02 + sin(t * 0.7) * 0.04, q * 0.35, w * 0.05] });
    set(p, { grip: [-s.sw - 0.2, s.len + 0.012, 0.13], shaft: [-0.05, -1, 0.05], one: 1, hL: [s.sw + 0.1, s.y + 0.03 + b * 0.005, 0.075], poleL: [1, 0, -0.6], palmL: [0.3, 0.6, 0.4] });
    p.face[7] = q * 0.6; p.lean = lean;
    return p;
  },
  /** At the ball: stands beside it. The ball lies at (0, 0, reach). a.back 0..1 draws the club back. */
  address(t, s, a = {}) { return swing(s, -(a.back || 0) * 1.0 + sin(t * 2.2) * 0.02 * (1 - (a.back || 0)), t, a); },
  /** The stroke itself; contact at STRIKE seconds. */
  putt(t, s, a = {}) {
    const k = a.power ?? 0.5, amp = 0.35 + k * 0.85;
    const ang = key(t, [0, -(a.back || 0)], [0.02, -(a.back || 0)], [0.08, -amp * 1.02]) * (t < 0.08 ? 1 : 0) + (t >= 0.08 ? key(t, [0.08, -amp], [STRIKE, 0], [0.42, amp * 0.95], [0.9, amp * 0.85]) : 0);
    const p = swing(s, ang, t, a), look = ease((t - 0.35) / 0.35);
    p.head[1] += look * 0.75; p.head[0] -= look * 0.25; p.spine[1] += look * 0.18; p.face[7] = look * 0.6; p.face[8] = -0.5 + look * 0.4;
    return p;
  },
  /** Watching the ball roll. */
  watch(t, s) {
    const p = ANIMS.idle(t, s), k = sin(t * 3.4);
    set(p, { hips: [0.02, -0.03 + abs(k) * 0.008, 0], spine: [0.16, 0, 0], head: [-0.08, 0.1, k * 0.09] });
    p.hL = [0.06, s.sh + 0.09, 0.2]; p.poleL = [1, -0.6, 0]; p.palmL = [0, 1.0, 0.5];
    p.face = [-0.05, 0.1, 0.8, -0.4, 0.05, 0.12, -0.3, 0, 0];
    return p;
  },
  walk(t, s, a = {}) {
    const p = base(), f = t * (a.rate || 7.5), st = 0.16, l = (o) => { const c = cos(f + o), z = sin(f + o) * st; return [0, max(0, c) * 0.09, z, 0.12, max(0, c) * -0.3 + max(0, -sin(f + o)) * 0.25]; };
    set(p, { footL: l(0), footR: l(PI), hips: [sin(f) * 0.012, abs(cos(f)) * 0.026 - 0.028, 0], hipsR: [0.03, sin(f) * 0.14, cos(f) * 0.05], spine: [0.06, -sin(f) * 0.1, 0], chest: [0, -sin(f) * 0.14, -cos(f) * 0.04], head: [0, sin(f) * 0.1, 0] });
    p.hL = [s.sw + 0.15, s.y + 0.03, 0.03 - sin(f) * 0.17]; p.poleL = [0.4, -0.2, -1];
    p.grip = [-s.sw - 0.13, s.sh - 0.05 + abs(cos(f)) * 0.012, 0.14]; p.shaft = [0.08, 0.55, -1]; p.one = 1; // the club over the shoulder
    p.face[4] = 0.7;
    return p;
  },
  wave(t, s) {
    const p = ANIMS.idle(t, s), k = ease(t / 0.35) * (1 - ease((t - 2) / 0.4)), w = sin(t * 11);
    p.hL = p.hL.map((v, i) => v + ([s.sw + 0.2 + w * 0.05, s.sh + 0.34, 0.12][i] - v) * k); p.poleL = [1, -0.6, -0.2]; p.palmL = [0, -0.6 * k, 0.5 * k + w * 0.25 * k];
    p.head[2] = 0.12 * k; p.face = mixA(p.face, FACES.happy, k);
    return p;
  },
  jump(t, s) {
    const p = base(), f = (t % 0.72) / 0.72, air = f > 0.22 && f < 0.82 ? sin(((f - 0.22) / 0.6) * PI) : 0, sq = f < 0.22 ? sin((f / 0.22) * PI) : f > 0.82 ? sin(((f - 0.82) / 0.18) * PI) * 0.8 : 0;
    set(p, { root: [0, air * 0.34, 0], hips: [0, -sq * 0.12, -sq * 0.03], spine: [sq * 0.3 - air * 0.15, 0, 0], chest: [-air * 0.15, 0, 0], head: [-0.25 * air, 0, sin(t * 9) * 0.08] });
    set(p, { footL: [0.05 * air, -0.0, -0.1 * air, 0.3, 0.7 * air], footR: [-0.05 * air, 0, 0.03 * air, -0.3, 0.5 * air], hL: [s.sw + 0.17, s.sh + 0.12 + air * 0.25, 0.08], poleL: [1, -0.4, -0.3] });
    set(p, { grip: [-s.sw - 0.16, s.sh + 0.14 + air * 0.24, 0.1], shaft: [-0.35, 1, 0.1 + sin(t * 14) * 0.15], one: 1, face: FACES.ecstatic.slice() });
    return p;
  },
  dance(t, s, a = {}) {
    const p = base(), b = t * PI * 2 * ((a.bpm || 118) / 120), st = Math.floor(b / (PI * 2) / 2) % 3, bob = abs(sin(b / 2 * 2)), k = sin(b), side = sin(b / 2);
    set(p, { hips: [side * 0.06, -0.05 + bob * 0.035, 0], hipsR: [0, side * 0.35, k * 0.13], spine: [0.05, -side * 0.2, -k * 0.1], chest: [0, -side * 0.25, -k * 0.08], head: [k * 0.08, side * 0.3, k * 0.12] });
    p.footL = [0.05, max(0, side) * 0.06, 0, 0.35, max(0, side) * 0.4]; p.footR = [-0.05, max(0, -side) * 0.06, 0, -0.35, max(0, -side) * 0.4];
    if (st === 0) { // the point
      p.hL = [s.sw + 0.26 * max(0, side) + 0.05, s.y + 0.05 + 0.75 * max(0, side) * s.y, 0.14]; p.grip = [-s.sw - 0.2 * max(0, -side) - 0.1, s.y + 0.15 + 0.55 * max(0, -side), 0.16]; p.shaft = [-0.7, 0.8, 0.2];
    } else if (st === 1) { // rolling fists
      p.hL = [0.06, s.sh - 0.1 + sin(b * 2) * 0.05, 0.25 + cos(b * 2) * 0.05]; p.grip = [-0.06, s.sh - 0.1 - sin(b * 2) * 0.05, 0.27 - cos(b * 2) * 0.05]; p.shaft = [-1, 0.25, 0.1];
    } else { p.hL = [s.sw + 0.17, s.sh + 0.2 + k * 0.06, 0.08]; p.grip = [-s.sw - 0.17, s.sh + 0.2 - k * 0.06, 0.08]; p.shaft = [0.9, 0.35, 0]; }
    p.one = 1; p.poleL = [1, -0.5, -0.3]; p.poleR = [1, -0.5, -0.3];
    p.face = mixA(FACES.happy, FACES.sing, 0.5 + 0.5 * side);
    return p;
  },
  /** One proud fist pulled down. */
  fist(t, s) {
    const p = ANIMS.idle(t, s), k = key(t, [0, 0], [0.22, 1], [0.38, 0.2], [0.5, 0.75], [0.62, 0.2], [1.6, 0.2], [2, 0]), on = ease(t / 0.2) * (1 - ease((t - 1.7) / 0.3));
    p.hL = p.hL.map((v, i) => v + ([s.sw + 0.08, s.sh - 0.12 + k * 0.32, 0.2 - k * 0.04][i] - v) * on); p.poleL = [0.7, -1, -0.5];
    p.hips[1] -= 0.06 * on * (1 - k); p.spine[0] += 0.12 * on * (1 - k); p.head[0] -= 0.1 * on; p.face = mixA(p.face, [0.35, 0.6, 0.1, 0.5, 0.9, 0.55, 0.3, 0, 0], on);
    return p;
  },
  bow(t, s) {
    const p = ANIMS.idle(t, s), k = key(t, [0, 0], [0.5, 1], [1.3, 1], [1.9, 0]);
    p.spine[0] += 0.55 * k; p.chest[0] += 0.35 * k; p.head[0] += 0.2 * k; p.hips[2] -= 0.08 * k; p.hipsR[0] += 0.15 * k;
    p.hL = p.hL.map((v, i) => v + ([0.02, s.sh - 0.28, 0.32][i] - v) * k); p.face = mixA(p.face, FACES.smug, 1); p.footR = [-0.02, 0, -0.1 * k, -0.4, 0.2 * k];
    return p;
  },
  /** Hands over the face, shaking the head. */
  facepalm(t, s) {
    const p = ANIMS.idle(t, s), k = ease(t / 0.3);
    p.hL = p.hL.map((v, i) => v + ([0.035, s.head - 0.02, 0.3][i] - v) * k); p.poleL = [0.8, -1, 0.3]; p.palmL = [0, 1.5 * k, 0.9 * k];
    p.head = [0.35 * k, sin(t * 5) * 0.22 * k, 0]; p.spine[0] += 0.18 * k; p.chest[0] += 0.12 * k; p.hips[1] -= 0.02 * k; p.face = mixA(p.face, FACES.sad, k); p.face[0] = 1 * k;
    return p;
  },
  /** On the knees, howling at the sky, drumming the ground. */
  despair(t, s) {
    const p = base(), k = ease(t / 0.45), h = ease((t - 0.35) / 0.3), pound = t > 1.5 ? abs(sin(t * 8)) : 0, up = h * (1 - ease((t - 1.3) / 0.3)), dn = ease((t - 1.3) / 0.3);
    set(p, { hips: [0, -s.knee * 0.98 * k, -0.02 * k], footL: [0.03, 0.02 * k, -0.24 * k, 0.1, 1.35 * k], footR: [-0.03, 0.02 * k, -0.24 * k, -0.1, 1.35 * k], spine: [-0.25 * up + 0.75 * dn, 0, 0], chest: [-0.3 * up + 0.4 * dn, 0, 0], head: [-0.75 * up + 0.05 * dn, 0, sin(t * 13) * 0.05 * up] });
    const y0 = s.sh - s.knee;
    p.hL = [s.sw + 0.17, y0 + 0.15 + 0.12 * up - dn * (y0 + 0.06 - pound * 0.17), 0.12 + dn * 0.26]; p.hR = [-p.hL[0], p.hL[1] - dn * 0.0 + dn * (abs(cos(t * 8)) - pound) * 0.17 * (t > 1.5 ? 1 : 0), p.hL[2]];
    p.poleL = p.poleR = [1, -0.2, -0.6]; p.palmL = p.palmR = [0, -0.8 * up, 0]; p.club = t < 0.12 ? 1 : 0; p.face = mixA(FACES.shock, FACES.sad, dn); p.face[5] = 0.55 + 0.45 * up + 0.2 * sin(t * 17);
    return p;
  },
  /** Bends the club, stamps, thinks better of it. */
  rage(t, s) {
    const p = base(), k = ease(t / 0.25), f = t * 13, st = sin(f);
    set(p, { hips: [st * 0.01, -0.05 * k, 0], spine: [0.18 * k, 0, 0], head: [0.05, st * 0.12, 0], footL: [0.05, max(0, st) * 0.12, 0, 0.3, 0], footR: [-0.05, max(0, -st) * 0.12, 0, -0.3, 0] });
    set(p, { grip: [-0.02, s.sh - 0.02 + abs(st) * 0.08, 0.27], shaft: [0.25, 1, -0.2 + st * 0.15], one: 1, two: 1, face: FACES.angry.slice() }); p.face[5] = 0.4 + 0.4 * abs(st);
    return p;
  },
  shrug(t, s) {
    const p = ANIMS.idle(t, s), k = key(t, [0, 0], [0.3, 1], [1.2, 1], [1.6, 0]);
    p.hL = p.hL.map((v, i) => v + ([s.sw + 0.24, s.sh - 0.13, 0.18][i] - v) * k); p.poleL = [0.6, -1, -0.4]; p.palmL = [0, -1.3 * k, 0.9 * k]; p.head[2] = 0.25 * k; p.head[1] *= 1 - k; p.chest[0] -= 0.06 * k; p.face = mixA(p.face, [0.3, 0, 1, -0.6, -0.35, 0, 0.1, 0, 0], k);
    return p;
  },
  /** Dodges, points and laughs at somebody else's misfortune. */
  laugh(t, s) {
    const p = ANIMS.idle(t, s), k = ease(t / 0.3), h = abs(sin(t * 9)) * k;
    p.spine[0] += (0.2 + h * 0.08) * k; p.hips[1] -= 0.02 * h; p.chest[0] += 0.05 * h; p.head[0] = -0.2 * k + h * 0.1; p.hL = p.hL.map((v, i) => v + ([0.16, s.sh - 0.05, 0.42][i] - v) * k); p.poleL = [1, -1, 0];
    p.face = [0.75 * k, 0.8 * k, 0.6, -0.2, 1, 0.6 + 0.35 * h, 0.4, 0, 0];
    return p;
  },
  /** On the podium with a trophy: both arms up. */
  hero(t, s) {
    const p = base(), b = sin(t * 2.6);
    set(p, { hips: [0, b * 0.01, 0], chest: [-0.15, sin(t * 1.3) * 0.12, 0], spine: [-0.05, 0, 0], head: [-0.15, sin(t * 1.3) * 0.25, 0], hL: [s.sw + 0.03, s.sh + s.arm * 0.93 + b * 0.012, 0.09], hR: [-s.sw - 0.03, s.sh + s.arm * 0.93 + b * 0.012, 0.09], poleL: [1, 0, -0.4], poleR: [1, 0, -0.4], palmL: [0, 0, 0.8], palmR: [0, 0, 0.8], footL: [0.06, 0, 0, 0.35, 0], footR: [-0.06, 0, 0, -0.35, 0], club: 0, face: FACES.ecstatic.slice() });
    p.face[5] = 0.7 + 0.2 * b;
    return p;
  },
};
export const STRIKE = 0.24;
/** Lengths of the animations that end by themselves. */
export const LENGTH = { putt: 1.5, wave: 2.4, fist: 2, bow: 1.9, shrug: 1.6, jump: 2.88, rage: 2.4, laugh: 2.6, facepalm: 2.8, despair: 4.2, dance: 6 };
export const CHEERS = { birger: ['jump', 'fist'], greta: ['dance', 'bow'], bogey: ['jump', 'fist'], hookshot: ['fist', 'jump'], dolores: ['dance', 'dance'], clanks: ['bow', 'fist'], moose: ['dance', 'jump'], zorp: ['dance', 'jump'] };
export const SULKS = { birger: ['rage', 'despair'], greta: ['shrug', 'facepalm'], bogey: ['facepalm', 'rage'], hookshot: ['rage', 'shrug'], dolores: ['shrug', 'despair'], clanks: ['despair', 'facepalm'], moose: ['shrug', 'despair'], zorp: ['shrug', 'rage'] };

const mixA = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);

/** Bent over the ball; the club swings around a point between the shoulders. */
function swing(s, ang, t, a) {
  const p = base(), top = [0, s.sh + 0.03, 0.1], R = s.reach, L = Math.hypot(top[1] - 0.012, R - top[2]);
  const bend = 0.34;
  set(p, { hips: [0, -0.045, -0.075], hipsR: [0.12, ang * 0.05, 0], spine: [bend * 0.6, ang * 0.12, 0], chest: [bend * 0.55, ang * 0.2, ang * 0.04], head: [0.1, -ang * 0.22, 0], footL: [0.055, 0, 0, 0.28, 0], footR: [-0.055, 0, 0, -0.28, 0] });
  // straight line from the pivot to the ball, turned around the axis along z
  const dy = (top[1] - 0.012) / L, dz = (R - top[2]) / L, dir = [sin(ang), -cos(ang) * dy, cos(ang) * dz];
  const g = L - s.len;
  set(p, { shaft: dir, grip: [top[0] + dir[0] * g, top[1] + dir[1] * g, top[2] + dir[2] * g], one: 1, two: 1, poleL: [0.9, -0.5, -0.6], poleR: [0.9, -0.5, -0.6], face: FACES.focus.slice() });
  if (a && a.think) p.face[7] = sin(t * 1.4) * 0.8;
  return p;
}

/** Mixes two poses. */
export function mix(a, b, k) {
  if (k <= 0) return a;
  if (k >= 1) return b;
  const o = {};
  for (const n in b) o[n] = Array.isArray(b[n]) ? mixA(a[n] || b[n], b[n], k) : n === 'club' ? (k < 0.5 ? a[n] : b[n]) : (a[n] || 0) + (b[n] - (a[n] || 0)) * k;
  return o;
}

/** Plays animations on a golfer and blends from one to the next. */
export class Animator {
  constructor(golfer) {
    this.g = golfer; const J = golfer.J, len = golfer.club.userData.len;
    this.size = { y: J.hips[1], sh: J.armL[1], sw: J.armL[0], knee: J.shinL[1], head: golfer.spec.face.eyes[0].at[1], len, arm: golfer.bones.foreL.position.length() + golfer.bones.handL.position.length(), reach: 0 };
    // how far away the ball lies when the arms hang down comfortably
    this.size.reach = clamp(Math.sqrt(max(0.05, pow(len + this.size.arm * 0.8, 2) - pow(this.size.sh, 2))) + 0.1, 0.4, 0.56);
    this.name = 'idle'; this.t = Math.random() * 5; this.args = {}; this.from = null; this.fade = 1; this.queue = [];
    this.speed = 1;
  }

  play(name, args = {}, fade = 0.25) {
    if (name === this.name && !LENGTH[name]) { this.args = args; return; }
    this.from = this.last || null; this.fade = this.from ? 0 : 1; this.fadeTime = fade;
    this.name = name; this.args = args; this.t = args.t || 0; this.done = false;
  }

  update(dt) {
    this.t += dt * this.speed;
    const len = LENGTH[this.name];
    if (len && this.t > len && !this.args.hold) { const n = this.args.next || 'idle'; this.play(n, this.args.nextArgs || {}, 0.35); }
    let p = ANIMS[this.name](this.t, this.size, this.args);
    if (this.fade < 1) { this.fade = min(1, this.fade + dt / this.fadeTime); p = mix(this.from, p, ease(this.fade)); }
    this.last = p;
    this.g.group.children.length && this.g.pose(p, dt);
    return p;
  }
}
export { ease, out as easeOut };
