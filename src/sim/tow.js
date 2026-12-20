// Articulated truck + trailer backing physics (pure sim: zero DOM, Three.js, or UI imports).
// Trailer coupler is rigidly constrained to the truck's hitch ball each substep:
//   old axle -> move truck -> new ball -> trailer heading follows vector(old axle -> new ball).
// Exact drift-free bicycle-hitch kinematics: reversing left swings the trailer tail right,
// pulling forward straightens the trailer naturally.
import { DRV, TK, TR, clamp } from './constants.js';
import { ballPos, hd } from './geometry.js';
import { emit } from './events.js';
import { S } from './state.js';

const LT = -TR.axle; // 3.75 m from coupler to trailer axle
const TAIL = 5.5;    // coupler to trailer rear bumper

const TOW_CFG = {
  warnDeg: 45,
  jackDeg: 68,
  lockHold: 3.0,
  bayTol: 0.72,
  bayAngDeg: 14,
  vBack: 1.05,
  vSlow: 0.42,
  vFwd: 1.15,
};

const TOW_SCENARIOS = {
  straight: { id: 'straight', name: 'Straight back' },
  alley: { id: 'alley', name: '90° alley dock' },
};

const wrapPI = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

function trailerTail(tr = S.tr) {
  const u = hd(tr.ph);
  return [tr.x - u[0] * TAIL, tr.y - u[1] * TAIL];
}

function initTow(scenario = 'straight') {
  const sc = TOW_SCENARIOS[scenario] ? scenario : 'straight';
  // Truck + trailer start coupled and straight along the yard pad.
  if (sc === 'straight') {
    S.tk = { x: 0, y: 1.0, th: Math.PI / 2, v: 0, d: 0 };
    const b = ballPos(S.tk);
    S.tr = { x: b[0], y: b[1], ph: Math.PI / 2 };
    // Target bay sits straight behind the trailer tail.
    S.tow = {
      scenario: sc,
      bay: { x: 0, y: -11.5, ph: Math.PI / 2, w: 3.2, l: 6.4 },
      gamma: 0,
      warn: false,
      jackknife: false,
      lockHeld: 0,
      done: false,
      t0: S.t,
      pullUps: 0,
      wasRev: false,
    };
  } else {
    // 90° sight-side alley dock: rig starts angled past the driver's-side bay entrance.
    S.tk = { x: 2.2, y: 3.8, th: Math.PI / 2, v: 0, d: 0 };
    const b = ballPos(S.tk);
    S.tr = { x: b[0], y: b[1], ph: Math.PI / 2 };
    S.tow = {
      scenario: sc,
      bay: { x: -4.8, y: -6.2, ph: 0, w: 3.4, l: 6.4 },
      gamma: 0,
      warn: false,
      jackknife: false,
      lockHeld: 0,
      done: false,
      t0: S.t,
      pullUps: 0,
      wasRev: false,
    };
  }
  S.state = 'tow';
  S.stops = 0;
  S.wasMoving = false;
  S.stopHeld = 0;
  S.lockHeld = 0;
  S.result = null;
}

function towMetrics() {
  const tw = S.tow;
  if (!tw) return { d: 99, angDeg: 0, inside: false };
  const tail = trailerTail(S.tr);
  const bay = tw.bay;
  const bu = hd(bay.ph);
  // center of target bay sits 2.8 m ahead of rear line; compare trailer tail to bay rear center
  const dx = tail[0] - (bay.x - bu[0] * (bay.l / 2));
  const dy = tail[1] - (bay.y - bu[1] * (bay.l / 2));
  const d = Math.hypot(dx, dy);
  const angDeg = Math.abs(wrapPI(S.tr.ph - bay.ph)) * 180 / Math.PI;
  const inside = d <= TOW_CFG.bayTol && angDeg <= TOW_CFG.bayAngDeg;
  return { d, angDeg, inside, tail };
}

function towStep(dt) {
  const tw = S.tow;
  if (!tw || tw.done) return;
  const tk = S.tk, tr = S.tr, c = S.sig;

  // Target speed from keys (direct response, no 0.5 s spotter delay).
  let vT = 0, a = DRV.dec;
  if (c.stop) { vT = 0; a = DRV.decStop; }
  else if (c.back) { vT = -(c.slow ? TOW_CFG.vSlow : TOW_CFG.vBack); a = DRV.acc * 1.4; }
  else if (c.fwd) { vT = c.slow ? TOW_CFG.vSlow : TOW_CFG.vFwd; a = DRV.acc * 1.4; }

  // If jackknifed, block further reverse — allow pulling ahead to straighten out.
  if (tw.jackknife && vT < 0) { vT = 0; a = DRV.decStop; }

  if (Math.abs(vT) < Math.abs(tk.v) || Math.sign(vT) !== Math.sign(tk.v)) a = Math.max(a, c.stop ? DRV.decStop : DRV.dec * 1.4);
  tk.v += clamp(vT - tk.v, -a * dt, a * dt);

  const dT = c.left && !c.right ? -TK.maxSteer : c.right && !c.left ? TK.maxSteer : 0;
  tk.d += clamp(dT - tk.d, -TK.steerRate * 1.5 * dt, TK.steerRate * 1.5 * dt);

  // Track pull-ups when shifting from reverse to forward.
  if (tk.v < -0.1) tw.wasRev = true;
  else if (tk.v > 0.12 && tw.wasRev) { tw.wasRev = false; tw.pullUps++; }

  const n = 4, h = dt / n;
  for (let k = 0; k < n; k++) {
    const ax0 = tr.x - LT * Math.cos(tr.ph);
    const ay0 = tr.y - LT * Math.sin(tr.ph);
    const u = hd(tk.th);
    tk.x += tk.v * u[0] * h;
    tk.y += tk.v * u[1] * h;
    tk.th += tk.v * Math.tan(tk.d) / TK.L * h;
    const [bx, by] = ballPos(tk);
    tr.ph = Math.atan2(by - ay0, bx - ax0);
    tr.x = bx;
    tr.y = by;
  }

  const gamma = wrapPI(tk.th - tr.ph);
  tw.gamma = gamma;
  const gDeg = Math.abs(gamma) * 180 / Math.PI;
  tw.warn = gDeg >= TOW_CFG.warnDeg;
  if (gDeg >= TOW_CFG.jackDeg) {
    if (!tw.jackknife) emit('toast', '⚠ Jackknife angle reached — pull ahead to straighten out.', 2800);
    tw.jackknife = true;
    if (tk.v < 0) tk.v = 0;
  } else if (gDeg < TOW_CFG.jackDeg - 4) {
    tw.jackknife = false;
  }

  const moving = Math.abs(tk.v) > 0.04;
  if (moving) S.wasMoving = true;
  else if (S.wasMoving) { S.wasMoving = false; S.stops++; }
  S.maxV = Math.max(S.maxV, -tk.v);

  // 3-second auto-lock dwell inside target bay.
  const m = towMetrics();
  if (m.inside && Math.abs(tk.v) < 0.12) {
    tw.lockHeld += dt;
    if (tw.lockHeld >= TOW_CFG.lockHold) {
      tw.done = true;
      tk.v = 0;
      emit('sound', 'clunk');
      emit('toast', `<b>Parked in bay!</b> ${tw.pullUps} pull-up${tw.pullUps === 1 ? '' : 's'} · ${Math.round(m.angDeg)}° off line.`, 4500);
    }
  } else {
    tw.lockHeld = 0;
  }
}

export { LT, TAIL, TOW_CFG, TOW_SCENARIOS, initTow, towMetrics, towStep, trailerTail, wrapPI };
