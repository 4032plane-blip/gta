// People: one SkinnedMesh (= one draw call) each, on a shared 13-bone rig. Also the shared walking physics.
// Meshes: assets/peds.* (tools/rig-peds.py). Clips: assets/anims.* (tools/convert-ifp.py). Everyone on screen is listed
// in CAST as [mesh, texture]. To add a person: run it through the rigger, then add a line to CAST.
import * as THREE from 'three';
import { lampLit } from './lights.js';
import { CFG } from './config.js';
export const BONES = ['hips', 'chest', 'head', 'armL', 'foreL', 'armR', 'foreR', 'thighL', 'shinL', 'thighR', 'shinR', 'footL', 'footR'];
const PAR = [-1, 0, 1, 1, 3, 1, 5, 0, 7, 0, 9, 8, 10];                                        // parents
const AT = [[0, .95, 0], [0, 1.12, 0], [0, 1.52, 0], [.215, 1.43, 0], [.235, 1.15, 0], [-.215, 1.43, 0], [-.235, 1.15, 0], [.1, .92, 0], [.105, .49, 0], [-.1, .92, 0], [-.105, .49, 0], [.104, .09, 0], [-.104, .09, 0]];   // faces +Z, so its left is +X
const MEN = [['jacketHat', 'b_man2'], ['jacketHat', 'b_man3'], ['coatHat', 'b_man1'], ['coatHat', 'b_man2'], ['coatHat', 'b_man3'], ['coat', 'b_man1'], ['coat', 'b_man2'], ['coat', 'b_man3'], ['varsity', 'f_man1'], ['varsity', 'f_man1'], ['butler', 'butler256'], ['jacketHat', 'b_man1']];
const WOMEN = [['womanCoat', 'b_wom1'], ['womanCoat', 'b_wom2'], ['womanFlares', 'b_wom2'], ['womanFlares', 'b_wom1'], ['womanSkirt', 'b_wom3'], ['womanSkirt', 'female03'], ['womanSkirt', 'b_wom1'], ['womanSuit', 'b_wom3'], ['womanSuit', 'female03'], ['womanSuit', 'b_wom1'], ['womanSuit', 'b_wom2']];
/** The player is the mesh 'hero' with its own texture (tools/build-hero.py). Change it here to recast. */
export const CAST = { hero: ['hero'], cop: ['cop', 'copnu'], agent: ['agent', 'fbi'], tac: ['swat', 'swat'], soldier: ['soldier', 'army'], thug: ['varsity', 'f_man1'], boss: ['coatHat', 'b_man2'], contact: ['coatHat', 'b_man3'] };
MEN.forEach((m, i) => { CAST['man' + i] = m; }); WOMEN.forEach((m, i) => { CAST['woman' + i] = m; });
export const randomCivilian = () => Math.random() < .55 ? 'man' + Math.floor(Math.random() * MEN.length) : 'woman' + Math.floor(Math.random() * WOMEN.length);
let PEDS = null, ANIM = null, mat = null; const cache = new Map();
export async function loadCharacters(base) {
  const j = f => fetch(base + f).then(r => { if (!r.ok) throw new Error(f + ' ' + r.status); return r; });
  const [pj, pb, aj, ab, tex] = await Promise.all([j('peds.json').then(r => r.json()), j('peds.bin').then(r => r.arrayBuffer()), j('anims.json').then(r => r.json()), j('anims.bin').then(r => r.arrayBuffer()), new THREE.TextureLoader().loadAsync(base + 'peds.png')]);
  PEDS = { ...pj, data: new Int16Array(pb) }; ANIM = { clips: aj.clips, data: new Int16Array(ab) }; tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; mat = lampLit(new THREE.MeshLambertMaterial({ map: tex }));
  for (const m of Object.values(pj.meshes)) if (m.tex) { const t = await new THREE.TextureLoader().loadAsync(base + m.tex); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; m.mat = lampLit(new THREE.MeshLambertMaterial({ map: t })); }
}
export const clipLength = n => ANIM.clips[n][2];
/** Unpacks one rigged person and points its UVs at the chosen texture's atlas cell. */
function pedGeometry(mesh, texture) {
  const m = PEDS.meshes[mesh], [o, n] = m.v, D = PEDS.data, own = !!m.tex, cell = own ? 0 : PEDS.cells[texture], div = own ? 1 : 4, cu = cell % 4, cv = Math.floor(cell / 4), p = new Float32Array(n * 3), q = new Float32Array(n * 3), u = new Float32Array(n * 2), si = new Uint8Array(n * 4), sw = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) { const a = o + i * 11; for (let k = 0; k < 3; k++) { p[i * 3 + k] = D[a + k] / 10000; q[i * 3 + k] = D[a + 3 + k] / 32000; } u[i * 2] = (cu + D[a + 6] / 32000) / div; u[i * 2 + 1] = (cv + 1 - D[a + 7] / 32000) / div; si[i * 4] = D[a + 8]; si[i * 4 + 1] = D[a + 9]; sw[i * 4] = D[a + 10]; sw[i * 4 + 1] = 255 - D[a + 10]; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(q, 3)); g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(D.slice(m.i[0], m.i[0] + m.i[1]).buffer), 1)); return g;
}

