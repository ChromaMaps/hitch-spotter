// The Tow coach (pure sim). Works out where the trailer should be heading to reach the bay, and says so in stages:
// start the turn, follow it in, keep it straight, or pull ahead. A message stays up long enough to read;
// the mark on the wheel gauge moves smoothly and carries the fine steering.
// Every half second it drives on in its head from where the rig is now. If that no longer ends in the bay, it says to pull ahead.
// The words follow the mirror rule: when one mirror shows more trailer than you want, turn the wheel toward that mirror.
import { TK, TR, YARD, clamp } from './constants.js';
import { S } from './state.js';

const LT = -TR.axle, TAIL = 5.5, deg = Math.PI / 180, STEP = 0.2, READ = 2.5;      // READ: seconds a message stays up before the next one
const wrap = a => a - 2 * Math.PI * Math.round(a / (2 * Math.PI)), BEND = 0.3, NEAR = 5;       // BEND: how sharply the approach curve meets the bay (1/m)
// a rig: x, y = hitch ball, th = truck heading, ph = trailer heading, d = wheel

/** The wheel angle that brings the trailer onto the line of the bay in reverse. ahead = metres rolled before the hands act on it. */
function steer(p, bay, ahead = 0) {
  const c = Math.cos(bay.ph), s = Math.sin(bay.ph), side = -(p.x - LT * Math.cos(p.ph) - bay.x) * s + (p.y - LT * Math.sin(p.ph) - bay.y) * c;      // trailer axle: metres to the right of the centre line
  const psi = wrap(p.ph - bay.ph), g0 = wrap(p.th - p.ph), g = g0 - ahead * (Math.tan(p.d) / TK.L * (1 + TK.ball * Math.cos(g0) / LT) - Math.sin(g0) / LT);
  // the trailer follows a curve that meets the centre line; the hitch angle sets how tightly it turns, and the wheel sets the hitch angle
  const far = Math.max(0, Math.abs(side) - NEAR), m = side * BEND + Math.sign(side) * far * far * 0.35, dm = BEND + far * 0.7;                 // further out than NEAR: run square to the bay, and turn in later
  const want = clamp(Math.atan(m), -88 * deg, 88 * deg), turn = -Math.sin(psi) * dm / (1 + m * m) + 0.54 * wrap(want - psi);
  const gWant = clamp(Math.asin(clamp(-LT * turn, -1, 1)), -37.5 * deg, 37.5 * deg);
  return { side, psi, g, gWant, aim: clamp(Math.atan(TK.L * (Math.sin(g) + LT * 0.6 * (g - gWant)) / (LT + TK.ball * Math.cos(g))), -TK.maxSteer, TK.maxSteer) };
}
/** Roll the rig `ds` metres (minus = reverse) with the wheel moving toward `aim`. */
function roll(p, ds, aim) {
  const most = TK.steerRate * Math.abs(ds) * 1.1, d = p.d + clamp(aim - p.d, -most, most), ax = p.x - LT * Math.cos(p.ph), ay = p.y - LT * Math.sin(p.ph), k = ds * Math.tan(d) / TK.L, th = p.th + k;
  const x = p.x + ds * Math.cos(p.th + k / 2) - TK.ball * (Math.cos(th) - Math.cos(p.th)), y = p.y + ds * Math.sin(p.th + k / 2) - TK.ball * (Math.sin(th) - Math.sin(p.th));
  return { x, y, th, ph: Math.atan2(y - ay, x - ax), d };
}
const inBox = (c, x, y, th, x0, x1, w) => { const dx = c.x - x, dy = c.y - y, a = dx * Math.cos(th) + dy * Math.sin(th), b = dy * Math.cos(th) - dx * Math.sin(th); return a > x0 && a < x1 && Math.abs(b) < w; };
const hits = (p, cones, m = 0.12) => cones.some(c => !c.hit && (inBox(c, p.x, p.y, p.ph, -TAIL - m, -1.3 + m, TR.w / 2 + m) || inBox(c, p.x, p.y, p.th, TK.ball - TK.ro - m, TK.ball + TK.L + TK.fo + m, TK.w / 2 + m)));
const FRONT = TK.ball + TK.L + TK.fo, far = (x, y) => Math.hypot(x - YARD.x, y - YARD.y) > YARD.r - 1.1, outside = p => far(p.x + FRONT * Math.cos(p.th), p.y + FRONT * Math.sin(p.th)) || far(p.x - TAIL * Math.cos(p.ph), p.y - TAIL * Math.sin(p.ph));

