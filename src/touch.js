// Touch controls. One layout each for walking and shooting, driving, the tank and flying; buttons that would do nothing are not shown.
const P = d => `<path d="${d}"/>`, svg = b => `<svg viewBox="0 0 24 24" aria-hidden="true">${b}</svg>`;
const I = {
  fire: '<circle cx="12" cy="12" r="3" class="f"/>' + P('M12 2v5M12 17v5M2 12h5M17 12h5'), punch: P('M6 11V8a2 2 0 0 1 4 0V7a2 2 0 0 1 4 0v1a2 2 0 0 1 4 0v6c0 4-2 6-6 6s-6-2-6-5zM10 8v4M14 8v4'), throw: '<circle cx="10" cy="15" r="6"/>' + P('M13 9l2-3h4M19 6l2-2'),
  aim: '<circle cx="12" cy="12" r="7"/>' + P('M12 3v5M12 16v5M3 12h5M16 12h5'), jump: P('M5 13l7-7 7 7M5 20l7-7 7 7'), reload: P('M20 12a8 8 0 1 1-2.500-5.800M20 3v5h-5'), car: P('M4 16v-4l2-5h12l2 5v4zM4 12h16M6 16v3M18 16v3'), exit: P('M13 4H5v16h8M10 12h11M17 8l4 4-4 4'), talk: P('M4 5h16v11h-9l-5 4v-4H4z'), plane: P('M12 2v20M12 8L2 14M12 8l10 6M12 19l-4 3M12 19l4 3'),
  hand: '<circle cx="12" cy="12" r="6"/>' + P('M12 9v4M12 15v.5M3.500 6a11 11 0 0 0 0 12M20.500 6a11 11 0 0 1 0 12'), horn: P('M4 10v4h3l7 5V5l-7 5zM17 9a4 4 0 0 1 0 6M19.500 6.500a8 8 0 0 1 0 11'), siren: P('M6 18v-6a6 6 0 0 1 12 0v6M4 18h16M12 2v2M3 6l2 1M21 6l-2 1'), pause: P('M8 5v14M16 5v14'), cam: P('M3 8h4l2-3h6l2 3h4v11H3z') + '<circle cx="12" cy="13" r="3.500"/>', radio: P('M9 18V5l11-2v13') + '<circle cx="6.500" cy="18" r="2.500"/><circle cx="17.500" cy="16" r="2.500"/>',
  left: P('M15 4l-8 8 8 8'), right: P('M9 4l8 8-8 8'), run: P('M6 15l6-6 6 6'),
};
// [action, classes, icon, spoken name, printed label, shown when]
const BUTTONS = [
  ['fire', 'fire look', 'fire', 'Fire', '', s => s.mode === 'foot' || s.mode === 'tank'], ['fire', 'dfire look', 'fire', 'Shoot from the car', '', s => s.mode === 'car' && s.driveby],
  ['aim', 'aim', 'aim', 'Aim', '', s => s.mode === 'foot' && s.gun], ['jump', 'jump', 'jump', 'Jump', '', s => s.mode === 'foot'], ['reload', 'reload', 'reload', 'Reload', '', s => (s.mode === 'foot' || (s.mode === 'car' && s.driveby)) && s.reload],
  ['enter', 'ctx enter', 'car', 'Get in', 'Get in', s => s.mode === 'foot' && !!s.near], ['action', 'ctx talk', 'talk', 'Start job', 'Job', s => s.mode === 'foot' && s.job], ['enter', 'exit', 'exit', 'Get out', 'Get out', s => s.mode !== 'foot' && s.canExit],
  ['down', 'pedal brake', null, 'Brake and reverse', 'Brake', s => s.mode === 'car' || s.mode === 'tank'], ['up', 'pedal gas', null, 'Accelerate', 'Gas', s => s.mode === 'car' || s.mode === 'tank'], ['jump', 'hand', 'hand', 'Handbrake', '', s => s.mode === 'car'], ['horn', 'horn', 'horn', 'Horn or siren', '', s => s.mode === 'car'],
  ['left', 'arrow al', 'left', 'Steer left', '', s => s.arrows], ['right', 'arrow ar', 'right', 'Steer right', '', s => s.arrows],
  ['pause', 'top', 'pause', 'Pause', '', () => true], ['camera', 'top', 'cam', 'Change camera', '', s => s.mode === 'car' || s.mode === 'plane'], ['radio', 'top', 'radio', 'Change radio station', '', s => s.mode === 'car' || s.mode === 'plane'],
];
const DEAD = .1, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), $ = s => document.querySelector(s);
export class TouchControls {
  constructor(input) {
    this.inp = input; this.opt = { steer: 'slide', lefty: false }; this.tracks = new Map(); this.s = { mode: 'foot' }; this.tilt = null; this.lever = 0; this.auto = false; const ui = this.ui = $('#touch'); ui.innerHTML = `<div id="gunhit" data-k="gun"></div><div id="maphit" data-k="map"></div><div id="stick"><i id="ring"></i><i id="knob"></i><b id="lock">${svg(I.run)}</b></div><div id="lever" data-k="lever" role="slider" aria-label="Throttle"><i></i><b></b><span>Throttle</span></div><div id="read"></div><div id="tops"></div>`; ui.hidden = false;
    const tops = ui.querySelector('#tops'); this.btns = BUTTONS.map(([a, cls, icon, name, label, show]) => { const b = document.createElement('button'); b.className = cls; b.dataset.a = a; b.dataset.k = 'btn'; b.setAttribute('aria-label', name); b.innerHTML = (icon ? svg(I[icon]) : '<u></u>') + (label ? `<span>${label}</span>` : ''); (cls === 'top' ? tops : ui).append(b); return { b, a, show, cls }; });
    this.stick = $('#stick'); this.knob = $('#knob'); this.lev = $('#lever'); this.read = $('#read');
    const o = { passive: false }; ui.addEventListener('touchstart', e => { this.start(e); }, o); ui.addEventListener('touchmove', e => { this.move(e); }, o); for (const k of ['touchend', 'touchcancel']) ui.addEventListener(k, e => { e.preventDefault(); this.onGesture?.(); this.end(e); }, o);
    addEventListener('deviceorientation', e => { if (e.beta === null) return; const r = Math.PI / 180, b = e.beta * r, g = e.gamma * r, ux = -Math.cos(b) * Math.sin(g), uy = Math.sin(b), A = (screen.orientation?.angle ?? window.orientation ?? 0) * r, m = Math.hypot(ux, uy); this.tilt = Math.sin(Math.atan2(-ux, uy) + A) * m; }); addEventListener('resize', () => { this.placed = 0; });
  }
  buzz() { try { navigator.vibrate?.(8); } catch { } }
  press(b, a) { this.inp.down.add(a); this.inp.pressed.add(a); b.classList.add('on'); this.buzz(); }
  release(b, a) { if (a !== 'aim') this.inp.down.delete(a); if (a !== 'aim') b.classList.remove('on'); }
  get slide() { return this.s.mode === 'car' && !this.s.arrows; }
  start(e) {
    e.preventDefault(); if (this.cut) { this.inp.pressed.add('action'); return; } if (this.wo) { const t = e.changedTouches[0], r = $('#wheel canvas').getBoundingClientRect(), x = t.clientX - r.left - r.width / 2, y = t.clientY - r.top - r.height / 2; if (Math.hypot(x, y) < r.width * .52) this.game.ui.wheelPick(x, y); this.game.closeWheel(true); return; } const W = innerWidth;
    for (const t of e.changedTouches) {
      const el = t.target.closest?.('[data-k]'), k = el?.dataset.k, q = { el, x: t.clientX, y: t.clientY, x0: t.clientX, y0: t.clientY, at: e.timeStamp };
      if (k === 'btn') {
        const a = el.dataset.a; q.kind = 'btn'; q.a = a; if (a === 'aim') { const on = !this.inp.down.has('aim'); if (on) this.press(el, a); else { this.inp.down.delete(a); el.classList.remove('on'); } q.kind = 'none'; } else { this.press(el, a); if (el.classList.contains('look')) q.kind = 'firelook'; if (el.classList.contains('pedal')) { q.kind = 'pedal'; this.pedal(q); } if (el.classList.contains('arrow')) q.kind = 'arrow'; }
      } else if (k === 'lever') { q.kind = 'lever'; q.v0 = this.lever; this.lev.classList.add('on'); this.throttle(q, true); } else if (k === 'gun') q.kind = 'gun'; else if (k === 'map') q.kind = 'map';
      else {
        const side = this.opt.lefty ? W - t.clientX : t.clientX, taken = [...this.tracks.values()].some(v => v.kind === 'stick'); if (side < W * .44 && !taken && !this.s.arrows) { q.kind = 'stick'; this.auto = false; this.stick.classList.remove('locked'); const r = this.stick.offsetWidth / 2; q.x0 = clamp(q.x0, r * .8, W - r * .8); q.y0 = clamp(q.y0, r, innerHeight - r * .8); this.stick.style.cssText = `left:${q.x0 - r}px;top:${q.y0 - r}px;right:auto;bottom:auto`; this.stick.classList.add('on'); this.push(q); } else q.kind = 'look';
      }
      this.tracks.set(t.identifier, q);
    }
  }
  move(e) {
    e.preventDefault(); for (const t of e.changedTouches) {
      const q = this.tracks.get(t.identifier); if (!q) continue; const dx = t.clientX - q.x, dy = t.clientY - q.y, dt = Math.max(4, e.timeStamp - q.at); q.x = t.clientX; q.y = t.clientY; q.at = e.timeStamp;
      if (q.kind === 'look' || q.kind === 'firelook') { const k = 1.7 + Math.min(1.6, Math.hypot(dx, dy) / dt * .9); this.inp.mx += dx * k; this.inp.my += dy * k; this.inp.lookAt = performance.now(); }      // slow drags aim finely, flicks turn fast
      else if (q.kind === 'stick') this.push(q); else if (q.kind === 'pedal' || q.kind === 'arrow') this.slip(q); else if (q.kind === 'lever') this.throttle(q);
      else if (q.kind === 'gun') { const X = q.x - q.x0, Y = q.y - q.y0; if (this.game?.wheelOpen) this.game.ui.wheelPick(X, Y); else if (!q.done && Math.abs(X) > 26 && Math.abs(X) > Math.abs(Y) * 1.6) { q.done = true; this.inp.pressed.add(X > 0 ? 'next' : 'prev'); this.buzz(); } else if (!q.done && Y > 26) { q.opened = true; this.inp.pressed.add('wheel'); q.x0 = q.x; q.y0 = q.y; } }
    }
  }
  end(e) {
    for (const t of e.changedTouches) {
      const q = this.tracks.get(t.identifier); if (!q) continue; this.tracks.delete(t.identifier); if (q.a && q.kind !== 'none') this.release(q.el, q.a); if (q.kind === 'pedal') { q.el.style.setProperty('--v', 0); this.inp.pedal = 0; for (const o of this.tracks.values()) if (o.kind === 'pedal' && o.a) this.pedal(o); } if (q.kind === 'lever') this.lev.classList.remove('on');
      if (q.kind === 'stick') { const i = this.inp; if (this.locking) { this.auto = true; i.stick.x = 0; i.stick.y = 1; i.down.add('sprint'); this.stick.classList.add('locked'); } else this.rest(); this.stick.classList.remove('on', 'reach', 'sprint'); this.stick.style.cssText = ''; this.knob.style.transform = ''; this.locking = false; }
      if (q.kind === 'gun' && !q.done) { if (!q.opened) this.inp.pressed.add('wheel'); else if (Math.hypot(q.x - q.x0, q.y - q.y0) > 24) this.game?.closeWheel(true); this.buzz(); } if (q.kind === 'map' && Math.hypot(q.x - q.x0, q.y - q.y0) < 16) this.inp.pressed.add('map');
    }
  }
  rest() { const i = this.inp; this.auto = false; i.stick.x = i.stick.y = 0; i.down.delete('sprint'); this.stick.classList.remove('locked'); }
  /** The thumb stick. On foot, pushing past the rim sprints and pushing to the arrow keeps running hands-free. In a car only sideways counts. */
  push(q) {
    const i = this.inp, R = this.stick.offsetWidth * .4, foot = this.s.mode === 'foot'; let x = (q.x - q.x0) / R, y = (q.y0 - q.y) / R; if (this.slide) y = 0; const l = Math.hypot(x, y), n = Math.max(1, l), k = l < DEAD ? 0 : (Math.min(1, l) - DEAD) / (1 - DEAD) / Math.min(1, l);
    this.knob.style.transform = `translate(${x / n * R}px,${-y / n * R}px)`; x = x / n * k; y = y / n * k; i.stick.x = foot ? x : Math.sign(x) * Math.abs(x) ** 1.35; i.stick.y = foot ? y : Math.sign(y) * Math.abs(y) ** 1.35;
    const up = foot && y > .6, run = foot && l > 1.25; this.locking = up && l > 2.1; if (run) i.down.add('sprint'); else i.down.delete('sprint'); this.stick.classList.toggle('sprint', run); this.stick.classList.toggle('reach', this.locking);
  }
  pedal(q) { const r = q.el.getBoundingClientRect(), v = clamp(1.05 - (q.y - r.top) / r.height * .75, .35, 1); q.el.style.setProperty('--v', v); this.inp.pedal = q.a === 'up' ? v : -v; }
  /** Slide a thumb from one pedal or arrow to its neighbour without lifting it. */
  slip(q) {
    const c = q.kind === 'pedal' ? '.pedal' : '.arrow', near = [...this.ui.querySelectorAll(c)].filter(b => !b.hidden).map(b => { const r = b.getBoundingClientRect(); return { b, d: Math.max(r.left - q.x, q.x - r.right, 0) + Math.max(r.top - q.y, q.y - r.bottom, 0) * .5 }; }).sort((a, b) => a.d - b.d)[0]; if (!near) return;
    if (near.b !== q.el && near.d < 4) { this.release(q.el, q.a); q.el.style.setProperty('--v', 0); q.el = near.b; q.a = near.b.dataset.a; this.press(q.el, q.a); } if (q.kind === 'pedal') this.pedal(q);
  }
  throttle(q, first) { const r = this.lev.getBoundingClientRect(), v = (r.bottom - 16 - q.y) / (r.height - 32); if (first) { q.off = Math.abs(v - this.lever) < .2 ? this.lever - v : 0; } let n = clamp(v + q.off, 0, 1); if (n < .05) n = 0; if (n > .96) n = 1; if ((n === 0 || n === 1) && this.lever !== n) this.buzz(); this.lever = n; this.inp.power = n; }
  clear() { for (const q of this.tracks.values()) if (q.el) { q.el.classList.remove('on'); q.el.style.setProperty('--v', 0); } this.tracks.clear(); this.rest(); this.inp.pedal = 0; this.inp.power = null; this.inp.down.delete('aim'); this.locking = false; this.stick.classList.remove('on', 'reach', 'sprint'); this.stick.style.cssText = ''; this.knob.style.transform = ''; for (const { b } of this.btns) b.classList.remove('on'); }
  options(o) { this.opt = o; this.ui.classList.toggle('lefty', !!o.lefty); this.ui.style.setProperty('--k', o.tsize ?? 1); this.ui.style.opacity = o.topac ?? .85; this.placed = 0; this.clear(); }
  /** iOS only hands out motion data after a tap and a yes. */
  async askTilt() { const D = window.DeviceOrientationEvent; if (!D) return false; if (D.requestPermission) try { return await D.requestPermission() === 'granted'; } catch { return false; } return true; }

