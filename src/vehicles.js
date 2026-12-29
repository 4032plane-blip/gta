// Arcade vehicle physics, procedural bodies, damage states, collisions, and the AI driving helper shared by traffic and police.
import * as THREE from 'three';
import { CFG } from './config.js';
import { lampLit } from './lights.js';
import { wrap } from './characters.js';
import { fly } from './plane.js';
// Shapes, wheel positions, seats and hinges come from assets/vehicles.json (tools/build-vehicles.py). Handling lives here:
// mass kg, max m/s, acc m/s^2, drive f|r, grip = lateral bite, hp, w = how common it is in traffic
export const TYPES = {
  corvid: { name: 'Corvid', cls: 'sedan', mass: 1500, max: 39, acc: 9, drive: 'f', grip: 8.5, hp: 1000, w: 5 },
  marrow: { name: 'Marrow GT', cls: 'sport', mass: 1250, max: 56, acc: 15.5, drive: 'r', grip: 10, hp: 900, w: .9 },
  stiletto: { name: 'Stiletto', cls: 'sport', mass: 1200, max: 52, acc: 14, drive: 'r', grip: 9.8, hp: 850, w: 1.1 },
  veloce: { name: 'Veloce', cls: 'sport', mass: 1250, max: 54, acc: 14.8, drive: 'r', grip: 9.8, hp: 880, w: .9 },
  bullhorn: { name: 'Bullhorn', cls: 'muscle', mass: 1600, max: 47, acc: 12.5, drive: 'r', grip: 6.8, hp: 1050, w: 2.2 },
  dray: { name: 'Dray', cls: 'suv', mass: 2300, max: 38, acc: 8.8, drive: 'r', grip: 7.8, hp: 1400, w: 2.4 },
  paddock: { name: 'Paddock', cls: 'pickup', mass: 1800, max: 37, acc: 8.6, drive: 'r', grip: 7.6, hp: 1250, w: 2.6 },
  hackney: { name: 'Hackney Cab', cls: 'sedan', mass: 1550, max: 39, acc: 9.5, drive: 'r', grip: 8.2, hp: 1050, w: 2.2, color: '#94691f' },
  hackvan: { name: 'Hackney Shuttle', cls: 'van', mass: 2000, max: 35, acc: 7.8, drive: 'f', grip: 7.8, hp: 1200, w: 1.6, color: '#94691f' },
  medic: { name: 'Ambulance', cls: 'van', mass: 3200, max: 38, acc: 8, drive: 'r', grip: 7.6, hp: 1800, w: .35, color: '#e9e6df', siren: true, bar: [2.95, 1.6] },
  ladder: { name: 'Fire Engine', cls: 'truck', mass: 9000, max: 33, acc: 6.5, drive: 'r', grip: 7.6, hp: 3600, w: .3, color: '#b01a16', siren: true, bar: [3.05, 3] },
  wasp: { name: 'Wasp 600', cls: 'bike', mass: 320, max: 58, acc: 17, drive: 'r', grip: 11, hp: 500, w: 1.1 },
  patrol: { name: 'Patrol Cruiser', cls: 'sedan', mass: 1700, max: 46, acc: 12, drive: 'r', grip: 9.5, hp: 1250, color: '#dfe3e6', siren: true, bar: [1.68, -.1] },
  tacvan: { name: 'Tactical Van', cls: 'van', mass: 4200, max: 40, acc: 9, drive: 'r', grip: 8.5, hp: 2600, color: '#e3e7ea', siren: true, bar: [2.7, 1.2] },
  bureau: { name: 'Bureau Sedan', cls: 'sedan', mass: 1800, max: 54, acc: 15, drive: 'r', grip: 10.5, hp: 1500, color: '#0b0c0f', siren: true, bar: [1.05, 1.1] },
  troop: { name: 'Troop Truck', cls: 'truck', mass: 9000, max: 36, acc: 8, drive: 'r', grip: 8, hp: 3600, color: '#ffffff' },
  plane: { name: 'Gannet 4', cls: 'plane', mass: 1100, max: 58, acc: 10.5, drive: 'r', grip: 9, hp: 900, color: '#ffffff' },
  tank: { name: 'Mastiff', cls: 'tank', mass: 40000, max: 19, acc: 6.5, drive: 'r', grip: 12, hp: 9000, color: '#ffffff' },
};
// Civilian paint: muted, slightly dirty early-2000s colours. Daylight brightens them about 1.5x, so they are picked dark; common colours are listed twice.
export const PAINT = ['#75787a', '#75787a', '#4a4d50', '#4a4d50', '#191a1c', '#191a1c', '#a09d94', '#a09d94', '#4b1f1e', '#4b1f1e', '#5c2a24', '#2a3747', '#2a3747', '#3f5160', '#2b3a30', '#4a4e38', '#4a3a2b', '#6b5b45', '#857a62', '#37474a', '#6a4529', '#3a303a'];

