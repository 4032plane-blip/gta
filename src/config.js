// Shared tunables. World-specific constants (scale, spawn, sea level) live at the top of world.js.
const q = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
const nav = typeof navigator === 'undefined' ? { userAgent: '', maxTouchPoints: 0 } : navigator;
export const TOUCH = q.has('touch') || (/iPhone|iPad|Android/i.test(nav.userAgent) || (nav.maxTouchPoints > 1 && /Mac/.test(nav.userAgent)));
export const QUALITY = q.get('q') || (TOUCH ? 'low' : 'high');
const LOW = QUALITY === 'low';
export const CFG = {
  LOW,
  PIXEL_RATIO: LOW ? 1.25 : 1.5,
  VIEW_DIST: LOW ? 330 : 620,        // metres; fog hides the edge
  LOD_DIST: LOW ? 130 : 260,         // beyond this only a cell's big triangles are drawn
  TEX_HALF: LOW,                     // halve 128/256px tiles (about 55 MB VRAM instead of 145 MB)
  MAX_TRAFFIC: LOW ? 9 : 18, MAX_PARKED: LOW ? 5 : 10, MAX_PEDS: LOW ? 12 : 26,
  SPAWN_MIN: 70, SPAWN_MAX: LOW ? 130 : 180, DESPAWN: LOW ? 170 : 230,
  PARTICLES: LOW ? 500 : 1400,
  GRAVITY: 20, DAY_MINUTES: 24,      // one in-game day in real minutes
  MAX_DT: 1 / 20,
};
