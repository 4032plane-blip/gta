// Ambient life: node-graph drivers and sidewalk walkers, pooled around the player.
import { Human } from './humans.js';
import { HW } from './city.js';
const rand = (a, b) => a + Math.random() * (b - a), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const LANE = 3.4;

/** Steers a vehicle through the graph. Also the base for police pursuit driving. */
export class Driver {
  constructor(G, v, a, b) { this.G = G; this.v = v; this.a = a; this.b = b; this.cruise = rand(9, 13); this.panicT = 0; this.stuck = 0; this.wait = 0; this.pickNext(); }
  pickNext() { const o = this.b.links.filter(i => i !== this.a.id); this.next = this.G.world.nodes[o.length ? o[Math.random() * o.length | 0] : this.a.id]; }
  panic() { if (this.panicT <= 0) this.v.horn(); this.panicT = rand(7, 12); }
  /** Point on the right-hand lane, a few metres ahead of the car. */
  target() {
    const { a, b, v } = this, dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L, t = (v.pos.x - a.x) * ux + (v.pos.z - a.z) * uz; this.left = L - t; this.ux = ux; this.uz = uz;
    const n = Math.min(L, t + 6 + v.speed * .45), lane = this.G.world.external ? 2 : LANE; return [a.x + ux * n - uz * lane, a.z + uz * n + ux * lane];
  }
  steerTo(x, z, speed, sharp = 1.9) { const v = this.v, e = wrap(Math.atan2(x - v.pos.x, z - v.pos.z) - v.yaw), f = v.forward; v.input.steer = Math.max(-1, Math.min(1, -e * sharp)); const s = speed * (1 - Math.min(.65, Math.abs(e) * .75)); v.input.throttle = f < s - .5 ? Math.min(1, (s - f) * .4) : 0; v.input.brake = f > s + 1.5 ? Math.min(1, (f - s) * .16) : 0; v.input.hand = false; return e; }
  blocked() { // nearest obstacle in the lane ahead
    const v = this.v, G = this.G, reach = 6 + v.speed * 1.05; let d = 1e9; const test = (o, w) => { const x = o.x - v.pos.x, z = o.z - v.pos.z, a = x * v.fx + z * v.fz, b = Math.abs(-x * v.fz + z * v.fx); if (a > 0 && a < reach + 4 && b < w && Math.abs(o.y - v.pos.y) < 3) d = Math.min(d, a); };
    for (const o of G.vehicles.list) if (o !== v) test(o.pos, 1.9); for (const h of G.humans) if (!h.vehicle && !h.dead) test(h.pos, 1.7); return d - v.spec.len / 2;
  }
  update(dt) {
    const v = this.v, G = this.G, w = G.world; if (v.held) { v.input.throttle = 0; v.input.brake = 1; return; } let [x, z] = this.target(), s = this.cruise; this.panicT -= dt;
    if (this.left < (w.external ? 5 : HW + 1.5)) { this.a = this.b; this.b = this.next; this.pickNext(); [x, z] = this.target(); }
    if (this.panicT > 0) { s = 21; const q = Math.sin(v.age * 3.1 + v.id) * 2.4; x += -this.uz * q; z += this.ux * q; if (Math.random() < dt * .5) v.horn(); }
    else if (this.b.signal && this.left < 24 && this.left > HW + 3 && w.signalState(Math.abs(this.uz) > .5) !== 2) s = Math.min(s, Math.max(0, (this.left - HW - 5) * .8));
    if (w.edgeKind(this.a, this.b) === 'lift' && w.liftClosed) { const L = Math.hypot(this.b.x - this.a.x, this.b.z - this.a.z), g = L / 2 - 27; const along = L - this.left; if (along < g + 2) s = Math.min(s, Math.max(0, (g - along) * .6)); }
    if (this.left < 20 && this.next && Math.abs((this.next.x - this.b.x) * this.uz - (this.next.z - this.b.z) * this.ux) > 9) s = Math.min(s, this.panicT > 0 ? 12 : 7.5);
    const b = this.blocked(), safe = this.panicT > 0 ? 1.5 : 3.2; if (b < safe + v.speed * .9) { s = Math.min(s, Math.max(0, (b - safe) * 1.1)); if (b < 6 && v.speed < 1) { this.wait += dt; if (this.wait > 3.5) { v.horn(); this.wait = -rand(3, 8); } } } else this.wait = 0;
    this.steerTo(x, z, s); if (s > 3 && v.speed < .7) { if ((this.stuck += dt) > 5) { v.input.throttle = -.7; v.input.steer *= -1; v.input.brake = 0; if (this.stuck > 7) this.stuck = 0; } } else this.stuck = Math.max(0, this.stuck - dt);
  }
}

