// World module: built-in city or an external GLB, one collision / navigation / prop pipeline for both.
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/loaders/GLTFLoader.js';
import { DRACOLoader } from '../vendor/loaders/DRACOLoader.js';
import { KTX2Loader } from '../vendor/loaders/KTX2Loader.js';
import { Collider } from './collision.js';
import { buildCity, tunnel, lift, rng, P, HW, gz } from './city.js';

// ============================ CONFIGURATION ============================
/** External GLB map settings. Used when the page is opened with ?map=assets/your_map.glb (or set url here). */
export const MAP = {
  url: null,               // null = built-in city of Rustwater
  scale: 1,                // world metres per GLB unit
  rotationY: 0,            // radians
  offset: [0, 0, 0],       // applied after scale and rotation
  spawn: null,             // [x, y, z] or null = navigation node nearest the map centre
  waterY: null,            // sea level, or null = detect
  killDepth: 0.9,          // how far below sea level is instantly fatal
  maxTexture: 512,         // larger textures are downscaled on a canvas after load
  metres: 28,              // navigation lattice spacing
  headroom: 4.5,           // clearance a drivable surface needs
  zones: null,             // [{name, x0, z0, x1, z1}] or null = split into equal thirds along x
  garages: null,           // [[x, y, z], ...] or null = automatic
};
/** Every MAP key above can be overridden from a JSON file beside the GLB: my_map.glb -> my_map.json */
export const CITY = { spawn: { node: 14 }, waterY: 0, killDepth: 0.9 };
export const VIEW = { desktop: 430, mobile: 260 };
export const ZONES = ['ANVIL QUAY', 'MERIDIAN', 'HIGHMOOR'];
// =======================================================================

const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpV = new THREE.Vector3(), tmpS = new THREE.Vector3(), tmpE = new THREE.Euler(), tmpC = new THREE.Color();

export class World {
  constructor(G) { this.G = G; this.scene = G.scene; this.collider = new Collider(8); this.props = []; this.garages = []; this.nodes = []; this.edges = []; this.materials = []; this.clock = 0; this.liftAngle = 0; }

  async load(progress) {
    const q = new URLSearchParams(location.search).get('map'); const url = q || MAP.url; this.external = false;
    if (url) { try { await this.loadGLB(url, progress); this.external = true; } catch (e) { console.warn('External map failed, using built-in city:', e); this.warning = 'Map file could not be loaded. Using Rustwater instead.'; this.reset(); } }
    if (!this.external) await this.loadCity(progress);
    progress(.9, 'Charting streets'); await frame();
    if (this.external) this.calibrate();
    this.buildSky(); this.buildWater(); this.buildProps(); this.index();
    progress(1, 'Ready');
  }
  reset() { if (this.root) this.scene.remove(this.root); this.collider = new Collider(8); }

  // ------------------------------------------------------------ built-in city
  async loadCity(progress) {
    progress(.15, 'Pouring concrete'); await frame();
    const c = buildCity(); this.city = c; progress(.55, 'Raising Meridian'); await frame();
    this.root = new THREE.Group(); for (const m of c.meshes) this.root.add(m); this.scene.add(this.root);
    this.materials = Object.values(c.materials); this.nodes = c.nodes; this.edges = c.edges; this.garages = c.garages; this.bounds = c.bounds;
    this.waterY = CITY.waterY; this.killDepth = CITY.killDepth;
    this.collider.addTriangles(c.triangles); this.collider.build(); this.buildLift();
    const n = this.nodes[CITY.spawn.node]; this.spawn = new THREE.Vector3(n.x + 9, n.y + .2, n.z + 14);
    this.zones = c.isles.map((b, i) => ({ name: ZONES[i], x0: b[0] - 70, z0: b[1] - 99, x1: b[2] + 70, z1: b[3] + 99 }));
    this.trees = c.trees;
  }

