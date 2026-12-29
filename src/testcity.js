// An original little grid district, generated in code. Used when assets/city.glb is missing, or with ?city=original.
export function buildOriginalCity(THREE) {
  const N = 5, B = 78, R = 15, P = B + R, H = N * P / 2, pos = [], col = [], idx = []; let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const face = (v, c) => { const b = pos.length / 3; for (const p of v) { pos.push(...p); col.push(...c); } idx.push(b, b + 1, b + 2, b, b + 2, b + 3); };
  const box = (x0, y0, z0, x1, y1, z1, c, roof = c) => { face([[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]], roof); face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], c); face([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], c); face([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], c); face([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], c); };
  const g = H + R / 2 + 18; for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) { const s = 2 * g / 12; face([[-g + i * s, 0, -g + j * s], [-g + i * s, 0, -g + (j + 1) * s], [-g + (i + 1) * s, 0, -g + (j + 1) * s], [-g + (i + 1) * s, 0, -g + j * s]], [.16, .17, .19]); }
  const PAL = [[.62, .38, .3], [.7, .62, .5], [.36, .45, .5], [.5, .5, .54], [.68, .5, .34], [.3, .36, .42]];
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const x = -H + R / 2 + i * P, z = -H + R / 2 + j * P; box(x, 0, z, x + B, .15, z + B, [.5, .5, .48]);
    if ((i + j) % 5 === 2) { box(x + 6, .15, z + 6, x + B - 6, .22, z + B - 6, [.25, .4, .2]); continue; }
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) { const h = 8 + rnd() * rnd() * 60, w = 31, X = x + 5 + a * 36, Z = z + 5 + b * 36, c = PAL[Math.floor(rnd() * 6)]; box(X, .15, Z, X + w, h, Z + w, c, c.map(v => v * .6));
      for (let y = 3; y < h - 2; y += 3.6) box(X - .08, y, Z - .08, X + w + .08, y + 1.5, Z + w + .08, [.1, .14, .18]); }
  }
  const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geometry.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geometry.setIndex(idx);
  const nodes = [], edges = [], id = (i, j) => i * (N + 1) + j; for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) { nodes.push([-H + i * P, 0, -H + j * P, 12]); if (i) edges.push([id(i - 1, j), id(i, j), 3]); if (j) edges.push([id(i, j - 1), id(i, j), 3]); }
  const cv = document.createElement('canvas'); cv.width = cv.height = 512; const c = cv.getContext('2d'), k = 512 / (2 * g + 80), q = v => (v + g + 40) * k; c.fillStyle = '#182c42'; c.fillRect(0, 0, 512, 512); c.fillStyle = '#3a423e'; c.fillRect(q(-g), q(-g), 2 * g * k, 2 * g * k); c.strokeStyle = '#d0c4a0'; c.lineWidth = 10 * k;
  for (const [a, b] of edges) { c.beginPath(); c.moveTo(q(nodes[a][0]), q(nodes[a][2])); c.lineTo(q(nodes[b][0]), q(nodes[b][2])); c.stroke(); }
  const W = Math.ceil(g / 2), n = W * 2, bytes = new Uint8Array(Math.ceil(n * n / 8)); let s = ''; for (const b of bytes) s += String.fromCharCode(b);
  return { meshes: [{ geometry, material: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }) }], nav: { nodes, edges, sea: -4, rails: {}, water: { x0: -W * 2, z0: -W * 2, cell: 2, w: n, h: n, bits: btoa(s) } }, radar: { url: cv.toDataURL(), x0: -g - 40, z0: -g - 40, w: 2 * g + 80, h: 2 * g + 80 } };
}
