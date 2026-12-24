// Night shift interface: job bar, view bar, part labels and the control deck.
// It reads the sim and calls the same actions as the keys. It holds no rules of its own.
import { R } from '../render/bridge.js';
import { V3 } from '../render/legacy3d.js';
import { HC, setHookAngle, setView } from '../render/views.js';
import { HAND, startCamera, stopCamera } from '../input/hands.js';
import { HEAD } from '../input/head.js';
import { initAudio, isMuted, setMuted } from '../audio.js';
import { HK, STEPS } from '../sim/constants.js';
import { offset } from '../sim/geometry.js';
import { act, hookGeom, hookOn, hotspots, stepDone } from '../sim/hookup.js';
import { TIRE_STEPS, tireAct, tireNextStep, tireStepDone } from '../sim/tire.js';
import { towMetrics } from '../sim/tow.js';
import { TK } from '../sim/constants.js';
import { G, S } from '../sim/state.js';
import { lessonCue } from './coach.js';
import { chooseDriverView, driveActive, enterTireMode, enterTowMode, goMode } from './controls.js';
import { $, toast } from './dom.js';
import { newSetup, restart, setEasy } from './session.js';

const all = q => [...document.querySelectorAll(q)];
const text = (el, t) => { if (el.textContent !== t) el.textContent = t; };
const attr = (el, k, v) => { v = String(v); if (el.getAttribute(k) !== v) el.setAttribute(k, v); };
const mode = () => !G.started ? 'start' : S.state === 'tire' ? 'tire' : S.state === 'tow' ? 'tow' : hookOn() ? 'hookup' : driveActive() ? 'driver' : 'spotter';
const typing = e => e.target.matches?.('input,select,textarea,[contenteditable]') || document.querySelector('.modal.open');

// ---------- jobs ----------
let camWanted = false;
async function job(m) {
  if (HAND.loading) return;
  initAudio(); closeMenu(); goMode(m);
  if (m === 'spotter' && camWanted && !HAND.on) { camWanted = false; await camera(true); }
}
all('[data-job]').forEach(b => b.addEventListener('click', () => { job(b.dataset.job); b.blur(); }));
$('toYard').addEventListener('click', e => { $('driveExit').click(); $('result').style.display = 'none'; e.currentTarget.blur(); });
function reset() {
  const m = mode(); if (m === 'start') return;
  if (m === 'tire') enterTireMode(); else if (m === 'tow') enterTowMode(S.tow.scenario); else if (m === 'hookup') { S.state = 'run'; goMode('hookup'); } else restart();
}
$('jobReset').addEventListener('click', e => { reset(); e.currentTarget.blur(); });

// ---------- options ----------
async function camera(on) {
  if (!on) return stopCamera();
  const ok = await startCamera();
  if (ok) toast('Hand up, palm toward you, still until the ring is green. Then beckon.', 3800);
}
function difficulty(easy) {                                       // in the middle of a hookup, a tow or a tire change, keep the job going
  if (['tire', 'tow', 'hookup', 'hooked'].includes(S.state)) { S.easy = easy; try { localStorage.setItem('hitchEasy', easy ? '1' : '0'); } catch { /* private window */ } }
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
  reset: { do: () => reset(), show: () => innerWidth <= 860 },
  full: { do: () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.() },
  help: { do: () => $('helpModal').classList.add('open') },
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
$('viewRow').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { pickView(b.dataset.v); b.blur(); } });

// ---------- deck keys ----------
const hold = (b, start, stop) => {
  let on = false; const end = () => { if (on) { on = false; stop(); } };
  b.addEventListener('pointerdown', e => { if (e.button) return; initAudio(); on = true; b.setPointerCapture?.(e.pointerId); start(); });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, end);
  b.addEventListener('contextmenu', e => e.preventDefault());
};
const chain = s => act(S.hook.sel ? 'loop' : 'chain', s);
const hookDo = k => { if (k === 'D' || k === 'P') chain(k); else act(k); };
all('[data-hk]').forEach(b => {
  const k = b.dataset.hk, dir = { down: 1, up: -1 }[k];
  if (dir) hold(b, () => { S.hook.crank = dir; }, () => { if (S.hook.crank === dir) S.hook.crank = 0; });
  else b.addEventListener('click', () => { initAudio(); hookDo(k); });
});
const busy = () => !!R.world?.tire.playing();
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
let next = null; $('deckNext').addEventListener('click', e => { next?.(); e.currentTarget.blur(); });

