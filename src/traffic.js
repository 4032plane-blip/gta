// Ambient life: cars that follow the street graph and people on the pavements.
import * as THREE from 'three';
import { CFG } from './config.js';
import { Character, randomCivilian, wrap } from './characters.js';
import { TYPES, driveTo } from './vehicles.js';
const R = Math.random, pick = a => a[Math.floor(R() * a.length)], T = {}, V = new THREE.Vector3();
const COMMON = Object.entries(TYPES).filter(([, t]) => t.w), TOTAL = COMMON.reduce((s, [, t]) => s + t.w, 0);
const randomType = () => { let r = R() * TOTAL; for (const [k, t] of COMMON) if ((r -= t.w) < 0) return k; return 'corvid'; };

/** A walk along the lane graph: a queue of links with the car's distance along the first. */
export class Route {
  constructor(nav, from, link) { this.nav = nav; this.q = [{ from, link }]; this.s = 0; }
  extend(min, goal) {
    let l = -this.s; for (const q of this.q) l += q.link.len;
    while (l < min) { const last = this.q[this.q.length - 1], n = this.nav.nodes[last.link.to]; let o = n.links.filter(k => k.to !== last.from); if (!o.length) o = n.links; let k;
      if (goal?.length) { const i = goal.indexOf(n.id); k = i >= 0 && n.links.find(z => z.to === goal[i + 1]); }
      if (!k) { const w = o.map(z => .15 + Math.max(0, z.dx * last.link.dx + z.dz * last.link.dz) * 1.4), t = w.reduce((a, b) => a + b, 0); let r = R() * t; k = o[o.length - 1]; for (let i = 0; i < o.length; i++) if ((r -= w[i]) < 0) { k = o[i]; break; } }
      this.q.push({ from: n.id, link: k }); l += k.len; if (this.q.length > 14) break; }
  }
  lane(from, link) { return link.lane || Math.min(4.4, Math.max(1.6, Math.min(this.nav.nodes[from].w, this.nav.nodes[link.to].w) * .22)); }
  /** Point d metres ahead in the right-hand lane. */
  at(d, out) { let s = this.s + d; for (let i = 0; i < this.q.length; i++) { const { from, link } = this.q[i]; if (s <= link.len || i === this.q.length - 1) { const A = this.nav.nodes[from], B = this.nav.nodes[link.to], o = this.lane(from, link), t = Math.max(0, Math.min(1, s / link.len)); out.x = A.x + link.dx * s - link.dz * o; out.z = A.z + link.dz * s + link.dx * o; out.y = A.y + (B.y - A.y) * t; out.dx = link.dx; out.dz = link.dz; return out; } s -= link.len; } return out; }
  sync(p) { for (let g = 0; g < 4; g++) { const { from, link } = this.q[0], A = this.nav.nodes[from]; this.s = (p.x - A.x) * link.dx + (p.z - A.z) * link.dz; if (this.s > link.len && this.q.length > 1) this.q.shift(); else break; } if (this.s < -12) this.s = -12; }
}

