[![make.fun · best-flight-game-20261220-1200](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/Dantee92/skylantern-airmail-flight/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/Dantee92/skylantern-airmail-flight/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)

# ✉ SKYLANTERN AIRMAIL — Archipelago Flight

**12 ROUTES · 4 MODES · 3 AIRCRAFT · 24 BADGES**

A golden-hour mail-plane flight game for the make.fun bounty
[best-flight-game-20261220-1200](https://make.fun/bounty/best-flight-game-20261220-1200).
You are the archipelago's post pilot: thread the glowing lantern rings between
twelve tropical islands — volcanoes, rice terraces, lighthouses, fishing
villages — drop rescue crates through storm fronts, and grease the landing on
the destination island's little strip before the fuel runs out.

![Cover](screenshots/1-cover.jpg)

## How to play

| Control | Action |
| --- | --- |
| `W` / `S` or `Shift` / `Ctrl` | Throttle up / down |
| `◀` `▶` or `A` / `D` | Bank and turn (bank = turn!) |
| `▼` pull up · `▲` push down | Pitch, like a real yoke |
| `Q` / `E` | Rudder for fine alignment |
| `G` | Landing gear — down before you land |
| `F` | Flaps for slow, safe approaches |
| `Space` | Drop a rescue crate |
| `C` | Chase ⇄ cockpit camera |
| `P` pause · `M` mute · `B` brake | |
| 📱 Touch | Left joystick steers, right slider is throttle, big buttons for gear/flaps/drop/camera |
| 🖱 Mouse | Drag to steer |

Watch the giant HUD: altitude, speed, heading, fuel, hull, wind and the
objective banner always tell you the next job — *RING 3/8 → PULAU API* — with
distance, turn cue, compass strip and minimap. Stall too slow, run the tank
dry and glide, or come in hot and sideways: every ending has a readable cause.

First flight? Coach chips along the bottom teach the controls in context —
throttle, bank-to-turn, the ring banner, gear and flaps for landing — then
fade away. Thread a ring and it bursts into paper-lantern sparks; grease the
landing and the archipelago answers with rising lanterns over your debrief.
The whole game is graded in warm golden-hour light, sun glow and drifting
lanterns included, so the next ring always pops against sea and sky.

## Modes

- **✉ Campaign Routes** — 12 mail routes island to island, calm dawns to storm fronts, stars and a pilot logbook that persists.
- **◎ Ring Run** — timed sprint through extra lantern rings; beat par for three stars.
- **✚ Storm Rescue** — fly into the storm, parachute supply crates onto the marked village, then land.
- **☁ Free Flight** — golden-hour sightseeing over the whole archipelago, no pressure.

Three aircraft unlock with badges: the forgiving **KANCIL-2**, the storm-proof
**ELANG GT**, and the golden **GARUDA X**. 24 pilot-log badges track everything
from your first greased landing to landing on all twelve shores.

## Run it

No build, no dependencies, no network requests — plain ES modules and canvas.

```sh
node serve.ts          # http://localhost:8471/
# or open game/index.html through any static server
```

Screenshot poses are deterministic: `?shot=cover|storm|map|debrief&seed=1`
poses real game scenes; `?test=1` flies route 1 on autopilot and reports the
result as JSON. `node main.ts` packages `game/` + `screenshots/` and writes
the make.fun `dossier.json`.

## Source layout

```
game/index.html                  fullscreen canvas shell
game/src/config.js               constants, aircraft, modes, weather, palette
game/src/world-archipelago.js    12 islands, terrain height, runways, scenery
game/src/missions-routes.js      12 routes, ring layout, landing judge
game/src/flight-physics.js       throttle/pitch/bank/stall/wind/fuel model
game/src/render-sky-terrain.js   pseudo-3D sky, sea, islands, rings, runway
game/src/render-aircraft.js      chase-view mail plane + cockpit nose/prop
game/src/render-cockpit-hud.js   giant HUD, lit gauges, menu, map, debrief
game/src/input-touch.js          keyboard, mouse-drag, phone touch controls
game/src/audio-engine.js         procedural WebAudio engine/chimes/wind
game/src/pilot-log.js            24 badges, stars, localStorage progress
game/src/main.js                 game director, mission logic, shot poses
main.ts                          make.fun packaging + dossier.json
vendor/makefun-game.ts           vendored make.fun library (unchanged)
```
