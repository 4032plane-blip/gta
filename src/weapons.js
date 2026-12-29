// Weapons: definitions, hitscan and melee, thrown and rocket projectiles, explosions and fire.
import * as THREE from 'three';
import { lampLit } from './lights.js';
/** dmg per hit (people have 100 health), rate = seconds between shots, spread in radians, two = held in both hands. */
export const WEAPONS = {
  fist: { name: 'Fists', slot: 0, melee: true, dmg: 13, range: 1.45 },
  bat: { name: 'Baseball Bat', slot: 1, melee: true, dmg: 40, range: 1.95 },
  pistol: { name: 'Pistol', slot: 2, dmg: 26, rate: .26, mag: 12, range: 80, spread: .012, kick: .7, reload: 1.1, box: 36, auto: false },
  uzi: { name: 'Uzi', slot: 3, dmg: 15, rate: .075, mag: 30, range: 60, spread: .038, kick: .4, reload: 1.3, box: 90, auto: true },
  shotgun: { name: 'Shotgun', slot: 4, dmg: 19, pellets: 9, rate: .85, mag: 8, range: 36, spread: .05, kick: 1.4, reload: 1.9, box: 16, two: true },
  ak47: { name: 'AK-47', slot: 5, dmg: 29, rate: .11, mag: 30, range: 110, spread: .02, kick: .55, reload: 1.7, box: 60, auto: true, two: true },
  m16: { name: 'M16', slot: 6, dmg: 25, rate: .07, mag: 40, range: 130, spread: .015, kick: .4, reload: 1.7, box: 80, auto: true, two: true },
  sniper: { name: 'Sniper Rifle', slot: 7, dmg: 130, rate: 1.2, mag: 5, range: 400, spread: .0005, kick: 1.6, reload: 2, box: 10, two: true, scope: true },
  flame: { name: 'Flamethrower', slot: 8, dmg: 9, rate: .05, mag: 200, range: 9, spread: .1, kick: 0, reload: 1.6, box: 200, auto: true, two: true, stream: true },
  molotov: { name: 'Molotovs', slot: 9, thrown: true, rate: .9, mag: 1, box: 5 },
  grenade: { name: 'Grenades', slot: 10, thrown: true, rate: .9, mag: 1, box: 5 },
  rocket: { name: 'Rocket Launcher', slot: 11, rate: 1.4, mag: 1, range: 200, spread: 0, kick: 1.8, reload: 1.3, box: 4, two: true, projectile: 'rocket' },
};
export const ORDER = Object.keys(WEAPONS);
const V = new THREE.Vector3(), D = new THREE.Vector3(), O = new THREE.Vector3(), HIT = {}, rnd = a => (Math.random() * 2 - 1) * a;
export class Weapons {
  constructor(game) { this.game = game; this.shots = []; this.meshes = new Map(); this.meta = {}; this.geos = {}; this.pool = []; }
  async load(base) {
    const [j, b, t] = await Promise.all([fetch(base + 'weapons.json').then(r => r.json()), fetch(base + 'weapons.bin').then(r => r.arrayBuffer()), new THREE.TextureLoader().loadAsync(base + 'weapons.png')]);
    t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; this.mat = lampLit(new THREE.MeshLambertMaterial({ map: t, side: THREE.DoubleSide })); this.meta = j; const all = new THREE.InterleavedBuffer(new Float32Array(b), 8);
    for (const k in j) { const m = j[k], g = new THREE.BufferGeometry(), ib = new THREE.InterleavedBuffer(all.array.slice(m.at * 8, (m.at + m.n) * 8), 8); g.setAttribute('position', new THREE.InterleavedBufferAttribute(ib, 3, 0)); g.setAttribute('normal', new THREE.InterleavedBufferAttribute(ib, 3, 3)); g.setAttribute('uv', new THREE.InterleavedBufferAttribute(ib, 2, 6)); g.computeBoundingSphere(); this.geos[k] = g; }
    this.rocketGeo = new THREE.CylinderGeometry(.05, .07, .5, 6).rotateZ(-Math.PI / 2); this.rocketMat = new THREE.MeshLambertMaterial({ color: 0x59604a });
  }
  def(id) { return WEAPONS[id]; }
  geo(id) { return this.geos[id]; }

