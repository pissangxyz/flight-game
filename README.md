# Langit Nusantara — Island Hopper

[![make.fun · best-flight-game-20261126-0057](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/pissangxyz/flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/pissangxyz/flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)

**Langit Nusantara — Island Hopper** is an original 3D flight game: fly the bush
plane *Elang Laut* across the volcanic archipelago of Kepulauan Senja. Thread
eight golden rings over the volcano, the islets and the open sea, watch your
fuel, then bring her home to Runway 27. A gentle touchdown tops the tanks up.

Entry for the [make.fun "Make the best flight game" bounty](https://make.fun/bounty/best-flight-game-20261126-0057).

## Play

```sh
cd game && python3 -m http.server 8000
```

Then open http://localhost:8000 in desktop Chrome. Fully offline — every
script, library, sound and font is a file under `game/`, zero network requests.

| Key | Action |
| --- | ------ |
| W / ↑ · S / ↓ | pitch up / down |
| A / ← · D / → | bank left / right |
| SHIFT / CTRL | throttle up / down |
| Mouse | look / steer (drag) |
| C | chase / cockpit camera |
| P | pause |
| M | mute |
| R | fly again after a crash or landing |

## What's inside

- `game/index.html` — page, HUD (airspeed, altitude, vertical speed, heading
  tape, throttle, fuel, score, rings, attitude indicator) and overlays.
- `game/src/main.js` — game loop, chase/cockpit camera, photo-mode staging.
- `game/src/terrain.js` — procedural archipelago: seeded islands, volcano with
  crater, sea, sky dome, sun and clouds.
- `game/src/aircraft.js` — the *Elang Laut* bush plane (built from primitives)
  and its flight model: lift, stall, ground effect, landing and crash checks.
- `game/src/course.js` — Runway 27 and the eight golden rings of the sortie.
- `game/src/hud.js` — instruments, heading tape, messages and banners.
- `game/src/audio.js` — WebAudio synth engine drone, wind, ring chimes.
- `game/src/input.js` — keyboard + mouse controls.
- `game/src/util.js` — seeded randomness, value noise, math helpers.
- `game/vendor/three.module.min.js` — Three.js r160, vendored.
- `main.ts` — Node 22 entrypoint: copies `game/` + `screenshots/` to the
  output dir and writes `dossier.json` with the vendored make.fun library.
- `screenshots/` — four real renders of the game (cover first).

## Rules of the sortie

- Thread all 8 rings in order — each one is +100 points.
- Fuel burns with throttle; land gently on Runway 27 to refuel.
- Run out of fuel, stall into the sea, or fly into terrain and the sortie ends.
- Land on Runway 27 after the last ring to complete the flight (+time bonus).

Original idea, art, sounds and names — no commercial game copied.
