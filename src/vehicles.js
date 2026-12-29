// Arcade vehicle physics, procedural bodies, damage states, collisions, and the AI driving helper shared by traffic and police.
import * as THREE from 'three';
import { CFG } from './config.js';
import { wrap } from './characters.js';
// len/wid/hgt in metres, mass kg, max m/s, acc m/s^2, drive f|r, grip = lateral bite
export const TYPES = {
  corvid: { name: 'Corvid', cls: 'sedan', len: 4.7, wid: 1.86, hgt: 1.42, mass: 1500, max: 39, acc: 9, drive: 'f', grip: 8.5, hp: 1000, w: 5 },
  pollywog: { name: 'Pollywog', cls: 'hatch', len: 3.7, wid: 1.68, hgt: 1.46, mass: 1000, max: 34, acc: 8.4, drive: 'f', grip: 9.5, hp: 850, w: 4 },
  marrow: { name: 'Marrow GT', cls: 'sport', len: 4.4, wid: 1.92, hgt: 1.16, mass: 1250, max: 54, acc: 14.5, drive: 'r', grip: 9.5, hp: 900, w: 1.3 },
  bullhorn: { name: 'Bullhorn', cls: 'muscle', len: 4.9, wid: 1.9, hgt: 1.32, mass: 1600, max: 47, acc: 12.5, drive: 'r', grip: 6.8, hp: 1050, w: 1.8 },
  dray: { name: 'Dray', cls: 'pickup', len: 5.1, wid: 1.95, hgt: 1.75, mass: 1900, max: 36, acc: 8.4, drive: 'r', grip: 7.5, hp: 1250, w: 2.5 },
  parcel: { name: 'Parcel Van', cls: 'van', len: 5, wid: 2, hgt: 2.3, mass: 2200, max: 32, acc: 6.8, drive: 'r', grip: 7.2, hp: 1300, w: 2.5 },
  hackney: { name: 'Hackney Cab', cls: 'sedan', len: 4.8, wid: 1.88, hgt: 1.46, mass: 1550, max: 38, acc: 9, drive: 'r', grip: 8, hp: 1050, w: 2.4, color: '#d8912a', sign: 'cab' },
  hauler: { name: 'Hauler', cls: 'truck', len: 7.4, wid: 2.4, hgt: 3, mass: 6000, max: 27, acc: 5, drive: 'r', grip: 7, hp: 2000, w: 1.2 },
  patrol: { name: 'Patrol Cruiser', cls: 'sedan', len: 4.85, wid: 1.9, hgt: 1.44, mass: 1700, max: 46, acc: 12, drive: 'r', grip: 9.5, hp: 1250, color: '#dfe3e6', stripe: '#20507a', siren: true },
  tacvan: { name: 'Tactical Van', cls: 'van', len: 5.8, wid: 2.2, hgt: 2.6, mass: 3800, max: 40, acc: 9, drive: 'r', grip: 8.5, hp: 2400, color: '#23282e', siren: true },
  bureau: { name: 'Bureau Sedan', cls: 'sedan', len: 5, wid: 1.92, hgt: 1.42, mass: 1800, max: 54, acc: 15, drive: 'r', grip: 10.5, hp: 1500, color: '#0c0d10', siren: true },
  troop: { name: 'Troop Truck', cls: 'truck', len: 7.6, wid: 2.5, hgt: 3.1, mass: 9000, max: 36, acc: 8, drive: 'r', grip: 8, hp: 3600, color: '#4d5636' },
  tank: { name: 'Mastiff', cls: 'tank', len: 6.8, wid: 3.4, hgt: 2.5, mass: 40000, max: 19, acc: 6.5, drive: 'r', grip: 12, hp: 9000, color: '#4a5234' },
};
const PAINT = ['#7a1f1f', '#23415f', '#3c5a3e', '#8d8f92', '#1d1f22', '#c9c4b5', '#5f4a34', '#a8662a', '#2c6a6c', '#54365c', '#bcae7a', '#3a3f48'];
const DARK = '#15171a', GLASS = '#1a2630', CHROME = '#8a8f94';

