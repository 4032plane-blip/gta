// Every person in the city is drawn from three shared InstancedMeshes, posed by a tiny forward-kinematics rig.
import * as THREE from 'three';
const MAX = 56, V = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = new THREE.Vector3(), C = new THREE.Color();
const mk = () => new THREE.Matrix4(), root = mk(), torso = mk(), up = mk(), lo = mk(), T = mk(), hand = mk(), part = mk();
const joint = (out, parent, x, y, z, rx, ry, rz) => out.multiplyMatrices(parent, T.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz, 'YXZ')), S.set(1, 1, 1)));
export const GUNS = { // held-weapon boxes [w,h,l, y,z, colour]
  bat: [[.06, .06, .85, 0, .38, 0x9a7446]], pistol: [[.05, .13, .06, -.03, 0, 0x2b2b2b], [.05, .06, .24, .05, .08, 0x3a3d40]], smg: [[.06, .2, .07, -.06, .04, 0x26282a], [.07, .1, .36, .05, .1, 0x33373a]],
  shotgun: [[.06, .1, .35, 0, -.1, 0x6b4527], [.05, .06, .75, .04, .35, 0x2f3235]], rifle: [[.06, .11, .32, 0, -.12, 0x6b4527], [.06, .09, .7, .03, .28, 0x2a2d2f], [.05, .22, .09, -.12, .18, 0x3b3128]],
  sniper: [[.06, .11, .4, 0, -.12, 0x3c4435], [.05, .05, .95, .04, .42, 0x24272a], [.06, .06, .28, .13, .15, 0x16181a]], grenade: [[.1, .13, .1, 0, .03, 0x4b5a3a]], firebomb: [[.09, .22, .09, .04, .03, 0x7a8f4c]], rocket: [[.15, .15, 1.2, .1, .1, 0x4d5a45], [.2, .2, .2, .1, .72, 0x7d3b2a]] };

