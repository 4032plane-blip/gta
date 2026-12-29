// The player: controls on foot and at the wheel, camera, combat, getting in, out and carjacking.
import * as THREE from 'three';
import { CFG, TOUCH } from './config.js';
import { Character, wrap } from './characters.js';
import { WEAPONS, ORDER } from './weapons.js';
const V = new THREE.Vector3(), D = new THREE.Vector3(), E = new THREE.Vector3(), HEAD = new THREE.Vector3(), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export class Player extends Character {
  constructor(game) { super(game, 'hero'); this.isPlayer = true; this.camYaw = 0; this.camPitch = .12; this.camDist = 4; this.zoom = 1; this.fov = 62; this.view = 0; this.cash = 0; this.fresh(); }
  fresh() { this.ammo = { fist: 1 }; this.clip = {}; this.stamina = 100; this.maxStamina = 100; this.combo = 0; this.comboT = 0; this.cool = 0; this.reloadT = 0; this.aimHold = 0; this.shotAtCop = 0; this.freeLook = 0; this.walkTo = null; }
  revive(x, y, z, yaw) { const c = this.cash; this.leaveVehicle(true); this.reset('hero'); this.fresh(); this.cash = c; this.pos.set(x, y, z); this.groundY = y; this.yaw = this.camYaw = yaw; this.camPitch = .12; this.snapCam = true; this.game.scene.add(this.mesh); }
  speed_() { return this.vehicle ? this.vehicle.speed : this.speed; }
  get at() { return this.vehicle ? this.vehicle.pos : this.pos; }
  // ------------------------------------------------------------ inventory
  give(id, rounds) { const w = WEAPONS[id], had = !!this.ammo[id]; if (w.melee) this.ammo[id] = 1; else { this.ammo[id] = Math.min(999, (this.ammo[id] || 0) + (rounds ?? w.box)); if (!had) this.clip[id] = Math.min(w.mag, this.ammo[id]); } if (!had && this.state === 'foot' && (this.weapon === 'fist' || w.slot > (WEAPONS[this.weapon]?.slot ?? 0)) && !this.aiming) this.select(id); }
  owned() { return ORDER.filter(k => this.ammo[k] > 0); }
  select(id) { if (!(this.ammo[id] > 0) || id === this.weapon) return; this.equip(id); if (this.state === 'drive' && this.wmesh) this.wmesh.visible = false; this.reloadT = 0; this.flinch = null; this.cool = .15; this.zoom = 1; this.game.audio.click(); }
  cycle(n) { const o = this.owned(), i = o.indexOf(this.weapon); this.select(o[(i + n + o.length) % o.length]); }
  spend(id) { this.clip[id]--; this.ammo[id]--; if (this.ammo[id] <= 0) { delete this.ammo[id]; delete this.clip[id]; const o = this.owned(); setTimeout(() => { if (this.weapon === id) this.equip(o[o.length - 1]); }, 350); } else if (this.clip[id] <= 0) this.reload(); }
  reload() { const id = this.weapon, w = WEAPONS[id]; if (!w.mag || w.thrown || this.reloadT > 0 || (this.clip[id] ?? 0) >= w.mag || this.ammo[id] <= (this.clip[id] ?? 0)) return; this.reloadT = w.reload; this.flinch = { n: w.two ? 'reloadRifle' : 'reloadPistol', t: 0, d: w.reload }; this.game.audio.reload(w.reload); }
  // ------------------------------------------------------------ events
  onHurt(n, by, how) { this.game.ui.pain(n); this.game.fx.shake(Math.min(.5, n * .012)); this.lastHurt = this.game.time; }
  onDeath(by, how) { this.game.wasted(how); }
  killed(how) { this.hurt(9999, null, how); }

  update(dt, inp) {
    const g = this.game, free = this.body(dt); if (this.cool > 0) this.cool -= dt; if (this.comboT > 0) this.comboT -= dt; else this.combo = 0; if (this.aimHold > 0) this.aimHold -= dt;
    if (this.reloadT > 0 && (this.reloadT -= dt) <= 0) { const w = WEAPONS[this.weapon]; this.clip[this.weapon] = Math.min(w.mag, this.ammo[this.weapon] || 0); }
    if (g.world.drowning(this.at) && !this.vehicle && !this.dead) { g.fx.splash(this.pos.x, g.world.seaY, this.pos.z); g.audio.splash(this.pos); this.drown(); }
    if (inp && !g.frozen) this.aimView(dt, inp); if (!free || !inp || g.frozen) { if (this.state === 'foot' && !this.dead) { this.aiming = false; this.strafing = false; this.move(dt, 0, 0); } if (this.vehicle && g.frozen) { this.vehicle.power = 0; this.vehicle.stickX = this.vehicle.stickY = 0; this.vehicle.throttle = 0; this.vehicle.brake = 1; } return; }
    if (this.state === 'drive') this.drive(dt, inp); else this.foot(dt, inp);
  }
  aimView(dt, inp) {
    const s = inp.sens * (this.scoped ? .22 / this.zoom : this.aiming ? .6 : 1); this.camYaw = wrap(this.camYaw - inp.mx * s); this.camPitch = clamp(this.camPitch + inp.my * s * (this.vehicle ? .6 : .85), -1.1, 1.25); if (inp.mx || inp.my) this.freeLook = 1.4; else this.freeLook -= dt;
    if (this.vehicle?.T.cls === 'plane') { const v = this.vehicle, k = this.freeLook > 0 ? 0 : 1 - Math.exp(-3.4 * dt); this.camYaw = wrap(this.camYaw + wrap(v.yaw - this.camYaw) * k); this.camPitch += (.17 - v.pitch * .75 - this.camPitch) * k; } else if (this.vehicle) { const v = this.vehicle, y = v.fwd < -2.5 ? v.yaw + Math.PI : v.yaw, k = this.freeLook > 0 ? 0 : 1 - Math.exp(-2.6 * dt * Math.min(1, v.speed / 5)); this.camYaw = wrap(this.camYaw + wrap(y - this.camYaw) * k); this.camPitch += (.16 - this.camPitch) * k; }
  }
  /** What the crosshair points at. */
  aimPoint(out) { const c = this.game.camera, d = c.getWorldDirection(D), h = this.game.weapons.trace(c.position, d, 300, this, this.camDist + (this.vehicle ? 2 : .3)); return out.set(h.x, h.y, h.z); }
  /** Soft lock: nearest target close to where the camera looks. */
  assist(cone, range) { let b = null, s = cone; const g = this.game; g.actors(a => { if (a === this || a.dead || a.gone || (!a.cop && !a.mission && a.brain !== 'fight' && g.police.stars > 0)) return; const p = a.vehicle ? a.vehicle.pos : a.pos, x = p.x - this.pos.x, z = p.z - this.pos.z, d = Math.hypot(x, z); if (d > range || d < .5) return; const q = Math.abs(wrap(Math.atan2(x, z) - this.camYaw)) + d * .004; if (q < s && g.world.clear(this.pos.x, this.pos.y + 1.5, this.pos.z, p.x, p.y + 1.2, p.z)) { s = q; b = a; } }); return b; }

  foot(dt, inp) {
    const g = this.game, w = WEAPONS[this.weapon], gun = !w.melee; let x = inp.x, y = inp.y; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    // weapon choice
    if (inp.wheel && !this.scoped) this.cycle(inp.wheel > 0 ? 1 : -1); if (inp.hit('prev')) this.cycle(-1); if (inp.hit('next')) this.cycle(1); if (inp.hit('reload')) this.reload(); for (let i = 0; i < 10; i++) if (inp.hit('slot' + i)) this.select(ORDER[(i + 9) % 10]);
    const firing = inp.is('fire'), aim = gun && (inp.is('aim') || (firing && !w.thrown) || this.aimHold > 0) && !this.attack; this.scoped = !!w.scope && inp.is('aim'); if (this.scoped && inp.wheel) this.zoom = clamp(this.zoom * (inp.wheel > 0 ? .8 : 1.25), 1, 3); if (firing && gun) this.aimHold = .45;
    if (TOUCH && aim && !this.scoped && g.settings.assist) { const t = this.assist(.6, 45); this.lockT = t && t === this.target ? this.lockT + dt : 0; this.target = t; if (t) { const p = t.vehicle ? t.vehicle.pos : t.pos, hand = performance.now() - (inp.lookAt || -1e4) < 180, k = 1 - Math.exp(-(hand ? .8 : this.lockT < .4 ? 10 : 5) * dt);          // snap on, then follow; a moving thumb always wins
      this.camYaw = wrap(this.camYaw + wrap(Math.atan2(p.x - this.pos.x, p.z - this.pos.z) - this.camYaw) * k); this.camPitch += (-Math.atan2(p.y + (t.state === 'down' ? .2 : 1.1) - this.pos.y - 1.5, Math.hypot(p.x - this.pos.x, p.z - this.pos.z)) - this.camPitch) * k; } }
    this.aiming = aim; this.strafing = aim; this.aimPitch = -this.camPitch + .03;
    // running
    const moving = l > .15, sprint = inp.is('sprint') && moving && !aim && this.stamina > 0 && !(this.tired > 0); if (sprint) { this.stamina = Math.max(0, this.stamina - dt * 9); if (this.stamina <= 0) this.tired = 2.5; } else { this.stamina = Math.min(this.maxStamina, this.stamina + dt * (moving ? 7 : 16)); if (this.tired > 0) this.tired -= dt; }
    let v = moving ? (aim ? 2.5 : sprint ? 8.4 : TOUCH && l < .55 ? 1.7 : 4.9) : 0; if (w.slot >= 8 && this.twoHand) v *= .78; if (this.attack) v *= this.attack.clip === 'throw' ? .4 : .22; const c = Math.cos(this.camYaw), s = Math.sin(this.camYaw), wx = s * y - c * x, wz = c * y + s * x;
    if (inp.hit('jump') && this.ground && !this.attack) { this.vel.y = 6.6; this.ground = false; this.stamina = Math.max(0, this.stamina - 3); this.airT = 5; }
    this.move(dt, wx * v, wz * v, this.ground ? 11 : 2); if (aim) this.face(this.camYaw, dt, 22); else if (moving && !this.attack) this.face(Math.atan2(wx, wz), dt, 11);
    if (this.ground && this.speed > .5) { this.stepT = (this.stepT || 0) + this.speed * dt; if (this.stepT > (this.speed > 6 ? 2.4 : 1.6)) { this.stepT = 0; g.audio.step(this.speed); } }
    // fighting
    if (w.melee) { this.combat = this.comboT > .1; if (inp.hit('fire') && !this.attack) { const t = this.assist(1.6, 3.2) || null; if (t) this.yaw = Math.atan2(t.pos.x - this.pos.x, t.pos.z - this.pos.z); else this.yaw = this.camYaw; g.weapons.swing(this, this.weapon, this.combo++); this.comboT = 2; } }
    else if (w.thrown) { if (inp.hit('fire') && this.cool <= 0 && !this.attack) { const d = g.camera.getWorldDirection(D).clone(); this.yaw = this.camYaw; g.weapons.toss(this, this.weapon, d); this.cool = w.rate; setTimeout(() => this.ammo[this.weapon] && this.spend(this.weapon), 380); } }
    else if (firing && (w.auto || inp.hit('fire') || this.wantShot) && this.cool <= 0 && this.reloadT <= 0) { if (this.aimW > .75) { this.wantShot = false; if ((this.clip[this.weapon] || 0) > 0) { this.aimPoint(V); if (this.scoped) { this.recoil = 0; } this.shoot(w, 1); } else this.reload(); } else this.wantShot = true; } else if (!firing) this.wantShot = false;
    if (inp.hit('enter')) this.enterNearest();
  }
  shoot(w, spread) { const id = this.weapon, g = this.game; g.weapons.fire(this, id, V, { spread: spread * (this.speed_() > 3 ? 1.5 : 1) * (inpAim(g) ? .7 : 1.15) }); this.cool = w.rate; this.camPitch -= w.kick * .011; this.camYaw += (Math.random() - .5) * w.kick * .009; g.fx.shake(w.kick * .035); this.spend(id); }

  // ------------------------------------------------------------ vehicles
  enterNearest() {
    const g = this.game, v = g.vehicles.nearest(this.pos.x, this.pos.z, 5.5, v => !v.dead && Math.abs(v.pos.y - this.pos.y) < 2.2 && v.speed < 7 && !(v.driver && v.T.cls === 'tank')); if (!v) return; const bike = v.T.cls === 'bike', o = v.driver, up = v.model.seat.y - .464; if (o?.dead) { v.driver = null; o.vehicle = null; o.leaveVehicle(true); }
    const lock = v.locked && !v.driver; if (lock) { v.locked = false; v.alarm = 11; } v.sleep = 0; if (v.driver) { v.driver.ai = null; if (v.ai) v.ai.halt = true; } const ai = v.ai; v.ai = null; v.throttle = 0; v.brake = 1; v.horn = 0;
    const finish = () => { if (v.dead || v.gone || this.dead) { this.state = 'foot'; return; } v.doorWant = 0; v.brake = 0; v.persist = false; v.parked = false; this.sit(v, 0); this.snapSoft = true; g.audio.door(v.pos); g.ui.car(v.T.name); g.missions.onEvent('enter', { vehicle: v }); if (['patrol', 'tacvan', 'bureau', 'troop', 'tank'].includes(v.key) && !v.mine) { v.mine = true; g.police.crime('jack', v.pos); if (v.key === 'tank') g.police.add(200); } };
    const jack = () => { const d = v.driver; if (!d) return; v.driver = null; d.vehicle = null; d.mesh.visible = true; d.passenger = false; g.police.crime(d.cop ? 'hitCop' : 'jack', v.pos); if (bike) { d.pos.y = v.pos.y; d.state = 'foot'; d.knock(Math.cos(v.yaw) * 3, 2, -Math.sin(v.yaw) * 3, 1.5); d.hurt(6, this, 'fist'); } else { d.state = 'foot'; d.runSeq(v, [{ clip: 'carJacked', rate: 1.25, up0: up, up1: 0 }], () => { d.brain = 'walk'; d.scare(this, 12); }); } g.audio.scream(v.pos, d.woman); for (const p of [...v.passengers]) { p.leaveVehicle(true); p.scare?.(this, 12); } };
    const go = () => {
      if (v.dead || v.gone) { this.state = 'foot'; return; } if (bike) { if (v.driver) jack(); this.runSeq(v, [{ clip: 'step', rate: 1.6 }], finish); return; }
      const steps = []; if (!v.door) steps.push({ clip: 'step', up0: 0, up1: up * .6 }); else steps.push({ clip: 'carOpen', door: 1, rate: 1.35, at: () => g.audio.door(v.pos) }); if (v.driver) steps.push({ clip: 'carPull', rate: 1.25, at: () => setTimeout(jack, 250) }); steps.push({ clip: 'carIn', rate: 1.1, up0: 0, up1: up }); if (v.door) steps.push({ clip: 'carShut', door: 0, rate: 1.4 }); this.runSeq(v, steps, finish);
    };
    // step up to the door first; slide there quickly if already close
    v.doorPoint(V); const d = Math.hypot(V.x - this.pos.x, V.z - this.pos.z); this.state = 'enter'; this.seq = null; const from = this.pos.clone(), T = Math.max(.12, Math.min(.9, d / 5.4)); let t = 0; this.play('run', { loop: true, fade: .1 }); this.body = dt => { t += dt; v.brake = 1; v.throttle = 0; v.doorPoint(V); const k = Math.min(1, t / T); let x = from.x + (V.x - from.x) * k, z = from.z + (V.z - from.z) * k; const s = Math.sin(v.yaw), c = Math.cos(v.yaw), lx = (x - v.pos.x) * c - (z - v.pos.z) * s, lz = (x - v.pos.x) * s + (z - v.pos.z) * c; if (Math.abs(lx) < v.T.wid / 2 + .4 && Math.abs(lz) < v.T.len / 2 + .4 && k < 1) { const out = lx > 0 || Math.abs(lz) < v.T.len * .3 ? v.T.wid / 2 + .45 : 0; if (out) { const q = (lx >= 0 ? out : -out) - lx; x += c * q; z -= s * q; } } this.face(Math.atan2(V.x - x || s, V.z - z || c), dt, 14); this.mesh.rotation.set(0, this.yaw, 0); this.pos.x = x; this.pos.z = z; const y = g.world.groundAt(x, this.pos.y, z, 1, 2); if (y) this.pos.y = this.groundY = y.y; if (k >= 1) { delete this.body; go(); } return false; };
  }
  exit() {
    const v = this.vehicle, g = this.game; if (!v) return; this.scoped = false; v.throttle = 0; if (v.speed > 9 || !v.grounded) { v.power = 0; const sp = v.vel.clone(); this.leaveVehicle(true); this.knock(sp.x * .8 + Math.cos(v.yaw) * 3, 2, sp.z * .8 - Math.sin(v.yaw) * 3, 1.3); this.hurt((sp.length() - 7) * 1.6, null, 'fall'); return; }
    v.brake = 1; const w = g.world, side = v.local(v.T.wid / 2 + .7, .9, v.model.seat.z, V), ok = w.clear(v.pos.x, v.pos.y + 1.1, v.pos.z, side.x, side.y + .2, side.z); if (!ok) { const o = v.local(-v.T.wid / 2 - .7, .9, v.model.seat.z, V).clone(); this.leaveVehicle(true); if (w.clear(v.pos.x, v.pos.y + 1.1, v.pos.z, o.x, o.y + .2, o.z)) { this.pos.set(o.x, o.y - .8, o.z); } else this.pos.set(v.pos.x, v.pos.y + v.T.hgt + .1, v.pos.z); this.ground = false; } else this.leaveVehicle(false); g.audio.door(v.pos); this.snapSoft = true; g.missions.onEvent('exit', { vehicle: v });
  }
  /** At the controls of the plane. Touch: stick and throttle lever. Keys: W and S set the throttle, A and D bank, the up and down arrows pitch. */
  pilot(dt, inp) {
    const v = this.vehicle, flip = this.game.settings.invert ? 1 : -1, y = inp.stick.y ? inp.stick.y * flip : (inp.is('dive') ? -1 : 0) + (inp.is('climb') ? 1 : 0), x = inp.x; v.stickX += (x - v.stickX) * Math.min(1, dt * 7); v.stickY += (y - v.stickY) * Math.min(1, dt * 7);
    if (inp.power !== null) v.power = inp.power; else v.power = clamp(v.power + ((inp.is('more') ? 1 : 0) - (inp.is('less') ? 1 : 0)) * dt * .7, 0, 1);
    if (inp.hit('camera')) this.view = (this.view + 1) % 3; if (inp.hit('enter')) this.exit(); if (v.dead) this.leaveVehicle(true);
  }
  drive(dt, inp) {
    if (this.vehicle.T.cls === 'plane') return this.pilot(dt, inp); const v = this.vehicle, g = this.game; const x = inp.x, y = inp.pedal || (TOUCH ? (inp.is('up') ? 1 : 0) - (inp.is('down') ? 1 : 0) : inp.y); v.steer += (x - v.steer) * Math.min(1, dt * (Math.abs(x) > .05 ? 5.5 : 9)); v.throttle = v.T.cls === 'tank' ? y * .9 : y; v.brake = 0; v.hand = inp.is('jump'); if (v.flat) v.steer += Math.sin(g.time * 13) * .02 * Math.min(1, v.speed / 8);
    if (inp.hit('horn')) { if (v.T.siren) v.siren = !v.siren; } if (inp.is('horn') && !v.T.siren) { v.horn = .2; g.audio.horn(v.pos, .18, v.T.mass > 2500 ? 260 : 400); g.traffic.peds.forEach(p => { if (p.state === 'foot' && !p.dead && p.brain === 'walk' && Math.hypot(p.pos.x - v.pos.x, p.pos.z - v.pos.z) < 7) { p.path = { x: p.pos.x + (p.pos.x - v.pos.x), z: p.pos.z + (p.pos.z - v.pos.z) }; } }); }
    if (inp.wheel) this.cycle(inp.wheel > 0 ? 1 : -1); if (inp.hit('next')) this.cycle(1); if (inp.hit('reload')) this.reload();
    if (v.T.cls === 'tank') { const w = wrap(this.camYaw - v.yaw - v.turret.rotation.y); v.turret.rotation.y += clamp(w, -dt * 1.5, dt * 1.5); if (inp.hit('fire') && this.cool <= 0) { this.cool = 1.6; const q = v.yaw + v.turret.rotation.y; E.set(v.pos.x + Math.sin(q) * 4.3, v.pos.y + 1.95, v.pos.z + Math.cos(q) * 4.3); this.aimPoint(V); D.copy(V).sub(E).normalize(); D.x = Math.sin(q) * Math.hypot(D.x, D.z); D.z = Math.cos(q) * Math.hypot(D.x, D.z); g.weapons.launch('shell', E, D.normalize().multiplyScalar(70), this); g.audio.shot('rocket', v.pos); g.fx.muzzle(E.x, E.y, E.z); g.fx.shake(.45); } }
    else if (inp.is('fire') && ['uzi', 'pistol'].includes(this.weapon) && this.cool <= 0 && this.reloadT <= 0) { const w = WEAPONS[this.weapon], a = wrap(this.camYaw - v.yaw); if (Math.abs(a) < 2.7 && (w.auto || inp.hit('fire'))) { if (TOUCH) { const t = this.assist(.9, 40); if (t) { const p = t.vehicle ? t.vehicle.pos : t.pos; V.set(p.x, p.y + 1, p.z); } else this.aimPoint(V); } else this.aimPoint(V); if ((this.clip[this.weapon] || 0) > 0) { this.shoot(w, 1.4); this.play(a > 0 ? 'driveByL' : 'driveByR', { fade: .1, restart: false }); } else this.reload(); } }
    if (inp.hit('enter')) this.exit(); if (inp.hit('camera')) this.view = (this.view + 1) % 3;
    // turned over or wrecked
    if (v.dead) { this.leaveVehicle(true); }
  }

  // ------------------------------------------------------------ camera
  camera(dt) {
    const g = this.game, c = g.camera, v = this.vehicle, w = g.world; let dist, h, side = 0, fov = 62;
    if (v) { const big = v.T.len / 5; dist = [5.4, 8, .1][this.view] * (.55 + big * .45) + v.speed * .025; h = Math.max(1.25, v.T.hgt * .82); fov = 62 + Math.min(16, v.speed * .32); if (v.T.cls === 'plane') { dist = [12, 17, .1][this.view] + v.speed * .05; h = 2.9; } if (this.view === 2) { dist = .01; h = v.T.cls === 'bike' ? 1.5 : v.model.seat.y + .62; } }
    else { dist = this.aiming ? 1.95 : 3.7; h = this.state === 'down' ? .9 : 1.55; side = this.aiming ? .58 : 0; fov = this.scoped ? 17 / this.zoom : this.aiming ? 50 : 62; if (this.scoped) { dist = .01; side = 0; h = 1.62; } }
    const near = this.scoped || (v && this.view === 2); this.mesh.visible = near ? false : this.state === 'drive' ? v?.T.cls !== 'tank' : true;
    this.camH = this.camH === undefined || this.snapCam ? h : this.camH + (h - this.camH) * Math.min(1, dt * 7); this.camSide = (this.camSide || 0) + (side - (this.camSide || 0)) * Math.min(1, dt * 10); this.wantD = this.wantD === undefined || this.snapCam ? dist : this.wantD + (dist - this.wantD) * Math.min(1, dt * (near ? 30 : 6)); this.fov += (fov - this.fov) * Math.min(1, dt * 9); this.snapCam = false;
    const p = v ? v.pos : this.pos, sy = Math.sin(this.camYaw), cy = Math.cos(this.camYaw), sp = Math.sin(this.camPitch), cp = Math.cos(this.camPitch); if (!v) { this.smY = this.smY === undefined || Math.abs(this.smY - p.y) > 1.5 ? p.y : this.smY + (p.y - this.smY) * Math.min(1, dt * 14); } else this.smY = p.y;
    HEAD.set(p.x, this.smY + this.camH, p.z); if (v && this.view === 2) { v.local(v.model.seat.x * (v.T.cls === 'bike' ? 0 : 1), h, v.model.seat.z + .12, HEAD); } HEAD.x += -cy * this.camSide; HEAD.z += sy * this.camSide; if (this.camSide > .1) { D.set(-cy, 0, sy); const o = w.ray({ x: p.x, y: HEAD.y, z: p.z }, D, this.camSide + .25, null); if (o < this.camSide + .24) { HEAD.x = p.x - cy * Math.max(0, o - .25); HEAD.z = p.z + sy * Math.max(0, o - .25); } }
    D.set(-sy * cp, sp, -cy * cp); let d = this.wantD; if (!near) { const q = w.ray(HEAD, D, d + .35, null); if (q < d + .34) d = Math.max(.35, q - .3); for (const o of g.vehicles.list) { if (o === v) continue; const e = g.fxBox(o, HEAD, D, d); if (e < d) d = Math.max(.6, e - .2); } } this.camDist = this.camDist < d ? Math.min(d, this.camDist + dt * 9) : d; c.position.copy(HEAD).addScaledVector(D, this.camDist); const s = g.fx.shakeAmt; if (s > .01) { c.position.x += (Math.random() - .5) * s * .35; c.position.y += (Math.random() - .5) * s * .35; }
    if (c.position.y < w.seaY + .4 && w.isSea(c.position.x, c.position.z)) c.position.y = w.seaY + .4; E.copy(c.position).sub(D); c.lookAt(E); if (this.camDist < .9 && !near && !v) this.mesh.visible = false; if (Math.abs(c.fov - this.fov) > .02) { c.fov = this.fov; c.updateProjectionMatrix(); g.fx.setHeight(g.viewH, c.fov); }
  }
}
const inpAim = g => g.input.is('aim');