// ------------------------------------------------------------------ geometry
class Build {
  constructor() { this.p = []; this.c = []; this.k = new THREE.Color(); }
  quad(a, b, c, d, col) { this.k.set(col); for (const v of [a, b, c, a, c, d]) { this.p.push(...v); this.c.push(this.k.r, this.k.g, this.k.b); } }
  box(x, y, z, w, h, l, col) { const X = w / 2, Y = h / 2, Z = l / 2, v = (a, b, c) => [x + a * X, y + b * Y, z + c * Z]; this.quad(v(-1, 1, -1), v(-1, 1, 1), v(1, 1, 1), v(1, 1, -1), col); this.quad(v(-1, -1, -1), v(1, -1, -1), v(1, -1, 1), v(-1, -1, 1), col); this.quad(v(-1, -1, 1), v(1, -1, 1), v(1, 1, 1), v(-1, 1, 1), col); this.quad(v(1, -1, -1), v(-1, -1, -1), v(-1, 1, -1), v(1, 1, -1), col); this.quad(v(1, -1, 1), v(1, -1, -1), v(1, 1, -1), v(1, 1, 1), col); this.quad(v(-1, -1, -1), v(-1, -1, 1), v(-1, 1, 1), v(-1, 1, -1), col); }
  /** stations front-to-back: [z, yBottom, yTop, halfWidthBottom, halfWidthTop]; skip(i,side) may omit panels */
  loft(st, col, topCol = col, sideFn = null) {
    for (let i = 0; i < st.length - 1; i++) { const [z0, b0, t0, wb0, wt0] = st[i], [z1, b1, t1, wb1, wt1] = st[i + 1];
      this.quad([-wt1, t1, z1], [-wt0, t0, z0], [wt0, t0, z0], [wt1, t1, z1], typeof topCol === 'function' ? topCol(i) : topCol); this.quad([-wb0, b0, z0], [-wb1, b1, z1], [wb1, b1, z1], [wb0, b0, z0], DARK);
      const m = (b, t) => b + (t - b) * .55, bulge = .035; for (const s of [1, -1]) { const c = sideFn ? sideFn(i) : col, A = [s * wb0, b0, z0], B = [s * wb1, b1, z1], C = [s * ((wb1 + wt1) / 2 + bulge), m(b1, t1), z1], D = [s * ((wb0 + wt0) / 2 + bulge), m(b0, t0), z0], E = [s * wt1, t1, z1], F = [s * wt0, t0, z0]; if (s > 0) { this.quad(A, B, C, D, c); this.quad(D, C, E, F, c); } else { this.quad(B, A, D, C, c); this.quad(C, D, F, E, c); } } }
    const cap = (s, f) => { const [z, b, t, wb, wt] = s, v = [[-wb, b, z], [wb, b, z], [wt, t, z], [-wt, t, z]]; if (!f) v.reverse(); this.quad(...v, col); }; cap(st[0], true); cap(st[st.length - 1], false);
  }
  geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.computeVertexNormals(); g.computeBoundingSphere(); return g; }
}
const W = '#ffffff';
function buildType(T) {
  const L = T.len / 2, w = T.wid / 2, H = T.hgt, b = new Build(), d = new Build(), door = new Build(), c = T.cls, lo = .24, R = c === 'truck' ? .5 : c === 'van' || c === 'pickup' ? .38 : c === 'tank' ? .4 : .33; let belt, cab, doorZ, wz = [L * .62, -L * .6], seat;
  if (c === 'tank') {
    b.loft([[L, .6, 1, w * .9, w * .8], [L * .75, .35, 1.35, w * .98, w * .9], [-L * .85, .35, 1.4, w * .98, w * .9], [-L, .6, 1.3, w * .9, w * .85]], W); const t = new Build(); t.loft([[1.5, 1.4, 1.9, .9, .6], [.9, 1.38, 2.25, 1.35, 1], [-1.3, 1.38, 2.3, 1.35, 1], [-1.8, 1.45, 2.1, 1, .8]], W); t.box(0, 1.9, 3.2, .22, .22, 3.8, '#c8c8c8'); t.box(.4, 2.36, -.3, .6, .14, .6, '#bbb');
    for (const s of [-1, 1]) { d.box(s * w * .86, .45, 0, .62, .86, T.len * .93, '#1b1c18'); for (let i = -3; i <= 3; i++) d.box(s * (w * .86 + .32), .42, i * .82, .05, .55, .55, '#33352c'); }
    return { body: b.geo(), detail: d.geo(), turret: t.geo(), wheels: [], R, seat: { x: 0, y: .9, z: 0 }, doorZ: 0, belt: 1.4 };
  }
  if (c === 'sedan' || c === 'hatch' || c === 'sport' || c === 'muscle') {
    const s = { sedan: [.9, .74, .30, .06, -.42, -.66, .82], hatch: [.92, .8, .42, .14, -.62, -.86, .9], sport: [.72, .56, .26, -.04, -.32, -.74, .7], muscle: [.86, .72, .24, 0, -.36, -.64, .82] }[c]; belt = s[0]; const [, nose, ws, roofF, roofB, rear, tail] = s;
    b.loft([[L, lo + .1, nose - .12, w * .8, w * .78], [L * .93, lo, nose, w * .94, w * .9], [L * ws + .12, lo, belt, w, w * .95], [-L * .5, lo, belt + .02, w, w * .95], [L * rear, lo, tail + .06, w * .99, w * .93], [-L * .96, lo + .02, tail, w * .93, w * .88], [-L, lo + .14, tail - .1, w * .84, w * .8]], W);
    cab = [[L * ws + .1, belt - .02, belt, w * .9, w * .88], [L * roofF, belt - .02, H - .05, w * .93, w * .73], [L * roofB, belt - .02, H - .04, w * .93, w * .72], [L * rear, belt - .02, belt + .04, w * .88, w * .84]];
    b.loft([[L * roofF + .06, H - .07, H - .03, w * .75, w * .7], [(L * roofF + L * roofB) / 2, H - .07, H, w * .76, w * .71], [L * roofB - .05, H - .07, H - .02, w * .74, w * .7]], W); d.loft(cab, GLASS); b.box(w * .845, (belt + H) / 2, L * (roofF + roofB) / 2 - .1, .06, H - belt - .06, .1, W); b.box(-w * .845, (belt + H) / 2, L * (roofF + roofB) / 2 - .1, .06, H - belt - .06, .1, W); doorZ = L * roofF + .28;
    if (c === 'sport') { b.box(0, tail + .2, -L * .88, w * 1.6, .04, .28, W); for (const q of [-.6, .6]) d.box(q * w, tail + .1, -L * .88, .05, .2, .12, DARK); } if (c === 'muscle') { b.box(0, belt - .02, L * .55, .5, .09, .8, W); d.box(0, belt + .01, L * .74, .42, .05, .04, DARK); }
  } else if (c === 'pickup') {
    belt = 1.05; b.loft([[L, lo + .16, .95, w * .9, w * .86], [L * .9, lo + .1, 1.02, w, w * .94], [L * .36, lo + .1, belt, w, w * .95], [-L * .12, lo + .1, belt, w, w * .95]], W); cab = [[L * .34, belt - .02, belt, w * .9, w * .88], [L * .16, belt - .02, H - .04, w * .92, w * .78], [-L * .12, belt - .02, H - .04, w * .92, w * .78]]; d.loft(cab, GLASS); b.loft([[L * .19, H - .06, H, w * .8, w * .76], [-L * .13, H - .06, H, w * .8, w * .76]], W);
    d.box(0, .62, -L * .55, w * 1.9, .1, L * .86, DARK); for (const s of [-1, 1]) b.box(s * (w - .06), .84, -L * .555, .12, .5, L * .87, W); b.box(0, .84, -L + .06, w * 1.98, .5, .1, W); doorZ = L * .26;
  } else if (c === 'van') {
    belt = 1.2; b.loft([[L, lo + .14, 1.0, w * .9, w * .86], [L * .86, lo + .1, 1.12, w, w * .95], [L * .7, lo + .1, belt, w, w * .97], [L * .68, lo + .1, belt, w, w * .97]], W); d.loft([[L * .78, belt - .06, belt, w * .92, w * .9], [L * .5, belt - .06, H - .1, w * .95, w * .84], [L * .26, belt - .06, H - .08, w * .95, w * .84]], GLASS); b.loft([[L * .69, lo + .1, belt, w, w * .97], [L * .27, lo + .1, belt, w, w * .97], [L * .26, lo + .1, H - .02, w, w * .88], [-L * .96, lo + .1, H, w, w * .88], [-L, lo + .16, H - .08, w * .97, w * .85]], W); b.loft([[L * .52, H - .1, H - .04, w * .85, w * .8], [L * .24, H - .1, H - .02, w * .87, w * .84]], W); doorZ = L * .6;
    if (T.siren) d.box(0, 1.5, -L * .35, w * 2.05, .12, L * .9, '#5a6066');
  } else {                                                                              // truck
    belt = 1.75; const f = L * .42; b.loft([[L, .6, 1.5, w * .92, w * .9], [L * .95, .55, belt, w, w * .97], [f, .55, belt, w, w * .97]], W); d.loft([[L * .93, belt - .04, belt, w * .94, w * .92], [L * .78, belt - .04, H - .25, w * .95, w * .86], [f, belt - .04, H - .25, w * .95, w * .86]], GLASS); b.loft([[L * .8, H - .28, H - .16, w * .88, w * .82], [f, H - .28, H - .14, w * .88, w * .84]], W); d.box(0, .75, -L * .3, w * 1.5, .22, L * 1.4, DARK);
    const army = T === TYPES.troop; (army ? b : d).box(0, (H + 1) / 2 + .04, -L * .32, w * 2.02, H - .92, L * 1.36, army ? '#c9cbb8' : '#b9bdbd'); d.box(0, .95, -L * .32, w * 2.06, .12, L * 1.38, DARK); doorZ = L * .66;
  }
  // trim that must not take the paint colour
  const nose = c === 'truck' ? 1.05 : c === 'van' || c === 'pickup' ? .82 : .56; for (const s of [-1, 1]) { d.box(s * w * .66, nose, L - .03, w * .36, .14, .1, '#f4f0dc'); d.box(s * w * .7, nose + .06, -L + .03, w * .34, .13, .1, '#8e1512'); d.box(s * (w + .08), belt + .08, doorZ + .42, .16, .12, .08, DARK); }
  d.box(0, nose - .02, L - .01, w * .8, .15, .08, DARK); d.box(0, lo + .14, L + .02, w * 1.8, .16, .14, CHROME); d.box(0, lo + .16, -L - .02, w * 1.8, .16, .14, CHROME); d.box(0, nose - .02, -L - .005, .42, .12, .04, '#cfcfc0');
  for (const z of wz) for (const s of [-1, 1]) { const y = R; for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI, e = (i + 1) / 6 * Math.PI, r = R + .07, X = s * (w + .012); const v = [[X, y, z], [X, y + Math.sin(a) * r, z + Math.cos(a) * r], [X, y + Math.sin(e) * r, z + Math.cos(e) * r]]; if (s > 0) v.reverse(); d.quad(v[0], v[1], v[2], v[2], '#0b0c0d'); } }
  if (T.stripe) for (const s of [-1, 1]) d.box(s * (w + .02), belt - .22, -.35, .035, .13, T.len * .56, T.stripe); if (T.sign === 'cab') d.box(0, H + .09, -.1, .55, .18, .22, '#fff3c0');
  if (T.siren && c !== 'van' && T !== TYPES.bureau) { d.box(-.3, H + .06, -.12, .5, .12, .24, '#b01818'); d.box(.3, H + .06, -.12, .5, .12, .24, '#1a48c0'); } if (T.cls === 'van' && T.siren) { d.box(-.4, H + .06, L * .4, .5, .12, .24, '#b01818'); d.box(.4, H + .06, L * .4, .5, .12, .24, '#1a48c0'); }
  const dl = c === 'truck' ? 1 : 1.12, y0 = c === 'truck' ? .75 : lo + .1; d.box(w - .03, (y0 + belt) / 2, doorZ - dl / 2 + .1, .1, belt - y0 - .06, dl - .06, '#08090a');
  door.box(.02, (y0 + belt) / 2, -dl / 2, .05, belt - y0, dl, W); door.box(.05, belt - .16, -dl + .16, .04, .04, .16, '#222'); door.box(-.02, belt + .02, -dl / 2, .03, .03, dl, '#333');
  return { body: b.geo(), detail: d.geo(), door: door.geo(), doorAt: [w + .02, 0, doorZ + .1], wheels: wz.flatMap(z => [[w - .1, z], [-w + .1, z]]), R, seat: { x: c === 'truck' ? .55 : .4, y: { truck: .75, van: .35, pickup: .25, sport: -.12 }[c] ?? 0, z: doorZ - (c === 'hatch' ? .5 : .62) }, doorZ, belt };
}
const models = new Map(), mats = new Map(); let detailMat, huskMat;
export const modelFor = k => models.get(k) || models.set(k, buildType(TYPES[k])).get(k);
const paint = c => mats.get(c) || mats.set(c, new THREE.MeshLambertMaterial({ color: c, vertexColors: true })).get(c);
const G = {}, H = {}, V = new THREE.Vector3(), M = new THREE.Matrix4(), M2 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), ONE = new THREE.Vector3(1, 1, 1);
let UID = 1;

