// All sound is synthesised with WebAudio: no samples, no downloads.
import { TOUCH } from './config.js';
const R = Math.random;
export class Audio {
  constructor() { this.ctx = null; this.vol = .8; this.music = .5; this.station = 0; this.last = {}; this.L = { x: 0, y: 0, z: 0, rx: 1, rz: 0 }; }
  /** Browsers only allow sound after a click or tap. */
  start() {
    if (this.ctx) { this.ctx.resume(); return; } const A = window.AudioContext || window.webkitAudioContext; if (!A) return; const c = this.ctx = new A(); this.out = c.createDynamicsCompressor(); this.master = c.createGain(); this.master.gain.value = this.vol; this.out.connect(this.master).connect(c.destination);
    const n = c.sampleRate * 2, b = this.noise = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = R() * 2 - 1;
    this.eng = this.voice('sawtooth', 'square', 420); this.sir = this.voice('triangle', null, 2200); this.chop = this.loop(300, .0001); this.wind = this.loop(500, .0001); this.city = this.loop(180, .02); this.skidN = this.loop(1500, .0001, 'bandpass'); this.rum = this.loop(110, .0001); this.water = this.loop(1200, .0001);
    this.mus = c.createGain(); this.mus.gain.value = 0; this.mus.connect(this.master); this.next = c.currentTime + .1; this.beat = 0;
  }
  voice(t1, t2, f) { const c = this.ctx, g = c.createGain(), q = c.createBiquadFilter(), o = c.createOscillator(); q.type = 'lowpass'; q.frequency.value = f; g.gain.value = 0; o.type = t1; o.connect(q); let p = null; if (t2) { p = c.createOscillator(); p.type = t2; const k = c.createGain(); k.gain.value = .4; p.connect(k).connect(q); p.start(); } q.connect(g).connect(this.out); o.start(); return { o, p, q, g }; }
  loop(f, v, type = 'lowpass') { const c = this.ctx, s = c.createBufferSource(), q = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true; q.type = type; q.frequency.value = f; g.gain.value = v; s.connect(q).connect(g).connect(this.out); s.start(); return { s, q, g }; }
  set(p, v, t = .06) { p.setTargetAtTime(v, this.ctx.currentTime, t); }
  /** Distance and stereo for a world position. Returns null when out of earshot or repeated too fast. */
  place(p, range = 90, key, gap = .03) { if (!this.ctx) return null; const now = this.ctx.currentTime; if (key) { if (now - (this.last[key] || -1) < gap) return null; } if (!p) { if (key) this.last[key] = now; return { v: 1, pan: 0 }; } const x = p.x - this.L.x, z = p.z - this.L.z, y = (p.y || 0) - this.L.y, d = Math.hypot(x, y, z); if (d > range) return null; if (key) this.last[key] = now; return { v: Math.min(1, 7 / (d + 5)) * (1 - d / range) + .02, pan: Math.max(-.8, Math.min(.8, (x * this.L.rx + z * this.L.rz) / (d + 4))) }; }
  end(q, node) { const c = this.ctx; if (c.createStereoPanner && q.pan) { const p = c.createStereoPanner(); p.pan.value = q.pan; node.connect(p).connect(this.out); } else node.connect(this.out); }
  burst(q, { f = 1000, f1 = f, t = .2, v = .5, type = 'lowpass', Q = .7, a = .001 }) { const c = this.ctx, n = c.currentTime, s = c.createBufferSource(), l = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; l.type = type; l.Q.value = Q; l.frequency.setValueAtTime(f, n); l.frequency.exponentialRampToValueAtTime(Math.max(30, f1), n + t); g.gain.setValueAtTime(.0001, n); g.gain.linearRampToValueAtTime(v * q.v, n + a); g.gain.exponentialRampToValueAtTime(.0001, n + t); s.connect(l).connect(g); this.end(q, g); s.start(n, R() * 1.5, t + .05); }
  tone(q, { f = 440, f1 = f, t = .2, v = .3, type = 'sine', at = 0, a = .004 }) { const c = this.ctx, n = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, n); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), n + t); g.gain.setValueAtTime(.0001, n); g.gain.linearRampToValueAtTime(v * q.v, n + a); g.gain.exponentialRampToValueAtTime(.0001, n + t); o.connect(g); this.end(q, g); o.start(n); o.stop(n + t + .02); }
  shot(id, p) { const q = this.place(p, 200, 'shot' + id, .035); if (!q) return; const k = { pistol: [2600, .16, .55], uzi: [3200, .09, .4], shotgun: [1300, .34, .85], ak47: [2000, .17, .6], m16: [2700, .13, .5], sniper: [1700, .55, .95], rocket: [700, .7, .8], flame: [900, .16, .22] }[id] || [2000, .15, .5]; this.burst(q, { f: k[0], f1: 180, t: k[1], v: k[2] }); if (id !== 'flame') this.tone(q, { f: 170, f1: 45, t: k[1] * .8, v: k[2] * .7 }); }
  explosion(p) { const q = this.place(p, 420, 'boom', .05); if (!q) return; q.v = Math.min(1, q.v * 2); this.burst(q, { f: 900, f1: 50, t: 1.5, v: 1 }); this.tone(q, { f: 90, f1: 24, t: 1.1, v: 1 }); }
  crash(p, v) { const q = this.place(p, 120, 'crash', .07); if (!q) return; const k = Math.min(1, v / 16); this.burst(q, { f: 1900, f1: 200, t: .15 + k * .3, v: .3 + k * .6 }); this.tone(q, { f: 130, f1: 50, t: .18, v: .5 * k + .1, type: 'triangle' }); if (v > 8) this.glass(p); }
  glass(p) { const q = this.place(p, 80, 'glass', .15); if (!q) return; for (let i = 0; i < 5; i++) this.tone(q, { f: 2400 + R() * 4200, t: .08 + R() * .2, v: .07, at: R() * .12, type: 'triangle' }); this.burst(q, { f: 5000, f1: 3000, t: .2, v: .2, type: 'highpass' }); }
  thud(p) { const q = this.place(p, 70, 'thud', .06); if (q) { this.tone(q, { f: 110, f1: 45, t: .16, v: .8 }); this.burst(q, { f: 500, f1: 100, t: .12, v: .4 }); } }
  punch(p, h) { const q = this.place(p, 40, 'punch', .05); if (q) { this.burst(q, { f: h ? 900 : 1500, f1: 200, t: .09, v: .6 }); this.tone(q, { f: h ? 120 : 180, f1: 60, t: .1, v: .5 }); } }
  hit(p) { const q = this.place(p, 60, 'hit', .04); if (q) this.burst(q, { f: 800, f1: 160, t: .08, v: .4 }); }
  whoosh(p) { const q = this.place(p, 25, 'whoosh', .08); if (q) this.burst(q, { f: 500, f1: 1600, t: .16, v: .16, type: 'bandpass', a: .06 }); }
  ping(p) { const q = this.place(p, 60, 'ping', .05); if (q) this.tone(q, { f: 1900 + R() * 900, f1: 900, t: .11, v: .14, type: 'triangle' }); }
  pop(p) { const q = this.place(p, 80, 'pop', .1); if (q) { this.burst(q, { f: 1500, f1: 150, t: .25, v: .8 }); this.burst(q, { f: 4000, f1: 2000, t: 1, v: .12, type: 'highpass' }); } }
  clang(p) { const q = this.place(p, 80, 'clang', .08); if (q) { this.tone(q, { f: 420, f1: 300, t: .4, v: .25, type: 'square' }); this.tone(q, { f: 1130, f1: 980, t: .5, v: .14 }); this.burst(q, { f: 1800, f1: 300, t: .15, v: .5 }); } }
  wood(p) { const q = this.place(p, 60, 'wood', .06); if (q) { this.burst(q, { f: 1100, f1: 300, t: .16, v: .7, type: 'bandpass' }); this.tone(q, { f: 220, f1: 90, t: .1, v: .4, type: 'triangle' }); } }
  splash(p) { const q = this.place(p, 90, 'splash', .2); if (q) this.burst(q, { f: 700, f1: 2400, t: .8, v: .6, a: .05, type: 'bandpass' }); }
  horn(p, t = .4, f = 400) { const q = this.place(p, 90, 'horn' + f, t * .9); if (q) for (const k of [1, 1.26]) this.tone(q, { f: f * k, t, v: .13, type: 'sawtooth', a: .02 }); }
  scream(p, w) { const q = this.place(p, 55, 'scream', .5); if (!q) return; const f = (w ? 760 : 380) * (1 + R() * .25); this.tone(q, { f, f1: f * .6, t: .5, v: .12, type: 'sawtooth', a: .04 }); this.tone(q, { f: f * 2.02, f1: f * 1.3, t: .42, v: .05, type: 'triangle', a: .04 }); }
  door(p) { const q = this.place(p, 30, 'door', .15); if (q) { this.tone(q, { f: 140, f1: 60, t: .1, v: .5 }); this.burst(q, { f: 1200, f1: 300, t: .07, v: .3 }); } }
  step(v) { const q = this.place(null, 1, 'step', .1); if (q) this.burst(q, { f: 420 + R() * 200, f1: 140, t: .05, v: .05 + v * .012 }); }
  reload(t) { const q = this.place(null); if (q) { this.burst(q, { f: 2600, f1: 1200, t: .05, v: .25 }); setTimeout(() => this.ctx && this.burst(q, { f: 1900, f1: 700, t: .07, v: .35 }), t * 700); } }
  click() { const q = this.place(null, 1, 'click', .04); if (q) this.tone(q, { f: 900, f1: 600, t: .04, v: .1, type: 'square' }); }
  pickup() { const q = this.place(null); if (q) [660, 990].forEach((f, i) => this.tone(q, { f, t: .13, v: .15, at: i * .07, type: 'triangle' })); }
  star() { const q = this.place(null, 1, 'star', .3); if (q) [520, 390, 520].forEach((f, i) => this.tone(q, { f, t: .1, v: .1, at: i * .09, type: 'square' })); }
  spray() { const q = this.place(null); if (q) this.burst(q, { f: 4000, f1: 3200, t: 1.3, v: .22, type: 'highpass', a: .1 }); }
  check() { const q = this.place(null); if (q) this.tone(q, { f: 880, f1: 1320, t: .16, v: .18, type: 'triangle' }); }
  phone(p) { const q = this.place(p, 40, 'phone', 2.6); if (q) for (let i = 0; i < 8; i++) this.tone(q, { f: i % 2 ? 1200 : 1000, t: .05, v: .1, at: i * .055, type: 'square' }); }
  bell(p) { const q = this.place(p, 70, 'bell', .42); if (q) { this.tone(q, { f: 1250, t: .35, v: .12 }); this.tone(q, { f: 2510, t: .2, v: .05 }); } }
  jingle(ok) { const q = this.place(null); if (q) (ok ? [392, 523, 659, 784, 1046] : [392, 370, 311, 233]).forEach((f, i) => { this.tone(q, { f, t: .42, v: .2, at: i * .15, type: 'sawtooth' }); this.tone(q, { f: f / 2, t: .42, v: .15, at: i * .15, type: 'triangle' }); }); }
  rumble(p, v) { this.rumV = Math.max(this.rumV || 0, (this.place(p, 90)?.v || 0) * Math.min(1, v / 8)); }
  gush(p) { this.gushV = Math.max(this.gushV || 0, this.place(p, 50)?.v || 0); }
  siren(p) { const q = this.place(p, 170); if (q && q.v > (this.sirV || 0)) this.sirV = q.v; }

  // ------------------------------------------------------------ radio: three little generated stations
  static STATIONS = ['Harbour FM', 'Night Shift 98', 'Rust Belt Radio', 'Off'];
  tune(n) { this.station = (this.station + n + 4) % 4; return Audio.STATIONS[this.station]; }
  sched() {
    const c = this.ctx, S = [{ bpm: 104, root: 110, prog: [0, 0, 5, 3], sc: [0, 3, 5, 7, 10], w: 'square' }, { bpm: 84, root: 98, prog: [0, 8, 3, 10], sc: [0, 2, 3, 7, 8], w: 'triangle' }, { bpm: 132, root: 82.4, prog: [0, 0, 7, 5], sc: [0, 3, 5, 6, 7], w: 'sawtooth' }][this.station]; if (!S) { this.next = c.currentTime + .1; return; }
    while (this.next < c.currentTime + .15) { const t = this.next, i = this.beat++, st = i % 16, bar = Math.floor(i / 16), r = S.root * 2 ** (S.prog[bar % 4] / 12), o = (f, l, v, w, f1 = f) => { const a = c.createOscillator(), g = c.createGain(); a.type = w; a.frequency.setValueAtTime(f, t); a.frequency.exponentialRampToValueAtTime(f1, t + l); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0001, t + l); a.connect(g).connect(this.mus); a.start(t); a.stop(t + l); }, n = (f, l, v) => { const a = c.createBufferSource(), q = c.createBiquadFilter(), g = c.createGain(); a.buffer = this.noise; q.type = 'highpass'; q.frequency.value = f; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0001, t + l); a.connect(q).connect(g).connect(this.mus); a.start(t, R()); a.stop(t + l); };
      if (st % 8 === 0 || (this.station === 0 && st === 10)) o(130, .2, .7, 'sine', 42); if (st % 8 === 4) n(1500, .14, .3); if (st % 2 === 0) n(7000, .04, .1); if ([0, 3, 6, 8, 11, 14].includes(st)) o(r / 2, .22, .3, 'sawtooth'); if (st === 0) for (const k of [0, this.station === 2 ? 7 : 3, 7]) o(r * 2 * 2 ** (k / 12), 1.2, .07, S.w); const h = (bar * 7 + st * 13 + this.station * 5) % 11; if (h < 4 && bar % 4 !== 3) o(r * 4 * 2 ** (S.sc[(h + st) % 5] / 12), .2, .1, S.w); this.next += 60 / S.bpm / 4; }
  }
  update(dt, g) {
    if (!this.ctx) return; const cam = g.camera, y = g.player.camYaw, L = this.L; L.x = cam.position.x; L.y = cam.position.y; L.z = cam.position.z; L.rx = -Math.cos(y); L.rz = Math.sin(y); const v = g.player.vehicle, run = g.state === 'play';
    if (v && run && !v.dead) { const f = Math.abs(v.fwd), k = f / v.T.max, gear = Math.min(4, Math.floor(k * 5)), rpm = .28 + ((k * 5) % 1) * .5 + gear * .05 + Math.abs(v.throttle) * .12, b = v.T.mass > 2500 ? 42 : v.T.cls === 'bike' ? 95 : v.T.cls === 'sport' ? 72 : 58; this.set(this.eng.o.frequency, b * (1 + rpm * 2.1), .05); this.set(this.eng.p.frequency, b * .5 * (1 + rpm * 2.1), .05); this.set(this.eng.q.frequency, 260 + rpm * 900 + Math.abs(v.throttle) * 500); this.set(this.eng.g.gain, .09 + Math.abs(v.throttle) * .06); this.set(this.skidN.g.gain, v.sliding ? .13 : .0001); this.set(this.wind.g.gain, Math.min(.12, k * .1)); } else { this.set(this.eng.g.gain, 0); this.set(this.skidN.g.gain, .0001); this.set(this.wind.g.gain, .0001); }
    let near = null; for (const o of g.vehicles.list) if (o.siren && o.driver) this.siren(o.pos); const t = g.time; this.set(this.sir.o.frequency, 640 + 340 * Math.sin(t * (Math.floor(t / 5) % 2 ? 2.2 : 9)), .02); this.set(this.sir.g.gain, run ? Math.min(.09, (this.sirV || 0) * .16) : 0, .1); this.sirV = 0;
    const h = g.police.heli, q = h && this.place(h.pos, 180); this.set(this.chop.g.gain, q && run ? Math.min(.5, q.v * 1.5) * (.55 + .45 * Math.sin(t * 75)) : .0001, .01); this.set(this.rum.g.gain, run ? (this.rumV || 0) * .8 : .0001, .15); this.rumV = 0; this.set(this.water.g.gain, run ? (this.gushV || 0) * .25 : .0001, .1); this.gushV = 0; this.set(this.city.g.gain, run ? .02 : .0001);
    this.set(this.mus.gain, v && run && !v.dead && v.T.cls !== 'tank' ? this.music * .32 : 0, .2); if (v && run) this.sched(); else this.next = this.ctx.currentTime + .1; if (this.master.gain.value !== this.vol) this.set(this.master.gain, this.vol);
  }
  suspend(on) { if (this.ctx) on ? this.ctx.suspend() : this.ctx.resume(); }
}