  // ------------------------------------------------------------ hit tests
  /** First thing along a ray: {t, kind: 'world'|'actor'|'car'|'heli'|null, obj, head, x, y, z}. Starts looking after `min` metres. */
  trace(o, d, max, skip, min = 0) {
    const g = this.game, wh = {}, wt = g.world.ray(o, d, max, wh); let best = wt < max - .001 ? { t: wt, kind: 'world', nx: wh.nx, ny: wh.ny, nz: wh.nz } : { t: max, kind: null }; const hl = Math.hypot(d.x, d.z) || 1e-6;
    g.actors(a => {
      if (a === skip || a.gone || a.state === 'drive' || a.state === 'enter') return; const x = a.pos.x - o.x, z = a.pos.z - o.z, t = (x * d.x + z * d.z) / (hl * hl); if (t < min || t > best.t) return; const down = a.state === 'down' || a.state === 'getup', off = Math.hypot(o.x + d.x * t - a.pos.x, o.z + d.z * t - a.pos.z); if (off > (down ? .75 : .36)) return;
      const y = o.y + d.y * t - a.pos.y; if (y < -.05 || y > (down ? .55 : a.cower ? 1.1 : 1.85)) return; best = { t: Math.max(min, t - .2), kind: 'actor', obj: a, head: !down && y > 1.5 && off < .2 };
    });
    for (const v of g.vehicles.list) {
      if (v === skip || v === skip?.vehicle) continue; const x = v.pos.x - o.x, z = v.pos.z - o.z, along = x * d.x + z * d.z; if (along < -6 || along > best.t + 6) continue; const s = Math.sin(v.yaw), c = Math.cos(v.yaw), ox = -(x * c - z * s), oz = -(x * s + z * c), oy = o.y - v.pos.y, dx = d.x * c - d.z * s, dz = d.x * s + d.z * c; let t0 = min, t1 = best.t;
      for (const [p, q, a, b] of [[ox, dx, -v.T.wid / 2, v.T.wid / 2], [oy, d.y, .15, v.T.hgt * .96], [oz, dz, -v.T.len / 2, v.T.len / 2]]) { if (Math.abs(q) < 1e-6) { if (p < a || p > b) { t0 = 1e9; break; } continue; } const u = (a - p) / q, w = (b - p) / q; t0 = Math.max(t0, Math.min(u, w)); t1 = Math.min(t1, Math.max(u, w)); }
      if (t0 < t1) best = { t: t0, kind: 'car', obj: v };
    }
    g.props?.trace(o, d, best, min);
    const h = g.police?.heli; if (h && !h.dead) { const x = h.pos.x - o.x, y = h.pos.y + 1.6 - o.y, z = h.pos.z - o.z, t = x * d.x + y * d.y + z * d.z, q = Math.hypot(x - d.x * t, y - d.y * t, z - d.z * t); if (t > min && t < best.t && q < 2.6) best = { t: t - 2, kind: 'heli', obj: h }; }
    best.x = o.x + d.x * best.t; best.y = o.y + d.y * best.t; best.z = o.z + d.z * best.t; return best;
  }
  /** Fire one shot from `who`, starting at the muzzle and heading for `aim` (a point). */
  fire(who, id, aim, { spread = 1, dmg = 1 } = {}) {
    const w = WEAPONS[id], g = this.game; who.muzzle(O); const yaw = Math.atan2(aim.x - O.x, aim.z - O.z); who.recoil = w.kick; const isP = who.isPlayer;
    if (w.projectile) { D.copy(aim).sub(O).normalize(); this.launch('rocket', O, D.multiplyScalar(38), who); g.audio.shot(id, who.pos); g.fx.smoke(O.x, O.y, O.z, 1.2, .2); }
    else if (w.stream) { D.copy(aim).sub(O).normalize(); g.audio.shot(id, who.pos); for (let i = 0; i < 3; i++) g.fx.fire_.add(O.x, O.y, O.z, D.x * 15 + rnd(1.2), D.y * 15 + rnd(1.2), D.z * 15 + rnd(1.2), .5 + Math.random() * .2, .25, 1.5, 1, .45 + Math.random() * .3, .1, .9, -2, 1); g.fx.lightAt(O.x + D.x * 3, O.y, O.z + D.z * 3, 12, 0xff7722);
      g.actors(a => { if (a === who || a.gone) return; V.copy(a.pos).sub(O); V.y += .9; const l = V.length(); if (l < w.range && V.dot(D) / l > .93 && g.world.clear(O.x, O.y, O.z, a.pos.x, a.pos.y + 1, a.pos.z)) { this.ignite(a, who); a.hurt(w.dmg * .5, who, 'fire'); } }); for (const v of g.vehicles.list) { V.copy(v.pos).sub(O); const l = V.length(); if (v !== who.vehicle && l < w.range + 1 && V.dot(D) / l > .85) v.damage(18, who); } }
    else {
      g.audio.shot(id, who.pos); g.fx.muzzle(O.x, O.y, O.z); if (id !== 'shotgun' || Math.random() < 2) g.fx.shell(who.pos.x, who.chestY + .15, who.pos.z, yaw);
      for (let i = 0; i < (w.pellets || 1); i++) {
        D.copy(aim).sub(O).normalize(); const s = w.spread * spread; D.x += rnd(s); D.y += rnd(s); D.z += rnd(s); D.normalize(); const h = this.trace(O, D, w.range, who); if (i < 3) g.fx.tracer(O, h); const n = w.dmg * dmg * (w.pellets ? Math.max(.3, 1 - h.t / w.range) : 1);
        if (h.kind === 'actor') { g.fx.bleed(h.x, h.y, h.z, 5); g.audio.hit(h.obj.pos); h.obj.hurt(n * (h.head ? 3.2 : 1), who, 'bullet'); if (id === 'shotgun' && h.t < 9 && !h.obj.dead && h.obj.state === 'foot') h.obj.knock(D.x * 5, 2, D.z * 5, 1.5); }
        else if (h.kind === 'car') { g.fx.sparks(h.x, h.y, h.z, 3); g.audio.ping(h); h.obj.damage(n * .9, who); if (h.obj.driver && !h.obj.driver.isPlayer && Math.random() < .16) h.obj.driver.hurt(n * .8, who, 'bullet'); else if (h.obj.driver?.isPlayer && h.obj.T.cls !== 'tank' && Math.random() < .12) h.obj.driver.hurt(n * .5, who, 'bullet'); }
        else if (h.kind === 'heli') { g.fx.sparks(h.x, h.y, h.z, 3); h.obj.damage(n, who); } else if (h.kind === 'world') { g.fx.dust(h.x, h.y, h.z, 2); if (Math.random() < .4) g.fx.sparks(h.x, h.y, h.z, 2, h.nx, h.ny, h.nz); }
      }
    }
    g.noise(who.pos, id === 'flame' ? 15 : 45, who); if (isP) g.police.crime('shoot', who.pos);
  }
  /** Melee swing: hurts whoever stands in front when the clip lands. */
  swing(who, id, combo = 0) {
    const w = WEAPONS[id], g = this.game, fists = [['jab', 1.5, .38, 1], ['hook', 1.3, .4, 1.15], ['jab', 1.6, .38, 1], ['roundhouse', 1.2, .45, 2.1]], down = this.downedNear(who), m = down ? ['stomp', 1.2, .5, 1.3] : id === 'bat' ? [combo % 2 ? 'batV' : 'batH', 1.35, .42, 1] : fists[combo % 4];
    who.act(m[0], m[1], m[2], { onHit: () => { const heavy = m[0] === 'roundhouse' || id === 'bat', s = Math.sin(who.yaw), c = Math.cos(who.yaw); let any = false; g.audio.whoosh(who.pos);
      g.actors(a => { if (a === who || a.gone || a.state === 'drive' || (who.cop && a.cop)) return; const x = a.pos.x - who.pos.x, z = a.pos.z - who.pos.z, d = Math.hypot(x, z); if (d > w.range || Math.abs(a.pos.y - who.pos.y) > 1.2 || (x * s + z * c) / (d || 1) < .35) return; if (a.state === 'down' && !down && !heavy) return; any = true; a.hurt(w.dmg * m[3] * (who.isPlayer ? 1 : .55), who, id === 'bat' ? 'bat' : 'fist'); g.fx.bleed(a.pos.x, a.pos.y + (a.state === 'down' ? .2 : 1.5), a.pos.z, 3); g.audio.punch(a.pos, heavy); if (heavy && !a.dead && a.state === 'foot') a.knock(s * 4, 2.2, c * 4, 1.2); else if (a.state === 'foot') { a.vel.x += s * 2.5; a.vel.z += c * 2.5; } if (who.isPlayer) g.police.crime(a.cop ? 'hitCop' : 'assault', who.pos); });
      if (!any) { const v = g.vehicles.nearest(who.pos.x + s, who.pos.z + c, 2.2); if (v) { v.damage(w.dmg * .8, who); g.fx.sparks(who.pos.x + s, who.pos.y + 1, who.pos.z + c, 3); g.audio.ping(who.pos); if (v.locked && v.alarm <= 0) v.alarm = 8; } g.props?.hit(who.pos.x + s, who.pos.y, who.pos.z + c, 1, s * 3, c * 3); } } });
  }
  downedNear(who) { let r = null; this.game.actors(a => { if (a !== who && a.state === 'down' && !a.dead && Math.hypot(a.pos.x - who.pos.x, a.pos.z - who.pos.z) < 1.3) r = a; }); return r; }
  /** Overarm throw; the thing leaves the hand part-way through the clip. */
  toss(who, id, dir) { who.act('throw', 1.5, .45, { onHit: () => { who.hand.getWorldPosition(O); D.copy(dir).normalize().multiplyScalar(17); D.y += 4.5; this.launch(id, O, D, who); this.game.audio.whoosh(who.pos); } }); }

