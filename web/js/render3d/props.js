// Puts the obstacles together: which model, which moving parts, and how they
// follow the same clock as the physics (core/level.js), so that what you see
// is what the ball hits.

import * as T from '../../vendor/three.bundle.js';
import { blowing, moverPos, phase, RAD, shut, spinAngle, swingAngle, WALL_H } from '../core/level.js';
import { LOOP_R } from '../core/physics.js';
import { model } from './models.js';
import { clock, surface } from './surface.js';

const { sin, cos, PI, max, min, abs, hypot, asin } = Math;
const TAU = PI * 2;
const mats = new Map();
/** Shared simple materials. */
export function paint(color, { metal = 0, rough = 0.5, glow = 0, emissive = color, ...rest } = {}) {
  const k = JSON.stringify([color, metal, rough, glow, emissive, rest]);
  if (!mats.has(k)) mats.set(k, new T.MeshStandardMaterial({ color, metalness: metal, roughness: rough, ...(glow ? { emissive, emissiveIntensity: glow } : {}), ...rest }));
  return mats.get(k);
}
export function put(to, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) {
  const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); if (typeof s === 'number') m.scale.setScalar(s); else m.scale.set(...s);
  m.castShadow = m.receiveShadow = true; to.add(m); return m;
}
const cyl = (r1, r2, h, n = 24, open = false) => new T.CylinderGeometry(r1, r2, h, n, 1, open), sph = (r, a = 28, b = 20) => new T.SphereGeometry(r, a, b), tor = (R, r, a = 12, b = 40, arc = TAU) => new T.TorusGeometry(R, r, a, b, arc);
const rbox = (x, y, z, r = 0.03, n = 3) => new T.RoundedBoxGeometry(x, y, z, n, r);
const tube = (pts, r, n = 40, k = 14) => new T.TubeGeometry(new T.CatmullRomCurve3(pts.map((p) => new T.Vector3(...p))), n, r, k);

