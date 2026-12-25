// Tire change safety simulator (pure sim: zero DOM, Three.js, or UI imports).
// Field procedure for changing a flat rear tire with the kit stored in a Chevrolet or Ford pickup
// (scissor jack, handle, wheel wrench, wheel blocks):
//   block -> loosen nuts on ground -> jack up -> nuts off -> swap flat for spare
//   -> nuts on by hand -> lower -> tighten in a star pattern.
// Order and jack position follow the Silverado and F-150 owner's manuals: block the wheel diagonally
// opposite, lift under the rear axle beside the flat, never under the differential.
import { emit } from './events.js';
import { S } from './state.js';

const STAR_ORDER = [0, 3, 1, 4, 2, 5]; // 6-lug opposite star pattern

const TIRE_STEPS = [
  { k: 'chock',   key: 'Block',    title: 'Block the opposite wheel',  btn: 'Place wheel blocks',   why: 'Block the wheel diagonally across from the flat, front and back, so the truck cannot roll.' },
  { k: 'break',   key: 'Loosen',   title: 'Loosen the nuts, half a turn', btn: 'Loosen all six',    why: 'Do this while the tire is still on the ground, so the wheel cannot spin.' },
  { k: 'jack',    key: 'Raise',    title: 'Raise the truck',           btn: 'Jack it up', why: 'Use the jack from under the rear seat. It goes under the axle beside the flat, never under the differential. Turn it from behind the bumper.', hold: true },
  { k: 'lugsOff', key: 'Nuts off', title: 'Take the nuts off',         btn: 'Take nuts off',        why: 'Keep all six on the tool bag so none roll away.' },
  { k: 'swap',    key: 'Swap',     title: 'Swap the flat for the spare', btn: 'Swap the wheel',     why: 'Pull the flat straight off the studs. Hang the spare with the valve stem facing out.' },
  { k: 'lugsOn',  key: 'Nuts on',  title: 'Start the nuts by hand',    btn: 'Start nuts by hand',   why: 'Get all six snug so the wheel sits flat on the hub.' },
  { k: 'lower',   key: 'Lower',    title: 'Lower the truck',           btn: 'Let it down', why: 'Put the weight on the tire before the final tightening.', hold: true },
  { k: 'torque',  key: 'Tighten',  title: 'Tighten in a star pattern', btn: 'Tighten all six', why: 'Cross to the opposite nut each time. Check them with a torque wrench as soon as you can.' },
];

function initTire() {
  // Position truck cleanly on the mat facing +X (origin at rear axle).
  S.tk = { x: 0, y: 0, th: 0, v: 0, d: 0 };
  S.state = 'tire';
  S.stops = 0;
  S.wasMoving = false;
  S.stopHeld = 0;
  S.lockHeld = 0;
  S.result = null;
  S.tire = {
    chocked: false,
    broken: false,
    lift: 0,         // 0 = on ground, 1 = raised 10 cm clear
    goal: null,      // where the jack is heading by itself
    drop: false,     // letting the truck down onto the spare
    pumping: 0,      // +1 raising, -1 lowering
    lugsOff: false,
    swapped: false,
    lugsOn: false,
    lowered: false,
    torqued: [],     // indices in STAR_ORDER
    done: false,
    errs: [],
    t0: S.t,
    orbit: { az: -Math.PI / 2, el: 0.28, r: 1.95 },
  };
}

function tireStepDone(k, t = S.tire) {
  if (!t) return false;
  switch (k) {
    case 'chock':   return t.chocked;
    case 'break':   return t.broken;
    case 'jack':    return t.lift >= 0.96 || t.lugsOff || t.swapped || t.lugsOn || t.lowered;
    case 'lugsOff': return t.lugsOff;
    case 'swap':    return t.swapped;
    case 'lugsOn':  return t.lugsOn;
    case 'lower':   return t.lowered;
    case 'torque':  return t.torqued.length >= 6;
    default:        return false;
  }
}

function tireNextStep(t = S.tire) {
  return TIRE_STEPS.find(s => !tireStepDone(s.k, t)) || null;
}

function tireErr(t, msg) {
  t.errs.push(msg);
  emit('sound', 'blip', 220, 0.16, 0.16, 0, 'sawtooth', 0.65);
  emit('toast', `⚠ ${msg}`, 2800);
}