/** Sidewalk walker. Follows a street edge offset to the pavement; runs from danger. */
export class Walker extends Human {
  constructor(G, a, b, t) { const s = Math.random() < .5 ? 1 : -1; super(G, 'ped', 0, 0, 0); this.a = a; this.b = b; this.s = s; this.pace = rand(1.2, 1.8); this.off = (G.world.external ? 5 : HW + 2.2) + rand(-.7, .9); this.scareT = 0; const [x, z] = this.at(t); this.pos.set(x, Math.max(a.y, b.y) + .3, z); this.pos.y = Math.max(G.world.ground(x, z, this.pos.y + 2), -50); this.gun = null; }
  at(t) { const dx = this.b.x - this.a.x, dz = this.b.z - this.a.z, L = this.len = Math.hypot(dx, dz) || 1; this.ux = dx / L; this.uz = dz / L; return [this.a.x + this.ux * t - this.uz * this.off * this.s, this.a.z + this.uz * t + this.ux * this.off * this.s]; }
  onHurt(from) { this.G.audio.at('grunt', this.pos); if (from?.hurt && Math.random() < .25 && this.lastHit.how === 'melee') { this.brave = 6; this.foe = from; } else if (from) this.scare(from.pos ?? this.pos); }
  scare(p) { if (this.brave > 0) return; this.scareT = rand(6, 11); this.from = { x: p.x, z: p.z }; this.cower = Math.random() < .14; }
  update(dt) {
    if (this.updateDown(dt)) return; const G = this.G; if (this.punch) { this.punch += dt * 3; if (this.punch >= 1) this.punch = 0; } this.pose = '';
    if (this.brave > 0 && this.foe && !this.foe.dead && !this.foe.vehicle) { this.brave -= dt; const dx = this.foe.pos.x - this.pos.x, dz = this.foe.pos.z - this.pos.z, l = Math.hypot(dx, dz); this.turn(Math.atan2(dx, dz), dt); const s = l > 1.2 ? 3.6 : 0; this.vel.set(dx / l * s, 0, dz / l * s); if (l < 1.5 && (this.pt = (this.pt || 0) - dt) < 0) { this.pt = 1; this.punch = .01; this.foe.hurt(6, this, 'melee'); G.audio.at('punch', this.pos); } this.step(dt); return; }
    if (this.scareT > 0) { this.scareT -= dt; if (this.cower) { this.pose = 'cower'; this.vel.set(0, 0, 0); this.step(dt, false); return; } const dx = this.pos.x - this.from.x, dz = this.pos.z - this.from.z, a = Math.atan2(dx, dz) + Math.sin(this.id) * .7 + (this.turnA || 0); this.turn(a, dt, 6); this.vel.set(Math.sin(this.yaw) * 5.6, 0, Math.cos(this.yaw) * 5.6); const x = this.pos.x, z = this.pos.z; this.step(dt); if (Math.hypot(this.pos.x - x, this.pos.z - z) < 3 * dt) this.turnA = (this.turnA || 0) + dt * 4; if (this.scareT <= 0) { this.turnA = 0; this.rejoin(); } return; }
    const [x0, z0] = this.at(0), t = (this.pos.x - x0) * this.ux + (this.pos.z - z0) * this.uz; if (t > this.len - this.off) { const o = this.b.links.filter(i => i !== this.a.id), kinds = o.filter(i => !['tunnel', 'lift', 'bridge'].includes(G.world.edgeKind(this.b, G.world.nodes[i]))), n = G.world.nodes[kinds.length ? kinds[Math.random() * kinds.length | 0] : this.a.id]; this.a = this.b; this.b = n; }
    const [x, z] = this.at(Math.min(this.len, Math.max(this.off * .9, ((this.pos.x - this.a.x) * (this.b.x - this.a.x) + (this.pos.z - this.a.z) * (this.b.z - this.a.z)) / Math.hypot(this.b.x - this.a.x, this.b.z - this.a.z) + 3))); this.turn(Math.atan2(x - this.pos.x, z - this.pos.z), dt, 5); this.vel.set(Math.sin(this.yaw) * this.pace, 0, Math.cos(this.yaw) * this.pace); this.step(dt, false);
  }
  rejoin() { const n = this.G.world.nearestNode(this.pos.x, this.pos.z, this.pos.y); this.a = n; this.b = this.G.world.nodes[n.links[0]]; }
}

