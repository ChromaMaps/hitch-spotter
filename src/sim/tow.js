// Articulated truck + trailer backing physics (pure sim: zero DOM, Three.js, or UI imports).
// Trailer coupler is rigidly constrained to the truck's hitch ball each substep:
//   old axle -> move truck -> new ball -> trailer heading follows vector(old axle -> new ball).
// Exact drift-free bicycle-hitch kinematics: reversing left swings the trailer tail right,
// pulling forward straightens the trailer naturally.
import { DRV, TK, TR, clamp } from './constants.js';
import { ballPos, hd, truckPoly, yardOut } from './geometry.js';
import { emit } from './events.js';
import { S } from './state.js';
import { towCoach } from './towcoach.js';

const LT = -TR.axle; // 3.75 m from coupler to trailer axle
const TAIL = 5.5;    // coupler to trailer rear bumper

const TOW_CFG = {
  warnDeg: 45,
  jackDeg: 68,
  lockHold: 3.0,
  bayTol: 0.72,
  bayAngDeg: 14,
  vBack: 0.8,
  vSlow: 0.42,
  vFwd: 1.15,
};

// The driver sits on the left, so a bay on that side can be watched in the left mirror. The other side is the blind side.
const TOW_SCENARIOS = {
  straight: { id: 'straight', name: 'Straight back', tk: [0, 1], bay: { x: 0, y: -11.5, ph: Math.PI / 2, w: 3.2, l: 6.4 } },
  alley: { id: 'alley', name: '90° driver side', tk: [-5, 5.4], bay: { x: 4.8, y: -8.7, ph: Math.PI, w: 3.7, l: 6.4 } },
  blind: { id: 'blind', name: '90° blind side', tk: [5, 5.4], bay: { x: -4.8, y: -8.7, ph: 0, w: 3.7, l: 6.4 } },
};

const wrapPI = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

function trailerTail(tr = S.tr) {
  const u = hd(tr.ph);
  return [tr.x - u[0] * TAIL, tr.y - u[1] * TAIL];
}

function initTow(scenario = 'straight') {
  const sc = TOW_SCENARIOS[scenario] || TOW_SCENARIOS.straight, bay = { ...sc.bay }, u = hd(bay.ph);
  // Truck and trailer start coupled and straight. In Normal the rig starts a little out of line.
  const off = S.easy ? 0 : (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 0.6);
  S.tk = { x: sc.tk[0] + (sc.id === 'straight' ? off : 0), y: sc.tk[1], th: Math.PI / 2, v: 0, d: 0 };
  const b = ballPos(S.tk);
  S.tr = { x: b[0], y: b[1], ph: Math.PI / 2 };
  const cones = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, c]) => ({ x: bay.x + u[0] * a * bay.l / 2 - u[1] * c * bay.w / 2, y: bay.y + u[1] * a * bay.l / 2 + u[0] * c * bay.w / 2, hit: false }));
  S.tow = { scenario: sc.id, bay, cones, gamma: 0, warn: false, jackknife: false, lockHeld: 0, done: false, t0: S.t, pullUps: 0, wasRev: false, coach: null, plan: null, notch: 0 };
  S.edge = '';
  S.state = 'tow';
  S.stops = 0;
  S.wasMoving = false;
  S.stopHeld = 0;
  S.lockHeld = 0;
  S.result = null;
}

const tailCorners = tr => [-1, 1].map(s => { const u = hd(tr.ph); return [tr.x - u[0] * TAIL - u[1] * s * TR.w / 2, tr.y - u[1] * TAIL + u[0] * s * TR.w / 2]; });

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

/** A cone knocked over by the trailer or the truck, checked against both outlines. */
function hitCones() {
  const inBox = (x, y, th, x0, x1, w, c) => { const dx = c.x - x, dy = c.y - y, u = hd(th), a = dx * u[0] + dy * u[1], b = -dx * u[1] + dy * u[0]; return a > x0 - 0.12 && a < x1 + 0.12 && Math.abs(b) < w + 0.12; };
  for (const c of S.tow.cones) if (!c.hit && (inBox(S.tr.x, S.tr.y, S.tr.ph, -TAIL, -1.3, TR.w / 2, c) || inBox(S.tk.x, S.tk.y, S.tk.th, -TK.ro, TK.L + TK.fo, TK.w / 2, c))) { c.hit = true; const n = S.tow.cones.filter(q => q.hit).length; emit('toast', `<b>Cone hit.</b> ${n > 1 ? `That makes ${n}. ` : ''}Get out and look any time.`, 3200); const f = S.tk.v < 0 ? S.tr.ph + Math.PI : S.tk.th; c.fall = [Math.cos(f), Math.sin(f)]; emit('sound', 'thud'); }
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

  // The wheel stays where you leave it, like the real one. It pauses at straight ahead, so straight is easy to find.
  const turn = c.left && !c.right ? -1 : c.right && !c.left ? 1 : 0, d0 = tk.d;
  if (!turn) tw.notch = 0;
  else if (tw.notch > 0) tw.notch -= dt;
  else { tk.d = clamp(tk.d + turn * TK.steerRate * dt, -TK.maxSteer, TK.maxSteer); if (d0 * tk.d < 0 || (d0 && !tk.d)) { tk.d = 0; tw.notch = 0.35; } }

  // Track pull-ups when shifting from reverse to forward.
  if (tk.v < -0.1) tw.wasRev = true;
  else if (tk.v > 0.12 && tw.wasRev) { tw.wasRev = false; tw.pullUps++; }

  const from = { tk: { ...tk }, tr: { ...tr } }, out0 = yardOut([...truckPoly(tk), ...tailCorners(tr)]);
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

  // the edge of the yard: the rig stops, and only moves again the way it came
  const out = yardOut([...truckPoly(tk), ...tailCorners(tr)]);
  if (out > 0 && out > out0) { if (!S.edge) emit('sound', 'thud'); S.edge = tk.v < 0 ? 'back' : 'ahead'; Object.assign(tk, from.tk, { v: 0, d: tk.d }); Object.assign(tr, from.tr); }
  else if (out < -0.25) S.edge = '';

  const gamma = wrapPI(tk.th - tr.ph);
  tw.gamma = gamma;
  const gDeg = Math.abs(gamma) * 180 / Math.PI;
  tw.warn = gDeg >= TOW_CFG.warnDeg;
  if (gDeg >= TOW_CFG.jackDeg) {
    if (!tw.jackknife) emit('sound', 'clunk');
    tw.jackknife = true;
    if (tk.v < 0) tk.v = 0;
  } else if (gDeg < TOW_CFG.jackDeg - 4) {
    tw.jackknife = false;
  }

  hitCones();
  tw.coach = S.easy ? towCoach(dt, towMetrics().inside) : null;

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
    }
  } else {
    tw.lockHeld = 0;
  }
}

export { LT, TAIL, TOW_CFG, TOW_SCENARIOS, initTow, towMetrics, towStep, trailerTail, wrapPI };