export class Vehicle {
  constructor(game, key) {
    this.game = game; this.key = key; this.T = TYPES[key]; const m = this.model = modelFor(key); detailMat ??= new THREE.MeshLambertMaterial({ vertexColors: true }); huskMat ??= new THREE.MeshLambertMaterial({ color: 0x1a1512 });
    this.root = new THREE.Group(); this.body = new THREE.Mesh(m.body); this.detail = new THREE.Mesh(m.detail, detailMat); this.root.add(this.body, this.detail); this.root.rotation.order = 'YXZ';
    if (m.door) { this.door = new THREE.Mesh(m.door); this.door.position.set(...m.doorAt); this.root.add(this.door); } if (m.turret) { this.turret = new THREE.Mesh(m.turret); this.root.add(this.turret); }
    this.pos = this.root.position; this.vel = new THREE.Vector3(); this.reset();
  }
  reset(color) {
    this.id = UID++; this.setColor(color || this.T.color || PAINT[Math.floor(Math.random() * PAINT.length)]); this.vel.set(0, 0, 0); this.yaw = this.pitch = this.roll = 0; this.yawV = this.pitchV = this.rollV = 0; this.steer = 0; this.throttle = 0; this.brake = 0; this.hand = false; this.health = this.T.hp; this.burn = 0; this.dead = false; this.driver = null; this.passengers = []; this.ai = null; this.siren = false; this.horn = 0; this.alarm = 0; this.locked = false; this.spin = 0; this.grounded = 4; this.doorOpen = 0; this.doorWant = 0; this.flat = false; this.sleep = 0; this.persist = false; this.deadT = 0; this.lastHit = null; this.lat = 0; this.fwd = 0; this.crushed = 1; this.detail.material = detailMat; this.root.scale.y = 1; this.root.visible = true; if (this.door) this.door.visible = true; if (this.turret) this.turret.rotation.y = 0; return this;
  }
  setColor(c) { this.color = c; const m = paint(c); this.body.material = m; if (this.door) this.door.material = m; if (this.turret) this.turret.material = m; }
  place(x, y, z, yaw) { const g = this.game.world.groundAt(x, y, z, 2.5, 6, G); this.pos.set(x, g ? g.y : y, z); this.yaw = yaw; this.vel.set(0, 0, 0); this.sync(); return this; }
  get speed() { return Math.hypot(this.vel.x, this.vel.z); }
  local(lx, ly, lz, o = new THREE.Vector3()) { return o.set(lx, ly, lz).applyEuler(E.set(-this.pitch, this.yaw, this.roll, 'YXZ')).add(this.pos); }
  doorPoint(o) { return this.local(this.T.wid / 2 + .55, 0, this.model.doorZ - .35, o); }
  sync() { this.root.rotation.set(-this.pitch, this.yaw, this.roll); if (this.door) this.door.rotation.y = this.doorOpen * 1.15; }