  // ------------------------------------------------------------ external GLB
  async loadGLB(url, progress) {
    const cfg = this.cfg = { ...MAP };
    try { const r = await fetch(url.replace(/\.glb$/i, '.json')); if (r.ok) Object.assign(cfg, await r.json()); } catch { /* the calibration file is optional */ }
    const base = new URL('../vendor/libs/', import.meta.url).href;
    const draco = new DRACOLoader().setDecoderPath(base + 'draco/'), ktx = new KTX2Loader().setTranscoderPath(base + 'basis/').detectSupport(this.G.renderer);
    // GLTFLoader decodes PNG/JPEG/WebP itself (ImageBitmap or TextureLoader), so KTX2 stays optional.
    const loader = new GLTFLoader().setDRACOLoader(draco).setKTX2Loader(ktx);
    const gltf = await loader.loadAsync(url, e => progress(.05 + .5 * (e.total ? e.loaded / e.total : Math.min(.95, e.loaded / 2e7)), 'Loading map'));
    draco.dispose(); ktx.dispose(); progress(.6, 'Converting materials'); await frame();
    const root = this.root = gltf.scene; root.scale.setScalar(cfg.scale); root.rotation.y = cfg.rotationY; root.position.fromArray(cfg.offset); root.updateMatrixWorld(true);
    const mats = new Map(), texSeen = new Set(), stats = { meshes: 0, triangles: 0, downscaled: 0 };
    const meshes = []; root.traverse(o => { if (o.isMesh) meshes.push(o); });
    for (const o of meshes) {
      const conv = m => { if (!mats.has(m)) mats.set(m, this.retrofit(m, cfg, texSeen, stats)); return mats.get(m); };
      o.material = Array.isArray(o.material) ? o.material.map(conv) : conv(o.material);
      this.collider.addTriangles(worldTriangles(o)); stats.meshes++; stats.triangles += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3;
      o.geometry.computeBoundingSphere();
      // The GPU copy is enough once uploaded: let go of the JS-side arrays to halve RAM on iPhone.
      const free = function () { this.array = null; }; for (const k in o.geometry.attributes) { const a = o.geometry.attributes[k]; if (!a.isInterleavedBufferAttribute) a.onUpload(free); }
      o.geometry.index?.onUpload(free);
    }
    this.scene.add(root); root.traverse(o => { o.matrixAutoUpdate = false; o.matrixWorldAutoUpdate = false; });
    this.materials = [...mats.values()]; progress(.75, 'Indexing collision'); await frame();
    this.collider.build(); this.killDepth = cfg.killDepth; this.mapStats = stats; console.info('GLB map', stats);
  }
  /** PBR -> matte Lambert, crisp nearest magnification, capped texture size. */
  retrofit(m, cfg, seen, stats) {
    const t = m.map;
    if (t && !seen.has(t)) {
      seen.add(t); const im = t.image;
      if (im && !t.isCompressedTexture && Math.max(im.width, im.height) > cfg.maxTexture) {
        const k = cfg.maxTexture / Math.max(im.width, im.height), c = document.createElement('canvas'); c.width = Math.max(1, im.width * k | 0); c.height = Math.max(1, im.height * k | 0);
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); t.image = c; stats.downscaled++; im.close?.();
      }
      t.magFilter = THREE.NearestFilter; if (!t.isCompressedTexture || t.mipmaps.length > 1) t.minFilter = THREE.LinearMipmapLinearFilter;
      if (!t.isCompressedTexture) t.generateMipmaps = true; t.anisotropy = this.G.mobile ? 1 : 4; t.needsUpdate = true;
      t.onUpdate = () => { if (t.image?.close) { const { width, height } = t.image; t.image.close(); t.source.data = { width, height }; } t.onUpdate = null; };
    }
    const n = new THREE.MeshLambertMaterial({ map: t, color: m.color, side: m.side, alphaTest: m.alphaTest || (m.transparent ? .4 : 0), vertexColors: m.vertexColors, flatShading: true });
    for (const k of ['normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) m[k]?.dispose(); m.dispose(); return n;
  }
  /** Work out sea level, drivable lattice, zones, spawn and garages for a map we know nothing about. */
  calibrate() {
    const c = this.collider, cfg = this.cfg, [x0, , z0] = c.min, [x1, , z1] = c.max; this.bounds = [x0, z0, x1, z1];
    if (cfg.waterY === null) { // lowest height shared by a large horizontal area
      const bin = new Map(); let total = 0;
      for (let t = 0; t < c.count; t++) { if (Math.abs(c.N[t * 3 + 1]) < .99) continue; const i = t * 9, T = c.T, a = Math.abs((T[i + 3] - T[i]) * (T[i + 8] - T[i + 2]) - (T[i + 6] - T[i]) * (T[i + 5] - T[i + 2])) / 2, k = Math.round(T[i + 1] * 2); bin.set(k, (bin.get(k) || 0) + a); total += a; }
      const k = [...bin].filter(b => b[1] > total * .04).sort((a, b) => a[0] - b[0])[0]; this.waterY = k ? k[0] / 2 : c.min[1] - 5;
    } else this.waterY = cfg.waterY;
    const s = cfg.metres, W = Math.floor((x1 - x0) / s), H = Math.floor((z1 - z0) / s), grid = new Map();
    for (let j = 1; j < H; j++) for (let i = 1; i < W; i++) {
      const x = x0 + i * s, z = z0 + j * s, col = c.column(x, z);
      for (let k = 0; k < col.length; k++) { if (col[k] < this.waterY + .4) continue; const next = col.slice(k + 1).find(y => y > col[k] + .6); if (next === undefined || next - col[k] > cfg.headroom) { grid.set(i + ',' + j, { x, y: col[k], z, links: [], i, j }); break; } }
    }
    const clear = (a, b) => { const n = 8; let y = a.y; for (let k = 1; k <= n; k++) { const g = c.ground(a.x + (b.x - a.x) * k / n, a.z + (b.z - a.z) * k / n, y + 1.3); if (Math.abs(g - y) > 1.4) return false; y = g; } if (Math.abs(y - b.y) > 1.5) return false;
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, l = Math.hypot(dx, dy, dz); for (const o of [-1.6, 1.6]) if (c.ray(a.x - dz / l * o, a.y + 1.2, a.z + dx / l * o, dx / l, dy / l, dz / l, l)) return false; return true; };
    const E = []; for (const n of grid.values()) for (const [di, dj] of [[1, 0], [0, 1]]) { const m = grid.get((n.i + di) + ',' + (n.j + dj)); if (m && clear(n, m)) E.push([n, m]); }
    const adj = new Map(); for (const [a, b] of E) { (adj.get(a) ?? adj.set(a, []).get(a)).push(b); (adj.get(b) ?? adj.set(b, []).get(b)).push(a); }
    const seen = new Set(), keep = new Set(); for (const n of adj.keys()) { if (seen.has(n)) continue; const comp = [n]; seen.add(n); for (let k = 0; k < comp.length; k++) for (const m of adj.get(comp[k])) if (!seen.has(m)) { seen.add(m); comp.push(m); } if (comp.length >= 12) comp.forEach(q => keep.add(q)); }
    this.nodes = [...keep]; this.nodes.forEach((n, i) => n.id = i); this.edges = E.filter(e => keep.has(e[0])).map(([a, b]) => { a.links.push(b.id); b.links.push(a.id); return { a, b, kind: 'open' }; });
    if (!this.nodes.length) throw new Error('No drivable surface found: check MAP.scale and MAP.waterY');
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, near = this.nodes.reduce((a, n) => Math.hypot(n.x - cx, n.z - cz) < Math.hypot(a.x - cx, a.z - cz) ? n : a);
    this.spawn = new THREE.Vector3(...(cfg.spawn ?? [near.x, near.y + .3, near.z]));
    this.zones = cfg.zones ?? ZONES.map((name, i) => ({ name, x0: x0 + (x1 - x0) * i / 3, x1: x0 + (x1 - x0) * (i + 1) / 3, z0, z1 }));
    this.garages = (cfg.garages ?? [.2, .5, .8].map(f => this.nodes[Math.floor(this.nodes.length * f)])).map(g => Array.isArray(g) ? { x: g[0], y: g[1], z: g[2], r: 5 } : { x: g.x, y: g.y, z: g.z, r: 5 });
    this.trees = []; console.info(`Calibrated: sea ${this.waterY}, ${this.nodes.length} nodes, ${this.edges.length} edges`);
  }

  // ------------------------------------------------------------ lift bridge
  buildLift() {
    const { cx, half, z, y } = lift, mat = this.city.materials; this.leaves = [];
    for (const s of [-1, 1]) {
      const g = new THREE.Group(); g.position.set(cx + s * half, y, z);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(half, .8, HW * 2), mat.metal.clone()); deck.material.vertexColors = false; deck.material.color.set(0xb4784f); deck.position.set(-s * half / 2, -.41, 0);
      const top = new THREE.Mesh(new THREE.PlaneGeometry(half, HW * 2).rotateX(-Math.PI / 2), mat.metal.clone()); top.material.vertexColors = false; top.material.color.set(0x74767a); top.position.set(-s * half / 2, .01, 0);
      const mk = new THREE.Mesh(new THREE.BoxGeometry(.4, 1.1, HW * 2), new THREE.MeshLambertMaterial({ color: 0xd8a02c })); mk.position.set(s * 4, .9, 0); mk.visible = false; g.add(deck, top); this.root.add(g); this.leaves.push({ g, s });
      const gate = new THREE.Mesh(new THREE.BoxGeometry(.25, .25, HW * 2), new THREE.MeshLambertMaterial({ color: 0xd0442e, emissive: 0x521008 })); gate.position.set(cx + s * (half + 6), y + 1, z); gate.visible = false; this.root.add(gate); this.leaves[this.leaves.length - 1].gate = gate;
      this.collider.dynamic.push({ ground: (x, zz, n) => { const d = (cx + s * half - x) * s; if (Math.abs(zz - z) > HW || d < 0 || d > half * Math.cos(this.liftAngle)) return -Infinity; const a = this.liftAngle; n[0] = s * Math.sin(a); n[1] = Math.cos(a); n[2] = 0; return y + d * Math.tan(a); } });
    }
  }
  get liftClosed() { return this.leaves && this.liftAngle > .02 || this.liftWarn; }
  updateLift(dt) {
    if (!this.leaves) return; const t = this.clock % 95; // raised for ~20 s in every 95 s
    this.liftWarn = t > 58 && t < 90; const goal = t > 63 && t < 84 ? .55 : 0;
    this.liftAngle += Math.sign(goal - this.liftAngle) * Math.min(Math.abs(goal - this.liftAngle), dt * .12);
    for (const l of this.leaves) { l.g.rotation.z = -l.s * this.liftAngle; l.gate.visible = !!this.liftWarn; }
  }

