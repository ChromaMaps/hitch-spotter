// Measuring mat interface: job bar, view bar, part labels and the control deck.
// It reads the sim and calls the same actions as the keys. It holds no rules of its own.
import { R } from '../render/bridge.js';
import { V3 } from '../render/legacy3d.js';
import { HC, setHookAngle, setView } from '../render/views.js';
import { guideReset } from '../render/guide.js';
import { HAND, startCamera, stopCamera } from '../input/hands.js';
import { HEAD, headStop } from '../input/head.js';
import { letGo } from '../input/keys.js';
import { initAudio, isMuted, setMuted } from '../audio.js';
import { HK } from '../sim/constants.js';
import { offset } from '../sim/geometry.js';
import { act, hookBack, hookGeom, hookSkip, hookOn, hotspots, stepDone } from '../sim/hookup.js';
import { STAR_ORDER, TIRE_STEPS, tireAct, tireBack, tirePart, tireNextStep, tireSkip, tireStepDone } from '../sim/tire.js';
import { TOW_CFG, towMetrics } from '../sim/tow.js';
import { TK } from '../sim/constants.js';
import { lugAt } from '../render/art/shop.js';
import { G, S } from '../sim/state.js';
import { chooseDriverView, driveActive, enterTireMode, enterTowMode, goMode } from './controls.js';
import { $, hideToast, toast } from './dom.js';
import { startHookup } from './hookup.js';
import { newSetup, restart, rollSetup, setEasy, unpark } from './session.js';

const all = q => [...document.querySelectorAll(q)];
const text = (el, t) => { if (el.textContent !== t) el.textContent = t; };
const attr = (el, k, v) => { v = String(v); if (el.getAttribute(k) !== v) el.setAttribute(k, v); };
const mode = () => !G.started ? 'start' : S.state === 'tire' ? 'tire' : S.state === 'tow' ? 'tow' : hookOn() ? 'hookup' : driveActive() ? 'driver' : 'spotter';
const typing = e => e.target.matches?.('input,select,textarea,[contenteditable]') || document.querySelector('.modal.open');
// a phone on its side: the deck stands on the right instead of covering the yard
const side = matchMedia('(max-height:520px) and (min-width:480px) and (orientation:landscape)'), small = () => innerWidth <= 860 || side.matches;

// ---------- jobs ----------
let camWanted = false;                                            // the webcam runs only in the job that uses it; this remembers to bring it back
async function job(m) {
  if (HAND.loading) return;
  initAudio(); closeMenu(); goMode(m);
  if (m === 'spotter' && camWanted && !HAND.on) { camWanted = false; await camera(true); }
}
all('[data-job]').forEach(b => b.addEventListener('click', () => { job(b.dataset.job); }));
$('toYard').addEventListener('click', e => { $('driveExit').click(); $('result').style.display = 'none'; });
function reset() {
  const m = mode(); if (m === 'start') return; hideToast();
  if (m === 'tire') enterTireMode(); else if (m === 'tow') enterTowMode(S.tow.scenario); else if (m === 'hookup') { S.state = 'run'; goMode('hookup'); } else restart();
}
$('jobReset').addEventListener('click', e => { reset(); });

// ---------- options ----------
async function camera(on) {
  if (!on) return stopCamera();
  const ok = await startCamera();
  if (ok) toast('Hand up, palm toward you, still until the ring is green. Then beckon.', 3800);
}
function difficulty(easy) {                                       // keep the job going; the next start position follows the new choice
  if (['tire', 'tow', 'hookup', 'hooked', 'parked', 'crash'].includes(S.state)) { S.easy = easy; try { localStorage.setItem('hitchEasy', easy ? '1' : '0'); } catch { /* private window */ } rollSetup(); }
  else setEasy(easy, true);
  G.guideEnabled = easy;
}
const TOG = {
  easy: { on: () => S.easy, do: () => difficulty(!S.easy) },
  cam: { on: () => HAND.on || camWanted, do: () => { initAudio(); if (HAND.on) camera(false); else if (mode() === 'spotter') camera(true); else camWanted = !camWanted; } },
  head: { on: () => HEAD.on, do: () => $('headBtn').click(), show: () => mode() === 'driver' || mode() === 'tow' },
  cue: { on: () => cueOn, do: () => { cueOn = R.world.toggleAI(); }, show: () => mode() === 'driver' },
  path: { on: () => S.guide, do: () => { S.guide = !S.guide; }, show: () => mode() === 'spotter' },
  sound: { on: () => !isMuted(), do: () => { initAudio(); setMuted(!isMuted()); } },
  new: { do: () => newSetup(), show: () => mode() === 'spotter' || mode() === 'driver' },
  reset: { do: () => reset(), show: small },
  full: { do: () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.() },
  help: { do: () => { letGo(); $('helpModal').classList.add('open'); $('helpModal').querySelector('.card').focus(); } },
};
let cueOn = true;
all('[data-tog]').forEach(b => b.addEventListener('click', () => { const t = TOG[b.dataset.tog]; t.do(); if (!t.on) closeMenu(); }));
all('[data-easy]').forEach(b => b.addEventListener('click', () => difficulty(b.dataset.easy === '1')));
const menu = $('jobMenu'), more = $('jobMore');
function closeMenu() { menu.hidden = true; more.setAttribute('aria-expanded', 'false'); }
more.addEventListener('click', () => { menu.hidden = !menu.hidden; more.setAttribute('aria-expanded', String(!menu.hidden)); });
document.addEventListener('pointerdown', e => { if (!menu.hidden && !e.target.closest('#jobMenu,#jobMore')) closeMenu(); });