// ------------------------------------------------------------------ models
const models = new Map(), mats = new Map(), uTex = { value: null }; let huskMat, wheelGeo = {}; export let HELI = null;
/** Lambert + texture-array lookup. Vertices flagged as paintwork (aData.w) take the car's colour, so every car shares one shader. */
function carMaterial(color, glass) {
  const m = new THREE.MeshLambertMaterial(glass ? { transparent: true, opacity: .5, side: THREE.DoubleSide, depthWrite: false } : {}), paint = { value: new THREE.Color(color) };
  m.onBeforeCompile = s => {
    s.uniforms.uTex = uTex; s.uniforms.uPaint = paint; s.vertexShader = 'attribute vec2 aUv; attribute vec4 aData; attribute float aLayer; varying vec3 vU; varying vec4 vD;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vU = vec3(aUv, aLayer); vD = aData;');
    s.fragmentShader = 'uniform mediump sampler2DArray uTex; uniform vec3 uPaint; varying vec3 vU; varying vec4 vD;\n' + s.fragmentShader.replace('#include <map_fragment>', 'vec4 tx = texture(uTex, vec3(vU.xy, floor(vU.z + .5))); if (tx.a < .5) discard; vec3 vc = vD.rgb; diffuseColor.rgb *= tx.rgb * vc * vc * mix(vec3(1.), uPaint, step(.3, vD.w));').replace('#include <opaque_fragment>', glass ? 'outgoingLight += vec3(.05, .06, .07);\n#include <opaque_fragment>' : '#include <opaque_fragment>');
  }; m.customProgramCacheKey = () => 'car' + !!glass; return glass ? m : lampLit(m);
}
export async function loadVehicles(base) {
  const get = f => fetch(base + f).then(r => { if (!r.ok) throw new Error(f + ' ' + r.status); return r; }), img = new Image(); img.src = base + 'vehicles.webp';
  const [j, bin] = await Promise.all([get('vehicles.json').then(r => r.json()), get('vehicles.bin').then(r => r.arrayBuffer()), img.decode()]);
  const S = CFG.LOW ? 128 : 256, c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }), px = new Uint8Array(S * S * 4 * j.layers); c.width = c.height = S;
  for (let i = 0; i < j.layers; i++) { x.clearRect(0, 0, S, S); x.drawImage(img, i % j.cols * j.cell, Math.floor(i / j.cols) * j.cell, j.cell, j.cell, 0, 0, S, S); px.set(x.getImageData(0, 0, S, S).data, i * S * S * 4); }
  const t = new THREE.DataArrayTexture(px, S, S, j.layers); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; uTex.value = t; c.width = 0;
  const geo = d => { if (!d) return null; const [o, n, k] = d, g = new THREE.BufferGeometry(), p4 = new Int16Array(bin, o, n * 4), p = new Float32Array(n * 3), l = new Uint8Array(n); for (let i = 0; i < n; i++) { p[i * 3] = p4[i * 4] / 1000; p[i * 3 + 1] = p4[i * 4 + 1] / 1000; p[i * 3 + 2] = p4[i * 4 + 2] / 1000; l[i] = p4[i * 4 + 3]; }
    const uv = new Float32Array(n * 2), q = new Int16Array(bin, o + n * 12, n * 2); for (let i = 0; i < n * 2; i++) uv[i] = q[i] / 1024;
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(bin, o + n * 8, n * 4), 4, true)); g.setAttribute('aUv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('aData', new THREE.BufferAttribute(new Uint8Array(bin, o + n * 16, n * 4), 4, true)); g.setAttribute('aLayer', new THREE.BufferAttribute(l, 1)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(bin, o + n * 20, k), 1)); g.computeBoundingSphere(); return g; };
  // the driver's window is modelled as part of the door: pull out the triangles that share the windscreen's colour
  const window_ = (door, glass) => { if (!door || !glass) return null; const D = door.attributes.aData.array, L = door.attributes.aLayer.array, t = glass.attributes.aData.array[0], keep = [], win = [], ix = door.index.array; for (let i = 0; i < ix.length; i += 3) { const v = ix[i]; (L[v] === 0 && D[v * 4 + 3] === 0 && D[v * 4] === t ? win : keep).push(ix[i], ix[i + 1], ix[i + 2]); } if (!win.length) return null; door.setIndex(keep); const g = door.clone(); g.setIndex(win); return g; };
  for (const k in j.wheels) wheelGeo[k] = geo(j.wheels[k].mesh);
  for (const k in j.types) { const d = j.types[k], m = { ...d, body: geo(d.body), glass: geo(d.glass), door: geo(d.door), turret: geo(d.extra), doorAt: d.hinge, doorZ: d.hinge ? d.hinge[2] : 0, seat: { x: d.seat[0], y: d.seat[1], z: d.seat[2] }, tailMesh: d.tail && geo(d.tail.mesh), top: d.hgt }; if (k === 'heli') { HELI = m; continue; } const T = TYPES[k]; if (!T) continue; T.len = d.len; T.wid = T.cls === 'bike' ? .75 : Math.min(d.wid, 3.4); T.hgt = d.hgt; if (T.cls === 'plane') { T.wid = 2.2; m.turretAt = d.prop; } m.window = window_(m.door, m.glass); models.set(k, m); }
}
export const modelFor = k => models.get(k);
export const paint = c => mats.get(c) || mats.set(c, carMaterial(c)).get(c);
export const glassMat = () => mats.get('glass') || mats.set('glass', carMaterial('#fff', true)).get('glass');
const G = {}, H = {}, V = new THREE.Vector3(), M = new THREE.Matrix4(), M2 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), ONE = new THREE.Vector3(1, 1, 1);
let UID = 1;

