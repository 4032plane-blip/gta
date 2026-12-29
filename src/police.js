// Law enforcement: crime heat -> 1-6 stars, foot officers, pursuit driving, roadblocks, helicopter, tactical, Bureau, army.
import * as THREE from 'three';
import { CFG } from './config.js';
import { Ped, Route } from './traffic.js';
import { driveTo, HELI, paint, glassMat } from './vehicles.js';
import { wrap } from './characters.js';
const R = Math.random, pick = a => a[Math.floor(R() * a.length)], T = {}, V = new THREE.Vector3(), O = new THREE.Vector3(), D = new THREE.Vector3();
const HEAT = { shoot: 3, assault: 6, jack: 12, hitPed: 10, kill: 20, fire: 18, hitCop: 34, ramCop: 9, killCop: 55, explosion: 42 }, MINOR = new Set(['shoot', 'assault', 'jack', 'hitPed']);
export const STARS = [0, 15, 55, 130, 240, 370, 520];
/** cars = how many pursue, mix = weighted vehicle types, gun = officers shoot on sight, skill = driving and aim */
const LEVEL = [null, { cars: 1, mix: ['patrol'], gun: false, skill: .7 }, { cars: 2, mix: ['patrol'], gun: true, skill: .8 }, { cars: 3, mix: ['patrol'], gun: true, skill: 1 },
  { cars: 4, mix: ['tacvan', 'tacvan', 'patrol'], gun: true, skill: 1.05 }, { cars: 4, mix: ['bureau', 'bureau', 'bureau', 'tacvan'], gun: true, skill: 1.2 }, { cars: 5, mix: ['troop', 'tank', 'troop', 'bureau'], gun: true, skill: 1.2 }];
const CREW = { patrol: ['cop', 2], tacvan: ['tac', 4], bureau: ['agent', 4], troop: ['soldier', 4], tank: ['soldier', 1] }, KIT = { cop: ['pistol', 100, 0], tac: ['m16', 100, 70], agent: ['uzi', 110, 50], soldier: ['m16', 130, 90] };

