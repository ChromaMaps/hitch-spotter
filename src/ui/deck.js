// Night shift interface: job bar, view bar, part labels and the control deck.
// It reads the sim and calls the same actions as the keys. It holds no rules of its own.
import { R } from '../render/bridge.js';
import { V3 } from '../render/legacy3d.js';
import { HC, setHookAngle, setView } from '../render/views.js';
import { HAND, startCamera, stopCamera } from '../input/hands.js';
import { HEAD, headStop } from '../input/head.js';
import { letGo } from '../input/keys.js';
import { initAudio, isMuted, setMuted } from '../audio.js';
import { HK } from '../sim/constants.js';
import { offset } from '../sim/geometry.js';
import { act, hookBack, hookGeom, hookOn, hotspots, stepDone } from '../sim/hookup.js';
import { TIRE_STEPS, tireAct, tireBack, tireNextStep, tireStepDone } from '../sim/tire.js';
import { towMetrics } from '../sim/tow.js';
import { TK } from '../sim/constants.js';
import { G, S } from '../sim/state.js';
import { chooseDriverView, driveActive, enterTireMode, enterTowMode, goMode } from './controls.js';
import { $, hideToast, toast } from './dom.js';
import { newSetup, restart, rollSetup, setEasy } from './session.js';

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
  help: { do: () => { letGo(); tireStop(); $('helpModal').classList.add('open'); $('helpModal').querySelector('.card').focus(); } },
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
  spotter: [['chase', 'Yard'], ['pov', 'Your eyes'], ['top', 'Top']], driver: [...drive, ['rear', 'Look back'], ['full', 'Rear camera'], ['outside', 'Outside']],
  tow: [...drive, ['outside', 'Outside'], ['', ''], ['s:straight', 'Straight back'], ['s:alley', '90° dock']], hookup: [['close', 'Follow'], ['pov', 'Your eyes'], ['side', 'Side'], ['high', 'High'], ['top', 'Top']],
};
function pickView(v) {
  const m = mode();
  if (v.startsWith('s:')) enterTowMode(v.slice(2)); else if (m === 'spotter') setView(v, true); else if (m === 'hookup') setHookAngle(v); else chooseDriverView(v);
}
const viewNow = m => m === 'spotter' ? V3.on ? V3.mode : 'top' : m === 'hookup' ? HC.angle : G.drivePerspective;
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
  { k: 'inspected', name: 'Receiver', title: 'Check the receiver pin', why: 'This is the pin that holds the ball mount in the truck. Look for the pin and its clip.', btn: 'Pin and clip are in', act: 'inspect' },
  { k: 'cord', name: 'Cord', title: 'Plug in the light cord', why: 'Run it above the chains so it cannot drag or get pinched.', btn: 'Plug it in', act: 'cord', move: 'cord' },
  { k: 'lights', name: 'Lights', title: 'Check the lights', why: 'The driver works the brakes, then left, then right. You watch from behind.', btn: 'Start the light check', act: 'lights' },
];
const chainCaption = ({ chainD, chainP }) => chainD < 1 ? ['Orange: driver side chain', 'Down, under the coupler, and up to the loop on the passenger side.'] : chainP < 0.93 ? ['Blue: passenger side chain', 'The same move the other way: under the coupler to the loop on the driver side.'] : ['That is the X', 'If the coupler ever comes off the ball, the crossed chains catch the tongue.'];
const hookMoving = () => S.state === 'hookup' && (S.hook.goal != null || S.hook.lightTimer !== null) ? 'jack' : R.world?.trailer.playing(S.hook) || '';
const hookNow = () => { const p = R.world.trailer.playing(S.hook); return HOOK.find(s => s.k === p) || (S.hook.then ? HOOK.find(s => s.k === (S.hook.then === 'stow' ? 'stowed' : 'liftTest')) : HOOK.find(s => !stepDone(s.k))); };   // the step on show: the one playing, or the next
let rewind = null;
function goBack() { if (S.state === 'hooked') $('result').style.display = 'none'; hookBack(); }
const steps = $('hkSteps'); steps.innerHTML = HOOK.map(s => `<button type="button" data-step="${s.k}"><i></i>${s.name}</button>`).join('');
steps.addEventListener('click', e => { const b = e.target.closest('button'); if (b && stepDone(b.dataset.step)) { initAudio(); $('result').style.display = 'none'; rewind = b.dataset.step; } });
$('hkBack').addEventListener('click', e => { initAudio(); goBack(); });
$('hkGo').addEventListener('click', e => {
  initAudio(); rewind = null; if (hookMoving()) return;
  if (S.state === 'hooked') { S.state = 'run'; return goMode('hookup'); }
  const s = S.easy && HOOK.find(q => !stepDone(q.k)); act(s ? s.act : 'finish');
});
const lastMove = () => { const i = HOOK.findIndex(s => !stepDone(s.k)); return HOOK[(i < 0 ? HOOK.length : i) - 1]?.move; };   // the finished step just before this one, if it can be replayed
$('hkAlt').addEventListener('click', e => { initAudio(); if (hookMoving()) return; if (!S.easy) act('lights'); else if (lastMove()) R.world.trailer.replay(lastMove()); });
function hookDeck() {
  const moving = hookMoving(), now = hookNow(), done = S.state === 'hooked', allDone = HOOK.every(s => stepDone(s.k));
  if (rewind && S.hook.goal == null) { if (stepDone(rewind)) goBack(); else rewind = null; }
  steps.hidden = !S.easy; $('hkFree').hidden = S.easy;
  for (const b of steps.children) { const k = b.dataset.step, cur = !done && now?.k === k; led(b, stepDone(k) && !cur, cur); b.disabled = !stepDone(k); }
  const go = $('hkGo'), alt = $('hkAlt'), showing = moving && (now?.k === 'chains' ? 'Watch…' : 'Working…');
  text(go, done ? 'Start again' : showing || (S.easy && !allDone ? now.btn : 'Finish')); go.disabled = !!moving && !done;
  $('hkBack').disabled = done ? false : S.hook.goal != null || !(S.hook.L > 0.001 || ['inspected', 'sel', 'chainD', 'chainP', 'cord'].some(k => S.hook[k]));
  alt.hidden = done || !!moving || (S.easy ? !lastMove() : false); text(alt, S.easy ? 'Watch again' : 'Ask for a light check');
}
const busy = () => !!R.world?.tire.playing();
$('tkBack').addEventListener('click', e => { initAudio(); if (!busy()) tireBack(); });
function tireDo(k) {                                              // press; jack and lower keep going until release
  const T = S.tire; if (!T || T.done || busy()) return;
  if (k !== 'torque' && tireStepDone(k)) return;
  if (k === 'jack') T.pumping = 1; else if (k === 'lower') T.pumping = -1; else tireAct(k);
}
const tireStop = () => { if (S.tire) S.tire.pumping = 0; };
all('[data-tk]').forEach(b => {
  const k = b.dataset.tk;
  if (k === 'jack' || k === 'lower') hold(b, () => tireDo(k), tireStop); else b.addEventListener('click', () => { initAudio(); tireDo(k); });
});
addEventListener('blur', tireStop);
let next = null; $('deckNext').addEventListener('click', e => { next?.(); });

