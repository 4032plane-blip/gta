// world.js - loads, optimises, draws and collides with the city map.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { CFG } from './config.js';
import { CollisionPrim, CollisionWorld } from './collision.js';
import { NavGraph } from './navgraph.js';
import { buildOriginalCity } from './testcity.js';
import { lampLit } from './lights.js';

// ============================================================ CALIBRATION
// Coordinates marked [glb] are in the GLB's own units (x east, z south) and are multiplied by SCALE at runtime.
export const WORLD = {
  GLB_URL: 'assets/city.glb',
  NAV_URL: 'assets/nav.json',           // roads, pavements, rails, water mask: tools/build-nav.py
  RADAR_URL: 'assets/radar.png', RADAR_META: 'assets/radar.json',
  SCALE: 2.4,                           // GLB units -> metres (a two-lane street comes out ~17 m wide)
  SEA_LEVEL: null,                      // [glb] water height; null = use the value baked into nav.json
  DROWN_DEPTH: 1.1,                     // metres below the surface at which you are dead
  SPAWN: { x: 432, z: -335 },           // [glb] snapped to the nearest pavement
  CELL: 60,                             // [glb] chunk size used when an unpacked GLB has to be split at runtime
  MAX_TEXTURE: 512,                     // unpacked GLBs: anything larger is downscaled through a canvas
  LIGHT_CYCLE: 24,
  ZONES: [                              // [glb] rectangles, first match wins; islands last
    { name: 'Coldwater Docks', x0: 590, x1: 800, z0: -520, z1: -200 }, { name: 'Lanternside', x0: 310, x1: 440, z0: -560, z1: -330 },
    { name: 'Saltbox Heights', x0: 440, x1: 640, z0: -860, z1: -560 }, { name: 'Brickyard', x0: 440, x1: 640, z0: -400, z1: -230 },
    { name: 'Oval Park', x0: -235, x1: -40, z0: -880, z1: -660 }, { name: 'Commonside', x0: -120, x1: -20, z0: -540, z1: -340 },
    { name: 'Exchange Point', x0: -230, x1: 200, z0: -330, z1: 90 }, { name: 'Halfbuilt', x0: 30, x1: 140, z0: -800, z1: -600 },
    { name: 'Verity Airfield', x0: -930, x1: -440, z0: -620, z1: -120 }, { name: 'Millrace', x0: -780, x1: -500, z0: -930, z1: -680 },
    { name: 'Larkspur Ridge', x0: -610, x1: -200, z0: -1100, z1: -900 }, { name: 'Stackhouse', x0: -500, x1: -290, z0: -900, z1: -650 },
    { name: 'Eastgate', island: true, x0: 260, x1: 900, z0: -950, z1: 50 }, { name: 'Meridian Island', island: true, x0: -260, x1: 260, z0: -960, z1: 80 },
    { name: 'Highvale', island: true, x0: -1000, x1: -180, z0: -1430, z1: -100 },
  ],
  RUNWAY: { x: -892, z: -316.500, yaw: Math.PI / 2 },                          // [glb] where the plane waits, facing down the runway
  RESPRAY: [{ x: 372, z: -480 }, { x: 122, z: -690 }, { x: -640, z: -745 }],      // [glb] Quick Coat garages
  // [glb] boxes [x0,y0,z0,x1,y1,z1]; triangles that lie wholly inside are dropped. The 'closed to traffic' barricade on the eastern bridge and the airfield's gate boom.
  REMOVE: [[419.3, -5.84, -346.3, 420.15, -3.2, -325.3], [-606.95, -7.3, -600.4, -605.75, -6.85, -594]],
  // [glb] Section of deck between the towers of the western bridge that lifts for ships.
  LIFT_BRIDGE: { x0: -269.6, x1: -221.7, z0: -512, z1: -467, y0: 6.2, y1: 43, rise: 13, period: 150, open: 30, warn: 7 },
};

const V = new THREE.Vector3();
const asset = p => new URL('../' + p, import.meta.url).href;
const tick = () => new Promise(r => setTimeout(r));

export class World {
  constructor(renderer, scene) {
    this.renderer = renderer; this.scene = scene; this.group = new THREE.Group(); this.group.matrixAutoUpdate = false; scene.add(this.group);
    this.chunks = []; this.col = new CollisionWorld(WORLD.CELL * WORLD.SCALE, CFG.LOW ? 90 : 200);
    this.S = WORLD.SCALE; this.time = 0; this.clock = 9 * 60; this.day = 1; this.stats = { tris: 0, verts: 0, chunks: 0 };
    this.uniforms = { uTime: { value: 0 }, uNight: { value: 0 }, uAwake: { value: 0 } }; this._g = {}; this._cullT = 0; this.mats = new Map();
  }