export class Cop extends Ped {
  setup() { super.setup(); this.cop = true; this.kind = CREW_KIND(this.look); const [w, h, a] = KIT[this.kind]; this.gun = w; this.health = h; this.armor = a; this.brave = true; this.cash = 0; this.home = null; this.sees = false; this.lookT = R() * .3; this.shotT = 1; this.burst = 0; this.gait = { walk: 'walk', run: this.gun === 'm16' ? 'runArmed' : 'run', sprint: 'sprint' }; this.pace = 1.4; return this; }
  scare() { }
  decide() { }
  onHurt(n, by) { if (by?.isPlayer) this.game.police.crime('hitCop', this.pos); }
  onDeath(by, how) { this.brain = 'dead'; if (by?.isPlayer) this.game.police.crime('killCop', this.pos); this.game.missions?.onEvent('kill', { victim: this, by, how }); this.game.pickups.drop('weapon', this.pos.x, this.pos.y, this.pos.z, this.gun); }
  update(dt) {
    const g = this.game, P = g.police, pl = g.player, hot = P.stars > 0 && !pl.dead && !g.frozen; if (this.riding) return this.rappel(dt); if (!this.body(dt)) { this.aiming = false; if (this.dead) this.corpseT += dt; return; } if (this.state === 'drive') return;
    if (!hot) { this.aiming = this.strafing = false; if (this.weapon !== 'fist') this.equip('fist'); this.combat = false; this.brain = 'walk'; const q = super.update; return q.call(this, dt); }
    const p = this.pos, t = pl.vehicle ? pl.vehicle.pos : pl.pos, dx = t.x - p.x, dz = t.z - p.z, d = Math.hypot(dx, dz), armed = LEVEL[P.stars].gun || this.kind !== 'cop' || pl.shotAtCop > 0; if ((this.lookT -= dt) < 0) { this.lookT = .3; this.sees = d < 65 && g.world.clear(p.x, p.y + 1.55, p.z, t.x, t.y + 1.2, t.z); } if (this.sees) P.seen(this);
    if (this.weapon !== (armed ? this.gun : 'bat')) this.equip(armed ? this.gun : 'bat'); if (this.wmesh) this.wmesh.scale.setScalar(!armed ? .62 : 1);
    let wx = 0, wz = 0, run = 5.6 + LEVEL[P.stars].skill * .5; const want = armed ? (this.kind === 'cop' ? 11 : 16) : 1.0;
    // back to the car if the suspect drives off
    const h = this.home; if (pl.vehicle && d > 28 && h && !h.dead && !h.gone && h.upright !== false && (!h.driver || h.driver.cop)) { const q = Math.hypot(h.pos.x - p.x, h.pos.z - p.z); if (q < 3) { const seats = [h.driver, ...h.passengers].filter(Boolean).map(o => o.seat); for (let i = 0; i < 4; i++) if (!seats.includes(i)) { this.sit(h, i); h.ai ??= P.chaser(h); break; } return; } if (q < 45) { wx = (h.pos.x - p.x) / q * run; wz = (h.pos.z - p.z) / q * run; this.aiming = this.strafing = false; this.go(dt, wx, wz); return; } }
    if (armed && this.sees && d < 45) {
      this.aiming = d < 34; this.aimPitch = Math.atan2(t.y + 1.1 - p.y - 1.4, d); this.face(Math.atan2(dx, dz), dt, 9); const near = d < want * .6; if (d > want) { wx = dx / d * run * .75; wz = dz / d * run * .75; } else { this.side = this.side || (R() < .5 ? 1 : -1); if (R() < dt * .5) this.side *= -1; const k = near ? -1.4 : 0; wx = -dz / d * this.side * 1.5 + dx / d * k; wz = dx / d * this.side * 1.5 + dz / d * k; } this.strafing = true;
      if ((this.shotT -= dt) < 0 && this.aiming && this.aimW > .7 && !g.frozen) { const w = g.weapons.def(this.gun); if (this.burst <= 0) this.burst = w.auto ? 4 + Math.floor(R() * 4) : 2; const miss = .035 * d * (1 + pl.speed_() * .09) / LEVEL[P.stars].skill; V.set(t.x + (R() - .5) * miss * 2, t.y + 1.1 + (R() - .5) * miss, t.z + (R() - .5) * miss * 2); g.weapons.fire(this, this.gun, V, { spread: 1.3, dmg: .32 }); this.shotT = --this.burst > 0 ? Math.max(.11, w.rate) : .8 + R() * 1.3; }
    } else {
      this.aiming = this.strafing = false; if (this.sees || d < 8) { if (d > want) { wx = dx / d * run; wz = dz / d * run; } this.track = null; } else { if (!this.track || (this.trackT -= dt) < 0) { this.trackT = 2 + R(); const nav = g.world.nav, a = nav.nearest(p.x, p.z, p.y), b = nav.nearest(t.x, t.z, t.y), ea = nav.edges[a.edge], eb = nav.edges[b.edge], q = nav.path(a.t < .5 ? ea.a : ea.b, b.t < .5 ? eb.a : eb.b); this.track = q ? q.map(i => nav.nodes[i]) : []; } const n = this.track[0]; if (n) { const x = n.x - p.x, z = n.z - p.z, l = Math.hypot(x, z); if (l < 3) this.track.shift(); wx = x / l * run; wz = z / l * run; } else { wx = dx / d * run; wz = dz / d * run; } }
      if (!armed && d < 1.7 && Math.abs(t.y - p.y) < 1.6) { this.face(Math.atan2(dx, dz), dt, 12); P.collar(dt * (pl.vehicle ? .6 : 1)); if (!pl.vehicle && pl.state === 'foot' && pl.speed > 2 && !this.attack && (this.hitT = (this.hitT || 0) - dt) < 0) { this.hitT = 1; g.weapons.swing(this, 'fist', 0); } if (pl.vehicle && pl.vehicle.speed < 1.5 && P.collarT > 1.1) P.arrest(this); else if (!pl.vehicle && P.collarT > .75) P.arrest(this); }
    }
    this.go(dt, wx, wz);
  }
  go(dt, wx, wz) { if (this.hitWall > .5) { this.stuck += dt; const s = this.dodge ??= R() < .5 ? 1 : -1, x = wx; wx = wx * .3 - wz * s; wz = wz * .3 + x * s; if (this.stuck > 1.6) { this.stuck = 0; this.dodge = -s; if (this.ground) this.vel.y = 6.2; } } this.move(dt, wx, wz, 10); if (!this.aiming && this.speed > .5) this.face(Math.atan2(this.vel.x, this.vel.z), dt, 10); if (this.game.world.drowning(this.pos)) this.gone = true; }
  /** Sliding down the helicopter's rope. */
  rappel(dt) { const h = this.game.police.heli; if (!h || h.dead) { this.riding = false; this.knock(0, 0, 0, 2); return; } this.pos.y -= 6.5 * dt; this.vel.set(0, 0, 0); this.ground = false; this.airT = 10; const g = this.game.world.groundAt(this.pos.x, this.pos.y + .5, this.pos.z, .4, 1); if (g && this.pos.y - g.y < .25) { this.pos.y = g.y; this.riding = false; this.ground = true; h.busy = false; } else if (this.pos.y < h.pos.y - 60) this.riding = false; }
}
const CREW_KIND = l => l === 'cop' || l === 'tac' || l === 'agent' || l === 'soldier' ? l : 'cop';