/** Drive on in reverse the way the coach would say. 0 = parked cleanly; more = how badly it ends. strict: with room to spare. */
function backIn(p, bay, cones, strict = true) {
  const c = Math.cos(bay.ph), s = Math.sin(bay.ph); let best = 99;
  for (let i = 0; i < 160; i++) {
    const dx = p.x - TAIL * Math.cos(p.ph) - bay.x + c * bay.l / 2, dy = p.y - TAIL * Math.sin(p.ph) - bay.y + s * bay.l / 2, off = Math.hypot(dx, dy), a = Math.abs(wrap(p.ph - bay.ph));
    if (off < (strict ? 0.55 : 0.8) && a < (strict ? 10 : 15) * deg) return 0;
    best = Math.min(best, 1 + off + a * 3);
    if (Math.abs(wrap(p.th - p.ph)) > 56 * deg || dx * c + dy * s < -1.2) break;
    if (hits(p, cones, strict ? 0.24 : 0)) return best + 2;
    p = roll(p, -STEP, steer(p, bay).aim);
    if (outside(p)) break;
  }
  return best;
}
/** The line the trailer's wheels follow when the coach backs it in from here: [[x, y], ...]. */
export function towPath(p, bay) {
  const c = Math.cos(bay.ph), s = Math.sin(bay.ph), out = [];
  for (let i = 0; i < 400; i++) {
    out.push([p.x - LT * Math.cos(p.ph), p.y - LT * Math.sin(p.ph)]);
    if ((p.x - TAIL * Math.cos(p.ph) - bay.x) * c + (p.y - TAIL * Math.sin(p.ph) - bay.y) * s < -bay.l / 2) break;
    p = roll(p, -STEP, steer(p, bay).aim);
  }
  return out;
}
/** The shortest pull-up that makes the next try work (longer after each failed try): hold the wheel at `aim` for a while, then straighten. */
function pullUp(p0, bay, cones, least = 1.5) {
  let best = null;
  for (const lvl of [0, 0.35, -0.35, 0.7, -0.7, 1, -1]) for (const first of lvl ? [1.6, 3, 4.6, 6.4] : [0]) {
    let p = p0, ok = true; const go = (len, aim) => { for (let k = 0; k < len - 0.01 && ok; k += STEP) { p = roll(p, STEP, aim); ok = !outside(p) && !hits(p, cones); } };
    go(first, lvl * TK.maxSteer);
    for (let then = 0; ok && then <= 12; then += 1.5) {
      if (first + then >= least) { const f = backIn(p, bay, cones) * 12 + first + then + Math.abs(lvl); if (!best || f < best.f) best = { f, aim: lvl * TK.maxSteer, first, len: first + then }; }
      go(1.5, 0);
    }
  }
  return best || { aim: 0, first: 0, len: Math.max(3, least) };
}

