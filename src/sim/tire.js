// Tire change safety simulator (pure sim: zero DOM, Three.js, or UI imports).
// Field procedure for changing a flat rear tire with the kit stored in a Chevrolet or Ford pickup
// (scissor jack, handle, wheel wrench, wheel blocks):
//   block -> loosen nuts on ground -> set the jack -> raise -> nuts off -> flat off -> spare on
//   -> nuts on by hand -> lower -> tighten in a star pattern.
// Order and jack position follow the Silverado and F-150 owner's manuals: block the wheel diagonally
// opposite, lift under the rear axle beside the flat, never under the differential.
import { emit } from './events.js';
import { S } from './state.js';

const STAR_ORDER = [0, 3, 1, 4, 2, 5]; // 6-lug opposite star pattern

// One move per step, like the hookup.
const TIRE_STEPS = [
  { k: 'chock',   key: 'Block',    title: 'Block the opposite wheel',  btn: 'Place the blocks',   why: 'One in front, one behind, diagonally across from the flat, so the truck cannot roll.' },
  { k: 'break',   key: 'Loosen',   title: 'Loosen the nuts',           btn: 'Loosen the nuts',    why: 'Half a turn each, while the tire is still on the ground and cannot spin.' },
  { k: 'set',     key: 'Set jack', title: 'Set the jack',              btn: 'Set the jack',       why: 'Under the axle, right beside the flat. Never under the round housing in the middle.' },
  { k: 'jack',    key: 'Raise',    title: 'Raise the truck',           btn: 'Raise the truck',    why: 'Turn the handle from behind the bumper until the tire is clear of the ground.', hold: true },
  { k: 'lugsOff', key: 'Nuts off', title: 'Take the nuts off',         btn: 'Take the nuts off',  why: 'Keep all six together on the tool bag.' },
  { k: 'pull',    key: 'Flat off', title: 'Pull the flat off',         btn: 'Pull the flat off',  why: 'Straight toward you, then lay it down out of the way.' },
  { k: 'hang',    key: 'Spare on', title: 'Hang the spare',            btn: 'Hang the spare',     why: 'Line up the holes, then push it straight onto the studs. Valve stem faces out.' },
  { k: 'lugsOn',  key: 'Nuts on',  title: 'Start the nuts by hand',    btn: 'Start the nuts',     why: 'Get all six snug so the wheel sits flat.' },
  { k: 'lower',   key: 'Lower',    title: 'Lower the truck',           btn: 'Lower the truck',    why: 'The tire has to be on the ground before the final tightening.', hold: true },
  { k: 'torque',  key: 'Tighten',  title: 'Tighten in a star',         btn: 'Tighten the nuts',   why: 'Go across to the opposite nut each time. Check them with a torque wrench as soon as you can.' },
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
    set: false,      // the jack stands under the axle
    lift: 0,         // 0 = on ground, 1 = raised 10 cm clear
    goal: null,      // where the jack is heading by itself
    drop: false,     // letting the truck down onto the spare
    pumping: 0,      // +1 raising, -1 lowering
    lugsOff: false,
    pulled: false,   // the flat is off
    swapped: false,  // the spare is on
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
    case 'set':     return t.set;
    case 'pull':    return t.pulled;
    case 'hang':    return t.swapped;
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
  if (action === 'set') {
    if (t.set) return true;
    if (!t.chocked) { tireErr(t, 'Block the opposite wheel before you set the jack.'); return false; }
    if (!t.broken) { tireErr(t, 'Loosen the nuts first, while the tire is on the ground.'); return false; }
    t.set = true;
    return true;
  }
  if (action === 'jack') {
    if (!t.chocked) { tireErr(t, 'Block the opposite wheel before you raise the truck.'); return false; }
    if (!t.broken) { tireErr(t, 'Loosen the nuts on the ground before you lift.'); return false; }
    if (!t.set) { tireErr(t, 'Set the jack under the axle first.'); return false; }
    t.lift = 1;
    emit('sound', 'clunk');
    return true;
  }
  if (action === 'raise' || action === 'drop') {                     // one click: the jack runs to its stop by itself
    if (t.goal != null || tireStepDone(action === 'raise' ? 'jack' : 'lower', t)) return true;
    if (!t.chocked) { tireErr(t, 'Block the opposite wheel before you raise the truck.'); return false; }
    if (action === 'raise' && !t.broken) { tireErr(t, 'Loosen the nuts on the ground before you lift.'); return false; }
    if (action === 'raise' && !t.set) { tireErr(t, 'Set the jack under the axle first.'); return false; }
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
  if (action === 'pull') {
    if (!t.lugsOff) { tireErr(t, 'Take all six nuts off before you pull the flat.'); return false; }
    t.pulled = true;
    return true;
  }
  if (action === 'hang') {
    if (!t.pulled) { tireErr(t, 'Pull the flat off before you hang the spare.'); return false; }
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

/** Normal: you click a part, and it does the next thing that part can do. */
function tirePart(id) {
  const t = S.tire; if (!t || t.goal != null) return false;
  if (id === 'blocks') return tireAct('chock');
  if (id === 'flat') return tireAct('pull');
  if (id === 'spare') return tireAct('hang');
  if (id === 'jack') return tireAct(!t.set ? 'set' : t.lift < 0.96 ? 'raise' : 'drop');
  if (id === 'nuts') {
    if (t.lugsOn) { tireErr(t, 'Lower the truck onto the spare before the final tightening.'); return false; }
    return tireAct(!t.broken ? 'break' : t.lugsOff ? 'lugsOn' : 'lugsOff');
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
  else if (t.pulled) t.pulled = false;
  else if (t.lugsOff) t.lugsOff = false;
  else if (t.lift > 0.001) t.goal = 0;
  else if (t.set) t.set = false;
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
    const d = t.goal - t.lift, v = dt * (d > 0 ? 0.11 : 0.12);           // about 9 s up, 8 s down
    if (Math.abs(d) <= v) { t.lift = t.goal; t.goal = null; if (t.drop) { t.drop = false; t.lowered = true; } emit('sound', 'clunk'); } else t.lift += Math.sign(d) * v;
    return;
  }
  if (t.pumping > 0) {
    if (!t.chocked) { t.pumping = 0; tireErr(t, 'Block the opposite wheel before you raise the truck.'); return; }
    if (!t.broken) { t.pumping = 0; tireErr(t, 'Loosen the nuts on the ground before you lift.'); return; }
    if (!t.set) { t.pumping = 0; tireErr(t, 'Set the jack under the axle first.'); return; }
    t.lift = Math.min(1, t.lift + dt * 0.2);
    if (t.lift >= 1) { t.pumping = 0; emit('sound', 'clunk'); }
  } else if (t.pumping < 0) {
    if (!t.lugsOn) { t.pumping = 0; tireErr(t, 'Start all six nuts by hand before you lower the truck.'); return; }
    t.lift = Math.max(0, t.lift - dt * 0.24);
    if (t.lift <= 0) { t.pumping = 0; t.lowered = true; emit('sound', 'clunk'); }
  }
}

export { STAR_ORDER, TIRE_STEPS, tireBack, initTire, tireAct, tirePart, tireNextStep, tireSkip, tireStep, tireStepDone };