export class Traffic {
  constructor(G) { this.G = G; this.maxCars = G.mobile ? 9 : 16; this.maxPeds = G.mobile ? 12 : 22; this.t = 0; }
  ring(min, max) { const w = this.G.world, P = this.G.player.pos, near = w.nodes.filter(n => { const d = Math.hypot(n.x - P.x, n.z - P.z); return d > min && d < max && n.links.length; }); if (!near.length) return null; const a = near[Math.random() * near.length | 0]; return [a, w.nodes[a.links[Math.random() * a.links.length | 0]]]; }
  seen(x, y, z) { const c = this.G.camera, dx = x - c.position.x, dz = z - c.position.z, d = Math.hypot(dx, dz), f = Math.sin(this.G.player.camYaw) * dx + Math.cos(this.G.player.camYaw) * dz; return d < 170 && f / d > .35 && this.G.world.visible(c.position, { x, y, z }, 0, 1.2); }
  update(dt) {
    const G = this.G, P = G.player.pos, L = G.vehicles.list; this.t -= dt; if (this.t <= 0) { this.t = .22; this.populate(); }
    for (const v of L) if (v.ai?.update && !v.wreck) v.ai.update(dt); for (const h of [...G.humans]) if (h.kind === 'ped') h.update(dt);
    for (const v of [...L]) { const d = v.pos.distanceTo(P); if (v.driver === G.player || v.mission || v.held || v.unit) continue; if (d > 210 || (d > 100 && (v.wreck || !v.ai) && v.age > 40 && !v.owned) || (v.wreck && v.burnT <= 0 && d > 55)) G.vehicles.release(v); }
    for (const h of [...G.humans]) if (h.kind === 'ped') { if (h.dead) h.deadT += dt; if (h.pos.distanceTo(P) > 130 || h.deadT > 25 || (h.dead && h.pos.y < G.world.waterY - 5)) this.drop(h); }
  }
  drop(h) { const i = this.G.humans.indexOf(h); if (i >= 0) this.G.humans.splice(i, 1); }
  clearAll() { const G = this.G; for (const h of [...G.humans]) if (h !== G.player) this.drop(h); for (const v of [...G.vehicles.list]) if (v.driver !== G.player && !v.mission) G.vehicles.release(v); }
  populate(fill) {
    const G = this.G, w = G.world, night = w.night; const cars = G.vehicles.list.filter(v => v.civil && !v.wreck).length, peds = G.humans.filter(h => h.kind === 'ped' && !h.dead).length;
    if (cars < this.maxCars * (night > .7 ? .7 : 1)) { const r = this.ring(fill ? 20 : 60, 170); if (r) { const [a, b] = r, t = rand(.25, .6), dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L, lane = w.external ? 2 : LANE, parked = !w.external && Math.random() < .28, o = parked ? 5.9 : lane, x = a.x + dx * t - uz * o, z = a.z + dz * t + ux * o, kind = w.edgeKind(a, b);
      if ((!kind || kind === 'open') && (fill || !this.seen(x, a.y + 1, z)) && !G.vehicles.list.some(v => (v.pos.x - x) ** 2 + (v.pos.z - z) ** 2 < 110)) { const y = w.ground(x, z, Math.max(a.y, b.y) + 2); if (y > -50) { const v = G.vehicles.spawn(G.vehicles.randomType(), x, y, z, Math.atan2(ux, uz)); v.civil = true; if (!parked) { v.ai = new Driver(G, v, a, b); v.driver = { npc: true }; v.occupants = 1; v.locked = false; v.vel.set(ux * 7, 0, uz * 7); } } } } }
    if (peds < this.maxPeds * (night > .7 ? .5 : 1)) { const r = this.ring(fill ? 5 : 35, 105); if (r) { const k = w.edgeKind(...r); if (!k || k === 'open') { const h = new Walker(G, r[0], r[1], rand(12, 45)); if (h.pos.y > w.waterY && (fill || !this.seen(h.pos.x, h.pos.y, h.pos.z))) G.humans.push(h); } } }
  }
  /** Removes the NPC driver and returns a walker standing beside the car. */
  eject(v, byPlayer) { if (!v.driver?.npc && !v.unit) return null; v.driver = null; v.ai = null; if (v.unit) { this.G.police.abandon(v); return null; } const n = this.G.world.nearestNode(v.pos.x, v.pos.z), h = new Walker(this.G, n, this.G.world.nodes[n.links[0]], 0); v.doorPos(h.pos); h.yaw = v.yaw; if (byPlayer) h.scare(this.G.player.pos); if (byPlayer && Math.random() < .3) { h.brave = 8; h.scareT = 0; h.foe = this.G.player; } this.G.humans.push(h); return h; }
  scare(p, r) { for (const h of this.G.humans) if (h.scare && !h.dead && Math.hypot(h.pos.x - p.x, h.pos.z - p.z) < r) h.scare(p); for (const v of this.G.vehicles.list) if (v.ai?.panic && v.civil && Math.hypot(v.pos.x - p.x, v.pos.z - p.z) < r * .8) v.ai.panic(); }
  honked(v) { for (const h of this.G.humans) if (h.scare && !h.dead && h.pos.distanceTo(v.pos) < 9) h.scare(v.pos); }
}