/** One instruction: { dir, turn, side, more, why, aim }. turn = key to press now, side = the way the message says to turn, more = mirror to watch. */
export function towCoach(dt, inside) {
  const t = S.tow, tk = S.tk, tr = S.tr, was = t.coach, plan = t.plan ||= { up: null, bad: 0, next: 0, rolled: 0, tries: 0 }, rig = { x: tr.x, y: tr.y, th: tk.th, ph: tr.ph, d: tk.d };
  const big = Math.abs(t.gamma) / deg, more = big < 3 ? '' : t.gamma > 0 ? 'right' : 'left';          // the trailer has swung to one side of the truck: that is the mirror showing more of it
  if (inside) return { dir: 'stop', turn: '', side: '', more, why: 'in', aim: tk.d, at: S.t };
  if (t.pass != null) {                                                                                         // the turn lesson: first pull ahead past the bay, straight up the lane
    const goal = clamp(1.3 * (Math.PI / 2 + clamp((tk.x - t.lane) * 0.25, -0.6, 0.6) - tk.th), -TK.maxSteer, TK.maxSteer), step = 40 * deg * dt, from = was ? was.aim : tk.d, aim = from + clamp(goal - from, -step, step), off = (aim - tk.d) / deg;
    return { dir: 'ahead', turn: Math.abs(off) < (was?.turn ? 1 : 2.5) ? '' : off > 0 ? 'right' : 'left', side: Math.abs(aim) < 3 * deg ? '' : aim > 0 ? 'right' : 'left', more, why: 'pass', aim, at: S.t };
  }
  const wasUp = !!plan.up, near = Math.cos(t.bay.ph) * (tr.x - LT * Math.cos(tr.ph) - t.bay.x) + Math.sin(t.bay.ph) * (tr.y - LT * Math.sin(tr.ph) - t.bay.y) < 7;      // too early to give up on a try further out than this
  if (plan.up) {
    plan.rolled += tk.v * dt; plan.next -= Math.abs(tk.v) * dt;
    if (S.edge === 'ahead' || plan.rolled >= plan.up.len || (plan.next <= 0 && plan.rolled > 1.5 + 1.5 * plan.tries && (plan.next = 0.5, !backIn(rig, t.bay, t.cones)))) Object.assign(plan, { up: null, bad: 0, next: 2 });
  } else if (S.edge !== 'ahead' && (plan.next -= Math.abs(tk.v) * dt) <= 0) {
    plan.next = 0.4; plan.bad = (near || big > 44) && backIn(rig, t.bay, t.cones, false) ? plan.bad + 1 : 0;
    if (plan.bad > 2 || S.edge === 'back' || t.jackknife) Object.assign(plan, { up: pullUp(rig, t.bay, t.cones, Math.min(9, 1.5 + 1.5 * plan.tries++)), rolled: 0, next: 0.5 });
  }
  if (!plan.up && (t.jackknife || S.edge === 'back')) Object.assign(plan, { up: pullUp(rig, t.bay, t.cones, Math.min(9, 1.5 + 1.5 * plan.tries++)), rolled: 0, next: 0.5 });
  const p = steer(rig, t.bay, Math.max(0, -tk.v) * 0.34), goal = plan.up ? plan.rolled < plan.up.first ? plan.up.aim : 0 : p.aim;
  const step = 28 * deg * dt, from = was ? was.aim : tk.d, aim = from + clamp(goal - from, -step, step);            // the mark glides, so it can be followed
  const off = (aim - tk.d) / deg, turn = Math.abs(off) < (was?.turn ? 1.5 : 4) ? '' : off > 0 ? 'right' : 'left';
  const going = was?.why === 'follow' || was?.why === 'good', psi = Math.abs(p.psi) / deg;
  let why = plan.up ? big > 40 ? 'sharp' : 'line' : psi < 12 && big < 14 && Math.abs(p.side) < 1 ? 'good' : (p.g * p.gWant > 0 && Math.abs(p.g) > 12 * deg) || (going && Math.abs(p.gWant) < 12 * deg) ? 'follow' : 'start', at = S.t;
  if (was?.why === 'pass') at = S.t;
  else if (was && why === was.why) at = was.at;
  else if (was && !!plan.up === wasUp && S.t - was.at < READ) { why = was.why; at = was.at; }
  // the side named in the message: it stays the same for as long as the message is up
  const side = was && at === was.at ? was.side : why === 'start' ? p.gWant < 0 ? 'right' : 'left' : why === 'follow' ? more : plan.up && Math.abs(plan.up.aim) > 5 * deg ? plan.up.aim > 0 ? 'right' : 'left' : '';
  return { dir: plan.up ? 'ahead' : 'back', turn, side, more, why, aim, at, lost: plan.tries > 3 };
}