  // ---------------------------------------------------------- LOADING
  async load(onProgress = () => {}, { original = false } = {}) {
    let gltf = null, nav = null;
    if (!original) try {
      onProgress(0, 'Fetching street plans');
      nav = await fetch(asset(WORLD.NAV_URL)).then(r => { if (!r.ok) throw new Error('nav ' + r.status); return r.json(); });
      gltf = await this.loadGLB(asset(WORLD.GLB_URL), f => onProgress(f * .55, 'Shipping the city in'));
    } catch (e) { console.warn('Map not available, using the built-in test district:', e); gltf = null; }
    if (!gltf) {
      this.S = 1; const c = buildOriginalCity(THREE); nav = c.nav; this.isOriginal = true; this.radar = c.radar;
      onProgress(.6, 'Pouring concrete');
      for (const m of c.meshes) this.ingestMesh(m.geometry, lampLit(m.material), new THREE.Matrix4());
    } else {
      const ex = gltf.scene.userData;
      if (ex.packed) await this.ingestPacked(gltf, ex, f => onProgress(.55 + f * .43, f < .4 ? 'Hanging the signs' : 'Laying the streets'));
      else await this.ingestGeneric(gltf, f => onProgress(.55 + f * .43, 'Laying the streets'));
      this.radar = { url: asset(WORLD.RADAR_URL), ...(await fetch(asset(WORLD.RADAR_META)).then(r => r.json())) };
      this.draco?.dispose(); this.ktx2?.dispose();
    }
    const S = this.S; this.nav = new NavGraph(nav, S); this.navRaw = nav;
    this.seaY = (WORLD.SEA_LEVEL ?? nav.sea) * S; this.setupWater(nav.water);
    this.rails = Object.fromEntries(Object.entries(nav.rails || {}).map(([k, a]) => [k, a.map(p => new THREE.Vector3(...p).multiplyScalar(S))]));
    this.setupSky(); if (!this.isOriginal) this.setupBridge();
    onProgress(1, 'Doors open');
    return this;
  }

  loadGLB(url, onFrac) {
    const m = new THREE.LoadingManager();
    this.draco = new DRACOLoader(m).setDecoderPath(new URL('../vendor/three/addons/libs/draco/', import.meta.url).href); this.draco.setWorkerLimit(CFG.LOW ? 2 : 4);
    this.ktx2 = new KTX2Loader(m).setTranscoderPath(new URL('../vendor/three/addons/libs/basis/', import.meta.url).href).detectSupport(this.renderer);
    // Plain PNG/JPG/WebP images inside the file go through GLTFLoader's own TextureLoader path, so uncompressed GLBs work too.
    const loader = new GLTFLoader(m).setDRACOLoader(this.draco).setKTX2Loader(this.ktx2);
    return new Promise((ok, no) => loader.load(url, ok, e => onFrac(Math.min(1, e.loaded / (e.total || 13.3e6))), no));
  }

  /** Files written by tools/optimize-map.mjs: texture sheets become WebGL2 texture arrays, one draw call per cell and bucket. */
  async ingestPacked(gltf, ex, onFrac) {
    const images = gltf.parser.json.images, names = images.map(t => t.name ?? ''), arrays = {}, sizes = Object.keys(ex.layers).map(Number);
    let done = 0;
    for (const size of sizes) {
      const n = ex.layers[size]; if (!n) continue;
      const out = CFG.TEX_HALF && size > 64 ? size / 2 : size, data = new Uint8Array(out * out * 4 * n), per = ex.sheet / size;
      const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
      for (let k = 0; k * per * per < n; k++) {
        const def = images[names.indexOf(`sheet_${size}_${k}`)], img = await decodeImage(await gltf.parser.getDependency('bufferView', def.bufferView), def.mimeType), f = out / size;
        cv.width = img.width * f; cv.height = img.height * f; cx.drawImage(img, 0, 0, cv.width, cv.height);
        for (let i = 0; i < per * per && k * per * per + i < n; i++) {
          const px = cx.getImageData((i % per) * out, Math.floor(i / per) * out, out, out).data; defringe(px); data.set(px, (k * per * per + i) * out * out * 4);
        }
        URL.revokeObjectURL(img.src); img.src = ''; onFrac(.4 * ++done / names.length); await tick();
      }
      cv.width = cv.height = 0;
      const t = new THREE.DataArrayTexture(data, out, out, n);
      t.format = THREE.RGBAFormat; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = CFG.LOW ? 2 : 4;
      t.onUpdate = () => { t.image.data = null; t.onUpdate = null; };               // the GPU has it: drop tens of MB of CPU copy
      t.needsUpdate = true; this.renderer.initTexture(t); arrays[size] = t; t.userData = { windows: windowTable(ex.windows?.[size], n) }; await tick();
    }
    const meshes = []; gltf.scene.updateMatrixWorld(true); gltf.scene.traverse(o => o.isMesh && meshes.push(o));
    let last = performance.now();
    for (let i = 0; i < meshes.length; i++) {
      const o = meshes[i], [mode, size] = o.material.name.split('_'), skip = new Set(ex.noCollide[size]);
      if (ex.props && o.name.startsWith('prop_')) { this.addPropType(ex.props, +o.name.slice(5), o, this.arrayMaterial(mode, +size, arrays[size])); continue; }
      this.addChunk(o.geometry, this.arrayMaterial(mode, +size, arrays[size]), o.matrixWorld, skip, mode);
      o.geometry.dispose(); o.geometry = null;
      if (performance.now() - last > 24) { onFrac(.4 + .6 * i / meshes.length); await tick(); last = performance.now(); }
    }
  }