/** Little shader discs and flows: swirl, flow (arrows), wind, beam. */
function fx(kind, a, b, { len = 1, ...extra } = {}) {
  return new T.ShaderMaterial({
    transparent: true, depthWrite: false, side: T.DoubleSide, ...extra,
    uniforms: { t: clock, a: { value: new T.Color(a) }, b: { value: new T.Color(b) }, on: { value: 1 }, k: { value: { swirl: 0, flow: 1, wind: 2, beam: 3, spiral: 4, hole: 5, belt: 6 }[kind] }, len: { value: len } },
    vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec2 u; uniform float t,on,len; uniform vec3 a,b; uniform int k;
      float h(vec2 p){ return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      void main(){ vec2 p=u*2.-1.; float r=length(p), g=atan(p.y,p.x); vec4 c=vec4(0.);
      if(k==0){ float s=.5+.5*sin(g*3.+r*9.-t*5.+n(p*4.+t)*1.5); c=vec4(mix(a,b,s)*(1.+.9*(1.-r)),smoothstep(1.,.86,r)); }
      else if(k==1){ float x=u.x*len-t*1.6; float q=fract(x-abs(p.y)*.45); float s=smoothstep(.0,.08,q)*smoothstep(.5,.42,q); c=vec4(mix(a,b,s),mix(.55,1.,s)*smoothstep(1.,.94,abs(p.y))); c.rgb*=1.+s*.9; }
      else if(k==2){ float w=n(vec2(u.x*3.-t*3.2,p.y*7.))*n(vec2(u.x*9.-t*7.,p.y*16.)); c=vec4(a,smoothstep(.12,.6,w)*.75*on*smoothstep(1.,.5,abs(p.y))*smoothstep(0.,.08,u.x)*smoothstep(1.,.5,u.x)); }
      else if(k==3){ c=vec4(a,on*.55*(1.-u.y)*(.7+.3*sin(u.y*24.+t*8.))); c.a=on*.5*pow(u.y,1.4)*(.75+.25*sin(u.y*40.-t*10.)); }
      else if(k==4){ float s=smoothstep(-.06,.06,sin(g*2.-log(r+.02)*5.+0.)); c=vec4(mix(a,b,s),smoothstep(1.,.98,r)); }
      else if(k==5){ float s=n(vec2(g*2.+6./(r+.15)-t*3.,r*6.-t)); float d=smoothstep(.28,.34,r); c=vec4(mix(a,b,s)*(.6+2.2*smoothstep(.62,.34,r))*d,max(1.-d,smoothstep(1.,.35,r)*(.35+.65*s))); }
      else { float x=fract(u.x*len*2.); float s=smoothstep(.0,.05,x)*smoothstep(1.,.95,x); c=vec4(mix(a,b,s),1.); }
      gl_FragColor=c;
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` });
}
const stripes = (a, b, n, dir = 0) => { // simple painted stripes along v (0) or u (1), or a spiral (2)
  const k = `${a}${b}${n}${dir}`; if (mats.has(k)) return mats.get(k);
  const m = new T.MeshStandardMaterial({ roughness: 0.3 }), ca = new T.Color(a), cb = new T.Color(b), v = (c) => `vec3(${c.r.toFixed(4)},${c.g.toFixed(4)},${c.b.toFixed(4)})`;
  m.defines = { USE_UV: '' };
  m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', `{ float q=${dir === 0 ? 'vUv.y' : dir === 1 ? 'vUv.x' : '(vUv.x*2.+vUv.y'}${dir === 2 ? `*${n.toFixed(1)})` : `*${n.toFixed(1)}`}; float w=fwidth(q); float s=smoothstep(.5-w,.5+w,abs(fract(q)*2.-1.)); diffuseColor.rgb=mix(${v(ca)},${v(cb)},s); }`); };
  m.customProgramCacheKey = () => k; mats.set(k, m); return m;
};

/** What each object needs sculpted before it can be shown. */
const NEED = { gnome: 'gnome', topiary: 'topiary', flamingo: 'flamingo', gopher: 'gopher', teapot: 'teapot', barrel: 'barrel', anchor: 'anchor', tentacle: 'tentacle', cupcake: 'cupcake', gummy: 'gummy', grave: 'grave', ghost: 'ghost', pumpkin: 'pumpkin', spider: 'spider', snowman: 'snowman', moose: 'elk', penguin: 'penguin', fern: 'fern', egg: 'egg', raptor: 'raptor', foot: 'foot', asteroid: 'asteroid', dice: 'dice', trex: ['trexhead', 'trexjaw'] };
export function modelsFor(o) {
  const n = o.skin === 'ufo' ? (o.t === 'mover' ? 'ufo' : null) : NEED[o.skin] || (o.t === 'popper' ? 'gopher' : null);
  return n ? [].concat(n) : [];
}

const POST = {
  gnome: (r) => model('gnome', { scale: r / 0.23 }), topiary: (r) => model('topiary', { scale: r / 0.27 }), flamingo: (r) => model('flamingo', { scale: max(0.9, r / 0.19) }), barrel: (r) => model('barrel', { scale: r / 0.28 }), pumpkin: (r) => model('pumpkin', { scale: r / 0.31 }), snowman: (r) => model('snowman', { scale: r / 0.29 }), fern: (r) => model('fern', { scale: r / 0.3 }), egg: (r) => model('egg', { scale: r / 0.27 }),
  gummy: (r, th, i) => model('gummy', { scale: r / 0.22, tint: ['#ff2f55', '#36c94a', '#ffb01f', '#8b4dff'][i % 4] }),
  lollipop(r, th, i) {
    const g = new T.Group(), a = ['#ff4f8b', '#3fb6ff', '#ffb52a', '#7fd83a'][i % 4]; put(g, cyl(0.04, 0.045, 1.05), paint('#ffffff', { rough: 0.4 }), 0, 0.5); const d = new T.Group(); d.position.y = 1.15; g.add(d);
    const m = put(d, new T.CylinderGeometry(0.36, 0.36, 0.1, 48).rotateX(PI / 2), paint(a, { rough: 0.15 })); m.castShadow = true; for (const s of [1, -1]) put(d, new T.CircleGeometry(0.345, 48), fx('spiral', a, '#ffffff', { side: T.FrontSide }), 0, 0, s * 0.052, 0, s < 0 ? PI : 0); put(d, tor(0.36, 0.05, 16, 56), paint(a, { rough: 0.12 })); put(g, cyl(r, r * 1.05, 0.1), paint('#ffd9ec', { rough: 0.35 }), 0, 0.05); g.userData.spin = d; return g;
  },
  mast(r) {
    const g = new T.Group(), wood = surface('planks', { a: '#a87042', b: '#6e4424' }); put(g, cyl(0.09, 0.14, 3.6), wood, 0, 1.8); put(g, cyl(r * 0.9, r, 0.16), wood, 0, 0.08); put(g, cyl(0.05, 0.05, 2.1).rotateZ(PI / 2), wood, 0, 2.95); put(g, cyl(0.045, 0.045, 1.8).rotateZ(PI / 2), wood, 0, 1.45);
    const s = new T.PlaneGeometry(1.8, 1.4, 14, 10), p = s.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) / 0.9, y = p.getY(i) / 0.7; p.setZ(i, 0.34 * (1 - x * x) * (1 - y * y * 0.8)); } s.computeVertexNormals(); const sail = put(g, s, stripes('#f7efdc', '#c93a34', 5, 1), 0, 2.2, 0.05); sail.material.side = T.DoubleSide;
    put(g, cyl(0.24, 0.17, 0.26, 20, true), wood, 0, 3.3).material.side = T.DoubleSide; const f = put(g, new T.PlaneGeometry(0.55, 0.32).translate(0.28, 0, 0), paint('#17171d', { side: T.DoubleSide, rough: 0.9 }), 0, 3.75); put(f, sph(0.06), paint('#fff'), 0.28, 0.03, 0, 0, 0, 0, [1, 1, 0.3]); put(f, new T.BoxGeometry(0.24, 0.028, 0.02), paint('#fff'), 0.28, -0.06, 0, 0, 0, 0.5); put(f, new T.BoxGeometry(0.24, 0.028, 0.02), paint('#fff'), 0.28, -0.06, 0, 0, 0, -0.5); return g;
  },
  beacon(r, th) { const g = new T.Group(); put(g, cyl(r * 0.75, r, 0.14), paint('#c9d2e6', { metal: 0.8, rough: 0.3 }), 0, 0.07); put(g, cyl(0.07, 0.1, 0.7), stripes('#ffffff', '#ff5a2a', 4), 0, 0.45); const l = put(g, sph(0.13), paint('#ff4a2a', { glow: 1.6, rough: 0.2 }), 0, 0.9); put(g, tor(0.13, 0.02), paint('#c9d2e6', { metal: 0.8, rough: 0.3 }), 0, 0.86, 0, PI / 2); g.userData.blink = l; return g; },
  singularity(r) { const g = new T.Group(); put(g, sph(r * 0.92), new T.MeshBasicMaterial({ color: '#000' }), 0, r + 0.12); const d = put(g, new T.PlaneGeometry(r * 6, r * 6), fx('hole', '#ff7a1f', '#ffe9a0', { blending: T.AdditiveBlending }), 0, r + 0.12, 0, -PI / 2 + 0.35); d.castShadow = false; g.userData.float = 0.05; return g; },
  cone(r) { const g = new T.Group(); put(g, new T.ConeGeometry(r, 0.75, 28), stripes('#ff6a1f', '#ffffff', 2.5), 0, 0.42); put(g, rbox(r * 2.3, 0.06, r * 2.3), paint('#ff6a1f'), 0, 0.03); return g; },
};

function bumper(o, th, i) {
  const g = new T.Group(), cols = ['#ff3b6b', '#3fb6ff', '#ffc52a', '#7fe03a', '#c05cff'], c = th.id === 'candy' || th.id === 'casino' ? cols[i % 5] : th.accent;
  put(g, cyl(o.r * 0.82, o.r * 0.95, 0.1, 36), paint('#e9ecf4', { metal: 0.9, rough: 0.2 }), 0, 0.05); put(g, cyl(o.r * 0.6, o.r * 0.7, 0.24, 36), paint(c, { glow: 0.5, rough: 0.2 }), 0, 0.2); const ring = put(g, tor(o.r * 0.86, 0.045, 14, 48), paint('#ffffff', { rough: 0.3 }), 0, 0.17, 0, PI / 2);
  const top = new T.Group(); top.position.y = 0.34; g.add(top); put(top, new T.SphereGeometry(o.r * 1.02, 40, 16, 0, TAU, 0, PI / 2), paint(c, { rough: 0.15 }), 0, 0, 0, 0, 0, 0, [1, 0.5, 1]); put(top, tor(o.r * 1.0, 0.026, 12, 48), paint('#ffffff', { rough: 0.2 }), 0, 0.005, 0, PI / 2);
  const s = new T.Shape(); for (let k = 0; k <= 10; k++) { const a = (k / 10) * TAU + PI / 2, q = o.r * (k % 2 ? 0.2 : 0.46); s[k ? 'lineTo' : 'moveTo'](cos(a) * q, sin(a) * q); }
  put(top, new T.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012 }).rotateX(-PI / 2), paint('#fff7d0', { rough: 0.2, glow: 0.35 }), 0, o.r * 0.45); g.userData.ring = ring; g.userData.top = top; return g;
}

/** Turns level coordinates: rot is clockwise seen from above. */
const turn = (g, rot) => { g.rotation.y = -rot * RAD; return g; };

function arch(len, H, th) { // two posts and a beam for things that swing
  const g = new T.Group(), k = th.id, w = k === 'space' || k === 'casino' ? paint(k === 'space' ? '#c9d2e6' : '#d9a92f', { metal: 0.85, rough: 0.3 }) : surface('planks', { a: k === 'haunt' ? '#6a5a78' : k === 'dino' ? '#c9b48a' : '#a87042', b: k === 'haunt' ? '#3a304a' : k === 'dino' ? '#8a7a55' : '#6e4424' });
  for (const s of [1, -1]) { put(g, cyl(0.07, 0.09, H, 14), w, s * len, H / 2); put(g, cyl(0.13, 0.15, 0.12, 14), w, s * len, 0.06); put(g, new T.CapsuleGeometry(0.045, 0.5, 4, 10), w, s * (len - 0.17), H - 0.22, 0, 0, 0, s * -0.8); }
  put(g, new T.CapsuleGeometry(0.075, len * 2 + 0.2, 4, 12).rotateZ(PI / 2), w, 0, H); return g;
}

/** Builds one obstacle. Returns { node, update(t, dt), hit() } in level space. */
export function buildObject(o, level, th, i) {
  const g = new T.Group(), h = level.heightAt(o.x, o.y) ?? 0; let update = null, hit = null;
  g.position.set(o.x, h, o.y);
  const wob = { k: 0 }; // squash and stretch after a hit
  const squash = (node) => { hit = () => { wob.k = 1; }; const base = node.scale.clone(); return (dt) => { if (wob.k <= 0) return; wob.k = max(0, wob.k - dt * 2.2); const s = sin(wob.k * 22) * wob.k * 0.16; node.scale.set(base.x * (1 - s), base.y * (1 + s), base.z * (1 - s)); if (!wob.k) node.scale.copy(base); }; };
  switch (o.t) {
    case 'tee': {
      turn(g, o.rot); put(g, rbox(0.9, 0.03, 0.72, 0.014), paint('#23262f', { rough: 0.95 }), 0, 0.012).castShadow = false; put(g, new T.RingGeometry(0.12, 0.15, 32).rotateX(-PI / 2), paint('#ffffff', { rough: 0.8 }), 0, 0.0285).castShadow = false;
      for (const s of [1, -1]) put(g, sph(0.05, 18, 12), paint(th.accent, { rough: 0.25 }), 0.3, 0.05, s * 0.3);
      break;
    }
    case 'wall': {
      const d = hypot(o.x2 - o.x, o.y2 - o.y), a = Math.atan2(o.y2 - o.y, o.x2 - o.x), h2 = level.heightAt(o.x2, o.y2) ?? h, B = th.border, kind = { stone: 'stone', planks: 'planks', candy: 'candy', ice: 'iceblocks', bone: 'bone', metal: 'metal', neon: 'neon' }[B.kind];
      g.position.set((o.x + o.x2) / 2, (h + h2) / 2, (o.y + o.y2) / 2); g.rotation.set(0, -a, Math.atan2(h2 - h, d), 'YXZ'); put(g, rbox(d + 0.12, WALL_H + 0.02, 0.13, 0.03), surface(kind, { a: B.color, b: B.c2 }), 0, WALL_H / 2);
      break;
    }
    case 'block': case 'post': {
      let n;
      if (o.t === 'block') { if (o.skin === 'grave') { n = model('grave'); n.scale.set(o.h / 0.92, 1, max(1, o.w / 0.3)); n.rotation.y = PI / 2 * -1; turn(g, o.rot); } else { n = new T.Group(); turn(g, o.rot); put(n, rbox(o.w, 0.6, o.h, 0.05), surface({ garden: 'stone', haunt: 'stone', frost: 'iceblocks', candy: 'candy', space: 'metal', dino: 'stone', pirate: 'planks', casino: 'neon' }[th.id] || 'stone', { a: th.border.color, b: th.border.c2 }), 0, 0.3); } } else n = (POST[o.skin] || POST.cone)(o.r, th, i);
      g.add(n); const sq = squash(n); if (o.t === 'post' && !['mast', 'singularity'].includes(o.skin)) n.rotation.y = (o.rot || 0) * -RAD + (['flamingo', 'lollipop'].includes(o.skin) ? ((i * 1.7) % 1.4) - 0.7 : ((i * 0.9) % 0.8) - 0.4);
      update = (t, dt) => { sq(dt); const u = n.userData; if (u.spin) u.spin.rotation.y = t * 0.6; if (u.blink) u.blink.material.emissiveIntensity = 0.4 + 2 * (sin(t * 5) > 0.6); if (u.float) n.position.y = sin(t * 2) * u.float; if (o.skin === 'flamingo') n.rotation.z = sin(t * 1.4 + i) * 0.035; if (o.skin === 'gummy') n.rotation.z = sin(t * 2.6 + i) * 0.05; };
      break;
    }
    case 'bumper': {
      const n = o.skin === 'egg' ? model('egg', { scale: o.r / 0.27 }) : bumper(o, th, i); g.add(n); n.rotation.y = i; const sq = squash(o.skin === 'egg' ? n : n.userData.top); update = (t, dt) => { sq(dt); if (n.userData.ring) n.userData.ring.scale.setScalar(1 + wob.k * 0.16); };
      break;
    }
    case 'popper': {
      const n = model(o.skin === 'tentacle' ? 'tentacle' : 'gopher', { scale: o.r / (o.skin === 'tentacle' ? 0.2 : 0.21) }); g.add(n); n.rotation.y = i * 1.3 - 0.5; const H = o.skin === 'tentacle' ? 1.5 : 0.75, r = o.r + 0.03;
      put(g, cyl(r, r, 0.8, 36, true).translate(0, -0.4, 0), paint('#2a1c14', { side: T.BackSide, rough: 1 })).castShadow = false; put(g, tor(r + 0.02, 0.035, 10, 44), o.skin === 'tentacle' ? paint('#3c2a5a') : surface('dirt', { a: '#8a5c34', b: '#5f3d20' }), 0, 0.012, 0, PI / 2);
      update = (t) => { const k = shut(o, t); n.visible = k > 0.01; n.position.y = -H * (1 - k); n.rotation.z = sin(t * 4) * 0.08 * k; n.rotation.y += o.skin === 'tentacle' ? 0.006 : 0; };
      break;
    }
    case 'orbiter': {
      const kids = []; for (let k = 0; k < o.n; k++) {
        const c = new T.Group(); g.add(c); kids.push(c);
        if (o.skin === 'penguin') { c.add(model('penguin', { scale: o.r / 0.2 })); } else if (o.skin === 'asteroid') { const a = model('asteroid', { scale: o.r / 0.95 }); a.position.y = o.r; c.add(a); c.userData.tumble = a; } else if (o.skin === 'barrel') { const b = model('barrel', { scale: o.r / 0.28 }); const q = new T.Group(); b.rotation.x = PI / 2; b.position.set(0, 0, -0.36 * o.r / 0.28); q.position.y = o.r; q.add(b); c.add(q); c.userData.roll = q; } else if (o.skin === 'chip') c.add(chip(o.r, ['#d92642', '#2a63d9', '#1a9a4e', '#22222c'][k % 4])); else put(c, sph(o.r), paint(th.accent, { rough: 0.2 }), 0, o.r);
      }
      const rail = put(g, new T.RingGeometry(o.rad - 0.03, o.rad + 0.03, 64).rotateX(-PI / 2), paint(th.id === 'frost' ? '#d8f1ff' : '#000000', { transparent: true, opacity: 0.28, depthWrite: false }), 0, 0.006); rail.castShadow = false;
      update = (t) => { const a0 = spinAngle(o, t); kids.forEach((c, k) => { const a = a0 + (k / o.n) * TAU; c.position.set(cos(a) * o.rad, 0, sin(a) * o.rad); c.rotation.y = -a; if (c.userData.tumble) c.userData.tumble.rotation.set(t * 1.3 + k, t * 0.9, 0); if (c.userData.roll) { c.userData.roll.rotation.z = 0; c.userData.roll.rotation.y = 0; c.children[0].children[0].rotation.set(PI / 2, -(a * o.rad) / o.r, 0); } if (o.skin === 'penguin') { c.rotation.y = -a; c.children[0].rotation.y = 0; c.children[0].rotation.z = sin(t * 9 + k) * 0.12; } }); };
      break;
    }
    case 'swinger': {
      turn(g, o.rot); const H = o.skin === 'foot' ? 2.5 : 2.15, A = arch(o.len + o.r + 0.2, H, th); g.add(A); const p = new T.Group(); p.position.y = H; g.add(p); let low = 0;
      if (o.skin === 'anchor') { const a = model('anchor', { scale: o.r / 0.22 }); a.position.y = -(H - 0.46); p.add(a); low = 0.8; } else if (o.skin === 'foot') { const f = model('foot', { scale: o.r / 0.27 }); f.position.y = -H + 0.04; f.rotation.y = PI / 2; p.add(f); low = 1.8; } else if (o.skin === 'chip') { const c = chip(o.r * 1.15, '#d92642'); c.rotation.x = PI / 2; c.position.set(0, -(H - o.r - 0.1), -0.06); p.add(c); low = o.r * 2 + 0.1; } else if (o.skin === 'scythe') {
        const s = new T.Shape(); s.moveTo(-0.5, 0.18); s.quadraticCurveTo(0, -0.32, 0.5, 0.18); s.quadraticCurveTo(0, 0.02, -0.5, 0.18); const b = new T.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012 }); put(p, b, paint('#dfe6f5', { metal: 0.95, rough: 0.15 }), 0, -(H - 0.22), 0, 0, 0, 0, [o.r * 2.4, o.r * 3.2, 1.5]); put(p, sph(0.09), paint('#6a5a78', { metal: 0.6 }), 0, -(H - 0.35)); low = 0.35;
      } else { put(p, sph(o.r), paint('#3a3f4c', { metal: 0.85, rough: 0.35 }), 0, -(H - o.r - 0.03)); low = o.r * 2; }
      const L = H - low; put(p, cyl(0.022, 0.022, L, 10), o.skin === 'scythe' ? paint('#6a4a2c') : paint('#8a93a5', { metal: 0.85, rough: 0.35 }), 0, -L / 2);
      update = (t) => { const u = swingAngle(o, t) * o.len, a = asin(max(-0.99, min(0.99, u / hypot(H, o.len)))); p.rotation.z = a; p.scale.y = 1; p.position.y = H; const s = hypot(u, H * 0.96) / H; p.scale.y = 0.94 + 0.06 * s; };
      break;
    }
    case 'windmill': { turn(g, o.rot); update = mill(g, o, th); break; }
    case 'spinner': {
      if (o.skin === 'spider') {
        const s = model('spider', { scale: 1.05 }); s.position.y = 0.05; g.add(s); const legs = new T.Group(); g.add(legs); for (let k = 0; k < o.arms; k++) { const q = new T.Group(); q.rotation.y = -(k / o.arms) * TAU; legs.add(q); const m = paint('#4a3668', { rough: 0.9 }); put(q, tube([[0.1, 0.32, 0], [o.len * 0.45, 0.55, 0], [o.len * 0.82, 0.16, 0], [o.len, 0.03, 0]], 0.036, 24, 10), m); put(q, sph(0.06, 14, 10), paint('#c8263c', { rough: 0.6 }), o.len, 0.05); } update = (t) => { legs.rotation.y = -spinAngle(o, t); s.rotation.y = -spinAngle(o, t) * 0.25; s.position.y = 0.05 + abs(sin(t * 5)) * 0.03; };
      } else if (o.skin === 'roulette') {
        const n = 18, w = new T.Group(); g.add(w); put(w, cyl(o.len * 0.72, o.len * 0.78, 0.07, 48), paint('#5a2a12', { rough: 0.3 }), 0, 0.035); for (let k = 0; k < n; k++) { const s = put(w, new T.CylinderGeometry(o.len * 0.68, o.len * 0.68, 0.02, 4, 1, false, (k / n) * TAU, TAU / n), paint(k === 0 ? '#15a04a' : k % 2 ? '#d02138' : '#1a1a22', { rough: 0.3 }), 0, 0.075); s.castShadow = false; } put(w, sph(0.13), paint('#ffcf3a', { metal: 0.95, rough: 0.2 }), 0, 0.16); put(w, cyl(0.03, 0.05, 0.36), paint('#ffcf3a', { metal: 0.95, rough: 0.2 }), 0, 0.28); put(w, sph(0.055), paint('#ffcf3a', { metal: 0.95, rough: 0.2 }), 0, 0.48);
        for (let k = 0; k < o.arms; k++) { const a = -(k / o.arms) * TAU; put(w, new T.CapsuleGeometry(0.055, o.len - 0.06, 6, 14).rotateZ(PI / 2), paint('#ffcf3a', { metal: 0.95, rough: 0.2 }), cos(a) * o.len * 0.5, 0.16, -sin(a) * o.len * 0.5, 0, a, 0); put(w, sph(0.085, 18, 14), paint('#fff', { rough: 0.15 }), cos(a) * o.len, 0.14, -sin(a) * o.len); } update = (t) => { w.rotation.y = -spinAngle(o, t); };
      } else {
        const w = new T.Group(); g.add(w); put(g, cyl(0.15, 0.2, 0.12), paint('#c9d2e6', { metal: 0.85, rough: 0.3 }), 0, 0.06); put(w, sph(0.13), paint(th.accent, { glow: 0.6, rough: 0.2 }), 0, 0.22); for (let k = 0; k < o.arms; k++) { const a = -(k / o.arms) * TAU, q = new T.Group(); q.rotation.y = a; w.add(q); put(q, new T.CapsuleGeometry(0.075, o.len - 0.05, 6, 16).rotateZ(PI / 2), stripes('#ffffff', th.accent, 7, 1), o.len / 2, 0.15); } update = (t) => { w.rotation.y = -spinAngle(o, t); };
      }
      break;
    }
    case 'mover': {
      const c = new T.Group(); g.add(c); const S = o.skin, W = o.w, H = o.h; let n, face = false; const horiz = abs(o.dx) >= abs(o.dy);
      if (S === 'cupcake') n = model('cupcake', { scale: max(W, H) / 0.62 }); else if (S === 'ghost') n = model('ghost', { scale: max(W, H) / 0.62 }); else if (S === 'moose') { n = new T.Group(); const e = model('elk', { scale: min(1, max(W, H) / 1.15) }); e.position.y = 0.06; n.add(e); for (const s of [1, -1]) { put(n, rbox(0.1, 0.03, max(W, H) * 1.05, 0.013), paint('#e23b3b', { rough: 0.3 }), s * 0.13, 0.03); } face = true; } else if (S === 'raptor') { n = model('raptor', { scale: min(1, max(W, H) / 1.0) }); face = true; } else if (S === 'dice') { n = new T.Group(); const d = model('dice', { scale: max(W, H) / 0.64 }); d.position.y = max(W, H) / 2; n.add(d); n.userData.die = d; } else if (S === 'ufo') { n = model('ufo', { scale: max(W, H) / 1.0 }); n.userData.beam = put(n, new T.ConeGeometry(0.36, 0.42, 32, 1, true).translate(0, -0.12, 0), fx('beam', '#9dff7a', '#fff', { blending: T.AdditiveBlending })); } else { n = new T.Group(); put(n, rbox(W, 0.45, H, 0.05), stripes('#ffd23f', '#22252e', 5, 1), 0, 0.225); turn(c, o.rot); }
      c.add(n); const yaw = horiz ? (o.dx > 0 ? PI / 2 : -PI / 2) : o.dy > 0 ? 0 : PI; const sq = squash(n);
      const track = new T.Group(); const L = hypot(o.dx, o.dy), ta = Math.atan2(o.dy, o.dx); track.rotation.y = -ta; g.add(track); const tr = put(track, new T.PlaneGeometry(L + 0.1, 0.05).rotateX(-PI / 2).translate(L / 2, 0.006, 0), paint('#000000', { transparent: true, opacity: 0.22, depthWrite: false })); tr.castShadow = false;
      update = (t, dt) => { sq(dt); const [x, y] = moverPos(o, t); c.position.set(x - o.x, (level.heightAt(x, y) ?? h) - h, y - o.y); const v = sin(phase(o, t) * TAU), sp = max(-1, min(1, v * 6)); if (face) n.rotation.y = yaw + (PI / 2) * (1 - sp); if (S === 'ghost') { n.position.y = 0.1 + sin(t * 2.4) * 0.06; n.rotation.y = sp * (horiz ? 0.5 * Math.sign(o.dx) : 0); n.rotation.z = -v * 0.12; } if (S === 'cupcake') { n.position.y = abs(sin(t * 7)) * 0.09; n.rotation.z = sin(t * 7) * 0.07; } if (S === 'raptor') { n.position.y = abs(sin(t * 11)) * 0.07 * abs(sp); n.rotation.x = sin(t * 11) * 0.06; } if (S === 'ufo') { n.position.y = 0.36 + sin(t * 3) * 0.04; n.rotation.y = t * 1.5; } if (n.userData.die) { const d = moverPos(o, t), dist = hypot(d[0] - o.x, d[1] - o.y); n.userData.die.rotation.set(horiz ? 0 : dist * 2.4 * Math.sign(o.dy), 0, horiz ? -dist * 2.4 * Math.sign(o.dx) : 0); } if (S === 'moose') n.rotation.x = sin(t * 5) * 0.025; };
      break;
    }
    case 'gate': {
      turn(g, o.rot); const w = o.w; let p;
      if (o.skin === 'trex') {
        const H = new T.Group(); g.add(H); const s = w / 0.86, a = model('trexhead', { scale: s }), j = model('trexjaw', { scale: s }); H.add(a, j); j.position.y = 0.14 * s; const J = o.rot === 90 || o.rot === 270 ? 0 : 0; H.rotation.y = J; put(g, rbox(w + 0.5, 0.05, 0.62, 0.02), surface('stone', { a: '#8a6a4a', b: '#5a4230' }), 0, 0.01).castShadow = false;
        update = (t) => { const k = shut(o, t); H.position.y = (1 - k) * 0.72; a.rotation.x = -0.3 * (1 - k) + sin(t * 20) * 0.01 * k; j.rotation.x = 0.35 * (1 - k); H.position.z = -0.1; };
      } else if (o.skin === 'slot') {
        const b = new T.Group(); g.add(b); p = b; const red = paint('#c8193c', { rough: 0.25 }), gold = paint('#ffcf3a', { metal: 0.95, rough: 0.2 }); put(b, rbox(w * 0.96, 0.78, 0.3, 0.05), red, 0, 0.39); put(b, new T.CylinderGeometry(w * 0.4, w * 0.4, 0.26, 40, 1, false, -PI / 2, PI).rotateX(-PI / 2), red, 0, 0.77); put(b, rbox(w * 0.8, 0.36, 0.05, 0.02), gold, 0, 0.5, 0.14); put(b, rbox(w * 0.8, 0.36, 0.05, 0.02), gold, 0, 0.5, -0.14); const reels = []; for (const z of [1, -1]) for (let k = -1; k < 2; k++) reels.push(put(b, new T.PlaneGeometry(w * 0.22, 0.29), reel(), k * w * 0.245, 0.5, z * 0.171, 0, z < 0 ? PI : 0)); put(b, sph(0.055), paint('#ff3b3b', { rough: 0.15 }), w * 0.57, 0.86); put(b, cyl(0.016, 0.016, 0.4), gold, w * 0.55, 0.65, 0, 0, 0, -0.1); const top = put(b, sph(0.07), paint('#ffe14d', { glow: 1.4 }), 0, 0.77 + w * 0.42); reels.forEach((r, q) => { r.material.uniforms.o.value = q * 0.37; }); update = (t) => { const k = shut(o, t); b.position.y = -1.35 * (1 - k); b.visible = k > 0.01; reels.forEach((r, q) => { r.material.uniforms.s.value = t * (1.2 + (q % 3) * 0.5); }); top.scale.setScalar(1 + 0.15 * sin(t * 12)); }; put(g, rbox(w, 0.02, 0.34, 0.008), gold, 0, 0.004).castShadow = false;
      } else {
        p = new T.Group(); g.add(p); const m = paint('#4c525e', { metal: 0.85, rough: 0.4 }); for (const s of [1, -1]) put(g, rbox(0.12, 1.3, 0.22, 0.03), surface('stone', { a: th.border.color, b: th.border.c2 }), s * (w / 2 + 0.07), 0.65); put(g, rbox(w + 0.4, 0.2, 0.26, 0.04), surface('stone', { a: th.border.color, b: th.border.c2 }), 0, 1.35); const n = max(3, Math.round(w / 0.2)); for (let k = 0; k <= n; k++) put(p, cyl(0.025, 0.01, 0.95, 10), m, (k / n - 0.5) * (w - 0.08), 0.48); for (const y of [0.3, 0.7]) put(p, rbox(w - 0.02, 0.05, 0.06, 0.015), m, 0, y); update = (t) => { p.position.y = (1 - shut(o, t)) * 0.85; };
      }
      break;
    }
    case 'pipe': update = pipe(g, o, level, th, h, i); break;
    case 'loop': {
      turn(g, o.rot); const r = LOOP_R + 0.16, B = th.border, col = th.id === 'candy' ? stripes('#ffffff', '#ee3355', 16, 1) : paint(th.accent, { rough: 0.25 }), pts = [], n = 72; // a ribbon with rails, shifted sideways a little so that the ends pass each other
      for (const s of [1, -1]) { const v = []; for (let k = 0; k <= n; k++) { const a = (k / n) * TAU; v.push(new T.Vector3(sin(a) * r, r - 0.05 - cos(a) * r + 0.0, s * 0.42)); } put(g, new T.TubeGeometry(new T.CatmullRomCurve3(v), n * 2, 0.042, 12), col); }
      const rib = new T.CylinderGeometry(r, r, 0.8, 72, 1, true).rotateX(PI / 2); put(g, rib, surface('green', { a: th.turf[0], b: th.turf[1], side: T.DoubleSide }), 0, r - 0.05); for (const s of [1, -1]) { put(g, cyl(0.05, 0.07, r * 1.9, 12), paint(B.color, { rough: 0.5 }), 0, r * 0.95, s * 0.5); put(g, sph(0.09, 18, 12), paint('#ffd23f', { metal: 0.9, rough: 0.2 }), 0, r * 1.92, s * 0.5); } void pts;
      break;
    }
    case 'cannon': {
      const c = new T.Group(); turn(c, o.rot); g.add(c); const iron = paint('#343a48', { metal: 0.85, rough: 0.35 }), gold = paint('#ffc93a', { metal: 0.95, rough: 0.25 }), wood = surface('planks', { a: '#a86c3c', b: '#6c4020' }), a = Math.atan2(o.up, o.power); put(c, tor(0.3, 0.035, 10, 40), gold, 0, 0.01, 0, PI / 2); put(c, new T.CircleGeometry(0.29, 36).rotateX(-PI / 2), paint('#15161c', { rough: 1 }), 0, 0.008).castShadow = false;
      const b = new T.Group(); b.position.y = 0.42; b.rotation.z = a; c.add(b); const pr = [[0, -0.36], [0.12, -0.34], [0.2, -0.22], [0.22, -0.05], [0.19, 0.2], [0.17, 0.5], [0.215, 0.54], [0.215, 0.62], [0.14, 0.62], [0.13, 0.4], [0, 0.35]].map(([x, y]) => new T.Vector2(x, y)); put(b, new T.LatheGeometry(pr, 40).rotateZ(-PI / 2), iron); for (const x of [-0.12, 0.22, 0.58]) put(b, tor(x > 0.5 ? 0.2 : 0.215 - x * 0.05, 0.02, 10, 40), gold, x, 0, 0, 0, PI / 2); put(b, sph(0.06, 18, 12), gold, -0.4); const fuse = put(b, cyl(0.012, 0.012, 0.12, 8), paint('#e8d6a8'), -0.2, 0.24); void fuse;
      for (const s of [1, -1]) { put(c, rbox(0.62, 0.17, 0.07, 0.03), wood, -0.05, 0.3, s * 0.26); for (const x of [-0.26, 0.2]) { put(c, tor(0.13, 0.03, 10, 32), wood, x, 0.16, s * 0.33); for (let k = 0; k < 4; k++) put(c, cyl(0.012, 0.012, 0.25, 6), wood, x, 0.16, s * 0.33, 0, 0, (k * PI) / 4); put(c, sph(0.035, 12, 8), gold, x, 0.16, s * 0.35); } } let kick = 0; hit = () => { kick = 1; }; update = (t, dt) => { kick = max(0, kick - dt * 1.8); b.position.x = -0.16 * kick * kick; b.rotation.z = a + kick * 0.15; };
      break;
    }
    case 'spring': {
      const m = paint('#c9d2e6', { metal: 0.9, rough: 0.25 }), pts = []; for (let k = 0; k <= 80; k++) { const a = (k / 80) * TAU * 3.5; pts.push([cos(a) * o.r * 0.62, 0.02 + (k / 80) * 0.1, sin(a) * o.r * 0.62]); } const c = put(g, tube(pts, 0.018, 160, 8), m), top = put(g, cyl(o.r * 0.92, o.r * 0.96, 0.03, 40), stripes(th.accent, '#ffffff', 8, 1), 0, 0.012); put(top, tor(o.r * 0.94, 0.022, 10, 44), paint('#fff', { rough: 0.3 }), 0, 0.012, 0, PI / 2); put(top, new T.ConeGeometry(o.r * 0.4, 0.012, 3), paint('#ffffff'), 0, 0.02).rotation.y = PI; let k = 0; c.visible = false; hit = () => { k = 1; }; update = (t, dt) => { k = max(0, k - dt * 1.6); const y = k > 0 ? abs(sin(k * 14)) * k * 0.5 : 0; top.position.y = 0.012 + y; c.visible = y > 0.02; c.scale.y = y / 0.11; };
      break;
    }
    case 'boost': case 'conveyor': {
      turn(g, o.rot); const f = fx('flow', o.t === 'boost' ? '#7a1fd0' : '#30343f', o.t === 'boost' ? '#39f0ff' : '#ffc83a', { len: o.w * 2 }), n = 1, sl = level.floor(o.x, o.y, {}); const p = put(g, new T.PlaneGeometry(o.w, o.h, 12, 4).rotateX(-PI / 2), f, 0, 0.012); p.castShadow = p.receiveShadow = false; void n; if (sl && (sl.gx || sl.gy)) { const c = cos(o.rot * RAD), s = sin(o.rot * RAD); g.rotation.order = 'YXZ'; g.rotation.z = Math.atan(sl.gx * c + sl.gy * s); }
      if (o.t === 'conveyor') for (const s of [1, -1]) { put(g, rbox(o.w, 0.05, 0.06, 0.02), paint('#5b6272', { metal: 0.8, rough: 0.35 }), 0, 0.02, s * (o.h / 2 - 0.02)); } else for (const s of [1, -1]) put(g, rbox(o.w, 0.02, 0.03, 0.008), paint('#39f0ff', { glow: 1.6 }), 0, 0.012, s * (o.h / 2)).castShadow = false;
      break;
    }
    case 'fan': {
      turn(g, o.rot); const air = fx('wind', th.id === 'space' ? '#b6ff9a' : '#ffffff', '#ffffff'), w = []; for (const y of [0.12, 0.3, 0.5]) { const m = put(g, new T.PlaneGeometry(o.len, o.w, 1, 1).rotateX(-PI / 2), air, o.len / 2, y); m.castShadow = m.receiveShadow = false; w.push(m); } let spin = null; const b = new T.Group(); b.position.x = -0.25; g.add(b);
      if (o.skin === 'horn') { const pts = [], n = 40; for (let k = 0; k <= n; k++) { const q = k / n; pts.push(new T.Vector3(0.05 - q * 0.95, 0.42 + sin(q * 2.2) * 0.5, 0)); } const c = new T.CatmullRomCurve3(pts), geo = new T.TubeGeometry(c, n, 1, 26), p = geo.attributes.position, cc = new T.Vector3(); for (let k = 0; k <= n; k++) { c.getPointAt(k / n, cc); const r = 0.36 * (1 - k / n) ** 0.8 + 0.035; for (let j = 0; j <= 26; j++) { const q = k * 27 + j; p.setXYZ(q, cc.x + (p.getX(q) - cc.x) * r, cc.y + (p.getY(q) - cc.y) * r, (p.getZ(q)) * r); } } geo.computeVertexNormals(); put(b, geo, new T.MeshStandardMaterial({ color: '#eadcb8', roughness: 0.4, side: T.DoubleSide })); put(b, tor(0.375, 0.035, 12, 40), paint('#ffc93a', { metal: 0.95, rough: 0.2 }), 0.05, 0.42, 0, 0, PI / 2); put(b, tor(0.2, 0.03, 12, 36), paint('#ffc93a', { metal: 0.95, rough: 0.2 }), -0.42, 0.85, 0, 0, PI / 2, 0.6); for (const s of [1, -1]) put(b, cyl(0.035, 0.05, 0.75), surface('planks', { a: '#8a5a34', b: '#5a3820' }), -0.3, 0.32, s * 0.2, s * -0.3); spin = null; } else {
        const body = paint(th.id === 'space' ? '#c9d2e6' : th.accent, { metal: th.id === 'space' ? 0.8 : 0.1, rough: 0.3 }); put(b, tor(0.36, 0.05, 14, 48), body, 0, 0.42, 0, 0, PI / 2); put(b, cyl(0.2, 0.26, 0.08), body, 0, 0.04); put(b, cyl(0.05, 0.05, 0.12), body, 0, 0.08); spin = new T.Group(); spin.position.set(0, 0.42, 0); b.add(spin); for (let k = 0; k < 3; k++) { const q = new T.Group(); q.rotation.x = (k / 3) * TAU; spin.add(q); put(q, sph(0.15, 20, 12), paint('#ffffff', { rough: 0.3 }), 0, 0.17, 0, 0, 0.5, 0, [0.12, 1, 0.55]); } put(spin, sph(0.07, 18, 12), paint('#ffd23f', { metal: 0.8, rough: 0.25 })); for (let k = 0; k < 6; k++) put(b, tor(0.06 + k * 0.055, 0.005, 6, 40), paint('#dfe5f2', { metal: 0.8 }), 0.07, 0.42, 0, 0, PI / 2);
      }
      let on = 0; update = (t, dt) => { on += ((blowing(o, t) ? 1 : 0) - on) * min(1, dt * 6); air.uniforms.on.value = on; if (spin) spin.rotation.x += dt * (1 + on * 22); if (o.skin === 'horn') b.scale.setScalar(1 + on * 0.03 * sin(t * 30)); }; void w;
      break;
    }
    case 'magnet': {
      const d = put(g, new T.PlaneGeometry(o.r * 2, o.r * 2).rotateX(-PI / 2), o.skin === 'blackhole' ? fx('hole', '#6a2cff', '#ff8ae0') : fx('swirl', '#ff4f6b', '#ffffff', {}), 0, 0.015); d.castShadow = d.receiveShadow = false; if (o.skin !== 'blackhole') { d.material.opacity = 0.2; put(g, tor(0.16, 0.06, 14, 30, PI), paint('#e0263c', { rough: 0.25 }), 0, 0.16); for (const s of [1, -1]) put(g, cyl(0.06, 0.06, 0.12), paint('#e9edf5', { metal: 0.8 }), s * 0.16, 0.1); }
      break;
    }
    case 'ramp': {
      const s = new T.Shape(); s.moveTo(-o.w / 2, -0.02); s.lineTo(o.w / 2, -0.02); s.lineTo(o.w / 2, o.up); s.lineTo(-o.w / 2, 0.004); const geo = new T.ExtrudeGeometry(s, { depth: o.h, bevelEnabled: false }).translate(0, 0, -o.h / 2), c = cos(o.rot * RAD), sn = sin(o.rot * RAD); g.position.y = level.heightAt(o.x - c * (o.w / 2 + 0.05), o.y - sn * (o.w / 2 + 0.05)) ?? 0; turn(g, o.rot); const kind = { frost: 'ice', candy: 'candy', space: 'metal', casino: 'neon' }[th.id] || 'planks'; put(g, geo, surface(kind, { a: th.border.kind === 'neon' ? '#7a1f34' : th.border.color, b: th.border.c2 }), 0, 0.002); const a = Math.atan2(o.up, o.w), L = hypot(o.up, o.w); for (const k of [-0.2, 0.15]) { const m = put(g, new T.PlaneGeometry(0.28, o.h * 0.7).rotateX(-PI / 2), fx('flow', '#ff7a1f', '#ffffff', { len: 1 }), k * L * cos(a), o.up / 2 + k * L * sin(a) + 0.012, 0, 0, 0, a); m.castShadow = false; }
      break;
    }
    case 'coin': {
      const c = new T.Group(); c.position.y = 0.26; g.add(c); const gold = paint('#ffc62a', { metal: 0.95, rough: 0.18, glow: 0.12 }); put(c, cyl(0.15, 0.15, 0.03, 40).rotateX(PI / 2), gold); put(c, tor(0.145, 0.02, 12, 44), gold); for (const s of [1, -1]) { const st = new T.Shape(); for (let k = 0; k <= 10; k++) { const a = (k / 10) * TAU + PI / 2, q = k % 2 ? 0.036 : 0.085; st[k ? 'lineTo' : 'moveTo'](cos(a) * q, sin(a) * q); } put(c, new T.ExtrudeGeometry(st, { depth: 0.012, bevelEnabled: true, bevelSize: 0.005, bevelThickness: 0.005 }), paint('#fff0a8', { metal: 0.9, rough: 0.25 }), 0, 0, s > 0 ? 0.014 : -0.026); } g.userData.coin = c; let gone = 0; g.userData.take = () => { gone = 1; }; g.userData.reset = () => { gone = 0; c.visible = true; c.scale.setScalar(1); };
      update = (t, dt) => { c.rotation.y = t * 2.6 + i; if (!gone) c.position.y = 0.26 + sin(t * 2.4 + i) * 0.04; else if (c.visible) { gone += dt * 2.4; c.position.y = 0.3 + (gone - 1) * 1.1; c.rotation.y = t * 20; c.scale.setScalar(max(0.01, 2 - gone)); if (gone > 2) c.visible = false; } };
      break;
    }
    default: return null;
  }
  if (o.t !== 'tee') g.traverse((m) => { if (m.isMesh && m.material.isShaderMaterial) { m.castShadow = false; m.receiveShadow = false; } });
  return { node: g, update, hit: () => hit?.(), o };
}

/** Poker chip lying on its side edge up. */
export function chip(r, color) {
  const g = new T.Group(); put(g, cyl(r, r, 0.12, 48), stripes(color, '#ffffff', 8, 1), 0, 0.07); put(g, cyl(r * 0.74, r * 0.74, 0.128, 40), paint(color, { rough: 0.35 }), 0, 0.07); put(g, tor(r * 0.72, 0.01, 8, 44), paint('#ffffff'), 0, 0.134, 0, PI / 2); put(g, new T.ConeGeometry(r * 0.35, 0.012, 4), paint('#ffd23f', { metal: 0.8, rough: 0.3 }), 0, 0.14); return g;
}

/** Spinning reel with drawn symbols. */
function reel() {
  return new T.ShaderMaterial({ uniforms: { s: { value: 0 }, o: { value: 0 } }, vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `varying vec2 u; uniform float s,o;
    void main(){ float y=u.y*1.4+s+o; float id=mod(floor(y),4.); vec2 p=vec2(u.x*2.-1.,fract(y)*2.-1.)*1.25; vec3 c=vec3(1.,.98,.92); float d;
    if(id<1.){ d=min(length(p-vec2(-.35,-.35))-.33,length(p-vec2(.38,-.3))-.33); c=mix(vec3(.85,.05,.12),c,smoothstep(0.,.05,d)); float st=abs(p.x*.6-(.5-p.y)*(.5-p.y)*.4*sign(p.x))-.05; if(p.y>-.1&&p.y<.7) c=mix(vec3(.1,.5,.15),c,smoothstep(0.,.05,st)); }
    else if(id<2.){ float a=atan(p.y,p.x); d=length(p)-(.42+.22*cos(a*5.-1.57)); c=mix(vec3(1.,.72,.05),c,smoothstep(0.,.06,d)); }
    else if(id<3.){ d=max(abs(p.y-.45)-.16,abs(p.x)-.55); float e=max(abs(p.x-(p.y+.1)*.55-.1)-.16,abs(p.y+.1)-.7); c=mix(vec3(.8,.02,.1),c,smoothstep(0.,.05,min(d,e))); }
    else { d=abs(p.x)+abs(p.y)-.62; c=mix(mix(vec3(.1,.55,1.),vec3(.6,.9,1.),step(p.x,p.y)),c,smoothstep(0.,.05,d)); }
    c*=.55+.45*sin(u.y*3.1416); gl_FragColor=vec4(c,1.);
    #include <colorspace_fragment>
    }` });
}

function mill(g, o, th) {
  const house = o.skin === 'house', wall = house ? surface('planks', { a: '#5e5280', b: '#37304f' }) : paint('#fff4dc', { rough: 0.85 }), dark = paint(house ? '#231c38' : '#7a4a28', { rough: 0.8 }), roof = house ? surface('planks', { a: '#3a315a', b: '#1f1932' }) : surface('planks', { a: '#d9483a', b: '#97261f' });
  // walls to the left and right of the tunnel, and a body above
  for (const s of [1, -1]) { put(g, rbox(1.1, 0.62, 0.6, 0.03), wall, 0, 0.31, s * 0.62); put(g, rbox(1.16, 0.1, 0.64, 0.03), house ? dark : surface('stone', { a: '#b9a68a', b: '#8c7a60' }), 0, 0.05, s * 0.62); }
  put(g, rbox(1.1, 0.22, 1.84, 0.03), wall, 0, 0.72);
  if (house) { put(g, rbox(1.0, 0.95, 1.5, 0.03), wall, 0, 1.25); put(g, new T.ConeGeometry(1.32, 0.95, 4, 1).rotateY(PI / 4), roof, 0, 2.15, 0, 0, 0, 0, [0.78, 1, 1.12]); put(g, rbox(0.3, 0.7, 0.3, 0.02), wall, 0.1, 2.3, 0.62); put(g, new T.ConeGeometry(0.27, 0.42, 4).rotateY(PI / 4), roof, 0.1, 2.85, 0.62); } else {
    const b = new T.CylinderGeometry(0.62, 0.9, 1.25, 8, 1).rotateY(PI / 8); put(g, b, wall, 0, 1.42); put(g, new T.ConeGeometry(0.82, 0.72, 8, 1).rotateY(PI / 8), roof, 0, 2.4); put(g, tor(0.66, 0.045, 8, 8).rotateZ(PI / 8), dark, 0, 2.05, 0, PI / 2); put(g, sph(0.07, 16, 12), paint('#ffd23f', { metal: 0.9, rough: 0.2 }), 0, 2.8); for (const y of [0.95, 1.6]) put(g, tor(y < 1 ? 0.86 : 0.72, 0.022, 6, 8).rotateZ(PI / 8), dark, 0, y, 0, PI / 2); }
  const glass = paint('#ffe08a', { glow: house ? 1.8 : 0.5, rough: 0.2 }); for (const s of [1, -1]) for (const z of house ? [-0.42, 0.42] : [0]) { const x = s * (house ? 0.51 : 0.735); put(g, rbox(0.03, 0.3, 0.24, 0.01), glass, x, house ? 1.35 : 1.3, z); put(g, rbox(0.045, 0.32, 0.02, 0.006), dark, x, house ? 1.35 : 1.3, z); put(g, rbox(0.045, 0.02, 0.26, 0.006), dark, x, house ? 1.35 : 1.3, z); put(g, rbox(0.1, 0.04, 0.34, 0.01), dark, x, house ? 1.18 : 1.13, z); }
  // the mouth of the tunnel
  for (const s of [1, -1]) { put(g, tor(0.32, 0.04, 10, 28, PI), dark, s * 0.55, 0.34, 0, 0, PI / 2); for (const z of [1, -1]) put(g, cyl(0.04, 0.04, 0.34, 10), dark, s * 0.55, 0.17, z * 0.32); }
  put(g, new T.CylinderGeometry(0.31, 0.31, 1.08, 24, 1, true, 0, TAU).rotateZ(PI / 2), paint('#2b1d14', { side: T.BackSide, rough: 1 }), 0, 0.32).castShadow = false;
  const w = new T.Group(); w.position.set(-0.74, 1.42, 0); g.add(w); put(g, cyl(0.06, 0.06, 0.3).rotateZ(PI / 2), dark, -0.62, 1.42); put(w, sph(0.1, 20, 14), paint('#ffd23f', { metal: 0.9, rough: 0.2 }), -0.04);
  for (let k = 0; k < 4; k++) { const q = new T.Group(); q.rotation.x = (k * PI) / 2; w.add(q); put(q, rbox(0.05, 1.34, 0.055, 0.012), dark, 0, -0.67); if (house) { put(q, new T.PlaneGeometry(0.34, 0.95).rotateY(PI / 2), paint('#8c84ad', { side: T.DoubleSide, rough: 1, transparent: true, opacity: 0.92 }), 0, -0.82, 0.16); } else put(q, new T.PlaneGeometry(0.32, 1.0).rotateY(-PI / 2), stripes('#ffffff', '#e23b3b', 2.5, 0), 0, -0.8, 0.17).material.side = T.DoubleSide; for (let n = 0; n < 5; n++) put(q, rbox(0.03, 0.025, 0.36, 0.006), dark, 0, -0.32 - n * 0.245, 0.16); }
  return (t) => { w.rotation.x = -spinAngle(o, t); };
}

function pipe(g, o, level, th, h, i) {
  const h2 = level.heightAt(o.x2, o.y2) ?? 0, out = new T.Group(); out.position.set(o.x2 - o.x, h2 - h, o.y2 - o.y); turn(out, o.rot); g.add(out);
  const cols = ['#33c65a', '#ff8a2a', '#3fa0ff', '#e04fd0'], c = cols[i % 4], m = paint(c, { rough: 0.2 }), black = paint('#0c0d12', { rough: 1 });
  if (o.skin === 'portal') {
    const A = '#4fd0ff', B = '#ff8a1f'; const p1 = put(g, new T.CircleGeometry(0.29, 44).rotateX(-PI / 2), fx('swirl', A, '#0a2a8a'), 0, 0.014); put(g, tor(0.3, 0.032, 12, 48), paint(A, { glow: 1.8 }), 0, 0.02, 0, PI / 2); const p2 = put(out, new T.CircleGeometry(0.34, 44).rotateY(PI / 2), fx('swirl', B, '#8a1a0a'), -0.3, 0.36); put(out, tor(0.36, 0.04, 12, 48), paint(B, { glow: 1.8 }), -0.31, 0.36, 0, 0, PI / 2); put(out, rbox(0.2, 0.06, 0.8, 0.02), paint('#c9d2e6', { metal: 0.8, rough: 0.3 }), -0.32, 0.02); p1.receiveShadow = p2.receiveShadow = false; return null;
  }
  const hood = (col) => { put(out, cyl(0.24, 0.24, 0.34, 32, true).rotateZ(PI / 2), new T.MeshStandardMaterial({ color: col, roughness: 0.25, side: T.DoubleSide }), -0.27, 0.22); put(out, tor(0.25, 0.04, 12, 36), paint(col, { rough: 0.2 }), -0.1, 0.22, 0, 0, PI / 2); put(out, new T.CircleGeometry(0.23, 32).rotateY(PI / 2), black, -0.42, 0.22); };
  if (o.skin === 'teapot') { const d = Math.atan2(o.y - level.tee.y, o.x - level.tee.x), t = model('teapot', { scale: 1.05 }); const w = new T.Group(); w.rotation.y = -d; w.add(t); g.add(w); t.position.x = 0.12; put(g, new T.CircleGeometry(0.25, 36).rotateX(-PI / 2), black, 0, 0.01); hood('#fdfcf6'); put(out, tor(0.262, 0.018, 10, 36), paint('#2d5fc9', { rough: 0.2 }), -0.2, 0.22, 0, 0, PI / 2); let k = 0; return Object.assign((t2, dt) => { k += dt; t.rotation.z = sin(k * 9) * 0.008; }, {}); }
  if (o.skin === 'barrel') { const b = model('barrel', { scale: 1.02 }); b.rotation.z = -PI / 2; b.position.set(-0.75, 0.28, 0); out.add(b); put(out, new T.CircleGeometry(0.19, 32).rotateY(PI / 2), black, -0.005 - 0.0, 0.28); put(g, cyl(0.3, 0.3, 0.05, 40), surface('planks', { a: '#a86c3c', b: '#6c4020' }), 0, 0.0); put(g, tor(0.29, 0.035, 12, 44), paint('#4c525e', { metal: 0.8, rough: 0.4 }), 0, 0.02, 0, PI / 2); put(g, new T.CircleGeometry(0.255, 36).rotateX(-PI / 2), black, 0, 0.028); return null; }
  put(g, tor(0.26, 0.045, 14, 44), m, 0, 0.02, 0, PI / 2); put(g, cyl(0.24, 0.24, 0.6, 36, true).translate(0, -0.3, 0), paint('#101218', { side: T.BackSide, rough: 1 })).castShadow = false; hood(c); return null;
}