// ---------- views ----------
const drive = [['left', 'Left mirror'], ['dash', 'Dash'], ['right', 'Right mirror']];
const VIEWS = {
  spotter: [['chase', 'Follow'], ['pov', 'Your eyes'], ['top', 'Top']], driver: [...drive, ['rear', 'Look back'], ['full', 'Rear camera'], ['outside', 'Outside']],
  tow: [['both', 'Both mirrors'], ['left', 'Left'], ['right', 'Right'], ['outside', 'Get out and look'], ['', ''], ['s:straight', 'Straight'], ['s:alley', '90° driver side'], ['s:blind', '90° blind side']],
  tire: [['close', 'Follow'], ['pov', 'Your eyes'], ['behind', 'Behind'], ['low', 'Low'], ['high', 'High'], ['other', 'Other side']], hookup: [['close', 'Follow'], ['pov', 'Your eyes'], ['side', 'Side'], ['high', 'High'], ['top', 'Top']],
};
function pickView(v) {
  const m = mode();
  if (v.startsWith('s:')) enterTowMode(v.slice(2)); else if (m === 'tire') { HC.tire = v; guideReset(); } else if (m === 'spotter') setView(v, true); else if (m === 'hookup') setHookAngle(v); else chooseDriverView(v);
}
const viewNow = m => m === 'spotter' ? V3.on ? V3.mode : 'top' : m === 'hookup' ? HC.mine && HC.angle === 'close' ? '' : HC.angle : m === 'tire' ? HC.mine ? '' : HC.tire : G.drivePerspective;   // no button is lit once you have moved the view yourself
$('viewRow').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { pickView(b.dataset.v); } });

