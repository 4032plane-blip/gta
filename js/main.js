// Engine loop and top-level state machine: loading > title > play <> pause | cutscene | busy | dead | busted
import * as THREE from 'three';
import { World, VIEW } from './world.js';
import { HumanRenderer } from './humans.js';
import { Player } from './player.js';
import { VehicleManager } from './vehicles.js';
import { Traffic } from './traffic.js';
import { Police } from './police.js';
import { Weapons, Effects } from './weapons.js';
import { Missions } from './missions.js';
import { UI } from './ui.js';
import { GameAudio } from './audio.js';
import { Input } from './input.js';

const mobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && matchMedia('(pointer:coarse)').matches);
const G = { mobile, state: 'loading', humans: [], clock: 15 * 60 + 30, clockTotal: 0, tick: 0, shakeAmt: 0, cpu: 0, stats: { kills: 0, wrecks: 0, jacked: 0, jobs: 0, props: 0 }, viewDistance: mobile ? VIEW.mobile : VIEW.desktop };
G.shake = n => { G.shakeAmt = Math.min(1.1, Math.max(G.shakeAmt, n)); };
if (new URLSearchParams(location.search).has('dev')) window.G = G;

async function boot() {
  G.renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('view'), antialias: !mobile, powerPreference: 'high-performance', stencil: false }); G.maxRatio = Math.min(devicePixelRatio || 1, mobile ? 1.5 : 1.75); G.renderer.setPixelRatio(G.maxRatio); G.renderer.info.autoReset = false;
  G.scene = new THREE.Scene(); G.camera = new THREE.PerspectiveCamera(62, 1, .15, G.viewDistance * 1.8); G.scene.matrixWorldAutoUpdate = true; const size = () => { G.renderer.setSize(innerWidth, innerHeight, false); G.camera.aspect = innerWidth / innerHeight; G.camera.updateProjectionMatrix(); }; size(); addEventListener('resize', size);
  G.ui = new UI(G); G.audio = new GameAudio(G); G.world = new World(G); await G.world.load((p, l) => G.ui.progress(p, l));
  G.fx = new Effects(G); G.people = new HumanRenderer(G.scene); G.vehicles = new VehicleManager(G); G.player = new Player(G); G.weapons = new Weapons(G); G.traffic = new Traffic(G); G.police = new Police(G); G.input = new Input(G); G.missions = new Missions(G);
  for (let i = 0; i < 40; i++) G.traffic.populate(true); G.state = 'title'; G.ui.loaded(); G.ui.menu('title');
  document.getElementById('view').addEventListener('webglcontextlost', e => { e.preventDefault(); G.state = 'lost'; G.ui.banner('GRAPHICS RESET', 'Reload the page to continue.', true); }); document.addEventListener('visibilitychange', () => { if (document.hidden && G.state === 'play') G.pause(); }); last = performance.now(); requestAnimationFrame(loop);
}
G.begin = () => { G.ui.menu(null); G.state = 'play'; document.body.classList.add('playing'); G.audio.start(); if (!mobile) G.renderer.domElement.requestPointerLock?.()?.catch?.(() => { }); G.ui.zone = null; if (!G.missions.done.size) G.ui.toast('ANSWER THE RINGING PAYPHONE: FOLLOW THE TEAL BLIP'); };
G.pause = () => { if (G.state !== 'play') return; G.state = 'pause'; G.input.held.clear(); document.exitPointerLock?.(); G.ui.menu('pause'); };
G.resume = () => { G.ui.menu(null); G.state = 'play'; G.audio.start(); if (!mobile) G.renderer.domElement.requestPointerLock?.()?.catch?.(() => { }); };
/** Shared end-of-life flow for death and arrest. */
function setback(title, text, cost, at, strip) { const P = G.player; G.ui.banner(title, text, true); G.audio.play('fail'); G.missions.fail(title === 'BUSTED' ? 'You were arrested.' : 'You were killed.'); G.ui.banner(title, text, true); setTimeout(() => G.ui.fade(true), 2600); setTimeout(() => { if (P.vehicle) P.exitNow(); G.police.reset(); G.traffic.clearAll(); if (strip) G.weapons.strip(); const n = G.world.nearestNode(at(P.pos), P.pos.z), p = G.missions.pave(n); P.pos.set(p.x, p.y + .2, p.z); Object.assign(P, { hp: 100, armor: 0, dead: false, fall: 0, downT: 0, pose: '', vy: 0, stamina: 100, camY: undefined }); P.cash = Math.max(0, P.cash - cost); P.vel.set(0, 0, 0); P.setState('foot'); G.clock = (G.clock + 360) % 1440; for (let i = 0; i < 30; i++) G.traffic.populate(true); G.state = 'play'; G.ui.fade(false); G.missions.save(0); }, 3700); }
G.wasted = how => { if (G.state !== 'play') return; G.state = 'dead'; setback(how === 'drown' ? 'DROWNED' : 'FLATLINED', how === 'drown' ? 'Calder never learned to swim.' : 'Clinic fee: $100', 100, p => p.x, true); };
G.busted = () => { if (G.state !== 'play') return; const P = G.player; if (P.vehicle) P.exitNow(); P.setState('busted'); G.state = 'busted'; setback('BUSTED', 'Weapons seized. Bail: $200', 200, p => p.x + 40, true); };

