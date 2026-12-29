// Vehicle catalogue, procedural bodies, arcade handling, damage and pooling.
import * as THREE from 'three';
import { merge } from './world.js';
const cars = {
  // top m/s, accel m/s^2, grip lateral, drive F/R/A, box dimensions, silhouette
  pip: { name: 'PIP', len: 3.7, wid: 1.65, hgt: 1.45, mass: 900, top: 31, accel: 9, grip: 8.5, turn: 2.5, drive: 'F', hp: 90, w: 3, shape: [.62, .95, .22, .34, .8, .98], col: [0xa85a3a, 0xc7b58c, 0x4c7a78, 0x7d8b52] },
  marlow: { name: 'MARLOW', len: 4.7, wid: 1.85, hgt: 1.42, mass: 1300, top: 35, accel: 9, grip: 7.5, turn: 2.2, drive: 'R', hp: 110, w: 4, shape: [.62, .88, .27, .4, .72, .86], col: [0x4a5d63, 0x7a3c34, 0x9a937f, 0x2f3438, 0x64704f] },
  hatchet: { name: 'HATCHET', len: 4.8, wid: 1.9, hgt: 1.28, mass: 1350, top: 45, accel: 14, grip: 5.6, turn: 2.35, drive: 'R', hp: 115, w: 1.4, shape: [.6, .8, .4, .52, .76, .94], col: [0xc07a2c, 0x23282b, 0x7f2f2a, 0x2f6f6b] },
  sable: { name: 'SABLE GT', len: 4.3, wid: 1.9, hgt: 1.15, mass: 1100, top: 54, accel: 18, grip: 9.5, turn: 2.6, drive: 'A', hp: 95, w: .7, shape: [.45, .72, .28, .46, .66, .92], col: [0xd0b04a, 0xb5482e, 0x3f8a86] },
  taxi: { name: 'CAB', len: 4.8, wid: 1.9, hgt: 1.5, mass: 1400, top: 36, accel: 10, grip: 7.8, turn: 2.2, drive: 'R', hp: 120, w: 2, shape: [.64, .9, .26, .38, .74, .86], col: [0x3f9a8c], sign: 1 },
  boxvan: { name: 'BOXVAN', len: 5.3, wid: 2.05, hgt: 2.4, mass: 2300, top: 28, accel: 6.5, grip: 6.4, turn: 1.8, drive: 'R', hp: 170, w: 1.6, shape: [.95, 1.1, .1, .2, .99, 1], col: [0xb9b19c, 0x5f7a70, 0x9b6a46] },
  hauler: { name: 'HAULER', len: 7.6, wid: 2.4, hgt: 3.1, mass: 5200, top: 25, accel: 5, grip: 5.8, turn: 1.4, drive: 'R', hp: 260, w: .8, shape: [1.1, 1.2, .02, .06, .99, 1], col: [0x8d5b38, 0x55636a] },
  patrol: { name: 'PATROL', len: 4.9, wid: 1.92, hgt: 1.45, mass: 1500, top: 43, accel: 13.5, grip: 8.4, turn: 2.35, drive: 'R', hp: 150, w: 0, shape: [.63, .88, .27, .4, .73, .86], col: [0xcfc5a8], bar: 1, band: 0x25443f },
  bulwark: { name: 'BULWARK', len: 6.2, wid: 2.3, hgt: 2.75, mass: 4200, top: 37, accel: 10, grip: 7, turn: 1.8, drive: 'A', hp: 330, w: 0, shape: [1.05, 1.25, .08, .18, .99, 1], col: [0x2b3734], bar: 1, band: 0x9a8a4c },
  onyx: { name: 'ONYX', len: 4.95, wid: 1.92, hgt: 1.38, mass: 1650, top: 49, accel: 16.5, grip: 9, turn: 2.4, drive: 'A', hp: 190, w: 0, shape: [.62, .86, .28, .42, .72, .88], col: [0x1c1619], bar: 2 },
  mule: { name: 'MULETRAIN', len: 7.8, wid: 2.5, hgt: 3, mass: 6000, top: 35, accel: 8.5, grip: 7, turn: 1.6, drive: 'A', hp: 480, w: 0, shape: [1.2, 1.3, .03, .08, .99, 1], col: [0x666142] },
  mastodon: { name: 'MASTODON', len: 7, wid: 3.4, hgt: 2.6, mass: 40000, top: 20, accel: 7, grip: 14, turn: 1.3, drive: 'A', hp: 2600, w: 0, tank: 1, shape: [1.1, 1.2, .1, .2, .9, .98], col: [0x6b6746] },
};
export const SPECS = cars;
const tint = (g, hex) => { const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const box = (w, h, d, x, y, z, hex) => tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex);
/** Side silhouette (z,y points) extruded across the width with a tapered top. */
function slab(pts, wid, topIn, hex, y0, y1) {
  const s = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1]))), g = new THREE.ExtrudeGeometry(s, { depth: wid, bevelEnabled: false, steps: 1 }).translate(0, 0, -wid / 2).rotateY(-Math.PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const t = Math.max(0, Math.min(1, (p.getY(i) - y0) / (y1 - y0))); p.setX(i, p.getX(i) * (1 - topIn * t)); } g.computeVertexNormals(); return tint(g, hex);
}
function bodyGeo(s) {
  const L = s.len, h = L / 2, y0 = .32, [nose, belt, ws, ws2, rw, tail] = s.shape, z = t => h - t * L; // t: 0 front .. 1 back
  if (s.tank) return { paint: merge([box(2.2, .9, 6.4, 0, 1.15, 0, 0xffffff), slab([[2.9, 1.5], [2.2, .8], [-3.2, .8], [-3.3, 1.6]], 3.3, .06, 0xe8e8e8, .8, 1.7)]), trim: merge([box(.75, 1.1, 6.8, 1.35, .6, 0, 0x2c2a22), box(.75, 1.1, 6.8, -1.35, .6, 0, 0x2c2a22)]), turret: merge([slab([[1.5, 1.75], [1.1, 2.5], [-1.5, 2.5], [-1.8, 1.75]], 2.4, .2, 0xffffff, 1.7, 2.5), tint(new THREE.CylinderGeometry(.13, .16, 4, 8).rotateX(Math.PI / 2).translate(0, 2.1, 3.2), 0xcccccc)]) };
  const boxy = s.hgt > 2, W = s.wid;
  const low = slab([[h, y0], [h, nose], [z(ws), belt], [z(tail), belt], [-h, belt - .06], [-h, y0]], W, .04, 0xffffff, .5, belt);
  const cab = slab([[z(ws), belt], [z(ws2), s.hgt], [z(rw), s.hgt], [z(tail), belt]], W * .96, boxy ? .03 : .2, 0xffffff, belt, s.hgt);
  const paint = [boxy ? cab : slab([[z(ws2) + .02, s.hgt - .05], [z(ws2) - .05, s.hgt + .015], [z(rw) + .05, s.hgt + .015], [z(rw) - .02, s.hgt - .05]], W * .8, .04, 0xffffff, s.hgt - .05, s.hgt), low];
  const g = 0x182024, trim = [box(W * .98, .22, L * .98, 0, .33, 0, 0x1d1d1d), box(W * .3, .13, .05, -W * .32, nose * .82, h, 0xfff0c4), box(W * .3, .13, .05, W * .32, nose * .82, h, 0xfff0c4), box(W * .3, .11, .05, -W * .32, belt - .22, -h, 0x9c1f16), box(W * .3, .11, .05, W * .32, belt - .22, -h, 0x9c1f16), box(W * 1.01, .14, .16, 0, .42, h, 0x6d6e6c), box(W * 1.01, .14, .16, 0, .42, -h, 0x6d6e6c), box(W * .34, .14, .04, 0, nose * .82, h + .01, 0x2b2c2c)];
  if (boxy) { const y = belt + (s.hgt - belt) * .45; trim.push(slab([[z(ws) + .03, belt + .08], [z(ws2) + .03, s.hgt * .82], [z(ws2) - .1, s.hgt * .82], [z(ws) - .1, belt + .08]], W * .86, .02, g, belt, s.hgt), box(W + .01, (s.hgt - belt) * .42, .85, 0, y, z(ws2) - .55, g)); if (L > 6) trim.push(box(W + .02, .1, L * .7, 0, belt + .1, -L * .13, 0x3a352d)); }
  else { trim.push(tint(cab, g)); for (const t of [(ws2 + rw) / 2]) for (const x of [-1, 1]) trim.push(box(.05, s.hgt - belt, .09, x * W * .44, (s.hgt + belt) / 2, z(t), 0x3a3b3a)); }
  if (s.band) trim.push(box(W + .015, .2, L * .8, 0, belt - .24, 0, s.band)); if (s.sign) trim.push(box(.6, .2, .3, 0, s.hgt + .1, z((ws2 + rw) / 2), 0xffd98a));
  return { paint: merge(paint), trim: merge(trim) };
}
let wheelGeo, wheelMat, trimMat, scorch, lightMats;
const paints = new Map(), geos = new Map(), paintMat = hex => paints.get(hex) ?? paints.set(hex, new THREE.MeshPhongMaterial({ color: hex, vertexColors: true, shininess: 35, specular: 0x333333, side: THREE.DoubleSide })).get(hex);
const V = new THREE.Vector3(), N = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), E = new THREE.Euler();

