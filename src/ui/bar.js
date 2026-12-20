// Bottom bar: view switch (Top / Spotter / 3D) and the More menu.
import { $ } from './dom.js';
import { setView } from '../render/views.js';
import { V3 } from '../render/legacy3d.js';
import { driveActive, enterDriverView, leaveDriverView } from './controls.js';

const seg = [...document.querySelectorAll('#bar .seg button')];
seg.forEach(b => b.addEventListener('click', () => {
  if (b.dataset.view === 'driver') enterDriverView();
  else if (driveActive()) leaveDriverView(b.dataset.view);
  else setView(b.dataset.view);
  b.blur();
}));
let shown = '';
/** keep the pressed view in step with V3.mode (V cycles views too) */
export function barSync() {
  const m = driveActive() ? 'driver' : (V3.on ? V3.mode : 'top');
  if (m === shown) return; shown = m;
  for (const b of seg) b.setAttribute('aria-pressed', String(b.dataset.view === m));
  document.querySelectorAll('#spotNav button[data-sview]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.sview === m)));
}

const more = $('moreBtn'), menu = $('moreMenu');
const close = () => { menu.hidden = true; more.setAttribute('aria-expanded', 'false'); };
more.addEventListener('click', e => { e.stopPropagation(); menu.hidden = !menu.hidden; more.setAttribute('aria-expanded', String(!menu.hidden)); if (!menu.hidden) menu.querySelector('button').focus(); });
menu.addEventListener('click', close);
document.addEventListener('pointerdown', e => { if (!menu.hidden && !e.target.closest('.more')) close(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) { close(); more.focus(); } });