let last = 0, slow = 0;
function loop(now) {
  requestAnimationFrame(loop); const raw = G.raw = Math.min(.25, (now - last) / 1000); last = now; step(Math.min(.05, raw)); adapt(raw);
}
function step(dt) {
  const t0 = performance.now(), I = G.input, S = G.state; I.poll(); G.tick++;
  if (I.hit('debug')) G.ui.toggleDebug(); if (I.hit('pause')) { if (S === 'play') G.pause(); else if (S === 'pause') G.resume(); } if (S === 'play' && I.hit('radio')) G.audio.nextStation();
  if (S === 'play') { G.ui.wheel(I.down('wheel') && !G.player.vehicle); if (G.ui.wheelOpen) { G.ui.wheelMove(I.dx, I.dy); I.dx = I.dy = 0; dt *= .15; } }
  I.digit = I.curDigit; if (S !== 'pause' && S !== 'lost') simulate(dt, S); I.flush(); G.audio.update();
  G.people.begin(); const c = G.camera.position; for (const h of G.humans) if (!(h === G.player && (h.vehicle && h.state !== 'exiting' || h.scoped)) && (h.pos.x - c.x) ** 2 + (h.pos.z - c.z) ** 2 < 14400) G.people.draw(h); G.people.end();
  G.cpu += (performance.now() - t0 - G.cpu) * .1; if (G.headless) return; G.renderer.info.reset(); G.renderer.render(G.scene, G.camera); G.drawCalls = G.renderer.info.render.calls; G.drawTris = G.renderer.info.render.triangles;
}
function simulate(dt, S) {
  G.clockTotal += dt; G.clock = (G.clock + dt) % 1440; G.shakeAmt = Math.max(0, G.shakeAmt - dt * 1.5); const live = S === 'play' || S === 'dead' || S === 'busted';
  if (live) G.player.update(dt); else if (S === 'cutscene') { G.player.pose = ''; G.player.speed = 0; }
  if (S !== 'busy') { G.traffic.update(dt); if (S !== 'cutscene' && S !== 'title') G.police.update(dt); G.vehicles.update(dt); }
  if (live) { G.weapons.update(dt); G.missions.update(dt); } G.world.update(dt); G.fx.update(dt);
  if (S === 'cutscene') G.missions.scene?.(dt); else if (S === 'title') { const a = G.clockTotal * .05, p = G.world.spawn, y = Math.max(p.y + 30, G.world.ground(p.x + Math.sin(a) * 60, p.z + Math.cos(a) * 60, 900) + 6); G.camera.position.set(p.x + Math.sin(a) * 60, y, p.z + Math.cos(a) * 60); G.camera.lookAt(p.x + Math.sin(a + 2) * 60, p.y + 9, p.z + Math.cos(a + 2) * 60); } else G.player.updateCamera(dt); if (S !== 'title') G.ui.update(dt);
}
/** Trade resolution for frame rate when the GPU falls behind, and climb back when it recovers. */
function adapt(raw) { slow += ((raw > (mobile ? .036 : .021) ? 1 : 0) - slow) * .02; const r = G.renderer.getPixelRatio(); if (G.tick % 90) return; if (slow > .55 && r > .7) G.renderer.setPixelRatio(Math.max(.7, r - .2)); else if (slow < .05 && r < G.maxRatio) G.renderer.setPixelRatio(Math.min(G.maxRatio, r + .1)); }
G.advance = (sec, dt = 1 / 30, each) => { G.headless = true; for (let t = 0; t < sec; t += dt) { each?.(); step(dt); } G.headless = false; }; // deterministic stepping for tests
boot().catch(e => { console.error(e); document.getElementById('loadlabel').textContent = 'Could not start: ' + e.message; });