function tireAct(action, nut) {
  const t = S.tire;
  if (!t || t.done) return false;

  if (action === 'chock') {
    if (t.chocked) return true;
    t.chocked = true;
    emit('sound', 'clunk');
    return true;
  }
  if (action === 'break') {
    if (!t.chocked) { tireErr(t, 'Block the opposite wheel before you touch the nuts.'); return false; }
    if (t.lift > 0.1) { tireErr(t, 'Lower the tire first. Loosen the nuts with the wheel on the ground.'); return false; }
    t.broken = true;
    return true;
  }
  if (action === 'jack') {
    if (!t.chocked) { tireErr(t, 'Block the opposite wheel before you raise the truck.'); return false; }
    if (!t.broken) { tireErr(t, 'Loosen the nuts on the ground before you lift.'); return false; }
    t.lift = 1;
    emit('sound', 'clunk');
    return true;
  }
  if (action === 'raise' || action === 'drop') {                     // one click: the jack runs to its stop by itself
    if (t.goal != null || tireStepDone(action === 'raise' ? 'jack' : 'lower', t)) return true;
    if (!t.chocked) { tireErr(t, 'Block the opposite wheel before you raise the truck.'); return false; }
    if (action === 'raise' && !t.broken) { tireErr(t, 'Loosen the nuts on the ground before you lift.'); return false; }
    if (action === 'drop' && !t.lugsOn) { tireErr(t, 'Start all six nuts by hand before you lower the truck.'); return false; }
    t.drop = action === 'drop'; t.goal = t.drop ? 0 : 1;
    return true;
  }
  if (action === 'star') {                                            // all six, crossing to the opposite nut each time
    if (!t.lowered) { tireErr(t, 'Lower the truck onto the spare before the final tightening.'); return false; }
    t.torqued = [...STAR_ORDER]; t.done = true;
    return true;
  }
  if (action === 'lugsOff') {
    if (t.lift < 0.96) { tireErr(t, 'Raise the tire clear of the ground before you take the nuts off.'); return false; }
    t.lugsOff = true;
    return true;
  }
  if (action === 'swap') {
    if (!t.lugsOff) { tireErr(t, 'Take all six nuts off before you pull the flat.'); return false; }
    t.swapped = true;
    return true;
  }
  if (action === 'lugsOn') {
    if (!t.swapped) { tireErr(t, 'Hang the spare before you start the nuts.'); return false; }
    t.lugsOn = true;
    return true;
  }
  if (action === 'lower') {
    if (!t.lugsOn) { tireErr(t, 'Start all six nuts by hand before you lower the truck.'); return false; }
    t.lowered = true;
    t.lift = 0;
    emit('sound', 'clunk');
    return true;
  }
  if (action === 'torque') {
    if (!t.lowered) { tireErr(t, 'Lower the truck onto the spare before the final tightening.'); return false; }
    if (nut != null && t.torqued.includes(nut)) return true;
    if (nut != null && nut !== STAR_ORDER[t.torqued.length]) { tireErr(t, 'Not that one yet. Cross to the nut opposite the last one.'); return false; }
    if (t.torqued.length < 6) {
      t.torqued.push(STAR_ORDER[t.torqued.length]);
      if (t.torqued.length >= 6) {
        t.done = true;
      }
    }
    return true;
  }
  return false;
}

/** Undo the last step. Never counts as a mistake. */
function tireBack(all = false) {
  const t = S.tire; if (!t || t.goal != null) return false;
  t.pumping = 0; t.done = t.drop = false;
  if (t.torqued.length) { if (all) t.torqued = []; else t.torqued.pop(); }
  else if (t.lowered) { t.lowered = false; t.goal = 1; }
  else if (t.lugsOn && t.lift < 0.99) t.goal = 1;                       // part way down: back up first
  else if (t.lugsOn) t.lugsOn = false;
  else if (t.swapped) t.swapped = false;
  else if (t.lugsOff) t.lugsOff = false;
  else if (t.lift > 0.001) t.goal = 0;
  else if (t.broken) t.broken = false;
  else if (t.chocked) t.chocked = false;
  else return false;
  return true;
}

/** Jump the jack to where it is heading. */
function tireSkip() { if (S.tire?.goal != null) tireStep(60); }

function tireStep(dt) {
  const t = S.tire;
  if (!t || t.done) return;
  if (t.goal != null) {
    const d = t.goal - t.lift, v = dt * (d > 0 ? 0.075 : 0.09);          // about 13 s up, 11 s down
    if (Math.abs(d) <= v) { t.lift = t.goal; t.goal = null; if (t.drop) { t.drop = false; t.lowered = true; } emit('sound', 'clunk'); } else t.lift += Math.sign(d) * v;
    return;
  }
  if (t.pumping > 0) {
    if (!t.chocked) { t.pumping = 0; tireErr(t, 'Block the opposite wheel before you raise the truck.'); return; }
    if (!t.broken) { t.pumping = 0; tireErr(t, 'Loosen the nuts on the ground before you lift.'); return; }
    t.lift = Math.min(1, t.lift + dt * 0.2);
    if (t.lift >= 1) { t.pumping = 0; emit('sound', 'clunk'); }
  } else if (t.pumping < 0) {
    if (!t.lugsOn) { t.pumping = 0; tireErr(t, 'Start all six nuts by hand before you lower the truck.'); return; }
    t.lift = Math.max(0, t.lift - dt * 0.24);
    if (t.lift <= 0) { t.pumping = 0; t.lowered = true; emit('sound', 'clunk'); }
  }
}

export { STAR_ORDER, TIRE_STEPS, tireBack, initTire, tireAct, tireNextStep, tireSkip, tireStep, tireStepDone };