export class Vehicle {
  constructor(game, key) {
    this.game = game; this.key = key; this.T = TYPES[key]; const m = this.model = modelFor(key); huskMat ??= lampLit(new THREE.MeshLambertMaterial({ color: 0x1a1512 }));
    this.root = new THREE.Group(); this.body = new THREE.Mesh(m.body); this.detail = m.glass ? new THREE.Mesh(m.glass, glassMat()) : null; this.root.add(this.body); if (this.detail) { this.detail.renderOrder = 2; this.root.add(this.detail); } this.root.rotation.order = 'YXZ';
    if (m.door) { this.door = new THREE.Mesh(m.door); this.door.position.set(...m.doorAt); this.root.add(this.door); if (m.window) { this.pane = new THREE.Mesh(m.window, glassMat()); this.pane.renderOrder = 2; this.door.add(this.pane); } } if (m.turret) { this.turret = new THREE.Mesh(m.turret); if (m.turretAt) this.turret.position.set(...m.turretAt); this.root.add(this.turret); }
    this.pos = this.root.position; this.vel = new THREE.Vector3(); this.reset();
  }
  reset(color) {
    this.id = UID++; this.lean = 0; this.setColor(color || this.T.color || PAINT[Math.floor(Math.random() * PAINT.length)]); this.vel.set(0, 0, 0); this.yaw = this.pitch = this.roll = 0; this.yawV = this.pitchV = this.rollV = 0; this.steer = 0; this.throttle = 0; this.brake = 0; this.hand = false; this.health = this.T.hp; this.burn = 0; this.dead = false; this.driver = null; this.passengers = []; this.ai = null; this.siren = false; this.horn = 0; this.alarm = 0; this.locked = false; this.spin = 0; this.grounded = 4; this.doorOpen = 0; this.doorWant = 0; this.flat = false; this.sleep = 0; this.persist = false; this.deadT = 0; this.lastHit = null; this.lat = 0; this.fwd = 0; this.crushed = 1; if (this.detail) this.detail.visible = true; if (this.pane) this.pane.visible = true; this.root.scale.y = 1; this.air = this.power = this.stickX = this.stickY = this.alt = this.slopeP = this.slopeR = 0; this.root.visible = true; if (this.door) this.door.visible = true; if (this.turret) this.turret.rotation.set(0, 0, 0); return this;
  }
  setColor(c) { this.color = c; const m = paint(c); this.body.material = m; if (this.door) this.door.material = m; if (this.turret) this.turret.material = m; }
  place(x, y, z, yaw) { const g = this.game.world.groundAt(x, y, z, 2.5, 6, G); this.pos.set(x, g ? g.y : y, z); this.yaw = yaw; this.vel.set(0, 0, 0); this.sync(); return this; }
  get speed() { return Math.hypot(this.vel.x, this.vel.z); }
  local(lx, ly, lz, o = new THREE.Vector3()) { return o.set(lx, ly, lz).applyEuler(E.set(-this.pitch, this.yaw, this.roll, 'YXZ')).add(this.pos); }
  /** Where someone stands to open the driver's door; ends exactly on the seat once the climb-in clip has played. */
  doorPoint(o) { const s = this.model.seat; return this.local(s.x + .818, 0, s.z - .348, o); }
  sync() { if (this.T.cls === 'bike') { const w = this.driver ? Math.max(-.75, Math.min(.75, this.yawV * this.fwd * -.045)) : this.dead ? 1.3 : .2; this.lean += (w - this.lean) * .12; } this.root.rotation.set(-this.pitch, this.yaw, this.roll + this.lean); if (this.door) this.door.rotation.y = this.doorOpen * -1.1; }

