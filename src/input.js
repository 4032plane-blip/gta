// Keyboard + mouse + touch, folded into one set of named actions.
import { TOUCH } from './config.js';
const KEYS = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  ShiftLeft: 'sprint', ShiftRight: 'sprint', Space: 'jump', KeyF: 'enter', Enter: 'enter', KeyE: 'action', KeyQ: 'prev', KeyR: 'reload', Tab: 'wheel', KeyH: 'horn', KeyC: 'camera', KeyN: 'radio',
  Escape: 'pause', KeyP: 'pause', Backquote: 'debug', F3: 'debug', KeyM: 'map', ControlLeft: 'fire', KeyL: 'look',
};
export class Input {
  constructor(el) {
    this.el = el; this.down = new Set(); this.pressed = new Set(); this.mx = 0; this.my = 0; this.wheel = 0; this.stick = { x: 0, y: 0 }; this.touch = TOUCH; this.enabled = true; this.sens = .0024;
    addEventListener('keydown', e => { const a = KEYS[e.code]; if (e.code.startsWith('Digit')) this.pressed.add('slot' + e.code.slice(5)); if (!a) return; if (['Tab', 'Space', 'F3'].includes(e.code) || e.code.startsWith('Arrow')) e.preventDefault(); if (!e.repeat) this.pressed.add(a); this.down.add(a); });
    addEventListener('keyup', e => { const a = KEYS[e.code]; if (a) this.down.delete(a); });
    addEventListener('blur', () => this.reset());
    el.addEventListener('mousedown', e => { if (TOUCH) return; if (document.pointerLockElement !== el) { this.lock(); return; } const a = e.button === 2 ? 'aim' : 'fire'; this.down.add(a); this.pressed.add(a); });
    addEventListener('mouseup', e => this.down.delete(e.button === 2 ? 'aim' : 'fire'));
    addEventListener('mousemove', e => { if (document.pointerLockElement === el) { this.mx += e.movementX; this.my += e.movementY; } });
    addEventListener('wheel', e => { this.wheel += Math.sign(e.deltaY); }, { passive: true }); addEventListener('contextmenu', e => e.preventDefault());
    document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && this.onUnlock) this.onUnlock(); });
    if (TOUCH) this.setupTouch();
  }
  lock() { if (!TOUCH) { const p = this.el.requestPointerLock?.(); p?.catch?.(() => {}); } }
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); }
  reset() { this.down.clear(); this.pressed.clear(); this.stick.x = this.stick.y = 0; }
  is(a) { return this.down.has(a); }
  hit(a) { return this.pressed.has(a); }
  get x() { return this.stick.x || (this.is('right') ? 1 : 0) - (this.is('left') ? 1 : 0); }
  get y() { return this.stick.y || (this.is('up') ? 1 : 0) - (this.is('down') ? 1 : 0); }
  endFrame() { this.pressed.clear(); this.mx = this.my = this.wheel = 0; }
  setupTouch() {
    const ui = document.getElementById('touch'), knob = document.getElementById('knob'), base = document.getElementById('stick'); ui.hidden = false; let sid = null, sx = 0, sy = 0; const looks = new Map();
    for (const b of ui.querySelectorAll('[data-a]')) {
      const a = b.dataset.a, on = e => { e.preventDefault(); e.stopPropagation(); this.down.add(a); this.pressed.add(a); b.classList.add('on'); }, off = e => { e.preventDefault(); this.down.delete(a); b.classList.remove('on'); };
      b.addEventListener('touchstart', on, { passive: false }); b.addEventListener('touchend', off); b.addEventListener('touchcancel', off);
    }
    const move = e => { for (const t of e.changedTouches) {
      if (t.identifier === sid) { let x = (t.clientX - sx) / 48, y = (sy - t.clientY) / 48; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } this.stick.x = Math.abs(x) < .12 ? 0 : x; this.stick.y = Math.abs(y) < .12 ? 0 : y; knob.style.transform = `translate(${x * 40}px,${-y * 40}px)`; }
      const l = looks.get(t.identifier); if (l) { this.mx += (t.clientX - l.x) * 2.2; this.my += (t.clientY - l.y) * 2.2; l.x = t.clientX; l.y = t.clientY; }
    } if (e.cancelable) e.preventDefault(); };
    const end = e => { for (const t of e.changedTouches) { if (t.identifier === sid) { sid = null; this.stick.x = this.stick.y = 0; knob.style.transform = ''; } looks.delete(t.identifier); } };
    const start = e => { for (const t of e.changedTouches) { if (t.clientX < innerWidth * .42 && sid === null) { sid = t.identifier; sx = t.clientX; sy = t.clientY; base.style.left = sx - 60 + 'px'; base.style.top = sy - 60 + 'px'; base.style.bottom = 'auto'; } else looks.set(t.identifier, { x: t.clientX, y: t.clientY }); } e.preventDefault(); };
    this.el.addEventListener('touchstart', start, { passive: false }); this.el.addEventListener('touchmove', move, { passive: false }); this.el.addEventListener('touchend', end); this.el.addEventListener('touchcancel', end);
  }
}
