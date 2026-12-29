// Triangle collision with uniform-grid buckets. Pure maths, no Three.js, so it can be unit-tested in Node.
// Each map cell owns a CollisionPrim that is indexed lazily, the first time something gets near it.
export const CELL = 4;                       // bucket size in metres, shared lattice for every prim
const FLOOR_NY = 0.72;                       // steeper than ~44 degrees counts as a wall

export class CollisionPrim {
  /** getTris(): Float32Array of 9 floats per triangle, world space. bounds: [minX,minY,minZ,maxX,maxY,maxZ] */
  constructor(bounds, getTris) { this.b = bounds; this.getTris = getTris; this.tri = null; this.used = 0; }
  build() {
    const t = this.tri = this.getTris(), n = t.length / 9, b = this.b;
    this.cx = Math.floor(b[0] / CELL); this.cz = Math.floor(b[2] / CELL);
    this.w = Math.floor(b[3] / CELL) - this.cx + 1; this.h = Math.floor(b[5] / CELL) - this.cz + 1;
    const start = this.start = new Uint32Array(this.w * this.h + 1), nor = this.nor = new Float32Array(n * 3);
    const each = fn => {
      for (let i = 0; i < n; i++) {
        const o = i * 9, x0 = this.clampX(Math.min(t[o], t[o + 3], t[o + 6])), x1 = this.clampX(Math.max(t[o], t[o + 3], t[o + 6]));
        const z0 = this.clampZ(Math.min(t[o + 2], t[o + 5], t[o + 8])), z1 = this.clampZ(Math.max(t[o + 2], t[o + 5], t[o + 8]));
        const big = (x1 - x0) * (z1 - z0) > 3;
        for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (!big || this.touches(o, x, z)) fn(z * this.w + x, i);
      }
    };
    each(c => start[c + 1]++);
    for (let i = 0; i < this.w * this.h; i++) start[i + 1] += start[i];
    const fill = start.slice(), list = this.list = new Uint32Array(start[this.w * this.h]);
    each((c, i) => { list[fill[c]++] = i; });
    for (let i = 0; i < n; i++) {
      const o = i * 9, ux = t[o + 3] - t[o], uy = t[o + 4] - t[o + 1], uz = t[o + 5] - t[o + 2], vx = t[o + 6] - t[o], vy = t[o + 7] - t[o + 1], vz = t[o + 8] - t[o + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1;
      nor[i * 3] = x / l; nor[i * 3 + 1] = y / l; nor[i * 3 + 2] = z / l;
    }
  }
  clampX(x) { return Math.min(this.w - 1, Math.max(0, Math.floor(x / CELL) - this.cx)); }
  clampZ(z) { return Math.min(this.h - 1, Math.max(0, Math.floor(z / CELL) - this.cz)); }
  touches(o, x, z) {                         // triangle-edge vs. square separating test, so long diagonals stay out of empty cells
    const t = this.tri, h = CELL / 2, mx = (x + this.cx + .5) * CELL, mz = (z + this.cz + .5) * CELL;
    for (let e = 0; e < 3; e++) {
      const a = o + e * 3, b = o + ((e + 1) % 3) * 3, c = o + ((e + 2) % 3) * 3;
      let nx = -(t[b + 2] - t[a + 2]), nz = t[b] - t[a];
      let s = (t[c] - t[a]) * nx + (t[c + 2] - t[a + 2]) * nz; if (s < 0) { nx = -nx; nz = -nz; s = -s; }
      const d = (mx - t[a]) * nx + (mz - t[a + 2]) * nz, r = h * (Math.abs(nx) + Math.abs(nz)) + 1e-3;
      if (d < -r || d > s + r) return false;
    }
    return true;
  }
  free() { this.tri = this.nor = this.start = this.list = null; }
}

export class CollisionWorld {
  constructor(coarse = 144, maxBuilt = 160) { this.K = coarse; this.max = maxBuilt; this.map = new Map(); this.prims = []; this.tick = 0; this.built = 0; this.dynamic = []; this._last = null; this._lastKey = NaN; }
  key(kx, kz) { return kx * 4096 + kz; }
  add(p) {
    this.prims.push(p); const K = this.K;
    for (let x = Math.floor(p.b[0] / K); x <= Math.floor(p.b[3] / K); x++) for (let z = Math.floor(p.b[2] / K); z <= Math.floor(p.b[5] / K); z++) {
      const k = this.key(x, z); let a = this.map.get(k); if (!a) this.map.set(k, a = []); a.push(p);
    }
  }
  at(x, z) {                                 // prims overlapping the coarse cell under (x,z), indexed on demand
    const k = this.key(Math.floor(x / this.K), Math.floor(z / this.K));
    if (k !== this._lastKey) { this._lastKey = k; this._last = this.map.get(k) || null; }
    const a = this._last; if (a) for (let i = 0; i < a.length; i++) { const p = a[i]; if (!p.tri) { p.build(); this.built++; } p.used = this.tick; }
    return a;
  }
  /** Index cells around the focus a little per frame, so driving fast never stalls on a build. */
  prewarm(x, z, budget = 1) {
    this.tick++;
    const K = this.K, R = K * .75;
    for (const [ox, oz] of [[0, 0], [R, 0], [-R, 0], [0, R], [0, -R], [R, R], [R, -R], [-R, R], [-R, -R]]) {
      const a = this.map.get(this.key(Math.floor((x + ox) / K), Math.floor((z + oz) / K)));
      if (a) for (const p of a) { p.used = this.tick; if (!p.tri && budget-- > 0) { p.build(); this.built++; } }
    }
    if (this.built > this.max && this.tick % 60 === 0)
      for (const p of this.prims.filter(p => p.tri && this.tick - p.used > 300).sort((a, b) => a.used - b.used).slice(0, this.built - this.max)) { p.free(); this.built--; }
  }
  /** Highest surface at (x,z) that is below y+up and above y-down. Writes {y,nx,ny,nz} to out, returns out or null. */
  ground(x, y, z, up, down, out) {
    let best = y - down; const lim = y + up, a = this.at(x, z); let hit = false;
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    if (a) for (let k = 0; k < a.length; k++) {
      const p = a[k], gx = cx - p.cx, gz = cz - p.cz; if (gx < 0 || gz < 0 || gx >= p.w || gz >= p.h) continue;
      const t = p.tri, c = gz * p.w + gx;
      for (let i = p.start[c], e = p.start[c + 1]; i < e; i++) {
        const id = p.list[i], ny = p.nor[id * 3 + 1]; if (ny < .15 && ny > -.15) continue;
        const o = id * 9, ax = t[o], az = t[o + 2], ux = t[o + 3] - ax, uz = t[o + 5] - az, vx = t[o + 6] - ax, vz = t[o + 8] - az, d = ux * vz - uz * vx;
        const px = x - ax, pz = z - az, u = (px * vz - pz * vx) / d, v = (ux * pz - uz * px) / d;
        if (u < -1e-4 || v < -1e-4 || u + v > 1.0002) continue;
        const h = t[o + 1] + u * (t[o + 4] - t[o + 1]) + v * (t[o + 7] - t[o + 1]);
        if (h > best && h <= lim) { best = h; hit = true; const s = ny < 0 ? -1 : 1; out.nx = p.nor[id * 3] * s; out.ny = ny * s; out.nz = p.nor[id * 3 + 2] * s; }
      }
    }
    for (const b of this.dynamic) if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && b.y > best && b.y <= lim) { best = b.y; hit = true; out.nx = out.nz = 0; out.ny = 1; }
    if (!hit) return null; out.y = best; return out;
  }
  /** Nearest hit along a unit ray. Returns distance (or max if nothing) and writes the facing normal to out. */
  ray(ox, oy, oz, dx, dy, dz, max, out) {
    let cx = Math.floor(ox / CELL), cz = Math.floor(oz / CELL), best = max, t0 = 0;
    const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1, ix = Math.abs(dx) > 1e-9 ? 1 / dx : Infinity, iz = Math.abs(dz) > 1e-9 ? 1 / dz : Infinity;
    let tx = isFinite(ix) ? ((cx + (sx > 0 ? 1 : 0)) * CELL - ox) * ix : Infinity, tz = isFinite(iz) ? ((cz + (sz > 0 ? 1 : 0)) * CELL - oz) * iz : Infinity;
    const stx = Math.abs(CELL * ix), stz = Math.abs(CELL * iz);
    while (t0 < best) {
      const a = this.at((cx + .5) * CELL, (cz + .5) * CELL);
      if (a) for (let k = 0; k < a.length; k++) {
        const p = a[k], gx = cx - p.cx, gz = cz - p.cz; if (gx < 0 || gz < 0 || gx >= p.w || gz >= p.h) continue;
        const t = p.tri, c = gz * p.w + gx;
        for (let i = p.start[c], e = p.start[c + 1]; i < e; i++) {
          const id = p.list[i], n = id * 3, nx = p.nor[n], ny = p.nor[n + 1], nz = p.nor[n + 2], den = dx * nx + dy * ny + dz * nz;
          if (den < 1e-7 && den > -1e-7) continue;
          const o = id * 9, h = ((t[o] - ox) * nx + (t[o + 1] - oy) * ny + (t[o + 2] - oz) * nz) / den; if (h < 0 || h >= best) continue;
          if (!inTri(t, o, ox + dx * h, oy + dy * h, oz + dz * h, nx, ny, nz)) continue;
          best = h; if (out) { const s = den > 0 ? -1 : 1; out.nx = nx * s; out.ny = ny * s; out.nz = nz * s; }
        }
      }
      if (tx < tz) { t0 = tx; tx += stx; cx += sx; } else { t0 = tz; tz += stz; cz += sz; }
      if (t0 === Infinity) break;
    }
    return best;
  }
  /** Push a sphere out of walls. p:{x,y,z} is moved in place; returns penetration depth and the summed normal in out. */
  /** Pushes a sphere out of walls. Contacts below `low` are ignored: kerbs and seams the wheels simply roll over. */
  sphere(p, r, out, low = -1e9) {
    out.nx = out.nz = 0; let deep = 0; const q = CP;
    for (let pass = 0; pass < 2; pass++) {
      let moved = false;
      for (let cx = Math.floor((p.x - r) / CELL), x1 = Math.floor((p.x + r) / CELL); cx <= x1; cx++) for (let cz = Math.floor((p.z - r) / CELL), z1 = Math.floor((p.z + r) / CELL); cz <= z1; cz++) {
        const a = this.at((cx + .5) * CELL, (cz + .5) * CELL); if (!a) continue;
        for (let k = 0; k < a.length; k++) {
          const c = a[k], gx = cx - c.cx, gz = cz - c.cz; if (gx < 0 || gz < 0 || gx >= c.w || gz >= c.h) continue;
          const t = c.tri, g = gz * c.w + gx;
          for (let i = c.start[g], e = c.start[g + 1]; i < e; i++) {
            const id = c.list[i], n = id * 3, ny = c.nor[n + 1]; if (ny > FLOOR_NY || ny < -FLOOR_NY) continue;
            const o = id * 9, pd = (p.x - t[o]) * c.nor[n] + (p.y - t[o + 1]) * ny + (p.z - t[o + 2]) * c.nor[n + 2]; if (pd > r || pd < -r) continue;
            closest(p, t, o, q); if (q.y < low) continue; let dx = p.x - q.x, dy = p.y - q.y, dz = p.z - q.z; const d2 = dx * dx + dy * dy + dz * dz; if (d2 >= r * r) continue;
            let l = Math.hypot(dx, dz);
            if (l < 1e-4) { const s = pd < 0 ? -1 : 1; dx = c.nor[n] * s; dz = c.nor[n + 2] * s; l = Math.hypot(dx, dz) || 1; }
            const push = Math.sqrt(Math.max(0, r * r - dy * dy)) - Math.hypot(p.x - q.x, p.z - q.z); if (push <= 0) continue;
            p.x += dx / l * push; p.z += dz / l * push; out.nx += dx / l * push; out.nz += dz / l * push; deep = Math.max(deep, push); moved = true;
          }
        }
      }
      if (!moved) break;
    }
    if (deep) { const l = Math.hypot(out.nx, out.nz) || 1; out.nx /= l; out.nz /= l; }
    return deep;
  }
}
const CP = { x: 0, y: 0, z: 0 };
function inTri(t, o, x, y, z, nx, ny, nz) {
  for (let e = 0; e < 3; e++) {
    const a = o + e * 3, b = o + ((e + 1) % 3) * 3, ex = t[b] - t[a], ey = t[b + 1] - t[a + 1], ez = t[b + 2] - t[a + 2], px = x - t[a], py = y - t[a + 1], pz = z - t[a + 2];
    if ((ey * pz - ez * py) * nx + (ez * px - ex * pz) * ny + (ex * py - ey * px) * nz < -1e-4) return false;
  }
  return true;
}
function closest(p, t, o, r) {               // closest point on triangle (Ericson, Real-Time Collision Detection)
  const ax = t[o], ay = t[o + 1], az = t[o + 2], abx = t[o + 3] - ax, aby = t[o + 4] - ay, abz = t[o + 5] - az, acx = t[o + 6] - ax, acy = t[o + 7] - ay, acz = t[o + 8] - az;
  const set = (v, w) => { r.x = ax + abx * v + acx * w; r.y = ay + aby * v + acy * w; r.z = az + abz * v + acz * w; };
  const apx = p.x - ax, apy = p.y - ay, apz = p.z - az, d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz; if (d1 <= 0 && d2 <= 0) return set(0, 0);
  const bx = apx - abx, by = apy - aby, bz = apz - abz, d3 = abx * bx + aby * by + abz * bz, d4 = acx * bx + acy * by + acz * bz; if (d3 >= 0 && d4 <= d3) return set(1, 0);
  const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) return set(d1 / (d1 - d3), 0);
  const cx = apx - acx, cy = apy - acy, cz = apz - acz, d5 = abx * cx + aby * cy + abz * cz, d6 = acx * cx + acy * cy + acz * cz; if (d6 >= 0 && d5 <= d6) return set(0, 1);
  const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) return set(0, d2 / (d2 - d6));
  const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + d5 - d6); return set(1 - w, w); }
  const s = 1 / (va + vb + vc); set(vb * s, vc * s);
}