export class Ped extends Character {
  constructor(game, look) { super(game, look); this.brain = 'walk'; }
  setup() { this.brain = 'walk'; this.pace = 1.15 + R() * .5; this.think = R() * 2; this.fear = 0; this.stuck = 0; this.gait = this.woman ? { walk: pick(['walkW', 'walkW2']), run: 'runW', sprint: 'panicW' } : { walk: pick(['walk', 'walkCiv', 'walkGang', 'walkFat', 'walkOld']), run: 'runCiv', sprint: 'panic' }; this.brave = !this.woman && R() < (this.look === 'man8' || this.look === 'man9' ? .6 : .12); this.cash = 5 + Math.floor(R() * 45); this.idleT = 0; this.path = null; this.health = 60 + R() * 40; return this; }
  scare(by, t = 9) { if (this.dead || this.cop) return; if (this.brave && by?.pos && !by.vehicle && this.brain !== 'flee' && !(by.isPlayer && WEAPON_SCARY(by.weapon))) { this.brain = 'fight'; this.target = by; this.fear = 20; return; } this.brain = 'flee'; this.fear = Math.max(this.fear, t); this.from = by?.pos ? { x: by.pos.x, z: by.pos.z, who: by } : null; this.gesture = null; if (R() < .12 && by?.pos && Math.hypot(by.pos.x - this.pos.x, by.pos.z - this.pos.z) > 8) { this.cower = true; } if (R() < .5) this.game.audio.scream(this.pos, this.woman); }
  onHurt(n, by, how) { if (by && by !== this) { if (this.vehicle?.ai) this.vehicle.ai.panic = 9; this.cower = false; this.scare(by, 14); } }
  onDeath(by, how) { this.brain = 'dead'; if (by?.isPlayer) { this.game.police.crime('kill', this.pos); } this.game.missions?.onEvent('kill', { victim: this, by, how }); if (this.cash && !this.mission) this.game.pickups.drop('cash', this.pos.x, this.pos.y, this.pos.z, this.cash); this.cash = 0; }
  update(dt) {
    if (!this.body(dt)) { if (this.dead) this.corpseT += dt; return; } if (this.state === 'drive') return;
    const g = this.game, p = this.pos; this.fear -= dt; if ((this.think -= dt) < 0) { this.think = .25 + R() * .2; this.decide(); }
    let wx = 0, wz = 0;
    if (this.brain === 'flee') {
      if (this.fear <= 0) { this.brain = 'walk'; this.cower = false; this.path = null; } else if (!this.cower) { wx = this.fx || 0; wz = this.fz || 0; const l = Math.hypot(wx, wz) || 1, v = this.woman ? 6.3 : 6.8; wx *= v / l; wz *= v / l; }
    } else if (this.brain === 'fight') {
      const t = this.target; if (!t || t.dead || this.fear <= 0 || t.state === 'drive') { this.brain = 'walk'; this.combat = false; this.path = null; } else { const dx = t.pos.x - p.x, dz = t.pos.z - p.z, d = Math.hypot(dx, dz); this.combat = d < 4; this.face(Math.atan2(dx, dz), dt); if (d > 1.15) { const v = d > 3 ? 5.2 : 2; wx = dx / d * v; wz = dz / d * v; } else if (!this.attack && (this.hitT = (this.hitT || 0) - dt) < 0) { this.hitT = .5 + R() * .8; g.weapons.swing(this, this.weapon === 'bat' ? 'bat' : 'fist', Math.floor(R() * 4)); } }
    } else if (this.brain === 'walk') {
      if (this.idleT > 0) { this.idleT -= dt; if (this.idleT <= 0) this.gesture = null; }
      else { const q = this.path; if (q) { const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz); if (d < 1.1) this.nextStep_(); else { wx = dx / d * this.pace; wz = dz / d * this.pace; } } else this.nextStep_(); }
      if (this.hitWall > .3) { this.stuck += dt; const s = this.dodge ?? (this.dodge = R() < .5 ? 1 : -1), x = wx; wx += -wz * s * .9; wz += x * s * .9; if (this.stuck > 2.5) { this.stuck = 0; this.dodge = -s; this.nextStep_(true); } } else this.stuck = Math.max(0, this.stuck - dt * .5);
    } else if (this.brain === 'script') { const m = this.goal; if (m) { const dx = m.x - p.x, dz = m.z - p.z, d = Math.hypot(dx, dz); if (d > (m.r || 1)) { wx = dx / d * (m.v || 1.4); wz = dz / d * (m.v || 1.4); } } if (this.lookAtP) this.face(Math.atan2(this.lookAtP.x - p.x, this.lookAtP.z - p.z), dt, 6); }
    this.move(dt, wx, wz, 9); if (this.speed > .4 && this.brain !== 'fight') this.face(Math.atan2(this.vel.x, this.vel.z), dt, 8);
    if (g.world.drowning(p)) { this.gone = true; if (g.world.visible) g.fx.splash(p.x, g.world.seaY, p.z); }
  }
  decide() {
    const g = this.game, p = this.pos, me = this;
    if (this.brain === 'flee') { const f = this.from?.who?.pos || this.from; let x = f ? p.x - f.x : R() - .5, z = f ? p.z - f.z : R() - .5; const l = Math.hypot(x, z) || 1; x /= l; z /= l; if (!g.world.clear(p.x, p.y + .9, p.z, p.x + x * 4, p.y + .9, p.z + z * 4)) { const s = this.dodge ?? (this.dodge = R() < .5 ? 1 : -1); [x, z] = [-z * s, x * s]; if (!g.world.clear(p.x, p.y + .9, p.z, p.x + x * 3, p.y + .9, p.z + z * 3)) { x = -x; z = -z; this.dodge = -s; } } this.fx = x; this.fz = z; return; }
    if (this.brain !== 'walk') return; const pl = g.player;
    // react to a gun in the face
    if (pl.aiming && pl.state === 'foot' && WEAPON_SCARY(pl.weapon)) { const dx = p.x - pl.pos.x, dz = p.z - pl.pos.z, d = Math.hypot(dx, dz); if (d < 14 && (dx * Math.sin(pl.camYaw) + dz * Math.cos(pl.camYaw)) / d > .97) { if (d < 6 && R() < .6 && !this.surrender) { this.surrender = 3; this.handsUp = true; this.idleT = 3; this.face(Math.atan2(-dx, -dz), 1, 20); } else if (!this.handsUp) this.scare(pl, 10); return; } } if (this.handsUp && (this.surrender -= .35) < 0) { this.handsUp = false; this.scare(pl, 8); }
    // jump out of the way of speeding cars
    for (const v of g.vehicles.list) { if (v.speed < 7) continue; const dx = p.x - v.pos.x, dz = p.z - v.pos.z, d = Math.hypot(dx, dz); if (d < v.speed * .9 && (dx * v.vel.x + dz * v.vel.z) / (d * v.speed) > .93) { const s = Math.sign(dx * v.vel.z - dz * v.vel.x) || 1; if (d < 6 && this.ground && !this.attack) { this.yaw = Math.atan2(v.vel.z * s, -v.vel.x * s); this.act('dive', 1.2, 9); this.vel.x = v.vel.z / v.speed * s * 6; this.vel.z = -v.vel.x / v.speed * s * 6; } else { this.pos.x += 0; this.path = { x: p.x + v.vel.z / v.speed * s * 4, z: p.z - v.vel.x / v.speed * s * 4 }; } return; } }
    // a blaring car alarm makes people look round
    if (this.idleT <= 0 && R() < .1) { const v = g.vehicles.nearest(p.x, p.z, 11, v => v.alarm > 0); if (v) { this.face(Math.atan2(v.pos.x - p.x, v.pos.z - p.z), 1, 20); this.gesture = 'lookAround'; this.idleT = 2.5; return; } }
    if (this.idleT <= 0 && R() < .012) { const o = g.traffic.peds.find(q => q !== me && q.brain === 'walk' && !q.dead && q.idleT <= 0 && Math.hypot(q.pos.x - p.x, q.pos.z - p.z) < 3); if (o) for (const [a, b] of [[me, o], [o, me]]) { a.gesture = 'chat'; a.gestureLoop = true; a.idleT = 5 + R() * 5; a.yaw = Math.atan2(b.pos.x - a.pos.x, b.pos.z - a.pos.z); } else { this.gesture = pick(['phone', 'lookAround', 'scratch']); this.gestureLoop = this.gesture === 'phone'; this.idleT = this.gesture === 'phone' ? 7 : 2.5; } }
  }
  /** Pick the next pavement corner. */
  nextStep_(turn) {
    const nav = this.game.world.nav; if (!this.leg) { const n = nav.nearest(this.pos.x, this.pos.z, this.pos.y), e = nav.edges[n.edge]; this.leg = { from: e.a, link: nav.nodes[e.a].links.find(l => l.edge === n.edge), side: (this.pos.x - n.x) * -n.dz + (this.pos.z - n.z) * n.dx > 0 ? 1 : -1 }; }
    let { from, link, side } = this.leg; if (turn) { const back = nav.nodes[link.to].links.find(l => l.edge === link.edge); this.leg = { from: link.to, link: back, side: -side }; }
    else if (this.path) { const n = nav.nodes[link.to]; let o = n.links.filter(l => l.to !== from); const w = o.filter(l => l.walk); if (w.length) o = w; if (!o.length) return this.nextStep_(true); let k = pick(o); for (const l of o) if (l.dx * link.dx + l.dz * link.dz > .8 && R() < .6) k = l; if (k.walk && !(k.walk & (side > 0 ? 1 : 2))) side = -side; this.leg = { from: n.id, link: k, side }; }
    ({ from, link, side } = this.leg); const A = nav.nodes[from], B = nav.nodes[link.to], o = Math.min(A.w, B.w) / 2 + 2.1 + (this.id_ ??= R()) * 1.2, s = Math.max(link.len * .5, link.len - B.w / 2 - 2); this.path = { x: A.x + link.dx * s - link.dz * o * side, z: A.z + link.dz * s + link.dx * o * side };
  }
}
const WEAPON_SCARY = w => w && w !== 'fist' && w !== 'bat';