let keyHeld = '';
addEventListener('keydown', e => {
  if (!R.world || e.ctrlKey || e.altKey || e.metaKey || typing(e)) return;
  const k = e.key.toLowerCase(), m = mode(), stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
  if (e.key === 'Escape') { closeMenu(); return; }
  if (k === 'm' && !e.repeat) { stop(); return TOG.sound.do(); }
  if (m === 'start') { if (/^[ergnv]$/.test(k)) stop(); return; }
  if (k === 'r' && !e.repeat) { stop(); return reset(); }
  if (['e', 'n', 'g'].includes(k) && m !== 'spotter' && m !== 'driver') { stop(); if (k === 'e' && !e.repeat) difficulty(!S.easy); return; }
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
  cls = 'lab ' + cls; if (b.className !== cls) b.className = cls;
  text(b.lastChild, txt); attr(b, 'aria-label', id.startsWith('nut') ? `Wheel nut ${txt}` : txt);
  b.disabled = !press; b.hidden = false; b.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
}
function labels(m, tip) {
  for (const b of pool.values()) b._seen = false;
  const w = R.world, W = innerWidth;
  if (m === 'start' && W > 860) {
    const t = S.tr, c = Math.cos(t.ph), s = Math.sin(t.ph), ox = t.x + TK.ball * c, oz = t.y + TK.ball * s;                 // the parked truck's frame, as drawn on the start screen
    for (const [k, txt, x, y, z] of [['spotter', 'Spot the truck', -1.85, 2.0, -2.75], ['driver', 'Drive it yourself', 2.1, 2.5, -0.5], ['hookup', 'Hook up the trailer', -1.97, 1.05, 0.34], ['tow', 'Back the trailer', -5.6, 1.35, 0], ['tire', 'Change a tire', TK.L, 0.95, -1.05]]) {
      const q = w.screen(ox + x * c - z * s, y, oz + x * s + z * c); if (q) label('go' + k, Math.max(100, Math.min(W - 100, q[0])), q[1], txt, 'go', () => job(k));
    }
  }
  if (m === 'hookup' && S.state === 'hookup' && HC.angle) {
    const ids = { hkDown: 'crank', hkLatch: 'latch', hkPin: 'pin', hkStow: 'stow', hkInspect: 'inspect', hkCord: 'cord' }, h = S.hook;
    for (const s of hotspots()) {
      if (S.hook.lightT >= 0) break;
      const q = w.hotspotScreen(s); if (!q) continue;
      const cur = S.easy && (s.target || ids[tip?.id] === s.id || (s.id === 'chain' && tip?.id === (s.arg === 'D' ? 'hkChainD' : 'hkChainP') && !h.sel)), txt = s.lab.replace(/ \([^)]*\)$/, '');
      const dy = s.target ? (s.arg === 'D' ? 17 : -17) : 0;                                                  // the loops are 7 cm apart: spread their markers
      label(s.id + (s.arg || ''), q[0], q[1] + dy, txt, `${s.done ? 'done' : ''} ${cur ? 'cur' : ''} ${s.sel ? 'sel' : ''}`, s.hold ? () => { h.crank = 1; } : () => act(s.id, s.arg), s.hold ? () => { if (h.crank > 0) h.crank = 0; } : null);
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
function screen(m, tip) {
  next = null;
  if (m === 'tire') {
    const T = S.tire, w = R.world.tire, now = w.playing(), s = now ? TIRE_STEPS.find(q => q.k === now) : tireNextStep(), wait = T.lowered && w.A.tq < T.torqued.length;
    const n = T.lowered ? [String(T.torqued.length), 'of 6', 'nuts tight'] : [(Math.max(0, (T.lift - 0.35) / 0.65) * 6).toFixed(1), 'cm', 'tire off the ground'];
    if (!s && !wait) { next = ['Again', () => enterTireMode()]; const e = T.errs; return [...n, 'Tire changed', (e.length ? `${e.length} mistake${e.length > 1 ? 's' : ''}. ${[...new Set(e)][0]}` : 'No mistakes.') + ' Stow the flat and the kit, then pull the blocks.']; }
    if (!s) return [...n, 'Tighten in a star pattern', 'Last nut.'];
    if (!S.easy && !now) return [...n, 'Change the tire', T.lowered ? 'Tighten the nuts in the right order.' : 'You pick the order. Mistakes are counted.'];
    return [...n, s.title, s.why];
  }
  if (m === 'tow') {
    const t = S.tow, d = Math.round(Math.abs(t.gamma) * 180 / Math.PI), k = towMetrics();
    if (t.done) next = ['Again', () => enterTowMode(t.scenario)];
    return [String(d), '°', d < 2 ? 'trailer straight' : `trailer angle, truck turned ${t.gamma > 0 ? 'right' : 'left'}`, t.done ? 'Parked in the bay' : `${k.d.toFixed(1)} m to the bay`, $('towMsg').textContent, t.jackknife ? 'bad' : t.warn ? 'warn' : ''];
  }
  if (m === 'hookup') {
    const g = hookGeom(), h = S.hook, req = STEPS.filter(s => s.req), done = req.filter(s => stepDone(s.k)).length;
    const n = h.stowed ? [String(done), `of ${req.length}`, 'steps done'] : g.seated ? [String(Math.round(g.foot * 100)), 'cm', 'jack foot off the ground'] : [String(Math.round((HK.SEAT - h.L) * 1000)), 'mm', 'coupler above the ball'];
    if (S.state === 'hooked') return [...n, 'Hookup finished', 'See the results above.'];
    if (h.lightTimer !== null) return [...n, 'Light check running', 'Watch the brake lights, then left, then right.'];
    if (h.sel) return [...n, S.easy ? tip.title : 'Pick a loop on the truck', 'Loops are on the driver side (1) and the passenger side (2).'];
    if (!S.easy) return [...n, 'Hook up the trailer', 'You pick the order. Press Done when it is ready to tow.'];
    return [...n, tip.title, tip.why];
  }
  const o = offset(), n = [...cmOr(o.d), 'ball to coupler'];
  if (S.state === 'crash') return [...n, 'Contact with the trailer', 'Press Reset to try again.', 'bad'];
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
    shown = m; document.body.dataset.mode = m; fitK = '';
    $('yardStart').hidden = $('yardOpts').hidden = !st; $('jobNav').hidden = $('deck').hidden = st;
    $('kSig').hidden = !SIGL[m]; $('kHook').hidden = m !== 'hookup'; $('kTire').hidden = m !== 'tire';
    all('#jobNav [data-job]').forEach(b => attr(b, 'aria-current', b.dataset.job === m));
    if (SIGL[m]) all('#kSig [data-l]').forEach(s => text(s, SIGL[m][s.dataset.l]));
  }
  if (viewK !== m) { viewK = m; $('viewRow').hidden = !VIEWS[m]; $('viewRow').innerHTML = (VIEWS[m] || []).map(([v, l]) => v ? `<button type="button" data-v="${v}">${l}</button>` : '<span></span>').join(''); }
  const v = viewNow(m); all('#viewRow button').forEach(b => attr(b, 'aria-pressed', b.dataset.v === v || b.dataset.v === 's:' + S.tow?.scenario && m === 'tow'));
  all('[data-tog]').forEach(b => { const t = TOG[b.dataset.tog]; if (t.on) attr(b, 'aria-pressed', t.on()); if (t.show && b.closest('#jobMenu')) b.hidden = !t.show(); });
  if (st) { all('[data-easy]').forEach(b => attr(b, 'aria-pressed', (b.dataset.easy === '1') === S.easy)); text($('easyNote'), S.easy ? 'Shows each step.' : 'You remember the steps.'); }

  // tell the renderer which part of the screen is free
  const k = [innerWidth, innerHeight, m, hidden, HAND.on, document.body.classList.contains('camMin')].join();
  if (k !== fitK) {
    fitK = k; const phone = innerWidth <= 860, dh = st || hidden ? 0 : innerHeight - $('deck').getBoundingClientRect().top;
    Object.assign(R.world.free, { top: hidden ? 0 : st ? phone ? 150 : 40 : VIEWS[m] ? 112 : 66, bottom: st ? phone ? 330 : 60 : dh, left: st && !phone ? 220 : HAND.on && m === 'spotter' && !phone && !hidden && !document.body.classList.contains('camMin') ? 330 : 0 });
    document.documentElement.style.setProperty('--deck', `${dh}px`);
  }
  const tip = hookOn() ? lessonCue(S.hook, hookGeom(), STEPS.find(s => s.req && !stepDone(s.k))) : null;
  labels(hidden ? '' : m, tip);
  if (st) return;

  const [n, u, l, t, p, tone] = screen(m, tip); text($('scN'), n); text($('scU'), u); text($('scL'), l); text($('scT'), t); text($('scP'), p || ''); $('scr').className = tone || '';
  const nb = $('deckNext'); nb.hidden = !next; if (next) { text(nb, next[0]); next = next[1]; }
  if (m === 'hookup') {
    const h = S.hook, cur = S.easy && S.state === 'hookup' ? tip?.id : '', D = { down: stepDone('weight'), up: h.liftTest, latch: h.latched, pin: h.pinned, stow: h.stowed, D: h.chainD, P: h.chainP, inspect: h.inspected, cord: h.cord, lights: h.lights };
    const ID = { down: 'hkDown', latch: 'hkLatch', pin: 'hkPin', stow: 'hkStow', D: 'hkChainD', P: 'hkChainP', inspect: 'hkInspect', cord: 'hkCord', lights: 'hkLights', finish: 'hkDone' };
    all('[data-hk]').forEach(b => { const q = b.dataset.hk; b.classList.toggle('cur', !!cur && ID[q] === cur); b.classList.toggle('done', !!D[q] && ID[q] !== cur); b.classList.toggle('held', (q === 'down' && h.crank > 0) || (q === 'up' && h.crank < 0)); });
    text(document.querySelector('[data-hk=D] span'), h.sel ? 'Driver loop' : 'Driver chain'); text(document.querySelector('[data-hk=P] span'), h.sel ? 'Pass. loop' : 'Pass. chain');
  } else if (m === 'tire') {
    const now = R.world.tire.playing() || tireNextStep()?.k; all('[data-tk]').forEach(b => { const q = b.dataset.tk; led(b, tireStepDone(q) && q !== now, S.easy && q === now); b.classList.toggle('held', (q === 'jack' && S.tire.pumping > 0) || (q === 'lower' && S.tire.pumping < 0)); });
  } else all('#kSig .key').forEach(b => led(b, false, false, S.sig[b.dataset.sig]));
}
