// Boot, game state, main loop. Everything else hangs off the Game object.
import * as THREE from 'three';
import { CFG, TOUCH, QUALITY } from './config.js';
import { World, WORLD } from './world.js';
import { Input } from './input.js';
import { FX } from './fx.js';
import { loadCharacters } from './characters.js';
import { loadVehicles, Vehicles } from './vehicles.js';
import { Weapons } from './weapons.js';
import { Traffic } from './traffic.js';
import { Police } from './police.js';
import { Player } from './player.js';
import { Props } from './props.js';
import { Pickups } from './pickups.js';
import { Trains } from './trains.js';
import { Airfield } from './plane.js';
import { Missions } from './missions.js';
import { Audio } from './audio.js';
import { UI, Splash } from './ui.js';

const params = new URLSearchParams(location.search), BASE = new URL('../assets/', import.meta.url).href;
// [glb] where you wake up after dying or being arrested: closest one wins
const HOSPITALS = [[520, -480], [-20, -580], [-420, -820]], STATIONS = [[470, -470], [40, -340], [-460, -740]];

/** Three slots plus an autosave in localStorage. Saves are plain JSON. */
class Saves {
  constructor(game) { this.g = game; this.key = 'port-verity:'; }
  read(s) { try { return JSON.parse(localStorage.getItem(this.key + s)); } catch { return null; } }
  list() { const o = {}; for (const s of ['1', '2', '3', 'auto']) { const d = this.read(s); if (d) o[s] = { label: `Day ${d.day}, ${d.time}. ${d.missions.length} missions, ${d.packs.length} packages, $${d.cash.toLocaleString('en-US')}` }; } return o; }
  snapshot() { const g = this.g, p = g.player, a = p.at; return { v: 1, map: g.world.isOriginal ? 'original' : 'city', day: g.world.day, clock: g.world.clock, time: g.world.clockText(), cash: p.cash, health: p.health, armor: p.armor, ammo: p.ammo, weapon: p.weapon, pos: [a.x, a.y, a.z, p.yaw], missions: [...g.missions.done], races: [...g.missions.ro], ramps: [...g.missions.rp], packs: [...g.pickups.found], stats: g.stats }; }
  write(s) { try { localStorage.setItem(this.key + s, JSON.stringify(this.snapshot())); return true; } catch { return false; } }
}

