#!/usr/bin/env node
/**
 * Compress a large static GLB map for mobile WebGL.
 *   npm i   (in /tools)
 *   node tools/optimize-map.mjs in.glb out.glb [--cell 300] [--max 1024] [--quality 60] [--normals 1]
 * Normals are dropped by default: loaders then flat-shade, and vertices weld ~3x better.
 * Steps: share identical textures -> drop degenerate/duplicate triangles -> weld -> one primitive per
 * (texture, map cell) -> resize + WebP textures -> Draco.
 */
import { createHash } from 'node:crypto';
import { statSync } from 'node:fs';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP, KHRDracoMeshCompression } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import sharp from 'sharp';

const [src, dst, ...rest] = process.argv.slice(2);
if (!src || !dst) { console.error('usage: optimize-map.mjs in.glb out.glb [--cell n] [--max px] [--quality q]'); process.exit(1); }
const opt = (n, d) => { const i = rest.indexOf('--' + n); return i < 0 ? d : Number(rest[i + 1]); };
const CELL = opt('cell', 300), MAX = opt('max', 1024), QUALITY = opt('quality', 60), NORMALS = opt('normals', 0);

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.decoder': await draco3d.createDecoderModule(),
  'draco3d.encoder': await draco3d.createEncoderModule(),
});
const input = await io.read(src);
const out = new Document(); const buffer = out.createBuffer();
const scene = out.createScene('map');

// ---- textures, shared by content hash
const mats = new Map(), encoding = [];
let texIn = 0;
function materialFor(m) {
  const t = m?.getBaseColorTexture(), img = t?.getImage();
  const f = m?.getBaseColorFactor() ?? [1, 1, 1, 1];
  const key = (img ? createHash('sha1').update(img).digest('hex') : 'none') + f.map(v => v.toFixed(2));
  if (mats.has(key)) return mats.get(key);
  const id = mats.size;
  const mat = out.createMaterial('m' + id).setBaseColorFactor(f).setRoughnessFactor(1).setMetallicFactor(0).setDoubleSided(m?.getDoubleSided() ?? true);
  if (img) {
    texIn++;
    encoding.push(encodeTexture(img, mat, id));
  }
  mats.set(key, { mat, id }); return mats.get(key);
}
async function encodeTexture(img, mat, id) {
    let s = sharp(img); const meta = await s.metadata(), stats = await s.stats();
    if (Math.max(meta.width, meta.height) > MAX) s = s.resize(MAX, MAX, { fit: 'inside' });
    const cutout = meta.hasAlpha && stats.channels[3] && stats.channels[3].min < 128;
    if (!cutout) s = s.removeAlpha(); else mat.setAlphaMode('MASK').setAlphaCutoff(0.4);
    mat.setBaseColorTexture(out.createTexture('t' + id).setMimeType('image/webp').setImage(await s.webp({ quality: QUALITY, alphaQuality: 70, effort: 6 }).toBuffer()));
}

