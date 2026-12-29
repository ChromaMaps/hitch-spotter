// Xbox and other standard game controllers (the browser's Gamepad API, standard mapping).
// Driving is analog and matches Slope Walk: left stick steers, right trigger goes ahead, left trigger brakes and reverses.
// Everything else presses the same buttons you would click, so a controller can do nothing the screen cannot.
import { S } from '../sim/state.js';
import { on } from '../sim/events.js';

const A = 0, B = 1, X = 2, Y = 3, LB = 4, RB = 5, LT = 6, RT = 7, VIEW = 8, MENU = 9, UP = 12, DOWN = 13, LEFT = 14, RIGHT = 15, DEAD = 0.12, PULL = 0.08;
const PAD = { sig: {}, lit: false, prev: [], stick: 0, gp: null };          // lit: the controller was the last thing used, so the deck names its buttons
const $ = id => document.getElementById(id), shown = b => b && !b.hidden && !b.disabled && b.offsetParent, press = b => { if (shown(b)) { b.click(); return true; } return false; };
const live = a => Math.abs(a) < DEAD ? 0 : Math.sign(a) * ((Math.abs(a) - DEAD) / (1 - DEAD)) ** 1.4;        // fine control near the middle

function first() { try { return [...navigator.getGamepads?.() || []].find(g => g?.connected && g.mapping === 'standard') || [...navigator.getGamepads?.() || []].find(g => g?.connected); } catch { return null; } }      // some embedded pages are not allowed to read controllers
const step = (list, by) => { const i = list.findIndex(b => b.getAttribute('aria-pressed') === 'true'); press(list[(Math.max(0, i) + by + list.length) % list.length]); };
const views = () => [...document.querySelectorAll('#viewRow button')].filter(b => !b.dataset.v.startsWith('s:'));
const view = v => press(document.querySelector(`#viewRow [data-v="${v}"]`));
const jobs = () => { const l = [...document.querySelectorAll('#yardStart .jobs button')].filter(shown); return l.length ? l : [...document.querySelectorAll('#labs .lab.go')].filter(b => !b.hidden); };       // the list on a phone, the markers on a computer
const focusJob = by => { const l = jobs(); if (!l.length) return; const i = l.indexOf(document.activeElement); l[i < 0 ? 0 : (i + by + l.length) % l.length].focus({ focusVisible: true }); };

/** Read the controller once a frame, before the sim moves. */
export function readPad() {
  const gp = first(), sig = PAD.sig = {}; PAD.gp = gp; S.pad.steer = S.pad.gas = 0;
  if (!gp) { S.pad.on = false; PAD.prev = []; return; }
  const down = i => !!gp.buttons[i]?.pressed, val = i => gp.buttons[i]?.value || 0, was = PAD.prev, hit = i => down(i) && !was[i], x = live(gp.axes[0] || 0), y = gp.axes[1] || 0, m = document.body.dataset.mode;
  PAD.prev = gp.buttons.map(b => b.pressed);
  const tilt = Math.abs(y) > 0.6 ? Math.sign(y) : 0, nudge = tilt && tilt !== PAD.stick ? tilt : 0; PAD.stick = tilt;
  if (x || nudge || gp.buttons.some(b => b.pressed || b.value > PULL)) PAD.lit = true;
  if (document.querySelector('.modal.open')) { if (hit(A) || hit(B)) document.querySelectorAll('.modal.open').forEach(q => q.classList.remove('open')); const c = document.querySelector('.modal.open .card'); if (c) c.scrollTop += y * (Math.abs(y) > DEAD ? 14 : 0); return; }
  if (m === 'start') { if (hit(DOWN) || nudge > 0) focusJob(1); if (hit(UP) || nudge < 0) focusJob(-1); if (hit(A)) { if (!jobs().includes(document.activeElement)) focusJob(0); document.activeElement.click(); } return; }

  if (hit(MENU)) { $('toYard').click(); return; }
  if (hit(VIEW)) step(views(), 1);
  if (hit(DOWN)) $('jobReset').click();
  if (m === 'hookup' || m === 'tire') {
    if (hit(A)) press($('hkGo')); if (hit(X)) press($('hkAlt')); if (hit(B)) press($('hkBack'));
    const s = [...document.querySelectorAll('#hkSteps button')], i = s.findIndex(b => b.classList.contains('cur')), by = hit(RB) || hit(RIGHT) ? 1 : hit(LB) || hit(LEFT) ? -1 : 0;
    if (by) press(s[Math.max(0, Math.min(s.length - 1, (i < 0 ? by > 0 ? -1 : s.length : i) + by))]);
    return;
  }
  if (hit(A) && (press($('deckNext')) || [...document.querySelectorAll('#result .btns button')].some(press))) return;
  if (m === 'driver' || m === 'tow') {
    const go = val(RT), rev = val(LT); sig.stop = down(B) || (go > PULL && rev > PULL); sig.fwd = go > PULL && !sig.stop; sig.back = rev > PULL && !sig.stop;
    S.pad.gas = sig.fwd ? 0.25 + 0.75 * go : sig.back ? 0.25 + 0.75 * rev : 0; S.pad.steer = x; if (x || S.pad.gas) S.pad.on = true;
    if (hit(LB)) view('left'); if (hit(RB)) view('right'); if (hit(Y)) view(m === 'tow' ? 'both' : 'dash'); if (hit(X)) view('outside');
    if (hit(UP) && m === 'tow') press($('towShow'));
  } else {
    S.pad.on = false; sig.stop = down(B); sig.slow = down(X); sig.fwd = down(Y) || val(RT) > PULL; sig.back = down(A) || val(LT) > PULL; sig.left = down(LEFT) || x < 0; sig.right = down(RIGHT) || x > 0;
  }
}
/** A short shake when something is hit. */
on('sound', k => { if (PAD.lit && k === 'thud') PAD.gp?.vibrationActuator?.playEffect?.('dual-rumble', { duration: 220, strongMagnitude: 0.8, weakMagnitude: 0.4 })?.catch?.(() => {}); });
addEventListener('keydown', () => { PAD.lit = false; }, true);
addEventListener('pointerdown', () => { PAD.lit = false; }, true);

/** What each deck key is called on the controller. */
const NAMES = { spotter: { back: 'A', slow: 'X', left: 'Stick left', right: 'Stick right', fwd: 'Y', stop: 'B' }, driver: { back: 'Left trigger', slow: 'Press lightly', left: 'Stick left', right: 'Stick right', fwd: 'Right trigger', stop: 'B' } };
NAMES.tow = NAMES.driver;
export { NAMES, PAD };
