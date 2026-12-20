# Skyline Courier — Ring Run

A complete, original flight game for the desktop browser. You fly a small
courier aircraft in chase view over rolling terrain: thread every glowing
target ring in sequence, dodge floating mines, grab stars for bonus points,
beat the clock — then slow down and land on the arrival runway to clear the
course. Each level tightens the rings, adds mines and wind gusts, and shifts
the sky from midday to sunset to dusk.

Built for the make.fun bounty "Make the best flight game". No build step, no
network requests, no external assets: plain HTML, CSS and ES modules, with
all art drawn on canvas and all sound synthesised with WebAudio.

## How to run

Any static file server works. With Node.js 22.18 or later:

```sh
node serve.ts          # serves game/ on http://localhost:8080
```

Then open <http://localhost:8080> in a desktop browser. Opening the
repository root `index.html` through a static server also works (it forwards
to `game/index.html`).

To reproduce the submission output locally (copies `game/` and
`screenshots/` to `out/` and writes `out/dossier.json`):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Controls

| Input | Action |
|---|---|
| ← → / A D | Bank and turn |
| ↑ ↓ / W S | Climb and descend |
| Mouse move / touch drag | Steer toward the pointer |
| Shift / E | Throttle up |
| Q | Throttle down |
| Space | Brake (for landing) |
| P / Esc | Pause |
| R | Restart course |
| M | Mute |

## The game

- **Chase view** over a heightfield of fields, hills and a mountain ridge,
  with trees, drifting clouds and a sun that tracks your heading.
- **Lit instruments**: heading compass strip, speed and altitude tapes,
  radar altitude with a terrain warning, an artificial horizon, throttle
  bar and hull indicator.
- **Target rings**: the next ring glows gold with a light beacon and a
  distance marker; centre hits pay a PERFECT bonus and grow your combo.
- **Hazards**: spiked mines and terrain strikes cost hull (3 hits ends the
  flight); missed rings reset the combo.
- **Landing**: after the last ring, follow the marker to the runway, slow
  below ~240 kt and touch down on the strip for a landing bonus plus
  remaining-time points.
- **Score**: rings, perfect bonuses, stars, distance, combo multipliers and
  the landing/time bonus. Best score is kept in `localStorage`.
- **Sound**: engine hum that follows airspeed, ring chimes, star dings,
  impact noise and landing/over jingles — all synthesised, no audio files.

## Source outline

```
index.html                  repository-root entry (forwards to game/)
main.ts                     make.fun harness: copies game/ + screenshots/, writes dossier.json
serve.ts                    zero-dependency static server for local play
vendor/makefun-game.ts      make.fun kit library (unchanged)
game/index.html             the game page (canvas + module entry)
game/src/config.js          tuning constants and display conversions
game/src/random.js          seeded RNG (reproducible courses and screenshots)
game/src/world.js           flight model, terrain heightfield, course generation, scoring rules
game/src/render.js          chase-view projection, terrain/objects/aircraft drawing, HUD instruments, screens
game/src/input.js           keyboard, mouse and touch steering
game/src/audio.js           WebAudio synth (engine, chimes, impacts, jingles)
game/src/shots.js           autopilot screenshot scenes (?shot=start|play|approach|end)
game/src/main.js            fixed-step loop, screen state machine, event wiring
screenshots/                4 gameplay screenshots (title, ring run, runway approach, course complete)
shots.json                  screenshot scene list used to capture them
```

The simulation (`world.js`) is deliberately separate from rendering and
input, runs on a fixed 1/120 s step with a seeded RNG, and is driven by the
same autopilot in `shots.js` that stages the screenshots — so every
screenshot is a real frame of the game's own rules.

## License

MIT — see `LICENSE`.
