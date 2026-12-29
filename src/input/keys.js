import { initAudio } from '../audio.js';
import { HAND } from './hands.js';
import { PAD } from './pad.js';
import { SIGS } from '../sim/constants.js';

import { hookOn } from '../sim/hookup.js';
import { G, S } from '../sim/state.js';
import { driveActive } from '../ui/controls.js';
import { $ } from '../ui/dom.js';
import { startHookup } from '../ui/hookup.js';
import { newSetup, restart, setEasy, unpark } from '../ui/session.js';

// ================= INPUT =================
// Every input source writes into S.sig. The driver only reads S.cmd (S.sig delayed by DRV.delay).
const keySig={}, btnSig={};
// Hand signals: only one at a time (stop > slow > come back). Hand SLOW keeps an ongoing reverse going slowly;
// it never starts the truck from a standstill, so a stray palm-down can't move a parked truck.
function syncSignals(){
  const use=!G.driverMode&&S.state==='run'&&(HAND.on||HAND.replay||window.__handOverride)&&HAND.out, sig=use?HAND.out.signal:'none';
  const moving=S.tk.v<-0.02||S.t-(S.lastBackT??-99)<1.5;
  const turn=use?HAND.out.turn||'':'';                                                      // pointing left or right steers, and keeps a moving truck creeping
  const hand={back:sig==='back', stop:sig==='stop', slow:(sig==='slow'||(turn&&sig==='none'))&&moving, left:turn==='left', right:turn==='right'};
  S.handSlowIgnored=sig==='slow'&&!moving;
  for(const k of SIGS){ const kb=!!(keySig[k]||btnSig[k]||PAD.sig[k]||(window.__extSig&&window.__extSig[k])), hd=!!hand[k];
    S.sig[k]=kb||hd; S.src[k]=hd&&!kb?'hand':kb?'key':''; }
  if(keySig.left||keySig.right||btnSig.left||btnSig.right) S.pad.on=false;                    // keys take the wheel back from the controller
  if(S.sig.back) S.lastBackT=S.t;
}
const KEYMAP={arrowdown:'back',s:'back',shift:'slow',arrowleft:'left',a:'left',arrowright:'right',d:'right',arrowup:'fwd',w:'fwd',' ':'stop'};
window.addEventListener('keydown',e=>{ if((hookOn()&&e.target.closest('#hookMenu,#viewDrawer'))||(driveActive()&&e.target.closest('#driveBar')&&[' ','Enter'].includes(e.key))) return; const k=e.key.toLowerCase();
  if(document.querySelector('.modal.open')){ if(k==='escape') document.querySelectorAll('.modal.open').forEach(m=>m.classList.remove('open')); return; }   // the window on top gets the keys
  if((k===' '||k==='enter')&&e.target.closest?.('button')) return;                          // a selected button takes its own Space and Enter
  if(KEYMAP[k]){ e.preventDefault(); initAudio(); keySig[KEYMAP[k]]=true; return; }
  if(e.repeat) return;
  if(k==='e') setEasy(!S.easy); else if(k==='g') S.guide=!S.guide; else if(k==='r') restart(); else if(k==='n') newSetup(); else if(k==='h') $('cleanBtn').click();
  else if(k==='f') document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen?.();
  else if(k==='enter' && S.state==='parked' && !S.result?.ok) unpark();
  else if(k==='enter' && S.state==='parked' && S.result?.ok) startHookup(); });
window.addEventListener('keyup',e=>{ const k=e.key.toLowerCase(); if(KEYMAP[k]) keySig[KEYMAP[k]]=false; });
function letGo(){ for(const k in keySig) keySig[k]=false; for(const k in btnSig) btnSig[k]=false; }
window.addEventListener('blur',letGo);
document.querySelectorAll('button.sig').forEach(b=>{ const s=b.dataset.sig;
  b.addEventListener('pointerdown',e=>{ initAudio(); btnSig[s]=true; b.setPointerCapture?.(e.pointerId); });
  const up=()=>{ btnSig[s]=false; };
  b.addEventListener('keydown',e=>{ if(e.key===' '||e.key==='Enter'){ e.preventDefault(); initAudio(); btnSig[s]=true; } }); b.addEventListener('keyup',up); b.addEventListener('blur',up); b.addEventListener('pointerup',up); b.addEventListener('pointercancel',up); b.addEventListener('lostpointercapture',up);
  b.addEventListener('contextmenu',e=>e.preventDefault()); });

export { keySig, btnSig, syncSignals, letGo, KEYMAP };

// a mouse or finger press never leaves a button selected, so Space stays free for Stop
document.addEventListener('click',e=>{ if(e.detail) e.target.closest?.('button')?.blur(); });
document.addEventListener('pointerup',()=>{ if(document.activeElement?.matches?.('button:not(:focus-visible)')) document.activeElement.blur(); });