class Heli {
  constructor(game) {
    this.game = game; const m = HELI, c = paint('#1c2a44'); this.root = new THREE.Group(); this.root.rotation.order = 'YXZ'; this.root.add(new THREE.Mesh(m.body, c)); if (m.glass) this.root.add(new THREE.Mesh(m.glass, glassMat())); this.rotor = new THREE.Mesh(m.turret, c); this.rotor.position.set(...m.rotor); this.tail = new THREE.Mesh(m.tailMesh, c); this.tail.position.set(...m.tail.at); this.root.add(this.rotor, this.tail); this.pos = this.root.position; this.vel = new THREE.Vector3();
    this.cone = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 18, 1, true).translate(0, -.5, 0), new THREE.MeshBasicMaterial({ color: 0xfff4d0, transparent: true, opacity: .07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })); this.cone.renderOrder = 4; this.rope = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, -1, 0)]), new THREE.LineBasicMaterial({ color: 0x222222 })); this.rope.visible = false; game.scene.add(this.root, this.cone, this.rope);
    const p = game.focus, a = R() * 6.28; this.pos.set(p.x + Math.cos(a) * 170, p.y + 60, p.z + Math.sin(a) * 170); this.health = 520; this.dead = false; this.a = a; this.roof = -99; this.roofT = 0; this.shotT = 3; this.dropT = 6; this.yaw = 0; this.busy = false; this.lit = p.clone();
  }
  damage(n, by) { if (this.dead) return; this.health -= n; this.by = by; if (this.health <= 0) { this.dead = true; this.t = 0; this.cone.visible = this.rope.visible = false; this.game.fx.explosion(this.pos.x, this.pos.y, this.pos.z, .8); this.game.audio.explosion(this.pos); if (by?.isPlayer) { this.game.police.crime('killCop', this.pos); this.game.missions?.onEvent('heliDown', {}); } } }
  update(dt) {
    const g = this.game, p = this.pos; this.rotor.rotation.y += dt * (this.dead ? 9 : 32); this.tail.rotation.x += dt * 40;
    if (this.dead) { this.vel.y -= 13 * dt; this.yaw += dt * 5; p.addScaledVector(this.vel, dt); this.root.rotation.set(.3, this.yaw, .4); g.fx.smoke(p.x, p.y + 1, p.z, 1.6, 1); g.fx.flame(p.x, p.y + 1, p.z, 1); const gr = g.world.groundAt(p.x, p.y + 2, p.z, 2, 4); if ((gr && p.y < gr.y + 1) || p.y < g.world.seaY || (this.t += dt) > 12) { g.weapons.explode(p.x, p.y + 1, p.z, 10, 160, this.by); return false; } return true; }
    const f = g.focus, P = g.police, on = P.stars >= 3; if (!on && Math.hypot(p.x - f.x, p.z - f.z) > 220) return false; if ((this.roofT -= dt) < 0) { this.roofT = .35; const h = g.world.groundAt(p.x + this.vel.x, 420, p.z + this.vel.z, 0, 480); this.roof = h ? h.y : -99; }
    this.a += dt * (this.busy ? 0 : .22); const rad = this.busy ? 0 : g.player.vehicle ? 10 : 19, tx = on ? f.x + Math.cos(this.a) * rad : p.x + 100, tz = on ? f.z + Math.sin(this.a) * rad : p.z, ty = Math.max(f.y + (this.busy ? 19 : 25), this.roof + 9);
    const gx = tx - p.x, gz = tz - p.z, d = Math.hypot(gx, gz), sp = Math.min(on ? 46 : 30, d * .9), k = 1 - Math.exp(-1.6 * dt); if (!this.busy || d > 12) { this.vel.x += ((d > .1 ? gx / d * sp : 0) - this.vel.x) * k; this.vel.z += ((d > .1 ? gz / d * sp : 0) - this.vel.z) * k; } else { this.vel.x *= 1 - k; this.vel.z *= 1 - k; } this.vel.y += (Math.max(-9, Math.min(12, (ty - p.y) * 1.1)) - this.vel.y) * k; p.addScaledVector(this.vel, dt);
    const s = Math.hypot(this.vel.x, this.vel.z), look = s > 9 ? Math.atan2(this.vel.x, this.vel.z) : Math.atan2(f.x - p.x, f.z - p.z); this.yaw = wrap(this.yaw + wrap(look - this.yaw) * (1 - Math.exp(-1.7 * dt))); this.root.rotation.set(Math.min(.32, s * .011), this.yaw, Math.max(-.3, Math.min(.3, wrap(look - this.yaw) * -.3)));
    // searchlight
    this.lit.lerp(f, 1 - Math.exp(-2.2 * dt)); const n = g.world.night, L = this.lit, sees = on && Math.hypot(L.x - f.x, L.z - f.z) < 6 && g.world.clear(p.x, p.y - 1, p.z, f.x, f.y + 1.4, f.z); if (sees) P.seen(this); this.cone.visible = n > .25 && on; if (this.cone.visible) { D.set(L.x - p.x, L.y - p.y, L.z - p.z); const l = D.length(); this.cone.position.set(p.x, p.y - .6, p.z); this.cone.quaternion.setFromUnitVectors(V.set(0, -1, 0), D.normalize()); this.cone.scale.set(3.6, l, 3.6); this.cone.material.opacity = .1 * n; g.fx.glow(L.x, L.y + .3, L.z, 8, 1, .95, .8, .5 * n); }
    if (Math.floor(g.time * 2) % 2) g.fx.glow(p.x, p.y + .4, p.z - .5, 1, 1, .1, .1, .9);
    if (P.stars >= 4 && sees && d < 70 && (this.shotT -= dt) < 0 && !g.frozen) { this.shotT = this.n > 0 ? .11 : 2.4; this.n = this.n > 0 ? this.n - 1 : 7; O.set(p.x + Math.sin(this.yaw) * 1.5, p.y + .6, p.z + Math.cos(this.yaw) * 1.5); D.set(f.x + (R() - .5) * 2.6 - O.x, f.y + 1 - O.y, f.z + (R() - .5) * 2.6 - O.z).normalize(); const h = g.weapons.trace(O, D, 120, null, 3); g.fx.tracer(O, h); g.fx.muzzle(O.x, O.y, O.z); g.audio.shot('m16', p); if (h.kind === 'actor' && h.obj.isPlayer) h.obj.hurt(7, this, 'bullet'); else if (h.kind === 'car') { h.obj.damage(22, null); g.fx.sparks(h.x, h.y, h.z, 3); } else if (h.kind) g.fx.dust(h.x, h.y, h.z, 2); }
    // rope team
    if (P.stars >= 4 && !g.player.vehicle && (this.dropT -= dt) < 0 && P.cops.length < P.maxCops) { if (!this.busy) { this.busy = true; this.team = 3; this.teamT = 1.5; } else if (this.vel.length() < 5 && (this.teamT -= dt) < 0) { const y = g.world.groundAt(p.x, p.y - 2, p.z, 0, 40); if (y) { const c = P.addCop('tac', p.x + (R() - .5), p.y - 1.5, p.z + (R() - .5)); c.riding = true; c.state = 'foot'; } this.teamT = 1.6; if (--this.team <= 0) { this.dropT = 34; setTimeout(() => { this.busy = false; }, 3500); } } }
    this.rope.visible = this.busy && this.vel.length() < 6; if (this.rope.visible) { this.rope.position.set(p.x, p.y, p.z); this.rope.scale.y = Math.max(1, p.y - f.y); } return true;
  }
  remove() { this.game.scene.remove(this.root, this.cone, this.rope); }
}