  // ------------------------------------------------------------ projectiles
  launch(kind, o, v, owner) { const m = this.pool.pop() || new THREE.Mesh(), r = kind === 'rocket' || kind === 'shell'; m.geometry = r ? this.rocketGeo : this.geos[kind]; m.material = r ? this.rocketMat : this.mat; m.position.copy(o); this.game.scene.add(m); this.shots.push({ kind, m, p: m.position, v: v.clone(), owner, t: kind === 'grenade' ? 2.4 : 6, spin: 0 }); }
  update(dt) {
    const g = this.game;
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i], fly = s.kind === 'rocket' || s.kind === 'shell'; s.t -= dt; if (!fly) s.v.y -= 16 * dt; const l = s.v.length() * dt; D.copy(s.v).normalize(); let boom = s.t <= 0; const h = l > 1e-5 ? this.trace(s.p, D, l + .1, s.owner) : { kind: null };
      if (h.kind) { if (s.kind === 'grenade') { if (h.kind === 'world') { const n = s.v.x * h.nx + s.v.y * h.ny + s.v.z * h.nz; s.v.x -= 1.5 * n * h.nx; s.v.y -= 1.5 * n * h.ny; s.v.z -= 1.5 * n * h.nz; s.v.multiplyScalar(.62); } else s.v.multiplyScalar(-.25); if (s.v.length() > 1.5) g.audio.ping(s.p); } else boom = true; } else s.p.addScaledVector(s.v, dt);
      if (fly) { s.m.quaternion.setFromUnitVectors(V.set(1, 0, 0), D); g.fx.smoke(s.p.x, s.p.y, s.p.z, .5, .3, .3); g.fx.glow(s.p.x, s.p.y, s.p.z, 1.6, 1, .6, .2, .9); } else { s.spin += dt * 9; s.m.rotation.set(s.spin, 0, s.spin * .7); if (s.kind === 'molotov') g.fx.flame(s.p.x, s.p.y + .15, s.p.z, .22); }
      if (g.world.isSea(s.p.x, s.p.z) && s.p.y < g.world.seaY) { g.fx.splash(s.p.x, g.world.seaY, s.p.z); g.audio.splash(s.p); this.drop(i); continue; }
      if (boom) { const p = s.p.clone(); this.drop(i); if (s.kind === 'molotov') { const y = g.world.groundAt(p.x, p.y + .5, p.z, .5, 6)?.y ?? p.y; g.audio.glass(p); g.fx.addFire(p.x, y, p.z, 3, 8, s.owner); this.burn({ x: p.x, y, z: p.z, r: 3, owner: s.owner }); g.noise(p, 25, s.owner); if (s.owner?.isPlayer) g.police.crime('fire', p); } else this.explode(p.x, p.y, p.z, s.kind === 'shell' ? 8 : 7, s.kind === 'shell' ? 190 : 150, s.owner); }
    }
    g.actors(a => { if (a.onFire > 0 && !a.gone) { a.onFire -= dt; if (Math.random() < dt * 26) g.fx.flame(a.pos.x, a.pos.y + (a.state === 'down' ? .2 : .5 + Math.random()), a.pos.z, .5); a.hurt(dt * 15, a.fireBy, 'fire'); } });
  }
  drop(i) { const s = this.shots.splice(i, 1)[0]; this.game.scene.remove(s.m); s.m.rotation.set(0, 0, 0); this.pool.push(s.m); }
  ignite(a, by) { if (a.state === 'drive' || a.fireproof) return; if (a.onFire <= 0 && a.state === 'foot' && !a.isPlayer) a.scare?.(by || a, 12); a.onFire = Math.max(a.onFire, a.isPlayer ? 2 : 6); a.fireBy = by; }
  burn(f) { const g = this.game; g.actors(a => { if (!a.gone && Math.hypot(a.pos.x - f.x, a.pos.z - f.z) < f.r + .3 && Math.abs(a.pos.y - f.y) < 1.8) this.ignite(a, f.owner); }); for (const v of g.vehicles.list) if (Math.hypot(v.pos.x - f.x, v.pos.z - f.z) < f.r + 1.2 && Math.abs(v.pos.y - f.y) < 2) v.damage(70, f.owner); }
  explode(x, y, z, r, dmg, by, src) {
    const g = this.game; g.fx.explosion(x, y, z, r / 7); g.audio.explosion({ x, y, z });
    g.actors(a => { if (a.gone || a.state === 'drive') return; const dx = a.pos.x - x, dy = a.pos.y + .8 - y, dz = a.pos.z - z, d = Math.hypot(dx, dy, dz); if (d > r) return; const k = 1 - d / r, n = Math.hypot(dx, dz) || 1; a.knock(dx / n * 11 * k, 4 + 6 * k, dz / n * 11 * k, 2); a.hurt(dmg * k * 1.2, by, 'explosion'); });
    for (const v of [...g.vehicles.list]) { if (v === src) continue; const dx = v.pos.x - x, dz = v.pos.z - z, d = Math.hypot(dx, dz); if (d > r + 1.5 || Math.abs(v.pos.y - y) > r) continue; const k = 1 - d / (r + 1.5), m = 1500 / Math.max(900, v.T.mass), n = d || 1; v.vel.x += dx / n * 9 * k * m; v.vel.z += dz / n * 9 * k * m; v.vel.y += 5 * k * m; v.sleep = 0; v.damage(dmg * 7.5 * k, by); }
    const h = g.police.heli; if (h && !h.dead && Math.hypot(h.pos.x - x, h.pos.y + 1 - y, h.pos.z - z) < r) h.damage(900, by); g.props?.blast(x, y, z, r); g.noise({ x, y, z }, 70, by); if (by?.isPlayer) g.police.crime('explosion', { x, y, z });
  }
}