export class Vehicle {
  constructor(G, type) {
    this.G = G; this.type = type; this.spec = cars[type]; const s = this.spec; this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.input = { throttle: 0, steer: 0, brake: 0, hand: false };
    if (!wheelGeo) { wheelGeo = merge([tint(new THREE.CylinderGeometry(.34, .34, .24, 12).rotateZ(Math.PI / 2), 0x1b1b1b), tint(new THREE.CylinderGeometry(.19, .19, .26, 8).rotateZ(Math.PI / 2), 0x9c9a92)]); wheelMat = new THREE.MeshLambertMaterial({ vertexColors: true }); trimMat = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 60, specular: 0x445055, side: THREE.DoubleSide }); scorch = new THREE.MeshLambertMaterial({ color: 0x17130f, side: THREE.DoubleSide }); lightMats = [0xff6a1f, 0x35c9b8].map(c => new THREE.MeshBasicMaterial({ color: c })); }
    if (!geos.has(type)) geos.set(type, bodyGeo(s)); const g = geos.get(type);
    this.mesh = new THREE.Group(); this.body = new THREE.Group(); this.mesh.add(this.body); this.paint = new THREE.Mesh(g.paint, paintMat(s.col[0])); this.trim = new THREE.Mesh(g.trim, trimMat); this.body.add(this.paint, this.trim);
    if (g.turret) { this.turret = new THREE.Mesh(g.turret, this.paint.material); this.body.add(this.turret); }
    this.wheels = []; if (!s.tank) for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { const w = new THREE.Mesh(wheelGeo, wheelMat), k = s.hgt > 2 ? 1.25 : 1; w.scale.setScalar(k); w.position.set(x * (s.wid / 2 - .1), .34 * k, z * s.len * .31); w.rotation.order = 'YXZ'; this.mesh.add(w); this.wheels.push(w); }
    this.door = new THREE.Mesh(new THREE.BoxGeometry(.06, .6, 1.1).translate(0, 0, -.55), this.paint.material); this.door.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(72).fill(1), 3)); this.door.position.set(s.wid / 2, .72, s.len * .12); this.door.visible = false; this.body.add(this.door);
    if (s.bar) { this.bars = [-1, 1].map((x, i) => { const b = new THREE.Mesh(new THREE.BoxGeometry(s.bar === 2 ? .2 : .5, .13, .22), lightMats[i]); b.position.set(x * (s.bar === 2 ? .3 : .3), s.bar === 2 ? s.shape[1] + .05 : s.hgt + .08, s.bar === 2 ? s.len * .2 : 0); this.body.add(b); return b; }); }
    G.scene.add(this.mesh);
  }
  reset(x, y, z, yaw, color) {
    this.pos.set(x, y, z); this.vel.set(0, 0, 0); this.yaw = yaw; this.yawRate = 0; this.vy = 0; this.hp = this.maxHp = this.spec.hp * 8; this.wreck = false; this.burnT = 0; this.driver = null; this.occupants = 0; this.ai = null; this.siren = false; this.crushed = false; this.alarm = 0; this.hornT = 0; this.popped = false; this.locked = Math.random() < .2; this.age = 0; this.pitch = this.roll = this.susp = this.suspV = 0; this.mission = false; this.owned = false; this.spin = 0; this.steer = 0; this.air = false; this.turretYaw = 0; this.skid = 0;
    this.setColor(color ?? this.spec.col[Math.random() * this.spec.col.length | 0]); this.trim.material = trimMat; this.mesh.visible = true; this.active = true; this.body.scale.set(1, 1, 1); this.door.visible = false; this.door.rotation.y = 0; for (const w of this.wheels) w.visible = true; Object.assign(this.input, { throttle: 0, steer: 0, brake: 0, hand: false }); this.up = new THREE.Vector3(0, 1, 0); this.sync(0); return this;
  }
  setColor(c) { this.color = c; this.paint.material = this.door.material = paintMat(c); if (this.turret) this.turret.material = this.paint.material; }
  get fx() { return Math.sin(this.yaw); } get fz() { return Math.cos(this.yaw); }
  get forward() { return this.vel.x * this.fx + this.vel.z * this.fz; } get speed() { return Math.hypot(this.vel.x, this.vel.z); }
  doorPos(out = new THREE.Vector3()) { const s = this.spec.wid / 2 + .55; return out.set(this.pos.x + this.fz * s + this.fx * .3, this.pos.y, this.pos.z - this.fx * s + this.fz * .3); } // driver's (left) side

  update(dt, near) {
    const s = this.spec, I = this.input, G = this.G, w = G.world; this.age += dt; const fx = this.fx, fz = this.fz, rx = -fz, rz = fx; let vf = this.vel.x * fx + this.vel.z * fz, vr = this.vel.x * rx + this.vel.z * rz;
    const power = this.wreck ? 0 : this.hp < 250 ? .65 : 1, tyres = this.popped ? .5 : 1;
    if (!this.air) {
      const t = this.wreck ? 0 : I.throttle, spd = Math.abs(vf);
      if (t > 0) vf += s.accel * power * tyres * t * Math.max(0, 1 - (vf / (s.top * tyres)) ** 2) * (vf < 0 ? 2 : 1) * (vf < 8 ? .75 + vf / 32 : 1) * dt;
      else if (t < 0) vf += (vf > .8 ? -s.accel * 1.9 : -s.accel * .6 * Math.max(0, 1 + vf / 11)) * -t * dt;
      const drag = (I.brake ? 22 * I.brake : 0) + (I.hand ? 6.5 : 0) + (Math.abs(t) < .05 ? 2.4 : .15) + (this.wreck ? 6 : 0); vf -= Math.sign(vf) * Math.min(Math.abs(vf), drag * dt);
      this.steer += (I.steer - this.steer) * Math.min(1, dt * 7);
      // drive layout: rear wheels step out under power, front wheels push wide, AWD stays neutral
      const load = Math.max(0, t) * Math.abs(this.steer), over = s.drive === 'R' ? load * .35 : 0, under = s.drive === 'F' ? load * .22 : 0;
      let grip = s.grip * (1 - over) * tyres * (1 - w.wet * .3); if (I.hand) grip = 1.5; vr *= Math.exp(-grip * dt);
      const turn = s.tank && !this.wreck ? this.steer * s.turn : this.steer * s.turn * Math.min(1, spd / 6) / (1 + spd * .022) * (vf < 0 ? -1 : 1) * (1 - under) * (I.hand && spd > 7 ? 1.55 : 1);
      this.yawRate += (-turn - this.yawRate) * Math.min(1, dt * (I.hand ? 4 : 9)); if (this.popped) this.yawRate += Math.sin(this.age * 9) * dt * spd * .05;
      this.skid = Math.abs(vr) > 3.2 || (I.hand && spd > 6) ? 1 : 0; if (near && this.skid) { G.fx.tyre(this); if (this.driver === G.player) G.audio.skid = Math.min(1, (Math.abs(vr) + 2) / 8); }
    }
    this.yaw += this.yawRate * dt; const nx = Math.sin(this.yaw), nz = Math.cos(this.yaw); if (!this.air) { this.vel.x = nx * vf - nz * vr; this.vel.z = nz * vf + nx * vr; }
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
    // --- ground: centre for everyone, four wheels when close to the camera
    const p = this.pos; const lift = 1.1 + Math.min(1.4, this.speed * dt * .7); let gy = w.ground(p.x, p.z, p.y + lift); N.fromArray(w.collider.gn);
    if (near) { const a = s.len * .33, b = s.wid * .4, H = (u, v) => { const g = w.ground(p.x + nx * u - nz * v, p.z + nz * u + nx * v, p.y + lift + .1); return g < p.y - 1.5 ? p.y - (this.air ? 0 : .6) : g; }, f1 = H(a, b), f2 = H(a, -b), r1 = H(-a, b), r2 = H(-a, -b); if (gy > -1e5) { gy = Math.max(gy, (f1 + f2 + r1 + r2) / 4 - .02); const pt = Math.atan2(f1 + f2 - r1 - r2, 4 * a), rl = Math.atan2(f1 + r1 - f2 - r2, 4 * b); N.set(-Math.sin(pt) * nx + Math.sin(rl) * nz, 1, -Math.sin(pt) * nz - Math.sin(rl) * nx).normalize(); } }
    if (this.air || p.y > gy + .35 || (this.vy > 2 && p.y + this.vy * dt > gy + .1)) { // ballistic: over a crest, off a ledge, or blown upwards
      this.air = true; this.vy -= 20 * dt; p.y += this.vy * dt;
      if (p.y <= gy) { // any surface that reaches the wheels catches the car, even while it is still rising
        const drop = -this.vy; p.y = gy; this.air = false; this.vy = 0;
        if (drop > 5) { this.suspV = -drop * .5; if (near) G.audio.at('thud', p, .7); if (drop > 13) this.damage((drop - 13) * 40); }
      }
    } else { const old = p.y; p.y += (gy - p.y) * Math.min(1, dt * 18); if (p.y < gy - .2) p.y = gy - .2; this.vy = vf < 9 ? 0 : Math.max(-9, Math.min(10, (p.y - old) / Math.max(dt, .004))); }
    if (!this.air) this.up.lerp(N, Math.min(1, dt * 10)).normalize();
    // --- walls
    const y = p.y + .85, R = s.wid * .52; for (const o of near || (G.tick + (this.id | 0)) % 2 === 0 ? [s.len * .3, -s.len * .3] : []) { V.set(p.x + nx * o, 0, p.z + nz * o); const x0 = V.x, z0 = V.z; if (w.collider.push(V, y, R) > .001) { const [hx, hz] = w.collider.pn, into = -(this.vel.x * hx + this.vel.z * hz); p.x += V.x - x0; p.z += V.z - z0; if (into > 0) { this.vel.x += hx * into * 1.25; this.vel.z += hz * into * 1.25; this.yawRate += (nx * hz - nz * hx) * -Math.sign(o) * Math.min(1.6, into * .1); if (into > 4) this.impact(into, V.x - hx * R, y, V.z - hz * R); } } }
    // --- street furniture
    if (this.speed > 1.5) for (const q of w.propsNear(p.x, p.z, s.len * .6)) { const dx = q.x - p.x, dz = q.z - p.z, a = dx * nx + dz * nz, b = dx * -nz + dz * nx; if (Math.abs(a) < s.len / 2 + .25 && Math.abs(b) < s.wid / 2 + .25 && Math.abs(q.y - p.y) < 2) { if (this.speed > 4 || s.tank) { const k = this.speed; w.breakProp(q, [this.vel.x / k, this.vel.z / k]); if (!s.tank) { this.vel.multiplyScalar(.88); this.impact(4.5, q.x, y, q.z, true); } } else this.vel.multiplyScalar(-.2); } }
    // --- suspension and body lean
    const ax = (vf - (this.lastVf ?? vf)) / Math.max(dt, .004); this.lastVf = vf; this.suspV += (-this.susp * 130 - this.suspV * 9) * dt; this.susp = Math.max(-.2, Math.min(.12, this.susp + this.suspV * dt)); if (near && !this.air && this.speed > 5) this.suspV += (Math.random() - .5) * this.speed * .02;
    this.pitch += (Math.max(-.07, Math.min(.07, -ax * .0045)) - this.pitch) * Math.min(1, dt * 6); this.roll += (Math.max(-.1, Math.min(.1, -this.yawRate * vf * .0042)) - this.roll) * Math.min(1, dt * 6); this.spin += vf * dt / .34;
    if (w.drowning(p) && !this.sunk) { this.sunk = true; G.fx.splash(p.x, w.waterY, p.z, 2); G.audio.at('splash', p); this.wreck = true; if (this.driver === G.player) { G.player.exitNow(); G.player.hp = 0; G.player.die(null, 'drown'); } } if (this.sunk) { this.vel.multiplyScalar(.95); if (p.y < w.waterY - 12) this.active = false; }
    this.hornT -= dt; if (this.alarm > 0) { this.alarm -= dt; if (Math.floor(this.alarm * 2) !== Math.floor((this.alarm + dt) * 2)) G.audio.at('alarm', p, .5); }
    this.health(dt, near); this.sync(dt);
  }
  /** White smoke, black smoke, fire, explosion. */
  health(dt, near) {
    if (this.sunk) return; const G = this.G, r = this.hp / this.maxHp, o = this.spec.len * .38, x = this.pos.x + this.fx * o, y = this.pos.y + this.spec.shape[1], z = this.pos.z + this.fz * o;
    if (this.wreck) { if (this.burnT > 0) { this.burnT -= dt; if (near) { G.fx.fire(this.pos.x, this.pos.y + .8, this.pos.z, .8); G.fx.smoke(this.pos.x, this.pos.y + 1.6, this.pos.z, 0x15130f, 1.6); } } return; }
    if (r < .5 && near) G.fx.smoke(x, y, z, r < .28 ? 0x1f1c19 : 0xd4d4cc, r < .28 ? 1 : .7);
    if (r < .13) { if (!this.burnT) this.burnT = .01; this.burnT += dt; if (near) G.fx.fire(x, y, z, .7); if (this.burnT > 4.5) this.explode(this.lastBy); }
  }
  damage(n, by) { if (this.wreck) return; if (by) this.lastBy = by; this.hp -= n; if (this.hp <= 0) { this.hp = Math.min(this.hp, 1); if (this.hp < -this.maxHp * .25) this.explode(by); } }
  impact(v, x, y, z, soft) { const G = this.G; this.damage(Math.max(0, v - 4) ** 1.5 * (this.spec.tank ? 1 : 7) * (this.driver === G.player ? .8 : 1)); const d = G.camera.position.distanceTo(this.pos); if (d < 90 && (this.crashT || 0) < G.clockTotal) { this.crashT = G.clockTotal + .25; G.audio.at(v > 10 ? 'crash' : 'thud', this.pos, Math.min(1, v / 16)); G.fx.sparks(x, y, z, soft ? 4 : 8); } if (this.driver === G.player && v > 7) { G.shake(Math.min(.6, v * .025)); if (v > 22) G.player.hurt((v - 22) * 1.1, null, 'crash'); } if (this.locked && !this.driver && v > 5) this.alarm = 9; }
  explode(by) { if (this.wreck) return; this.wreck = true; this.hp = 0; this.burnT = 11; this.siren = false; const G = this.G; this.paint.material = this.trim.material = this.door.material = scorch; if (this.turret) this.turret.material = scorch; this.vy = 7; this.pos.y += .4; this.air = true; this.yawRate += (Math.random() - .5) * 3; const had = this.driver; this.driver = null; if (had === G.player) { G.player.exitNow(); G.player.hurt(500, by, 'blast'); } this.ai = null; G.weapons.explosion(this.pos.x, this.pos.y + .6, this.pos.z, 6.5, 130, by, this); G.missions?.onWreck(this, by); if (by === G.player) { G.police.crime(this.spec.bar || this.spec.tank ? 60 : 25, this.pos); G.stats.wrecks++; } }
  sync(dt) {
    if (this.crushed) this.body.scale.y += (.35 - this.body.scale.y) * .2;
    this.mesh.position.copy(this.pos); Q1.setFromUnitVectors(UP, this.up); this.mesh.quaternion.copy(Q1).multiply(Q2.setFromAxisAngle(UP, this.yaw)); this.body.rotation.set(this.pitch, 0, this.roll); this.body.position.y = this.susp;
    this.wheels.forEach((w, i) => { w.rotation.x = this.spin; w.rotation.y = i < 2 ? -this.steer * .5 : 0; });
    if (this.bars) { const t = this.G.clockTotal * 5 % 2 < 1; this.bars[0].scale.y = !this.siren || t ? 1 : .4; this.bars[1].scale.y = !this.siren || !t ? 1 : .4; if (this.siren && this.G.world.night > .1) this.G.fx.glow(this.pos.x + this.fz * (t ? .4 : -.4), this.pos.y + this.spec.hgt + .2, this.pos.z, t ? 0xff6a1f : 0x35c9b8, 2.4); }
    if (this.turret) this.turret.rotation.y = this.turretYaw;
  }
  horn() { if (this.hornT <= 0) { this.hornT = .8 + Math.random(); this.G.audio.at('horn', this.pos, .5); } }
}