// ---- geometry
const groups = new Map(), seen = new Set();
let triIn = 0, triOut = 0, vIn = 0, vOut = 0, primIn = 0, degenerate = 0, duplicate = 0;
for (const node of input.getRoot().listNodes()) {
  const mesh = node.getMesh(); if (!mesh) continue;
  const w = node.getWorldMatrix();
  const X = (a, i, r, k) => (r[0] = w[0] * a[i] + w[4] * a[i + 1] + w[8] * a[i + 2] + w[12] * k, r[1] = w[1] * a[i] + w[5] * a[i + 1] + w[9] * a[i + 2] + w[13] * k, r[2] = w[2] * a[i] + w[6] * a[i + 1] + w[10] * a[i + 2] + w[14] * k, r);
  for (const p of mesh.listPrimitives()) {
    if (p.getMode() !== 4) continue;
    primIn++;
    const { mat, id } = materialFor(p.getMaterial());
    const P = p.getAttribute('POSITION').getArray(), Na = p.getAttribute('NORMAL'), Ua = p.getAttribute('TEXCOORD_0');
    const N = NORMALS && Na ? new Float32Array(Na.getCount() * 3) : null, U = Ua && new Float32Array(Ua.getCount() * 2), e = [];
    if (N) for (let i = 0; i < Na.getCount(); i++) N.set(Na.getElement(i, e), i * 3);
    if (Ua) for (let i = 0; i < Ua.getCount(); i++) U.set(Ua.getElement(i, e), i * 2);
    const I = p.getIndices()?.getArray(), n = I ? I.length : P.length / 3;
    vIn += P.length / 3;
    for (let t = 0; t < n; t += 3) {
      triIn++;
      const vi = [0, 1, 2].map(k => I ? I[t + k] : t + k), pos = vi.map(i => X(P, i * 3, [], 1));
      const [a, b, c] = pos, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      if (Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) < 1e-6) { degenerate++; continue; }
      const kp = pos.map(q => q.map(v => Math.round(v * 200)).join()), dk = id + '|' + [...kp].sort().join('|');
      if (seen.has(dk)) { duplicate++; continue; }
      seen.add(dk);
      const cx = Math.floor((a[0] + b[0] + c[0]) / 3 / CELL), cz = Math.floor((a[2] + b[2] + c[2]) / 3 / CELL);
      const gk = id + '_' + cx + '_' + cz;
      let g = groups.get(gk);
      if (!g) groups.set(gk, g = { mat, cx, cz, pos: [], nor: [], uv: [], idx: [], map: new Map() });
      vi.forEach((i, k) => {
        const nn = N ? X(N, i * 3, [], 0) : [0, 1, 0], uv = U ? [U[i * 2], U[i * 2 + 1]] : [0, 0];
        const vk = kp[k] + '/' + nn.map(v => Math.round(v * 8)) + '/' + uv.map(v => Math.round(v * 512));
        let o = g.map.get(vk);
        if (o === undefined) { o = g.pos.length / 3; g.map.set(vk, o); g.pos.push(...pos[k]); g.nor.push(...nn); g.uv.push(...uv); }
        g.idx.push(o);
      });
    }
  }
}
const nodes = new Map();
for (const g of groups.values()) {
  const k = g.cx + '_' + g.cz;
  if (!nodes.has(k)) { const m = out.createMesh('cell_' + k); nodes.set(k, m); scene.addChild(out.createNode('cell_' + k).setMesh(m)); }
  const acc = (type, arr) => out.createAccessor().setType(type).setArray(arr).setBuffer(buffer);
  const nv = g.pos.length / 3; triOut += g.idx.length / 3; vOut += nv;
  const prim = out.createPrimitive();
  if (NORMALS) prim.setAttribute('NORMAL', acc('VEC3', new Float32Array(g.nor)));
  nodes.get(k).addPrimitive(prim.setMaterial(g.mat)
    .setAttribute('POSITION', acc('VEC3', new Float32Array(g.pos)))
    .setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(g.uv))).setIndices(acc('SCALAR', nv > 65535 ? new Uint32Array(g.idx) : new Uint16Array(g.idx))));
}
await Promise.all(encoding);
out.createExtension(EXTTextureWebP).setRequired(true);
out.createExtension(KHRDracoMeshCompression).setRequired(true).setEncoderOptions({
  method: KHRDracoMeshCompression.EncoderMethod.EDGEBREAKER, encodeSpeed: 0, decodeSpeed: 4, quantizationVolume: 'scene',
  quantizationBits: { POSITION: 16, NORMAL: 6, TEX_COORD: 11 },
});
await io.write(dst, out);
const mb = f => (statSync(f).size / 1e6).toFixed(1) + ' MB';
console.table({ file: { before: mb(src), after: mb(dst) }, triangles: { before: triIn, after: triOut }, vertices: { before: vIn, after: vOut },
  drawCalls: { before: primIn, after: groups.size }, textures: { before: input.getRoot().listTextures().length, after: texIn } });
console.log({ degenerate, duplicate, cells: nodes.size });
