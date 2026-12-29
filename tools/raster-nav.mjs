#!/usr/bin/env node
/** raster-nav.mjs <dumpDir> : rasterises up-facing road/pavement triangles (from optimize-map --dump) for build-nav.py */
import fs from 'node:fs'; import path from 'node:path';
const D = process.argv[2], R = +(process.argv[3] || .5);
// Texture numbers in the source model, picked by eye from a contact sheet of the largest ground textures.
const ROAD = new Set([49, 16, 117, 119, 5, 414, 899, 772, 773]), WALK = new Set([15, 51, 57, 608, 113, 1846, 435]);
// Railway ballast/sleepers (subway + elevated loop). Kept as its own layer so tracks can never become roads.
const RAIL = new Set([289, 290, 291, 1266]);
const names = JSON.parse(fs.readFileSync(path.join(D, 'names.json')));
const cls = names.map(n => { const m = +(n.match(/(\d+)$/)?.[1] ?? -1); return ROAD.has(m) ? 1 : WALK.has(m) ? 2 : RAIL.has(m) ? 3 : 0; });
const f = (n, T) => { const b = fs.readFileSync(path.join(D, n)); return new T(b.buffer, b.byteOffset, b.byteLength / T.BYTES_PER_ELEMENT); };
const P = f('pos.f32', Float32Array), T = f('tex.u16', Uint16Array);
let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
for (let i = 0; i < P.length; i += 3) { x0 = Math.min(x0, P[i]); x1 = Math.max(x1, P[i]); z0 = Math.min(z0, P[i + 2]); z1 = Math.max(z1, P[i + 2]); }
x0 = Math.floor(x0) - 2; z0 = Math.floor(z0) - 2; const W = Math.ceil((x1 - x0 + 2) / R), H = Math.ceil((z1 - z0 + 2) / R);
const top = new Float32Array(W * H).fill(-1e4), ry = new Float32Array(W * H).fill(-1e4), wy = new Float32Array(W * H).fill(-1e4), low = new Float32Array(W * H).fill(1e4), rail = new Float32Array(W * H).fill(-1e4);
for (let t = 0; t < T.length; t++) {
  const o = t * 9, ax = P[o], ay = P[o + 1], az = P[o + 2], bx = P[o + 3], by = P[o + 4], bz = P[o + 5], cx = P[o + 6], cy = P[o + 7], cz = P[o + 8];
  const e1x = bx - ax, e1y = by - ay, e1z = bz - az, e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
  const ny = e1z * e2x - e1x * e2z; if (Math.abs(ny) < 1e-7) continue;
  const nl = Math.hypot(e1y * e2z - e1z * e2y, ny, e1x * e2y - e1y * e2x), k = Math.abs(ny / nl) > .8 ? cls[T[t]] : 0;
  const X0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - x0) / R - .5)), X1 = Math.min(W - 1, Math.ceil((Math.max(ax, bx, cx) - x0) / R));
  const Z0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - z0) / R - .5)), Z1 = Math.min(H - 1, Math.ceil((Math.max(az, bz, cz) - z0) / R));
  const layer = k === 1 ? ry : k === 2 ? wy : k === 3 ? rail : null, dd = -ny;
  for (let z = Z0; z <= Z1; z++) for (let x = X0; x <= X1; x++) {
    const px = x0 + (x + .5) * R - ax, pz = z0 + (z + .5) * R - az, w1 = (px * e2z - pz * e2x) / dd, w2 = (e1x * pz - e1z * px) / dd;
    if (w1 < -.001 || w2 < -.001 || w1 + w2 > 1.002) continue;
    const y = ay + w1 * e1y + w2 * e2y, i = z * W + x;
    if (y > top[i]) top[i] = y; if (layer && y > layer[i]) layer[i] = y; if (k === 1 && y < low[i]) low[i] = y;
  }
}
for (const [n, a] of Object.entries({ top, road: ry, walk: wy, low, rail })) fs.writeFileSync(path.join(D, n + '.r32'), Buffer.from(a.buffer));
fs.writeFileSync(path.join(D, 'grid.json'), JSON.stringify({ x0, z0, W, H, R })); console.log({ x0, z0, W, H, R });