  update(game, dt) {
    this.game = game; const p = game.player, v = p.vehicle, w = p.weapon, inp = this.inp, S = this.s, def = game.weapons.def(w), mode = v ? (v.T.cls === 'plane' ? 'plane' : v.T.cls === 'tank' ? 'tank' : 'car') : 'foot', cut = game.frozen || p.dead || $('#hud').classList.contains('cut'), talking = $('#hud').classList.contains('cut');
    if (cut !== this.cut_) { this.cut_ = cut; this.ui.classList.toggle('cut', cut); if (cut) this.clear(); } this.cut = talking; if ((game.wheelOpen || false) !== this.wo) { this.wo = game.wheelOpen || false; this.ui.classList.toggle('wo', this.wo); }
    if (mode !== S.mode || v !== this.v) { this.clear(); this.v = v; this.placed = 0; if (mode === 'plane') this.lever = v.power; this.tip(mode); }
    if (mode === 'plane') { if (inp.power === null) this.lever = v.power; } if (S.gun && !this.tipped?.gun && mode === 'foot') this.tip('gun'); if (inp.down.has('aim') && (w !== this.w || mode !== 'foot')) { inp.down.delete('aim'); this.ui.querySelector('.aim').classList.remove('on'); } this.w = w;
    if ((this.nt = (this.nt || 0) - dt) < 0) { this.nt = .15; this.near = !v && p.state === 'foot' ? game.vehicles.nearest(p.pos.x, p.pos.z, 5.5, o => !o.dead && Math.abs(o.pos.y - p.pos.y) < 2.2 && o.speed < 7 && !(o.driver && o.T.cls === 'tank')) : null; }
    const tilt = this.opt.steer === 'tilt' && this.tilt !== null; if (mode === 'car' && tilt && ![...this.tracks.values()].some(q => q.kind === 'stick')) { const a = Math.abs(this.tilt) - .035; inp.stick.x = a > 0 ? Math.sign(this.tilt) * Math.min(1, a / .42) : 0; }
    Object.assign(S, { mode, gun: !def.melee && !def.thrown, near: this.near, job: !!game.missions.near, driveby: ['uzi', 'pistol'].includes(w), reload: !def.melee && !def.thrown && p.reloadT <= 0 && (p.clip[w] || 0) < def.mag && (p.ammo[w] || 0) > (p.clip[w] || 0), canExit: mode !== 'plane' || (v.grounded && v.speed < 9) || v.burn > 0, arrows: mode === 'tank' || (mode === 'car' && this.opt.steer === 'buttons') });
    for (const o of this.btns) { const h = !o.show(S); if (o.b.hidden !== h) { o.b.hidden = h; if (h) { for (const [id, q] of this.tracks) if (q.el === o.b) { this.release(o.b, o.a); this.tracks.delete(id); } } } }
    this.set('m', mode + (this.slide ? ' slide' : ''), k => { this.ui.dataset.m = k; }); this.set('st', S.arrows || (mode === 'car' && tilt), k => { this.stick.hidden = k; }); this.set('lv', mode === 'plane', k => { this.lev.hidden = !k; });
    this.set('fi', def.melee ? 'punch' : def.thrown ? 'throw' : 'fire', k => { this.ui.querySelector('.fire').firstChild.outerHTML = svg(I[k]); }); this.set('en', this.near?.T.cls === 'plane' ? 'plane' : 'car', k => { this.ui.querySelector('.enter').firstChild.outerHTML = svg(I[k]); }); this.set('ho', !!v?.T.siren, k => { this.ui.querySelector('.horn').firstChild.outerHTML = svg(I[k ? 'siren' : 'horn']); });
    this.set('pw', mode === 'plane' ? Math.round(this.lever * 100) : -1, k => { this.lev.style.setProperty('--v', Math.max(0, k) / 100); this.lev.querySelector('b').textContent = k + '%'; }); this.set('sp', v ? Math.round(Math.abs(v.fwd) * 3.6) + ' km/h' + (mode === 'plane' ? `\n${Math.round(v.alt || 0)} m up` : '') : '', k => { this.read.textContent = k; });
    this.set('si', !!v?.siren, k => this.ui.querySelector('.horn').classList.toggle('lit', k)); this.stick.style.setProperty('--st', mode === 'foot' ? p.stamina / 100 : 0);
    if ((this.placed = (this.placed || 0) - dt) <= 0) { this.placed = 1; for (const [z, t] of [['#gunhit', '#gun'], ['#maphit', '#radar']]) { const r = $(t).getBoundingClientRect(), e = $(z).style; e.left = r.left + 'px'; e.top = r.top + 'px'; e.width = r.width + 'px'; e.height = r.height + 'px'; } }
  }
  set(k, v, f) { this.last ??= {}; if (this.last[k] !== v) { this.last[k] = v; f(v); } }
  /** Says once, the first time it matters, how each layout works. */
  tip(k) {
    this.tipped ??= (() => { try { return JSON.parse(localStorage.getItem('port-verity:tips')) || {}; } catch { return {}; } })(); if (this.tipped[k]) return; const t = { car: { slide: 'Slide your left thumb to steer. Press higher on a pedal for more.', buttons: 'Steer with the arrows. Press higher on a pedal for more.', tilt: 'Tilt the phone to steer. Press higher on a pedal for more.' }[this.opt.steer], tank: 'Drag to turn the turret. Fire shoots the cannon.', plane: `Raise the throttle all the way. At 80 km/h, ${this.opt.invert ? 'push the stick up' : 'pull the stick down'} to lift off.`, gun: 'Drag the fire button to aim while you shoot. Swipe the weapon picture to change guns.' }[k]; if (!t) return; this.tipped[k] = 1; try { localStorage.setItem('port-verity:tips', JSON.stringify(this.tipped)); } catch { } setTimeout(() => this.game.ui.hint(t, 8000), 900);
  }
}