export class Traffic {
  constructor(game) { this.game = game; this.peds = []; this.pool = []; this.t = 0; this.density = 1; }
  get nav() { return this.game.world.nav; }
  clear() { for (const p of this.peds) this.game.scene.remove(p.mesh); this.pool.push(...this.peds.filter(p => !p.mission)); this.peds = []; for (const v of [...this.game.vehicles.list]) if (!v.persist && v !== this.game.player.vehicle) this.game.vehicles.remove(v); }
  addPed(look, x, y, z, yaw = 0) { const p = (this.pool.pop() || new Ped(this.game, look || randomCivilian())).reset(look || randomCivilian()).setup(); p.leg = p.mission = null; p.surrender = 0; p.fireproof = p.cop = false; p.pos.set(x, y, z); p.groundY = y; p.yaw = yaw; this.game.scene.add(p.mesh); this.peds.push(p); return p; }
  dropPed(i) { const p = this.peds[i]; this.peds.splice(i, 1); this.game.scene.remove(p.mesh); if (this.pool.length < 20) this.pool.push(p); }
  /** Something loud happened: people run, drivers panic. */
  alarm(pos, r, by) { for (const p of this.peds) if (!p.dead && p !== by && !p.mission && p.brain !== 'script' && Math.hypot(p.pos.x - pos.x, p.pos.z - pos.z) < r) p.scare(by?.pos ? by : { pos }, 8 + R() * 5); for (const v of this.game.vehicles.list) if (v.ai?.cruise && Math.hypot(v.pos.x - pos.x, v.pos.z - pos.z) < r * .8) v.ai.panic = 7 + R() * 5; }