  /** Street furniture lifted out of the city by tools/find-props.py: one model per type, drawn and knocked over by props.js. */
  addPropType(P, i, o, material) {
    const S = this.S, a = o.geometry.attributes, n = a.position.count, p = new Float32Array(n * 3), l = new Float32Array(n), g = new THREE.BufferGeometry(); this.furniture ||= { types: P.types, items: P.items.filter(q => !WORLD.REMOVE.some(b => q[1] > b[0] && q[1] < b[3] && q[2] > b[1] && q[2] < b[4] && q[3] > b[2] && q[3] < b[5])), material };
    for (let k = 0; k < n; k++) { V.fromBufferAttribute(a.position, k).applyMatrix4(o.matrixWorld).multiplyScalar(S).toArray(p, k * 3); l[k] = a._layer.getX(k); }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aLayer', new THREE.BufferAttribute(l, 1)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(a.uv.array), 2)); g.setIndex(new THREE.BufferAttribute(o.geometry.index.array.slice(), 1)); P.types[i].geo = g; o.geometry.dispose(); o.geometry = null;
  }

  /** Any other GLB: PBR -> Lambert, nearest filtering, texture downscale, then split into cells per material. */
  async ingestGeneric(gltf, onFrac) {
    const meshes = []; gltf.scene.updateMatrixWorld(true); gltf.scene.traverse(o => o.isMesh && meshes.push(o));
    for (let i = 0; i < meshes.length; i++) {
      const o = meshes[i], groups = Array.isArray(o.material) ? o.geometry.groups : [null];
      for (const g of groups) this.ingestMesh(o.geometry, this.convertMaterial(g ? o.material[g.materialIndex] : o.material), o.matrixWorld, g);
      o.geometry.dispose(); if (i % 8 === 0) { onFrac(i / meshes.length); await tick(); }
    }
  }
  convertMaterial(m) {
    if (this.mats.has(m.uuid)) return this.mats.get(m.uuid);
    if (m.map) { const t = m.map; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = !t.isCompressedTexture; t.anisotropy = 2; if (!t.isCompressedTexture) shrinkTexture(t, WORLD.MAX_TEXTURE); t.needsUpdate = true; }
    const n = new THREE.MeshLambertMaterial({ map: m.map || null, color: m.color || 0xffffff, vertexColors: !!m.vertexColors, flatShading: true, side: m.side, transparent: m.transparent, opacity: m.opacity, alphaTest: m.alphaTest || (m.transparent ? 0 : 0), depthWrite: !m.transparent });
    for (const k of ['normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) m[k]?.dispose?.();
    m.dispose(); this.mats.set(m.uuid, lampLit(n)); return n;
  }
  ingestMesh(geo, material, matrix, group = null) {
    const pos = geo.attributes.position, uv = geo.attributes.uv, col = geo.attributes.color, ix = geo.index, count = group ? group.count : ix ? ix.count : pos.count, st = group ? group.start : 0, C = WORLD.CELL * WORLD.SCALE, cells = new Map();
    const M = matrix.clone().premultiply(new THREE.Matrix4().makeScale(this.S, this.S, this.S)), P = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) V.fromBufferAttribute(pos, i).applyMatrix4(M).toArray(P, i * 3);
    for (let i = st; i < st + count; i += 3) {
      const a = ix ? ix.getX(i) : i, b = ix ? ix.getX(i + 1) : i + 1, c = ix ? ix.getX(i + 2) : i + 2;
      const k = Math.floor((P[a * 3] + P[b * 3] + P[c * 3]) / 3 / C) + '_' + Math.floor((P[a * 3 + 2] + P[b * 3 + 2] + P[c * 3 + 2]) / 3 / C); let e = cells.get(k); if (!e) cells.set(k, e = []); e.push(a, b, c);
    }
    for (const list of cells.values()) {
      const re = new Map(), p = [], u = [], cl = [], idx = list.map(v => { let n = re.get(v); if (n === undefined) { n = re.size; re.set(v, n); p.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); if (uv) u.push(uv.getX(v), uv.getY(v)); if (col) cl.push(col.getX(v), col.getY(v), col.getZ(v)); } return n; });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); if (col) g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); g.setIndex(idx);
      this.addChunk(g, material, new THREE.Matrix4().makeScale(1 / this.S, 1 / this.S, 1 / this.S), null, material.transparent ? 'blend' : 'opaque');
    }
  }

  /** Quantises one cell to 16-bit positions, sorts big triangles first (free LOD) and registers its collision. */
  addChunk(geo, material, matrix, skip, mode) {
    const S = this.S, src = geo.attributes.position, lay = geo.attributes._layer, uv = geo.attributes.uv, n = src.count, e = matrix.elements, W = new Float32Array(n * 3);
    let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
    for (let i = 0; i < n; i++) {
      const a = src.getX(i), b = src.getY(i), c = src.getZ(i), x = (e[0] * a + e[4] * b + e[8] * c + e[12]) * S, y = (e[1] * a + e[5] * b + e[9] * c + e[13]) * S, z = (e[2] * a + e[6] * b + e[10] * c + e[14]) * S;
      W[i * 3] = x; W[i * 3 + 1] = y; W[i * 3 + 2] = z; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    const ox = (x0 + x1) / 2, oy = (y0 + y1) / 2, oz = (z0 + z1) / 2, q = Math.max(x1 - x0, y1 - y0, z1 - z0, .01) / 2 / 32760;
    const buf = new Int16Array(n * 4);
    for (let i = 0; i < n; i++) { buf[i * 4] = Math.round((W[i * 3] - ox) / q); buf[i * 4 + 1] = Math.round((W[i * 3 + 1] - oy) / q); buf[i * 4 + 2] = Math.round((W[i * 3 + 2] - oz) / q); buf[i * 4 + 3] = lay ? lay.getX(i) : 0; }
    // LOD: triangles larger than ~4 m^2 first; far cells draw only that prefix
    let ix = geo.index.array; const cut = this.isOriginal ? [] : WORLD.REMOVE.filter(b => b[0] * S < x1 && b[3] * S > x0 && b[2] * S < z1 && b[5] * S > z0);
    if (cut.length) ix = ix.filter((_, i) => { const t = i - i % 3; return !cut.some(b => [0, 1, 2].every(k => { const v = ix[t + k] * 3; return W[v] > b[0] * S && W[v] < b[3] * S && W[v + 1] > b[1] * S && W[v + 1] < b[4] * S && W[v + 2] > b[2] * S && W[v + 2] < b[5] * S; })); });
    const nt = ix.length / 3, out = n > 65535 ? new Uint32Array(ix.length) : new Uint16Array(ix.length); let head = 0, tail = ix.length;
    for (let t = 0; t < nt; t++) {
      const a = ix[t * 3] * 3, b = ix[t * 3 + 1] * 3, c = ix[t * 3 + 2] * 3, ux = W[b] - W[a], uy = W[b + 1] - W[a + 1], uz = W[b + 2] - W[a + 2], vx = W[c] - W[a], vy = W[c + 1] - W[a + 1], vz = W[c + 2] - W[a + 2];
      const ar = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2; let o; if (ar > 4) { o = head; head += 3; } else o = tail -= 3; out[o] = ix[t * 3]; out[o + 1] = ix[t * 3 + 1]; out[o + 2] = ix[t * 3 + 2];
    }
    const g = new THREE.BufferGeometry(), ib = new THREE.InterleavedBuffer(buf, 4);
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(ib, 3, 0)); if (lay) g.setAttribute('aLayer', new THREE.InterleavedBufferAttribute(ib, 1, 3));
    if (uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv.array), 2)); if (geo.attributes.color) g.setAttribute('color', geo.attributes.color);
    if (uv) g.attributes.uv.onUpload(dropArray); g.setIndex(new THREE.BufferAttribute(out, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2 / q);
    const mesh = new THREE.Mesh(g, material); mesh.position.set(ox, oy, oz); mesh.scale.setScalar(q); mesh.updateMatrix(); mesh.matrixAutoUpdate = false; mesh.matrixWorldAutoUpdate = false; mesh.matrixWorld.copy(mesh.matrix);
    mesh.renderOrder = mode === 'blend' ? 2 : mode === 'cut' ? 1 : 0; this.group.add(mesh);
    this.chunks.push({ mesh, x: ox, y: oy, z: oz, r: Math.hypot(x1 - x0, z1 - z0) / 2, big: head, all: ix.length, tall: y1 - y0 });
    const prim = new CollisionPrim([x0, y0, z0, x1, y1, z1], () => {
      const o = new Float32Array(out.length * 3); let w = 0;
      for (let i = 0; i < out.length; i += 3) { if (skip?.size && skip.has(buf[out[i] * 4 + 3])) continue; for (let k = 0; k < 3; k++) { const v = out[i + k] * 4; o[w++] = buf[v] * q + ox; o[w++] = buf[v + 1] * q + oy; o[w++] = buf[v + 2] * q + oz; } }
      return o.subarray(0, w);
    });
    prim.mesh = mesh; this.col.add(prim); this.stats.tris += nt; this.stats.verts += n; this.stats.chunks++;
  }

  arrayMaterial(mode, size, tex) {
    const key = mode + size; if (this.mats.has(key)) return this.mats.get(key);
    const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, flatShading: true, transparent: mode === 'blend', depthWrite: mode !== 'blend', polygonOffset: mode === 'blend', polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const night = this.uniforms.uNight;
    m.onBeforeCompile = s => {
      s.uniforms.tCity = { value: tex }; s.uniforms.uNight = night; s.uniforms.uAwake = this.uniforms.uAwake; s.uniforms.tWin = { value: tex.userData.windows };
      s.vertexShader = 'attribute float aLayer; varying vec2 vCuv; flat varying float vLayer; flat varying float vProp;\n' + s.vertexShader.replace('#include <uv_vertex>', 'vCuv = uv; vLayer = aLayer;\n#ifdef USE_INSTANCING\n vProp = 1.;\n#else\n vProp = 0.;\n#endif\n');
      s.fragmentShader = 'uniform sampler2DArray tCity; uniform sampler2D tWin; uniform float uNight, uAwake; varying vec2 vCuv; flat varying float vLayer; flat varying float vProp;\n' + WINDOWS + s.fragmentShader.replace('#include <map_fragment>',
        `vec4 tx = texture(tCity, vec3(vCuv, vLayer)); ${mode === 'cut' ? 'if (tx.a < .42) discard; tx.a = 1.;' : ''} diffuseColor *= tx;
         totalEmissiveRadiance += windowGlow(tx.rgb, vCuv, fwidth(vCuv));`);
    };
    m.customProgramCacheKey = () => 'city' + mode; this.mats.set(key, lampLit(m)); return m;
  }

  // ---------------------------------------------------------- QUERIES
  groundAt(x, y, z, up = 1.2, down = 60, out = this._g) { return this.col.ground(x, y, z, up, down, out); }
  ray(o, d, max, out) { return this.col.ray(o.x, o.y, o.z, d.x, d.y, d.z, max, out); }
  clear(ax, ay, az, bx, by, bz) { const dx = bx - ax, dy = by - ay, dz = bz - az, l = Math.hypot(dx, dy, dz); return l < .1 || this.col.ray(ax, ay, az, dx / l, dy / l, dz / l, l - .05, null) >= l - .06; }
  isSea(x, z) { const w = this.water; if (!w) return false; const i = Math.floor((x / this.S - w.x0) / w.cell), j = Math.floor((z / this.S - w.z0) / w.cell); if (i < 0 || j < 0 || i >= w.w || j >= w.h) return true; const n = j * w.w + i; return (w.bytes[n >> 3] >> (7 - (n & 7))) & 1; }
  drowning(p) { return p.y < this.seaY - WORLD.DROWN_DEPTH && this.isSea(p.x, p.z) && !this.groundAt(p.x, p.y + .5, p.z, .6, 1); }
  zoneAt(x, z) { x /= this.S; z /= this.S; if (this.isOriginal) return 'Test District'; const i = z => x >= z.x0 && x <= z.x1; for (const q of WORLD.ZONES) if (i(q) && z >= q.z0 && z <= q.z1) return q.name; return 'Verity Sound'; }
  islandAt(x) { x /= this.S; return x > 260 ? 'Eastgate' : x > -250 ? 'Meridian Island' : 'Highvale'; }
  /** Snap a [glb] point to the pavement beside the nearest street (or its centre line with side = 0). */
  streetPoint(gx, gz, side = 1) { return this.snap(gx * (this.isOriginal ? 1 : this.S), gz * (this.isOriginal ? 1 : this.S), side); }
  snap(x, z, side = 1) {
    const n = this.nav.nearest(x, z), w = side ? n.w / 2 + 2.4 : 0; let s = (x - n.x) * -n.dz + (z - n.z) * n.dx >= 0 ? 1 : -1; const e = this.nav.edges[n.edge]; if (side && !(e.walk & (s > 0 ? 1 : 2)) && e.walk) s = -s;
    const p = new THREE.Vector3(n.x - n.dz * w * s, n.y, n.z + n.dx * w * s); const g = this.groundAt(p.x, p.y, p.z, 2, 4); if (g) p.y = g.y; p.heading = Math.atan2(n.dx, n.dz); p.side = s; p.road = n; return p;
  }

  // ---------------------------------------------------------- WATER, SKY, CLOCK
  setupWater(w) {
    if (w) { const s = atob(w.bits); this.water = { ...w, bytes: Uint8Array.from(s, c => c.charCodeAt(0)) }; }
    const p = [], idx = [], S = this.S, quad = (x0, z0, x1, z1) => { const b = p.length / 3; p.push(x0, 0, z0, x1, 0, z0, x1, 0, z1, x0, 0, z1); idx.push(b, b + 2, b + 1, b, b + 3, b + 2); };
    if (this.water) {                    // one quad per run of sea cells: no water inside tunnels or basements
      const c = w.cell * S, X = w.x0 * S, Z = w.z0 * S, far = 4000, xe = X + w.w * c, ze = Z + w.h * c;
      const bit = (i, j) => { const n = j * w.w + i; return (this.water.bytes[n >> 3] >> (7 - (n & 7))) & 1; };
      let open = new Map();
      for (let j = 0; j <= w.h; j++) { const now = new Map(); if (j < w.h) for (let i = 0; i < w.w; i++) if (bit(i, j)) { const s = i; while (i + 1 < w.w && bit(i + 1, j)) i++; const k = s + ',' + i; now.set(k, open.get(k) ?? j); }
        for (const [k, j0] of open) if (!now.has(k)) { const [a, b] = k.split(',').map(Number); quad(X + (a - .5) * c, Z + (j0 - .02) * c, X + (b + 1.5) * c, Z + (j + .02) * c); } open = now; }
      quad(X - far, Z - far, xe + far, Z); quad(X - far, ze, xe + far, ze + far); quad(X - far, Z, X, ze); quad(xe, Z, xe + far, ze);
    } else quad(-3000, -3000, 3000, 3000);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(idx);
    const m = this.waterMat = new THREE.MeshBasicMaterial({ color: 0x2b5566, fog: true });
    m.onBeforeCompile = s => {
      s.uniforms.uTime = this.uniforms.uTime; s.vertexShader = 'varying vec2 vW;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vW = position.xz;');
      s.fragmentShader = 'uniform float uTime; varying vec2 vW;\n' + s.fragmentShader.replace('#include <color_fragment>', `
        vec2 q = vW * .11; q += .6 * vec2(sin(vW.y * .05 + uTime * .3), cos(vW.x * .06 - uTime * .25));
        float a = sin(q.x + uTime * .6) * sin(q.y * .9 - uTime * .5), b = sin(q.x * 3.3 + q.y * 1.9 - uTime * 1.1) * sin(q.y * 4.1 - q.x * 1.4 + uTime);
        float c = sin(q.x * 9.7 - q.y * 6.1 + uTime * 1.7) * sin(q.y * 11.3 + q.x * 5.3 - uTime * 1.9), w = a * .4 + b * .35 + c * .25; float far = clamp(1. - vFogDepth / 260., 0., 1.);
        diffuseColor.rgb *= 1. + .28 * w * (.3 + .7 * far); diffuseColor.rgb += vec3(.10,.13,.13) * smoothstep(.38, .75, w) * far;`);
    };
    this.waterMesh = new THREE.Mesh(g, m); this.waterMesh.position.y = this.seaY; this.waterMesh.frustumCulled = false; this.scene.add(this.waterMesh);
  }
  setupSky() {
    this.sun = new THREE.DirectionalLight(0xffffff, 2); this.hemi = new THREE.HemisphereLight(0xffffff, 0x554433, 1.4); this.scene.add(this.sun, this.sun.target, this.hemi);
    this.scene.fog = new THREE.Fog(0x8899aa, CFG.VIEW_DIST * .35, CFG.VIEW_DIST * .97);
    this.skyU = { top: { value: new THREE.Color() }, bot: { value: new THREE.Color() }, sun: { value: new THREE.Vector3() }, night: this.uniforms.uNight };
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(100, 24, 12), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: this.skyU,
      vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.); gl_Position = p.xyww; }',
      fragmentShader: `varying vec3 d; uniform vec3 top, bot, sun; uniform float night;
        float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719))) * 43758.5453); }
        void main(){ vec3 v = normalize(d); vec3 c = mix(bot, top, smoothstep(0., .55, v.y)); float s = max(dot(v, sun), 0.);
          c += vec3(1.,.75,.45) * (pow(s, 350.) * 1.5 + pow(s, 12.) * .18) * (1. - night);
          c += vec3(.8) * step(.9975, h(floor(v * 90.))) * night * smoothstep(.05, .4, v.y); gl_FragColor = vec4(c, 1.);
          #include <colorspace_fragment>
        }` }));
    this.sky.frustumCulled = false; this.sky.renderOrder = -10; this.scene.add(this.sky); this.applyTime();
  }
  applyTime() {
    const h = this.clock / 60, a = (h - 6) / 12 * Math.PI, up = Math.sin(a), day = THREE.MathUtils.smoothstep(up, -.12, .3), dusk = Math.max(0, 1 - Math.abs(up) / .32) * (up > -.3 ? 1 : 0), n = 1 - day;
    const top = this.skyU.top.value.setRGB(.015, .025, .07).lerp(C1.setRGB(.13, .27, .48), day), bot = this.skyU.bot.value.setRGB(.05, .055, .1).lerp(C1.setRGB(.5, .56, .6), day).lerp(C1.setRGB(.75, .36, .2), dusk * .6);
    top.lerp(C1.setRGB(.25, .15, .28), dusk * .4); this.scene.fog.color.copy(bot); this.uniforms.uNight.value = n; this.night = n;
    const late = h < 12 ? h + 24 : h; this.uniforms.uAwake.value = n * (.24 + .4 * (1 - THREE.MathUtils.smoothstep(late, 22.5, 25.5)) + .12 * THREE.MathUtils.smoothstep(late, 28.5, 30));      // evening: most homes lit; small hours: few
    this.skyU.sun.value.set(Math.cos(a) * .8, up, .45).normalize(); const L = up > 0 ? this.skyU.sun.value : V.set(-.4, .8, -.3).normalize(); this._sunDir = L.clone();
    this.sun.color.setRGB(1, .93 - dusk * .25, .82 - dusk * .45); if (n > .8) this.sun.color.setRGB(.5, .6, 1); this.sun.intensity = .35 + 2.3 * day; this.hemi.intensity = .75 + 1.35 * day;
    this.hemi.color.setRGB(.55, .62, .95).lerp(C1.setRGB(.9, .95, 1), day); this.hemi.groundColor.setRGB(.3, .28, .32).lerp(C1.setRGB(.52, .48, .42), day);
    this.waterMat.color.setRGB(.012, .025, .05).lerp(C1.setRGB(.055, .13, .16), day).lerp(bot, .12);
  }
  advance(minutes) { this.clock += minutes; while (this.clock >= 1440) { this.clock -= 1440; this.day++; } this.applyTime(); }
  clockText() { const m = Math.floor(this.clock); return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); }

  // ---------------------------------------------------------- LIFT BRIDGE
  /** Cuts the deck section out of the static map so it can move; the gap has no static collision while the span is up. */
  setupBridge() {
    const B = WORLD.LIFT_BRIDGE, S = this.S, b = { x0: B.x0 * S, x1: B.x1 * S, z0: B.z0 * S, z1: B.z1 * S, y0: B.y0 * S, y1: B.y1 * S }, group = new THREE.Group(); let cut = 0;
    for (const p of this.col.prims) {
      if (p.b[0] > b.x1 || p.b[3] < b.x0 || p.b[2] > b.z1 || p.b[5] < b.z0) continue;
      const m = p.mesh, g = m.geometry, ix = g.index.array, buf = g.attributes.position.data.array, q = m.scale.x, keep = [], take = [], ch = this.chunks.find(c => c.mesh === m); let big = 0;
      for (let i = 0; i < ix.length; i += 3) {
        let inside = true; for (let k = 0; k < 3 && inside; k++) { const v = ix[i + k] * 4, x = buf[v] * q + m.position.x, y = buf[v + 1] * q + m.position.y, z = buf[v + 2] * q + m.position.z; inside = x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && y > b.y0 && y < b.y1; }
        if (inside) take.push(ix[i], ix[i + 1], ix[i + 2]); else { keep.push(ix[i], ix[i + 1], ix[i + 2]); if (i < ch.big) big += 3; }
      }
      if (!take.length) continue; cut += take.length / 3;
      const g2 = new THREE.BufferGeometry(); for (const k in g.attributes) g2.setAttribute(k, g.attributes[k]); g2.setIndex(take); g2.boundingSphere = g.boundingSphere;
      const mv = new THREE.Mesh(g2, m.material); mv.position.copy(m.position); mv.scale.copy(m.scale); mv.renderOrder = m.renderOrder; group.add(mv);
      ix.fill(0); ix.set(keep); ch.big = big; ch.all = keep.length; g.setDrawRange(0, keep.length); if (p.tri) { p.free(); this.col.built--; }
    }
    if (!cut) { console.warn('lift bridge: nothing found in the configured box'); return; }
    this.scene.add(group); const mid = this.nav.nearest((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, b.y0 + 5, 80), dyn = { x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1, y: mid.y }; this.col.dynamic.push(dyn);
    this.bridge = { group, dyn, base: mid.y, t: 0, lift: 0, state: 'down', x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2, half: (b.x1 - b.x0) / 2, cut };
  }
  updateBridge(dt) {
    const b = this.bridge, B = WORLD.LIFT_BRIDGE; if (!b) return; b.t = (b.t + dt) % B.period; const s = b.t - (B.period - B.open - B.warn);
    b.state = s < 0 ? 'down' : s < B.warn ? 'warn' : 'up'; const want = b.state === 'up' && s < B.warn + B.open - 9 ? 1 : 0; b.lift += Math.max(-dt / 7, Math.min(dt / 7, want - b.lift));
    const e = b.lift * b.lift * (3 - 2 * b.lift), y = e * B.rise * this.S; b.group.position.y = y; b.dyn.y = b.base + y; b.closed = b.state !== 'down' || b.lift > .02;
  }
  /** Traffic asks this before driving on: is the lift bridge shut just ahead? */
  bridgeBlocks(x, z, dx) { const b = this.bridge; if (!b?.closed || Math.abs(z - b.z) > 45) return false; const d = (b.x - Math.sign(dx) * (b.half + 14) - x) * Math.sign(dx); return d > -4 && d < 18; }

  // ---------------------------------------------------------- PER FRAME
  update(dt, cam) {
    // from the air you see further: push the fog and the draw distance out as the camera climbs
    const high = this.isOriginal ? 1 : 1 + .8 * THREE.MathUtils.smoothstep(cam.position.y - this.seaY, 45, 130), k = this.far ?? 1; if (Math.abs(high - k) > .01) { this.far = k + (high - k) * Math.min(1, dt * 1.5); const V_ = CFG.VIEW_DIST * this.far; this.scene.fog.near = V_ * .35; this.scene.fog.far = V_ * .97; cam.far = V_ * 1.15; cam.updateProjectionMatrix(); }
    this.time += dt; this.uniforms.uTime.value = this.time; this.clock += dt * 1440 / (CFG.DAY_MINUTES * 60); if (this.clock >= 1440) { this.clock -= 1440; this.day++; }
    if ((this._skyT = (this._skyT || 0) - dt) < 0) { this._skyT = .5; this.applyTime(); }
    this.sun.target.position.copy(cam.position); this.sun.position.copy(cam.position).addScaledVector(this._sunDir, 100); this.updateBridge(dt);
    if ((this._cullT -= dt) < 0) { this._cullT = .15; this.cull(cam); }
  }
  /** Distance cull + LOD. Three.js then frustum-culls what is left, using each cell's bounding sphere. */
  cull(cam) {
    const x = cam.position.x, z = cam.position.z; let vis = 0;
    for (const c of this.chunks) {
      const d = Math.hypot(c.x - x, c.z - z) - c.r, on = d < CFG.VIEW_DIST * (this.far ?? 1); if (c.mesh.visible !== on) c.mesh.visible = on; if (!on) continue;
      const n = d > CFG.LOD_DIST ? c.big : c.all; if (!n) { c.mesh.visible = false; continue; } c.mesh.geometry.setDrawRange(0, n); vis++;
    }
    this.visible = vis;
  }
}
const C1 = new THREE.Color();
/** Two texels per texture layer: where its windows are (see tools/windows.json). Count -1 marks a sign. */
function windowTable(w, n) {
  const d = new Float32Array(n * 8); for (const k in w || {}) if (w[k] === 1) d[k * 8 + 3] = -1; else d.set(w[k], k * 8);
  const t = new THREE.DataTexture(d, 2, n, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t;
}
const WINDOWS = `
float h31(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
/** Light coming out of this pixel of a wall after dark. Each window has its own bedtime and bulb colour. */
vec3 windowGlow(vec3 tx, vec2 uv, vec2 fw) {
  if (vProp > .5) return vec3(0.); int L = int(vLayer + .5); vec4 a = texelFetch(tWin, ivec2(0, L), 0), b = texelFetch(tWin, ivec2(1, L), 0); if (a.w < -.5) return tx * .9 * uNight;
  if (a.w < .5) { float hi = max(tx.r, max(tx.g, tx.b)), sat = hi - min(tx.r, min(tx.g, tx.b)); return tx * smoothstep(.5, .95, hi) * smoothstep(.2, .6, sat) * uNight * .5; }   // neon and the like
  vec2 t = fract(uv), o = vec2(a.x, b.x), size = vec2(a.y, b.y), step_ = vec2(a.z, b.z), g = clamp(floor((t - o + (step_ - size) * .5) / step_), vec2(0.), vec2(a.w, b.w) - 1.), q = (t - o - g * step_) / size; fw = clamp(fw / size, .001, .5);
  vec2 e = smoothstep(-fw, fw, q) * (1. - smoothstep(1. - fw, 1. + fw, q)); vec3 id = vec3(mod(floor(uv), 4.) * 8. + g, vLayer); float r = h31(id + 3.), c = h31(id + 57.), s = h31(id + 91.);
  float on = smoothstep(r, r + .03, uAwake), lum = dot(tx, vec3(.3, .59, .11)); vec3 col = c > .86 ? vec3(.62, .8, 1.) : mix(vec3(1., .62, .27), vec3(1., .84, .58), c); return col * (.32 + .9 * lum) * (.45 + .6 * s) * e.x * e.y * on;
}
`;
async function decodeImage(buf, type) { const i = new Image(); i.src = URL.createObjectURL(new Blob([buf], { type })); await i.decode(); return i; }
function dropArray() { this.array = new this.array.constructor(0); }
function defringe(px) {                      // give invisible texels their neighbours' average colour, so mipmaps don't grow dark halos
  let r = 0, g = 0, b = 0, n = 0, holes = false; for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 128) { r += px[i]; g += px[i + 1]; b += px[i + 2]; n++; } else if (px[i + 3] < 20) holes = true;
  if (!holes || !n) return; r /= n; g /= n; b /= n; for (let i = 0; i < px.length; i += 4) if (px[i + 3] < 20) { px[i] = r; px[i + 1] = g; px[i + 2] = b; }
}
function shrinkTexture(t, max) {
  const im = t.image; if (!im || Math.max(im.width, im.height) <= max) return; const f = max / Math.max(im.width, im.height), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(im.width * f)); c.height = Math.max(1, Math.round(im.height * f)); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); im.close?.(); t.source = new THREE.Source(c); t.needsUpdate = true;
}