  update(dt) {
    const T = this.T, w = this.game.world, p = this.pos, v = this.vel, sn = Math.sin(this.yaw), cs = Math.cos(this.yaw), L = T.len / 2, hw = T.wid / 2;
    this.doorOpen += (this.doorWant - this.doorOpen) * Math.min(1, dt * 9); if (T.cls === 'plane') return fly(this, dt);
    let f = v.x * sn + v.z * cs, l = -v.x * cs + v.z * sn;                                 // forward and rightward speed
    const idle = !this.driver && Math.abs(f) < .15 && Math.abs(l) < .15 && Math.abs(v.y) < .1; if (idle && this.sleep > 1 && !this.burn) { this.fwd = 0; this.sync(); return; } this.sleep = idle ? this.sleep + dt : 0;
    if (this.dead) this.throttle = this.brake = 0;
    // --- suspension: four spring-damper corners
    let on = 0, ay = 0, ap = 0, ar = 0, nx = 0, nz = 0, ny = 0, minG = -1e9; const zz = L * .62, xx = hw * .85, k = 95, damp = 11;
    for (let i = 0; i < 4; i++) {
      const lz = i < 2 ? zz : -zz, lx = i & 1 ? -xx : xx, wx = p.x + sn * lz + cs * lx, wz = p.z + cs * lz - sn * lx, hy = p.y + Math.sin(this.pitch) * lz + Math.sin(this.roll) * lx; const g = w.groundAt(wx, hy, wz, 1, 1.6, G);
      if (!g) continue; const h = hy - g.y; minG = Math.max(minG, g.y - Math.sin(this.pitch) * lz - Math.sin(this.roll) * lx); if (h > .24) continue; on++; nx += g.nx; ny += g.ny; nz += g.nz;
      const hv = v.y + this.pitchV * lz + this.rollV * lx, a = Math.max(0, (CFG.GRAVITY - k * h * 1 - damp * hv)) / 4; ay += a; ap += a * lz; ar += a * lx;
    }
    this.grounded = on; v.y += (ay - CFG.GRAVITY) * dt; const Ip = L * L * .5, Ir = hw * hw * 1.1; if (on) { this.pitchV += ap / Ip * dt; this.rollV += ar / Ir * dt; this.pitchV *= Math.exp(-3 * dt); this.rollV *= Math.exp(-3 * dt); }
    // --- drivetrain
    const wet = on / 4, cap = T.max * (this.flat ? .45 : 1), thr = this.throttle; let acc = 0;
    if (on) {
      const r = Math.abs(f) / cap; if (thr > 0) acc = f < -1 ? 16 : T.acc * thr * Math.max(0, 1 - r * r) * (r < .12 ? .8 + r * 2 : 1.05 - r * .25); else if (thr < 0) acc = f > 1 ? 17 * thr : T.acc * .7 * thr * Math.max(0, 1 + Math.min(0, f) / 11);
      if (this.brake) acc -= Math.sign(f) * Math.min(Math.abs(f) / dt, 18 * this.brake); if (this.hand) acc -= Math.sign(f) * Math.min(Math.abs(f) / dt, 6.5); if (!thr) acc -= f * .35 + Math.sign(f) * Math.min(Math.abs(f) / dt, .7); if (!this.driver && !thr) acc -= Math.sign(f) * Math.min(Math.abs(f) / dt, 5);
      acc *= wet; f += acc * dt; f -= CFG.GRAVITY * Math.sin(this.pitch) * .55 * dt * (Math.abs(f) < .4 && !thr ? 0 : 1); this.pitchV += (acc > 0 ? 1 : 1.3) * acc * .02 * dt * 14; 
      // --- steering: bicycle model with a lateral-acceleration cap; the rear steps out under handbrake or rear-drive power
      const power = T.drive === 'r' && thr > .6 && Math.abs(f) > 5 && Math.abs(f) < 20 ? .35 : 0, grip = (this.hand ? 1.7 : T.grip * (1 - power * Math.abs(this.steer))) * (this.flat ? .5 : 1);
      const ang = this.steer * (.62 - .4 * Math.min(1, Math.abs(f) / 34)), under = T.drive === 'f' && thr > .6 ? .88 : 1; let yr = -f * Math.tan(ang) / (T.len * .62) * under; const lim = (this.hand ? 26 : 15.5 + T.grip * .5) / Math.max(4, Math.abs(f)); yr = Math.max(-lim, Math.min(lim, yr)) * (this.hand ? 1.55 : 1);
      this.yawV += (yr - this.yawV) * (1 - Math.exp(-(this.hand ? 5 : 9) * dt)) * wet; l *= Math.exp(-grip * dt * wet); this.rollV += -yr * f * .012 * dt * 14 * Math.sign(1);
    }
    this.fwd = f; this.lat = l; v.x = f * sn - l * cs; v.z = f * cs + l * sn; const drag = Math.exp(-.02 * dt); v.x *= drag; v.z *= drag;
    // --- integrate + walls (three spheres along the body)
    const steps = Math.min(5, Math.max(1, Math.ceil(this.speed * dt / .55))), h = dt / steps; let hit = 0;
    for (let s = 0; s < steps; s++) {
      p.x += v.x * h; p.z += v.z * h; this.yaw += this.yawV * h; const S = Math.sin(this.yaw), C = Math.cos(this.yaw), r = Math.min(hw, 1.15), reach = L - r;
      for (const o of T.len > 6 ? [reach, reach / 3, -reach / 3, -reach] : [reach, 0, -reach]) { G.x = p.x + S * o; G.y = p.y + Math.sin(this.pitch) * o + r * .5 + .5; G.z = p.z + C * o; const d = w.col.sphere(G, r, H, p.y + Math.sin(this.pitch) * o + .45); if (!d) continue; p.x += H.nx * d; p.z += H.nz * d; const vn = v.x * H.nx + v.z * H.nz; if (vn < 0) { hit = Math.max(hit, -vn); v.x -= H.nx * vn * 1.22; v.z -= H.nz * vn * 1.22; const t = v.x * -H.nz + v.z * H.nx, fr = Math.sign(t) * Math.min(Math.abs(t), -vn * .28); v.x -= -H.nz * fr; v.z -= H.nx * fr; this.yawV += (C * H.nx - S * H.nz) * o * -vn * .045; } }
    }
    p.y += v.y * dt; if (minG > -1e8 && p.y < minG - .2) { p.y = minG - .2; if (v.y < 0) { if (v.y < -9) this.damage((-v.y - 9) * 22, null); v.y *= -.15; } }
    if (!on) { this.pitchV -= .25 * dt; } this.pitch += this.pitchV * dt; this.roll += this.rollV * dt; this.pitch = Math.max(-.9, Math.min(.9, this.pitch)); this.roll = Math.max(-.7, Math.min(.7, this.roll)); if (!on) this.roll *= Math.exp(-.5 * dt);
    this.yaw = wrap(this.yaw); if (hit > 3) this.crash(hit); this.spin += f * dt / this.model.R; this.sync();
    if (p.y < -300) { this.dead = true; this.gone = true; } if (w.drowning(p)) this.sink();
    this.effects(dt, on);
  }
  crash(v, other) { const g = this.game, n = this.local(0, .6, this.fwd >= 0 ? this.T.len / 2 : -this.T.len / 2, V); g.fx.sparks(n.x, n.y, n.z, Math.min(14, v | 0)); g.audio.crash(this.pos, v); this.damage((v - 2.5) * (v - 2.5) * .9 * (1500 / (this.T.mass + 700)), other?.driver ?? null); if (this.driver?.isPlayer) g.fx.shake(v * .025); this.crashV = v; }
  sink() { if (this.sunk) return; this.sunk = true; const g = this.game; g.fx.splash(this.pos.x, g.world.seaY, this.pos.z); g.audio.splash(this.pos); for (const o of [this.driver, ...this.passengers]) if (o) { o.leaveVehicle?.(true); if (o.isPlayer) o.drown(); else { o.dead = true; o.gone = true; } } this.driver = null; this.passengers = []; this.dead = this.gone = true; }
  effects(dt, on) {
    const fx = this.game.fx, p = this.pos, near = Math.hypot(p.x - fx.game.camera.position.x, p.z - fx.game.camera.position.z); if (near > 140) return; const slide = on && (Math.abs(this.lat) > 3.2 || (this.hand && this.speed > 5) || (this.T.drive === 'r' && this.throttle > .9 && Math.abs(this.fwd) < 6 && this.driver?.isPlayer && this.fwd > .3)); this.sliding = slide;
    if (slide && this.T.cls !== 'tank') { for (const s of [-1, 1]) { const q = this.local(s * this.T.wid * .42, 0, -this.T.len * .3, V); if (Math.random() < dt * 30) fx.dust(q.x, q.y + .1, q.z, 1, .75, .75, .75); fx.mark(fx.skid, q.x, q.y, q.z, .22, Math.max(.35, this.speed * dt * 1.4), Math.atan2(this.vel.x, this.vel.z)); } }
    const h = this.health / this.T.hp, e = this.local(0, this.model.belt, this.T.cls === 'tank' ? -2 : this.T.cls === 'plane' ? 2.4 : this.T.len * .36, V); if (this.dead) { if (this.deadT < 14 && Math.random() < dt * 7) fx.flame(p.x, p.y + .7, p.z, 1.2); } else if (this.burn > 0) { for (let i = 0; i < 2; i++) fx.flame(e.x, e.y, e.z, .9); } else if (h < .25) { if (Math.random() < dt * 16) fx.smoke(e.x, e.y, e.z, 1.1, .95); } else if (h < .45) { if (Math.random() < dt * 11) fx.smoke(e.x, e.y, e.z, .8, 0); }
  }
  damage(n, by) {
    if (this.dead || n <= 0 || this.proof) return; this.health -= n; if (by) this.lastHit = by; if (this.health <= this.T.hp * .1 && !this.burn) this.burn = .01; if (this.ai && by) this.ai.hurt = true;
  }
  explode(by = this.lastHit) {
    if (this.dead) return; const g = this.game; this.dead = true; this.deadT = 0; this.health = 0; this.burn = 0; this.vel.y = 7.5; this.yawV += (Math.random() - .5) * 4; this.pitchV += 1.4; this.sleep = 0; this.body.material = huskMat; if (this.detail) this.detail.visible = false; if (this.pane) this.pane.visible = false; if (this.door) this.door.visible = false; if (this.turret) this.turret.material = huskMat; this.siren = false;
    for (const o of [this.driver, ...this.passengers]) if (o) { o.leaveVehicle?.(true); o.hurt(999, by, 'explosion'); } this.driver = null; this.passengers = []; g.weapons.explode(this.pos.x, this.pos.y + .6, this.pos.z, 7.5, 130, by, this); g.missions?.onEvent('carExploded', { vehicle: this, by });
  }
  tick(dt) { if (this.burn > 0 && !this.dead) { this.burn += dt; if (this.burn > 5.5) this.explode(); } if (this.dead) this.deadT += dt; if (this.horn > 0) this.horn -= dt; if (this.alarm > 0) { this.alarm -= dt; if (Math.floor(this.alarm * 2.2) !== this._al) { this._al = Math.floor(this.alarm * 2.2); this.game.audio.horn(this.pos, .5, 620); } } }
}

