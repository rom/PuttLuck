// The 3D view: owns the scene, the golfers, the balls and the cameras. The
// game tells it what happens; it never changes the game. The 2D view
// (render2d/stage.js) has the same methods.

import * as T from '../../vendor/three.bundle.js';
import { Animator } from '../characters/anim.js';
import { byId } from '../characters/cast.js';
import { tick as sculptTick } from '../characters/material.js';
import { Golfer } from '../characters/rig.js';
import { prepare, prepareModel } from '../characters/sculptor.js';
import { BALL_R, HOLE_R } from '../core/level.js';
import { dimples, drawBall } from './balls.js';
import { buildCourse, GROUND } from './course.js';
import { Effects } from './fx.js';
import { buildObject, modelsFor } from './props.js';
import { buildScenery, hash, sceneryModels, skyMaterial } from './scenery.js';
import { clock, surface } from './surface.js';
import { theme } from './themes.js';

const { sin, cos, PI, max, min, hypot, abs } = Math;
export const QUALITY = {
  low: { i: 0, ratio: 1, shadow: 1024, post: false, body: 0.62 },
  medium: { i: 1, ratio: 1.25, shadow: 1536, post: false, body: 0.72 },
  high: { i: 2, ratio: 1.75, shadow: 2048, post: true, body: 0.85 },
  ultra: { i: 3, ratio: 2, shadow: 4096, post: true, body: 1 },
};
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const smooth = (k) => { k = min(1, max(0, k)); return k * k * (3 - 2 * k); };

export function hasWebGL() {
  try { const c = document.createElement('canvas'), g = c.getContext('webgl2'); if (!g) return null; const e = g.getExtension('WEBGL_debug_renderer_info'); const s = e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : ''; g.getExtension('WEBGL_lose_context')?.loseContext(); return s || 'unknown'; } catch { return null; }
}
/** A first guess; the frame rate corrects it. */
export function guessQuality() {
  const s = String(hasWebGL()), small = Math.min(screen.width, screen.height) < 700;
  if (/swiftshader|llvmpipe|software|basic render/i.test(s)) return 'low';
  if (small || /mali|adreno [1-5]|powervr|intel.*(hd|uhd)/i.test(s)) return 'medium';
  return 'high';
}

export class Stage3D {
  constructor(canvas, { quality = 'auto' } = {}) {
    this.canvas = canvas;
    this.auto = quality === 'auto';
    this.q = QUALITY[this.auto ? guessQuality() : quality] || QUALITY.medium;
    this.r = new T.WebGLRenderer({ canvas, antialias: !this.q.post, powerPreference: 'high-performance' });
    this.r.outputColorSpace = T.SRGBColorSpace; this.r.toneMapping = T.ACESFilmicToneMapping;
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = T.PCFShadowMap;
    this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera(42, 1, 0.08, 220);
    this.cam = { pos: new T.Vector3(0, 6, 10), look: new T.Vector3(), fov: 42, yaw: 0, zoom: 1, tilt: 0, mode: 'top', t: 0, snap: true };
    this.sun = new T.DirectionalLight('#fff', 3); this.sun.castShadow = true; this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.022; this.scene.add(this.sun, this.sun.target);
    this.hemi = new T.HemisphereLight('#fff', '#888', 1); this.scene.add(this.hemi);
    this.rim = new T.DirectionalLight('#bcd4ff', 0.7); this.scene.add(this.rim, this.rim.target);
    this.fx = new Effects(this.scene);
    this.golfers = []; this.balls = []; this.objects = []; this.time = 0; this.scale = 1; this.slow = 0;
    this._guide();
    if (this.q.post) this._post();
    this.resize();
  }