export class Game {
  constructor() {
    const canvas = document.getElementById('view'); this.touch = TOUCH; this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !CFG.LOW, powerPreference: 'high-performance', stencil: false }); this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, CFG.PIXEL_RATIO)); this.renderer.info.autoReset = false;
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(62, 1, .12, CFG.VIEW_DIST * 1.15); this.time = 0; this.state = 'load'; this.frozen = false; this.cam = null; this.debug = false; this.stats = this.freshStats(); this.settings = { vol: .8, music: .5, sens: 1, steer: 'slide', tsize: 1, topac: .85, lefty: false, assist: true, invert: false }; try { Object.assign(this.settings, JSON.parse(localStorage.getItem('port-verity:settings'))); } catch { }
    this.input = new Input(canvas); this.audio = new Audio(); this.saves = new Saves(this); this.fps = 60; this._f = new THREE.Vector3(); this.input.onUnlock = () => { if (this.state === 'play' && !this.wheelOpen && !this.noPause) this.pause(); }; canvas.addEventListener('contextlost', e => { e.preventDefault(); this.state = 'lost'; document.getElementById('menu').hidden = false; document.getElementById('menu').textContent = 'The browser took the graphics memory away. Reload the page to carry on from your last autosave.'; });
    addEventListener('resize', () => this.resize()); document.addEventListener('visibilitychange', () => { if (document.hidden) { if (this.state === 'play' && !params.has('test')) this.pause(); this.audio.suspend(true); } else this.audio.suspend(false); }); canvas.addEventListener('touchend', () => this.audio.start(), { passive: true }); if (TOUCH) this.input.ui.onGesture = () => { this.audio.start(); if (this.settings.steer === 'tilt' && !this.tiltAsked) { this.tiltAsked = true; this.input.ui.askTilt(); } };
  }
  freshStats() { return { kills: 0, cars: 0, wasted: 0, busted: 0, dist: 0 }; }
  async boot() {
    const splash = new Splash(); this.world = new World(this.renderer, this.scene); this.fx = new FX(this); this.weapons = new Weapons(this); let done = 0; const small = Promise.all([loadCharacters(BASE), loadVehicles(BASE), this.weapons.load(BASE)].map(p => p.then(() => { done++; })));
    await this.world.load((f, t) => splash.progress(f * .9, t), { original: params.get('city') === 'original' }); splash.progress(.92, 'Waking the neighbours'); await small;
    const r = this.world.radar; await new Promise(ok => { const i = new Image(); i.onload = () => { r.image = i; ok(); }; i.onerror = ok; i.src = r.url; });
    this.vehicles = new Vehicles(this); this.traffic = new Traffic(this); this.player = new Player(this); this.police = new Police(this); this.props = new Props(this); this.pickups = new Pickups(this); this.pickups.populate(); this.trains = new Trains(this); this.airfield = new Airfield(this); this.missions = new Missions(this); this.missions.place(); this.ui = new UI(this); this.ui.makeIcons(this.renderer); this.resize(); this.applySettings(); splash.progress(1, 'Doors open');
    this.spawnAt(WORLD.SPAWN.x, WORLD.SPAWN.z); this.traffic.populate(); this.state = 'title'; this.ui.menu('title'); this.renderer.setAnimationLoop(t => this.frame(t)); setTimeout(() => splash.done(), 300);
    if (params.has('test')) { this.newGame(); }
  }
  resize() { const w = innerWidth, h = innerHeight; this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.viewH = h * this.renderer.getPixelRatio(); this.fx?.setHeight(this.viewH, this.camera.fov); if (this.ui) { this.ui.size(); if (this.state === 'map') this.ui.drawMap(); } }
  applySettings() { const s = this.settings; this.audio.vol = s.vol; this.audio.music = s.music; this.input.sens = .0024 * s.sens * (TOUCH ? 1.15 : 1); this.input.ui?.options(s); try { localStorage.setItem('port-verity:settings', JSON.stringify(s)); } catch { } }

  // ------------------------------------------------------------ helpers the modules share
  /** The point the city lives around: the player, or whatever they are driving. */
  get focus() { return this.player.vehicle ? this.player.vehicle.pos : this.player.pos; }
  actors(fn) { fn(this.player); for (const p of this.traffic.peds) if (!p.gone) fn(p); for (const c of this.police.cops) if (!c.gone) fn(c); }
  /** Ray against one vehicle's upright box: distance, or Infinity. Keeps the camera out of parked cars. */
  fxBox(v, o, d, max) { const x = o.x - v.pos.x, y = o.y - v.pos.y, z = o.z - v.pos.z; if (x * x + z * z > (max + v.T.len) ** 2) return Infinity; const s = Math.sin(v.yaw), c = Math.cos(v.yaw); let a = 0, b = max; for (const [p, q, lo, hi] of [[x * c - z * s, d.x * c - d.z * s, -v.T.wid / 2 - .15, v.T.wid / 2 + .15], [y, d.y, 0, v.T.hgt + .1], [x * s + z * c, d.x * s + d.z * c, -v.T.len / 2 - .15, v.T.len / 2 + .15]]) { if (Math.abs(q) < 1e-6) { if (p < lo || p > hi) return Infinity; continue; } let t0 = (lo - p) / q, t1 = (hi - p) / q; if (t0 > t1) [t0, t1] = [t1, t0]; a = Math.max(a, t0); b = Math.min(b, t1); if (a > b) return Infinity; } return a > .05 ? a : Infinity; }
  noise(pos, r, by) { this.traffic.alarm(pos, r, by); }
  earn(n) { this.player.cash = Math.max(-999999, Math.min(99999999, this.player.cash + Math.round(n))); }
  /** Glowing ground corona. */
  marker(x, y, z, r, cr, cg, cb) { const fx = this.fx, t = this.time; const n = Math.round(9 + r * 3); for (let i = 0; i < n; i++) { const a = i / n * 6.283 + t * .8, h = .15 + ((i * .37 + t * .6) % 1) * 1.1; fx.glow(x + Math.cos(a) * r, y + h, z + Math.sin(a) * r, .75, cr, cg, cb, .75 * (1.2 - h)); } fx.glow(x, y + .3, z, r * 3, cr, cg, cb, .22 + .06 * Math.sin(t * 4)); }
  arrow(x, y, z, c) { for (let i = 0; i < 4; i++) this.fx.glow(x, y + i * .17, z, .22 + i * .15, c[0], c[1], c[2], 1); }

  // ------------------------------------------------------------ states
  spawnAt(gx, gz) { const p = this.world.streetPoint(gx, gz); this.player.revive(p.x, p.y, p.z, p.heading); }
  clearCity() { this.missions.reset(); this.police.reset(); this.traffic.clear(); }
  play() { this.state = 'play'; this.ui.menu(null); this.ui.hud(true); this.ui.fade(0); this.input.reset(); this.audio.start(); if (!params.has('test')) this.input.lock(); }
  newGame() { this.clearCity(); this.player.cash = 0; this.stats = this.freshStats(); this.missions.done.clear(); this.missions.ro.clear(); this.missions.rp.clear(); this.missions.races = this.missions.ramps = 0; this.pickups.found.clear(); this.pickups.hideFound(); this.world.clock = 9 * 60; this.world.day = 1; this.world.applyTime(); this.spawnAt(WORLD.SPAWN.x, WORLD.SPAWN.z); this.traffic.populate(); this.play(); this.ui.zone = ''; setTimeout(() => this.ui.hint(TOUCH ? 'Follow the orange line on the radar to Odile. Stand by a car and a Get in button appears.' : 'Follow the orange line on the radar to Odile. F gets you into a car, Tab opens the weapon wheel.', 9000), 1200); const n = this.missions.next; if (n) this.ui.way = this.world.streetPoint(...n.at); }
  loadGame(s) { const d = this.saves.read(s); if (!d) return; this.clearCity(); const p = this.player, M = this.missions, w = this.world; if (d.map === (w.isOriginal ? 'original' : 'city')) p.revive(...d.pos); else this.spawnAt(WORLD.SPAWN.x, WORLD.SPAWN.z); p.cash = d.cash; p.health = Math.max(20, d.health); p.armor = d.armor; for (const k in d.ammo) if (this.weapons.def(k)) p.give(k, d.ammo[k]); p.equip(p.ammo[d.weapon] ? d.weapon : 'fist'); M.done = new Set(d.missions); M.ro = new Set(d.races); M.rp = new Set(d.ramps); M.races = M.ro.size; M.ramps = M.rp.size; this.pickups.found = new Set(d.packs); this.pickups.hideFound(); this.stats = { ...this.freshStats(), ...d.stats }; w.day = d.day; w.clock = d.clock; w.applyTime(); this.traffic.populate(); this.play(); }
  save(s) { return !this.missions.active && this.saves.write(s); }
  autosave() { if (!params.has('test')) this.saves.write('auto'); }
  pause() { if (this.state !== 'play') return; this.state = 'pause'; this.ui.menu('pause'); this.input.unlock(); this.input.reset(); }
  resume() { this.play(); }
  toggleMap() { if (this.state === 'map') { this.state = 'play'; this.ui.map(false); this.input.reset(); this.input.lock(); } else if (this.state === 'play') { this.state = 'map'; this.ui.map(true); this.input.unlock(); this.input.reset(); } }
  toggleDebug() { this.debug = !this.debug; if (!this.debug) this.ui.debugText(null); }
  openWheel() { this.wheelOpen = true; this.ui.wheel(true); }
  closeWheel(pick) { if (!this.wheelOpen) return; this.wheelOpen = false; this.ui.wheel(false); if (pick) this.player.select(this.ui.pickW); }
  wasted(how) { if (this.ending) return; this.stats.wasted++; this.missions.fail('You were killed.'); this.over('Wasted', HOSPITALS, () => { this.player.cash -= Math.min(Math.max(0, this.player.cash), 1000); }); }
  busted() { if (this.ending || this.player.dead) return; const p = this.player; if (p.vehicle) p.leaveVehicle(true); p.cuffed = true; this.frozen = true; this.stats.busted++; this.missions.fail('You were arrested.'); this.frozen = true; this.over('Busted', STATIONS, () => { p.cash -= Math.min(Math.max(0, p.cash), 100 * Math.max(1, this.police.stars) * 5); }); }
  over(title, places, cost) {
    this.ending = true; this.slow = .35; setTimeout(() => this.ui.big(title, '', true, 3200), 500); setTimeout(() => this.ui.fade(1, .9), 2700); setTimeout(() => { cost(); const f = this.focus.clone(); this.slow = 1; this.clearCity(); let b = null, d = 1e9; for (const p of places) { const q = this.world.streetPoint(...p), l = Math.hypot(q.x - f.x, q.z - f.z); if (l < d) { d = l; b = p; } } this.player.cuffed = false; this.spawnAt(...b); this.world.advance(360); this.frozen = false; this.traffic.populate(); this.ending = false; this.ui.fade(0, .8); this.autosave(); this.ui.hint('Your weapons are gone. Bats and pistols lie about in most districts.'); }, 3800);
  }

  // ------------------------------------------------------------ loop
  frame(now) {
    const raw = Math.min(.25, (now - (this.lastT ?? now)) / 1000); this.lastT = now; if (raw > 0) this.fps += (1 / raw - this.fps) * .05; this.adapt(raw); this.step(Math.min(raw, CFG.MAX_DT));
  }
  /** Drop the render resolution when the device can't keep up; never touches gameplay. */
  adapt(raw) { if (this.state !== 'play' || params.has('test')) return; this.at_ = (this.at_ || 0) + raw; if (this.at_ < 3) return; this.at_ = 0; const pr = this.renderer.getPixelRatio(), max = Math.min(devicePixelRatio || 1, CFG.PIXEL_RATIO); let n = pr; if (this.fps < 27 && pr > .75) n = Math.max(.75, pr * .85); else if (this.fps > 55 && pr < max) n = Math.min(max, pr * 1.08); if (n !== pr) { this.renderer.setPixelRatio(n); this.resize(); } }
  step(dt) {
    const inp = this.input, ui = this.ui, P = this.player; if (inp.hit('debug')) this.toggleDebug(); if (inp.hit('map') && !this.frozen && !this.wheelOpen) this.toggleMap(); if (inp.hit('pause')) { if (this.state === 'play') this.pause(); else if (this.state === 'map') this.toggleMap(); else if (this.state === 'pause') this.resume(); }
    if (this.state === 'play') {
      if (TOUCH ? inp.hit('wheel') : inp.is('wheel') !== !!this.wheelOpen) { if (this.wheelOpen) this.closeWheel(true); else if (!P.dead && !this.frozen && P.vehicle?.T.cls !== 'tank') this.openWheel(); } if (this.wheelOpen) { if (!TOUCH) ui.wheelMove(inp.mx, inp.my); inp.mx = inp.my = 0; if (inp.hit('fire')) this.closeWheel(true); }
      if (inp.hit('radio') && P.vehicle) ui.car(this.audio.tune(1)); this.simulate(dt * (this.wheelOpen ? .18 : 1) * (this.slow || 1), this.wheelOpen ? null : inp);
    } else if (this.state === 'title') this.titleCam(dt); else if (this.state === 'pause' || this.state === 'map') { /* world stands still */ }
    this.audio.update(dt, this); this.draw(dt); inp.endFrame();
  }
  simulate(dt, inp) {
    const w = this.world, P = this.player, f0 = this._f.copy(this.focus); this.time += dt; this.fx.shadowMesh.count = 0; P.update(dt, inp); this.traffic.update(dt); this.police.update(dt); this.vehicles.update(dt); this.weapons.update(dt); this.props.update(dt); this.pickups.update(dt); this.trains.update(dt); this.airfield.update(dt); this.missions.update(dt);
    const c = this.camera.position; this.actors(a => { if (a.gone) return; const d = a.isPlayer ? 0 : Math.hypot(a.pos.x - c.x, a.pos.z - c.z); a.adt = (a.adt || 0) + dt; if (d < 45 || a.adt > (d < 100 ? .066 : .2) || (a.attack && !a.attack.done)) { a.animate(a.adt); a.adt = 0; } if (d < 60) a.shadow(); });
    this.rescue(P.vehicle || P); for (const v of this.vehicles.list) if (v !== P.vehicle && v.pos.y < this.deep) { if (v.persist) this.rescue(v); else v.gone = true; }
    if (P.vehicle) this.stats.dist += Math.min(5, f0.distanceTo(this.focus)); w.update(dt, this.camera); if (this.cam) this.setCam(this.cam); else P.camera(dt); this.fx.update(dt); this.ui.update(dt);
  }
  /** Anything that slips through a hole in the map goes back on the nearest street. */
  rescue(o) { if (o.pos.y > (this.deep ??= this.world.isOriginal ? -60 : this.world.seaY - 45)) return; const n = this.world.snap(o.pos.x, o.pos.z, 0); if (o.place) o.place(n.x, n.y + .5, n.z, n.heading); else { o.pos.set(n.x, n.y, n.z); o.groundY = n.y; o.vel.set(0, 0, 0); o.airT = 0; } }
  setCam({ pos, look, fov }) { const c = this.camera; c.position.copy(pos); c.lookAt(look); if (c.fov !== fov) { c.fov = fov; c.updateProjectionMatrix(); this.player.fov = fov; } this.player.mesh.visible = true; }
  titleCam(dt) { const t = this.time += dt, w = this.world, p = this.player.pos, a = t * .05 + 2; this.fx.shadowMesh.count = 0; this.traffic.update(dt); this.vehicles.update(dt); this.actors(q => { q.animate(dt); q.shadow(); }); w.update(dt, this.camera); const r = 46; this.camera.position.set(p.x + Math.cos(a) * r, p.y + 34 + Math.sin(t * .1) * 4, p.z + Math.sin(a) * r); this.camera.lookAt(p.x, p.y + 8, p.z); this.fx.update(dt); }
  draw() { const r = this.renderer; r.info.reset(); r.render(this.scene, this.camera); if (this.debug) { const i = r.info, v = this.vehicles.list; this.ui.debugText(`FPS ${this.fps.toFixed(0)}  ${QUALITY}  x${r.getPixelRatio().toFixed(2)}\ndraw calls ${i.render.calls}\ntriangles ${(i.render.triangles / 1000).toFixed(0)}k\ngeometries ${i.memory.geometries}  textures ${i.memory.textures}\nvehicles ${v.length} (${v.filter(q => q.ai).length} driving)\npeds ${this.traffic.peds.length}  cops ${this.police.cops.length}\nprops ${this.props.live.length}  shots ${this.weapons.shots.length}\nheat ${this.police.heat.toFixed(0)}  unseen ${this.police.unseen.toFixed(1)}s\nmap chunks ${this.world.visible}\npos ${(this.focus.x / this.world.S).toFixed(0)}, ${(this.focus.z / this.world.S).toFixed(0)} [glb]`); } }
}

const game = new Game(); window.game = game;
game.boot().catch(e => { console.error(e); document.getElementById('lz').textContent = 'Could not start: ' + e.message; document.getElementById('lp').textContent = 'Serve the folder over HTTP (node tools/serve.mjs) and use a browser with WebGL 2.'; });