let keyHeld = '';
addEventListener('keydown', e => {
  if (!R.world || e.ctrlKey || e.altKey || e.metaKey || typing(e)) return;
  const k = e.key.toLowerCase(), m = mode(), stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
  if (e.key === 'Escape') { closeMenu(); return; }
  if (k === 'm' && !e.repeat) { stop(); return TOG.sound.do(); }
  if (m === 'start') { if (/^[ergnv]$/.test(k)) stop(); return; }
  if (k === 'r' && !e.repeat) { stop(); return reset(); }
  if (['e', 'n', 'g'].includes(k) && m !== 'spotter' && m !== 'driver') { stop(); if (k === 'e' && !e.repeat) difficulty(!S.easy); return; }
  if (m === 'hookup' && k === 'enter' && !e.target.closest?.('button')) { stop(); if (!e.repeat) $('hkGo').click(); return; }
  if (m === 'tire') {
    if (k === 'v') return stop();
    const s = /^[1-8]$/.test(k) ? TIRE_STEPS[k - 1] : k === 'enter' && !e.target.closest?.('button') ? tireNextStep() : null;
    if (s) { stop(); if (!e.repeat) { initAudio(); keyHeld = k; tireDo(s.k); } }
  }
}, { capture: true });
addEventListener('keyup', e => { if (keyHeld && e.key.toLowerCase() === keyHeld) { keyHeld = ''; tireStop(); } });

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
  text(b.lastChild, txt); attr(b, 'aria-label', id.startsWith('nut') ? `Wheel nut ${txt}` : txt);
  b.disabled = !press; b.hidden = false; b.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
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
  if (m === 'tire' && (S.easy || S.tire.lowered)) for (const [id, txt, x, y, z] of w.tire.spots()) {
    const q = w.screen(x, y, z); if (!q) continue;
    if (id === 'info') { label(id, q[0], q[1], txt, 'info', null); continue; }
    if (id.startsWith('nut')) { const i = +id.slice(3), done = S.tire.torqued.includes(i); label(id, q[0], q[1], S.easy || done ? txt : '', `nut ${done ? 'done' : S.easy && +txt === S.tire.torqued.length + 1 ? 'cur' : ''}`, () => tireAct('torque', i)); continue; }
    const run = id === 'jack' || id === 'lower'; label('tire' + id, q[0], q[1], txt, 'cur', () => tireDo(id), run ? tireStop : null);
  }
  for (const b of pool.values()) if (!b._seen) b.hidden = true;
}

