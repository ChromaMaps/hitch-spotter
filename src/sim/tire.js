// Tire change safety simulator (pure sim: zero DOM, Three.js, or UI imports).
// Field procedure for changing a flat rear tire on the pickup:
//   chock -> break lugs on ground -> jack up -> remove lugs -> swap flat for spare
//   -> hand-snug lugs -> lower jack -> torque in star pattern (1-4-2-5-3-6).
import { emit } from './events.js';
import { S } from './state.js';

const STAR_ORDER = [0, 3, 1, 4, 2, 5]; // 6-lug opposite star pattern

const TIRE_STEPS = [
  { k: 'chock',   title: 'Chock the opposite wheel',   btn: 'Place wheel chock',      why: 'Wedging the front-right tire stops the truck from rolling while lifted.' },
  { k: 'break',   title: 'Crack lug nuts loose',       btn: 'Break lugs loose',       why: 'Do this while the tire is still on the ground so the wheel cannot spin.' },
  { k: 'jack',    title: 'Raise the truck',            btn: 'Hold to pump jack',      why: 'Lift under the rear axle/frame until the flat tire clears the gravel.' },
  { k: 'lugsOff', title: 'Remove all 6 lug nuts',      btn: 'Spin off lug nuts',      why: 'Take all 6 nuts off and set them in a clean tray out of the gravel.' },
  { k: 'swap',    title: 'Swap flat for spare',        btn: 'Mount spare tire',       why: 'Lift the flat straight off the studs and hang the spare squarely on.' },
  { k: 'lugsOn',  title: 'Start lug nuts hand-tight',  btn: 'Hand-snug lug nuts',     why: 'Seat all 6 nuts evenly by hand before lowering the truck weight down.' },
  { k: 'lower',   title: 'Lower the jack',             btn: 'Lower onto spare',       why: 'Bring the spare firmly onto the ground so it holds against torquing.' },
  { k: 'torque',  title: 'Torque in a star pattern',   btn: 'Torque next lug (1/6)',  why: 'Alternating opposite lugs (1→4→2→5→3→6) clamps the wheel evenly.' },
];

function initTire() {
  // Position truck cleanly on the gravel pad facing +X (origin at rear axle).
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

function tireAct(action) {
  const t = S.tire;
  if (!t || t.done) return false;

  if (action === 'chock') {
    if (t.chocked) return true;
    t.chocked = true;
    emit('sound', 'clunk');
    return true;
  }
  if (action === 'break') {
    if (!t.chocked) { tireErr(t, 'Chock the opposite wheel first before working on the lugs.'); return false; }
    if (t.lift > 0.1) { tireErr(t, 'Lower the tire first — lugs must be cracked loose on the ground.'); return false; }
    t.broken = true;
    emit('sound', 'clunk');
    return true;
  }
  if (action === 'jack') {
    if (!t.chocked) { tireErr(t, 'Chock the opposite wheel before raising the truck.'); return false; }
    if (!t.broken) { tireErr(t, 'Break the lug nuts loose on the ground before lifting.'); return false; }
    t.lift = 1;
    emit('sound', 'clunk');
    return true;
  }
  if (action === 'lugsOff') {
    if (t.lift < 0.96) { tireErr(t, 'Raise the tire clear of the ground before removing the lug nuts.'); return false; }
    t.lugsOff = true;
    emit('sound', 'clunk');
    return true;
  }
  if (action === 'swap') {
    if (!t.lugsOff) { tireErr(t, 'Remove all 6 lug nuts before pulling the flat tire.'); return false; }
    t.swapped = true;
    emit('sound', 'clunk');
    return true;
  }
  if (action === 'lugsOn') {
    if (!t.swapped) { tireErr(t, 'Mount the spare tire before starting the lug nuts.'); return false; }
    t.lugsOn = true;
    emit('sound', 'clunk');
    return true;
  }
  if (action === 'lower') {
    if (!t.lugsOn) { tireErr(t, 'Start all 6 lug nuts hand-tight before lowering the truck.'); return false; }
    t.lowered = true;
    t.lift = 0;
    emit('sound', 'clunk');
    return true;
  }
  if (action === 'torque') {
    if (!t.lowered) { tireErr(t, 'Lower the truck onto the spare before final torquing.'); return false; }
    if (t.torqued.length < 6) {
      t.torqued.push(STAR_ORDER[t.torqued.length]);
      emit('sound', 'blip', 720 + t.torqued.length * 60, 0.08, 0.14);
      if (t.torqued.length >= 6) {
        t.done = true;
        emit('sound', 'clunk');
        emit('toast', `<b>Tire changed safely!</b> ${t.errs.length ? `${t.errs.length} mistake${t.errs.length === 1 ? '' : 's'}.` : 'Zero mistakes.'}`, 4500);
      }
    }
    return true;
  }
  return false;
}

function tireStep(dt) {
  const t = S.tire;
  if (!t || t.done) return;
  if (t.pumping > 0) {
    if (!t.chocked) { t.pumping = 0; tireErr(t, 'Chock the opposite wheel before raising the truck.'); return; }
    if (!t.broken) { t.pumping = 0; tireErr(t, 'Break the lug nuts loose on the ground before lifting.'); return; }
    t.lift = Math.min(1, t.lift + dt * 0.85);
    if (t.lift >= 1) { t.pumping = 0; emit('sound', 'clunk'); }
  } else if (t.pumping < 0) {
    if (!t.lugsOn) { t.pumping = 0; tireErr(t, 'Start all 6 lug nuts hand-tight before lowering the truck.'); return; }
    t.lift = Math.max(0, t.lift - dt * 1.1);
    if (t.lift <= 0) { t.pumping = 0; t.lowered = true; emit('sound', 'clunk'); }
  }
}

export { STAR_ORDER, TIRE_STEPS, initTire, tireAct, tireNextStep, tireStep, tireStepDone };
