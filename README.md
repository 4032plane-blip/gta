# Rustwater

An original open-world crime-action game for the browser: three districts, traffic, police heat, jobs and a full weapon set.
Plain HTML5, ES modules and Three.js (vendored). No build step, no CDN, and no downloaded art or audio: everything is generated in code.

## Run

    python3 -m http.server 8000      # any static server works
    # open http://localhost:8000

ES modules do not load from `file://`. For iPhone, serve the folder over HTTPS (GitHub Pages works).

| Keys | |
|---|---|
| WASD, mouse | move or drive, look; left button fires, right button aims |
| Shift, Space | sprint; jump or handbrake |
| F, Q (hold) | enter or leave a vehicle; weapon wheel |
| R, H, T | reload; horn or siren; radio |
| F3, Esc | debug overlay (FPS, draw calls, entities); pause and save |

Gamepads and touch are also supported.

## Structure

    index.html, style.css   page, HUD and menus
    js/main.js              loop, state machine, adaptive resolution
    js/world.js             map loading, materials, water, sky, props, navigation. Settings at the top
    js/city.js              the built-in city: streets, buildings, bridges, tunnel
    js/collision.js         triangle grid: ground, ray and push queries
    js/humans.js            instanced character rig and shared movement
    js/player.js            on-foot controller, vehicle entry, camera
    js/vehicles.js          vehicle table, handling, damage, pooling
    js/traffic.js           drivers and pedestrians on the street graph
    js/police.js            six heat tiers, arrests, roadblocks, helicopter
    js/weapons.js           weapons, projectiles, pickups, particles
    js/missions.js          jobs, races, frenzies, parcels, garages, saves
    js/ui.js, audio.js, input.js
    tools/optimize-map.mjs  GLB compressor

## Using your own GLB map

    cd tools && npm install && cd ..
    node --max-old-space-size=10000 tools/optimize-map.mjs input.glb assets/my_map.glb
    # open http://localhost:8000/?map=assets/my_map.glb

The loader reads Draco, KTX2, WebP, PNG and JPEG content, converts materials to matte Lambert, caps texture size, builds
collision, and estimates sea level, streets, spawn and garages. To correct those estimates, put `my_map.json` beside the GLB
with any key from `MAP` in `js/world.js`:

    { "scale": 1, "waterY": -7.5, "spawn": [0, 2, 0], "metres": 20, "garages": [[10, 2, 30]],
      "zones": [{ "name": "OLD TOWN", "x0": -500, "z0": -500, "x1": 0, "z1": 500 }] }

GLB files in `assets/` are ignored by git. Only publish maps you have the rights to distribute.

## Hooks

- Character models: replace `HumanRenderer.draw` in `js/humans.js`; every person already exposes `pose`, `phase`, `speed`, `aim` and `gun`.
- Textures: `makeMaterials` in `js/city.js`.
- New input devices: call `press`, `release` and set `stick` on `Input`.
- Tests: open with `?dev` to expose `G`; `G.advance(seconds)` steps the simulation without rendering.
