// Pooled visual effects: particles, glows, tracers, ground marks, shell casings, blob shadows, screen shake.
import * as THREE from 'three';
import { CFG } from './config.js';
const R = Math.random, rr = (a, b) => a + R() * (b - a);
class Points {
  constructor(scene, n, additive) {
    this.n = n; this.i = 0; this.p = Array.from({ length: n }, () => ({ life: 0 }));
    const g = this.g = new THREE.BufferGeometry(); this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 4); this.size = new Float32Array(n);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aCol', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { h: { value: 500 } },
      vertexShader: 'attribute vec4 aCol; attribute float aSize; varying vec4 c; uniform float h; void main(){ c = aCol; vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = min(aSize * h / max(.1, -p.z), 260.); }',
      fragmentShader: `varying vec4 c; void main(){ float d = length(gl_PointCoord - .5) * 2.; float a = ${additive ? 'pow(max(0., 1. - d), 1.8)' : 'smoothstep(1., .45, d)'}; if (a * c.a < .01) discard; gl_FragColor = vec4(c.rgb, a * c.a);\n#include <colorspace_fragment>\n}` });
    this.mesh = new THREE.Points(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = additive ? 6 : 5; scene.add(this.mesh);
  }
  add(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a, grav = 0, drag = 0) { const p = this.p[this.i = (this.i + 1) % this.n]; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.life = p.max = life; p.s0 = s0; p.s1 = s1; p.r = r; p.g = g; p.b = b; p.a = a; p.grav = grav; p.drag = drag; }
  update(dt, glows) {
    let k = 0; const { pos, col, size } = this;
    const put = (x, y, z, s, r, g, b, a) => { if (k >= this.n) return; pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z; size[k] = s; col[k * 4] = r; col[k * 4 + 1] = g; col[k * 4 + 2] = b; col[k * 4 + 3] = a; k++; };
    for (const p of this.p) { if (p.life <= 0) continue; p.life -= dt; if (p.life <= 0) continue; const d = Math.max(0, 1 - p.drag * dt); p.vx *= d; p.vz *= d; p.vy = p.vy * d - p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const t = 1 - p.life / p.max; put(p.x, p.y, p.z, p.s0 + (p.s1 - p.s0) * t, p.r, p.g, p.b, p.a * Math.min(1, (1 - t) * 1.6)); }
    if (glows) for (const q of glows) put(...q);
    this.g.setDrawRange(0, k); this.mesh.visible = k > 0; if (k) for (const n of ['position', 'aCol', 'aSize']) { const a = this.g.attributes[n]; a.clearUpdateRanges(); a.addUpdateRange(0, k * a.itemSize); a.needsUpdate = true; } this.live = k;
  }
}
/** Ring buffer of instanced quads/boxes. */
class Ring {
  constructor(scene, geo, mat, n) { this.m = new THREE.InstancedMesh(geo, mat, n); this.m.frustumCulled = false; this.m.count = 0; this.n = n; this.i = 0; scene.add(this.m); }
  add(matrix) { this.m.setMatrixAt(this.i, matrix); this.m.instanceMatrix.needsUpdate = true; this.i = (this.i + 1) % this.n; this.m.count = Math.max(this.m.count, this.i || this.n); }
}
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), N = new THREE.Vector3(), E = new THREE.Euler();
const blob = () => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 4, 32, 32, 32); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(.6, 'rgba(0,0,0,.65)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); };
export class FX {
  constructor(game) {
    const s = game.scene; this.game = game; this.smoke_ = new Points(s, CFG.PARTICLES, false); this.fire_ = new Points(s, CFG.PARTICLES, true); this.glows = []; this.shakeAmt = 0;
    const T = blob(), quad = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), dec = o => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, ...o });
    this.shadowMesh = new THREE.InstancedMesh(quad, dec({ map: T, color: 0, opacity: .5 }), 120); this.shadowMesh.frustumCulled = false; this.shadowMesh.renderOrder = 3; this.shadowMesh.count = 0; s.add(this.shadowMesh);
    this.skid = new Ring(s, quad, dec({ color: 0x0a0a0a, opacity: .35 }), CFG.LOW ? 160 : 400); this.scorch = new Ring(s, quad, dec({ map: T, color: 0, opacity: .8 }), 24); this.blood = new Ring(s, quad, dec({ map: T, color: 0x5a0505, opacity: .8 }), 30);
    for (const r of [this.skid, this.scorch, this.blood]) r.m.renderOrder = 3;
    this.shellMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(.02, .02, .06), new THREE.MeshLambertMaterial({ color: 0xd8a83a, emissive: 0x332200 }), 40); this.shellMesh.frustumCulled = false; this.shells = []; s.add(this.shellMesh);
    this.tr = Array.from({ length: 24 }, () => ({ t: 0 })); this.tp = new Float32Array(24 * 6); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.tp, 3).setUsage(THREE.DynamicDrawUsage)); this.tracers = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xffe0a0, transparent: true, opacity: .55, blending: THREE.AdditiveBlending, depthWrite: false })); this.tracers.frustumCulled = false; this.ti = 0; s.add(this.tracers);
    this.fires = []; this.flash = 0; this.light = new THREE.PointLight(0xffaa55, 0, 26, 1.6); s.add(this.light);        // one shared dynamic light keeps shader cost fixed
  }
  shake(a, x, z) { const c = this.game.camera.position, d = x === undefined ? 0 : Math.hypot(c.x - x, c.z - z); this.shakeAmt = Math.min(1.4, this.shakeAmt + a * Math.max(0, 1 - d / 70)); }
  lightAt(x, y, z, i, c = 0xffaa55) { this.light.position.set(x, y, z); this.light.color.set(c); this.flash = i; }
  glow(x, y, z, s, r, g, b, a = 1) { if (this.glows.length < 300) this.glows.push([x, y, z, s, r, g, b, a]); }
  smoke(x, y, z, k = 1, dark = 0, up = 1.6) { const c = 1 - dark * .92; this.smoke_.add(x + rr(-.2, .2), y, z + rr(-.2, .2), rr(-.4, .4), up * rr(.7, 1.3), rr(-.4, .4), rr(1, 2) * k, .5 * k, 2.2 * k, .75 * c, .75 * c, .76 * c, .42, 0, .5); }
  flame(x, y, z, k = 1) { this.fire_.add(x + rr(-.35, .35) * k, y, z + rr(-.35, .35) * k, rr(-.3, .3), rr(1.4, 3) * k, rr(-.3, .3), rr(.3, .7), 1.1 * k, .2, 1, rr(.35, .6), .1, .9); if (R() < .25) this.smoke(x, y + .8, z, k, 1, 2.4); }
  sparks(x, y, z, n = 6, nx = 0, ny = .5, nz = 0) { for (let i = 0; i < n; i++) this.fire_.add(x, y, z, nx * 3 + rr(-2.5, 2.5), ny * 3 + rr(0, 3), nz * 3 + rr(-2.5, 2.5), rr(.15, .45), .09, .03, 1, .8, .4, 1, 14); }
  dust(x, y, z, n = 4, r = .6, g = .56, b = .5) { for (let i = 0; i < n; i++) this.smoke_.add(x, y, z, rr(-1, 1), rr(.3, 1.6), rr(-1, 1), rr(.4, .9), .15, .8, r, g, b, .5, 1, 1.5); }
  bleed(x, y, z, n = 6) { for (let i = 0; i < n; i++) this.smoke_.add(x, y, z, rr(-1.5, 1.5), rr(0, 2.4), rr(-1.5, 1.5), rr(.25, .5), .1, .06, .45, .02, .02, .95, 12); }
  water(x, y, z) { for (let i = 0; i < 2; i++) this.smoke_.add(x, y, z, rr(-.8, .8), rr(8, 11), rr(-.8, .8), 1.3, .25, .9, .75, .85, .95, .5, 14); }
  splash(x, y, z) { for (let i = 0; i < 26; i++) this.smoke_.add(x, y, z, rr(-4, 4), rr(3, 9), rr(-4, 4), rr(.6, 1.2), .4, 1.2, .8, .88, .95, .6, 14); }
  muzzle(x, y, z) { this.fire_.add(x, y, z, 0, 0, 0, .05, .75, .4, 1, .8, .35, 1); this.lightAt(x, y, z, 14); }
  shell(x, y, z, yaw) { this.shells.push({ x, y, z, vx: -Math.cos(yaw) * rr(1.2, 2.2), vy: rr(1.8, 2.8), vz: Math.sin(yaw) * rr(1.2, 2.2), r: R() * 6, t: 2.5, f: y - 1.35 }); if (this.shells.length > 40) this.shells.shift(); }
  tracer(a, b) { const i = this.ti = (this.ti + 1) % 24; this.tr[i].t = .06; this.tp.set([a.x, a.y, a.z, b.x, b.y, b.z], i * 6); this.tracers.geometry.attributes.position.needsUpdate = true; }
  explosion(x, y, z, k = 1) {
    for (let i = 0; i < 34 * k; i++) this.fire_.add(x, y, z, rr(-9, 9) * k, rr(-1, 11) * k, rr(-9, 9) * k, rr(.3, .9), rr(1.5, 3.5) * k, .4, 1, rr(.35, .75), .15, 1, 2, 2.5);
    for (let i = 0; i < 16 * k; i++) this.smoke_.add(x, y + 1, z, rr(-3, 3) * k, rr(1, 6), rr(-3, 3) * k, rr(1.4, 3), 1.5 * k, 5 * k, .1, .1, .1, .7, -1, 1); this.sparks(x, y, z, 14); this.shake(.95 * k, x, z); this.lightAt(x, y + 2, z, 160 * k); this.mark(this.scorch, x, y, z, 7 * k, 7 * k, R() * 6);
  }
  mark(ring, x, y, z, w, l, yaw) { const g = this.game.world.groundAt(x, y + .5, z, .5, 4, {}); if (!g) return; N.set(g.nx, g.ny, g.nz); Q.setFromUnitVectors(Y, N); M.compose(P.set(x, g.y + .03, z), Q.multiply(new THREE.Quaternion().setFromAxisAngle(Y, yaw)), S.set(w, 1, l)); ring.add(M); }
  shadow(x, y, z, w, l, yaw, nx = 0, ny = 1, nz = 0) { const m = this.shadowMesh; if (m.count >= 120) return; Q.setFromUnitVectors(Y, N.set(nx, ny, nz)).multiply(Q2.setFromAxisAngle(Y, yaw)); m.setMatrixAt(m.count++, M.compose(P.set(x, y + .04, z), Q, S.set(w, 1, l))); }
  addFire(x, y, z, r, t, owner) { if (this.fires.length > 12) this.fires.shift(); this.fires.push({ x, y, z, r, t, owner, tick: 0 }); }
  /** call after gameplay, before render */
  update(dt) {
    for (let i = this.fires.length - 1; i >= 0; i--) { const f = this.fires[i]; f.t -= dt; if (f.t <= 0) { this.fires.splice(i, 1); continue; } if (R() < dt * 34) { const a = R() * 6.28, d = Math.sqrt(R()) * f.r; this.flame(f.x + Math.cos(a) * d, f.y + .1, f.z + Math.sin(a) * d); } if ((f.tick -= dt) < 0) { f.tick = .4; this.game.weapons.burn(f); } }
    this.shells = this.shells.filter(s => (s.t -= dt) > 0); this.shells.forEach((s, i) => { if (s.y > s.f) { s.vy -= 12 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; s.r += dt * 14; } else if (!s.d) { s.d = 1; s.y = s.f + .02; } M.compose(P.set(s.x, s.y, s.z), Q.setFromEuler(E.set(0, s.r, s.d ? 0 : s.r)), S.set(1, 1, 1)); this.shellMesh.setMatrixAt(i, M); });
    this.shellMesh.count = this.shells.length; if (this.shells.length) this.shellMesh.instanceMatrix.needsUpdate = true;
    let any = false; this.tr.forEach((t, i) => { if (t.t > 0) { t.t -= dt; any = true; if (t.t <= 0) { this.tp.fill(0, i * 6, i * 6 + 6); this.tracers.geometry.attributes.position.needsUpdate = true; } } }); this.tracers.visible = any;
    this.flash *= Math.exp(-14 * dt); this.light.intensity = this.flash < .1 ? 0 : this.flash; this.smoke_.update(dt); this.fire_.update(dt, this.glows); this.glows.length = 0; if (this.shadowMesh.count) this.shadowMesh.instanceMatrix.needsUpdate = true; this.shakeAmt *= Math.exp(-3.2 * dt);
  }
  setHeight(h, fov) { const v = h / (2 * Math.tan(fov * Math.PI / 360)); this.smoke_.mat.uniforms.h.value = this.fire_.mat.uniforms.h.value = v; }
}
const Q2 = new THREE.Quaternion();
