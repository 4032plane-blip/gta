import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NavGraph } from '../src/navgraph.js';

const raw = JSON.parse(readFileSync(new URL('../assets/nav.json', import.meta.url))), S = 2.4, nav = new NavGraph(raw, S);
const at = (x, z) => { const n = nav.nearest(x * S, z * S); return nav.edges[n.edge].a; };

test('every street can be reached from every other', () => {
  const seen = new Set(), q = [nav.edges[0].a]; while (q.length) { const i = q.pop(); if (seen.has(i)) continue; seen.add(i); for (const l of nav.nodes[i].links) q.push(l.to); }
  for (const e of nav.edges) assert.ok(seen.has(e.a) && seen.has(e.b));
});
test('all three islands are joined by road', () => { assert.ok(nav.path(at(448, -335), at(60, -430))?.length > 5); assert.ok(nav.path(at(60, -430), at(-418, -820))?.length > 5); });
test('the lift bridge route is short, not the long way round by tunnel', () => {
  const p = nav.path(at(-90, -640), at(-420, -560)); let d = 0; for (let i = 1; i < p.length; i++) { const a = nav.nodes[p[i - 1]], b = nav.nodes[p[i]]; d += Math.hypot(a.x - b.x, a.z - b.z); } assert.ok(d / S < 1000, 'length ' + d / S);
});
test('streets are drivable: real width, and never steeper than a car can climb', () => { for (const e of nav.edges) { const a = nav.nodes[e.a], b = nav.nodes[e.b]; assert.ok(a.w > 0 && b.w > 0 && e.len > 0); if (e.len > 10) assert.ok(Math.abs(a.y - b.y) / e.len < .7, `street ${e.a}-${e.b} slope ${(Math.abs(a.y - b.y) / e.len).toFixed(2)}`); } });
test('race checkpoints are never a long detour apart', () => {
  const src = readFileSync(new URL('../src/missions.js', import.meta.url), 'utf8'), races = JSON.parse('[' + [...src.match(/const RACES = (.*)/)[1].matchAll(/at: (\[[^\]]*\]), pts: (\[\[.*?\]\])/g)].map(m => `[${m[1]},${m[2]}]`).join() + ']');
  assert.equal(races.length, 3); for (const [start, pts] of races) { let a = start; for (const p of pts) { const q = nav.path(at(...a), at(...p)); let d = 0; for (let i = 1; i < q.length; i++) { const u = nav.nodes[q[i - 1]], v = nav.nodes[q[i]]; d += Math.hypot(u.x - v.x, u.z - v.z); } const direct = Math.hypot(a[0] - p[0], a[1] - p[1]) * S; assert.ok(d < direct * 1.8 + 60, `${a} -> ${p}: ${d.toFixed(0)} m by road, ${direct.toFixed(0)} m direct`); a = p; } }
});
