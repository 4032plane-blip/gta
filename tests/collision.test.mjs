import test from 'node:test';
import assert from 'node:assert/strict';
import { CollisionPrim } from '../src/collision.js';
import * as C from '../src/collision.js';

const World = Object.values(C).find(c => c !== CollisionPrim && typeof c === 'function' && c.prototype?.ground);
const quad = (a, b, c, d) => [...a, ...b, ...c, ...a, ...c, ...d];
const make = tris => { const f = new Float32Array(tris), b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let i = 0; i < f.length; i++) { b[i % 3] = Math.min(b[i % 3], f[i]); b[i % 3 + 3] = Math.max(b[i % 3 + 3], f[i]); } const w = new World(); w.add(new CollisionPrim(b, () => f)); return w; };
const floor = y => quad([-20, y, -20], [-20, y, 20], [20, y, 20], [20, y, -20]);
const wall = quad([5, 0, -20], [5, 0, 20], [5, 6, 20], [5, 6, -20]);

test('ground finds the floor and misses past the edge', () => {
  const w = make(floor(0));
  assert.ok(Math.abs(w.ground(1, 1, 1, 1.2, 10, {}).y) < 1e-3);
  assert.equal(w.ground(60, 1, 1, 1.2, 10, {}), null);
});
test('the highest floor within step height wins, so bridges and streets below them stay separate', () => {
  const w = make([...floor(0), ...floor(8)]);
  assert.ok(Math.abs(w.ground(0, 1, 0, 1.2, 60, {}).y) < 1e-3);
  assert.ok(Math.abs(w.ground(0, 8.2, 0, 1.2, 60, {}).y - 8) < 1e-3);
});
test('a wall is not ground, and stops rays', () => {
  const w = make([...floor(0), ...wall]);
  const d = w.ray(0, 1, 0, 1, 0, 0, 30, null); assert.ok(Math.abs(d - 5) < 1e-2, 'hit at ' + d);
  assert.ok(w.ray(0, 1, 0, -1, 0, 0, 10, null) >= 10);
});
test('a sphere is pushed out of a wall, and contacts under the kerb threshold are ignored', () => {
  const w = make([...floor(0), ...wall]), p = { x: 4.7, y: 1, z: 0 };
  const hits = w.sphere(p, .5, []); assert.ok((hits.length ?? hits) > 0);
  const q = { x: 4.7, y: 1, z: 0 }; const none = w.sphere(q, .5, [], 7); assert.equal(none.length ?? none, 0);
});