// ---------- deck keys ----------
const hold = (b, start, stop) => {
  let on = false; const end = () => { if (on) { on = false; stop(); } };
  b.addEventListener('pointerdown', e => { if (e.button) return; initAudio(); on = true; b.setPointerCapture?.(e.pointerId); start(); });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, end);
  b.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) { initAudio(); on = true; start(); } } });
  b.addEventListener('keyup', end); b.addEventListener('blur', end);
  b.addEventListener('contextmenu', e => e.preventDefault());
};
// each hookup step: one click plays it
const HOOK = [
  { k: 'seated', name: 'Lower', title: 'Lower the coupler onto the ball', why: 'The jack lets the tongue down until the ball is all the way inside the coupler.', btn: 'Lower the coupler', act: 'jack' },
  { k: 'weight', name: 'Weight', title: 'Let the truck take the weight', why: 'Keep going a little. The back of the truck settles as the load moves off the jack.', btn: 'Put the weight on', act: 'jack' },
  { k: 'latched', name: 'Latch', title: 'Close the latch', why: 'The latch grips under the ball. It only closes when the coupler is fully down.', btn: 'Close the latch', act: 'latch', move: 'latch' },
  { k: 'pinned', name: 'Pin', title: 'Slide the pin through', why: 'It goes in from the side, then its wire swings over. Now the latch cannot bounce open.', btn: 'Slide the pin in', act: 'pin', move: 'pin' },
  { k: 'liftTest', name: 'Lift test', title: 'Test the latch', why: 'Jack up a little. If the back of the truck lifts too, the latch has hold of the ball.', btn: 'Do the lift test', act: 'lift' },
  { k: 'stowed', name: 'Jack up', title: 'Lift and stow the jack', why: 'Lift the foot well clear of the ground, then stow it so it cannot drag.', btn: 'Stow the jack', act: 'liftstow' },
  { k: 'chains', name: 'Chains', title: 'Cross the safety chains', why: 'Each chain goes under the coupler to the opposite side, so they make an X.', btn: 'Show me how', act: 'cross', move: 'chain' },
  { k: 'inspected', name: 'Receiver', title: 'Check the receiver pin', why: 'This is the pin that holds the ball mount in the truck. Look for the pin and its clip.', btn: 'Check the pin', act: 'inspect' },
  { k: 'cord', name: 'Cord', title: 'Plug in the light cord', why: 'Run it above the chains so it cannot drag or get pinched.', btn: 'Plug it in', act: 'cord', move: 'cord' },
  { k: 'lights', name: 'Lights', title: 'Check the lights', why: 'The driver works the brakes, then left, then right. You watch from behind.', btn: 'Start the light check', act: 'lights' },
];
const chainCaption = ({ chainD, chainP }) => chainD < 1 ? ['Orange: driver side chain', 'Down, under the coupler, and up to the loop on the passenger side.'] : chainP < 0.93 ? ['Blue: passenger side chain', 'The same move the other way: under the coupler to the loop on the driver side.'] : ['That is the X', 'If the coupler ever comes off the ball, the crossed chains catch the tongue.'];
const hookMoving = () => S.state === 'hookup' && (S.hook.goal != null || S.hook.lightTimer !== null) ? 'jack' : R.world?.trailer.playing(S.hook) || '';
const hookNow = () => { const p = R.world.trailer.playing(S.hook); return HOOK.find(s => s.k === p) || (S.hook.then ? HOOK.find(s => s.k === (S.hook.then === 'stow' ? 'stowed' : 'liftTest')) : HOOK.find(s => !stepDone(s.k))); };   // the step on show: the one playing, or the next
const HOOK_JOB = {
  list: HOOK, done: stepDone, now: hookNow, moving: hookMoving, over: () => S.state === 'hooked', key: () => S.hook, run: act,
  back() { if (S.state === 'hooked') $('result').style.display = 'none'; hookBack(); }, held: () => S.hook.goal != null, started: () => S.hook.L > 0.001 || ['inspected', 'sel', 'chainD', 'chainP', 'cord'].some(k => S.hook[k]),
  finish: () => act('finish'), again() { S.state = 'run'; goMode('hookup'); }, skip: hookSkip, replay: k => R.world.trailer.replay(k),
};
const RIG = () => R.world.tire, TIRE_DO = { jack: 'raise', lower: 'drop', torque: 'star' };
const TIRE = TIRE_STEPS.map(t => ({ k: t.k, name: t.key, title: t.title, why: t.why, btn: t.btn, act: TIRE_DO[t.k] || t.k, move: TIRE_DO[t.k] ? '' : t.k }));
const TIRE_JOB = {
  list: TIRE, done: tireStepDone, now: () => TIRE.find(t => t.k === (RIG().playing() || tireNextStep()?.k)), replay: k => RIG().replay(k), moving: () => RIG().playing(), over: () => S.tire.done && !RIG().playing(), key: () => S.tire, run: k => tireAct(k),
  back: () => tireBack(true), held: () => !!RIG().playing(), started: () => S.tire.chocked, again: () => enterTireMode(), skip: tireSkip,
};
const J = () => mode() === 'tire' ? TIRE_JOB : HOOK_JOB;
// Easy: point the camera at the step, wait for it to get there, then play the step
let pend = null, rewind = null;
function play(s, j) { $('hkGo').disabled = true; R.world.focus(s.k); pend = { s, j, key: j.key(), at: performance.now() }; }
function playPending() {
  if (!pend) return; if (pend.key !== pend.j.key()) { pend = null; return; }
  if (!R.world.arrived() && performance.now() - pend.at < 2500) return;
  const { s, j } = pend; pend = null; j.run(s.act);
}
const steps = $('hkSteps');
steps.addEventListener('click', e => {
  const b = e.target.closest('button'), j = J(); if (!b) return; initAudio(); const k = b.dataset.step;
  if (j.done(k)) { $('result').style.display = 'none'; pend = null; rewind = k; }
});
$('hkBack').addEventListener('click', () => { initAudio(); pend = null; J().back(); });
$('hkGo').addEventListener('click', () => {
  const j = J(); initAudio(); rewind = null; if (j.moving() || pend) return;
  if (j.over()) return j.again();
  const s = S.easy && j.list.find(q => !j.done(q.k)); if (s) play(s, j); else j.finish?.();
});
const lastMove = j => { const i = j.list.findIndex(s => !j.done(s.k)); return j.list[(i < 0 ? j.list.length : i) - 1]?.move; };   // the finished step just before this one, if it can be replayed
$('hkAlt').addEventListener('click', () => {
  const j = J(); initAudio(); if (pend) return;
  if (j.moving()) { j.skip(); R.world.skipMoves(); } else if (S.easy) { if (lastMove(j)) j.replay(lastMove(j)); } else if (j === HOOK_JOB) act('lights');
});
let stepsKey = null;
function stepDeck(j) {
  if (stepsKey !== j.key()) {                                         // a new run: lay out the steps
    stepsKey = j.key(); rewind = pend = null;
    steps.innerHTML = j.list.map(s => `<button type="button" data-step="${s.k}"><i></i>${s.name}</button>`).join('');
  }
  playPending();
  const tire = j === TIRE_JOB, moving = j.moving() || (pend ? 'look' : ''), now = pend?.s || j.now(), done = j.over(), allDone = j.list.every(s => j.done(s.k));
  if (rewind && !j.held()) { if (j.done(rewind)) j.back(); else rewind = null; }
  steps.hidden = !S.easy; steps.style.setProperty('--n', j.list.length); $('hkFree').hidden = S.easy; text($('hkFree'), tire && S.tire.done ? '' : tire && S.tire.lowered ? 'Click the nuts on the wheel, crossing over each time.' : `Click the parts on the ${tire ? 'truck' : 'trailer'}, in the order you would do them.`);
  for (const b of steps.children) { const k = b.dataset.step, cur = !done && now?.k === k && (S.easy || !!moving); led(b, j.done(k) && !cur, cur); b.disabled = !j.done(k); }
  const go = $('hkGo'), alt = $('hkAlt'), showing = moving && (now?.k === 'chains' ? 'Watch…' : 'Working…'), idle = tire && !S.easy && !moving && !done;
  text(go, done ? 'Start again' : showing || (S.easy && !allDone ? now.btn : 'Finish')); go.disabled = (!!moving && !done); go.hidden = idle; go.classList.toggle('go', S.easy || done);                                  // Normal: Finish waits in plain colours, it is not the next step
  $('hkBack').disabled = done ? false : j.held() || !j.started();
  const skip = moving && !pend && !(j === HOOK_JOB && S.hook.lightTimer !== null);
  alt.hidden = done || (skip ? false : !!moving || (S.easy ? !lastMove(j) : tire)); text(alt, skip ? 'Skip' : S.easy ? 'Watch again' : 'Ask for a light check');
}
let next = null; $('deckNext').addEventListener('click', e => { next?.(); });

