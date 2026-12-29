// Keyboard + mouse + touch, folded into one set of named actions.
import { TOUCH } from './config.js';
import { TouchControls } from './touch.js';
// the plane needs throttle and pitch apart, though both sets of keys steer a car
const FLIGHT = { KeyW: 'more', KeyS: 'less', ArrowUp: 'dive', ArrowDown: 'climb' };
const KEYS = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  ShiftLeft: 'sprint', ShiftRight: 'sprint', Space: 'jump', KeyF: 'enter', Enter: 'enter', KeyE: 'action', KeyQ: 'prev', KeyR: 'reload', Tab: 'wheel', KeyH: 'horn', KeyC: 'camera', KeyN: 'radio',
  Escape: 'pause', KeyP: 'pause', Backquote: 'debug', F3: 'debug', KeyM: 'map', ControlLeft: 'fire', KeyL: 'look',
};
export class Input {
  constructor(el) {
    this.el = el; this.down = new Set(); this.pressed = new Set(); this.mx = 0; this.my = 0; this.wheel = 0; this.stick = { x: 0, y: 0 }; this.pedal = 0; this.power = null; this.touch = TOUCH; this.enabled = true; this.sens = .0024;
    addEventListener('keydown', e => { const a = KEYS[e.code]; if (e.code.startsWith('Digit')) this.pressed.add('slot' + e.code.slice(5)); if (!a) return; if (['Tab', 'Space', 'F3'].includes(e.code) || e.code.startsWith('Arrow')) e.preventDefault(); if (!e.repeat) this.pressed.add(a); this.down.add(a); if (FLIGHT[e.code]) this.down.add(FLIGHT[e.code]); });
    addEventListener('keyup', e => { const a = KEYS[e.code]; if (a) this.down.delete(a); if (FLIGHT[e.code]) this.down.delete(FLIGHT[e.code]); });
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
  reset() { this.down.clear(); this.pressed.clear(); this.stick.x = this.stick.y = 0; this.ui?.clear(); }
  is(a) { return this.down.has(a); }
  hit(a) { return this.pressed.has(a); }
  get x() { return this.stick.x || (this.is('right') ? 1 : 0) - (this.is('left') ? 1 : 0); }
  get y() { return this.stick.y || (this.is('up') ? 1 : 0) - (this.is('down') ? 1 : 0); }
  endFrame() { this.pressed.clear(); this.mx = this.my = this.wheel = 0; }
  setupTouch() { this.ui = new TouchControls(this); }
}