  update(dt) {
    const T = this.T, w = this.game.world, p = this.pos, v = this.vel, sn = Math.sin(this.yaw), cs = Math.cos(this.yaw), L = T.len / 2, hw = T.wid / 2;
    this.doorOpen += (this.doorWant - this.doorOpen) * Math.min(1, dt * 9);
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
      for (const o of T.len > 6 ? [reach, reach / 3, -reach / 3, -reach] : [reach, 0, -reach]) { G.x = p.x + S * o; G.y = p.y + Math.sin(this.pitch) * o + r * .5 + .5; G.z = p.z + C * o; const d = w.col.sphere(G, r, H); if (!d) continue; p.x += H.nx * d; p.z += H.nz * d; const vn = v.x * H.nx + v.z * H.nz; if (vn < 0) { hit = Math.max(hit, -vn); v.x -= H.nx * vn * 1.22; v.z -= H.nz * vn * 1.22; const t = v.x * -H.nz + v.z * H.nx; v.x -= -H.nz * t * .03; v.z -= H.nx * t * .03; this.yawV += (C * H.nx - S * H.nz) * o * -vn * .045; } }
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
    const h = this.health / this.T.hp, e = this.local(0, this.model.belt, this.T.cls === 'tank' ? -2 : this.T.len * .36, V); if (this.dead) { if (this.deadT < 14 && Math.random() < dt * 7) fx.flame(p.x, p.y + .7, p.z, 1.2); } else if (this.burn > 0) { for (let i = 0; i < 2; i++) fx.flame(e.x, e.y, e.z, .9); } else if (h < .25) { if (Math.random() < dt * 16) fx.smoke(e.x, e.y, e.z, 1.1, .95); } else if (h < .45) { if (Math.random() < dt * 11) fx.smoke(e.x, e.y, e.z, .8, 0); }
  }
  damage(n, by) {
    if (this.dead || n <= 0 || this.proof) return; this.health -= n; if (by) this.lastHit = by; if (this.health <= this.T.hp * .1 && !this.burn) this.burn = .01; if (this.ai && by) this.ai.hurt = true;
  }
  explode(by = this.lastHit) {
    if (this.dead) return; const g = this.game; this.dead = true; this.deadT = 0; this.health = 0; this.burn = 0; this.vel.y = 7.5; this.yawV += (Math.random() - .5) * 4; this.pitchV += 1.4; this.sleep = 0; this.body.material = this.detail.material = huskMat; if (this.door) this.door.visible = false; if (this.turret) this.turret.material = huskMat; this.siren = false;
    for (const o of [this.driver, ...this.passengers]) if (o) { o.leaveVehicle?.(true); o.hurt(999, by, 'explosion'); } this.driver = null; this.passengers = []; g.weapons.explode(this.pos.x, this.pos.y + .6, this.pos.z, 7.5, 130, by, this); g.missions?.onEvent('carExploded', { vehicle: this, by });
  }
  tick(dt) { if (this.burn > 0 && !this.dead) { this.burn += dt; if (this.burn > 5.5) this.explode(); } if (this.dead) this.deadT += dt; if (this.horn > 0) this.horn -= dt; if (this.alarm > 0) { this.alarm -= dt; if (Math.floor(this.alarm * 2.2) !== this._al) { this._al = Math.floor(this.alarm * 2.2); this.game.audio.horn(this.pos, .5, 620); } } }
}