  // ---------------------------------------------------------------- spawning
  /** A street position in the ring around the player, preferring what the camera can't see. */
  ring(near = false) { const g = this.game, c = g.focus, a = R() * 6.28, d = near ? 15 + R() * CFG.SPAWN_MAX * .8 : CFG.SPAWN_MIN + R() * (CFG.SPAWN_MAX - CFG.SPAWN_MIN), x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d, n = this.nav.nearest(x, z, c.y, 50); if (!n) return null; const q = Math.hypot(n.x - c.x, n.z - c.z); if (q > CFG.SPAWN_MAX * 1.1 || (!near && q < CFG.SPAWN_MIN * .8)) return null; if (!near && q < 110 && this.visible(n.x, n.y, n.z)) return null; return n; }
  visible(x, y, z) { const cam = this.game.camera; V.set(x, y + 1, z).project(cam); if (V.z > 1 || Math.abs(V.x) > 1.1 || Math.abs(V.y) > 1.2) return false; const c = cam.position; return this.game.world.clear(c.x, c.y, c.z, x, y + 1.6, z); }
  free(x, z, r) { return !this.game.vehicles.nearest(x, z, r); }
  spawnCar(near) {
    const n = this.ring(near); if (!n) return; const nav = this.nav, e = nav.edges[n.edge]; if (e.len < 9 || n.w < 5) return; const flip = R() < .5, from = flip ? e.b : e.a, link = nav.nodes[from].links.find(l => l.edge === n.edge), r = new Route(nav, from, link); r.sync(n); r.extend(40); r.at(0, T); if (!this.free(T.x, T.z, 11)) return; const g = this.game.world.groundAt(T.x, T.y + 1, T.z, 1.5, 4); if (!g) return;
    const v = this.game.vehicles.spawn(randomType(), T.x, g.y, T.z, Math.atan2(link.dx, link.dz)); this.driver(v); v.ai = { route: r, cruise: 9 + R() * 4.5, panic: 0, block: 0, rev: 0 }; v.vel.set(link.dx * 8, 0, link.dz * 8); return v;
  }
  driver(v, look) { const p = this.addPed(look, v.pos.x, v.pos.y, v.pos.z, v.yaw); p.sit(v, 0); return p; }
  spawnParked(near) {
    const n = this.ring(near); if (!n) return; const e = this.nav.edges[n.edge]; if (e.len < 22 || n.t < .2 || n.t > .8 || n.w < 8 || !e.walk) return; const s = e.walk === 3 ? (R() < .5 ? 1 : -1) : e.walk === 1 ? 1 : -1, lane = Math.min(4.4, Math.max(1.6, n.w * .22)), o = Math.max(n.w / 2 - 1.15, lane + 3); if (o > n.w / 2 + .7) return; const x = n.x - n.dz * o * s, z = n.z + n.dx * o * s; if (!this.free(x, z, 7)) return; const g = this.game.world.groundAt(x, n.y + 1, z, 1.5, 3); if (!g) return;
    let k; do k = randomType(); while (['medic', 'ladder'].includes(k)); const v = this.game.vehicles.spawn(k, x, g.y, z, Math.atan2(n.dx * s, n.dz * s)); v.locked = R() < .5; v.parked = true; return v;
  }
  spawnPed(near) { const n = this.ring(near); if (!n) return; const e = this.nav.edges[n.edge]; if (!e.walk) return; const s = e.walk === 3 ? (R() < .5 ? 1 : -1) : e.walk === 1 ? 1 : -1, o = n.w / 2 + 2.2, x = n.x - n.dz * o * s, z = n.z + n.dx * o * s, g = this.game.world.groundAt(x, n.y + 1, z, 1.2, 2.5); if (!g || !this.game.world.clear(n.x, n.y + 1.2, n.z, x, g.y + 1.2, z)) return; const p = this.addPed(null, x, g.y, z, Math.atan2(n.dx, n.dz)); if (near && Math.hypot(x - this.game.focus.x, z - this.game.focus.z) < 5) this.dropPed(this.peds.length - 1); return p; }
  populate() { for (let i = 0; i < 90; i++) { this.fill(true); } }
  fill(near) {
    const g = this.game, night = g.world.clock < 330 || g.world.clock > 1380 ? .5 : 1, k = this.density * night; let cars = 0, parked = 0, peds = 0; for (const v of g.vehicles.list) if (v.ai?.cruise) cars++; else if (v.parked && !v.driver) parked++; for (const p of this.peds) if (p.state !== 'drive' && !p.mission) peds++;
    if (cars < CFG.MAX_TRAFFIC * k) this.spawnCar(near); if (parked < CFG.MAX_PARKED * this.density) this.spawnParked(near); if (peds < CFG.MAX_PEDS * k) this.spawnPed(near);
  }

