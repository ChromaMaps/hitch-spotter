# Hitch Spotter

Training simulator for field crews: spot a truck back to a trailer, drive it yourself from the cab, then hook the trailer up in the right order.

**Open it:** https://chromamaps.github.io/hitch-spotter/ · offline copy: https://chromamaps.github.io/hitch-spotter/hitch-spotter-offline.html

- **Spot the truck:** signal the driver with webcam hand signals (beckon, point left or right, slow, stop), the deck or the keyboard. The driver reacts 0.5 s later.
- **Drive it yourself:** back the pickup to the trailer from the driver's seat with live mirrors, a rear camera on the dash, and an AI spotter in the left mirror. Optional webcam head tracking lets you look around the cab.
- **Hook up the trailer:** jack, latch, pin, lift test, stow, cross the chains, receiver pin, cord, light check. Out-of-order steps and pinch points are logged as mistakes.
- **Back the trailer:** straight back, or 90 degrees into a bay on the driver's side or the blind side, using two large live tow mirrors. The wheel stays where you leave it. In Easy a coach talks you through each stage, and a gauge shows where the wheel should be. Cones you hit are counted.
- **Change a tire:** with the kit stored in a Chevrolet or Ford pickup: scissor jack, handle, wheel wrench and wheel blocks. Ten steps with one move each, like the hookup. Six camera angles, Skip and Play all.

The hookup and the tire change are numbered steps to watch: play them all, or click any step. For the other jobs, **Easy** starts lined up with coaching and **Normal** starts off line.

The webcam video stays on the computer. An Xbox or other standard controller works in every job (Help lists the buttons).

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
    tow.js         truck and trailer in reverse, the bays, cones
    towcoach.js    the Tow coach: stages, wheel position, when to pull ahead
    hookup.js      jack model, actions and their order rules, hotspots
    events.js      tiny event bus (sound, toasts, parked, hookup log)
  input/           keys, webcam hand signals (beckon engine), webcam head tracking
  render/
    world.js       Three.js renderer for every view
    yard.js        the measuring mat (1 m, 10 cm and 1 cm grid), its edge, cones and light
    guide.js       camera that follows the step you are on
    tire3d.js      tire change: motions and part labels
    art/           the models, built in code: truck, trailer and worker (blocky), shop.js (detailed tire, wheel, jack and tools), cab.js (smooth cab interior)
    legacy3d.js, top2d.js   old voxel WebGL and 2D canvas: fallback if the world renderer can't start
    models.js      box models for the trailer, props and hookup parts
  ui/
    deck.js, night.css   the interface: job bar, view bar, part labels, control deck
    others, styles.css   coaching, results, and the old panels, shown only when WebGL is missing (`body.classic`)
tests/             Playwright specs
legacy/            the single-file versions this repo started from (v1, v2)
```

**The rule that keeps rework safe:** `sim/` never imports from `render/`, `input/` or `ui/`. Inputs call actions such as `act('latch')`, the sim announces what happened through `events.js`, and the renderer only reads state. So the graphics can be replaced without touching the hookup rules.

`window.__hitch` exposes the sim for tests and debugging (for example `__hitch.act('latch')`, `__hitch.step(0.05)`).

## Deploys

Every push to `main` runs lint, the sim import check and the Playwright tests, then deploys to GitHub Pages. Pull requests run the tests only. Turn Pages on once: repo **Settings → Pages → Source: GitHub Actions**.

## Roadmap

1. **Repo and one renderer** (done): modules, tests, Pages; every view drawn by `world.js`.
2. **New look** (done): smooth low-poly truck, trailer and posable worker built in `src/render/art/`; soft light. Each spotter signal reads in the left mirror (`tests/mirror.spec.js`).
3. **Measuring mat** (this release): grid mat, control deck, guided camera, smooth cab interior, detailed tire change with a scissor jack like the one under a pickup's rear seat, sounds.
4. **Webcam everywhere:** hand grab, crank and pinch for hookup; optional two-hand steering.
5. **Scoring:** scenarios, replay, suspension, gamepad.

## Credits

Mirror and head-tracking code adapted from [Slope Walk](https://github.com/ChromaMaps/slopewalk). Hand and face tracking by [MediaPipe](https://developers.google.com/mediapipe). 3D by [three.js](https://threejs.org).
