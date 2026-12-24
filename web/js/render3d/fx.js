// Short effects: sparks, splashes, confetti, dust, rings.

import * as T from '../../vendor/three.bundle.js';

const { sin, cos, PI, random, max } = Math;
const MAX = 900;
export class Effects {
  constructor(scene) {
    this.p = []; // { x, y, z, vx, vy, vz, g, life, max, s, c, spin, flat }
    const geo = new T.PlaneGeometry(1, 1), mat = new T.MeshBasicMaterial({ side: T.DoubleSide, transparent: true, depthWrite: false, toneMapped: false });
    mat.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float shape; varying float vS; varying vec2 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvS=shape; vP=position.xy*2.;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vS; varying vec2 vP;').replace('#include <color_fragment>', '#include <color_fragment>\n{ float d=length(vP); if(vS<.5) diffuseColor.a*=1.; else if(vS<1.5) diffuseColor.a*=smoothstep(1.,.35,d); else { float a=atan(vP.y,vP.x); diffuseColor.a*=smoothstep(.08,.0,d-(.55+.35*cos(a*5.))); } }'); };
    this.m = new T.InstancedMesh(geo, mat, MAX); this.m.frustumCulled = false; this.m.count = 0; this.m.renderOrder = 5;
    this.shape = new T.InstancedBufferAttribute(new Float32Array(MAX), 1); geo.setAttribute('shape', this.shape);
    this.m.setColorAt(0, new T.Color('#fff')); scene.add(this.m); this.scene = scene; this.rings = [];
  }
  one(o) { if (this.p.length < MAX) this.p.push({ g: 6, s: 0.06, c: '#fff', shape: 1, spin: 0, age: 0, life: 0.7, ...o, col: new T.Color(o.c || '#fff') }); }
  burst(x, y, z, n, { v = 2, up = 2, ...o } = {}) { for (let i = 0; i < n; i++) { const a = random() * PI * 2, q = v * (0.3 + random() * 0.7); this.one({ x, y, z, vx: cos(a) * q, vy: up * (0.4 + random() * 0.8), vz: sin(a) * q, ...o, c: Array.isArray(o.c) ? o.c[(random() * o.c.length) | 0] : o.c, life: (o.life || 0.7) * (0.6 + random() * 0.7), spin: (random() - 0.5) * 14 }); } }
  confetti(x, y, z, n = 160) { this.burst(x, y, z, n, { v: 2.4, up: 6.4, g: 5.5, s: 0.085, shape: 0, life: 2.8, drag: 1.4, c: ['#ff4f7d', '#ffd23f', '#3fd0ff', '#7fe03a', '#b06bff', '#ffffff'] }); this.burst(x, y, z, n / 6, { v: 2, up: 5, g: 4, s: 0.2, shape: 2, life: 2.2, drag: 1.2, c: ['#ffe14d', '#fff4b0'] }); }
  splash(x, y, z, c) { this.burst(x, y, z, 46, { v: 1.5, up: 3.6, g: 9, s: 0.07, c: [c, '#ffffff'], life: 0.8 }); for (let i = 0; i < 3; i++) this.ring(x, y + 0.02, z, c === '#ff5a1f' ? '#ffb03a' : '#ffffff', 0.9, i * 0.16); }
  ring(x, y, z, c = '#fff', size = 0.6, delay = 0) { const m = new T.Mesh(new T.RingGeometry(0.82, 1, 44).rotateX(-PI / 2), new T.MeshBasicMaterial({ color: c, transparent: true, depthWrite: false })); m.position.set(x, y, z); m.visible = false; this.scene.add(m); this.rings.push({ m, t: -delay, size }); }
  dust(x, y, z, c = '#e8dcc0', n = 8) { this.burst(x, y, z, n, { v: 0.7, up: 0.7, g: 0.6, s: 0.15, c, life: 0.6, drag: 2 }); }
  clear() { this.p.length = 0; for (const r of this.rings) r.m.removeFromParent(); this.rings.length = 0; }
  update(dt, camera) {
    const M = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), P = new T.Vector3(), S = new T.Vector3();
    this.p = this.p.filter((o) => (o.age += dt) < o.life);
    this.p.forEach((o, i) => { const k = 1 - (o.drag || 0) * dt; o.vx *= k; o.vz *= k; if (o.drag && o.vy < 0) o.vy *= 1 - o.drag * dt * 1.6; o.vy -= o.g * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt; if (o.shape === 1) q.copy(camera.quaternion); else q.setFromEuler(e.set(o.age * o.spin, o.age * o.spin * 0.7, o.age * o.spin * 0.4)); const f = 1 - max(0, (o.age / o.life - 0.6) / 0.4); S.setScalar(o.s * (o.grow ? 1 + o.age * o.grow : 1) * f); M.compose(P.set(o.x, o.y, o.z), q, S); this.m.setMatrixAt(i, M); this.m.setColorAt(i, o.col); this.shape.array[i] = o.shape; });
    this.m.count = this.p.length; this.m.instanceMatrix.needsUpdate = true; this.m.instanceColor.needsUpdate = true; this.shape.needsUpdate = true;
    this.rings = this.rings.filter((r) => { r.t += dt * 1.7; if (r.t < 0) return true; r.m.visible = true; r.m.scale.setScalar(0.1 + r.size * Math.sqrt(r.t)); r.m.material.opacity = max(0, 1 - r.t); if (r.t < 1) return true; r.m.removeFromParent(); r.m.geometry.dispose(); r.m.material.dispose(); return false; });
    void sin;
  }
}