/** Owns every live vehicle: pooling, pairwise collisions, wheels (one instanced draw), lights, shadows. */
export class Vehicles {
  constructor(game) {
    this.game = game; this.list = []; this.pool = new Map(); this.wheels = {}; for (const k in wheelGeo) { const w = this.wheels[k] = new THREE.InstancedMesh(wheelGeo[k], paint('#ffffff'), k === 'alloy' ? 200 : 40); w.frustumCulled = false; w.count = 0; game.scene.add(w); }
  }
  spawn(key, x, y, z, yaw, color) { const a = this.pool.get(key), v = a?.length ? a.pop().reset(color) : new Vehicle(this.game, key); if (color) v.setColor(color); v.sunk = v.gone = v.proof = v.parked = v.persist = v.block = v.locked = v.mine = false; v.rt = v.goalP = null; v.place(x, y, z, yaw); this.game.scene.add(v.root); this.list.push(v); return v; }
  remove(v) { const i = this.list.indexOf(v); if (i < 0) return; this.list.splice(i, 1); this.game.scene.remove(v.root); for (const o of [v.driver, ...v.passengers]) if (o && !o.isPlayer) o.gone = true; v.driver = null; v.passengers = []; v.ai = null; const a = this.pool.get(v.key) || this.pool.set(v.key, []).get(v.key); if (a.length < 6) a.push(v); }
  nearest(x, z, r, test) { let b = null, d = r; for (const v of this.list) { const q = Math.hypot(v.pos.x - x, v.pos.z - z); if (q < d && (!test || test(v))) { d = q; b = v; } } return b; }
  update(dt) {
    const L = this.list, sub = dt > 1 / 45 ? 2 : 1, h = dt / sub; for (let s = 0; s < sub; s++) { for (const v of L) v.update(h); for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) this.collide(L[i], L[j]); }
    for (let i = L.length - 1; i >= 0; i--) { const v = L[i]; v?.tick(dt); } for (let i = L.length - 1; i >= 0; i--) if (L[i].gone && !L[i].persist) this.remove(L[i]); this.people(); this.visuals();
  }
  collide(a, b) {
    const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, R = (a.T.len + b.T.len) / 2 + .3; if (dx * dx + dz * dz > R * R || Math.abs(a.pos.y - b.pos.y) > 2.2) return; const as = Math.sin(a.yaw), ac = Math.cos(a.yaw), bs = Math.sin(b.yaw), bc = Math.cos(b.yaw), ra = a.T.wid / 2, rb = b.T.wid / 2, ea = a.T.len / 2 - ra, eb = b.T.len / 2 - rb; let best = 0, nx, nz, oa, ob;
    for (let i = -1.5; i <= 1.5; i++) for (let j = -1.5; j <= 1.5; j++) { const p = ea * i / 1.5, q = eb * j / 1.5, x = dx + bs * q - as * p, z = dz + bc * q - ac * p, d = Math.hypot(x, z) || .01, o = ra + rb - d; if (o > best) { best = o; nx = x / d; nz = z / d; oa = p; ob = q; } } if (!best) return;
    const ma = a.T.mass, mb = b.T.mass, ka = mb / (ma + mb), kb = 1 - ka; a.pos.x -= nx * best * ka; a.pos.z -= nz * best * ka; b.pos.x += nx * best * kb; b.pos.z += nz * best * kb; const rv = (b.vel.x - a.vel.x) * nx + (b.vel.z - a.vel.z) * nz; if (rv >= 0) return; const imp = -rv * 1.25; a.vel.x -= nx * imp * ka; a.vel.z -= nz * imp * ka; b.vel.x += nx * imp * kb; b.vel.z += nz * imp * kb; a.yawV += (ac * -nx - as * -nz) * oa * imp * ka * .11; b.yawV += (bc * nx - bs * nz) * ob * imp * kb * .11; a.sleep = b.sleep = 0;
    if (-rv > 2.5) { a.crash(-rv * ka * 1.5, b); b.crash(-rv * kb * 1.5, a); if (!b.driver && !b.dead && b.locked && b.alarm <= 0) b.alarm = 9; if (!a.driver && !a.dead && a.locked && a.alarm <= 0) a.alarm = 9; for (const [x, y] of [[a, b], [b, a]]) if (x.T.cls === 'tank' && y.T.cls !== 'tank' && !y.dead) { y.root.scale.y = .55; y.explode(x.driver); } const pl = a.driver?.isPlayer ? [a, b] : b.driver?.isPlayer ? [b, a] : null; if (pl && pl[1].driver?.cop) this.game.police.crime('ramCop', pl[0].pos); }
  }
  /** Cars against people. */
  people() {
    for (const v of this.list) { const sp = v.speed; if (sp < 1) continue; const s = Math.sin(v.yaw), c = Math.cos(v.yaw); this.game.actors(o => { if (o.state === 'drive' || o.riding) return; const x = o.pos.x - v.pos.x, z = o.pos.z - v.pos.z; if (Math.abs(x) > 5 || Math.abs(z) > 5 || Math.abs(o.pos.y - v.pos.y) > 1.8) return; const f = x * s + z * c, l = -x * c + z * s; if (Math.abs(f) > v.T.len / 2 + .3 || Math.abs(l) > v.T.wid / 2 + .25) return;
      if (o.state === 'down') { if (sp > 5 && !o.runOver) { o.runOver = 1; o.hurt(sp * 1.6, v.driver, 'car'); this.game.fx.bleed(o.pos.x, o.pos.y + .2, o.pos.z); } return; } o.runOver = 0; if (sp < 3.2) { const d = Math.sign(l) || 1; o.pos.x += -c * d * .08; o.pos.z += s * d * .08; return; }
      const dmg = (sp - 2) * (sp - 2) * .55; o.knock(v.vel.x * .75 - c * l * 2, 2.4 + sp * .16, v.vel.z * .75 + s * l * 2, 2.2); o.hurt(dmg, v.driver, 'car'); this.game.fx.bleed(o.pos.x, o.pos.y + 1, o.pos.z); this.game.audio.thud(o.pos); v.vel.multiplyScalar(.93); if (v.driver?.isPlayer) this.game.police.crime(o.cop ? 'hitCop' : 'hitPed', v.pos); }); }
  }
  visuals() {
    const fx = this.game.fx, WH = this.wheels, cam = this.game.camera.position, night = this.game.world.night, t = this.game.time; for (const k in WH) WH[k].count = 0;
    for (const v of this.list) { const m = v.model, d = Math.hypot(v.pos.x - cam.x, v.pos.z - cam.z); if (v.grounded) fx.shadow(v.pos.x, v.pos.y, v.pos.z, v.T.wid * 1.35, v.T.len * 1.22, v.yaw); else if (v.T.cls === 'plane' && v.alt < 60) { const k = 1 + v.alt * .03; fx.shadow(v.pos.x, v.floorY, v.pos.z, 9 * k, 8 * k, v.yaw); } if (d < 160) { M.compose(v.pos, Q.setFromEuler(E.set(-v.pitch, v.yaw, v.roll + v.lean, 'YXZ')), ONE); const W = WH[m.kind]; if (W) m.wheels.forEach(([x, y, z], i) => { if (W.count >= W.instanceMatrix.count) return; Q.setFromEuler(E.set(v.spin, z > 0 ? -v.steer * .5 : 0, 0, 'YXZ')); const f = x < -.05 ? -1 : 1; if (f < 0) Q.setFromEuler(E.set(-v.spin, (z > 0 ? -v.steer * .5 : 0) + Math.PI, 0, 'YXZ')); M2.compose(V.set(x, y, z), Q, S1.set(m.R, m.R, m.R)); W.setMatrixAt(W.count++, M2.premultiply(M)); }); }
      if (v.dead) continue; const L = v.T.len / 2, hl = m.head, tl = m.tail_l, one = v.T.cls === 'bike' || v.T.cls === 'plane' ? [0] : [-1, 1]; if (d < 220 && v.T.cls !== 'tank') {
        if (night > .4 && v.driver) for (const s of one) { const p = v.local(s * hl[0], hl[1], hl[2] + .12, V); fx.glow(p.x, p.y, p.z, .9, 1, .93, .7, .75 * night); if (v.T.cls === 'plane') continue; const q = v.local(s * hl[0], .12, L + 5.5, V); fx.glow(q.x, q.y, q.z, 5, .5, .45, .3, .22 * night); }
        if (v.driver && (v.brake > .1 || v.throttle < 0 && v.fwd > 0) || night > .4 && v.driver) for (const s of one) { const p = v.local(s * tl[0], tl[1], tl[2] - .12, V); fx.glow(p.x, p.y, p.z, v.brake > .1 ? .8 : .45, 1, .08, .05, .7); }
        if (v.T.cls === 'plane' && v.driver) for (const k of [-1, 1]) { const p = v.local(k * 5.3, 2.62, .3, V); fx.glow(p.x, p.y, p.z, .5 + night * .4, k > 0 ? 1 : .1, k > 0 ? .1 : 1, .15, .8); }
        if (v.siren) { const k = Math.floor(t * 7) % 2, p = v.local(k ? .38 : -.38, v.T.bar[0], v.T.bar[1], V); fx.glow(p.x, p.y, p.z, 2.6, k ? .15 : 1, .15, k ? 1 : .1, .9); } } }
    for (const k in WH) if (WH[k].count) WH[k].instanceMatrix.needsUpdate = true;
  }
}
const S1 = new THREE.Vector3();
/** Steer a car at a point with a wanted speed. Returns distance. */
export function driveTo(v, x, z, want, dt) {
  const dx = x - v.pos.x, dz = z - v.pos.z, d = Math.hypot(dx, dz), a = wrap(Math.atan2(dx, dz) - v.yaw), s = Math.max(-1, Math.min(1, -a * (v.fwd < -.5 ? -1.6 : 2.1) - v.yawV * -.12)); v.steer += (s - v.steer) * Math.min(1, dt * 9); const e = want - v.fwd; v.throttle = want <= 0 ? 0 : Math.max(0, Math.min(1, e * .45)); v.brake = e < -1.5 ? Math.min(1, -e * .16) : want <= .1 ? 1 : 0; v.hand = false; return d;
}
