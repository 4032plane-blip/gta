// Light from street lamps. Every lamp near the player is painted into a small top-down map (how bright, height of the ground under it,
// height of the lamp), and all materials read it: one texture lookup per pixel however many lamps there are.
import * as THREE from 'three';
import { CFG } from './config.js';
const N = CFG.LOW ? 128 : 256, CELL = CFG.LOW ? 2 : 1.5, SIZE = N * CELL, half = THREE.DataUtils.toHalfFloat;
const F = new Float32Array(N * N * 4), H = new Uint16Array(N * N * 4), tex = new THREE.DataTexture(H, N, N, THREE.RGBAFormat, THREE.HalfFloatType); tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
export const LAMPS = { tLamp: { value: tex }, uLamp: { value: new THREE.Vector4(0, 0, 1 / SIZE, 0) }, reach: SIZE / 2 };
/** lamps: [x, ground y, z, lamp height]. (cx, cz) is the middle of the map. */
export function paintLamps(lamps, cx, cz) {
  F.fill(0); const x0 = Math.round(cx / CELL - N / 2) * CELL, z0 = Math.round(cz / CELL - N / 2) * CELL;
  for (const [x, y, z, h] of lamps) {
    const R = Math.min(22, Math.max(10, h * 1.75)), r = Math.ceil(R / CELL) + 1, i0 = Math.round((x - x0) / CELL - .5), j0 = Math.round((z - z0) / CELL - .5);
    for (let j = Math.max(0, j0 - r); j <= Math.min(N - 1, j0 + r); j++) for (let i = Math.max(0, i0 - r); i <= Math.min(N - 1, i0 + r); i++) {
      const dx = x0 + (i + .5) * CELL - x, dz = z0 + (j + .5) * CELL - z, k = Math.max(0, 1 - (dx * dx + dz * dz) / (R * R)), v = k * k, o = (j * N + i) * 4;
      if (v > F[o + 3] || !F[o + 2]) { F[o + 3] = v; F[o + 1] = y; F[o + 2] = h; } F[o] = Math.min(1.5, F[o] + v);          // the strongest lamp decides the height
    }
  }
  for (let i = 0; i < F.length; i++) H[i] = half(F[i]); tex.needsUpdate = true; LAMPS.uLamp.value.x = x0; LAMPS.uLamp.value.y = z0;
}
const PARS = `uniform sampler2D tLamp; uniform vec4 uLamp;
vec3 lampLight(vec3 vp, vec3 n) {
  if (uLamp.w < .01) return vec3(0.); vec3 w = cameraPosition - (vec4(vp, 0.) * viewMatrix).xyz; vec2 u = (w.xz - uLamp.xy) * uLamp.z, e = min(u, 1. - u); if (min(e.x, e.y) <= 0.) return vec3(0.);
  vec4 l = texture2D(tLamp, u); float h = w.y - l.g; return vec3(1., .72, .42) * (l.r * smoothstep(-5., -2., h) * (1. - smoothstep(l.b * .7, l.b * 1.15, h)) * (.5 + .5 * max(0., dot(n, viewMatrix[1].xyz))) * smoothstep(0., .1, min(e.x, e.y)) * uLamp.w);
}
`;
/** Makes a Lambert material receive lamp light. Call it after setting the material's own onBeforeCompile, if it has one. */
export function lampLit(m) {
  const own = m.onBeforeCompile, key = m.customProgramCacheKey.call(m);
  m.onBeforeCompile = (s, r) => {
    own.call(m, s, r); s.uniforms.tLamp = LAMPS.tLamp; s.uniforms.uLamp = LAMPS.uLamp;
    s.fragmentShader = s.fragmentShader.replace('void main() {', PARS + 'void main() {').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * lampLight(vViewPosition, normal);');
  };
  m.customProgramCacheKey = () => key + 'lamp'; return m;
}
