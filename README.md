# Aurora Thermal

[![make.fun competition](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/c/best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/Bow9Chaoqun/best-flight-game-20261220-1200/rank.svg)](https://make.fun/c/best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/Bow9Chaoqun/best-flight-game-20261220-1200/reward.svg)](https://make.fun/c/best-flight-game-20261220-1200)

A night survey flight in an engineless glider. Ride rising thermals under the
aurora, photograph five survey beacons scattered down a snow valley, then land
on the lit ice runway. Altitude is money and speed is change: pitch trades one
for the other, thermals pay you back, and a stall, a snow scrape or a crooked
arrival costs hull and points.

## Play

Open `game/index.html` through any static server, or run `node serve.ts` and
visit the printed address. No network requests, no build step, no assets:
terrain, aurora, instruments and every sound are generated in code.

- **A / D** or mouse / touch — bank and turn
- **W / S** — nose up / nose down (climb slowly, dive fast)
- **Space** or click — photograph a beacon when in range
- **B** — air brake for the final approach
- **C** — chase / cockpit camera · **P** — pause · **M** — mute · **R** — restart
- **1 / 2 / 3** on the menu — Calm Night, Breezy or Aurora Storm (wind, time, score ×)

Score comes from photo quality (centering and altitude), landing gentleness
and centreline, time left and an intact airframe, graded D to S.

## Layout

- `game/index.html` — page shell
- `game/src/world.js` — valley, beacons, thermals, runway, terrain height
- `game/src/main.js` — flight model, mission logic, scoring
- `game/src/render.js` — aurora sky, projected terrain, glider, instruments, HUD
- `game/src/input.js` — keyboard, mouse and touch steering
- `game/src/audio.js` — synthesised wind, variometer, shutter and pad
- `main.ts` — hands `game/`, `screenshots/` and `dossier.json` to the grader
- `vendor/makefun-game.ts` — the competition kit's dossier library, unchanged

Entered in [make.fun](https://make.fun)'s best flight game competition.
MIT licensed; see `LICENSE`.
