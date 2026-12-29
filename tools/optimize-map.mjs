#!/usr/bin/env node
/**
 * optimize-map.mjs  <in.glb> <out.glb> [--cell 60] [--dump dir] [--props props.json] [--windows windows.json]
 *
 * Turns one giant mesh with thousands of materials into something a phone can draw:
 *   1. bakes transforms, drops degenerate triangles, discards normals (the game flat-shades)
 *   2. de-duplicates textures by pixel content and packs them into <=1024px WebP sheets
 *      ("sheet_<tile>_<n>"); world.js slices these into WebGL2 texture arrays at load
 *   3. splits geometry into square cells, one primitive per (tile size, alpha mode)
 *   4. welds, then Draco-compresses
 *   5. with --props (made by find-props.py from a --dump), street furniture leaves the city mesh: one copy of each
 *      object ("prop_<n>") and a list of where they stand, so the game can knock them over
 *   6. with --windows (tools/windows.json), notes where each facade texture has windows, so they can light up at night
 * The output is only understood by world.js (texture index lives in the _LAYER attribute).
 */
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRDracoMeshCompression, EXTTextureWebP } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import sharp from 'sharp';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf('--' + n); return i < 0 ? d : args[i + 1]; };
const [inPath, outPath] = args;
if (!inPath || !outPath) { console.error('usage: optimize-map.mjs in.glb out.glb [--cell 60] [--dump dir]'); process.exit(1); }
const CELL = +opt('cell', 60), DUMP = opt('dump', null), WIN = opt('windows', null) && JSON.parse(fs.readFileSync(opt('windows'))), PROPS = opt('props', null) && JSON.parse(fs.readFileSync(opt('props'))), SHEET = 1024;

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.decoder': await draco3d.createDecoderModule(),
  'draco3d.encoder': await draco3d.createEncoderModule(),
});
const src = await io.read(inPath);
const root = src.getRoot();

// ---------------------------------------------------------------- textures
const TILES = [64, 128, 256];
const buckets = Object.fromEntries(TILES.map(s => [s, []]));
const byHash = new Map(), texInfo = new Map();
for (const t of root.listTextures()) {
  const { data, info } = await sharp(t.getImage()).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const h = info.width + 'x' + info.height + crypto.createHash('md5').update(data).digest('hex');
  let e = byHash.get(h);
  if (!e) {
    let lo = 0, mid = 0, green = 0, solid = 0; const n = info.width * info.height;
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a < 40) lo++; else if (a <= 215) mid++;
      if (a >= 40) { solid++; if (data[i + 1] > data[i] * 1.02 && data[i + 1] > data[i + 2] * 1.02) green++; }
    }
    lo /= n; mid /= n; green /= solid || 1;
    const mode = mid > .35 ? 'blend' : lo > .02 ? 'cut' : 'opaque';
    const max = Math.max(info.width, info.height);
    const size = TILES.find(s => s >= max) || 256;
    let raw = data;
    if (info.width !== size || info.height !== size)
      raw = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).resize(size, size, { fit: 'fill' }).raw().toBuffer();
    // leaves / palms / hedges: visible but you can walk and drive through them
    const foliage = mode === 'cut' && green > .55 && lo > .15 && lo < .7 && max >= 64;
    e = { size, mode, layer: buckets[size].length, foliage, raw };
    buckets[size].push(e); byHash.set(h, e);
  }
  texInfo.set(t, e);
}
console.log('textures', root.listTextures().length, '-> unique', byHash.size, TILES.map(s => `${s}px:${buckets[s].length}`).join(' '));

// Every object draws in one call, so all its textures go into the 128px cut-out bucket.
const propLayers = new Map(), propTex = e => e.size === 128 && e.mode === 'cut' ? e : propLayers.get(e);
if (PROPS) {
  const want = new Set(PROPS.types.flatMap(t => t.tris)); let id = 0;
  for (const node of root.listNodes()) for (const prim of node.getMesh()?.listPrimitives() ?? []) {
    if (prim.getMode() !== 4) continue; const m = node.getWorldMatrix(), p = prim.getAttribute('POSITION').getArray(), ix = prim.getIndices()?.getArray() ?? Uint32Array.from({ length: p.length / 3 }, (_, i) => i), e = texInfo.get(prim.getMaterial()?.getBaseColorTexture()) ?? buckets[64][0];
    for (let i = 0; i < ix.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map(k => { const j = ix[i + k] * 3, x = p[j], y = p[j + 1], z = p[j + 2]; return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]]; }), u = b.map((q, n) => q - a[n]), v = c.map((q, n) => q - a[n]);
      if (!(Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2 > 1e-6)) continue;
      if (want.has(id++) && !propTex(e)) { const raw = e.size === 128 ? e.raw : await sharp(e.raw, { raw: { width: e.size, height: e.size, channels: 4 } }).resize(128, 128, { kernel: e.size < 128 ? 'nearest' : 'lanczos3' }).raw().toBuffer(); const q = { size: 128, mode: 'cut', layer: buckets[128].length, foliage: false, raw }; buckets[128].push(q); propLayers.set(e, q); }
    }
  }
  console.log('object textures', propLayers.size);
}