  _post() {
    const c = (this.composer = new T.EffectComposer(this.r, new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 4 })));
    c.addPass(new T.RenderPass(this.scene, this.camera));
    this.bloom = new T.UnrealBloomPass(new T.Vector2(4, 4), 0.32, 0.55, 0.92); c.addPass(this.bloom); c.addPass(new T.OutputPass());
  }

  resize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight, big = w * h > 4e6;
    const ratio = min(devicePixelRatio || 1, big ? 1 : this.q.ratio) * this.scale;
    this.w = w; this.h = h; this.r.setPixelRatio(ratio); this.r.setSize(w, h, false);
    this.composer?.setPixelRatio(ratio); this.composer?.setSize(w, h);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    const p = this.world?.getObjectByName?.('drift')?.userData.points; if (p) p.uniforms.H.value = h * ratio;
  }

  /** Everything that must be sculpted for a hole. onStep(0..1). */
  async prepare(level, themeId, cast, onStep = () => {}) {
    const need = [...new Set([...level.objs.flatMap(modelsFor), ...sceneryModels(themeId)])], who = [...new Set(cast.map((p) => p.character))];
    let n = 0; const all = need.length + who.length * 3, step = (k) => () => { n += k; onStep(n / all); };
    await Promise.all([...who.map((id) => prepare(id, this.q.body).then(step(3))), ...need.map((k) => prepareModel(k).then(step(1)))]);
  }

  /** cast: [{ character, ball, color }] */
  async load(level, themeId, cast, { holeScale = 1, ballScale = 1, onStep, seed } = {}) {
    await this.prepare(level, themeId, cast, onStep);
    const keep = this.level === level && this.themeId === themeId && this.holeScale === holeScale;
    this.level = level; this.holeScale = holeScale; this.ballScale = ballScale;
    if (!keep) this._world(level, themeId, seed ?? hash(level.def.id || level.def.name || 'x'));
    this._cast(cast);
    this.objects.forEach((o) => o.node.userData.reset?.());
    this.fx.clear(); this.aim(null);
    if (this.r.compileAsync) await Promise.race([this.r.compileAsync(this.scene, this.camera).catch(() => {}), new Promise((ok) => setTimeout(ok, 4000))]);
  }

  _world(level, themeId, seed) {
    const th = { ...theme(themeId), id: themeId }; this.th = th; this.themeId = themeId;
    if (this.world) { this.world.removeFromParent(); this.world.traverse((o) => { if (o.isMesh && o.geometry && !o.geometry.userData.shared) { /* sculpted geometry is shared; small ones are freed */ if (o.isInstancedMesh) o.dispose(); if (!o.geometry.attributes.ao) o.geometry.dispose(); } }); }
    const w = (this.world = new T.Group()); this.scene.add(w);
    this.course = buildCourse(level, th, { holeScale: this.holeScale, detail: this.q.i > 1 ? 2 : 1 }); w.add(this.course);
    this.cup = this.course.getObjectByName('cup');
    this.objects = level.objs.map((o, i) => buildObject(o, level, th, i)).filter(Boolean);
    for (const o of this.objects) w.add(o.node);
    this.decor = buildScenery(level, th, { quality: this.q.i, seed, holes: this.course.userData.holes }); w.add(this.decor);
    this.scene.fog = new T.Fog(th.fog[0], th.fog[1], th.fog[2]); this.scene.background = null; this.r.setClearColor(th.sky[2]);
    // light
    const cx = level.cols / 2, cz = level.rows / 2, R = max(6, hypot(level.cols, level.rows) / 2 + 3);
    this.center = new T.Vector3(cx, 0, cz);
    this.sun.color.set(th.sun); this.sun.intensity = th.sunI; this.sun.target.position.copy(this.center); this.sun.position.set(...th.sunAt).normalize().multiplyScalar(30).add(this.center);
    const s = this.sun.shadow; if (s.mapSize.x !== this.q.shadow) { s.mapSize.set(this.q.shadow, this.q.shadow); s.map?.dispose(); s.map = null; }
    Object.assign(s.camera, { left: -R, right: R, top: R, bottom: -R, near: 5, far: 60 }); s.camera.updateProjectionMatrix();
    this.rim.target.position.copy(this.center); this.rim.position.set(cx - th.sunAt[0] * 20, 9, cz - 16);
    this.hemi.color.set(th.hemi[0]); this.hemi.groundColor.set(th.hemi[1]); this.hemi.intensity = th.hemi[2]; this.r.toneMappingExposure = th.exposure;
    // reflections come from this sky
    const env = new T.Scene(); env.add(new T.Mesh(new T.SphereGeometry(20, 32, 20), skyMaterial(th))); for (const [x, y, z, k] of [[6, 12, 6, 7], [-9, 9, -4, 4], [0, 10, 10, 3]]) { const m = new T.Mesh(new T.PlaneGeometry(5, 5), new T.MeshBasicMaterial({ color: new T.Color(k, k, k), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m); }
    const f = new T.Mesh(new T.CircleGeometry(18, 24).rotateX(-PI / 2), new T.MeshBasicMaterial({ color: new T.Color(th.g1).multiplyScalar(0.6) })); f.position.y = -2; env.add(f);
    const pm = new T.PMREMGenerator(this.r); this.env?.dispose(); this.env = pm.fromScene(env, 0.02); pm.dispose(); this.scene.environment = this.env.texture; this.scene.environmentIntensity = th.night ? 0.65 : 0.5;
    if (this.bloom) { this.bloom.strength = th.night ? 0.5 : 0.22; this.bloom.threshold = th.night ? 0.85 : 0.98; }
    this.cam.snap = true; this.resize();
  }

  _cast(cast) {
    const key = (p) => `${p.character}|${p.ball}|${p.color}`;
    const old = new Map(this.golfers.map((g) => [g.key, g]));
    this.golfers = cast.map((p, i) => {
      const k = `${i}${key(p)}`; if (old.has(k)) { const g = old.get(k); old.delete(k); g.b.visible = false; g.f.group.visible = true; return g; }
      const f = new Golfer(byId[p.character], this.q.body); this.scene.add(f.group);
      const an = new Animator(f), tx = new T.CanvasTexture(drawBall(p.ball, p.color, 512)); tx.colorSpace = T.SRGBColorSpace; tx.anisotropy = 4; this.dimple ||= new T.CanvasTexture(dimples());
      const b = new T.Mesh(this.ballGeo ||= new T.SphereGeometry(1, 40, 28), new T.MeshPhysicalMaterial({ map: tx, bumpMap: p.ball === 'disco' ? null : this.dimple, bumpScale: 0.8, roughness: p.ball === 'disco' ? 0.15 : 0.32, metalness: p.ball === 'disco' ? 0.7 : 0, clearcoat: 0.6 })); b.castShadow = true; b.receiveShadow = true; b.visible = false; this.scene.add(b);
      const ring = new T.Mesh(new T.RingGeometry(1.25, 1.55, 40).rotateX(-PI / 2), new T.MeshBasicMaterial({ color: p.color, transparent: true, opacity: 0.85, depthWrite: false })); ring.visible = false; this.scene.add(ring);
      const crate = new T.Mesh(this.crateGeo ||= new T.RoundedBoxGeometry(0.62, 1, 0.5, 2, 0.025), (this.crateMat ||= surface('planks', { a: '#b98a55', b: '#7a5530' }))); crate.castShadow = crate.receiveShadow = true; crate.visible = false; this.scene.add(crate);
      return { key: k, f, an, b, ring, crate, trail: [], at: { x: 0, y: 0, h: 0, yaw: 0 }, walk: null, last: null };
    });
    for (const g of old.values()) this._drop(g);
  }
  _drop(g) { g.f.dispose(); g.b.material.map.dispose(); g.b.material.dispose(); g.b.removeFromParent(); g.ring.removeFromParent(); g.crate.removeFromParent(); }

  /* ------------------------------------------------------------ golfers */

  /** Height to stand on at a map position. */
  standAt(x, y) { const f = this.level.heightAt(x, y); return f ?? this.decor?.userData.hill(x, y) ?? GROUND; }

  /** Puts a golfer on the map: yaw 0 looks towards the bottom of the map. */
  place(i, x, y, yaw, h) { const g = this.golfers[i]; if (!g) return; g.at = { x, y, h: h ?? this.standAt(x, y), yaw }; g.walk = null; this._stand(g); }
  _stand(g) { const { x, y, h, yaw } = g.at; g.f.group.position.set(x, h, y); g.f.group.rotation.y = yaw; const ground = this.standAt(x, y); g.crate.visible = g.f.group.visible && h - ground > 0.08; if (g.crate.visible) { const H = h - ground + 0.1; g.crate.scale.set(1, H, 1); g.crate.position.set(x, h - H / 2, y); g.crate.rotation.y = yaw; } }
  /** Where golfer i stands to play the ball at (x, y) in direction angle. */
  stance(i, ball, angle) { const R = this.golfers[i].an.size.reach; return { x: ball.x + sin(angle) * R, y: ball.y - cos(angle) * R, yaw: -angle, h: ball.z }; }
  address(i, ball, angle) { const s = this.stance(i, ball, angle); this.place(i, s.x, s.y, s.yaw, s.h); }
  play(i, name, args, fade) { this.golfers[i]?.an.play(name, args, fade); }
  /** Walks in a straight line; resolves when there. */
  walk(i, x, y, yaw, h, speed = 2.6) {
    const g = this.golfers[i], d = hypot(x - g.at.x, y - g.at.y); if (d < 0.05) { this.place(i, x, y, yaw, h); return Promise.resolve(); }
    g.crate.visible = false; g.an.play('walk', { rate: 9 });
    return new Promise((ok) => { g.walk = { x0: g.at.x, y0: g.at.y, h0: this.standAt(g.at.x, g.at.y), x, y, yaw, h, t: 0, T: min(d / speed, 2.2), ok, dir: Math.atan2(x - g.at.x, y - g.at.y), from: g.at.yaw }; });
  }
  show(i, on) { const g = this.golfers[i]; if (g) { g.f.group.visible = on; g.b.visible = g.b.visible && on; if (!on) g.crate.visible = false; } }
  /** Position above the head, for speech bubbles. */
  headOf(i) { const g = this.golfers[i]; return g ? this.project(g.at.x, g.at.y, g.at.h + g.an.size.head + 0.35) : null; }
  project(x, y, z) { const v = new T.Vector3(x, z, y).project(this.camera); return { x: (v.x * 0.5 + 0.5) * this.w, y: (-v.y * 0.5 + 0.5) * this.h, on: v.z < 1 && abs(v.x) < 1.1 && abs(v.y) < 1.1 }; }
  /** Map position under a point of the screen, at height z. */
  pick(px, py, z = 0) { const v = new T.Vector3((px / this.w) * 2 - 1, 1 - (py / this.h) * 2, 0.5).unproject(this.camera).sub(this.camera.position), k = (z - this.camera.position.y) / v.y; if (!(k > 0) || k > 80) return null; return { x: this.camera.position.x + v.x * k, y: this.camera.position.z + v.z * k }; }
  /** Direction on the map of a movement on the screen (slingshot aiming). */
  screenAngle(dx, dy) { const d = new T.Vector3(); this.camera.getWorldDirection(d); const yaw = Math.atan2(d.z, d.x); return yaw + Math.atan2(dx, -dy); }

  /* --------------------------------------------------------------- aim */

  _guide() {
    const n = 90; this.dots = new T.InstancedMesh(new T.CylinderGeometry(1, 1, 0.25, 18), new T.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: 0.92, toneMapped: false }), n); this.dots.frustumCulled = false; this.dots.count = 0; this.dots.setColorAt(0, new T.Color()); this.scene.add(this.dots);
    const s = new T.Shape(); s.moveTo(0, 0.07); s.lineTo(0.62, 0.05); s.lineTo(0.62, 0.17); s.lineTo(1, 0); s.lineTo(0.62, -0.17); s.lineTo(0.62, -0.05); s.lineTo(0, -0.07);
    this.arrow = new T.Mesh(new T.ShapeGeometry(s).rotateX(-PI / 2), new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.88, depthWrite: false, toneMapped: false })); this.arrow.visible = false; this.arrow.renderOrder = 4; this.scene.add(this.arrow);
  }
  /** a: { x, y, z, angle, power, pts: [[x, y, z]...] } or null */
  aim(a) {
    this.arrow.visible = !!a; this.dots.count = 0; if (!a) return;
    const c = new T.Color().setHSL(max(0, 0.36 - a.power * 0.36), 0.95, 0.55), M = new T.Matrix4(); this.arrow.position.set(a.x, a.z + 0.035, a.y); this.arrow.rotation.y = -a.angle; const L = 0.45 + a.power * 1.35; this.arrow.scale.set(L, 1, 0.8 + a.power * 0.5); this.arrow.material.color.copy(c);
    const pts = a.pts || [], n = min(90, pts.length); this.dots.count = n; for (let i = 0; i < n; i++) { const s = 0.034 * (1 - (i / n) * 0.6); M.makeScale(s, s, s).setPosition(pts[i][0], pts[i][2] + 0.03, pts[i][1]); this.dots.setMatrixAt(i, M); this.dots.setColorAt(i, c); } this.dots.instanceMatrix.needsUpdate = true; if (this.dots.instanceColor) this.dots.instanceColor.needsUpdate = true;
  }

  /* ------------------------------------------------------------- balls */

  /** list[i] = physics ball of player i or null. */
  setBalls(list, active, ghost) {
    const r = BALL_R * this.ballScale;
    this.golfers.forEach((g, i) => {
      const b = list[i]; g.b.visible = !!b && b.mode !== 'out' && !(b.mode === 'holed') && !(b.mode === 'path' && b.path?.kind === 'cannon'); g.ring.visible = g.b.visible && i === active && b.mode === 'idle'; if (!b) { g.last = null; return; }
      const y = b.z + r; if (g.last) { const dx = b.x - g.last.x, dz = b.y - g.last.y, d = hypot(dx, dz); if (d > 1e-5 && d < 1) { this.spinAxis ||= new T.Vector3(); this.spinQ ||= new T.Quaternion(); g.b.quaternion.premultiply(this.spinQ.setFromAxisAngle(this.spinAxis.set(dz / d, 0, -dx / d), d / r)); } }
      g.last = { x: b.x, y: b.y }; g.b.position.set(b.x, y, b.y); g.b.scale.setScalar(r); g.b.material.transparent = !!ghost && i !== active; g.b.material.opacity = ghost && i !== active ? 0.45 : 1;
      g.ring.position.set(b.x, b.z + 0.012, b.y); g.ring.scale.setScalar(r * (1 + 0.08 * sin(this.time * 5)));
      if (b.mode === 'roll' && hypot(b.vx, b.vy) > 4.5 && Math.random() < 0.35) this.fx.one({ x: b.x, y: b.z + r, z: b.y, vx: 0, vy: 0.2, vz: 0, g: 0, s: 0.12, c: '#ffffff', life: 0.35 });
    });
  }

  /** Physics event → sparks, squashes, splashes. */
  event(e) {
    const b = e.ball, x = b.x, z = b.y, y = b.z + 0.1, hit = (o) => this.objects.find((q) => q.o === o || (o && q.o.t === o.t && q.o.x === o.x && q.o.y === o.y))?.hit?.();
    switch (e.type) {
      case 'wall': if (e.v > 1.5) this.fx.burst(x, y, z, min(12, e.v * 2) | 0, { v: 1, up: 1.2, s: 0.045, c: ['#ffffff', this.th.border.color], life: 0.35 }); break;
      case 'post': case 'obstacle': hit(e.o); this.fx.burst(x, y, z, 8, { v: 1.3, up: 1.4, s: 0.06, c: ['#fff2a0', '#ffffff'], life: 0.4, shape: 2 }); break;
      case 'bumper': hit(e.o); this.fx.burst(x, y, z, 16, { v: 2.4, up: 1.6, s: 0.1, c: ['#ffe14d', '#ff5fa2', '#ffffff'], life: 0.5, shape: 2 }); this.fx.ring(x, b.z + 0.03, z, '#ffe14d', 0.6); break;
      case 'coin': this.objects.find((q) => q.o.t === 'coin' && q.o.x === e.o.x && q.o.y === e.o.y)?.node.userData.take(); this.fx.burst(e.o.x, y + 0.2, e.o.y, 18, { v: 1.4, up: 2.4, s: 0.1, c: ['#ffd23f', '#fff4b0'], life: 0.7, shape: 2 }); break;
      case 'splash': this.fx.splash(x, b.z + 0.02, z, e.o.surf === 'lava' ? '#ff5a1f' : this.th.hazard); if (e.o.surf === 'lava') this.fx.burst(x, y, z, 14, { v: 0.4, up: 1.6, g: -0.6, s: 0.3, c: '#55454a', life: 1.4, drag: 1, grow: 1 }); break;
      case 'land': this.fx.dust(x, b.z + 0.05, z, '#ffffff', min(12, 3 + e.v * 2) | 0); break;
      case 'sink': this.fx.ring(this.level.hole.x, b.z + 0.03, this.level.hole.y, '#ffffff', 0.7); break;
      case 'cannon': hit(e.o); this.fx.burst(x, b.z + 0.3, z, 30, { v: 1.8, up: 1.6, g: -0.2, s: 0.3, c: ['#dddddd', '#8a8a92', '#ffb03a'], life: 1.1, drag: 2, grow: 1.4 }); this.shake = 0.35; break;
      case 'spring': hit(e.o); this.fx.ring(x, b.z + 0.03, z, '#ffffff', 0.7); break;
      case 'pipeout': case 'looped': case 'boost': this.fx.burst(x, y, z, 12, { v: 1.2, up: 1.2, s: 0.08, c: ['#8ff0ff', '#ffffff'], life: 0.5 }); break;
      default:
    }
  }
  celebrate(big) { const { x, y } = this.level.hole, h = this.level.heightAt(x, y) ?? 0; this.fx.confetti(x, h + 0.2, y, big ? 260 : 90); }
  poof(x, y, z) { this.fx.dust(x, z + 0.3, y, '#ffffff', 14); }

  /* ----------------------------------------------------------- cameras */

  /** mode: follow, top, orbit, hero, fly, cup, group, cast */
  shot(mode, a = {}) { const c = this.cam; if (c.mode !== mode || a.restart) c.t = 0; c.mode = mode; c.a = a; if (a.cut) c.snap = true; }
  orbit(dx, dy) { const c = this.cam; c.yaw += dx; c.tilt = min(1.1, max(-0.25, c.tilt + dy)); }
  zoom(k) { this.cam.zoom = min(2.4, max(0.45, this.cam.zoom * k)); }
  resetView() { Object.assign(this.cam, { yaw: 0, tilt: 0, zoom: 1 }); }

  _camera(dt) {
    const c = this.cam, a = c.a || {}, L = this.level, P = this._p ||= new T.Vector3(), K = this._k ||= new T.Vector3(); let k = 4.5, fov = 42; c.t += dt; if (!L) return;
    const portrait = this.w < this.h, cx = L.cols / 2, cz = L.rows / 2;
    const fit = (tilt, yaw = 0, m = 1.0) => { // whole course in view
      const f = 38 * PI / 180, asp = this.w / this.h, W = (abs(cos(yaw)) * L.cols + abs(sin(yaw)) * L.rows) / 2 + 0.6 * m, D = (abs(sin(yaw)) * L.cols + abs(cos(yaw)) * L.rows) / 2 + 0.8 * m, d = max((D * sin(tilt) + 0.6) / Math.tan(f / 2), W / (Math.tan(f / 2) * asp)) + D * cos(tilt) + 0.6; fov = 38; K.set(cx, 0.1, cz); P.set(cx + sin(yaw) * cos(tilt) * d * c.zoom, sin(tilt) * d * c.zoom, cz + cos(yaw) * cos(tilt) * d * c.zoom);
    };
    switch (c.mode) {
      case 'follow': { const b = a.ball, ang = a.angle + c.yaw, d = (portrait ? 3.7 : 3.4) * c.zoom, up = (portrait ? 2.5 : 2.05) * c.zoom * (1 + c.tilt * 1.2); const o = a.rolling ? 0.2 : portrait ? 0.45 : 1.0; P.set(b.x - cos(ang) * d - sin(ang) * o, b.z + up, b.y - sin(ang) * d + cos(ang) * o); K.set(b.x + cos(ang) * 1.9 + sin(ang) * o * 0.15, b.z + 0.1, b.y + sin(ang) * 1.9 - cos(ang) * o * 0.15); k = a.rolling ? 3.2 : 5; if (portrait) fov = 52; break; }
      case 'orbit': { const b = a.at || { x: cx, y: cz, z: 0 }, ang = (a.from ?? 0.6) + c.t * (a.speed ?? 0.15), d = a.d ?? 3.4; P.set(b.x + cos(ang) * d, b.z + (a.up ?? 1.5), b.y + sin(ang) * d); K.set(b.x, b.z + (a.look ?? 0.7), b.y); fov = a.fov || 40; k = 6; break; }
      case 'hero': { const g = this.golfers[a.i]; if (!g) return; const s = g.an.size, d = (a.d ?? 2.5) * (portrait ? 1.35 : 1) + 0.35 - c.t * 0.12, y = g.at.yaw + (a.turn ?? 0.35) + c.t * 0.05; P.set(g.at.x + sin(y) * d, g.at.h + s.sh * 0.95 + (a.up ?? 0.25), g.at.y + cos(y) * d); K.set(g.at.x, g.at.h + s.sh * 1.03, g.at.y); fov = 36; k = 7; break; }
      case 'fly': { const q = smooth(c.t / (a.T || 5)), t = L.tee, h = L.hole, ang = Math.atan2(h.y - t.y, h.x - t.x), w = 1 - q, d = 2.4 + sin(q * PI) * 2.6; const x = h.x + (t.x - h.x) * q, y = h.y + (t.y - h.y) * q; const v = ang + (1 - q) * 1.9 * (hash(L.def.name || '') % 2 ? 1 : -1); P.set(x - cos(v) * d, 0.9 + sin(q * PI) * 2.8 + (L.heightAt(x, y) ?? 0) * 0.8 + 0.5, y - sin(v) * d); K.set(x + cos(v) * 0.6, (L.heightAt(x, y) ?? 0) + 0.35, y + sin(v) * 0.6); void w; k = 9; fov = 46; break; }
      case 'cup': { const h = L.hole, z = L.heightAt(h.x, h.y) ?? 0, ang = (a.angle ?? 0) + PI * 0.75; P.set(h.x + cos(ang) * 1.5, z + 0.75, h.y + sin(ang) * 1.5); K.set(h.x, z + 0.05, h.y); fov = 40; k = 5; break; }
      case 'group': { const m = a.at, w = a.w || 4, F = portrait ? 50 : 34, d = max(w / (2 * Math.tan(F * PI / 360) * (this.w / this.h)), 3.2) + 1.1; P.set(m.x + sin(c.t * 0.12) * 0.8, m.z + 1.35 + (a.up || 0), m.y + d - min(1, c.t * 0.05)); K.set(m.x, m.z + 0.98, m.y); fov = F; k = 5; break; }
      default: fit(a.tilt ?? (portrait ? 1.15 : 0.95) + c.tilt * 0.4, (a.yaw ?? (portrait && L.cols > L.rows * 1.15 ? -PI / 2 : 0)) + c.yaw);
    }
    const low = max(this.standAt(P.x, P.z), GROUND) + 0.35; if (P.y < low) P.y = low;
    if (c.snap) { c.pos.copy(P); c.look.copy(K); c.fov = fov; c.snap = false; } else { for (const n of ['x', 'y', 'z']) { c.pos[n] = damp(c.pos[n], P[n], k, dt); c.look[n] = damp(c.look[n], K[n], k * 1.25, dt); } c.fov = damp(c.fov, fov, 4, dt); }
    this.camera.position.copy(c.pos); if (this.shake > 0) { this.shake -= dt; this.camera.position.x += (Math.random() - 0.5) * this.shake * 0.12; this.camera.position.y += (Math.random() - 0.5) * this.shake * 0.12; }
    this.camera.lookAt(c.look); if (abs(this.camera.fov - c.fov) > 0.01) { this.camera.fov = c.fov; this.camera.updateProjectionMatrix(); }
  }

  /* ------------------------------------------------------------- frame */

  /** dt: real seconds; t: the clock of the obstacles. */
  frame(dt, t = this.time) {
    if (!this.level || this.lost) return; this.time += dt; clock.value = this.time; sculptTick(this.time);
    for (const o of this.objects) o.update?.(t, dt);
    this.decor?.userData.update(this.time, dt); this.cup?.userData.wave(this.time);
    const near = this.golfers.some((g) => g.b.visible && g.last && hypot(g.last.x - this.level.hole.x, g.last.y - this.level.hole.y) < 1.1) || this.cam.mode === 'cup', f = this.cup?.userData.flag; if (f) f.position.y = damp(f.position.y, near ? 1.5 : 0, 5, dt);
    if (this.cup) this.cup.userData.flag.visible = true;
    const bl = this.course.children.find((q) => q.userData.bulbs)?.userData.bulbs; if (bl && ((this.time * 6) | 0) !== this._bt) { this._bt = (this.time * 6) | 0; const c = new T.Color(); for (let i = 0; i < bl.count; i++) bl.setColorAt(i, c.set((i + this._bt) % 3 ? '#8a4a12' : '#fff0b8')); bl.instanceColor.needsUpdate = true; }
    for (const g of this.golfers) {
      const w = g.walk; if (w) { w.t += dt; const k = min(1, w.t / w.T), e = k; g.at.x = w.x0 + (w.x - w.x0) * e; g.at.y = w.y0 + (w.y - w.y0) * e; g.at.h = damp(g.at.h, this.standAt(g.at.x, g.at.y), 12, dt); let d = w.dir - w.from; d = Math.atan2(sin(d), cos(d)); let u = w.yaw - w.dir; u = Math.atan2(sin(u), cos(u)); g.at.yaw = w.from + d * smooth(w.t / 0.25) + u * smooth((w.t - w.T + 0.25) / 0.25); if (k >= 1) { g.walk = null; g.at = { x: w.x, y: w.y, yaw: w.yaw, h: w.h ?? this.standAt(w.x, w.y) }; g.an.play('idle'); w.ok(); } this._stand(g); if (g.walk) g.crate.visible = false; }
      if (g.f.group.visible) { const p = g.an.update(dt); if (p) g.f.group.position.set(g.at.x + p.root[0], g.at.h + p.root[1], g.at.y + p.root[2]); }
    }
    this.fx.update(dt, this.camera); this._camera(dt);
    const sky = this.decor.children[0]; sky.position.copy(this.camera.position);
    if (this.composer) this.composer.render(dt); else this.r.render(this.scene, this.camera);
    this._pace(dt);
  }

  /** Lowers the resolution when the machine cannot keep up. */
  _pace(dt) { if (!this.auto || dt > 0.5) return; this.avg = this.avg ? this.avg * 0.97 + dt * 0.03 : dt; this.slow = this.avg > 1 / 38 ? this.slow + dt : 0; if (this.slow > 1.6 && this.scale > 0.45) { this.scale = max(0.45, this.scale - 0.15); this.slow = 0; if (this.composer && this.scale < 0.75) { this.composer.dispose(); this.composer = null; } if (this.scale < 0.6 && this.sun.shadow.mapSize.x > 1024) { this.sun.shadow.mapSize.set(1024, 1024); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; } this.resize(); } }

  dispose() { for (const g of this.golfers) this._drop(g); this.golfers = []; this.world?.removeFromParent(); this.composer?.dispose(); this.r.dispose(); this.level = null; }
}
export { HOLE_R };
