// Breakable street furniture: the map's own (lifted out of the city by tools/find-props.py) plus extra pieces along the pavements.
import * as THREE from 'three';
import { CFG } from './config.js';
import { LAMPS, lampLit, paintLamps } from './lights.js';
const box = (w, h, d, x, y, z, c) => { const g = new THREE.BoxGeometry(w, h, d).toNonIndexed().translate(x, y, z), k = new THREE.Color(c), a = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) { a[i] = k.r; a[i + 1] = k.g; a[i + 2] = k.b; } g.deleteAttribute('uv'); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const cyl = (r0, r1, h, x, y, z, c, n = 7) => { const g = new THREE.CylinderGeometry(r0, r1, h, n).toNonIndexed().translate(x, y, z), b = box(1, 1, 1, 0, 0, 0, c), k = b.attributes.color, a = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) { a[i] = k.getX(0); a[i + 1] = k.getY(0); a[i + 2] = k.getZ(0); } g.deleteAttribute('uv'); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const join = l => { const g = new THREE.BufferGeometry(); for (const n of ['position', 'normal', 'color']) { const a = new Float32Array(l.reduce((s, q) => s + q.attributes[n].array.length, 0)); let o = 0; for (const q of l) { a.set(q.attributes[n].array, o); o += q.attributes[n].array.length; } g.setAttribute(n, new THREE.BufferAttribute(a, 3)); } return g; };
// Simple stand-ins, only used when there is no map (the built-in test district).
const SIMPLE = {
  hydrant: { h: .8, r: .3, geo: () => join([cyl(.13, .16, .6, 0, .3, 0, '#a3271d'), cyl(.05, .14, .16, 0, .68, 0, '#a3271d'), cyl(.18, .18, .06, 0, .05, 0, '#701a14'), box(.42, .13, .13, 0, .46, 0, '#c8b26a')]) },
  lamp: { r: .22, h: 6.4, geo: () => join([cyl(.06, .1, 6.2, 0, 3.1, 0, '#3c4144', 6), box(.09, .09, 1.7, 0, 6.15, .8, '#3c4144'), box(.24, .1, .55, 0, 6.08, 1.6, '#d9d6c4'), cyl(.17, .2, .3, 0, .15, 0, '#2c3032')]) },
  signal: { r: .22, h: 3.4, geo: () => join([cyl(.06, .09, 3.3, 0, 1.65, 0, '#43484a', 6), box(.34, .95, .26, 0, 3, .12, '#23282a'), box(.28, .28, .02, 0, 3.3, .25, '#3a1512'), box(.28, .28, .02, 0, 3, .25, '#3a3012'), box(.28, .28, .02, 0, 2.7, .25, '#123a1a')]) },
  crate: { r: .5, h: .9, geo: () => join([box(.86, .86, .86, 0, .43, 0, '#8a6a42'), box(.9, .1, .9, 0, .08, 0, '#6b4f2f'), box(.9, .1, .9, 0, .8, 0, '#6b4f2f')]) },
  bin: { r: .32, h: 1, geo: () => join([cyl(.3, .25, .9, 0, .45, 0, '#4a5552', 8), cyl(.33, .33, .07, 0, .92, 0, '#2d3533', 8)]) },
  mailbox: { r: .33, h: 1.2, geo: () => join([box(.5, .8, .46, 0, .75, 0, '#2a4a78'), box(.5, .16, .34, 0, 1.2, 0, '#2a4a78'), box(.08, .36, .08, .18, .18, .16, '#222'), box(.08, .36, .08, -.18, .18, .16, '#222'), box(.08, .36, .08, .18, .18, -.16, '#222'), box(.08, .36, .08, -.18, .18, -.16, '#222')]) },
};
/** mass: how much it slows a car. min: speed (m/s) a car needs to knock it over. r: thickness of a post; anything else uses its model's footprint. */
const KINDS = {
  lamp: { r: .2, mass: 140, min: 6 }, signal: { r: .2, mass: 130, min: 6 }, sign: { r: .1, mass: 30, min: 3 }, hydrant: { mass: 60, min: 3 }, payphone: { mass: 90, min: 4 }, newsbox: { mass: 50, min: 2.5 }, mailbox: { mass: 70, min: 3 },
  cardboard: { mass: 10, min: 1, wood: 1, cash: .2 }, crate: { mass: 45, min: 2.5, wood: 1, cash: .3 }, dumpster: { mass: 420, min: 7, flat: 1 }, cone: { mass: 4, min: .5 }, barrel: { mass: 40, min: 2 }, drum: { mass: 15, min: 1 },
  bench: { mass: 60, min: 3, wood: 1 }, bin: { mass: 20, min: 1.5 }, basket: { mass: 25, min: 2 }, barrier: { mass: 30, min: 2, wood: 1 }, table: { mass: 80, min: 4, wood: 1, flat: 1 },
};
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), O = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1), E = new THREE.Euler(), UP = new THREE.Vector3(0, 1, 0), FR = new THREE.Frustum(), BALL = new THREE.Sphere(), FINE = 8, RESET = 20;
export class Props {
  constructor(game) {
    this.game = game; const W = game.world, nav = W.nav, map = W.furniture, all = this.all = []; this.grid = new Map(); this.fine = new Map(); this.live = []; this.flying = []; this.gush = []; this.broken = new Set(); this.t = 0; let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const mat = map?.material || lampLit(new THREE.MeshLambertMaterial({ vertexColors: true }));
    this.types = map ? map.types.map(t => this.shape(t.name, t.geo, t.min, t.max, t.glow)) : Object.entries(SIMPLE).map(([k, d]) => this.shape(k, d.geo(), [-d.r, 0, -d.r], [d.r, d.h, d.r], k === 'lamp' ? [[0, 6, 1.6]] : k === 'signal' ? [[0, 2.7, .27]] : []));
    const first = {}; for (const t of this.types) (first[t.kind] ||= []).push(t); const add = (kind, o) => { const l = first[kind]; if (l) all.push({ kind, type: l[Math.floor(rnd() * l.length)], ...o }); };
    if (map) for (const [t, x, y, z, a, b, c, w] of map.items) { const T = this.types[t], q = w === undefined ? new THREE.Quaternion().setFromAxisAngle(UP, a) : new THREE.Quaternion(a, b, c, w); all.push({ kind: T.kind, type: T, x: x * W.S, y: y * W.S, z: z * W.S, q, yaw: Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.x * q.x + q.y * q.y)), ok: true, map: true }); }
    // extra pieces where the pavements would be bare; lamps only if the map brought none
    nav.edges.forEach(e => { const A = nav.nodes[e.a], B = nav.nodes[e.b], dx = (B.x - A.x) / e.len, dz = (B.z - A.z) / e.len; if (!e.walk || e.w < 5) return; for (const s of [1, -1]) { if (!(e.walk & (s > 0 ? 1 : 2))) continue; for (let t = 7 + rnd() * 9; t < e.len - 6; t += 13 + rnd() * 16) { const k = t / e.len, w = (A.w + (B.w - A.w) * k) / 2, r = rnd(), kind = r < .3 ? 'lamp' : r < .5 ? 'hydrant' : r < .7 ? (map && r > .62 ? 'basket' : 'bin') : r < .84 ? (map ? 'newsbox' : 'mailbox') : map ? 'cardboard' : 'crate', o = w + (kind === 'lamp' || kind === 'hydrant' ? .75 : 1.1 + rnd() * 1.4); if (kind === 'lamp' && map) continue; add(kind, { x: A.x + dx * t - dz * o * s, y: A.y + (B.y - A.y) * k, z: A.z + dz * t + dx * o * s, yaw: Math.atan2(dz * s, -dx * s) }); } } });
    const lit = nav.nodes.filter(n => n.lights), served = new Set(); if (map) for (const p of all) if (p.kind === 'signal') served.add(this.aimLights(p, lit));
    for (const n of lit) if (!served.has(n)) for (const l of n.links) { if (l.len < 14 || !l.walk) continue; const o = n.w / 2 + .9, d = Math.min(l.len * .4, n.w / 2 + 1.5), g = first.signal[0].glow[0]; /* far side of the approach, on its right; the arm reaches back over the road */ const p = { x: n.x + l.dx * d + l.dz * o, y: n.y, z: n.z + l.dz * d - l.dx * o, yaw: map ? Math.atan2(-l.dz, l.dx) - Math.atan2(g[0], g[2]) : Math.atan2(l.dx, l.dz) }; if (!map) p.heads = [{ x: g[0], z: g[2], node: n, link: nav.nodes[l.to].links.find(q => q.edge === l.edge) }]; add('signal', p); if (map) this.aimLights(all.at(-1), [n]); }
    let id = 0; for (const p of all) { p.id = ++id; p.q ||= new THREE.Quaternion().setFromAxisAngle(UP, p.yaw); if (!p.map) p.y += p.type.lift; for (const [g, c] of [[this.grid, 40], [this.fine, FINE]]) { const k = Math.floor(p.x / c) * 4096 + Math.floor(p.z / c); (g.get(k) || g.set(k, []).get(k)).push(p); } }
    const b = W.bridge?.dyn; if (b) for (const p of all) p.span = p.x > b.x0 && p.x < b.x1 && p.z > b.z0 && p.z < b.z1 && Math.abs(p.y - W.bridge.base) < 14;
    for (const t of this.types) { const m = t.mesh = new THREE.InstancedMesh(t.geo, mat, Math.min(400, all.reduce((n, p) => n + (p.type === t), 0)) + 24); m.frustumCulled = false; m.count = 0; m.visible = false; game.scene.add(m); }
  }
  /** Collision and motion data for one model: a row of circles along its longer side. lift = height of the model's origin above its foot, mid = its middle above its origin. */
  shape(kind, geo, lo, hi, glow) {
    const K = KINDS[kind], h = hi[1] - lo[1], a = (hi[0] - lo[0]) / 2, b = (hi[2] - lo[2]) / 2, r = K.r || Math.min(a, b) * .94, long = K.r ? 0 : Math.max(0, Math.max(a, b) - r), n = long > r * .25 ? Math.ceil(long / r) : 0, pts = [];
    for (let i = -n; i <= n; i++) { const o = n ? i / n * long : 0; pts.push(a > b ? [o, 0] : [0, o]); } return { kind, K, geo, glow, h, r, pts, lift: -lo[1], mid: K.r ? 0 : (hi[1] + lo[1]) / 2, n: 0, extra: 0 };
  }
  /** Works out which junction a hanging signal belongs to and which approach each of its two faces is for. */
  aimLights(p, nodes) {
    const g = p.type.glow[0], s = Math.sin(p.yaw), c = Math.cos(p.yaw), hx = g[0] * c + g[2] * s, hz = g[2] * c - g[0] * s, L = Math.hypot(hx, hz), x = p.x + hx, z = p.z + hz; let best = null, bd = 1e9;
    for (const n of nodes) { const d = Math.hypot(n.x - x, n.z - z); if (d < bd && d < n.w / 2 + 18 && Math.abs(n.y - p.y) < 6) { bd = d; best = n; } } p.heads = []; if (!best) return null;
    for (const k of [1, -1]) { const fx = hz / L * k, fz = -hx / L * k; let link = null, m = .35; for (const l of best.links) { const q = l.dx * fx + l.dz * fz; if (q > m) { m = q; link = this.game.world.nav.nodes[l.to].links.find(o => o.edge === l.edge); } } p.heads.push({ x: hx + fx * 1.12, z: hz + fz * 1.12, node: best, link }); }
    const a = p.heads.find(h => h.link); for (const h of p.heads) h.link ||= a?.link; p.heads = p.heads.filter(h => h.link); return best;
  }
  near(x, z, fn) { const i = Math.floor(x / FINE), j = Math.floor(z / FINE); for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) { const l = this.fine.get(a * 4096 + b); if (l) for (const p of l) if (!p.broken && p.ok) fn(p); } }
  /** Calls fn(x, z) for each collision circle of a piece. */
  circles(p, fn) { const s = Math.sin(p.yaw), c = Math.cos(p.yaw); for (const [a, b] of p.type.pts) fn(p.x + a * c + b * s, p.z + b * c - a * s); }
  foot(p) { return p.y - p.type.lift + (p.span ? this.game.world.bridge.group.position.y : 0); }
  /** Added pieces are checked against the real map the first time they come near: right height, not inside a wall or another piece, nothing where the map has no pavement. */
  valid(p) {
    if (p.ok !== undefined) return p.ok; const w = this.game.world, y0 = p.y - p.type.lift, g = w.groundAt(p.x, y0 + 1.2, p.z, .8, 2.6); if (!g || g.ny < .9) return p.ok = false; const y = g.y; if (w.col.sphere({ x: p.x, y: y + 1, z: p.z }, .42 + (p.type.K.r ? 0 : p.type.r * .6), {})) return p.ok = false;
    const n = w.nav.nearest(p.x, p.z, y0); if (n.d < n.w * .4 && p.kind !== 'signal') return p.ok = false; let free = true; this.near(p.x, p.z, q => { if (Math.hypot(q.x - p.x, q.z - p.z) < q.type.r + p.type.r + 1.1) free = false; }); if (!free) return p.ok = false;
    if (p.kind === 'signal' && w.furniture) { const g = p.type.glow[0], s = Math.sin(p.yaw), c = Math.cos(p.yaw); if (!w.clear(p.x, y + 8, p.z, p.x + g[0] * c + g[2] * s, y + 8, p.z + g[2] * c - g[0] * s)) return p.ok = false; } p.y = y + p.type.lift; return p.ok = true;
  }
  refresh() {
    const c = this.game.focus, R = CFG.LOD_DIST, a = this.live = [], up = this.game.world.bridge?.group.position.y || 0; for (const t of this.types) t.n = 0;
    for (let i = Math.floor((c.x - R) / 40); i <= Math.floor((c.x + R) / 40); i++) for (let j = Math.floor((c.z - R) / 40); j <= Math.floor((c.z + R) / 40); j++) for (const p of this.grid.get(i * 4096 + j) || []) {
      const d = Math.hypot(p.x - c.x, p.z - c.z), t = p.type; if (d > R || p.broken || (p.ok === undefined && d > 150) || !this.valid(p)) continue; p.d = d; a.push(p); if (t.n < t.mesh.instanceMatrix.count - 24) t.mesh.setMatrixAt(t.n++, M.compose(P.set(p.x, p.y + (p.span ? up : 0), p.z), p.q, S)); }
    for (const t of this.types) { t.mesh.count = t.n; t.mesh.visible = t.n > 0; t.mesh.instanceMatrix.needsUpdate = true; }
    this.light();
  }
  /** Repaints the lamp light map when the lamps around the player change: moved on, one knocked over, one back up. */
  light() {
    const c = this.game.focus, on = this.game.world.night > .02, step = LAMPS.reach / 6, cx = Math.round(c.x / step) * step, cz = Math.round(c.z / step) * step; if (!on) { this.lampKey = null; return; }
    const l = []; let key = cx * 7.3 + cz * 3.1; for (const p of this.live) if (p.kind === 'lamp' && Math.abs(p.x - cx) < LAMPS.reach + 22 && Math.abs(p.z - cz) < LAMPS.reach + 22) { const s = Math.sin(p.yaw), k = Math.cos(p.yaw), y = this.foot(p); for (const g of p.type.glow) l.push([p.x + g[0] * k + g[2] * s, y, p.z + g[2] * k - g[0] * s, g[1]]); key += p.id * 1.7 + (p.id * p.id) % 977 + (p.span ? y : 0); }
    if (key !== this.lampKey) { this.lampKey = key; paintLamps(l, cx, cz); }
  }
  /** Can the player see any part of this spot right now? */
  seen(x, y, z, h) {
    const cam = this.game.camera, c = cam.position, d = Math.hypot(x - c.x, z - c.z); if (d > CFG.LOD_DIST) return false; BALL.center.set(x, y + h / 2, z); BALL.radius = h / 2 + 1; if (!FR.intersectsSphere(BALL)) return false;
    return d < 6 || [.3, .6, 1].some(k => this.game.world.clear(c.x, c.y, c.z, x, y + Math.max(.4, h * k), z));
  }
  /** Broken pieces come back once neither the spot nor the wreck has been in view for 20 seconds. */
  restore(dt) {
    if (!this.broken.size) return; const g = this.game, cam = g.camera; FR.setFromProjectionMatrix(M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    for (const p of this.broken) {
      const y = this.foot(p), f = p.wreck; if (this.seen(p.x, y, p.z, p.type.h) || (f && this.seen(f.x, f.y - .4, f.z, 1.5))) { p.away = 0; continue; } if ((p.away += dt) < RESET) continue;
      let free = true; const r = p.type.r + 1; for (const v of g.vehicles.list) if (Math.hypot(v.pos.x - p.x, v.pos.z - p.z) < v.T.len / 2 + r && Math.abs(v.pos.y - y) < 3) free = false; g.actors(a => { if (Math.hypot(a.pos.x - p.x, a.pos.z - p.z) < r && Math.abs(a.pos.y - y) < 2) free = false; }); if (!free) continue;
      p.broken = false; this.broken.delete(p); this.t = 0; if (f) { const i = this.flying.indexOf(f); if (i >= 0) this.flying.splice(i, 1); p.wreck = null; } const w = this.gush.findIndex(h => h.p === p); if (w >= 0) this.gush.splice(w, 1);
    }
  }
  break_(p, vx, vz) {
    if (p.broken) return; p.broken = true; p.away = 0; this.broken.add(p); const g = this.game, T = p.type, K = T.K, y = this.foot(p), sp = Math.hypot(vx, vz), k = K.flat ? .45 : .8;
    this.flying.push(p.wreck = { T, p, x: p.x, y: y + T.lift + T.mid + .1, z: p.z, q: p.q, vx: vx * k, vy: K.flat ? .8 + sp * .05 : 2 + sp * .16, vz: vz * k, rx: 0, ry: 0, rz: 0, wx: K.flat ? 0 : vz * .25, wy: K.flat ? (Math.random() - .5) * sp * .3 : 0, wz: K.flat ? 0 : -vx * .25, t: 0 }); if (this.flying.length > (CFG.LOW ? 24 : 40)) this.flying.shift().p.wreck = null; this.t = 0;
    if (p.kind === 'hydrant') this.gush.push({ p, x: p.x, y, z: p.z, t: 35 }); if (p.kind === 'lamp' || p.kind === 'signal') g.fx.sparks(p.x, y + 1, p.z, 14); g.fx.dust(p.x, y + .4, p.z, 5); if (K.cash && Math.random() < K.cash) g.pickups.drop('cash', p.x, y, p.z, 20 + Math.floor(Math.random() * 60)); g.audio[K.wood ? 'wood' : 'clang'](p);
    this.near(p.x, p.z, q => { const up = this.foot(q) - y; if (up > .3 && up < T.h + .4 && Math.hypot(q.x - p.x, q.z - p.z) < T.r + q.type.r) this.break_(q, vx * .5, vz * .5); });      // whatever was stacked on it comes down too
  }
  hit(x, y, z, r, vx, vz) { this.near(x, z, p => { if (p.type.K.mass < 65 && Math.abs(this.foot(p) - y) < 1.3) this.circles(p, (a, b) => { if (Math.hypot(a - x, b - z) < r + p.type.r) this.break_(p, vx, vz); }); }); }
  blast(x, y, z, r) { for (const p of this.live) { const d = Math.hypot(p.x - x, p.z - z); if (d < r && Math.abs(this.foot(p) - y) < r) this.break_(p, (p.x - x) / (d || 1) * 9, (p.z - z) / (d || 1) * 9); } }
  /** Bullets stop at the map's furniture, as they do at its walls. Updates best (see Weapons.trace). */
  trace(o, d, best, min) {
    const h2 = d.x * d.x + d.z * d.z; if (h2 < 1e-6) return; for (const p of this.live) { if (p.broken || !p.map) continue; const T = p.type, rx = p.x - o.x, rz = p.z - o.z, a = (rx * d.x + rz * d.z) / h2; if (a < -3 || a - 3 > best.t * 1.1 || Math.abs(rx * d.z - rz * d.x) > 3) continue;
      this.circles(p, (x, z) => { const cx = o.x - x, cz = o.z - z, b = cx * d.x + cz * d.z, q = b * b - h2 * (cx * cx + cz * cz - T.r * T.r); if (q < 0) return; const t = (-b - Math.sqrt(q)) / h2, y = o.y + d.y * t - this.foot(p); if (t < Math.max(.05, min) || t >= best.t || y < 0 || y > T.h) return; best.t = t; best.kind = 'world'; best.obj = null; best.head = false; best.nx = (cx + d.x * t) / T.r; best.nz = (cz + d.z * t) / T.r; best.ny = 0; }); }
  }
  /** One car against one piece: knocks it over, or is stopped by it. */
  bump(v, p, s, c) {
    const T = p.type, y = this.foot(p), g = this.game; if (y > v.pos.y + 1.5 || y + T.h < v.pos.y - .2) return; let deep = 0, nx = 0, nz = 0;
    this.circles(p, (cx, cz) => { const x = cx - v.pos.x, z = cz - v.pos.z, f = x * s + z * c, l = x * c - z * s, qf = Math.max(-v.T.len / 2, Math.min(v.T.len / 2, f)), ql = Math.max(-v.T.wid / 2, Math.min(v.T.wid / 2, l)); let df = f - qf, dl = l - ql, d = Math.hypot(df, dl); if (d >= T.r) return; if (d < .01) { df = Math.sign(v.vel.x * s + v.vel.z * c) || 1; dl = 0; d = .01; df *= d; } if (T.r - d > deep) { deep = T.r - d; nx = (df * s + dl * c) / d; nz = (df * c - dl * s) / d; } });
    if (!deep) return; const K = T.K; if (v.speed * Math.min(2, v.T.mass / 1500) > K.min) { this.break_(p, v.vel.x, v.vel.z); const loss = Math.min(.45, K.mass / v.T.mass); v.vel.multiplyScalar(1 - loss * .7); v.damage(K.mass * .35 * Math.min(1, v.speed / 14), v.driver); if (v.driver?.isPlayer) g.fx.shake(.12 + loss * .5); return; }
    const vn = v.vel.x * nx + v.vel.z * nz; v.pos.x -= nx * Math.min(deep, .25); v.pos.z -= nz * Math.min(deep, .25); if (vn > 0) { v.vel.x -= nx * vn * 1.1; v.vel.z -= nz * vn * 1.1; }
  }
  update(dt) {
    const g = this.game, br = g.world.bridge; if (br?.closed && Math.hypot(br.x - g.focus.x, br.z - g.focus.z) < CFG.LOD_DIST + 60) this.t = 0; if ((this.t -= dt) < 0) { this.t = .4; this.refresh(); } if ((this.backT = (this.backT || 0) + dt) > .5) { this.restore(this.backT); this.backT = 0; }
    LAMPS.uLamp.value.w = g.world.night > .02 ? g.world.night * 1.9 : 0;
    for (const v of g.vehicles.list) { if (v.speed < .3) continue; const s = Math.sin(v.yaw), c = Math.cos(v.yaw); this.near(v.pos.x, v.pos.z, p => this.bump(v, p, s, c)); }
    g.actors(a => { if (a.state !== 'foot') return; this.near(a.pos.x, a.pos.z, p => { const T = p.type, y = this.foot(p); if (a.pos.y > y + T.h - .25 || a.pos.y + 1.6 < y) return; this.circles(p, (cx, cz) => { const x = a.pos.x - cx, z = a.pos.z - cz, r = T.r + .3, d = Math.hypot(x, z) || .01; if (d < r) { a.pos.x += x / d * (r - d); a.pos.z += z / d * (r - d); a.hitWall = Math.max(a.hitWall, .35); } }); }); });
    for (const t of this.types) t.extra = 0;
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const f = this.flying[i], T = f.T, K = T.K; if (Math.hypot(f.x - g.focus.x, f.z - g.focus.z) > CFG.LOD_DIST) continue;
      if (!f.rest) {
        f.vy -= 16 * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt; f.rx = Math.max(-1.55, Math.min(1.55, f.rx + f.wx * dt)); f.rz = Math.max(-1.55, Math.min(1.55, f.rz + f.wz * dt)); f.ry += f.wy * dt; const tilt = Math.min(1, Math.hypot(f.rx, f.rz) / 1.5), low = K.r ? .12 : T.h / 2 * (1 - tilt) + T.r * tilt, y = g.world.groundAt(f.x, f.y - low + .6, f.z, .8, 3);
        if (y && f.y < y.y + low) { f.y = y.y + low; if (f.vy < -2) { f.vy *= -.3; f.vx *= .6; f.vz *= .6; f.wy *= .5; } else f.vy = 0; f.vx *= 1 - 3 * dt; f.vz *= 1 - 3 * dt; f.wy *= 1 - 3 * dt; const still = Math.hypot(f.vx, f.vz) < .2; if (K.flat) f.rest = still; else if (Math.hypot(f.rx, f.rz) < 1.4) { const a = Math.atan2(f.rx || .01, f.rz || .01); f.rx += Math.sin(a) * dt * 4; f.rz += Math.cos(a) * dt * 4; } else if (still) f.rest = true; }
      }
      const m = T.mesh, n = T.n + T.extra; if (n < m.instanceMatrix.count) { Q.setFromEuler(E.set(f.rx, f.ry, f.rz)).multiply(f.q); m.setMatrixAt(n, M.compose(P.set(f.x, f.y, f.z).sub(O.set(0, T.mid, 0).applyQuaternion(Q)), Q, S)); T.extra++; m.instanceMatrix.needsUpdate = true; }
    }
    for (const t of this.types) { t.mesh.count = t.n + t.extra; t.mesh.visible = t.mesh.count > 0; }
    for (let i = this.gush.length - 1; i >= 0; i--) { const h = this.gush[i]; if ((h.t -= dt) < 0) { this.gush.splice(i, 1); continue; } if (Math.hypot(h.x - g.focus.x, h.z - g.focus.z) < 90) { g.fx.water(h.x, h.y + .2, h.z); g.audio.gush(h); } for (const v of g.vehicles.list) if (Math.hypot(v.pos.x - h.x, v.pos.z - h.z) < 1.6) { v.vel.y += 26 * dt * Math.min(1, 1500 / v.T.mass); v.sleep = 0; } }
    const t = g.world.time, n = g.world.night; for (const p of this.live) {
      if (p.broken) continue; if (p.kind === 'signal' && p.d < 130) { const y0 = this.foot(p) + p.type.glow[0][1]; for (const h of p.heads || []) { const s = g.world.nav.light(h.node, h.link, t), big = g.world.furniture, y = y0 + (big ? s === 'red' ? .42 : s === 'amber' ? 0 : -.42 : s === 'red' ? .6 : s === 'amber' ? .3 : 0); let x = h.x, z = h.z; if (!big) { x = Math.sin(p.yaw) * h.z; z = Math.cos(p.yaw) * h.z; } g.fx.glow(p.x + x, y, p.z + z, .6, s === 'green' ? .15 : 1, s === 'red' ? .12 : s === 'amber' ? .65 : 1, s === 'green' ? .4 : .08, .95); } }
      else if (p.kind === 'lamp' && n > .35) { const s = Math.sin(p.yaw), c = Math.cos(p.yaw), y = this.foot(p); for (const q of p.type.glow) { const x = p.x + q[0] * c + q[2] * s, z = p.z + q[2] * c - q[0] * s; g.fx.glow(x, y + q[1], z, 1.9, 1, .82, .5, .8 * n); } }
    }
  }
}