addEventListener('keydown', e => {
  if (!R.world || e.ctrlKey || e.altKey || e.metaKey || typing(e)) return;
  const k = e.key.toLowerCase(), m = mode(), stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
  if (e.key === 'Escape') { closeMenu(); return; }
  if (k === 'm' && !e.repeat) { stop(); return TOG.sound.do(); }
  if (m === 'start') { if (/^[ergnv]$/.test(k)) stop(); return; }
  if (k === 'r' && !e.repeat) { stop(); return reset(); }
  if (['e', 'n', 'g'].includes(k) && m !== 'spotter' && m !== 'driver') { stop(); if (k === 'e' && !e.repeat) difficulty(!S.easy); return; }
  if ((m === 'hookup' || m === 'tire') && k === 'enter' && !e.target.closest?.('button')) { stop(); if (!e.repeat) $('hkGo').click(); return; }
  if (m === 'tire' && k === 'v') { stop(); if (!e.repeat) { const l = VIEWS.tire.map(q => q[0]); pickView(l[(l.indexOf(HC.tire) + 1) % l.length]); } }
}, { capture: true });

// ---------- labels on the parts ----------
const pool = new Map();
function label(id, x, y, txt, cls, press, release) {
  let b = pool.get(id);
  if (!b) {
    b = document.createElement('button'); b.type = 'button'; b.append(document.createElement('i'), document.createElement('span')); $('labs').append(b); pool.set(id, b);
    hold(b, () => { if (b._rel) b._go(); }, () => b._rel?.());
    b.addEventListener('click', () => { initAudio(); if (!b._rel) b._go?.(); });
  }
  b._go = press; b._rel = release; b._seen = true;
  if (!/go|nut/.test(cls) && x > innerWidth - R.world.free.right - 40 - txt.length * 8) cls += ' flip';                // no room on the right: the text goes on the left
  cls = 'lab ' + cls; if (b.className !== cls) b.className = cls;
  text(b.lastChild, txt); attr(b, 'aria-label', /^nut\d/.test(id) ? `Wheel nut ${txt}` : txt);
  b.disabled = !press; b.hidden = false; b.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
}
// six nuts, always far enough apart to click. A little tight: spread them out. Side-on or hidden behind the truck: a wheel face beside it, as you see it standing at the wheel
const NUT_GAP = 32, NUT_R = 46, nutRing = document.createElement('div'); nutRing.className = 'nutRing'; nutRing.hidden = true; $('labs').prepend(nutRing);
function nutRoom(nuts) {
  const on = nuts.filter(n => n[2]); if (!on.length) return null;
  const F = R.world.free, mean = i => on.reduce((a, n) => a + n[2][i], 0) / on.length, cx = mean(0), cy = mean(1); let gap = 1e9;
  for (const a of on) for (const b of on) if (a !== b) gap = Math.min(gap, Math.hypot(a[2][0] - b[2][0], a[2][1] - b[2][1]));
  const hidden = R.world.camera.position.z > -0.9;                       // the camera is on the far side of the wheel
  if (on.length === 6 && !hidden && gap >= NUT_GAP) return null;
  if (on.length === 6 && !hidden && gap >= NUT_GAP / 1.8) { for (const n of on) n[2] = [cx + (n[2][0] - cx) * NUT_GAP / gap, cy + (n[2][1] - cy) * NUT_GAP / gap]; return null; }
  const m = NUT_R + 34, x = Math.max(F.left + m, Math.min(innerWidth - F.right - m, cx)), y = Math.max(F.top + m, Math.min(innerHeight - F.bottom - m, cy));
  for (const n of nuts) { const [a, b] = lugAt(+n[0].slice(3)), k = NUT_R / Math.hypot(a, b); n[2] = [x + a * k, y - b * k]; }
  return [x, y];
}
function labels(m) {
  for (const b of pool.values()) b._seen = false;
  const w = R.world, W = innerWidth;
  if (m === 'start' && !small()) {
    const t = S.tr, c = Math.cos(t.ph), s = Math.sin(t.ph), ox = t.x + TK.ball * c, oz = t.y + TK.ball * s;                 // the parked truck's frame, as drawn on the start screen
    for (const [k, txt, x, y, z] of [['spotter', 'Spot the truck', -1.85, 2.0, -2.75], ['driver', 'Drive it yourself', 2.1, 2.5, -0.5], ['hookup', 'Hook up the trailer', -1.97, 1.05, 0.34], ['tow', 'Back the trailer', -5.6, 1.35, 0], ['tire', 'Change a tire', TK.L, 0.95, -1.05]]) {
      const q = w.screen(ox + x * c - z * s, y, oz + x * s + z * c); if (q) label('go' + k, Math.max(100, Math.min(W - 100, q[0])), q[1], txt, 'go', () => job(k));
    }
  }
  if (m === 'hookup' && S.state === 'hookup' && HC.angle) {
    const h = S.hook, D = { crank: h.pinned ? 'lift' : 'jack', stow: 'liftstow', chain: S.easy ? 'cross' : 'chain' }, K = { crank: ['seated', 'weight', 'liftTest'], loop: [], latch: ['latched'], pin: ['pinned'], stow: ['stowed'], chain: ['chains'], inspect: ['inspected'], cord: ['cord'] };
    const N = { crank: 'Jack crank', latch: 'Latch', pin: 'Latch pin', stow: 'Jack leg', chain: 'Safety chain', inspect: 'Receiver pin', cord: 'Light cord' }, SIDE = { D: 'Driver side', P: 'Passenger side' }, now = hookNow()?.k, still = !hookMoving();
    const spots = [], F = w.free;
    if (still || !S.easy) for (const s of hotspots()) {
      if (h.lightT >= 0 || (s.id === 'crank' && h.liftTest) || (h.sel && s.id !== 'loop' && s.id !== 'chain')) continue;
      const q = w.hotspotScreen(s), mine = K[s.id].includes(now); if (!q || (S.easy && !mine && !s.done)) continue;
      spots.push([s, S.easy ? q[0] : Math.max(F.left + 16, Math.min(W - F.right - 16, q[0])), S.easy ? q[1] : Math.max(F.top + 16, Math.min(innerHeight - F.bottom - 18, q[1])), mine]);
    }
    // Normal: every part can be clicked in every view, so markers keep clear of the panels and of each other
    if (!S.easy) for (let k = 0; k < 12; k++) for (let i = 1; i < spots.length; i++) for (let j = 0; j < i; j++) {
      const a = spots[i], b = spots[j], dx = a[1] - b[1] || 0.1, dy = a[2] - b[2] || 0.1, d = Math.hypot(dx, dy), need = (30 - d) / 2 / d;
      if (d < 30) { a[1] += dx * need; a[2] += dy * need; b[1] -= dx * need; b[2] -= dy * need; }
    }
    for (const [s, x, y, mine] of spots) {                 // Easy: only the part you need and the ones you have done
      label(s.id + (s.arg || ''), x, y, s.id === 'loop' ? `${SIDE[s.arg]} loop` : S.easy || !s.arg ? N[s.id] : `${SIDE[s.arg]} chain`, `${s.done ? 'done' : ''} ${s.sel ? 'sel' : ''} ${S.easy ? mine ? 'cur' : '' : 'named'} ${s.arg === 'D' || s.id === 'latch' ? 'flip' : ''}`,
        () => { if (S.easy ? mine && !hookMoving() : !s.done || s.id === 'chain') act(D[s.id] || s.id, s.arg); });   // Normal: clicking a hooked chain takes it off again
    }
  }
  const spots = m === 'tire' ? w.tire.spots(S.easy).map(([id, txt, x, y, z]) => [id, txt, w.screen(x, y, z), z]) : [], ring = nutRoom(spots.filter(s => /^nut\d/.test(s[0])));
  nutRing.hidden = !ring; if (ring) nutRing.style.transform = `translate(${ring[0].toFixed(1)}px,${ring[1].toFixed(1)}px)`;
  for (const [id, txt, q, z] of spots) {
    if (!q) continue;
    if (/^nut\d/.test(id)) { const i = +id.slice(3), done = S.tire.torqued.includes(i) && w.tire.A.tq >= STAR_ORDER.indexOf(i) + 0.9; label(id, q[0], q[1], S.easy || done ? txt : '', `nut ${done ? 'done' : S.easy && +txt === S.tire.torqued.length + 1 ? 'cur' : ''}`, () => { if (S.easy) $('hkGo').click(); else tireAct('torque', i); }); continue; }
    if (S.easy) { const F = w.free; if (z * w.camera.position.z > 0 && q[0] > 20 && q[0] < W - F.right - 20 && q[1] > F.top && q[1] < innerHeight - F.bottom - 14) label('tire' + id, q[0], q[1], txt, 'cur', () => $('hkGo').click()); continue; }          // Easy: only when you can see the part
    const F = w.free; label('tire' + id, Math.max(F.left + 16, Math.min(W - F.right - 16, q[0])), Math.max(F.top + 16, Math.min(innerHeight - F.bottom - 18, q[1])), txt, 'named', () => tirePart(id));
  }
  for (const b of pool.values()) if (!b._seen) b.hidden = true;
}

