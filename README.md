# Port Verity

An open-world crime-action game in plain ES modules and Three.js (WebGL). No build step: serve the folder and open it.

```
node tools/serve.mjs 8080      # then open http://localhost:8080
npm test                       # collision and street-graph tests
```

The server listens on your network, so a phone on the same Wi-Fi can open `http://<your computer's address>:8080`.

URL options: `?q=low` or `?q=high` forces quality (phones default to low), `?touch` shows the touch controls, `?city=original` uses the small built-in district instead of the map file, `?test=1` skips the title screen.

## Controls

| Keys | |
|---|---|
| W A S D, mouse | Walk or drive, look |
| Left / right click | Attack / aim (scope with the sniper rifle) |
| Shift, Space | Sprint, jump (handbrake in a car) |
| F | Get in or out, take a car |
| E | Start a job |
| Tab, Q, mouse wheel, 1-0 | Weapons |
| R, H, C, N | Reload, horn or siren, car camera, radio |
| M, P, F3 | Map, pause, debug overlay |

On a touch screen: left thumb moves, steers or flies; drag elsewhere to look. Hold and drag the fire button to aim while shooting, tap the radar for the map, swipe or tap the weapon picture to change guns. Settings has slide, arrow or tilt steering, button size and strength, a left-handed layout, aim help and the flight stick direction.

A plane waits at the west end of the long runway at Verity Airfield. Keys: W and S set the throttle, A and D bank, the down arrow climbs, the up arrow dives. Let go and it levels out; close the throttle to land.

## Layout

```
index.html  style.css
src/
  main.js         boot, game loop, saves, wasted/busted, debug overlay
  config.js       quality settings and entity limits
  world.js        map loading, chunks, sky, water, lift bridge (calibration constants at the top)
  collision.js    triangle collision with a uniform grid
  navgraph.js     street graph, routes, traffic lights
  player.js       on foot, combat, camera, getting in and out
  characters.js   skinned people, animation, knockdown
  vehicles.js     vehicle table, handling, damage, explosions
  traffic.js      traffic and pedestrians
  police.js       wanted levels, units, helicopter, roadblocks
  weapons.js      weapon table, hits, projectiles
  missions.js     story, races, rampages
  pickups.js      pickups, hidden packages, Quick Coat garages
  trains.js       subway, elevated line, bridge gates
  plane.js        flight model and the airfield
  touch.js        touch controls, one layout each for walking, driving, the tank and flying
  props.js lights.js fx.js ui.js audio.js input.js testcity.js
assets/           what the game loads (about 16 MB)
tools/            scripts that made the assets; assets/raw/ (originals) is not in git
tests/            node --test
vendor/three/     Three.js and its loaders
```

## Using another map

1. Put the GLB at `assets/city.glb`. A file made by `tools/optimize-map.mjs` loads fastest; an ordinary GLB (Draco and KTX2 included) is split, downscaled and converted when it loads.
2. Set the constants at the top of `src/world.js`: `SCALE`, `SPAWN`, `SEA_LEVEL`, `ZONES`, garages, lift bridge.
   To keep street furniture breakable, run it twice: `node tools/optimize-map.mjs in.glb assets/city.glb --dump dump`, then `python3 tools/find-props.py dump props.json` (finds repeated lamps, signals, benches and so on; the shapes to look for are listed in `WANT`), then the first command again with `--props props.json`.
   Add `--windows tools/windows.json` so building windows light up at night. That file says where the windows are in each facade texture; its numbers are texture positions in the source model, so a different map needs its own list.
   Street lamps: `src/lights.js`. The 20-second reset of broken street furniture: `RESET` in `src/props.js`.
3. Rebuild the streets with `tools/raster-nav.mjs` and `tools/build-nav.py`. With the server running, `node tools/check-nav.cjs` (needs Playwright) then drives a probe along every lane, shifts lanes that hit something and drops blocked streets.

If the map fails to load, the game falls back to the built-in district.

## Adding things

- **Player model**: `python3 tools/build-hero.py model.glb assets` fits a rigged GLB with GTA-style joint names to the game's skeleton.
- **Vehicle**: a row in the table in `src/vehicles.js`, with its model packed by `tools/build-vehicles.py`.
- **Weapon**: a row in `src/weapons.js`, with its model packed by `tools/build-weapons.py`.
- **Mission**: an async function in `src/missions.js`. Await steps such as `m.reach(...)`, `m.kill(...)` and `m.lose()`; failing the job unwinds it.

## Assets

The code, story, names, sound, HUD and loading art are original. The map, people, animations, vehicles and weapon models were supplied separately and appear to come from commercial games or mods, with their logos and place names in some textures. Check that you have the rights before publishing or hosting them.

Player model: ["GTA III - Claude"](https://sketchfab.com/3d-models/gta-iii-claude-dff954eafb564b748d85d70218945fae) by "I eat tables" on Sketchfab, [CC BY-NC 4.0](http://creativecommons.org/licenses/by-nc/4.0/) (credit required, non-commercial), refitted to this game's skeleton.