// ---------------------------------------------------------------- output doc
const out = new Document();
out.createExtension(EXTTextureWebP).setRequired(true);
const buffer = out.createBuffer();
const scene = out.createScene('city');
let sheetBytes = 0, sheets = 0;
for (const s of TILES) {
  const per = SHEET / s, cap = per * per;
  for (let k = 0; k * cap < buckets[s].length; k++) {
    const part = buckets[s].slice(k * cap, (k + 1) * cap);
    const rows = Math.ceil(part.length / per), H = rows * s, buf = Buffer.alloc(SHEET * H * 4);
    part.forEach((e, i) => {
      const x = (i % per) * s, y = Math.floor(i / per) * s;
      for (let r = 0; r < s; r++) e.raw.copy(buf, ((y + r) * SHEET + x) * 4, r * s * 4, (r + 1) * s * 4);
    });
    const webp = await sharp(buf, { raw: { width: SHEET, height: H, channels: 4 } })
      .webp({ quality: 78, alphaQuality: 80, smartSubsample: true, exact: true, effort: 6 }).toBuffer();
    out.createTexture(`sheet_${s}_${k}`).setImage(webp).setMimeType('image/webp');
    sheetBytes += webp.length; sheets++;
  }
}

// ---------------------------------------------------------------- geometry
const cells = new Map(); let kept = 0, dropped = 0, verts = 0;
const min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
const getCell = (key, name) => {
  let c = cells.get(key);
  if (!c) cells.set(key, c = { name, map: new Map(), p: [], u: [], l: [], i: [] });
  return c;
};
const skip = new Set(PROPS?.skip), propOf = new Map(PROPS?.types.flatMap((t, i) => t.tris.map(q => [q, i]))), propTris = PROPS?.types.map(() => []) ?? [];
const dump = DUMP ? { pos: [], tex: [], names: root.listTextures().map(t => t.getName()) } : null;
const texIndex = new Map(root.listTextures().map((t, i) => [t, i]));
for (const node of root.listNodes()) {
  const mesh = node.getMesh(); if (!mesh) continue;
  const m = node.getWorldMatrix();
  for (const prim of mesh.listPrimitives()) {
    if (prim.getMode() !== 4) continue;
    const pa = prim.getAttribute('POSITION'), ua = prim.getAttribute('TEXCOORD_0');
    const pos = pa.getArray(), uv = ua?.getArray();
    const ix = prim.getIndices()?.getArray() ?? Uint32Array.from({ length: pa.getCount() }, (_, i) => i);
    const tex = prim.getMaterial()?.getBaseColorTexture(); const e0 = texInfo.get(tex) ?? buckets[64][0];
    for (let i = 0; i < ix.length; i += 3) {
      const v = [];
      for (let k = 0; k < 3; k++) {
        const j = ix[i + k] * 3, x = pos[j], y = pos[j + 1], z = pos[j + 2];
        v.push([m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]]);
      }
      const [a, b, c] = v, ab = b.map((q, n) => q - a[n]), ac = c.map((q, n) => q - a[n]);
      const area = Math.hypot(ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]) / 2;
      if (!(area > 1e-6)) { dropped++; continue; }
      const id = kept++, e = propOf.has(id) ? propTex(texInfo.get(tex) ?? buckets[64][0]) : e0;
      if (skip.has(id) && !propOf.has(id)) continue;
      for (const q of v) for (let n = 0; n < 3; n++) { if (q[n] < min[n]) min[n] = q[n]; if (q[n] > max[n]) max[n] = q[n]; }
      const cx = Math.floor((a[0] + b[0] + c[0]) / 3 / CELL), cz = Math.floor((a[2] + b[2] + c[2]) / 3 / CELL);
      const name = `${e.mode}_${e.size}`;
      const pi = propOf.get(id), cell = pi !== undefined ? getCell('prop_' + pi, name) : getCell(`${cx}_${cz}_${name}`, name);
      if (pi !== undefined) for (const q of v) for (let n = 0; n < 3; n++) q[n] -= PROPS.types[pi].org[n];
      let su = 0, sv = 0; const t = [0, 1, 2].map(k => uv ? [uv[ix[i + k] * 2], uv[ix[i + k] * 2 + 1]] : [0, 0]);
      su = Math.floor(Math.min(t[0][0], t[1][0], t[2][0]) / 4) * 4; sv = Math.floor(Math.min(t[0][1], t[1][1], t[2][1]) / 4) * 4;
      for (let k = 0; k < 3; k++) {
        const q = v[k], U = t[k][0] - su, V = t[k][1] - sv;
        const key = `${Math.round(q[0] * 200)},${Math.round(q[1] * 200)},${Math.round(q[2] * 200)},${Math.round(U * 512)},${Math.round(V * 512)},${e.layer}`;
        let id = cell.map.get(key);
        if (id === undefined) { id = cell.l.length; cell.map.set(key, id); cell.p.push(...q); cell.u.push(U, V); cell.l.push(e.layer); verts++; }
        cell.i.push(id);
      }
      if (dump) { dump.pos.push(...a, ...b, ...c); dump.tex.push(tex ? texIndex.get(tex) : 65535); }
    }
  }
}
const mats = new Map();
for (const [key, c] of cells) {
  let mat = mats.get(c.name);
  if (!mat) mats.set(c.name, mat = out.createMaterial(c.name).setRoughnessFactor(.9).setMetallicFactor(.05).setDoubleSided(true));
  const nm = key.startsWith('prop_') ? key : 'cell_' + key, acc = (type, arr) => out.createAccessor().setType(type).setArray(arr).setBuffer(buffer);
  const prim = out.createPrimitive().setMaterial(mat)
    .setAttribute('POSITION', acc('VEC3', new Float32Array(c.p)))
    .setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(c.u)))
    .setAttribute('_LAYER', acc('SCALAR', new Uint16Array(c.l)))
    .setIndices(acc('SCALAR', c.l.length < 65535 ? new Uint16Array(c.i) : new Uint32Array(c.i)));
  scene.addChild(out.createNode(nm).setMesh(out.createMesh(nm).addPrimitive(prim)));
}
const winOut = {}, texList = root.listTextures();                      // layer -> [first, width, step, count] across and down, or 1 for a sign that glows as a whole
for (const [k, [x, y]] of Object.entries(WIN?.windows ?? {})) { const e = texInfo.get(texList[k]), f = ([a, w, b, n]) => [a, w, n > 1 ? (b - a) / (n - 1) : WIN.size].map(v => +(v / WIN.size).toFixed(4)).concat(n); (winOut[e.size] ??= {})[e.layer] = [...f(x), ...f(y)]; }
for (const k of WIN?.signs ?? []) { const e = texInfo.get(texList[k]); (winOut[e.size] ??= {})[e.layer] = 1; }
scene.setExtras({
  ...(WIN && { windows: winOut }),
  ...(PROPS && { props: { types: PROPS.types.map(({ tris, org, ...t }) => t), items: PROPS.items } }),
  packed: 1, cell: CELL, sheet: SHEET, bounds: { min, max },
  layers: Object.fromEntries(TILES.map(s => [s, buckets[s].length])),
  noCollide: Object.fromEntries(TILES.map(s => [s, buckets[s].flatMap((e, i) => e.foliage ? [i] : [])])),
});
out.createExtension(KHRDracoMeshCompression).setRequired(true).setEncoderOptions({
  method: KHRDracoMeshCompression.EncoderMethod.EDGEBREAKER, encodeSpeed: 1, decodeSpeed: 5,
  quantizationBits: { POSITION: 14, TEX_COORD: 12, GENERIC: 12 }, quantizationVolume: 'mesh',
});
await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.decoder': await draco3d.createDecoderModule(), 'draco3d.encoder': await draco3d.createEncoderModule(),
}).write(outPath, out);

if (dump) {
  fs.mkdirSync(DUMP, { recursive: true });
  fs.writeFileSync(path.join(DUMP, 'pos.f32'), Buffer.from(new Float32Array(dump.pos).buffer));
  fs.writeFileSync(path.join(DUMP, 'tex.u16'), Buffer.from(new Uint16Array(dump.tex).buffer));
  fs.writeFileSync(path.join(DUMP, 'names.json'), JSON.stringify(dump.names));
}
const mb = b => (b / 1048576).toFixed(2) + ' MB';
console.log({ trianglesKept: kept, dropped, verts, cells: cells.size, sheets, sheetBytes: mb(sheetBytes), min, max });
console.log('in ', mb(fs.statSync(inPath).size), '\nout', mb(fs.statSync(outPath).size));
