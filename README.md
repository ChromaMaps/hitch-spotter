# Hitch Spotter

Training simulator for field crews: spot a truck back to a trailer, drive it yourself from the cab, then hook the trailer up in the right order.

**Open it:** https://chromamaps.github.io/hitch-spotter/ · offline copy: https://chromamaps.github.io/hitch-spotter/hitch-spotter-offline.html

- **Spotter mode:** signal the driver with webcam hand signals (beckon, slow, stop) or the keyboard. The driver reacts 0.5 s later.
- **Drive & hook up:** back the pickup to the trailer from the driver's seat with live mirrors, a rear camera on the dash, and an AI spotter in the left mirror. Optional webcam head tracking lets you look around the cab.
- **Hookup:** jack, latch, pin, stow, cross the chains, receiver pin, cord, light check. Out-of-order steps and pinch points are logged as mistakes.

The hookup procedure is based on the WSP Trailer Hitching & Towing SWP (PRO-64-1129). The webcam video stays on the computer.

## Run it locally

```
npm install
npm run dev            # http://localhost:5173 with hot reload
npm test               # Playwright: drive and park, hookup order, screenshots in test-results/
npm run build          # dist/ for GitHub Pages
npm run build:single   # dist-single/index.html, one offline file
```

The webcam needs `https://` or `localhost`, which both the dev server and GitHub Pages give you.

## How the code is laid out

```
src/
  main.js          frame loop, sim step, wires sim events to sound and UI
  sim/             rules only: no DOM, no Three.js, no UI imports (checked by `npm run check:sim`)
    constants.js   truck, trailer, driver and hookup numbers
    state.js       S (sim state) and G (app flags)
    geometry.js    ball and coupler offsets, collision, spotter position
    driver.js      the driver: signal delay, speed, steering, park
    hookup.js      jack model, actions and their order rules, hotspots
    events.js      tiny event bus (sound, toasts, parked, hookup log)
  input/           keys, webcam hand signals (beckon engine), webcam head tracking
  render/
    world.js       Three.js renderer for every view
    art/           the models: truck, trailer, worker, props (smooth low-poly, built in code)
    legacy3d.js, top2d.js   old voxel WebGL and 2D canvas: fallback if the world renderer can't start
    models.js      box models for the trailer, props and hookup parts
  ui/              panels, coaching, result card, start screen, styles.css
tests/             Playwright specs
legacy/            the single-file versions this repo started from (v1, v2)
```

**The rule that keeps rework safe:** `sim/` never imports from `render/`, `input/` or `ui/`. Inputs call actions such as `act('latch')`, the sim announces what happened through `events.js`, and the renderer only reads state. So the graphics can be replaced without touching the hookup rules.

`window.__hitch` exposes the sim for tests and debugging (for example `__hitch.act('latch')`, `__hitch.step(0.05)`).

## Deploys

Every push to `main` runs lint, the sim import check and the Playwright tests, then deploys to GitHub Pages. Pull requests run the tests only. Turn Pages on once: repo **Settings → Pages → Source: GitHub Actions**.

## Roadmap

1. **Repo and one renderer** (done): modules, tests, Pages; every view drawn by `world.js`.
2. **New look** (this release): smooth low-poly truck, trailer and posable worker built in `src/render/art/`; soft light. Each spotter signal reads in the left mirror (`tests/mirror.spec.js`).
3. **Feel and trailer backing:** suspension, gamepad, mirror zoom, hitch-view camera; trailer-backing exercises.
4. **Webcam everywhere:** hand grab, crank and pinch for hookup; optional two-hand steering.
5. **Change a tire, scoring:** tire checklist on the hookup engine, scenarios, replay.

## Credits

Mirror and head-tracking code adapted from [Slope Walk](https://github.com/ChromaMaps/slopewalk). Hand and face tracking by [MediaPipe](https://developers.google.com/mediapipe). 3D by [three.js](https://threejs.org).
