// Static triangle soup in a flat XZ grid (compressed-row typed arrays). Shared by the built-in city and external GLB maps.
const EPS = 1e-7;
export class Collider {
  constructor(cell = 8) { this.cell = cell; this.src = []; this.count = 0; this.hit = { dist: 0, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0 }; this.dynamic = []; }
  addTriangles(arr) { this.src.push(arr); this.count += arr.length / 9; }
  build() {
    const T = this.T = new Float32Array(this.count * 9), N = this.N = new Float32Array(this.count * 3);
    let o = 0; for (const s of this.src) { T.set(s, o); o += s.length; } this.src = null;
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (let i = 0; i < T.length; i += 3) { x0 = Math.min(x0, T[i]); x1 = Math.max(x1, T[i]); y0 = Math.min(y0, T[i + 1]); y1 = Math.max(y1, T[i + 1]); z0 = Math.min(z0, T[i + 2]); z1 = Math.max(z1, T[i + 2]); }
    this.min = [x0, y0, z0]; this.max = [x1, y1, z1];
    const c = this.cell; this.w = Math.floor((x1 - x0) / c) + 1; this.h = Math.floor((z1 - z0) / c) + 1;
    const start = this.start = new Uint32Array(this.w * this.h + 1);
    const each = (t, fn) => {
      const i = t * 9;
      const ax = Math.floor((Math.min(T[i], T[i + 3], T[i + 6]) - x0) / c), bx = Math.floor((Math.max(T[i], T[i + 3], T[i + 6]) - x0) / c);
      const az = Math.floor((Math.min(T[i + 2], T[i + 5], T[i + 8]) - z0) / c), bz = Math.floor((Math.max(T[i + 2], T[i + 5], T[i + 8]) - z0) / c);
      for (let z = az; z <= bz; z++) for (let x = ax; x <= bx; x++) fn(z * this.w + x);
    };
    for (let t = 0; t < this.count; t++) {
      const i = t * 9, ux = T[i + 3] - T[i], uy = T[i + 4] - T[i + 1], uz = T[i + 5] - T[i + 2], vx = T[i + 6] - T[i], vy = T[i + 7] - T[i + 1], vz = T[i + 8] - T[i + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1;
      N[t * 3] = nx / l; N[t * 3 + 1] = ny / l; N[t * 3 + 2] = nz / l;
      each(t, k => start[k + 1]++);
    }
    for (let i = 0; i < start.length - 1; i++) start[i + 1] += start[i];
    const fill = start.slice(), items = this.items = new Uint32Array(start[start.length - 1]);
    for (let t = 0; t < this.count; t++) each(t, k => { items[fill[k]++] = t; });
    return this;
  }
  _cell(x, z) { const i = Math.floor((x - this.min[0]) / this.cell), j = Math.floor((z - this.min[2]) / this.cell); return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : j * this.w + i; }
  /** Height of triangle t's plane at x,z when inside its XZ projection, else NaN. */
  _heightAt(t, x, z) {
    const T = this.T, i = t * 9, ax = T[i], az = T[i + 2], v0x = T[i + 3] - ax, v0z = T[i + 5] - az, v1x = T[i + 6] - ax, v1z = T[i + 8] - az, px = x - ax, pz = z - az;
    const d = v0x * v1z - v1x * v0z; if (Math.abs(d) < EPS) return NaN;
    const u = (px * v1z - v1x * pz) / d, v = (v0x * pz - px * v0z) / d;
    return u < -1e-4 || v < -1e-4 || u + v > 1.0001 ? NaN : T[i + 1] + u * (T[i + 4] - T[i + 1]) + v * (T[i + 7] - T[i + 1]);
  }
  /** Highest walkable surface at or below yRef. Returns y (-Infinity if none); normal is left in this.gn. */
  ground(x, z, yRef) {
    let best = -Infinity, bt = -1; const c = this._cell(x, z);
    if (c >= 0) for (let k = this.start[c]; k < this.start[c + 1]; k++) {
      const t = this.items[k]; if (Math.abs(this.N[t * 3 + 1]) < 0.45) continue;
      const y = this._heightAt(t, x, z); if (y <= yRef && y > best) { best = y; bt = t; }
    }
    const g = this.gn ??= [0, 1, 0];
    if (bt >= 0) { const s = this.N[bt * 3 + 1] < 0 ? -1 : 1; g[0] = this.N[bt * 3] * s; g[1] = this.N[bt * 3 + 1] * s; g[2] = this.N[bt * 3 + 2] * s; } else { g[0] = g[2] = 0; g[1] = 1; }
    for (const d of this.dynamic) { const y = d.ground(x, z, g); if (y <= yRef && y > best) best = y; }
    return best;
  }
  /** Every horizontal-ish surface above x,z, ascending. Used only while calibrating external maps. */
  column(x, z) {
    const out = [], c = this._cell(x, z); if (c < 0) return out;
    for (let k = this.start[c]; k < this.start[c + 1]; k++) { const t = this.items[k]; if (Math.abs(this.N[t * 3 + 1]) < 0.3) continue; const y = this._heightAt(t, x, z); if (y === y) out.push(y); }
    return out.sort((a, b) => a - b);
  }
  /** Nearest hit along a normalised ray, or null. The result object is reused. */
  ray(ox, oy, oz, dx, dy, dz, max) {
    const T = this.T, c = this.cell; let best = max, bt = -1;
    let ix = Math.floor((ox - this.min[0]) / c), iz = Math.floor((oz - this.min[2]) / c);
    const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1, tdx = Math.abs(c / (dx || EPS)), tdz = Math.abs(c / (dz || EPS));
    let tx = Math.abs(((ix + (dx > 0)) * c + this.min[0] - ox) / (dx || EPS)), tz = Math.abs(((iz + (dz > 0)) * c + this.min[2] - oz) / (dz || EPS));
    for (let enter = 0, guard = 0; enter <= best && guard < 400; guard++) {
      if (ix >= 0 && iz >= 0 && ix < this.w && iz < this.h) {
        const q = iz * this.w + ix;
        for (let k = this.start[q]; k < this.start[q + 1]; k++) {
          const t = this.items[k], i = t * 9;
          const e1x = T[i + 3] - T[i], e1y = T[i + 4] - T[i + 1], e1z = T[i + 5] - T[i + 2], e2x = T[i + 6] - T[i], e2y = T[i + 7] - T[i + 1], e2z = T[i + 8] - T[i + 2];
          const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz;
          if (Math.abs(det) < EPS) continue;
          const f = 1 / det, sxx = ox - T[i], syy = oy - T[i + 1], szz = oz - T[i + 2], u = f * (sxx * px + syy * py + szz * pz); if (u < 0 || u > 1) continue;
          const qx = syy * e1z - szz * e1y, qy = szz * e1x - sxx * e1z, qz = sxx * e1y - syy * e1x, v = f * (dx * qx + dy * qy + dz * qz); if (v < 0 || u + v > 1) continue;
          const d = f * (e2x * qx + e2y * qy + e2z * qz); if (d > 0.001 && d < best) { best = d; bt = t; }
        }
      }
      if (tx < tz) { enter = tx; tx += tdx; ix += sx; } else { enter = tz; tz += tdz; iz += sz; }
    }
    if (bt < 0) return null;
    const h = this.hit, s = this.N[bt * 3] * dx + this.N[bt * 3 + 1] * dy + this.N[bt * 3 + 2] * dz > 0 ? -1 : 1;
    h.dist = best; h.x = ox + dx * best; h.y = oy + dy * best; h.z = oz + dz * best; h.nx = this.N[bt * 3] * s; h.ny = this.N[bt * 3 + 1] * s; h.nz = this.N[bt * 3 + 2] * s;
    return h;
  }
  /** Push a sphere out of steep geometry in the XZ plane. Mutates p, returns push distance; direction in this.pn. */
  push(p, y, r) {
    const T = this.T, c = this.cell; let total = 0, nx = 0, nz = 0;
    const ax = Math.floor((p.x - r - this.min[0]) / c), bx = Math.floor((p.x + r - this.min[0]) / c), az = Math.floor((p.z - r - this.min[2]) / c), bz = Math.floor((p.z + r - this.min[2]) / c);
    for (let j = Math.max(0, az); j <= Math.min(this.h - 1, bz); j++) for (let i2 = Math.max(0, ax); i2 <= Math.min(this.w - 1, bx); i2++) {
      const q = j * this.w + i2;
      for (let k = this.start[q]; k < this.start[q + 1]; k++) {
        const t = this.items[k]; if (Math.abs(this.N[t * 3 + 1]) > 0.6) continue;
        const i = t * 9;
        if ((T[i + 1] < y - r && T[i + 4] < y - r && T[i + 7] < y - r) || (T[i + 1] > y + r && T[i + 4] > y + r && T[i + 7] > y + r)) continue;
        const pd = (p.x - T[i]) * this.N[t * 3] + (y - T[i + 1]) * this.N[t * 3 + 1] + (p.z - T[i + 2]) * this.N[t * 3 + 2]; if (Math.abs(pd) > r) continue;
        closest(T, i, p.x, y, p.z);
        let dx = p.x - cp[0], dz = p.z - cp[2]; const dy = y - cp[1], d2 = dx * dx + dy * dy + dz * dz; if (d2 >= r * r) continue;
        let l = Math.hypot(dx, dz); if (l < 1e-4) { dx = this.N[t * 3]; dz = this.N[t * 3 + 2]; l = Math.hypot(dx, dz) || 1; }
        const m = Math.sqrt(Math.max(0, r * r - dy * dy)) - Math.hypot(p.x - cp[0], p.z - cp[2]); if (m <= 0) continue;
        dx /= l; dz /= l; p.x += dx * m; p.z += dz * m; nx += dx * m; nz += dz * m; total += m;
      }
    }
    const l = Math.hypot(nx, nz) || 1; this.pn = [nx / l, nz / l]; return total;
  }
}
const cp = [0, 0, 0];
function closest(T, i, px, py, pz) { // Ericson, closest point on triangle
  const ax = T[i], ay = T[i + 1], az = T[i + 2], abx = T[i + 3] - ax, aby = T[i + 4] - ay, abz = T[i + 5] - az, acx = T[i + 6] - ax, acy = T[i + 7] - ay, acz = T[i + 8] - az;
  const set = (v, w) => { cp[0] = ax + abx * v + acx * w; cp[1] = ay + aby * v + acy * w; cp[2] = az + abz * v + acz * w; };
  const apx = px - ax, apy = py - ay, apz = pz - az, d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz; if (d1 <= 0 && d2 <= 0) return set(0, 0);
  const bx = apx - abx, by = apy - aby, bz = apz - abz, d3 = abx * bx + aby * by + abz * bz, d4 = acx * bx + acy * by + acz * bz; if (d3 >= 0 && d4 <= d3) return set(1, 0);
  const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) return set(d1 / (d1 - d3), 0);
  const cx = apx - acx, cy = apy - acy, cz = apz - acz, d5 = abx * cx + aby * cy + abz * cz, d6 = acx * cx + acy * cy + acz * cz; if (d6 >= 0 && d5 <= d6) return set(0, 1);
  const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) return set(0, d2 / (d2 - d6));
  const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + d5 - d6); return set(1 - w, w); }
  const den = 1 / (va + vb + vc); set(vb * den, vc * den);
}