export class Police {
  constructor(game) { this.game = game; this.stars = 0; this.heat = 0; this.cops = []; this.pool = []; this.heli = null; this.heliT = 0; this.unseen = 0; this.spawnT = 0; this.blockT = 14; this.spikes = []; this.collarT = 0; this.crimes = {}; this.flash = 0; this.maxCops = CFG.LOW ? 9 : 14; this.spikeGeo = new THREE.BoxGeometry(1, .07, .7); this.spikeMat = new THREE.MeshLambertMaterial({ color: 0x24262a }); this.off = false; }
  get evading() { return this.stars > 0 && this.unseen > 2.5; }
  // ------------------------------------------------------------ heat
  crime(kind, pos) {
    if (this.off) return; const g = this.game, now = g.time, last = this.crimes[kind] ?? -9, gap = { shoot: 1.2, ramCop: 1, hitCop: .7, hitPed: .4 }[kind] || .1; if (now - last < gap) return; this.crimes[kind] = now; if (kind === 'hitCop' || kind === 'killCop' || kind === 'shoot') g.player.shotAtCop = kind === 'shoot' ? g.player.shotAtCop : 20;
    const near = this.cops.some(c => !c.dead && Math.hypot(c.pos.x - pos.x, c.pos.z - pos.z) < 55); if (MINOR.has(kind) && !near && this.stars === 0) { const w = g.traffic.peds.some(p => !p.dead && p.state !== 'drive' && Math.hypot(p.pos.x - pos.x, p.pos.z - pos.z) < 32); if (!w || R() < .35) return; }
    this.add(HEAT[kind] || 5); if (this.stars) this.unseen = Math.min(this.unseen, 1);
  }
  add(n) { this.heat = Math.min(640, this.heat + n); let s = 0; while (s < 6 && this.heat >= STARS[s + 1]) s++; if (s > this.stars) { this.stars = s; this.flash = 3; this.unseen = 0; this.game.audio.star(); this.game.missions?.onEvent('wanted', { stars: s }); } }
  set(n) { this.stars = Math.max(0, Math.min(6, n)); this.heat = this.stars ? STARS[this.stars] + 4 : 0; this.unseen = 0; this.flash = 2; if (!this.stars) { this.heat = 0; this.collarT = 0; for (const v of this.game.vehicles.list) if (v.ai?.chase) { v.siren = false; } } }
  lose(n = 1) { this.set(this.stars - n); }
  seen() { this.unseen = 0; }
  collar(dt) { const p = this.game.player; if (p.dead || this.stars >= 4) return; if (p.vehicle ? p.vehicle.speed < 1.5 : p.speed < 2 || p.state === 'down') { this.collarT += dt; this.collarF = .25; } }
  arrest() { this.collarT = 0; this.game.busted(); }
  reset() { this.set(0); for (const c of this.cops) this.game.scene.remove(c.mesh); this.pool.push(...this.cops); this.cops = []; this.heli?.remove(); this.heli = null; for (const s of this.spikes) this.game.scene.remove(s.m); this.spikes = []; for (const v of [...this.game.vehicles.list]) if (v.ai?.chase) this.game.vehicles.remove(v); this.unseen = 0; this.game.player.shotAtCop = 0; }

