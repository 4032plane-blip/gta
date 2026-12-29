// Third-person player: on foot, combat stance, vehicle entry/jacking, knockdown, and the orbit camera.
import * as THREE from 'three';
import { Human } from './humans.js';
const T = new THREE.Vector3(), D = new THREE.Vector3(), F = new THREE.Vector3();
/** States: foot | walkto | entering | driving | exiting | dead | busted */
export class Player extends Human {
  constructor(G) { super(G, 'player', 0, 0, 0); this.state = 'foot'; this.pos.copy(G.world.spawn); this.yaw = Math.PI; this.camYaw = this.yaw; this.camPitch = .18; this.armor = 0; this.stamina = 100; this.cash = 250; this.camDist = 4.6; this.lookIdle = 9; this.combo = 0; this.regen = 0; G.humans.push(this); G.camera.position.copy(this.pos).add(new THREE.Vector3(0, 3, 5)); }
  setState(s) { this.state = s; this.stT = 0; }
  update(dt) {
    const G = this.G, I = G.input; this.stT = (this.stT || 0) + dt; this.aim = false; if (this.punch) { this.punch += dt * (this.gun === 'bat' ? 2.4 : 3.4); if (this.punch >= 1) this.punch = 0; } if (this.kick) { this.kick += dt * 2.6; if (this.kick >= 1) this.kick = 0; } if (this.throwT) { this.throwT += dt * 3; if (this.throwT >= 1) this.throwT = 0; }
    if (this.state === 'dead' || this.state === 'busted') { if (this.state === 'dead') this.updateDown(dt); else { this.pose = 'hands'; this.vel.set(0, 0, 0); this.step(dt); } return; }
    if (this.state === 'driving') return this.drive(dt, I);
    if (this.state === 'walkto') return this.walkTo(dt, I); if (this.state === 'entering') return this.entering(dt); if (this.state === 'exiting') return this.exiting(dt);
    if (this.updateDown(dt)) return;
    if (I.hit('enter')) { const v = G.vehicles.nearest(this.pos, 4.6, v => !v.wreck); if (v) { this.target = v; this.setState('walkto'); return; } }
    this.foot(dt, I);
  }
  foot(dt, I) {
    const G = this.G, W = G.weapons, w = W.current; let mx = I.x, mz = I.y, m = Math.min(1, Math.hypot(mx, mz)); this.aim = I.down('aim') && w.type !== 'melee' || (I.down('fire') && !['melee', 'throw'].includes(w.type)); if (w.scope && I.down('aim')) this.scoped = true; else this.scoped = false;
    const sprint = I.down('sprint') && m > .3 && !this.aim && this.stamina > 0 && !this.winded; this.stamina = Math.max(0, Math.min(100, this.stamina + (sprint ? -13 : 11) * dt)); if (this.stamina <= 0) this.winded = true; if (this.stamina > 25) this.winded = false;
    const max = sprint ? 7.6 : this.aim ? 2.1 : m > .6 && !I.down('walk') ? 4.1 : 1.8, s = m > .08 ? max * Math.max(.4, m) : 0, a = this.camYaw + Math.atan2(-mx, mz), k = this.grounded ? 12 : 2;
    this.vel.x += (Math.sin(a) * s - this.vel.x) * Math.min(1, dt * k); this.vel.z += (Math.cos(a) * s - this.vel.z) * Math.min(1, dt * k); if (this.punch && this.grounded) this.vel.multiplyScalar(.9);
    if (this.aim) { this.turn(this.camYaw, dt, 20); this.aimPitch = -this.camPitch + .06; } else if (m > .08) this.turn(a, dt, 11);
    if (I.hit('jump') && this.grounded) { this.vy = 6.6; this.grounded = false; this.G.audio.play('step'); }
    this.gun = w.model; this.pose = this.grounded ? '' : 'air'; const ph = Math.floor(this.phase / Math.PI); this.step(dt); if (this.grounded && ph !== Math.floor(this.phase / Math.PI) && this.speed > 1) G.audio.play('step', Math.min(.5, this.speed * .06));
    if (this.landing > 11) { const d = (this.landing - 11) * 7; this.landing = 0; this.hurt(d, null, 'fall'); if (!this.dead) this.knock(this.vel.x, this.vel.z, 1); } else this.landing = 0;
    for (const p of G.world.propsNear(this.pos.x, this.pos.z, .75)) { const dx = this.pos.x - p.x, dz = this.pos.z - p.z, l = Math.hypot(dx, dz) || 1, r = p.type === 'crate' ? .8 : .5; if (l < r && Math.abs(p.y - this.pos.y) < 1) { this.pos.x = p.x + dx / l * r; this.pos.z = p.z + dz / l * r; } }
    for (const v of G.vehicles.list) { const dx = this.pos.x - v.pos.x, dz = this.pos.z - v.pos.z; if (dx * dx + dz * dz > 30 || Math.abs(this.pos.y - v.pos.y) > 1.4) continue; const f = dx * v.fx + dz * v.fz, r = -dx * v.fz + dz * v.fx, ex = v.spec.len / 2 + .35 - Math.abs(f), er = v.spec.wid / 2 + .35 - Math.abs(r); if (ex > 0 && er > 0) { if (er < ex) { this.pos.x += -v.fz * Math.sign(r) * er; this.pos.z += v.fx * Math.sign(r) * er; } else { this.pos.x += v.fx * Math.sign(f) * ex; this.pos.z += v.fz * Math.sign(f) * ex; } } }
    W.control(dt, I);
  }
  // --- vehicles
  walkTo(dt, I) {
    const v = this.target; if (!v.active || v.wreck || this.stT > 3.5 || (Math.hypot(I.x, I.y) > .5 && this.stT > .3) || this.downT > 0) { this.setState('foot'); return; }
    v.doorPos(T); D.subVectors(T, this.pos); D.y = 0; const l = D.length(); if (l < .45 || (this.stT > 1.6 && l < 1.8)) { this.pos.x = T.x; this.pos.z = T.z; this.yaw = v.yaw - Math.PI / 2; this.vel.set(0, 0, 0); this.setState('entering'); this.phase0 = false; v.input.throttle = 0; v.held = true; this.G.audio.at('door', this.pos); return; }
    D.multiplyScalar(5 / l); this.vel.x = D.x; this.vel.z = D.z; this.turn(Math.atan2(D.x, D.z), dt); this.step(dt); v.doorPos(T); if (v.speed > 8) this.setState('foot');
  }
  entering(dt) {
    const v = this.target, t = this.stT, jack = v.driver || this.jacking; if (!v.active || v.wreck || this.downT > 0) { v.held = false; this.jacking = false; this.setState('foot'); return; }
    v.input.throttle = 0; v.input.brake = 1; v.vel.multiplyScalar(.9); v.doorPos(this.pos); this.yaw = v.yaw - Math.PI / 2; this.pose = 'open'; this.speed = 0; v.door.visible = true; v.door.rotation.y = Math.min(1, t / .35) * 1.15;
    const end = jack ? 1.25 : .75; if (jack && t > .45 && v.driver) { // pull the driver out
      this.jacking = true; const n = this.G.traffic.eject(v, true); if (n) n.knock(v.fz * 3.5, -v.fx * 3.5, 1.5); this.G.audio.at('grunt', this.pos); this.G.police.crime(v.spec.bar ? 45 : 15, this.pos); this.G.stats.jacked++; }
    if (t > end - .3) { this.pose = 'sit'; const k = (t - end + .3) / .3; this.pos.x += -v.fz * k * 1.1; this.pos.z += v.fx * k * 1.1; }
    if (t > end) { this.jacking = false; if (!jack && v.locked && !v.owned) { v.alarm = 9; this.G.traffic.scare(v.pos, 16); } this.board(v); }
  }
  board(v) { v.held = false; v.door.visible = false; v.driver = this; v.owned = true; v.locked = false; v.siren = false; v.ai = null; v.occupants = 1; this.vehicle = v; this.setState('driving'); this.G.audio.at('door', this.pos); this.G.ui.vehicleName(v.spec.name); this.G.audio.engine(true); this.G.missions.onEnter(v); }
  drive(dt, I) {
    const v = this.vehicle, G = this.G, i = v.input; i.throttle = I.y; i.steer = I.x; i.hand = I.down('jump'); i.brake = 0; this.pos.copy(v.pos); this.yaw = v.yaw; this.speed = 0; this.stamina = Math.min(100, this.stamina + 12 * dt);
    if (I.hit('horn')) { if (v.spec.bar) v.siren = !v.siren; else { v.horn(); G.traffic.honked(v); } }
    if (v.spec.tank) { v.turretYaw = Math.atan2(Math.sin(this.camYaw - v.yaw), Math.cos(this.camYaw - v.yaw)); if (I.down('fire')) G.weapons.tankShot(v, this); } else G.weapons.driveBy(dt, I);
    G.audio.rev(v); if (I.hit('enter') && !v.air) { if (v.speed > 13) { this.exitNow(); this.knock(v.vel.x * .7, v.vel.z * .7, 2.5); this.hurt(v.speed * .9, null, 'fall'); } else { v.input.throttle = 0; this.setState('exiting'); } }
  }
  exiting(dt) { const v = this.vehicle; if (!v) return this.setState('foot'); this.pos.copy(v.pos); v.input.brake = 1; v.input.throttle = 0; v.door.visible = true; v.door.rotation.y = Math.min(1, this.stT / .3) * 1.15; if (this.stT > .5) { v.door.visible = false; this.exitNow(); this.G.audio.at('door', this.pos); } }
  exitNow() { const v = this.vehicle; if (!v) return; this.vehicle = null; v.driver = null; v.occupants = 0; v.door.visible = false; Object.assign(v.input, { throttle: 0, steer: 0, brake: 0, hand: false }); const w = this.G.world; let done = false; for (const s of [1, -1, 1.4]) { const d = v.spec.wid / 2 + .6; T.set(v.pos.x + v.fz * d * s, v.pos.y, v.pos.z - v.fx * d * s); const c = T.clone(); if (w.collider.push(c, T.y + 1, .4) < .25 && w.ground(T.x, T.z, T.y + 1) > T.y - 3) { this.pos.copy(T); done = true; break; } } if (!done) { this.pos.copy(v.pos); this.pos.y += v.spec.hgt; } this.yaw = v.yaw; this.vel.set(0, 0, 0); this.setState('foot'); this.G.audio.engine(false); }
  // --- damage
  hurt(n, from, how = 'gun') { if (this.state === 'dead' || this.state === 'busted' || this.G.state !== 'play') return; if (how !== 'fall' && how !== 'drown' && this.armor > 0) { const a = Math.min(this.armor, n); this.armor -= a; n -= a; } this.G.ui.hurtFlash(); super.hurt(n, from, how); }
  onHurt(from, how) { if (how === 'blast' && !this.vehicle) this.knock(0, 0, 3); if (['walkto', 'entering'].includes(this.state) && this.downT > 0) { if (this.target) { this.target.held = false; this.target.door.visible = false; } this.setState('foot'); } }
  onDie(from, how) { if (this.vehicle) this.exitNow(); this.vel.set(0, 0, 0); this.setState('dead'); this.G.wasted(how); }
  // --- camera
  updateCamera(dt) {
    const G = this.G, I = G.input, c = G.camera, v = this.vehicle, sens = this.scoped ? .0006 : .0024; this.camYaw -= I.dx * sens; this.camPitch = Math.max(-.75, Math.min(1.15, this.camPitch + I.dy * sens)); this.lookIdle = I.dx || I.dy ? 0 : this.lookIdle + dt;
    const lerpA = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
    if (v && this.lookIdle > 1.1) { const back = v.forward < -3 ? Math.PI : 0; this.camYaw = lerpA(this.camYaw, v.yaw + back, Math.min(1, dt * 3.2)); this.camPitch += (.2 - this.camPitch) * Math.min(1, dt * 2); } else if (!v && this.lookIdle > 2.2 && this.speed > 2 && !this.aim) this.camYaw = lerpA(this.camYaw, this.yaw, Math.min(1, dt * 1.1));
    const cp = Math.cos(this.camPitch); F.set(Math.sin(this.camYaw) * cp, -Math.sin(this.camPitch), Math.cos(this.camYaw) * cp); const eye = v ? v.spec.hgt + .55 : 1.6;
    if (this.scoped) { c.position.set(this.pos.x, this.pos.y + 1.62, this.pos.z).addScaledVector(F, .35); c.lookAt(T.copy(c.position).add(F)); this.fov(c, G.weapons.zoom, dt * 3); return; }
    const want = v ? v.spec.len * .85 + 3.4 + v.speed * .045 : this.aim ? 2.5 : 4.6; this.camDist += (want - this.camDist) * Math.min(1, dt * 7);
    T.set(this.pos.x, this.pos.y + eye, this.pos.z); if (!v) { const s = this.aim ? .62 : .25; T.x += -Math.cos(this.camYaw) * s; T.z += Math.sin(this.camYaw) * s; } if (this.camY === undefined || Math.abs(this.camY - T.y) > 4) this.camY = T.y; this.camY += (T.y - this.camY) * Math.min(1, dt * 14); T.y = this.camY;
    D.copy(F).negate(); const h = G.world.ray(T, D, this.camDist + .35), d = h ? Math.max(.6, h.dist - .35) : this.camDist; this.camReal = d < (this.camReal ?? 9) ? d : (this.camReal ?? d) + (d - this.camReal) * Math.min(1, dt * 5); c.position.copy(T).addScaledVector(D, this.camReal); const g = G.world.ground(c.position.x, c.position.z, c.position.y + .6); if (c.position.y < g + .3) c.position.y = g + .3;
    if (G.shakeAmt > 0) { c.position.x += (Math.random() - .5) * G.shakeAmt; c.position.y += (Math.random() - .5) * G.shakeAmt; c.position.z += (Math.random() - .5) * G.shakeAmt; } c.lookAt(T.addScaledVector(F, 12)); this.fov(c, 62 + (v ? Math.min(16, v.speed * .32) : this.aim ? -8 : 0), dt);
  }
  fov(c, f, dt) { if (c.aspect < 1) f += 14; c.fov += (f - c.fov) * Math.min(1, dt * 6); c.updateProjectionMatrix(); }
}