/** Owns every live vehicle: pooling, pairwise collisions, wheels (one instanced draw), lights, shadows. */
export class Vehicles {
  constructor(game) {
    this.game = game; this.list = []; this.pool = new Map(); const wg = new THREE.CylinderGeometry(1, 1, 1, 12).rotateZ(Math.PI / 2).toNonIndexed(), c = [], p = wg.attributes.position; for (let i = 0; i < p.count; i += 3) { const flat = Math.abs(p.getX(i)) + Math.abs(p.getX(i + 1)) + Math.abs(p.getX(i + 2)) > 1.49 && Math.sign(p.getX(i)) === Math.sign(p.getX(i + 1)) && Math.sign(p.getX(i)) === Math.sign(p.getX(i + 2)); for (let k = 0; k < 3; k++) { const r = Math.hypot(p.getY(i + k), p.getZ(i + k)), q = flat ? (r < .1 ? .75 : (i / 3 | 0) % 2 ? .4 : .28) : .035; c.push(q, q, q); } }
    wg.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); wg.computeVertexNormals(); this.wheels = new THREE.InstancedMesh(wg, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), 240); this.wheels.frustumCulled = false; game.scene.add(this.wheels);
  }
  spawn(key, x, y, z, yaw, color) { const a = this.pool.get(key), v = a?.length ? a.pop().reset(color) : new Vehicle(this.game, key); if (color) v.setColor(color); v.sunk = v.gone = v.proof = false; v.place(x, y, z, yaw); this.game.scene.add(v.root); this.list.push(v); return v; }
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
    const fx = this.game.fx, W = this.wheels, cam = this.game.camera.position, night = this.game.world.night, t = this.game.time; let n = 0;
    for (const v of this.list) { const m = v.model, d = Math.hypot(v.pos.x - cam.x, v.pos.z - cam.z); if (v.grounded) fx.shadow(v.pos.x, v.pos.y, v.pos.z, v.T.wid * 1.35, v.T.len * 1.22, v.yaw); if (d < 160) { M.compose(v.pos, Q.setFromEuler(E.set(-v.pitch, v.yaw, v.roll, 'YXZ')), ONE); m.wheels.forEach(([x, z], i) => { if (n >= 240) return; Q.setFromEuler(E.set(v.spin, i < 2 ? -v.steer * .5 : 0, 0, 'YXZ')); M2.compose(V.set(x, m.R - .02, z), Q, S1.set(m.R * .62, m.R, m.R)); W.setMatrixAt(n++, M2.premultiply(M)); }); }
      if (v.dead) continue; const L = v.T.len / 2, w = v.T.wid / 2, y = v.T.cls === 'truck' ? 1.05 : v.T.cls === 'van' || v.T.cls === 'pickup' ? .82 : .56; if (d < 220) {
        if (night > .4 && v.driver) for (const s of [-1, 1]) { const p = v.local(s * w * .66, y, L + .08, V); fx.glow(p.x, p.y, p.z, .9, 1, .93, .7, .75 * night); const q = v.local(s * w * .5, .12, L + 5.5, V); fx.glow(q.x, q.y, q.z, 5, .5, .45, .3, .22 * night); }
        if (v.driver && (v.brake > .1 || v.throttle < 0 && v.fwd > 0) || night > .4 && v.driver) for (const s of [-1, 1]) { const p = v.local(s * w * .7, y + .06, -L - .08, V); fx.glow(p.x, p.y, p.z, v.brake > .1 ? .8 : .45, 1, .08, .05, .7); }
        if (v.siren) { const k = Math.floor(t * 7) % 2, p = v.local(k ? .32 : -.32, v.T.hgt + .15, v.T.cls === 'van' ? L * .4 : -.12, V); fx.glow(p.x, p.y, p.z, 2.6, k ? .15 : 1, .15, k ? 1 : .1, .9); } } }
    W.count = n; W.instanceMatrix.needsUpdate = true;
  }
}
const S1 = new THREE.Vector3();
/** Steer a car at a point with a wanted speed. Returns distance. */
export function driveTo(v, x, z, want, dt) {
  const dx = x - v.pos.x, dz = z - v.pos.z, d = Math.hypot(dx, dz), a = wrap(Math.atan2(dx, dz) - v.yaw), s = Math.max(-1, Math.min(1, -a * (v.fwd < -.5 ? -1.6 : 2.1) - v.yawV * -.12)); v.steer += (s - v.steer) * Math.min(1, dt * 9); const e = want - v.fwd; v.throttle = want <= 0 ? 0 : Math.max(0, Math.min(1, e * .45)); v.brake = e < -1.5 ? Math.min(1, -e * .16) : want <= .1 ? 1 : 0; v.hand = false; return d;
}