// ---------- the screen on the deck ----------
const cmOr = d => d >= 1 ? [d.toFixed(2), 'm'] : [String(Math.round(d * 100)), 'cm'];
function screen(m) {
  next = null;
  if (m === 'tire') {
    const T = S.tire, A = RIG().A, now = RIG().playing(), s = pend?.s || TIRE_JOB.now(), six = v => Math.min(6, Math.max(1, Math.ceil(v)));
    const cm = now === 'jack' || now === 'lower', n = now === 'torque' ? [String(Math.floor(A.tq + 0.1)), 'of 6', 'nuts tight'] : cm ? [String(Math.round(RIG().clear() * 100)), 'cm', 'tire off the ground'] : [String(TIRE.filter(q => tireStepDone(q.k) && q.k !== now).length), `of ${TIRE.length}`, 'steps done'];
    if (TIRE_JOB.over()) { const e = T.errs; return [...n, 'Tire changed', (e.length ? `${e.length} mistake${e.length > 1 ? 's' : ''}. ${[...new Set(e)][0]}` : 'No mistakes.') + ' Stow the flat and the kit, then pull the blocks.']; }
    const live = { break: `Nut ${six(A.brk)} of 6. Half a turn each.`, set: A.jack < 0.7 ? 'Slide it under the axle, beside the flat.' : 'Turn it by hand until it touches the axle.', lugsOff: `Nut ${six(A.off)} of 6, onto the tool bag.`,
      pull: A.swap < 0.14 ? 'Straight off the studs.' : 'Lay it down, out of the way.', hang: A.swap < 0.8 ? 'Roll it over and line up the holes.' : 'Straight onto the studs.', lugsOn: `Nut ${six(A.on)} of 6, by hand.`, lower: A.away > 0 ? 'The weight is on the tire. Take the jack away.' : '', torque: A.tq < 1 ? 'Nut 1 of 6.' : `Nut ${six(A.tq)} of 6: across from the last one.` }[now];
    if (!S.easy && !now) return [...n, 'Change the tire', T.lowered ? 'Tighten the nuts in the right order.' : 'You pick the order. Mistakes are counted.'];
    return [...n, s.title, live || s.why];
  }
  if (m === 'tow') {
    const t = S.tow, a = Math.round(Math.abs(t.gamma) * 180 / Math.PI), k = towMetrics(), hits = t.cones.filter(c => c.hit).length, cones = `${hits} cone${hits > 1 ? 's' : ''} hit`, c = t.coach, other = { left: 'right', right: 'left' }, again = () => enterTowMode(t.scenario);
    const n = [k.d.toFixed(1), 'm', `to the bay, ${hits ? cones : `trailer ${a < 2 ? 'straight' : `at ${a}°`}`}`];
    if (t.done) { next = ['Again', again]; return [...n, 'Parked in the bay', `${t.pullUps} pull-up${t.pullUps === 1 ? '' : 's'}, ${hits ? cones : 'no cones hit'}, ${Math.round(k.angDeg)}° off straight.`, 'good']; }
    if (k.inside) return [...n, 'In the bay', `Hold still for ${Math.max(0, TOW_CFG.lockHold - t.lockHeld).toFixed(1)} s.`, 'good'];
    if (S.edge) { next = ['Start again', again]; return [...n, 'Edge of the yard', S.edge === 'back' ? 'Pull ahead to get back in.' : 'Back up to get back in.', 'warn']; }
    if (t.jackknife) return [...n, 'Jackknife: pull ahead', 'Go forward until the trailer is straight behind you again.', 'bad'];
    if (!S.easy || !c) return [...n, 'Back into the bay', t.warn ? 'Sharp angle. Pull ahead if it keeps growing.' : 'Watch both mirrors. Get out and look any time.', t.warn ? 'warn' : ''];
    if (c.lost) next = ['Start again', again];
    if (c.dir === 'ahead') return [...n, `Pull ahead, wheel ${c.side || 'straight'}`, c.why === 'sharp' ? 'The angle is too sharp to fix in reverse. Straighten out first.' : 'This one will not reach the bay. Make room and try again.', 'warn'];
    if (c.why === 'start') return [...n, `Start the turn: wheel ${c.side}`, `That swings the back of the trailer to the ${other[c.side]}, toward the bay.`];
    if (c.why === 'follow') return [...n, c.side ? `Follow it in: wheel ${c.side}` : 'Follow it in', c.side ? `The ${c.side} mirror shows the trailer. Ease the wheel toward that mirror to hold the turn.` : 'Ease the wheel to hold the turn.'];
    return [...n, 'Keep it straight', 'Small turns, toward the mirror that shows more trailer.'];
  }
  if (m === 'hookup') {
    const g = hookGeom(), h = S.hook, s = hookNow(), p = R.world.trailer.playing(h), done = HOOK.filter(q => stepDone(q.k) && q.k !== p).length;
    const n = (s?.k === 'seated' || s?.k === 'weight') && !g.seated ? [String(Math.round((HK.SEAT - h.L) * 1000)), 'mm', 'coupler above the ball'] : s?.k === 'stowed' && S.easy ? [String(Math.round(g.foot * 100)), 'cm', 'jack foot off the ground'] : [String(done), `of ${HOOK.length}`, 'steps done'];
    if (S.state === 'hooked') return [...n, 'Hookup finished', 'See the results above.'];
    if (h.lightTimer !== null) return [...n, 'Light check running', 'Watch the brake lights, then left, then right.'];
    if (S.easy && p === 'chains' && h.chainD) return [...n, ...chainCaption(R.world.trailer.M)];
    if (h.sel) return [...n, `${h.sel === 'D' ? 'Driver' : 'Passenger'} side chain in hand`, 'Pick the loop to hook it to, or press Back to put it down.'];
    if (!S.easy) return [...n, 'Hook up the trailer', 'You pick the order. Press Finish when it is ready to tow.'];
    return s ? [...n, s.title, s.why] : [...n, 'Everything is hooked up', 'Walk around it once more, then finish.'];
  }
  const o = offset(), n = [...cmOr(o.d), 'ball to coupler'];
  if (m === 'driver' && S.state === 'parked') { const ok = S.result?.ok; next = ok ? ['Hook up', startHookup] : ['Keep driving', unpark]; return [...n, ok ? 'Lined up' : 'Not lined up yet', '', ok ? 'good' : 'warn']; }
  if (S.state === 'crash') { if (m === 'driver') next = ['Try again', restart]; return [...n, 'Contact', m === 'driver' ? S.crash.replace('Signal stop', 'Brake') : 'Press Restart to try again.', 'bad']; }
  if (S.edge && S.state === 'run') { next = ['Start again', restart]; return [...n, 'Edge of the yard', m === 'driver' ? S.edge === 'back' ? 'Pull ahead to get back in.' : 'Back up to get back in.' : 'Signal the other way to get back in.', 'warn']; }
  const cue = m === 'driver' && R.world.cue;
  if (cue && cue.sig !== 'none') return [...n, 'Spotter: ' + { back: 'come back', slow: 'slow', stop: 'stop', left: 'hitch left', right: 'hitch right', fwd: 'pull ahead' }[cue.sig], cue.why.replace(' — ', ' for ').replace(/^Come back\. /, ''), cue.sig === 'stop' ? 'good' : ''];
  if (m === 'driver' && S.state === 'run') return [...n, 'Back up to the trailer', 'Watch the spotter in your left mirror.'];
  return [...n, $('stMsg').textContent, HAND.on && S.state === 'run' ? $('camSub').textContent : $('stSub').textContent];
}