  // ------------------------------------------------------------ units
  addCop(look, x, y, z) { const c = (this.pool.pop() || new Cop(this.game, look)).reset(look).setup(); c.leg = null; c.mission = c.riding = false; c.track = null; c.pos.set(x, y, z); c.groundY = y; this.game.scene.add(c.mesh); this.cops.push(c); return c; }
  chaser(v) { return { chase: true, t: 0, still: 0, rev: 0, route: null, shot: 3, tactic: R() < .5 ? 1 : -1 }; }
  unit(key, x, y, z, yaw) { const v = this.game.vehicles.spawn(key, x, y, z, yaw), [look, n] = CREW[key]; v.ai = this.chaser(v); v.siren = !!v.T.siren; for (let i = 0; i < n && this.cops.length < this.maxCops + 4; i++) { const c = this.addCop(look, x, y, z); c.home = v; c.sit(v, i); } return v; }
  spawnUnit() {
    const g = this.game, n = g.traffic.ring(); if (!n) return; if (!g.traffic.free(n.x, n.z, 9)) return; let key = pick(LEVEL[this.stars].mix); if (key === 'tank' && g.vehicles.list.filter(v => v.key === 'tank' && !v.dead && v.ai).length >= (CFG.LOW ? 1 : 2)) key = 'troop'; const s = (g.focus.x - n.x) * n.dx + (g.focus.z - n.z) * n.dz > 0 ? 1 : -1, y = g.world.groundAt(n.x, n.y + 1, n.z, 1.5, 3); if (!y) return; const v = this.unit(key, n.x, y.y, n.z, Math.atan2(n.dx * s, n.dz * s)); v.vel.set(n.dx * s * 12, 0, n.dz * s * 12);
  }
  roadblock() {
    const g = this.game, pv = g.player.vehicle, nav = g.world.nav, n = nav.nearest(pv.pos.x, pv.pos.z, pv.pos.y), e = nav.edges[n.edge], f = pv.vel.x * n.dx + pv.vel.z * n.dz > 0, from = f ? e.a : e.b, link = nav.nodes[from].links.find(l => l.edge === n.edge), r = new Route(nav, from, link); r.sync(pv.pos); r.extend(150); r.at(105, T); const q = nav.nearest(T.x, T.z, T.y, 30); if (!q || q.w < 5 || q.w > 26 || nav.edges[q.edge].len < 10) return; const yaw = Math.atan2(T.dx, T.dz), k = Math.max(1, Math.floor(q.w / 6)), key = this.stars >= 6 ? 'troop' : this.stars >= 5 ? 'bureau' : 'patrol';
    if (!g.traffic.free(q.x, q.z, 9)) return; for (let i = 0; i < Math.min(3, k); i++) { const o = (i - (Math.min(3, k) - 1) / 2) * 5.6, x = q.x - T.dz * o, z = q.z + T.dx * o, v = g.vehicles.spawn(key, x, q.y, z, yaw + Math.PI / 2 + (R() - .5) * .3); v.siren = !!v.T.siren; v.block = true; if (this.cops.length < this.maxCops + 4) { const c = this.addCop(CREW[key][0], x + T.dx * 2.6, q.y, z + T.dz * 2.6); c.home = v; const y = g.world.groundAt(c.pos.x, q.y + 1, c.pos.z, 1.5, 3); if (y) c.pos.y = y.y; } }
    const x = q.x - T.dx * 16, z = q.z - T.dz * 16, y = g.world.groundAt(x, q.y + 1.5, z, 2, 4); if (y) { const m = new THREE.Mesh(this.spikeGeo, this.spikeMat), w = q.w * .62, side = (R() < .5 ? 1 : -1) * q.w * .16; m.scale.x = w; m.position.set(x - T.dz * side, y.y + .04, z + T.dx * side); m.rotation.y = yaw; g.scene.add(m); this.spikes.push({ m, w, yaw, t: 60 }); } g.ui.hint('Dispatch: roadblock ahead.');
  }
  update(dt) {
    const g = this.game, pl = g.player, L = LEVEL[this.stars]; if (this.flash > 0) this.flash -= dt; if ((this.collarF = (this.collarF || 0) - dt) < 0) this.collarT = Math.max(0, this.collarT - dt * 2); if (pl.shotAtCop > 0) pl.shotAtCop -= dt;
    if (this.stars) {
      this.unseen += dt; if (this.unseen > 11 + this.stars * 4) { this.lose(1); this.flash = 1.5; } let n = 0; for (const v of g.vehicles.list) if (v.ai?.chase && v.driver && !v.dead) n++; const alive = this.cops.filter(c => !c.dead).length;
      if ((this.spawnT -= dt) < 0) { this.spawnT = 2.2 - this.stars * .2; if (n < (CFG.LOW ? Math.min(3, L.cars) : L.cars) && alive < this.maxCops) this.spawnUnit(); }
      if (this.stars >= 3 && pl.vehicle && pl.vehicle.speed > 9 && (this.blockT -= dt) < 0) { this.blockT = 26 - this.stars * 2; this.roadblock(); } if (this.stars >= 3 && !this.heli && (this.heliT -= dt) < 0) { this.heli = new Heli(g); this.heliT = 40; }
    } else if (!this.off && this.cops.filter(c => !c.home).length < 1 && R() < dt * .12) { const p = g.traffic.spawnPed(); if (p) { const { x, y, z } = p.pos; g.traffic.dropPed(g.traffic.peds.indexOf(p)); this.addCop('cop', x, y, z); } }
    if (this.heli && !this.heli.update(dt)) { this.heli.remove(); this.heli = null; this.heliT = 25; }
    for (const v of g.vehicles.list) if (v.ai?.chase && !v.dead) this.pursue(v, dt);
    for (let i = this.cops.length - 1; i >= 0; i--) { const c = this.cops[i]; c.update(dt); const d = Math.hypot(c.pos.x - g.focus.x, c.pos.z - g.focus.z); if (c.gone || (c.state !== 'drive' && (d > 150 || (c.dead && c.corpseT > 25)))) { this.cops.splice(i, 1); g.scene.remove(c.mesh); if (this.pool.length < 16) this.pool.push(c); } }
    for (let i = this.spikes.length - 1; i >= 0; i--) { const s = this.spikes[i], c = Math.cos(s.yaw), n = Math.sin(s.yaw); for (const v of g.vehicles.list) { if (v.flat || v.siren || v.T.cls === 'tank') continue; const x = v.pos.x - s.m.position.x, z = v.pos.z - s.m.position.z; if (Math.abs(x * n + z * c) < v.T.len / 2 && Math.abs(x * c - z * n) < s.w / 2 && v.speed > 2) { v.flat = true; g.audio.pop(v.pos); if (v.driver?.isPlayer) { g.ui.hint('Your tyres are shredded.'); v.yawV += (R() - .5) * 2.5; } } } if ((s.t -= dt) < 0) { g.scene.remove(s.m); this.spikes.splice(i, 1); } }
  }
  /** Pursuit driving: follow the streets, then go for the target; box in, ram the rear quarter, or pull up and get out. */
  pursue(v, dt) {
    const g = this.game, a = v.ai, pl = g.player, d0 = v.driver; if (!d0) { if (![...v.passengers].some(p => !p.dead)) { v.ai = null; v.siren = false; } else { const p = v.passengers.shift(); p.sit(v, 0); } return; } if (d0.dead) { const p = d0; v.driver = null; p.vehicle = null; p.leaveVehicle(true); p.gone = true; return; }
    if (!this.stars || pl.dead) { a.route ? 0 : 0; v.siren = false; if (!a.home) { const nav = g.world.nav, n = nav.nearest(v.pos.x, v.pos.z, v.pos.y), e = nav.edges[n.edge], f = Math.sin(v.yaw) * n.dx + Math.cos(v.yaw) * n.dz > 0, from = f ? e.a : e.b; v.ai = { route: new Route(nav, from, nav.nodes[from].links.find(l => l.edge === n.edge)), cruise: 11, panic: 0, block: 0, rev: 0 }; } return; }
    const L = LEVEL[this.stars], t = pl.vehicle?.pos || pl.pos, tv = pl.vehicle?.vel || pl.vel, dx = t.x - v.pos.x, dz = t.z - v.pos.z, d = Math.hypot(dx, dz); if ((a.t -= dt) < 0) { a.t = .8 + R() * .4; a.sees = d < 75 && Math.abs(t.y - v.pos.y) < 6 && g.world.clear(v.pos.x, v.pos.y + 1.2, v.pos.z, t.x, t.y + 1, t.z); if (!a.sees) this.plan(v, a, t); } if (a.sees) this.seen(v);
    if (v.key === 'tank') { const w = wrap(Math.atan2(dx, dz) - v.yaw - v.turret.rotation.y); v.turret.rotation.y += Math.max(-dt, Math.min(dt, w)); if (a.sees && d < 80 && Math.abs(w) < .08 && (a.shot -= dt) < 0) { a.shot = 3.6; const y = v.yaw + v.turret.rotation.y; O.set(v.pos.x + Math.sin(y) * 4.2, v.pos.y + 1.95, v.pos.z + Math.cos(y) * 4.2); D.set(t.x - O.x + (R() - .5) * 3, t.y + .8 - O.y, t.z - O.z + (R() - .5) * 3).normalize().multiplyScalar(62); g.weapons.launch('shell', O, D, d0); g.audio.shot('rocket', v.pos); g.fx.muzzle(O.x, O.y, O.z); g.fx.shake(.4, v.pos.x, v.pos.z); v.vel.addScaledVector(D, -.02); } if (a.sees && d < 24) { v.throttle = 0; v.brake = 1; return; } }
    if (a.rev > 0) { a.rev -= dt; v.throttle = -1; v.brake = 0; v.steer = a.revS; return; }
    const foot = !pl.vehicle || pl.vehicle.speed < 1.5; if (foot && d < (L.gun ? 20 : 11) && a.sees && v.key !== 'tank') { v.throttle = 0; v.brake = 1; v.steer *= .9; if (v.speed < 2.5) { for (const o of [...v.passengers]) o.leaveVehicle(true); d0.leaveVehicle(v.key === 'troop'); v.ai = null; } return; }
    let want = v.T.max * .92 * Math.min(1.05, L.skill), tx, tz;
    if (a.sees && d < 60) { const s = Math.hypot(tv.x, tv.z), lead = Math.min(1.1, d / 32); tx = t.x + tv.x * lead; tz = t.z + tv.z * lead; if (pl.vehicle && s > 6) { if (this.stars >= 2 && d < 14) { const y = pl.vehicle.yaw, sd = a.tactic; tx = t.x - Math.sin(y) * pl.vehicle.T.len * .33 + -Math.cos(y) * sd * .4 + tv.x * .25; tz = t.z - Math.cos(y) * pl.vehicle.T.len * .33 + Math.sin(y) * sd * .4 + tv.z * .25; } want = Math.min(want, s + 5 + d * .35); } else want = Math.min(want, 5 + d * .55); }
    else if (a.route) { const r = a.route; r.sync(v.pos); r.extend(Math.max(36, v.speed * 2.4), a.goal); r.at(6 + v.speed * .5, T); tx = T.x; tz = T.z; let s = -r.s; for (let i = 0; i < r.q.length - 1 && s < 60; i++) { const k = r.q[i].link, n = r.q[i + 1].link; s += k.len; const c = k.dx * n.dx + k.dz * n.dz; if (c < .85) want = Math.min(want, Math.sqrt(Math.max(0, s - 4) * 18 + (c < .3 ? 60 : 130) * L.skill)); } } else { tx = t.x; tz = t.z; want = Math.min(want, 15); }
    if (v.speed < 1 && want > 4) { if ((a.still += dt) > 1.3) { a.still = 0; a.rev = 1.1; a.revS = R() < .5 ? -.8 : .8; } } else a.still = 0; driveTo(v, tx, tz, want, dt);
  }
  plan(v, a, t) { const nav = this.game.world.nav, n = nav.nearest(v.pos.x, v.pos.z, v.pos.y), m = nav.nearest(t.x, t.z, t.y), e = nav.edges[n.edge], q = nav.edges[m.edge], p = nav.path(e.a, m.t < .5 ? q.a : q.b); if (!p) { a.route = null; return; } const f = p[1] === e.b, from = f ? e.a : e.b; a.goal = p; a.route = new Route(nav, from, nav.nodes[from].links.find(l => l.edge === n.edge)); }
}
