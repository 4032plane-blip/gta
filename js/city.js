// Rustwater: the built-in original city. Three landmasses joined by a lift bridge, a fixed bridge and a tunnel.
import * as THREE from 'three';
export const P = 72, ROWS = 9, X0 = -9.5 * P, Z0 = -4 * P, HW = 7, WALK = 4;
const ISLES = [[0, 5], [7, 12], [14, 19]];
export const gx = i => X0 + i * P, gz = j => Z0 + j * P;
export function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const smooth = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
export function height(x, z) { return 2 + 15 * smooth((x - gx(14.4)) / (P * 3.6)) * (0.62 + 0.38 * Math.sin(z / 95 + 0.6)); }
const CUT = new Set(['h1,2', 'v3,5', 'h8,1', 'v10,4', 'h9,6', 'h15,2', 'v16,5', 'h17,4', 'v18,2', 'v2,1']); // removed streets -> superblocks

function canvas(w, h, fn) { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); return c; }
function tex(c, rep = true) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; }
function grain(g, w, h, n, a, r = Math.random) { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${r() < .5 ? '0,0,0' : '255,240,220'},${r() * a})`; g.fillRect(r() * w, r() * h, 1 + r() * 3, 1 + r() * 3); } }
const SHOPS = ['LOW TIDE DINER', 'BRANDT TOOLS', 'GULL LAUNDRY', 'PENNY & PIKE', 'ORRIN BAIT', 'NOVA NOODLES', 'COPPER CUP', 'MOSS PAWN', 'HALCYON HATS', 'KILN PIZZA', 'FERRY LIQUOR', 'TWO CROWS BAR'];

export function makeMaterials() {
  const r = rng(7), S = 128, M = {};
  const basic = (k, base, n = 900, a = .12) => M[k] = new THREE.MeshLambertMaterial({ map: tex(canvas(S, S, (g, w, h) => { g.fillStyle = base; g.fillRect(0, 0, w, h); grain(g, w, h, n, a, r); })), vertexColors: true });
  basic('asphalt', '#4b4e50', 1500, .16); basic('grass', '#5c6b41', 2200, .2); basic('concrete', '#8b8880'); basic('roof', '#55504c', 1200, .2); basic('metal', '#9a9a94', 500, .18);
  M.walk = new THREE.MeshLambertMaterial({ vertexColors: true, map: tex(canvas(S, S, (g, w, h) => { g.fillStyle = '#8f8b80'; g.fillRect(0, 0, w, h); grain(g, w, h, 900, .12, r); g.strokeStyle = 'rgba(40,36,30,.5)'; g.lineWidth = 2; g.strokeRect(0, 0, w / 2, h / 2); g.strokeRect(w / 2, h / 2, w / 2, h / 2); })) });
  M.road = new THREE.MeshLambertMaterial({ vertexColors: true, map: tex(canvas(128, 512, (g, w, h) => {
    g.fillStyle = '#4b4e50'; g.fillRect(0, 0, w, h); grain(g, w, h, 4000, .15, r);
    g.fillStyle = 'rgba(20,20,22,.16)'; for (const x of [22, 44, 76, 98]) g.fillRect(x, 0, 9, h);
    g.fillStyle = '#b98f3a'; g.fillRect(61, 40, 2, h - 80); g.fillRect(65, 40, 2, h - 80);
    g.fillStyle = 'rgba(214,208,190,.75)'; for (const y of [6, h - 28]) for (let x = 5; x < w; x += 15) g.fillRect(x, y, 8, 22);
    g.fillRect(4, 34, 56, 5); g.fillRect(68, h - 39, 56, 5);
  }), false) });
  const facade = (k, wall, pane, fn) => {
    const lit = r() * 99;
    const draw = night => canvas(256, 256, (g, w, h) => {
      const q = rng(lit); g.fillStyle = night ? '#000' : wall; g.fillRect(0, 0, w, h); if (!night) grain(g, w, h, 2600, .12, q);
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const on = q() < .34, warm = q(); if (night && !on) continue; g.fillStyle = night ? (warm < .7 ? '#e8b765' : '#a9c7cf') : pane; fn(g, x * 64, y * 64, night, q); }
    });
    M[k] = new THREE.MeshLambertMaterial({ map: tex(draw(false)), emissiveMap: tex(draw(true)), emissive: 0xffffff, emissiveIntensity: 0, vertexColors: true });
  };
  facade('brick', '#7c4c3c', '#2b3540', (g, x, y, n) => { g.fillRect(x + 18, y + 14, 28, 36); if (!n) { g.fillStyle = '#b3a58c'; g.fillRect(x + 14, y + 50, 36, 5); g.fillRect(x + 16, y + 9, 32, 4); g.fillRect(x + 31, y + 14, 2, 36); g.fillStyle = 'rgba(0,0,0,.12)'; for (let i = 0; i < 64; i += 8) g.fillRect(x, y + i, 64, 1); } });
  facade('ware', '#86796a', '#33424a', (g, x, y, n) => { g.fillRect(x + 6, y + 18, 52, 26); if (!n) { g.fillStyle = '#5d5247'; for (let i = 0; i < 5; i++) g.fillRect(x + 6 + i * 12.5, y + 18, 2, 26); g.fillRect(x + 6, y + 30, 52, 2); g.fillStyle = 'rgba(110,55,25,.25)'; g.fillRect(x + 10, y + 44, 5, 20); } });
  facade('glass', '#5b6f75', '#30505c', (g, x, y, n) => { g.fillRect(x + 3, y + 5, 27, 52); g.fillRect(x + 34, y + 5, 27, 52); if (!n) { g.fillStyle = 'rgba(190,215,210,.16)'; g.fillRect(x + 3, y + 5, 27, 18); } });
  facade('deco', '#a4977f', '#3b3f40', (g, x, y, n) => { g.fillRect(x + 12, y + 8, 15, 44); g.fillRect(x + 37, y + 8, 15, 44); if (!n) { g.fillStyle = '#c0b498'; g.fillRect(x, y, 5, 64); g.fillRect(x + 59, y, 5, 64); g.fillStyle = '#75694f'; g.fillRect(x + 12, y + 28, 40, 6); } });
  facade('stucco', '#b9a68a', '#39464c', (g, x, y, n) => { if (x === 64 || x === 192) { g.fillRect(x + 12, y + 16, 40, 28); if (!n) { g.fillStyle = '#7d5a43'; g.fillRect(x + 4, y + 16, 7, 28); g.fillRect(x + 53, y + 16, 7, 28); } } });
  const shops = night => canvas(1024, 192, (g, w, h) => {
    const q = rng(41); g.fillStyle = night ? '#000' : '#4c4238'; g.fillRect(0, 0, w, h);
    SHOPS.forEach((s, i) => { const x = i % 6 * (w / 6), y = i < 6 ? 0 : 96, c = `hsl(${[14, 42, 178, 205, 350, 88][Math.floor(q() * 6)]} 42% ${night ? 48 : 34}%)`; g.fillStyle = c; g.fillRect(x + 3, y + 6, 164, 26); g.fillStyle = night ? '#ffe6b0' : '#eadfc6'; g.font = 'bold 17px Arial Narrow,Arial'; g.textAlign = 'center'; g.fillText(s, x + 85, y + 25, 155); g.fillStyle = night ? '#7d6034' : '#27343a'; g.fillRect(x + 8, y + 38, 98, 50); if (!night) { g.fillStyle = '#6a4f39'; g.fillRect(x + 118, y + 38, 36, 58); } });
  });
  M.shop = new THREE.MeshLambertMaterial({ map: tex(shops(false)), emissiveMap: tex(shops(true)), emissive: 0xffffff, emissiveIntensity: 0, vertexColors: true });
  for (const k in M) M[k].name = k;
  return M;
}

class Builder {
  constructor(M) { this.M = M; this.chunks = new Map(); this.tris = []; }
  quad(mat, a, b, c, d, uv, col = [1, 1, 1], solid = true) { // a,b,c,d counter-clockwise from outside
    const key = Math.floor(a[0] / (P * 2)) + ',' + Math.floor(a[2] / (P * 2)) + ',' + mat;
    let g = this.chunks.get(key); if (!g) this.chunks.set(key, g = { mat, pos: [], uv: [], col: [], nor: [], idx: [] });
    const n = g.pos.length / 3, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1;
    g.pos.push(...a, ...b, ...c, ...d); g.uv.push(...uv); for (let i = 0; i < 4; i++) { g.nor.push(nx / l, ny / l, nz / l); g.col.push(...col); }
    g.idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
    if (solid) this.tris.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  box(mat, x0, y0, z0, x1, y1, z1, { tile = 4, vt = tile, col, top = 'roof', solid = true, whole = false, vOff = 0, bottom = false } = {}) {
    const side = (a, b, len) => { const u = whole ? Math.max(1, Math.round(len / tile)) : len / tile, v = whole ? Math.max(1, Math.round((y1 - y0) / vt * 4)) / 4 : (y1 - y0) / vt; this.quad(mat, [a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], [vOff, 0, vOff + u, 0, vOff + u, v, vOff, v], col, solid); };
    side([x0, z1], [x1, z1], x1 - x0); side([x1, z1], [x1, z0], z1 - z0); side([x1, z0], [x0, z0], x1 - x0); side([x0, z0], [x0, z1], z1 - z0);
    const u = (x1 - x0) / 6, v = (z1 - z0) / 6;
    if (top) this.quad(top, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 0, u, 0, u, v, 0, v], top === mat ? col : [1, 1, 1], solid);
    if (bottom) this.quad(mat, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, 0, u, 0, u, v, 0, v], col, solid);
  }
  /** Terrain-following patch, subdivided. dy lifts it above the height field. */
  patch(mat, x0, z0, x1, z1, dy, { nx = 1, nz = 1, uv = 'world', scale = 6, h = height, col } = {}) {
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const a = x0 + (x1 - x0) * i / nx, b = x0 + (x1 - x0) * (i + 1) / nx, c = z0 + (z1 - z0) * j / nz, d = z0 + (z1 - z0) * (j + 1) / nz, V = (x, z) => [x, h(x, z) + dy, z];
      const T = uv === 'v' ? (x, z) => [(x - x0) / (x1 - x0), (z - z0) / (z1 - z0)] : uv === 'h' ? (x, z) => [1 - (z - z0) / (z1 - z0), (x - x0) / (x1 - x0)] : (x, z) => [x / scale, z / scale];
      this.quad(mat, V(a, d), V(b, d), V(b, c), V(a, c), [...T(a, d), ...T(b, d), ...T(b, c), ...T(a, c)], col);
      if (dy > 0) { // kerb faces, so nothing shows through under raised paving
        const K = (p, q) => { const e = V(...p), f = V(...q), g = [e[0], e[1] - .4, e[2]], k = [f[0], f[1] - .4, f[2]], l = Math.hypot(q[0] - p[0], q[1] - p[1]) / 4; this.quad('concrete', g, k, f, e, [0, 0, l, 0, l, .1, 0, .1], [.85, .85, .85], false); };
        if (j === nz - 1) K([a, d], [b, d]); if (j === 0) K([b, c], [a, c]); if (i === nx - 1) K([b, d], [b, c]); if (i === 0) K([a, c], [a, d]);
      }
    }
  }
  meshes() {
    const out = [];
    for (const g of this.chunks.values()) {
      const b = new THREE.BufferGeometry(), at = (n, s, C = Float32Array) => b.setAttribute(n, new THREE.BufferAttribute(new C(g[n === 'position' ? 'pos' : n === 'normal' ? 'nor' : n === 'color' ? 'col' : n]), s));
      at('position', 3); at('normal', 3); at('uv', 2); at('color', 3); b.setIndex(g.idx);
      const m = new THREE.Mesh(b, this.M[g.mat]); m.matrixAutoUpdate = false; out.push(m);
    }
    return out;
  }
}

/** Profile of the harbour tunnel road along x, between channel edges a and b. */
export const tunnel = { j: 5, a: gx(5) + HW, b: gx(7) - HW, floor(x) { const t = Math.min(x - this.a, this.b - x); return 2 - 11 * smooth(t / 48); } };
export const lift = { j: 2, x0: gx(5) + HW, x1: gx(7) - HW, half: 17, cx: gx(6), z: gz(2), y: 2 };

export function buildCity() {
  const M = makeMaterials(), B = new Builder(M), r = rng(2024), pick = a => a[Math.floor(r() * a.length)];
  const nodes = [], at = new Map(), edges = [], trees = [], plots = [];
  const has = (dir, i, j) => !CUT.has(dir + i + ',' + j);
  for (const [a, b] of ISLES) for (let i = a; i <= b; i++) for (let j = 0; j < ROWS; j++) { const n = { id: nodes.length, x: gx(i), z: gz(j), y: height(gx(i), gz(j)), links: [] }; nodes.push(n); at.set(i + ',' + j, n); }
  const link = (p, q, kind = '') => { p.links.push(q.id); q.links.push(p.id); edges.push({ a: p, b: q, kind }); };
  const flat = () => 2;
  ISLES.forEach(([a, b], isle) => {
    const m = 13; // shore margin
    for (let i = a; i <= b; i++) for (let j = 0; j < ROWS; j++) {
      const x = gx(i), z = gz(j), n = isle === 2 ? 6 : 1;
      B.patch('asphalt', x - HW, z - HW, x + HW, z + HW, 0, { nx: isle === 2 ? 2 : 1, nz: isle === 2 ? 2 : 1 });
      for (const [dir, di, dj] of [['h', 1, 0], ['v', 0, 1]]) {
        if (dir === 'h' ? i === b : j === ROWS - 1) continue;
        const open = has(dir, i, j), box = dir === 'h' ? [x + HW, z - HW, x + P - HW, z + HW] : [x - HW, z + HW, x + HW, z + P - HW];
        if (open) { B.patch('road', ...box, 0, { nx: dir === 'h' ? n : 1, nz: dir === 'h' ? 1 : n, uv: dir }); link(at.get(i + ',' + j), at.get((i + di) + ',' + (j + dj))); }
        else B.patch(isle === 1 ? 'walk' : 'grass', ...box, .12, { nx: dir === 'h' ? n : 1, nz: dir === 'h' ? 1 : n });
        if (!open) for (let k = 0; k < 3; k++) trees.push([x + di * (18 + k * 18) + dj * 0, 0, z + dj * (18 + k * 18), .8 + r() * .5]);
      }
    }
    for (let i = a; i < b; i++) for (let j = 0; j < ROWS - 1; j++) {
      const x0 = gx(i) + HW, z0 = gz(j) + HW, x1 = x0 + P - 2 * HW, z1 = z0 + P - 2 * HW, n = isle === 2 ? 6 : 1;
      B.patch('walk', x0, z0, x1, z1, .15, { nx: n, nz: n, scale: 4 });
      plots.push({ isle, i, j, x0: x0 + WALK, z0: z0 + WALK, x1: x1 - WALK, z1: z1 - WALK });
    }
    // shoreline: paved margin and quay wall, leaving gaps for crossings
    const X = [gx(a) - HW - m, gx(b) + HW + m], Z = [gz(0) - HW - m, gz(ROWS - 1) + HW + m], c = isle === 2 ? 'grass' : 'concrete', sub = isle === 2 ? 30 : 1;
    B.patch(c, X[0], Z[0], X[1], Z[0] + m, .1, { nx: sub }); B.patch(c, X[0], Z[1] - m, X[1], Z[1], .1, { nx: sub });
    const rail = (x0, z0, x1, z1, st = 1) => { for (let k = 0; k < st; k++) { const xa = x0 + (x1 - x0) * k / st, xb = x0 + (x1 - x0) * (k + 1) / st, h = Math.max(height(xa, z0), height(xb, z1)); B.box('concrete', xa, -6, z0, xb, h + 1, z1, { top: 'concrete' }); } };
    rail(X[0] - .6, Z[0] - .6, X[1] + .6, Z[0], sub); rail(X[0] - .6, Z[1], X[1] + .6, Z[1] + .6, sub);
    for (const s of [0, 1]) {
      const gaps = (isle === 0 && s === 1) || (isle === 1 && s === 0) ? [2, 5] : (isle === 1 && s === 1) || (isle === 2 && s === 0) ? [3, 7] : [];
      let z = Z[0] + m; const xa = s ? X[1] - m : X[0], xb = xa + m, xr = s ? X[1] : X[0] - .6, e = isle === 2 && s ? 24 : 1;
      for (const g of [...gaps, null]) { const end = g === null ? Z[1] - m : gz(g) - HW; B.patch(c, xa, z, xb, end, .1, { nz: e, nx: e > 1 ? 2 : 1 }); for (let k = 0; k < e; k++) { const q0 = z + (end - z) * k / e, q1 = z + (end - z) * (k + 1) / e; B.box('concrete', xr, -6, q0, xr + .6, Math.max(height(xr, q0), height(xr, q1)) + 1, q1, { top: 'concrete' }); } if (g !== null) z = gz(g) + HW; }
    }
  });
  // --- fixed bridges between the second and third landmass
  for (const j of [3, 7]) {
    const xa = gx(12) + HW, xb = gx(14) - HW, z = gz(j), arch = x => 2 + 5 * Math.sin(Math.PI * (x - xa) / (xb - xa));
    B.patch('road', xa, z - HW, xb, z + HW, 0, { nx: 16, uv: 'h', h: arch });
    for (let k = 0; k < 16; k++) { const p = xa + (xb - xa) * k / 16, q = xa + (xb - xa) * (k + 1) / 16, y = Math.min(arch(p), arch(q)); for (const s of [-1, 1]) B.box('metal', p, y - 1.4, z + s * (HW + .3) - .3, q, y + 1.5, z + s * (HW + .3) + .3, { top: 'metal', col: [.62, .75, .7] }); }
    for (const t of [.3, .7]) { const x = xa + (xb - xa) * t; for (const s of [-1, 1]) B.box('metal', x - 1.2, -8, z + s * 9 - 1, x + 1.2, 34, z + s * 9 + 1, { top: 'metal', col: [.62, .75, .7] }); B.box('metal', x - .8, 28, z - 8, x + .8, 30.5, z + 8, { top: 'metal', col: [.62, .75, .7], solid: false }); }
    link(at.get('12,' + j), at.get('14,' + j), 'bridge');
  }
  // --- lift bridge approaches (leaves are animated in world.js)
  { const { x0, x1, half, cx, z } = lift;
    for (const [a, b] of [[x0, cx - half], [cx + half, x1]]) { B.patch('road', a, z - HW, b, z + HW, 0, { uv: 'h', h: flat }); for (const s of [-1, 1]) B.box('metal', a, .4, z + s * (HW + .3) - .3, b, 3.1, z + s * (HW + .3) + .3, { top: 'metal', col: [.8, .5, .36] }); }
    for (const x of [cx - half - 3, cx + half + 3]) for (const s of [-1, 1]) B.box('brick', x - 2.5, -8, z + s * 11 - 2.5, x + 2.5, 15, z + s * 11 + 2.5, { tile: 14, whole: true });
    link(at.get('5,2'), at.get('7,2'), 'lift'); }
  // --- tunnel
  { const { a, b, j } = tunnel, z = gz(j), n = 24, f = x => tunnel.floor(x);
    B.patch('road', a, z - HW, b, z + HW, 0, { nx: n, uv: 'h', h: f });
    for (let k = 0; k < n; k++) { const p = a + (b - a) * k / n, q = a + (b - a) * (k + 1) / n;
      for (const s of [-1, 1]) for (const o of [HW, HW + .8]) { const w = z + s * o, inner = o === HW, A = [p, f(p) - .5, w], C = [q, f(q) - .5, w], D = [q, f(q) + 6, w], E = [p, f(p) + 6, w], uv = [p / 6, 0, q / 6, 0, q / 6, 1, p / 6, 1]; (s > 0) === inner ? B.quad('concrete', C, A, E, D, uv, [1, .93, .8]) : B.quad('concrete', A, C, D, E, uv, [1, .93, .8]); }
      B.quad('concrete', [p, f(p) + 6, z - HW], [q, f(q) + 6, z - HW], [q, f(q) + 6, z + HW], [p, f(p) + 6, z + HW], [0, 0, 1, 0, 1, 2, 0, 2], [.8, .75, .65]);
      B.quad('concrete', [p, f(p) + 6.2, z + HW + .8], [q, f(q) + 6.2, z + HW + .8], [q, f(q) + 6.2, z - HW - .8], [p, f(p) + 6.2, z - HW - .8], [0, 0, 1, 0, 1, 2, 0, 2]); }
    link(at.get('5,' + j), at.get('7,' + j), 'tunnel'); }

  // --- buildings
  const garages = [], TINT = [[1, 1, 1], [.92, .88, .84], [1.08, 1, .9], [.84, .9, .95], [1.05, .94, .88]];
  const building = (x0, z0, x1, z1, h, mat, shop) => {
    const cs = [height(x0, z0), height(x1, z0), height(x0, z1), height(x1, z1)], y = Math.max(...cs), lo = Math.min(...cs) - 1, col = pick(TINT), s = shop ? 4.6 : 0;
    if (y - lo > 1.2) B.box('concrete', x0, lo, z0, x1, y + .2, z1, { top: null });
    if (shop) B.box('shop', x0 - .15, y, z0 - .15, x1 + .15, y + s, z1 + .15, { tile: 42, vt: 9.2, top: 'roof', col, vOff: Math.floor(r() * 6) / 6 });
    B.box(mat, x0, y + s, z0, x1, y + s + h, z1, { tile: 14, vt: 14, whole: true, col });
    const t = y + s + h; for (const q of [[x0, z0, x1, z0 + .4], [x0, z1 - .4, x1, z1], [x0, z0, x0 + .4, z1], [x1 - .4, z0, x1, z1]]) B.box('concrete', q[0], t, q[1], q[2], t + .8, q[3], { top: 'concrete', col, solid: false });
    if (r() < .7) { const w = 2 + r() * 3, cx = x0 + w + r() * (x1 - x0 - 2 * w), cz = z0 + w + r() * (z1 - z0 - 2 * w); B.box(r() < .5 ? 'metal' : 'concrete', cx - w / 2, t, cz - w / 2, cx + w / 2, t + 2 + r() * 3, cz + w / 2, { solid: false }); }
    return t;
  };
  const special = { '0,2,3': 'garage', '1,9,2': 'garage', '2,16,3': 'garage', '0,3,1': 'park', '1,9,4': 'park', '2,15,6': 'park', '1,8,3': 'civic', '0,4,6': 'civic', '2,17,1': 'civic' };
  for (const p of plots) {
    const { isle, x0, z0, x1, z1 } = p, W = x1 - x0, sp = special[`${isle},${p.i},${p.j}`], cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hh = height(cx, cz);
    if (sp === 'park') { B.patch('grass', x0, z0, x1, z1, .22, { nx: isle === 2 ? 6 : 1, nz: isle === 2 ? 6 : 1 }); for (let k = 0; k < 16; k++) trees.push([x0 + 3 + r() * (W - 6), 0, z0 + 3 + r() * (W - 6), .8 + r() * .7]); p.kind = 'park'; p.open = [cx, cz]; continue; }
    if (sp === 'garage') { // drive-in respray bay facing +z
      const y = Math.max(height(cx, z1), hh); B.patch('concrete', cx - 6, cz - 6, cx + 6, z1 + WALK, .18, { nz: 6 });
      B.box('ware', cx - 6.6, y - 2, cz - 7, cx + 6.6, y + 6, cz - 6, { tile: 14 }); for (const s of [-1, 1]) B.box('ware', cx + s * 6.3 - .5, y - 2, cz - 6, cx + s * 6.3 + .5, y + 6, cz + 7, { tile: 14 });
      B.box('metal', cx - 6.8, y + 5.2, cz - 7, cx + 6.8, y + 6.2, cz + 7, { bottom: true, col: [.4, .75, .72] });
      building(x0, z0, cx - 7, z1, 9, 'ware'); building(cx + 7, z0, x1, z1, 13, 'brick'); garages.push({ x: cx, z: cz, y: height(cx, cz), r: 5 }); continue; }
    if (sp === 'civic') { B.box('deco', x0 + 6, hh - 3, z0 + 6, x1 - 6, hh + 16, z1 - 12, { tile: 14, whole: true }); for (let k = 0; k < 5; k++) B.box('concrete', x0 + 9 + k * 7, hh - 2, z1 - 10.5, x0 + 10.4 + k * 7, hh + 10, z1 - 9, { solid: false }); B.box('concrete', x0 + 6, hh + 10, z1 - 12, x1 - 6, hh + 12, z1 - 8.5, { solid: false, bottom: true }); p.kind = 'civic'; p.open = [cx, z1 - 4]; continue; }
    if (isle === 0 && p.i === 0) { // container yard
      for (let k = 0; k < 9; k++) { const a = x0 + 2 + (k % 3) * 16, b = z0 + 4 + Math.floor(k / 3) * 16, n = Math.floor(r() * 4); for (let y = 0; y < n; y++) B.box('metal', a, 2.2 + y * 2.7, b, a + 12, 4.85 + y * 2.7, b + 5, { col: pick([[.75, .36, .24], [.3, .52, .55], [.75, .6, .3], [.45, .5, .4]]), top: 'metal' }); }
      if (p.j % 3 === 0) { const h = 30; for (const [u, v] of [[0, 0], [10, 0], [0, 14], [10, 14]]) B.box('metal', x0 + u, 2, z0 + 28 + v, x0 + u + 1.2, h, z0 + 29.2 + v, { col: [.85, .5, .25] }); B.box('metal', x0 - 30, h, z0 + 34, x0 + 24, h + 2.5, z0 + 37, { col: [.85, .5, .25], bottom: true, solid: false }); }
      p.open = [x0 + 1, z1 - 1]; continue; }
    if (isle === 2) { // houses with yards
      B.patch('grass', x0, z0, x1, z1, .2, { nx: 6, nz: 6 });
      for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { if (r() < .12) { trees.push([x0 + 11 + u * 24, 0, z0 + 11 + v * 24, 1.3]); continue; }
        const w = 5.5 + r() * 2, d = 5 + r() * 2.5, X = x0 + 12 + u * 26, Z = z0 + 12 + v * 26, y = height(X, Z), hgt = r() < .5 ? 3.5 : 7, col = pick(TINT);
        B.box('concrete', X - w, y - 4, Z - d, X + w, y + .5, Z + d, { top: null }); B.box('stucco', X - w, y + .5, Z - d, X + w, y + .5 + hgt, Z + d, { tile: 14, whole: true, col });
        const t = y + .5 + hgt, k = t + 3, e = .7, rc = pick([[1, .62, .5], [.8, .8, .85], [1, .85, .7]]);
        B.quad('roof', [X - w - e, t, Z + d + e], [X + w + e, t, Z + d + e], [X + w + e, k, Z], [X - w - e, k, Z], [0, 0, 3, 0, 3, 1, 0, 1], rc); B.quad('roof', [X + w + e, t, Z - d - e], [X - w - e, t, Z - d - e], [X - w - e, k, Z], [X + w + e, k, Z], [0, 0, 3, 0, 3, 1, 0, 1], rc);
        for (const s of [-1, 1]) { const A = [X + s * w, t, Z + s * d], C = [X + s * w, t, Z - s * d], D = [X + s * w, k, Z]; B.quad('stucco', A, C, D, D, [0, 0, .2, 0, .1, .2, .1, .2], col, false); }
        trees.push([X + w + 3, 0, Z + d * .6, .7 + r() * .5]); }
      p.open = [cx, cz]; continue; }
    const mid = Math.abs(p.i - 9.5) + Math.abs(p.j - 3.5) * .7, mats = isle === 0 ? ['brick', 'ware', 'brick'] : ['glass', 'deco', 'glass', 'brick'], split = r();
    const H = () => isle === 0 ? 7 + Math.floor(r() * 3) * 3.5 : 14 + Math.floor(r() * Math.max(2, 9 - mid * 1.6)) * 7;
    if (split < .28 && isle === 1) { const t = building(x0, z0, x1, z1, 10.5, 'deco', true); B.box('glass', x0 + 9, t, z0 + 9, x1 - 9, t + H() * 1.25, z1 - 9, { tile: 14, whole: true }); p.open = [x0 - 2, cz]; }
    else { const g = 3.2, a = cx - g, b = cx + g, zz = z0 + W * (.4 + r() * .2);
      building(x0, z0, a, zz - g, H(), pick(mats), r() < .7); building(b, z0, x1, zz - g, H(), pick(mats), r() < .6); building(x0, zz + g, a, z1, H(), pick(mats), r() < .7); building(b, zz + g, x1, z1, H(), pick(mats), r() < .6); p.open = [cx, zz]; p.alley = true; }
  }
  return { materials: M, meshes: B.meshes(), triangles: new Float32Array(B.tris), nodes, edges, trees, plots, garages, height,
    bounds: [gx(0) - 60, gz(0) - 60, gx(19) + 60, gz(ROWS - 1) + 60], isles: ISLES.map(([a, b]) => [gx(a) - 21, gz(0) - 21, gx(b) + 21, gz(ROWS - 1) + 21]) };
}