// ---------- every frame ----------
const SIGL = { spotter: { back: 'Come back', slow: 'Slow', left: 'Hitch left', right: 'Hitch right', fwd: 'Pull ahead', stop: 'Stop' }, driver: { back: 'Reverse', slow: 'Creep', left: 'Steer left', right: 'Steer right', fwd: 'Ahead', stop: 'Brake, park' } };
SIGL.tow = { ...SIGL.driver, stop: 'Brake' };
const led = (b, done, cur, lit) => { b.classList.toggle('done', !!done); b.classList.toggle('cur', !!cur && !done); b.classList.toggle('on', !!lit); };
const RO = new ResizeObserver(() => { fitK = ''; }); RO.observe($('deck'));
let shown = '', fitK = '', viewK = '';
export function deck() {
  if (!R.world) return;
  const m = mode(), st = m === 'start', hidden = document.body.classList.contains('clean');
  if (m !== shown) {
    if (shown) hideToast();
    if (m === 'spotter' && camWanted && !HAND.on && !HAND.loading) { camWanted = false; camera(true); }                    // back in the job that uses it, however you got here
    shown = m; document.body.dataset.mode = m; fitK = '';
    $('yardStart').hidden = $('yardOpts').hidden = !st; $('jobNav').hidden = $('deck').hidden = st;
    $('kSig').hidden = !SIGL[m]; $('kHook').hidden = m !== 'hookup' && m !== 'tire';
    all('#jobNav [data-job]').forEach(b => attr(b, 'aria-current', b.dataset.job === m));
    if (SIGL[m]) all('#kSig [data-l]').forEach(s => text(s, SIGL[m][s.dataset.l]));
  }
  if (HAND.on && m !== 'spotter') { stopCamera(); camWanted = true; }
  if (HEAD.on && m !== 'driver' && m !== 'tow') headStop();
  if (viewK !== m) { viewK = m; $('viewRow').hidden = !VIEWS[m]; $('viewRow').innerHTML = (VIEWS[m] || []).map(([v, l]) => v ? `<button type="button" data-v="${v}">${l}</button>` : '<span></span>').join(''); }
  const v = viewNow(m); all('#viewRow button').forEach(b => attr(b, 'aria-pressed', b.dataset.v === v || b.dataset.v === 's:' + S.tow?.scenario && m === 'tow'));
  all('[data-tog]').forEach(b => { const t = TOG[b.dataset.tog]; if (t.on) attr(b, 'aria-pressed', t.on()); if (t.show && b.closest('#jobMenu')) b.hidden = !t.show(); });
  if (st) { all('[data-easy]').forEach(b => attr(b, 'aria-pressed', (b.dataset.easy === '1') === S.easy)); text($('easyNote'), S.easy ? 'Shows each step.' : 'You remember the steps.'); }

  // tell the renderer which part of the screen is free
  const k = [innerWidth, innerHeight, m, hidden, HAND.on, document.body.classList.contains('camMin')].join();
  if (k !== fitK) {
    fitK = k; const phone = small(), over = side.matches, dh = st || hidden || over ? 0 : innerHeight - $('deck').getBoundingClientRect().top;
    Object.assign(R.world.free, { top: hidden ? 0 : st ? phone && !over ? 150 : 40 : VIEWS[m] ? 112 : 66, bottom: st ? phone && !over ? 330 : 60 : dh, right: over && !hidden ? innerWidth - (st ? $('yardStart').querySelector('.jobs') : $('deck')).getBoundingClientRect().left : 0, left: st && over ? 130 : st && !phone ? 330 : HAND.on && m === 'spotter' && !phone && !hidden && !document.body.classList.contains('camMin') ? 330 : 0 });
    document.documentElement.style.setProperty('--deck', `${dh}px`);
  }
  labels(hidden ? '' : m);
  if (st) return;

  const [n, u, l, t, p, tone] = screen(m); text($('scN'), n); text($('scU'), u); text($('scL'), l); text($('scT'), t); text($('scP'), p || ''); $('scr').className = tone || '';
  const wg = $('wheel'), wheel = m === 'tow'; if (wg.hidden === wheel) wg.hidden = !wheel;
  if (wheel) {                                                                                                       // where the wheel is, and in Easy where it should be
    const aim = S.easy && !S.tow.done && !towMetrics().inside && !S.edge ? S.tow.coach?.aim : null, at = v => `${(50 + 50 * v / TK.maxSteer).toFixed(1)}%`;
    $('wheelDot').style.left = at(S.tk.d); $('wheelMark').hidden = aim == null; if (aim != null) $('wheelMark').style.left = at(aim);
    wg.classList.toggle('on', aim != null && !S.tow.coach.turn); text($('wheelTxt'), aim != null ? 'Keep the dot in the ring' : 'Wheel'); const deg = Math.round(S.tk.d / TK.maxSteer * 100); attr(wg, 'aria-label', `Steering wheel ${deg ? `${Math.abs(deg)}% ${deg > 0 ? 'right' : 'left'}` : 'straight'}`);
  }
  const nb = $('deckNext'); nb.hidden = !next; if (next) { text(nb, next[0]); next = next[1]; }
  if (m === 'hookup' || m === 'tire') return stepDeck(J());
  const c = m === 'tow' && S.easy && !S.tow.done ? S.tow.coach : null;                                              // Easy: the keys to press are lit amber
  all('#kSig .key').forEach(b => { const k = b.dataset.sig; led(b, false, c && !S.sig[k] && (k === c.turn || k === { back: 'back', ahead: 'fwd', stop: 'stop' }[c.dir]), S.sig[k]); });
}