// ---------- the screen on the deck ----------
const cmOr = d => d >= 1 ? [d.toFixed(2), 'm'] : [String(Math.round(d * 100)), 'cm'];
function screen(m) {
  next = null;
  if (m === 'tire') {
    const T = S.tire, w = R.world.tire, now = w.playing(), s = now ? TIRE_STEPS.find(q => q.k === now) : tireNextStep(), wait = T.lowered && w.A.tq < T.torqued.length;
    const n = T.lowered ? [String(T.torqued.length), 'of 6', 'nuts tight'] : [(Math.max(0, (T.lift - 0.35) / 0.65) * 6).toFixed(1), 'cm', 'tire off the ground'];
    if (!s && !wait) { next = ['Again', () => enterTireMode()]; const e = T.errs; return [...n, 'Tire changed', (e.length ? `${e.length} mistake${e.length > 1 ? 's' : ''}. ${[...new Set(e)][0]}` : 'No mistakes.') + ' Stow the flat and the kit, then pull the blocks.']; }
    if (!s) return [...n, 'Tighten in a star pattern', 'Last nut.'];
    if (!S.easy && !now) return [...n, 'Change the tire', T.lowered ? 'Tighten the nuts in the right order.' : 'You pick the order. Mistakes are counted.'];
    return [...n, s.title, (s.hold && !now ? `Hold ${s.key}. ` : '') + s.why];
  }
  if (m === 'tow') {
    const t = S.tow, d = Math.round(Math.abs(t.gamma) * 180 / Math.PI), k = towMetrics();
    if (t.done) next = ['Again', () => enterTowMode(t.scenario)];
    return [String(d), '°', d < 2 ? 'trailer straight' : `trailer angle, truck turned ${t.gamma > 0 ? 'right' : 'left'}`, t.done ? 'Parked in the bay' : `${k.d.toFixed(1)} m to the bay`, $('towMsg').textContent, t.jackknife ? 'bad' : t.warn ? 'warn' : ''];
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
  if (S.state === 'crash') return [...n, 'Contact with the trailer', 'Press Restart to try again.', 'bad'];
  const cue = m === 'driver' && R.world.cue;
  if (cue && cue.sig !== 'none') return [...n, 'Spotter: ' + { back: 'come back', slow: 'slow', stop: 'stop', left: 'hitch left', right: 'hitch right', fwd: 'pull ahead' }[cue.sig], cue.why.replace(' — ', ' for '), cue.sig === 'stop' ? 'good' : ''];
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
    $('kSig').hidden = !SIGL[m]; $('kHook').hidden = m !== 'hookup'; $('kTire').hidden = m !== 'tire';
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
    Object.assign(R.world.free, { top: hidden ? 0 : st ? phone && !over ? 150 : 40 : VIEWS[m] ? 112 : 66, bottom: st ? phone && !over ? 330 : 60 : dh, right: over && !hidden ? innerWidth - (st ? $('yardStart').querySelector('.jobs') : $('deck')).getBoundingClientRect().left : 0, left: st && over ? 130 : st && !phone ? 220 : HAND.on && m === 'spotter' && !phone && !hidden && !document.body.classList.contains('camMin') ? 330 : 0 });
    document.documentElement.style.setProperty('--deck', `${dh}px`);
  }
  labels(hidden ? '' : m);
  if (st) return;

  const [n, u, l, t, p, tone] = screen(m); text($('scN'), n); text($('scU'), u); text($('scL'), l); text($('scT'), t); text($('scP'), p || ''); $('scr').className = tone || '';
  const nb = $('deckNext'); nb.hidden = !next; if (next) { text(nb, next[0]); next = next[1]; }
  if (m === 'hookup') {
    hookDeck();
  } else if (m === 'tire') {
    const now = R.world.tire.playing() || tireNextStep()?.k; all('[data-tk]').forEach(b => { const q = b.dataset.tk; led(b, tireStepDone(q) && q !== now, S.easy && q === now); b.classList.toggle('held', (q === 'jack' && S.tire.pumping > 0) || (q === 'lower' && S.tire.pumping < 0)); });
    for (const b of $('kTire').querySelectorAll('[data-tk]')) b.disabled = busy();                                  // one step at a time: the keys rest while it plays
    $('tkBack').disabled = busy() || !S.tire.chocked;
  } else all('#kSig .key').forEach(b => led(b, false, false, S.sig[b.dataset.sig]));
}