export function geometryFor(look) { if (!cache.has(look)) cache.set(look, pedGeometry(...CAST[look])); return cache.get(look); }
const matFor = look => PEDS.meshes[CAST[look][0]].mat || mat;
/** Writes frame data for a clip at time t into q (13 quaternions) and h (hip offset). */
function sample(name, t, loop, q, h) {
  const [o, n, d] = ANIM.clips[name], D = ANIM.data; let f = (loop ? ((t % d) + d) % d : Math.max(0, Math.min(d, t))) / d * (n - 1); const i = Math.min(n - 2, Math.floor(f)), k = f - i; let a = (o + i) * 55, b = a + 55;
  for (let j = 0; j < 3; j++) h[j] = (D[a + j] + (D[b + j] - D[a + j]) * k) / 1000; a += 3; b += 3; for (let j = 0; j < 52; j++) q[j] = (D[a + j] + (D[b + j] - D[a + j]) * k) / 32767;
}
const GRIP = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0));
const GRIP_INV = new THREE.Quaternion().setFromRotationMatrix(GRIP).invert();
/** Aiming stances: [clip, held moment in seconds, where the left hand goes on the gun (barrel +X, top +Y; none = one-handed), how far to dip a model whose barrel is not level]. */
const AIM = {
  pistol: ['aimPistol', .55], uzi: ['aimPistol', .55], ak47: ['aimRifle', .5, [.32, .0, -.02]], m16: ['aimRifle', .5, [.34, .05, 0]], shotgun: ['aimPump', 1.27, [.4, .03, 0]],
  sniper: ['aimSniper', .75, [.32, .03, -.02]], flame: ['aimPump', .63, [.28, -.07, .02], -.37], rocket: ['aimRifle', .5, [.2, .0, 0]],
};
const DOWN = new THREE.Vector3(0, -1, 0), qs = Array.from({ length: 9 }, () => new THREE.Quaternion()), vs = Array.from({ length: 7 }, () => new THREE.Vector3()), RIGHT = new THREE.Vector3(1, 0, 0), WB = new THREE.Matrix4();
const getQ = (a, i, q) => q.set(a[i * 4], a[i * 4 + 1], a[i * 4 + 2], a[i * 4 + 3]), putQ = (a, i, q) => { a[i * 4] = q.x; a[i * 4 + 1] = q.y; a[i * 4 + 2] = q.z; a[i * 4 + 3] = q.w; };
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)); export { wrap };
const G = {}, H = {}, FQ = new Float32Array(52), FH = new Float32Array(3), TQ = new THREE.Quaternion(), TE = new THREE.Euler(), pick = a => a[Math.floor(Math.random() * a.length)];
function mix(a, b, k, o, from, to) { for (let j = from * 4; j < to * 4; j += 4) { const s = a[j] * b[j] + a[j + 1] * b[j + 1] + a[j + 2] * b[j + 2] + a[j + 3] * b[j + 3] < 0 ? -k : k, r = 1 - k; const x = a[j] * r + b[j] * s, y = a[j + 1] * r + b[j + 1] * s, z = a[j + 2] * r + b[j + 2] * s, w = a[j + 3] * r + b[j + 3] * s, l = 1 / (Math.hypot(x, y, z, w) || 1); o[j] = x * l; o[j + 1] = y * l; o[j + 2] = z * l; o[j + 3] = w * l; } }
export class Character {
  constructor(game, look = randomCivilian()) {
    this.game = game;
    this.bones = BONES.map(n => { const b = new THREE.Bone(); b.name = n; return b; }); this.rest = [];
    PAR.forEach((p, i) => { const b = this.bones[i], a = AT[i], q = p < 0 ? [0, 0, 0] : AT[p]; b.position.set(a[0] - q[0], a[1] - q[1], a[2] - q[2]); this.rest.push(b.position.clone()); if (p >= 0) this.bones[p].add(b); });
    this.mesh = new THREE.SkinnedMesh(geometryFor(look), matFor(look)); this.mesh.add(this.bones[0]); this.mesh.updateMatrixWorld(true); this.mesh.bind(new THREE.Skeleton(this.bones)); this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.6);
    this.hand = new THREE.Group(); this.hand.position.set(0, -.3, .02); this.bones[6].add(this.hand);
    this.mesh.rotation.order = 'YXZ'; this.pos = this.mesh.position; this.vel = new THREE.Vector3(); this.q0 = new Float32Array(52); this.q1 = new Float32Array(52); this.h0 = new Float32Array(3); this.h1 = new Float32Array(3); this.out = new Float32Array(52); this.reset(look);
  }
  reset(look) {
    if (look) { this.look = look; this.woman = look.startsWith('woman'); this.mesh.geometry = geometryFor(look); this.mesh.material = matFor(look); } this.vel.set(0, 0, 0); this.yaw = 0; this.health = 100; this.armor = 0; this.state = 'foot'; this.phase = Math.random() * 6; this.ground = true; this.fall = 0; this.fallDir = 1; this.downT = 0; this.dead = false; this.vehicle = null; this.attack = null; this.aiming = false; this.aimPitch = 0; this.speed = 0; this.crouch = 0; this.weapon = 'fist'; this.hurtT = 0; this.corpseT = 0; this.onFire = 0; this.groundY = 0; this.mesh.visible = true; this.twoHand = false; this.cower = this.handsUp = this.combat = this.cuffed = false; this.gesture = null; this.gait = null; this.cur = { n: 'idle', t: Math.random() * 3, loop: true, rate: 1 }; this.prev = null; this.fade = 1; this.fadeT = .2; this.aimW = 0; this.recoil = 0; this.flinch = null; this.runOver = 0; this.gone = false; this.mesh.scale.setScalar(1); this.mesh.rotation.set(0, 0, 0); this.seq = null; this.seat = 0; this.passenger = false; this.riding = false; this.target = null; this.strafing = false; this.stamina = 100; this.airT = 0; this.equip('fist'); return this;
  }
  /** Put a weapon model in the right hand. The supplied models have the grip at the origin, barrel along +X, top along +Y. */
  equip(id) {
    this.weapon = id; const W = this.game.weapons, d = W?.def(id); this.twoHand = !!d?.two; const g = W?.geo(id);
    if (g && !this.wmesh) { this.wmesh = new THREE.Mesh(g, W.mat); this.wmesh.setRotationFromMatrix(GRIP); this.hand.add(this.wmesh); } if (this.wmesh) { this.wmesh.visible = !!g; this.wmesh.position.set(0, 0, 0); if (g) this.wmesh.geometry = g; }
  }
  muzzle(o) { const m = this.game.weapons.meta[this.weapon]?.muzzle; this.mesh.updateWorldMatrix(true, true); return m && this.wmesh ? this.wmesh.localToWorld(o.set(...m)) : this.hand.localToWorld(o.set(0, -.1, 0)); }
  // ---- vehicles. Seats: 0 driver, 1 front right, 2 rear left, 3 rear right
  sit(v, seat = 0) { this.vehicle = v; this.seat = seat; this.passenger = seat > 0; if (seat) v.passengers.push(this); else v.driver = this; this.state = 'drive'; this.seq = null; this.aiming = false; this.attack = null; this.vel.set(0, 0, 0); if (this.wmesh) this.wmesh.visible = false; this.play('carSit', { loop: true, fade: .01 }); this.followSeat(); }
  followSeat() { const v = this.vehicle; if (!v) { this.state = 'foot'; return; } const s = v.model.seat, i = this.seat, big = i > 1 && (v.T.cls === 'van' || v.T.cls === 'truck' || v.T.cls === 'tank'); this.mesh.visible = !big && v.T.cls !== 'tank'; v.local((i % 2 ? -1 : 1) * s.x, s.y - .95 + (v.T.cls === 'bike' ? -.02 : 0), s.z - (i > 1 ? .95 : 0), this.pos); this.yaw = v.yaw; this.mesh.rotation.copy(v.root.rotation); }
  /** Plays clips one after another at the car door. steps: [{clip, door, up, at}] - up lifts the body to seat height during the clip. */
  runSeq(v, steps, done) { this.state = 'enter'; this.seq = { v, steps: [...steps], done, t: 0, d: 0, up0: 0, up1: 0 }; this.vel.set(0, 0, 0); this.aiming = false; this.attack = null; if (this.wmesh) this.wmesh.visible = false; this.nextStep(true); }
  nextStep(first) {
    const q = this.seq, s = q.steps.shift(); if (!s) { const h = this.h1, c = Math.cos(this.yaw), n = Math.sin(this.yaw), dx = h[0], dz = h[2]; this.seq = null; if (this.wmesh) this.wmesh.visible = !!this.game.weapons.geo(this.weapon); q.done?.(); if (this.state === 'enter') { this.pos.x += dx * c + dz * n; this.pos.z += -dx * n + dz * c; this.state = 'foot'; this.prev = null; this.cur = { n: 'idle', t: 0, loop: true, rate: 1 }; } return; }
    const r = s.rate || 1; q.t = q.d = clipLength(s.clip) / r; q.up0 = s.up0 ?? q.up1; q.up1 = s.up1 ?? q.up0; if (s.door !== undefined) q.v.doorWant = s.door; s.at?.(); this.play(s.clip, { rate: r, fade: first ? .12 : .06 });
  }
  updateSeq(dt) { const q = this.seq, v = q.v; if (v.gone || v.dead) { this.seq = null; this.state = 'foot'; this.vehicle = null; return; } const k = 1 - q.t / q.d; v.doorPoint(this.pos); this.pos.y += q.up0 + (q.up1 - q.up0) * k; this.yaw = v.yaw; this.mesh.rotation.copy(v.root.rotation); this.groundY = v.pos.y; if ((q.t -= dt) <= 0) this.nextStep(); }
  /** Get out: with the door animation, or at once when forced (crash, wreck, arrest). */
  leaveVehicle(force = false, done) {
    const v = this.vehicle; if (!v) return; if (v.driver === this) v.driver = null; const i = v.passengers.indexOf(this); if (i >= 0) v.passengers.splice(i, 1); this.vehicle = null; this.mesh.visible = true; const side = this.seat % 2 ? -1 : 1;
    if (!force && this.seat === 0 && v.door) { const up = v.model.seat.y - .464; this.runSeq(v, [{ clip: 'carOut', door: 1, up0: up, up1: 0 }, { clip: 'carClose', door: 1, at: () => setTimeout(() => { v.doorWant = 0; }, 350) }], () => { v.doorWant = 0; done?.(); }); return; }
    v.local(side * (v.T.wid / 2 + .55), 0, v.model.seat.z - (this.seat > 1 ? .95 : 0), this.pos); const g = this.game.world.groundAt(this.pos.x, this.pos.y + .3, this.pos.z, 1.2, 2.5); if (g) this.pos.y = g.y; this.state = 'foot'; this.passenger = false; this.yaw = v.yaw; this.mesh.rotation.set(0, this.yaw, 0); this.ground = true; this.prev = null; this.cur = { n: 'idle', t: 0, loop: true, rate: 1 }; if (this.wmesh) this.wmesh.visible = !!this.game.weapons.geo(this.weapon); done?.();
  }
  /** Handles every state in which the mind has no say. Returns true when the character is free to act. */
  body(dt) {
    if (this.hurtT > 0) this.hurtT -= dt; const s = this.state;
    if (s === 'drive') { this.followSeat(); return this.vehicle && !this.dead; } if (s === 'enter') { this.updateSeq(dt); return false; } if (s === 'down') { this.updateDown(dt); return false; } if (s === 'getup') { this.updateGetup(dt); return false; } if (s === 'drown') return false;
    if (this.dead) { this.knock(0, 0, 0, 1e9, 'collapse'); return false; } return true;
  }
  drown() { if (this.dead) return; this.health = 0; this.dead = true; this.state = 'drown'; this.onDeath?.(null, 'drown'); }
  get alive() { return !this.dead; }
  get chestY() { return this.pos.y + (this.state === 'down' ? .3 : 1.25); }
  /** Feet physics: wish velocity in m/s. Slides along walls, steps up kerbs, sticks to slopes. */
  move(dt, wx, wz, accel = 14) {
    const w = this.game.world, p = this.pos, v = this.vel, k = 1 - Math.exp(-(this.ground ? accel : 2) * dt); v.x += (wx - v.x) * k; v.z += (wz - v.z) * k; v.y -= CFG.GRAVITY * dt; this.step(dt, w, p, v); this.speed = Math.hypot(v.x, v.z);
  }
  step(dt, w, p, v) {
    const d = Math.hypot(v.x, v.z) * dt, n = Math.min(6, Math.max(1, Math.ceil(d / .28))), h = dt / n; this.hitWall = 0;
    for (let i = 0; i < n; i++) {
      p.x += v.x * h; p.z += v.z * h;
      for (const oy of [.78, 1.45]) { G.x = p.x; G.y = p.y + oy; G.z = p.z; const deep = w.col.sphere(G, .34, H); if (deep) { p.x = G.x; p.z = G.z; const vn = v.x * H.nx + v.z * H.nz; if (vn < 0) { this.hitWall = Math.max(this.hitWall, -vn); v.x -= vn * H.nx; v.z -= vn * H.nz; } } }
    }
    const was = this.ground; p.y += v.y * dt; const g = w.groundAt(p.x, p.y, p.z, was ? .62 : .5 + Math.max(0, -v.y * dt), was && v.y <= 0 ? .55 : .02);
    if (g && v.y <= .01) { const impact = -v.y; p.y = g.y; v.y = 0; this.ground = true; this.groundY = g.y; if (!was && impact > 11) this.landed?.(impact); }
    else { this.ground = false; if (v.y < -55) v.y = -55; if (p.y < -400) this.killed?.('fall'); }
  }
  landed(i) { this.hurt((i - 11) * 9, null, 'fall'); if (i > 15 && !this.dead) this.knock(0, 0, 0, 1.4); }
  /** Throws the body; the clip matches the direction it was hit from. clip overrides it. */
  knock(vx, vy, vz, t = 2, clip = null) {
    if (this.state === 'drive') return; const was = this.state === 'down', f = vx * Math.sin(this.yaw) + vz * Math.cos(this.yaw), r = -vx * Math.cos(this.yaw) + vz * Math.sin(this.yaw), v = Math.hypot(vx, vz);
    clip ??= v < .5 ? pick(['collapse', 'koStomach', 'koLegL']) : Math.abs(f) > Math.abs(r) ? (f > 0 ? pick(['kdF', 'skidF']) : pick(v > 6 ? ['skidB', 'koFront'] : ['kdB', 'koFront', 'koChest'])) : v > 5 ? (r > 0 ? 'spinR' : 'spinL') : r > 0 ? 'kdR' : 'kdL';
    this.state = 'down'; this.downT = Math.max(t, clipLength(clip)); this.vel.set(vx, vy, vz); this.ground = false; this.attack = null; this.gesture = null; this.aiming = false; if (!was) { this.faceDown = /F$|spin/.test(clip); this.play(clip, { fade: .08 }); }
  }
  hurt(n, by, how = 'hit') {
    if (this.dead || n <= 0) return; this.hurtT = .3; if (this.state === 'foot' && how !== 'car' && !this.attack) this.flinch = { n: by?.pos ? this.sideHit(by.pos) : 'hitChest', t: 0 }; if (this.armor > 0 && how !== 'fall') { const a = Math.min(this.armor, n); this.armor -= a; n -= a; } this.health -= n; this.onHurt?.(n, by, how); if (this.health <= 0) { this.health = 0; this.die(by, how); }
  }
  sideHit(p) { const a = wrap(Math.atan2(p.x - this.pos.x, p.z - this.pos.z) - this.yaw); return Math.abs(a) < .8 ? 'hitF' : Math.abs(a) > 2.3 ? 'hitB' : a > 0 ? 'hitL' : 'hitR'; }
  die(by, how) {
    this.dead = true; this.corpseT = 0; this.onDeath?.(by, how); if (this.state === 'drive') return;
    if (this.state === 'down') { if (this.ground) this.play(this.faceDown ? 'floorHitF' : 'floorHit', { fade: .1 }); } else { const b = by?.pos, d = b ? Math.hypot(this.pos.x - b.x, this.pos.z - b.z) || 1 : 1; this.knock(b ? (this.pos.x - b.x) / d * 1.6 : 0, 1, b ? (this.pos.z - b.z) / d * 1.6 : 0, 1e9, how === 'bullet' ? (b && this.sideHit(b) === 'hitF' ? pick(['koFront', 'koFace', 'koStomach', 'koChest']) : null) : null); } this.downT = 1e9;
  }
  /** Knocked-down motion: tumble, slide, then get up. */
  updateDown(dt) {
    const v = this.vel; v.y -= CFG.GRAVITY * dt; if (this.ground) { const f = Math.exp(-5 * dt); v.x *= f; v.z *= f; } this.step(dt, this.game.world, this.pos, v); this.fall = Math.min(1, this.fall + dt * 4.5); this.downT -= dt;
    if (this.downT <= 0 && this.ground && !this.dead) { this.state = 'getup'; this.getT = clipLength(this.faceDown ? 'getupF' : 'getup') - .1; this.play(this.faceDown ? 'getupF' : 'getup', { fade: .2 }); }
  }
  updateGetup(dt) { this.vel.x = this.vel.z = 0; this.move(dt, 0, 0); this.fall = Math.max(0, this.fall - dt); if ((this.getT -= dt) <= 0) this.state = 'foot'; }
  play(n, { loop = false, rate = 1, fade = .16, t = 0, restart = true } = {}) { const c = this.cur; if (c.n === n && !restart) { c.rate = rate; return; } this.prev = this.fade < .4 && this.prev ? this.prev : c; this.cur = { n, loop, rate, t }; this.fade = 0; this.fadeT = fade; }
  /** Start an action clip that owns the whole body until it ends. hit: fraction of the clip at which it lands. */
  act(clip, rate = 1, hit = .4, data = {}) { this.attack = { clip, rate, t: 0, d: clipLength(clip) / rate, hit, ...data }; this.play(clip, { rate, fade: .07 }); }
  chooseClip() {
    const s = this.state, v = this.speed, G_ = this.gait || {};
    if (s === 'down' || s === 'getup' || s === 'enter') return; if (s === 'drown') return this.play('drown', { loop: true, restart: false });
    if (s === 'drive') { const st = this.vehicle?.steer || 0, n = this.passenger ? 'carSitP' : this.vehicle?.fwd < -1 ? 'driveBack' : st > .25 ? 'driveR' : st < -.25 ? 'driveL' : 'carSit'; return this.play(n, { loop: n.startsWith('carSit'), restart: false, fade: .22 }); }
    if (this.attack) return; if (this.cuffed || this.handsUp) return this.play('handsUp', { restart: false }); if (this.cower) return this.play('cower', { restart: false });
    if (!this.ground) { this.airT = (this.airT || 0) + 1; if (this.airT > 4) return this.play(this.vel.y < -9 ? 'fallAir' : 'air', { loop: this.vel.y < -9, restart: false, fade: .12 }); } else { if (this.airT > 14 && v < 2) this.gesture = 'land'; this.airT = 0; }
    if (this.gesture) { if (this.cur.n !== this.gesture) this.play(this.gesture, { loop: this.gestureLoop }); if (v > .6 || (!this.gestureLoop && this.cur.t >= clipLength(this.gesture))) this.gesture = null; else return; }
    const rocket = this.weapon === 'rocket'; if (v < .25 && this.aiming && AIM[this.weapon]) return this.play(AIM[this.weapon][0], { t: AIM[this.weapon][1], rate: 0, restart: false, fade: .14 }); if (v < .25) return this.play(this.combat && !this.aiming ? 'guard' : rocket ? 'idleRocket' : this.twoHand ? 'idleArmed' : this.woman ? 'idleW' : this.stamina < 12 ? 'idleTired' : 'idle', { loop: true, restart: false, fade: .2 });
    let n, a = this.strafing ? wrap(Math.atan2(this.vel.x, this.vel.z) - this.yaw) : 0;
    if (this.strafing && Math.abs(a) > .8) n = Math.abs(a) > 2.35 ? 'back' : a > 0 ? 'left' : 'right';
    else n = v < 3.1 ? (rocket ? 'walkRocket' : G_.walk || 'walk') : v < 7.4 || rocket ? (rocket ? 'runRocket' : this.twoHand ? 'runArmed' : G_.run || 'run') : G_.sprint || 'sprint';
    const cs = ANIM.clips[n][3] || 1.5, sync = this.cur.loop && ANIM.clips[this.cur.n][3] ? (this.cur.t / clipLength(this.cur.n)) % 1 * clipLength(n) : 0; this.play(n, { loop: true, rate: Math.min(2.4, v / cs), restart: false, t: sync, fade: .2 });
  }
  animate(dt) {
    this.chooseClip(); const c = this.cur, p = this.prev, O = this.out, B = this.bones; c.t += dt * c.rate; const at = this.attack; if (at) { at.t += dt; if (!at.done && at.t >= at.d * at.hit) { at.done = true; at.onHit?.(); } if (at.t >= at.d) this.attack = null; }
    sample(c.n, c.t, c.loop, this.q1, this.h1); let hx = this.h1[0], hy = this.h1[1], hz = this.h1[2], src = this.q1; this.fade = Math.min(1, this.fade + dt / this.fadeT);
    if (p && this.fade < 1) { p.t += dt * p.rate; sample(p.n, p.t, p.loop, this.q0, this.h0); const k = this.fade * this.fade * (3 - 2 * this.fade); hx = this.h0[0] + (hx - this.h0[0]) * k; hy = this.h0[1] + (hy - this.h0[1]) * k; hz = this.h0[2] + (hz - this.h0[2]) * k; mix(this.q0, this.q1, k, O, 0, 13); src = O; } else if (src !== O) O.set(src);
    if (this.flinch) { const f = this.flinch, d = f.d || Math.min(.45, clipLength(f.n)); f.t += dt; if (f.t >= d || this.state !== 'foot') this.flinch = null; else { sample(f.n, f.t * (f.d ? clipLength(f.n) / d : 1), false, FQ, FH); mix(O, FQ, f.d ? Math.min(1, f.t * 8, (d - f.t) * 8) : Math.sin(f.t / d * Math.PI) * .8, O, 1, 7); } }
    // aiming owns the arms so the gun can follow the camera's pitch while the legs keep their clip
    this.aimW += ((this.aiming && this.state === 'foot' && !this.attack ? 1 : 0) - this.aimW) * Math.min(1, dt * 16); if (this.recoil > 0) this.recoil -= dt * 8;
    const S = (b, x, y, z) => { TQ.setFromEuler(TE.set(x, y, z)); FQ[b * 4] = TQ.x; FQ[b * 4 + 1] = TQ.y; FQ[b * 4 + 2] = TQ.z; FQ[b * 4 + 3] = TQ.w; };
    if (this.aimW > .02 && AIM[this.weapon] && !this.flinch?.d) { this.aimPose(O); mix(O, FQ, this.aimW, O, 1, 7); this.hand.quaternion.identity().slerp(qs[8], this.aimW); if (this.weapon === 'rocket') this.wmesh?.position.set(0, -.05, .1).applyMatrix4(GRIP).multiplyScalar(this.aimW); } else this.hand.quaternion.identity();
    if (this.state === 'drive' && this.vehicle?.T.cls === 'bike') { S(0, .5, 0, 0); S(1, .22, 0, 0); S(2, -.6, 0, 0); for (const [a, f, t, n, o, k] of [[3, 4, 7, 8, 11, 1], [5, 6, 9, 10, 12, -1]]) { S(a, -1.5, 0, k * .16); S(f, -.45, 0, 0); S(t, -1.75, 0, k * .2); S(n, 1.75, 0, 0); S(o, .1, 0, 0); } O.set(FQ); hx = hy = hz = 0; }
    for (let i = 0; i < 13; i++) B[i].quaternion.set(O[i * 4], O[i * 4 + 1], O[i * 4 + 2], O[i * 4 + 3]).normalize(); const r = this.rest[0]; B[0].position.set(r.x + hx, r.y + hy, r.z + hz); if (this.state !== 'drive' && this.state !== 'enter') this.mesh.rotation.set(0, this.yaw, 0); if (this.state !== 'down' && this.state !== 'getup') this.fall = Math.max(0, this.fall - dt * 2.4);
  }
  /** Upper body from the weapon's own aiming clip, tilted to the aim. The gun is then pointed exactly down the line of fire and the left hand put on it. Fills FQ[1..6] and qs[8] (hand). */
  aimPose(O) {
    const [clip, t, fore, dip] = AIM[this.weapon], R = this.rest, [hips, tilt, chest, armR, foreR, gun, up, low, hand] = qs, [sh, grip, to, elbow, dir, pole, tmp] = vs; sample(clip, t, false, FQ, FH); tilt.setFromAxisAngle(RIGHT, -this.aimPitch - Math.max(0, this.recoil) * .07);
    chest.copy(tilt).multiply(getQ(FQ, 0, up)).multiply(getQ(FQ, 1, low)); putQ(FQ, 1, up.copy(getQ(O, 0, hips)).invert().multiply(chest));        // same torso heading whatever the legs are doing
    armR.copy(chest).multiply(getQ(FQ, 5, up)); foreR.copy(armR).multiply(getQ(FQ, 6, up)); const y = -Math.sin(-this.aimPitch), z = Math.cos(this.aimPitch); gun.setFromRotationMatrix(WB.set(0, 0, -1, 0, y, z, 0, 0, z, -y, 0, 0, 0, 0, 0, 1)); if (dip) gun.multiply(up.setFromAxisAngle(tmp.set(0, 0, 1), dip));
    hand.copy(foreR).invert().multiply(gun).multiply(GRIP_INV); if (!fore) return;
    grip.copy(R[5]).applyQuaternion(chest).add(tmp.copy(R[6]).applyQuaternion(armR)).add(tmp.copy(this.hand.position).applyQuaternion(foreR)); sh.copy(R[3]).applyQuaternion(chest); to.set(...fore).applyQuaternion(gun).add(grip).sub(sh);
    const a = R[4].length(), b = .3, l = Math.min(a + b - .005, to.length()), k = (a * a - b * b + l * l) / (2 * l); dir.copy(to).normalize(); pole.set(.55, -1, 0).addScaledVector(dir, -pole.dot(dir)).normalize(); elbow.copy(dir).multiplyScalar(k).addScaledVector(pole, Math.sqrt(Math.max(0, a * a - k * k)));
    up.setFromUnitVectors(tmp.copy(R[4]).normalize(), pole.copy(elbow).normalize()); low.setFromUnitVectors(DOWN, to.setLength(l).sub(elbow).normalize()); putQ(FQ, 4, hips.copy(up).invert().multiply(low)); putQ(FQ, 3, hips.copy(chest).invert().multiply(up));
  }
  shadow() { if (this.state !== 'drive' && this.mesh.visible) this.game.fx.shadow(this.pos.x, this.groundY, this.pos.z, .95 + this.fall * .5, .95 + this.fall * .9, this.yaw); }
  face(yaw, dt, rate = 12) { this.yaw = wrap(this.yaw + wrap(yaw - this.yaw) * (1 - Math.exp(-rate * dt))); }
}
