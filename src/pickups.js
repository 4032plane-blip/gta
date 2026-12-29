// Things lying about: weapons, health, armour, cash, bribes, hidden packages. Also the Quick Coat respray garages.
import * as THREE from 'three';
import { WEAPONS } from './weapons.js';
import { WORLD } from './world.js';
const C = { weapon: [1, .75, .25], health: [1, .25, .3], armor: [.35, .65, 1], cash: [.3, 1, .4], bribe: [.5, .6, 1], package: [1, .5, .9] };
const col = (g, c) => { const k = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = k.r; a[i * 3 + 1] = k.g; a[i * 3 + 2] = k.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const shape = (pts, d) => { const s = new THREE.Shape(); pts.forEach(([x, y], i) => i ? s.lineTo(x, y) : s.moveTo(x, y)); return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2); };
const star = (n, a, b) => Array.from({ length: n * 2 }, (_, i) => { const r = i % 2 ? b : a, t = i / n * Math.PI + Math.PI / 2; return [Math.cos(t) * r, Math.sin(t) * r]; });
export class Pickups {
  constructor(game) {
    this.game = game; this.list = []; this.mat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x222222 }); const heart = []; for (let i = 0; i < 26; i++) { const t = i / 26 * 6.283; heart.push([16 * Math.sin(t) ** 3 * .017, (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * .017]); }
    this.geo = { health: col(shape(heart, .12), '#d8202c'), armor: col(shape([[-.24, .28], [0, .34], [.24, .28], [.22, -.06], [0, -.32], [-.22, -.06]], .1), '#3f7fd0'), cash: col(new THREE.BoxGeometry(.34, .1, .18), '#4f9a58'), bribe: col(shape(star(5, .34, .15), .08), '#6d86ff'), package: col(new THREE.BoxGeometry(.34, .26, .24), '#b8874a') }; this.found = new Set(); this.packs = [];
  }
  add(kind, x, y, z, data = {}) { const m = kind === 'weapon' ? new THREE.Mesh(this.game.weapons.geo(data.id), this.game.weapons.mat) : new THREE.Mesh(this.geo[kind], this.mat); m.position.set(x, y + .75, z); m.visible = false; this.game.scene.add(m); const p = { kind, m, x, y, z, off: 0, ...data }; if (kind === 'weapon') { const b = this.game.weapons.meta[data.id]; m.geometry.computeBoundingSphere(); p.scale = data.id === 'grenade' || data.id === 'pistol' ? 1.7 : data.id === 'uzi' ? 1.4 : 1; m.scale.setScalar(p.scale); p.c = [-(b.min[0] + b.max[0]) / 2, -(b.min[1] + b.max[1]) / 2]; } this.list.push(p); return p; }
  /** Short-lived loot. */
  drop(kind, x, y, z, v) { if (kind === 'weapon' && !this.game.weapons.geo(v)) return; const live = this.list.filter(p => p.life); if (live.length > 24) this.remove(live[0]); this.add(kind, x + Math.random() - .5, y - .35, z + Math.random() - .5, kind === 'cash' ? { n: v, life: 30 } : { id: v, n: Math.ceil((WEAPONS[v].box || 1) * .4), life: 40 }); }
  remove(p) { this.game.scene.remove(p.m); const i = this.list.indexOf(p); if (i >= 0) this.list.splice(i, 1); }
  /** Permanent pickups, spread over the map from a fixed seed so saves stay valid. */
  populate() {
    const g = this.game, w = g.world, S = w.isOriginal ? 1 : w.S, nav = w.nav; let seed = 4242; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647, spot = () => { for (let i = 0; i < 40; i++) { const e = nav.edges[Math.floor(rnd() * nav.edges.length)], A = nav.nodes[e.a], B = nav.nodes[e.b], s = rnd() < .5 ? 1 : -1, t = rnd(), o = e.w / 2 + 2.6 + rnd() * 2, dx = (B.x - A.x) / e.len, dz = (B.z - A.z) / e.len; if (!(e.walk & (s > 0 ? 1 : 2)) || e.len < 6) continue; return { x: A.x + (B.x - A.x) * t - dz * o * s, y: A.y + (B.y - A.y) * t, z: A.z + (B.z - A.z) * t + dx * o * s }; } };
    const put = (kind, data, resp) => { const p = spot(); if (p) this.add(kind, p.x, p.y, p.z, { ...data, respawn: resp, loose: true }); }; ['bat', 'pistol', 'uzi', 'shotgun', 'ak47', 'm16', 'sniper', 'flame', 'molotov', 'grenade', 'rocket'].forEach((id, i) => { for (let k = 0; k < (i < 4 ? 6 : 4); k++) put('weapon', { id }, 360); }); for (let i = 0; i < 26; i++) put('health', {}, 180); for (let i = 0; i < 16; i++) put('armor', {}, 360); for (let i = 0; i < 18; i++) put('bribe', {}, 300);
    for (let i = 0; i < 100; i++) { const p = spot(); this.packs.push(this.add('package', p.x, p.y, p.z, { pack: i, loose: true })); }
    // a few useful things right by the front door
    const h = w.streetPoint(WORLD.SPAWN.x, WORLD.SPAWN.z), fx = Math.sin(h.heading), fz = Math.cos(h.heading); [['bat', 7], ['pistol', 10]].forEach(([id, d]) => this.add('weapon', h.x + fx * d, h.y, h.z + fz * d, { id, respawn: 360, loose: true }));
    this.garages = w.isOriginal ? [] : WORLD.RESPRAY.map(r => { const p = w.streetPoint(r.x, r.z, 0), n = p.road; return { x: p.x, y: p.y, z: p.z, r: 4.6, cool: 0 }; }); this.S = S;
  }
  hideFound() { for (const p of this.packs) p.gone = this.found.has(p.pack); }
  take(p) {
    const g = this.game, pl = g.player; switch (p.kind) {
      case 'weapon': if (pl.vehicle) return false; pl.give(p.id, p.n); g.ui.toast(WEAPONS[p.id].name); break; case 'health': if (pl.health >= 100) return false; pl.health = 100; break; case 'armor': if (pl.armor >= 100) return false; pl.armor = 100; break;
      case 'cash': g.earn(p.n); break; case 'bribe': if (!g.police.stars) return false; g.police.lose(1); g.ui.toast('Police bribe'); break;
      case 'package': { this.found.add(p.pack); p.gone = true; g.earn(100); const n = this.found.size; g.ui.big(`Hidden package ${n} of 100`, '$100'); if (n % 10 === 0) { const r = ['bat', 'pistol', 'uzi', 'shotgun', 'ak47', 'm16', 'grenade', 'sniper', 'flame', 'rocket'][n / 10 - 1]; pl.give(r); g.ui.hint(`${n} packages found: ${WEAPONS[r].name} delivered.`); if (n === 100) g.earn(1000000); } g.autosave(); break; }
    } g.audio.pickup(p.kind); g.missions.onEvent('pickup', { pickup: p }); return true;
  }
  update(dt) {
    const g = this.game, t = g.time, pl = g.player, f = g.focus;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i]; if (p.life && (p.life -= dt) <= 0) { this.remove(p); continue; } if (p.off > 0) { p.off -= dt; p.m.visible = false; continue; } const dx = p.x - f.x, dz = p.z - f.z, d = Math.abs(dx) + Math.abs(dz), on = d < 110 && !p.gone; p.m.visible = on; if (!on) continue;
      if (p.loose && !p.fixed) { p.fixed = true; const w = g.world, q = w.groundAt(p.x, p.y + 1.2, p.z, 1, 4); if (q) p.y = q.y; if (!q || w.col.sphere({ x: p.x, y: p.y + .9, z: p.z }, .45, {})) { const n = w.nav.nearest(p.x, p.z, p.y); p.x = n.x + (p.x - n.x) * .62; p.z = n.z + (p.z - n.z) * .62; const k = w.groundAt(p.x, n.y + 1, p.z, 1, 3); p.y = k ? k.y : n.y; } }
      const y = p.y + .8 + Math.sin(t * 2 + p.x) * .07, a = t * 1.9; if (p.c) { p.m.position.set(p.x + Math.cos(a) * p.c[0] * p.scale, y + p.c[1] * p.scale, p.z - Math.sin(a) * p.c[0] * p.scale); } else p.m.position.set(p.x, y, p.z); p.m.rotation.y = a; const c = C[p.kind]; g.fx.glow(p.x, y, p.z, 1.7, c[0], c[1], c[2], .34 + Math.sin(t * 4) * .07);
      if (!pl.dead && !g.frozen && Math.hypot(dx, dz) < (pl.vehicle ? 2.2 : 1.1) && Math.abs(p.y - f.y) < 1.8 && this.take(p)) { if (p.respawn) p.off = p.respawn; else if (p.kind !== 'package') this.remove(p); }
    }
    for (const r of this.garages || []) {
      if (r.cool > 0) r.cool -= dt; const d = Math.hypot(r.x - f.x, r.z - f.z); if (d > 90) continue; g.marker(r.x, r.y, r.z, 2.6, .25, 1, .45); const v = pl.vehicle; if (!v || d > r.r || r.cool > 0 || v.speed > 9 || g.frozen || Math.abs(r.y - f.y) > 3) { if (d > 14) r.told = false; continue; }
      if (r.told) continue; r.told = true; if (['patrol', 'tacvan', 'bureau', 'troop', 'tank', 'ladder', 'medic'].includes(v.key)) { g.ui.hint('Quick Coat: "I am not touching that one."'); continue; } const cost = g.police.stars ? 1000 * g.police.stars : 150; if (g.player.cash < cost) { g.ui.hint(`Quick Coat: a respray costs $${cost}. Come back when you have it.`); continue; }
      r.cool = 20; g.frozen = true; g.ui.fade(1, .5); g.audio.spray(); setTimeout(() => { g.earn(-cost); const c = ['#7a1f1f', '#23415f', '#2f5a38', '#d8d3c4', '#1d1f22', '#b0651f', '#54365c', '#1b4f8a'].filter(c => c !== v.color); if (!v.T.color) v.setColor(c[Math.floor(Math.random() * c.length)]); v.health = v.T.hp; v.burn = 0; v.flat = false; v.vel.set(0, 0, 0); g.police.reset(); g.world.advance(180); g.ui.fade(0, .6); g.frozen = false; g.ui.big('Quick Coat', `Resprayed and repaired. $${cost}`); g.missions.onEvent('respray', { vehicle: v }); }, 1500);
    }
  }
}