export class HumanRenderer {
  constructor(scene) {
    const m = new THREE.MeshLambertMaterial(); const inst = (g, n) => { const i = new THREE.InstancedMesh(g, m, n); i.frustumCulled = false; i.setColorAt(0, C.set(0xffffff)); scene.add(i); i.count = 0; return i; };
    this.box = inst(new THREE.BoxGeometry(1, 1, 1), MAX * 12); this.limb = inst(new THREE.CylinderGeometry(.5, .38, 1, 7).translate(0, -.5, 0), MAX * 8); this.ball = inst(new THREE.IcosahedronGeometry(.5, 1), MAX * 3);
  }
  begin() { this.box.count = this.limb.count = this.ball.count = 0; }
  put(mesh, parent, x, y, z, sx, sy, sz, color) { if (mesh.count >= mesh.instanceMatrix.count) return; part.multiplyMatrices(parent, T.compose(V.set(x, y, z), Q.identity(), S.set(sx, sy, sz))); mesh.setMatrixAt(mesh.count, part); mesh.setColorAt(mesh.count, C.set(color)); mesh.count++; }
  /** h: {pos,yaw,look,phase,speed,pose,t,fall,aim,punch,gun}. look: {skin,hair,top,legs,shoe,hat} */
  draw(h) {
    const L = h.look, run = Math.min(1, h.speed / 6), w = Math.sin(h.phase) * (.25 + .65 * run) * Math.min(1, h.speed), c = Math.cos(h.phase), f = h.fall || 0, k = f * f * (3 - 2 * f);
    const crouch = h.pose === 'sit' ? .42 : h.pose === 'cower' ? .35 : 0, bob = Math.abs(c) * .05 * run;
    root.compose(V.set(h.pos.x, h.pos.y + k * .18, h.pos.z), Q.setFromEuler(E.set(k * (h.fallDir ?? -1) * 1.5, h.yaw, 0, 'YXZ')), S.set(1, 1, 1));
    const hip = .92 - crouch + bob * .5;
    // legs
    for (const s of [-1, 1]) {
      let a = -w * s, b = Math.max(0, Math.sin(h.phase * 1 + (s > 0 ? 2 : 2 + Math.PI))) * (.4 + run) * Math.min(1, h.speed);
      if (h.pose === 'sit') { a = -1.45; b = 1.3; } else if (h.pose === 'cower') { a = -1.1; b = 1.7; } else if (h.pose === 'air') { a = s * .5 - .2; b = .8; } else if (h.pose === 'fall') { a = s * .3 * k; b = .5 * k; }
      if (h.kick && s > 0) { a = -1.5 * Math.sin(h.kick * Math.PI); b = .1; }
      joint(up, root, s * .11, hip, 0, a, 0, s * .03); this.put(this.limb, up, 0, 0, 0, .19, .46, .2, L.legs);
      joint(lo, up, 0, -.44, 0, b, 0, 0); this.put(this.limb, lo, 0, 0, 0, .15, .42, .16, L.legs); this.put(this.box, lo, 0, -.44, .05, .12, .1, .28, L.shoe);
    }
    // torso
    const lean = run * .16 + (h.pose === 'cower' ? .7 : 0); joint(torso, root, 0, hip, 0, lean, w * .12 + (h.punch ? Math.sin(h.punch * Math.PI) * .5 * (h.hand ? 1 : -1) : 0), 0);
    this.put(this.box, torso, 0, .05, 0, .34, .16, .22, L.legs); this.put(this.box, torso, 0, .32, 0, .42, .42, .25, L.top); if (L.vest) this.put(this.box, torso, 0, .33, 0, .45, .36, .3, L.vest);
    this.put(this.box, torso, 0, .57, 0, .13, .1, .13, L.skin); this.put(this.ball, torso, 0, .73, .01, .25, .3, .27, L.skin); this.put(this.ball, torso, 0, .79, -.03, .27, .24, .27, L.hair);
    if (L.hat) { this.put(this.box, torso, 0, .87, 0, .29, .1, .3, L.hat); this.put(this.box, torso, 0, .83, .16, .24, .03, .14, L.hat); }
    // arms
    const pitch = h.aimPitch || 0, long = h.gun && !['pistol', 'bat', 'grenade', 'firebomb', 'smg'].includes(h.gun);
    for (const s of [1, -1]) { // s=-1 is the character's right hand
      const R = s < 0; let a = w * s * .9, b = -.25 - run * 1.1, y = 0, z = s * .08;
      if (h.pose === 'sit') { a = -1; b = -.5; } else if (h.pose === 'cower') { a = -2.3; b = -1.6; } else if (h.pose === 'fall') { a = -.4 * k; z = s * 1.1 * k; b = -.3; } else if (h.pose === 'hands') { a = -2.9; b = -.2; } else if (h.pose === 'open') { if (R) { a = -1.4; b = -.2; } }
      else if (h.aim && (R || h.gun !== 'pistol')) { a = -1.52 - pitch - lean; b = R ? 0 : -.25; y = R ? 0 : -.55; z = 0; if (long && R) b = -.35, a += .35; }
      else if (long) { a = -.55; b = -1.2; y = R ? 0 : -.5; }
      if (h.punch && (h.hand ? s > 0 : R)) { const t = Math.sin(h.punch * Math.PI); a = -.6 - t * .95; b = -1.6 * (1 - t); if (h.gun === 'bat') { a = -2.6 + (1 - h.punch) * -.2 + h.punch * 2.1; b = -.3; } }
      if (h.throwT && R) { a = -2.8 + h.throwT * 2; b = -.3; }
      joint(up, torso, s * .27, .5, 0, a, y, z); this.put(this.limb, up, 0, .03, 0, .15, .33, .16, L.top); joint(lo, up, 0, -.29, 0, b, 0, 0); this.put(this.limb, lo, 0, 0, 0, .12, .3, .12, L.sleeve ?? L.skin); this.put(this.ball, lo, 0, -.32, 0, .11, .13, .12, L.skin);
      if (R && GUNS[h.gun]) { hand.multiplyMatrices(lo, T.compose(V.set(0, -.34, .02), Q.setFromEuler(E.set(Math.PI / 2, 0, 0)), S.set(1, 1, 1))); for (const g of GUNS[h.gun]) this.put(this.box, hand, 0, g[3], g[4], g[0], g[1], g[2], g[5]); }
    }
  }
  end() { for (const m of [this.box, this.limb, this.ball]) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; } }
}
const pick = a => a[Math.random() * a.length | 0];
export const LOOKS = {
  ped: () => ({ skin: pick([0xc99873, 0x8d5f42, 0xe0b492, 0x5f3f2c, 0xb07d58]), hair: pick([0x231b16, 0x4a3322, 0x7d6748, 0x8a8a86, 0x15151a]), top: pick([0x6d7d78, 0x9c5a3c, 0x3f5560, 0xa89468, 0x5b4a5c, 0x7f8a5a, 0xb9ab90, 0x833f3a]), legs: pick([0x33404d, 0x4a4238, 0x2a2b2f, 0x6a6252]), shoe: pick([0x231f1c, 0x5a4a3a, 0x8b867c]), sleeve: Math.random() < .6 ? undefined : pick([0x3f5560, 0x4a4238]), hat: Math.random() < .2 ? pick([0x3a4a46, 0x7a4430]) : 0 }),
  player: () => ({ skin: 0xb98560, hair: 0x2b211b, top: 0x2f6f6b, sleeve: 0x2f6f6b, vest: 0xb0723a, legs: 0x3a3631, shoe: 0x6b4a30 }),
  cop: () => ({ skin: pick([0xc99873, 0x8d5f42, 0xe0b492]), hair: 0x231b16, top: 0xb7ad92, sleeve: 0xb7ad92, legs: 0x25443f, shoe: 0x1c1c1c, hat: 0x25443f }),
  tac: () => ({ skin: 0xb98560, hair: 0x25302e, top: 0x2b3734, sleeve: 0x2b3734, vest: 0x1b2221, legs: 0x2b3734, shoe: 0x151515, hat: 0x1b2221 }),
  agent: () => ({ skin: pick([0xc99873, 0x8d5f42]), hair: 0x1b1613, top: 0x4b3540, sleeve: 0x4b3540, legs: 0x3a2932, shoe: 0x111111 }),
  army: () => ({ skin: pick([0xc99873, 0x8d5f42]), hair: 0x2b211b, top: 0x6e6a48, sleeve: 0x6e6a48, vest: 0x4d4b34, legs: 0x5d5a40, shoe: 0x2b241b, hat: 0x4d4b34 }),
  gang: () => ({ skin: pick([0xc99873, 0x8d5f42, 0xe0b492]), hair: 0x1b1613, top: 0x8f8b84, sleeve: 0xc7a13c, vest: 0xc7a13c, legs: 0x2a2b2f, shoe: 0x231f1c }),
};
let uid = 1;
export class Human {
  constructor(G, kind, x, y, z) { this.G = G; this.id = uid++; this.kind = kind; this.look = LOOKS[kind](); this.pos = new THREE.Vector3(x, y, z); this.vel = new THREE.Vector3(); this.yaw = Math.random() * 6.28; this.phase = Math.random() * 6; this.speed = 0; this.hp = this.maxHp = 100; this.pose = ''; this.fall = 0; this.downT = 0; this.dead = false; this.gun = null; this.vy = 0; this.grounded = true; this.frame = this.id % 4; }
  /** Move with collision and gravity. detail=false skips wall checks (far or on-rails walkers). */
  step(dt, detail = true) {
    const w = this.G.world, p = this.pos; p.x += this.vel.x * dt; p.z += this.vel.z * dt;
    if (detail) w.collider.push(p, p.y + 1, .38);
    if (detail || (this.G.tick + this.id) % 6 === 0) this.gy = w.ground(p.x, p.z, p.y + .75);
    const g = this.gy ?? p.y;
    if (p.y > g + .3 || this.vy > 0) { this.vy -= 20 * dt; p.y += this.vy * dt; this.grounded = false; if (p.y <= g && this.vy <= 0) { this.landing = -this.vy; p.y = g; this.vy = 0; this.grounded = true; } }
    else { p.y += (g - p.y) * Math.min(1, dt * 16); this.vy = 0; this.grounded = true; }
    this.speed = Math.hypot(this.vel.x, this.vel.z); this.phase += this.speed * dt * (this.speed > 3 ? 1.75 : 2.6);
    if (w.drowning(p) && !this.dead) { this.G.fx.splash(p.x, w.waterY, p.z); this.hp = 0; this.die(null, 'drown'); }
  }
  knock(vx, vz, up = 3) { this.downT = Math.max(this.downT, 1.7); this.vel.set(vx, 0, vz); this.vy = up; this.pose = 'fall'; const f = Math.sin(this.yaw) * vx + Math.cos(this.yaw) * vz; this.fallDir = f > 0 ? 1 : -1; }
  updateDown(dt) { if (this.downT <= 0 && !this.dead) return false; this.downT -= dt; const up = !this.dead && this.downT < .5; this.fall += ((up ? 0 : 1) - this.fall) * Math.min(1, dt * 8); if (this.grounded) this.vel.multiplyScalar(Math.exp(-5 * dt)); this.pose = 'fall'; this.step(dt); if (this.downT <= 0 && !this.dead) { this.fall = 0; this.pose = ''; } return true; }
  turn(yaw, dt, rate = 10) { let d = yaw - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); this.yaw += d * Math.min(1, dt * rate); }
  hurt(n, from, how = 'gun') { if (this.dead) return; this.hp -= n; this.lastHit = { from, how, t: this.G.clockTotal }; if (this.hp <= 0) this.die(from, how); else this.onHurt?.(from, how); }
  die(from, how) { if (this.dead) return; this.dead = true; this.deadT = 0; this.pose = 'fall'; this.aim = false; this.punch = 0; this.onDie?.(from, how); this.G.missions?.onDeath(this, from, how); }
}
