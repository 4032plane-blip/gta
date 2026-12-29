// Waypoint graph over the streets. Nodes: {id,x,y,z,w,links:[{to,edge,len,dx,dz,walk}]}. Pure data, no Three.js.
export class NavGraph {
  constructor(json, scale = 1) {
    const S = scale; this.nodes = json.nodes.map(([x, y, z, w], id) => ({ id, x: x * S, y: y * S, z: z * S, w: w * S, links: [] })); this.edges = [];
    for (const [a, b, walk, laneF, laneB] of json.edges) {                                                    // lane offsets are optional, measured by tools/check-nav.cjs
      const A = this.nodes[a], B = this.nodes[b], dx = B.x - A.x, dz = B.z - A.z, len = Math.hypot(dx, dz) || .01, e = this.edges.length;
      this.edges.push({ a, b, len, walk, w: Math.min(A.w, B.w) });
      A.links.push({ to: b, edge: e, len, dx: dx / len, dz: dz / len, walk, lane: laneF && laneF * S });                                   // walk bit 1 = pavement on the right
      B.links.push({ to: a, edge: e, len, dx: -dx / len, dz: -dz / len, walk: ((walk & 1) << 1) | (walk >> 1), lane: laneB && laneB * S });
    }
    this.G = 60; this.grid = new Map();
    this.edges.forEach((e, i) => { const A = this.nodes[e.a], B = this.nodes[e.b], k = this.k((A.x + B.x) / 2, (A.z + B.z) / 2); (this.grid.get(k) || this.grid.set(k, []).get(k)).push(i); });
    for (const n of this.nodes) n.lights = n.links.length >= 3 && n.links.some(l => l.len > 8);
  }
  k(x, z) { return Math.floor(x / this.G) * 8192 + Math.floor(z / this.G); }
  edgesNear(x, z, r) {
    const o = [], G = this.G; for (let i = Math.floor((x - r) / G); i <= Math.floor((x + r) / G); i++) for (let j = Math.floor((z - r) / G); j <= Math.floor((z + r) / G); j++) { const a = this.grid.get(i * 8192 + j); if (a) o.push(...a); }
    return o;
  }
  /** Closest point on the street network: {edge,t,x,y,z,d,dx,dz}. y (optional) penalises other levels (tunnels, bridges). */
  nearest(x, z, y = null, r = 60) {
    let best = null;
    for (; !best && r < 6000; r *= 2.5) for (const i of this.edgesNear(x, z, r)) {
      const e = this.edges[i], A = this.nodes[e.a], B = this.nodes[e.b], dx = (B.x - A.x) / e.len, dz = (B.z - A.z) / e.len;
      const s = Math.max(0, Math.min(e.len, (x - A.x) * dx + (z - A.z) * dz)), t = s / e.len, px = A.x + dx * s, pz = A.z + dz * s, py = A.y + (B.y - A.y) * t;
      const d = Math.hypot(px - x, pz - z), c = d + (y === null ? 0 : Math.abs(py - y) * 3); if (!best || c < best.c) best = { edge: i, t, x: px, y: py, z: pz, d, c, dx, dz, w: e.w };
    }
    return best;
  }
  /** Lights cycle per junction; an approach is grouped by compass axis. */
  light(node, link, time) {
    if (!node.lights) return 'green';
    const ns = Math.abs(link.dz) > Math.abs(link.dx), t = (time + node.id * 3.7) % 24, p = ns ? t : (t + 12) % 24;
    return p < 9 ? 'green' : p < 11 ? 'amber' : 'red';
  }
  /** A* over nodes; returns array of node ids (inclusive) or null. */
  path(from, to) {
    if (from === to) return [from];
    const N = this.nodes, goal = N[to], g = new Map([[from, 0]]), prev = new Map(), heap = [[0, from]], done = new Set();
    const h = n => Math.hypot(n.x - goal.x, n.z - goal.z);
    while (heap.length) {
      const [, u] = pop(heap); if (u === to) { const p = [to]; let c = to; while (prev.has(c)) p.push(c = prev.get(c)); return p.reverse(); }
      if (done.has(u)) continue; done.add(u); const gu = g.get(u);
      for (const l of N[u].links) { const c = gu + l.len; if (c < (g.get(l.to) ?? Infinity)) { g.set(l.to, c); prev.set(l.to, u); push(heap, [c + h(N[l.to]), l.to]); } }
    }
    return null;
  }
}
function push(h, v) { let i = h.push(v) - 1; while (i) { const p = (i - 1) >> 1; if (h[p][0] <= h[i][0]) break; [h[p], h[i]] = [h[i], h[p]]; i = p; } }
function pop(h) { const r = h[0], v = h.pop(); if (h.length) { h[0] = v; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= h.length) break; if (c + 1 < h.length && h[c + 1][0] < h[c][0]) c++; if (h[i][0] <= h[c][0]) break; [h[c], h[i]] = [h[i], h[c]]; i = c; } } return r; }