export class VehicleManager {
  constructor(G) { this.G = G; this.list = []; this.pool = []; this.n = 1; }
  spawn(type, x, y, z, yaw, color) { let i = this.pool.findIndex(v => v.type === type), v; if (i >= 0) v = this.pool.splice(i, 1)[0]; else { v = new Vehicle(this.G, type); v.id = this.n++; } v.sunk = false; v.reset(x, y, z, yaw, color); this.list.push(v); return v; }
  release(v) { const i = this.list.indexOf(v); if (i < 0) return; this.list.splice(i, 1); v.mesh.visible = false; v.active = false; v.ai = null; if (this.pool.length < 24) this.pool.push(v); else this.G.scene.remove(v.mesh); }
  randomType() { const k = Object.keys(cars).filter(c => cars[c].w); let t = k.reduce((a, c) => a + cars[c].w, 0) * Math.random(); for (const c of k) if ((t -= cars[c].w) < 0) return c; return 'marlow'; }
  nearest(p, r, fn = () => true) { let b = null, d = r; for (const v of this.list) { const q = v.pos.distanceTo(p) - v.spec.len * .3; if (q < d && !v.sunk && fn(v)) { d = q; b = v; } } return b; }
  update(dt) {
    const G = this.G, P = G.player.pos;
    for (const v of [...this.list]) { v.update(dt, v.pos.distanceToSquared(P) < 3600); if (!v.active) this.release(v); }
    const L = this.list; for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) this.pair(L[i], L[j]);
    for (const v of L) this.people(v);
  }
  /** Two circles per car, impulse split by mass. */
  pair(a, b) {
    const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z; if (dx * dx + dz * dz > 80 || Math.abs(a.pos.y - b.pos.y) > 2.4) return;
    for (const s of [1, -1]) for (const t of [1, -1]) { const ax = a.pos.x + a.fx * a.spec.len * .27 * s, az = a.pos.z + a.fz * a.spec.len * .27 * s, bx = b.pos.x + b.fx * b.spec.len * .27 * t, bz = b.pos.z + b.fz * b.spec.len * .27 * t; let nx = bx - ax, nz = bz - az; const d = Math.hypot(nx, nz) || .01, R = (a.spec.wid + b.spec.wid) * .54; if (d >= R) continue; nx /= d; nz /= d;
      const ma = a.spec.mass, mb = b.spec.mass, k = mb / (ma + mb), o = R - d; a.pos.x -= nx * o * k; a.pos.z -= nz * o * k; b.pos.x += nx * o * (1 - k); b.pos.z += nz * o * (1 - k); const rv = (a.vel.x - b.vel.x) * nx + (a.vel.z - b.vel.z) * nz; if (rv <= 0) continue; const j = rv * 1.2; a.vel.x -= nx * j * k; a.vel.z -= nz * j * k; b.vel.x += nx * j * (1 - k); b.vel.z += nz * j * (1 - k); b.yawRate += (b.fx * nz - b.fz * nx) * -t * rv * .06 * (1 - k); a.yawRate -= (a.fx * nz - a.fz * nx) * -s * rv * .06 * k;
      if (rv > 3) { const mx = (ax + bx) / 2, mz = (az + bz) / 2, y = a.pos.y + .8, by = a.driver === this.G.player ? this.G.player : null; if (by) b.lastBy = by; a.impact(rv * k * 1.6 + 1, mx, y, mz); b.impact(rv * (1 - k) * 1.6 + 1, mx, y, mz); if (a.spec.tank && !b.spec.tank && !b.wreck) { b.crushed = true; b.explode(a.driver === this.G.player ? this.G.player : null); } else if (b.spec.tank && !a.spec.tank && !a.wreck) { a.crushed = true; a.explode(b.driver === this.G.player ? this.G.player : null); } if (by && rv > 5) { b.ai?.panic?.(); if (b.siren) this.G.police.crime(14, a.pos); } if (b.driver === this.G.player && a.siren === false && rv > 5) a.ai?.panic?.(); } }
  }
  people(v) { if (v.speed < 1.2) return; const G = this.G, s = v.spec; for (const h of G.humans) { if (h.vehicle || h.dead || h.rope || Math.abs(h.pos.y - v.pos.y) > 1.8) continue; const dx = h.pos.x - v.pos.x, dz = h.pos.z - v.pos.z; if (dx * dx + dz * dz > 30) continue; const a = dx * v.fx + dz * v.fz, b = -dx * v.fz + dz * v.fx; if (Math.abs(a) > s.len / 2 + .3 || Math.abs(b) > s.wid / 2 + .3) continue; if (v.speed < 3.5) { h.pos.x += -v.fz * Math.sign(b) * .08; h.pos.z += v.fx * Math.sign(b) * .08; continue; } if (h.downT > 1.2) continue;
    h.knock(v.vel.x * .8, v.vel.z * .8, 2 + v.speed * .16); G.audio.at('thud', h.pos, .8); h.hurt((v.speed - 3) * (s.tank ? 40 : 7), v.driver, 'car'); if (v.driver === G.player && h !== G.player) G.police.crime(h.kind === 'cop' ? 35 : 12, h.pos); } }
}
