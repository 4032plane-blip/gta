// Light aircraft: arcade flight model, and the airfield that always has one parked and ready.
import * as THREE from 'three';
import { CFG } from './config.js';
import { wrap } from './characters.js';
import { WORLD } from './world.js';
const G = {}, H = {}, V = new THREE.Vector3(), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = (r, dt) => 1 - Math.exp(-r * dt);
export const LIFT = 21, STALL = 17;                          // m/s: wheels can leave the ground; below this it sinks
/** v.power 0..1 is the throttle lever and stays where it is put; v.stickX > 0 banks right, v.stickY > 0 lifts the nose. */
export function fly(v, dt) {
  const T = v.T, w = v.game.world, p = v.pos, vel = v.vel, crewed = v.driver && !v.dead; if (!crewed) { v.power = Math.max(0, v.power - dt * .5); v.stickX = v.stickY = 0; }
  if (!v.driver && v.grounded && v.air < .3 && !v.burn && !v.dead) { v.air = 0; v.fwd = 0; vel.set(0, 0, 0); v.sync(); return; }
  const thr = v.dead ? 0 : v.power, x = v.stickX, y = v.stickY; v.throttle = thr; let a = v.air; const wasOn = v.grounded > 0;
  // speed along the nose: thrust, drag, and gravity when climbing or diving
  a += (T.acc * (wasOn || v.dead ? thr : Math.max(thr, .11)) - T.acc * a * Math.abs(a) / (T.max * T.max) - (wasOn ? 0 : 8 * Math.sin(v.pitch))) * dt; if (wasOn) { const stop = v.dead ? 14 : thr < .04 ? 9 : .5; a -= Math.sign(a) * Math.min(Math.abs(a), stop * dt); }
  if (v.dead && !wasOn) { v.pitchV += (-.9 - v.pitch) * dt; v.rollV += 1.2 * dt; }
  const hold = clamp((a - 8) / 16, 0, 1);                     // how much the air carries and steers
  if (wasOn) {
    const nose = a > LIFT && (y > .1 || a > 36) ? .2 : 0; v.pitch += (Math.max(nose * Math.max(y, .5), v.slopeP || 0) - v.pitch) * ease(3.2, dt); v.roll += ((v.slopeR || 0) - v.roll) * ease(8, dt); v.yawV += (-x * Math.min(a * .16, 1.1) - v.yawV) * ease(8, dt); v.steer = x;
  } else if (!v.dead) {
    const low = clamp(1 - v.alt / 9, 0, 1), stall = clamp((STALL - a) / 9, 0, 1) * (1 - low), top = clamp((p.y - w.seaY - 230) / 30, 0, 1);           // the engine runs out of breath about 250 m up
    v.pitchV += ((y > 0 ? .62 : .7) * y * (1 - stall) - (Math.abs(y) < .05 ? v.pitch * .9 : 0) - stall * .55 + (y > -.3 && v.pitch > -.35 ? Math.max(0, .06 - v.pitch) * low * 3 : 0) - v.pitchV) * ease(5, dt); v.pitch = clamp(v.pitch + v.pitchV * dt, -.95, .62); v.pitch += Math.min(0, .62 * (1 - top) - v.pitch) * ease(4, dt);          // close to the ground it flares by itself
    v.rollV += ((x * 1.05 - v.roll) * 2.6 - v.rollV) * ease(7, dt); v.roll += v.rollV * dt; v.yawV += (-Math.sin(v.roll) * 1.15 * hold - v.yawV) * ease(5, dt); v.steer = 0;
  } else { v.pitch = Math.max(-1.1, v.pitch + v.pitchV * dt); v.roll += v.rollV * dt; }
  // past the edge of the map, ease back towards the city
  if (!v.dead && !w.isOriginal && !wasOn) { const S = w.S, r = w.radar, cx = (r.x0 + r.w / 2) * S, cz = (r.z0 + r.h / 2) * S, out = Math.max(Math.abs(p.x - cx) - r.w / 2 * S, Math.abs(p.z - cz) - r.h / 2 * S) - 250; if (out > 0) { const q = wrap(Math.atan2(cx - p.x, cz - p.z) - v.yaw); v.yawV += clamp(q, -1, 1) * Math.min(1.4, out / 120) * dt * 4; if (v.driver?.isPlayer && !v.told) { v.told = true; v.game.ui.hint('Nothing but water out here. Turning back.'); } } else v.told = false; }
  v.yaw = wrap(v.yaw + v.yawV * dt); const soft = !v.dead && v.pitch > -.3 && Math.abs(v.roll) < .5 && v.alt < 9, fall = wasOn ? 0 : (1 - hold) * 12 + Math.max(0, .35 - thr) * 9, sink = soft ? Math.min(fall, 2.2 + v.alt * .7) : fall, cp = Math.cos(v.pitch), vy = a * Math.sin(v.pitch) - sink;
  if (v.dead && !wasOn) { vel.y -= CFG.GRAVITY * dt; vel.x *= .995; vel.z *= .995; } else { const k = wasOn ? 1 : ease(3.4, dt); vel.x += (Math.sin(v.yaw) * cp * a - vel.x) * k; vel.z += (Math.cos(v.yaw) * cp * a - vel.z) * k; vel.y += (vy - vel.y) * (wasOn && a < LIFT ? 0 : ease(4, dt)); }
  // move in short steps against walls: nose, middle, tail, both wings
  const n = Math.min(5, Math.max(1, Math.ceil(Math.hypot(vel.x, vel.y, vel.z) * dt / .9))), h = dt / n; let hit = 0; const ox = p.x, oz = p.z;
  for (let s = 0; s < n; s++) {
    p.x += vel.x * h; p.y += vel.y * h; p.z += vel.z * h;
    for (const [lx, ly, lz, r] of PROBES) { v.local(lx, ly, lz, V); G.x = V.x; G.y = V.y; G.z = V.z; const d = w.col.sphere(G, r, H, p.y + .5); if (!d) continue; p.x += H.nx * d; p.z += H.nz * d; const q = vel.x * H.nx + vel.z * H.nz; if (q < 0) { hit = Math.max(hit, -q); vel.x -= H.nx * q * 1.2; vel.z -= H.nz * q * 1.2; } }
  }
  if (hit > 2) { a *= Math.max(0, 1 - hit / 25); v.crash(hit); if (hit > 13) v.explode(); }
  // the ground
  const g = w.groundAt(p.x, p.y, p.z, 2.4, .5 + Math.max(0, -vel.y) * dt, G); let on = false;
  if (g && p.y <= g.y + .06 + (wasOn && vel.y <= .4 ? .35 : 0) && vel.y <= .6 + (wasOn ? 1 : 0)) {
    const s = Math.sin(v.yaw), c = Math.cos(v.yaw), down = -vel.y + Math.max(0, -(g.nx * vel.x + g.nz * vel.z)) * .5; v.slopeP = Math.atan2(-(g.nx * s + g.nz * c), g.ny); v.slopeR = Math.atan2(-(g.nx * c - g.nz * s), g.ny);
    if (!wasOn) { const bad = Math.abs(v.roll) > .5 || v.pitch < -.32; if (down > 14 || (bad && down > 5) || (v.dead && down > 3)) { if (v.dead) v.game.weapons.explode(p.x, p.y + 1, p.z, 6, 60, v.lastHit, v); else v.explode(); vel.multiplyScalar(.3); a *= .3; } else if (down > 6 || bad) v.damage((down - 4) * 60, null); if (down > 1.5) { v.game.audio.thud?.(p); v.game.fx.dust(p.x, p.y + .1, p.z, 6, .75, .73, .7); } if (!v.dead) { v.pitchV = v.rollV = 0; } }
    p.y = g.y; vel.y = Math.max(0, vel.y); on = !(a > LIFT && v.pitch > .06 && (y > .1 || a > 36)); if (!on) vel.y = Math.max(vel.y, 1.2);
  }
  if (wasOn && !on && g && a > LIFT && v.driver?.isPlayer) v.game.missions.onEvent('takeoff', { vehicle: v });
  v.grounded = on ? 4 : 0; v.air = a; v.fwd = a; v.lat = 0; v.spin += (on ? a : a * .4) * dt / v.model.R; if (v.turret) v.turret.rotation.z += (v.driver || v.power > .02 ? 9 + v.power * 26 : 0) * dt;
  if ((v.altT = (v.altT || 0) - dt) < 0) { v.altT = .12; const q = on ? null : w.groundAt(p.x, p.y, p.z, .5, 320, G); v.floorY = on ? p.y : q ? Math.max(q.y, w.isSea(p.x, p.z) ? w.seaY : -1e9) : w.seaY; } v.alt = Math.max(0, p.y - v.floorY);
  v.sync(); if (w.drowning(p)) v.sink(); if (Math.abs(p.x - ox) + Math.abs(p.z - oz) > 0) v.sleep = 0; v.effects(dt, on ? 4 : 0);
}
const PROBES = [[0, 1.3, 2.2, .7], [0, 1.4, 0, .7], [0, 1.6, -5.6, .4], [4.6, 2.5, .3, .45], [-4.6, 2.5, .3, .45]];