  // ------------------------------------------------------------ sky and sea
  buildSky() {
    const G = this.G; this.sun = new THREE.DirectionalLight(0xffffff, 2); this.hemi = new THREE.HemisphereLight(0xffffff, 0x554433, 1); this.scene.add(this.sun, this.hemi);
    this.scene.fog = new THREE.Fog(0xaaaaaa, 40, G.viewDistance); this.skyU = { top: { value: new THREE.Color() }, low: { value: new THREE.Color() }, stars: { value: 0 }, sunDir: { value: new THREE.Vector3() }, sunC: { value: new THREE.Color() } };
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(G.viewDistance * 1.6, 24, 12), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: this.skyU,
      vertexShader: 'varying vec3 d; void main(){ d=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec3 d; uniform vec3 top,low,sunDir,sunC; uniform float stars;
        float h(vec3 p){ return fract(sin(dot(p,vec3(12.9,78.2,37.7)))*43758.5); }
        void main(){ vec3 n=normalize(d); float y=max(n.y,0.); vec3 c=mix(low,top,pow(smoothstep(0.,.75,y),.6)); float s=max(dot(n,sunDir),0.); c+=sunC*(pow(s,350.)*1.4+pow(s,7.)*.2);
        float b=sin(n.x*5.+n.y*21.)*sin(n.z*4.-n.y*15.); c=mix(c,low*1.08,smoothstep(.3,1.,b)*.28*smoothstep(.02,.2,y)); c+=stars*step(.9965,h(floor(n*170.)))*smoothstep(.08,.4,y); gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
        }` })); this.sky.frustumCulled = false; this.sky.renderOrder = -5; this.scene.add(this.sky);
    this.rainN = G.mobile ? 350 : 900; const p = new Float32Array(this.rainN * 6); this.rainSeed = Array.from({ length: this.rainN }, () => [Math.random() * 50 - 25, Math.random() * 24, Math.random() * 50 - 25]);
    this.rain = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(p, 3)), new THREE.LineBasicMaterial({ color: 0xb8c4c4, transparent: true, opacity: .3 })); this.rain.frustumCulled = false; this.rain.visible = false; this.scene.add(this.rain); this.wet = 0;
  }
  updateSky(dt) {
    const G = this.G, h = G.clock / 60, el = Math.sin((h - 6) / 12 * Math.PI), day = THREE.MathUtils.smoothstep(el, -.12, .3), dusk = Math.max(0, 1 - Math.abs(el) / .32);
    this.night = 1 - day; const gloom = this.wet;
    const top = this.skyU.top.value.set(0x0a1220).lerp(tmpC.set(0x5f8791), day), low = this.skyU.low.value.set(0x1c2630).lerp(tmpC.set(0xc4b394), day).lerp(tmpC.set(0xc4683f), dusk * .7 * (1 - gloom)); top.lerp(tmpC.set(0x5c6663).multiplyScalar(.15 + .6 * day), gloom * .8); low.lerp(tmpC.set(0x7d8680).multiplyScalar(.2 + .7 * day), gloom * .8);
    this.scene.fog.color.copy(low); this.scene.fog.near = G.viewDistance * (.22 - gloom * .15); this.scene.fog.far = G.viewDistance * (1 - gloom * .2);
    this.skyU.stars.value = Math.max(0, this.night * 2 - 1) * (1 - gloom); const a = (h - 6) / 12 * Math.PI, sd = this.skyU.sunDir.value.set(Math.cos(a), Math.sin(a), .35).normalize(); this.skyU.sunC.value.set(0xffc27a).multiplyScalar((1 - gloom) * day);
    this.sun.position.copy(sd.y > 0 ? sd : tmpV.set(.3, .9, .3)); this.sun.color.set(0x7d96b8).lerp(tmpC.set(0xffe0b0), day); this.sun.intensity = .8 + 2.4 * day * (1 - gloom * .6); this.hemi.color.copy(top).lerp(tmpC.set(0xffffff), .45); this.hemi.groundColor.set(0x4f4438); this.hemi.intensity = 1.7 + 1.1 * day;
    for (const m of this.materials) if (m.emissiveMap) m.emissiveIntensity = this.night * 1.1;
    const cam = G.camera.position; this.sky.position.copy(cam); this.water.position.x = Math.round(cam.x / 20) * 20; this.water.position.z = Math.round(cam.z / 20) * 20;
    const wantRain = Math.sin(this.G.clockTotal / 210) > .72 ? 1 : 0; this.wet += Math.sign(wantRain - this.wet) * Math.min(dt * .08, Math.abs(wantRain - this.wet));
    this.rain.visible = this.wet > .25; if (this.rain.visible) { const A = this.rain.geometry.attributes.position; this.rain.material.opacity = .32 * this.wet; this.rainSeed.forEach((s, i) => { s[1] -= dt * 26; if (s[1] < -8) s[1] += 24; A.setXYZ(i * 2, cam.x + s[0], cam.y + s[1], cam.z + s[2]); A.setXYZ(i * 2 + 1, cam.x + s[0] + .06, cam.y + s[1] + .7, cam.z + s[2]); }); A.needsUpdate = true; }
  }
  buildWater() {
    this.waterU = { time: { value: 0 }, hole: { value: new THREE.Vector4(1, 1, 0, 0) } };
    // the sea is cut away over tunnel mouths, where the roadway dips below sea level before its roof does
    if (!this.external) { let x = tunnel.a; while (tunnel.floor(x) + 6 > 0) x += .5; const z = gz(tunnel.j); this.waterU.hole.value.set(tunnel.a, x, z - HW - .5, z + HW + .5); this.waterU.hole2 = { value: tunnel.a + tunnel.b }; } else this.waterU.hole2 = { value: 0 };
    const m = new THREE.MeshLambertMaterial({ color: 0x3e5a58 }); m.onBeforeCompile = s => { Object.assign(s.uniforms, this.waterU);
      s.vertexShader = 'varying vec3 wp;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nwp=(modelMatrix*vec4(position,1.)).xyz;');
      s.fragmentShader = 'varying vec3 wp; uniform float time; uniform vec4 hole; uniform float hole2;\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        float mx=min(wp.x,hole2-wp.x); if(mx>hole.x&&mx<hole.y&&wp.z>hole.z&&wp.z<hole.w) discard;
        float r=sin(wp.x*.35+time)+sin(wp.z*.42-time*1.2)+sin((wp.x+wp.z)*.9+time*1.7)*.6; diffuseColor.rgb*=.92+.09*r; diffuseColor.rgb+=smoothstep(2.05,2.6,r)*.16;`); };
    this.water = new THREE.Mesh(new THREE.PlaneGeometry(2600, 2600).rotateX(-Math.PI / 2), m); this.water.position.y = this.waterY - (this.external ? .05 : 0); this.scene.add(this.water);
  }

  // ------------------------------------------------------------ street furniture
  buildProps() {
    const r = rng(99), list = { lamp: [], hydrant: [], crate: [], signal: [], bin: [] }, c = this.collider;
    const add = (type, x, z, yr, yaw = 0) => { const y = c.ground(x, z, yr + 1.5); if (y > this.waterY + .2) list[type].push({ type, x, y, z, yaw, state: 0, t: 0, i: list[type].length }); };
    for (const e of this.edges) {
      if (e.kind && e.kind !== 'open') continue; const dx = e.b.x - e.a.x, dz = e.b.z - e.a.z, l = Math.hypot(dx, dz), ux = dx / l, uz = dz / l, off = this.external ? 8 : HW + 1; if (this.external && r() < .75) continue;
      for (const [t, s] of [[.3, 1], [.7, -1]]) add('lamp', e.a.x + dx * t - uz * off * s, e.a.z + dz * t + ux * off * s, Math.max(e.a.y, e.b.y) + 1, Math.atan2(uz * s, -ux * s));
      const pick = r(), t = .4 + r() * .2, s = r() < .5 ? 1 : -1, x = e.a.x + dx * t - uz * (off + .4) * s, z = e.a.z + dz * t + ux * (off + .4) * s, y = Math.max(e.a.y, e.b.y) + 1;
      if (pick < .4) add('hydrant', x, z, y); else if (pick < .65) add('bin', x, z, y); else if (pick < .8) for (let k = 0; k < 3; k++) add('crate', x + k % 2 * 1.2, z + (k >> 1) * 1.2, y, r());
    }
    if (!this.external) for (const n of this.nodes) if (n.links.length > 2) { n.signal = true; for (const [sx, sz, yaw] of [[1, 1, Math.PI], [-1, -1, 0], [1, -1, -Math.PI / 2], [-1, 1, Math.PI / 2]]) add('signal', n.x + sx * (HW + .8), n.z + sz * (HW + .8), n.y + 1, yaw); }
    const tint = (g, hex) => { const col = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) col.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
    const cyl = (a, b, h, y, hex, n = 7) => tint(new THREE.CylinderGeometry(a, b, h, n).translate(0, y, 0), hex), box = (w, h, d, x, y, z, hex) => tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex);
    const GEO = {
      lamp: merge([cyl(.08, .13, 6.4, 3.2, 0x4c5a56), box(.1, .1, 2, 0, 6.35, .9, 0x4c5a56), box(.35, .16, .8, 0, 6.28, 1.8, 0xd8c48c)]),
      hydrant: merge([cyl(.17, .2, .6, .3, 0xb8862f), cyl(.05, .18, .18, .69, 0x2f6d6a), box(.55, .13, .13, 0, .45, 0, 0x2f6d6a)]),
      crate: merge([box(1, 1, 1, 0, .5, 0, 0x8a6a42), box(1.04, .12, 1.04, 0, .08, 0, 0x5e4528), box(1.04, .12, 1.04, 0, .92, 0, 0x5e4528)]),
      bin: merge([cyl(.34, .28, .95, .48, 0x55605a, 9), cyl(.36, .36, .08, .98, 0x343b38, 9)]),
      signal: merge([cyl(.08, .1, 4.2, 2.1, 0x3a413f), box(.42, 1.15, .32, 0, 4.4, .1, 0x26292a)]) };
    this.propMat = new THREE.MeshLambertMaterial({ vertexColors: true }); this.inst = {};
    for (const k in list) { const m = new THREE.InstancedMesh(GEO[k], this.propMat, Math.max(1, list[k].length)); m.count = list[k].length; m.frustumCulled = false; this.inst[k] = m; this.scene.add(m); for (const p of list[k]) { this.props.push(p); this.setProp(p); } }
    this.signals = list.signal; this.bulbs = new THREE.InstancedMesh(new THREE.CircleGeometry(.13, 8), new THREE.MeshBasicMaterial({ fog: true }), Math.max(1, list.signal.length)); this.bulbs.count = list.signal.length; this.bulbs.frustumCulled = false; this.scene.add(this.bulbs); this.phase = -1; this.updateSignals();
    // lamp halos: one draw call for every light in the city
    this.lamps = list.lamp; const hp = new Float32Array(list.lamp.length * 3); list.lamp.forEach((p, i) => { hp[i * 3] = p.x + Math.sin(p.yaw) * 1.8; hp[i * 3 + 1] = p.y + 6.15; hp[i * 3 + 2] = p.z + Math.cos(p.yaw) * 1.8; });
    this.halo = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(hp, 3)), new THREE.PointsMaterial({ map: glowTexture(), color: 0xffb765, size: 7, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 })); this.halo.frustumCulled = false; this.scene.add(this.halo);
    const pool = this.pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(13, 13).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0xc98842, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), Math.max(1, list.lamp.length)); pool.count = list.lamp.length; pool.frustumCulled = false;
    list.lamp.forEach((p, i) => pool.setMatrixAt(i, tmpM.makeTranslation(hp[i * 3], p.y + .1, hp[i * 3 + 2]))); this.scene.add(pool);
    // trees
    const tr = merge([cyl(.14, .22, 2.6, 1.3, 0x4d3b2b, 5), tint(new THREE.IcosahedronGeometry(1.7, 0).scale(1, .8, 1).translate(0, 3.4, 0), 0x55673a), tint(new THREE.IcosahedronGeometry(1.15, 0).translate(.6, 4.5, .2), 0x647642)]), T = new THREE.InstancedMesh(tr, this.propMat, Math.max(1, this.trees.length)); T.count = this.trees.length;
    this.trees.forEach((t, i) => T.setMatrixAt(i, tmpM.compose(tmpV.set(t[0], c.ground(t[0], t[2], 60), t[2]), tmpQ.setFromAxisAngle(new THREE.Vector3(0, 1, 0), i), tmpS.setScalar(t[3])))); T.frustumCulled = false; this.scene.add(T);
    this.gushers = []; this.falling = [];
  }
  setProp(p) { const sc = p.state === 2 ? 0 : 1; tmpE.set(p.type === 'lamp' || p.type === 'signal' ? (p.fall || 0) : 0, p.yaw + (p.fall ? p.fallYaw - p.yaw : 0), 0, 'YXZ'); tmpM.compose(tmpV.set(p.x, p.y, p.z), tmpQ.setFromEuler(tmpE), tmpS.setScalar(sc)); this.inst[p.type].setMatrixAt(p.i, tmpM); this.inst[p.type].instanceMatrix.needsUpdate = true; }
  /** Break a prop. dir = [x,z] impact direction. */
  breakProp(p, dir) {
    if (p.state) return; const { fx, audio } = this.G; p.state = 1; p.t = 0; this.G.stats.props++;
    if (p.type === 'lamp' || p.type === 'signal') { p.fallYaw = Math.atan2(dir[0], dir[1]); p.fall = .01; this.falling.push(p); audio.at('clang', p); if (p.type === 'lamp') { this.halo.geometry.attributes.position.setY(p.i, -999); this.halo.geometry.attributes.position.needsUpdate = true; this.pools.setMatrixAt(p.i, tmpM.makeScale(0, 0, 0)); this.pools.instanceMatrix.needsUpdate = true; } else { this.bulbs.setMatrixAt(p.i, tmpM.makeScale(0, 0, 0)); this.bulbs.instanceMatrix.needsUpdate = true; } fx.sparks(p.x, p.y + 1, p.z, 10); }
    else { p.state = 2; this.setProp(p); if (p.type === 'hydrant') { this.gushers.push({ p, t: 14 }); audio.at('clang', p); } else { fx.debris(p.x, p.y + .5, p.z, p.type === 'crate' ? 0x8a6a42 : 0x55605a, 14); audio.at('crack', p); } }
  }
  updateSignals() {
    const ph = this.lightPhase(); if (ph === this.phase) return; this.phase = ph;
    this.signals.forEach((p, i) => { const s = p.state ? 0 : 1, ns = Math.abs(Math.cos(p.yaw)) > .5, st = this.signalState(ns), y = p.y + 4.4 + [.34, 0, -.34][st]; tmpM.compose(tmpV.set(p.x + Math.sin(p.yaw) * .28, y, p.z + Math.cos(p.yaw) * .28), tmpQ.setFromEuler(tmpE.set(0, p.yaw, 0)), tmpS.setScalar(s)); this.bulbs.setMatrixAt(i, tmpM); this.bulbs.setColorAt(i, tmpC.set([0xff3a22, 0xffb52e, 0x46e08c][st])); });
    this.bulbs.instanceMatrix.needsUpdate = true; if (this.bulbs.instanceColor) this.bulbs.instanceColor.needsUpdate = true;
  }
  lightPhase() { const t = this.clock % 24; return t < 10 ? 0 : t < 12 ? 1 : t < 22 ? 2 : 3; }
  /** 0 red, 1 amber, 2 green for north-south (ns) or east-west traffic. */
  signalState(ns) { const p = this.lightPhase(); return ns ? [2, 1, 0, 0][p] : [0, 0, 2, 1][p]; }

  // ------------------------------------------------------------ queries
  index() { this.propGrid = new Map(); for (const p of this.props) { const k = Math.floor(p.x / 16) + ',' + Math.floor(p.z / 16); (this.propGrid.get(k) ?? this.propGrid.set(k, []).get(k)).push(p); } }
  *propsNear(x, z, r) { const a = Math.floor((x - r) / 16), b = Math.floor((x + r) / 16), c = Math.floor((z - r) / 16), d = Math.floor((z + r) / 16); for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) for (const p of this.propGrid.get(i + ',' + j) ?? []) if (p.state === 0 && (p.x - x) ** 2 + (p.z - z) ** 2 < r * r) yield p; }
  ground(x, z, y) { return this.collider.ground(x, z, y); }
  ray(o, d, max) { return this.collider.ray(o.x, o.y, o.z, d.x, d.y, d.z, max); }
  visible(a, b, ha = 1.5, hb = 1.3) { const dx = b.x - a.x, dy = b.y + hb - a.y - ha, dz = b.z - a.z, l = Math.hypot(dx, dy, dz) || 1; return !this.collider.ray(a.x, a.y + ha, a.z, dx / l, dy / l, dz / l, l - .3); }
  /** True when below the sea with open water overhead (a tunnel roof keeps you dry). */
  drowning(p) {
    if (p.y >= this.waterY - this.killDepth) return false;
    for (const [a, b] of [[0, 0], [.37, .23], [-.31, .41], [.19, -.43]]) if (this.collider.ray(p.x + a, p.y + 1, p.z + b, 0, 1, 0, 9)) return false; // several samples: one ray can slip through a seam
    return true;
  }
  zoneAt(x, z) { return this.zones.find(q => x >= q.x0 && x < q.x1 && z >= q.z0 && z < q.z1)?.name ?? 'THE SOUND'; }
  nearestNode(x, z, y) { let b = null, d = 1e18; for (const n of this.nodes) { const q = (n.x - x) ** 2 + (n.z - z) ** 2 + (y === undefined ? 0 : (n.y - y) ** 2 * 4); if (q < d) { d = q; b = n; } } return b; }
  edgeKind(a, b) { return this.kinds ? this.kinds.get(a.id * 1e5 + b.id) : (this.kinds = new Map(this.edges.flatMap(e => [[e.a.id * 1e5 + e.b.id, e.kind], [e.b.id * 1e5 + e.a.id, e.kind]]))).get(a.id * 1e5 + b.id); }
  /** A* over the street graph. */
  path(from, to) {
    const open = [from], g = new Map([[from, 0]]), prev = new Map(), done = new Set(), H = n => Math.hypot(n.x - to.x, n.z - to.z);
    while (open.length) { let bi = 0, bf = 1e18; for (let i = 0; i < open.length; i++) { const f = g.get(open[i]) + H(open[i]); if (f < bf) { bf = f; bi = i; } } const n = open.splice(bi, 1)[0]; if (n === to) { const out = [n]; let q = n; while ((q = prev.get(q))) out.push(q); return out.reverse(); } done.add(n);
      for (const id of n.links) { const m = this.nodes[id]; if (done.has(m)) continue; const c = g.get(n) + Math.hypot(n.x - m.x, n.z - m.z); if (c < (g.get(m) ?? 1e18)) { if (!g.has(m)) open.push(m); g.set(m, c); prev.set(m, n); } } }
    return [from];
  }

  update(dt) {
    this.clock += dt; this.waterU.time.value = this.clock; this.updateLift(dt); this.updateSky(dt); this.updateSignals();
    this.halo.material.opacity = this.night * .75; this.pools.material.opacity = this.night * .4; this.pools.visible = this.halo.visible = this.night > .03;
    for (let i = this.falling.length - 1; i >= 0; i--) { const p = this.falling[i]; p.t += dt; p.fall = Math.min(1.5, p.fall + p.t * dt * 5); this.setProp(p); if (p.fall >= 1.5) this.falling.splice(i, 1); }
    for (let i = this.gushers.length - 1; i >= 0; i--) { const g = this.gushers[i]; g.t -= dt; if (this.G.player.pos.distanceToSquared(g.p) < 9000) this.G.fx.water(g.p.x, g.p.y + .3, g.p.z); if (g.t < 0) this.gushers.splice(i, 1); }
    // broken furniture is quietly replaced once the player is far away
    if ((this.healT = (this.healT || 0) + dt) > 5) { this.healT = 0; for (const p of this.props) if (p.state && this.G.player.pos.distanceToSquared(p) > 40000) { p.state = 0; p.fall = 0; this.setProp(p); if (p.type === 'lamp') { this.halo.geometry.attributes.position.setY(p.i, p.y + 6.15); this.halo.geometry.attributes.position.needsUpdate = true; this.pools.setMatrixAt(p.i, tmpM.makeTranslation(p.x + Math.sin(p.yaw) * 1.8, p.y + .1, p.z + Math.cos(p.yaw) * 1.8)); this.pools.instanceMatrix.needsUpdate = true; } else if (p.type === 'signal') this.phase = -1; } }
  }
}
const frame = () => new Promise(r => setTimeout(r, 16));
export function merge(list) { const o = { position: [], normal: [], color: [] }; for (let g of list) { g = g.index ? g.toNonIndexed() : g; for (const k in o) for (const v of g.attributes[k].array) o[k].push(v); } const b = new THREE.BufferGeometry(); for (const k in o) b.setAttribute(k, new THREE.BufferAttribute(new Float32Array(o[k]), 3)); return b; }
let glow; export function glowTexture() { if (glow) return glow; const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), q = g.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, '#fff'); q.addColorStop(.25, 'rgba(255,255,255,.55)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); return glow = new THREE.CanvasTexture(c); }
function worldTriangles(mesh) { const p = mesh.geometry.attributes.position, ix = mesh.geometry.index, n = ix ? ix.count : p.count, out = new Float32Array(n * 3), v = new THREE.Vector3(); for (let i = 0; i < n; i++) v.fromBufferAttribute(p, ix ? ix.getX(i) : i).applyMatrix4(mesh.matrixWorld).toArray(out, i * 3); return out; }