  // ---------------------------------------------------------------- per frame
  update(dt) {
    const g = this.game, c = g.focus; if ((this.t -= dt) < 0) { this.t = .12; this.fill(false); }
    for (const v of g.vehicles.list) {
      if (v.ai?.route && v.ai.cruise && v.driver && !v.dead) this.drive(v, dt); else if (!v.driver && !v.dead) { v.throttle = 0; v.brake = 0; v.steer *= .95; }
      const d = Math.hypot(v.pos.x - c.x, v.pos.z - c.z); if (!v.persist && v !== g.player.vehicle && (d > CFG.DESPAWN || (v.deadT > 25 && d > 40) || (v.ai?.block > 25 && d > 60 && !this.visible(v.pos.x, v.pos.y, v.pos.z)))) v.gone = true;
    }
    for (let i = this.peds.length - 1; i >= 0; i--) { const p = this.peds[i]; p.update(dt); const d = Math.hypot(p.pos.x - c.x, p.pos.z - c.z); if (p.gone || (!p.mission && (d > CFG.DESPAWN || (p.dead && p.corpseT > 25 && d > 25) || (p.dead && p.corpseT > 60))) && p.state !== 'drive' && p.state !== 'enter') this.dropPed(i); }
  }
  drive(v, dt) {
    const g = this.game, a = v.ai, r = a.route, nav = this.nav, panic = a.panic > 0; a.panic -= dt; r.sync(v.pos); r.extend(Math.max(32, v.speed * 2.6));
    if (a.rev > 0) { a.rev -= dt; v.throttle = -.7; v.brake = 0; v.steer = a.revS; return; }
    const look = 5.5 + Math.max(0, v.fwd) * .55; r.at(look, T); const lx = T.x, lz = T.z; let want = panic ? 24 : a.cruise;
    if (panic) { a.sw = (a.sw || 0) + dt * 2.4; const o = Math.sin(a.sw + v.id) * 1.6; T.x += -T.dz * o; T.z += T.dx * o; }
    // slow for corners
    let s = -r.s; for (let i = 0; i < r.q.length - 1 && s < 40; i++) { const k = r.q[i].link, n = r.q[i + 1].link; s += k.len; const c = k.dx * n.dx + k.dz * n.dz; if (c < .9) want = Math.min(want, Math.max(panic ? 9 : c < .3 ? 5 : 7.5, Math.sqrt(Math.max(0, s - 5) * (panic ? 14 : 7) + 25))); }
    // lights and the lift bridge
    if (!panic && !a.runLights) { let q = -r.s; for (const { link } of r.q) { q += link.len; if (q > 45) break; const n = nav.nodes[link.to]; if (!n.lights || link.len < 7) continue; const l = nav.light(n, link, g.world.time), stop = q - n.w / 2 - 3 - v.T.len / 2; if (l !== 'green' && stop > -1.5 && (l === 'red' || stop > v.fwd * .9)) want = Math.min(want, stop < .8 ? 0 : Math.sqrt(stop * 7)); break; } }
    const br = g.world.bridgeBlocks(v.pos.x, v.pos.z, r.q[0].link.dx); if (br) want = 0;
    // whatever stands in the way
    const S = Math.sin(v.yaw), C = Math.cos(v.yaw), half = v.T.len / 2, reach = 5 + v.speed * 1.15; let gap = 1e9, person = false;
    const test = (p, w, l, spd) => { const x = p.x - v.pos.x, z = p.z - v.pos.z; if (Math.abs(x) > 40 || Math.abs(z) > 40 || Math.abs(p.y - v.pos.y) > 3) return false; const f = x * S + z * C, q = Math.abs(-x * C + z * S - (f > 6 ? (-(lx - v.pos.x) * C + (lz - v.pos.z) * S) * Math.min(1.5, f / look) : 0)); const d = f - half - l; if (d > -1.5 && f > 0 && d < reach && q < v.T.wid / 2 + w) { gap = Math.min(gap, Math.max(0, d) + Math.max(0, spd) * .5); return true; } return false; };
    for (const o of g.vehicles.list) if (o !== v) { const al = Math.cos(wrap(o.yaw - v.yaw)); test(o.pos, .35 + Math.abs(al) * o.T.wid / 2 + (1 - Math.abs(al)) * o.T.len / 2, Math.abs(al) * o.T.len / 2 + (1 - Math.abs(al)) * o.T.wid / 2, o.vel.x * S + o.vel.z * C); }
    if (!panic) g.actors(o => { if (o.state !== 'drive' && o.state !== 'enter' && !o.dead && test(o.pos, .7, .3, 0)) person = true; });
    if (gap < 1e8) want = Math.min(want, gap < 1.8 ? 0 : Math.sqrt((gap - 1.8) * 9));
    if (gap < 5 && v.speed < 1 && !br) { a.block += dt; if (a.block > (person ? 1.2 : 5) && (a.honk = (a.honk || 0) - dt) < 0) { a.honk = 2 + R() * 4; v.horn = .5; g.audio.horn(v.pos, .5, v.T.mass > 2500 ? 260 : 400); } if (a.block > 13 && !person) { a.block = 4; a.rev = 1.3; a.revS = R() < .5 ? -.7 : .7; } } else if (v.speed > 2) a.block = 0;
    if (want > 3 && v.speed < .7) { a.still = (a.still || 0) + dt; if (a.still > 2.5) { a.still = 0; a.rev = 1.5; a.revS = (R() < .5 ? -1 : 1) * .8; } } else a.still = 0;
    if (Math.cos(wrap(Math.atan2(r.q[0].link.dx, r.q[0].link.dz) - v.yaw)) < -.3 && v.speed < 3) want = Math.min(want, 5);
    driveTo(v, T.x, T.z, want, dt);
  }
}