/** One plane always waits at the end of the runway. Fly it off and a new one is there next time you come by. */
export class Airfield {
  constructor(game) { this.game = game; this.t = 0; const S = game.world.S, R = WORLD.RUNWAY; this.at = game.world.isOriginal ? null : { x: R.x * S, z: R.z * S, yaw: R.yaw }; }
  update(dt) {
    const g = this.game, a = this.at; if (!a || (this.t -= dt) > 0) return; this.t = 1; const v = this.v, f = g.focus, d = Math.hypot(f.x - a.x, f.z - a.z), here = v && g.vehicles.list.includes(v) && !v.dead && !v.driver && Math.hypot(v.pos.x - a.x, v.pos.z - a.z) < 6;
    if (here) { v.persist = d < 520; if (d > 520) { g.vehicles.remove(v); this.v = null; } return; } if (d > 450 || (this.v && d < 160)) return;
    const y = g.world.groundAt(a.x, 60, a.z, 0, 120); if (!y || g.vehicles.nearest(a.x, a.z, 9)) return; this.v = g.vehicles.spawn('plane', a.x, y.y, a.z, a.yaw); this.v.persist = true;
  }
  blips() { return this.at && this.game.player.vehicle?.T.cls !== 'plane' ? [{ x: this.at.x, z: this.at.z, c: '#d8e4ea', s: '✈', far: false }] : []; }
}
