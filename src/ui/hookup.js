import { initAudio } from '../audio.js';
import { V3, proj3 } from '../render/legacy3d.js';
import { R } from '../render/bridge.js';
import { OBL, OBX, TRAIL } from '../render/models.js';
import { SX, SY, cv, cx, screenT } from '../render/top2d.js';
import { setHookAngle, setHookPanel } from '../render/views.js';
import { act, hookGeom, hotspots, resetLightCheck, stepDone } from '../sim/hookup.js';
import { STEPS, clamp } from '../sim/constants.js';
import { lessonCue } from './coach.js';
import { G, H0, S } from '../sim/state.js';
import { $, toast } from './dom.js';
import { redoHookup } from './result.js';

const hk$=id=>$(id);
function startHookup(){
  if(!(S.state==='parked'&&S.result?.ok)) return;
  S.state='hookup'; resetLightCheck(S.hook); S.hook=H0(); S.hook.t0=S.t; TRAIL.key=''; $('result').style.display='none'; document.body.classList.add('hookup'); S.cam.init=false;
  setHookPanel(null); setHookAngle('close');
  if(G.practiceOnly||G.driverMode||R.world) return;
  toast(S.easy?'<b>Hookup</b>: follow the checklist on the right. Click the parts or use the buttons.':'<b>Hookup</b>: you know the procedure. Checklist hidden in normal mode.',3400);
}
let HS=[];
function hsScreen(s){ if(R.world) return R.world.hotspotScreen(s); const p=s.p; if(V3.on) return proj3(p[0],p[1],p[2]); return [SX(p[0]-OBX*p[2]),SY(p[1]-OBL*p[2]),1]; }
function drawHotspots(){
  HS=[]; if(S.state!=='hookup'){ if(hbEl) hbEl.hidden=true; hbStop(); return; }
  screenT(); const hov=HOOK_UI.hover;
  for(const s of hotspots()){ const q=hsScreen(s); if(!q) continue; const r=13; HS.push({...s,x:q[0],y:q[1],r:r+4});
    const hot=hov&&hov.id===s.id&&hov.arg===s.arg;
    cx.beginPath(); cx.arc(q[0],q[1],r,0,7); cx.fillStyle=s.sel?'rgba(243,178,60,.95)':s.target?'rgba(94,240,230,.95)':s.done?'rgba(70,211,154,.85)':'rgba(11,15,20,.78)'; cx.fill();
    cx.lineWidth=hot?3:2; cx.strokeStyle=s.target||s.sel?'#fff':s.done?'#0b0f14':'rgba(94,240,230,.95)'; cx.stroke();
    cx.font='700 12px system-ui'; cx.textAlign='center'; cx.textBaseline='middle'; cx.fillStyle=s.done||s.sel||s.target?'#0b0f14':'#e9eef4'; cx.fillText(s.ico,q[0],q[1]+0.5);
    if(!G.sceneOnly&&(hot||(G.guideDetails&&(s.target||s.sel)))){ cx.font='600 12px system-ui'; const tw=cx.measureText(s.lab).width+14; cx.fillStyle='rgba(11,15,20,.88)'; cx.fillRect(q[0]-tw/2,q[1]-r-26,tw,20); cx.fillStyle='#e9eef4'; cx.fillText(s.lab,q[0],q[1]-r-16); }
    cx.textBaseline='alphabetic'; }
  updateHookBubble();
}
// floating tutorial callout bubble anchored directly beside the active 3D hotspot
const hbEl=$('hookBubble'), hbAct=$('hbAct');
let hbTarget=null, hbHold=false;
const hbStop=()=>{ if(hbHold){ hbHold=false; if(S.hook.crank>0) S.hook.crank=0; } };
if(hbAct){
  hbAct.addEventListener('pointerdown',e=>{ if(hbTarget==='hkDown'&&e.button===0){ e.preventDefault(); initAudio(); hbHold=true; S.hook.crank=1; hbAct.setPointerCapture?.(e.pointerId); } });
  for(const ev of ['pointerup','pointercancel','lostpointercapture']) hbAct.addEventListener(ev,hbStop);
  hbAct.addEventListener('click',e=>{ if(e.detail&&hbTarget==='hkDown') return; if(hbTarget&&hbTarget!=='hkDown') $(hbTarget)?.click(); });
}
window.addEventListener('blur',hbStop);
function updateHookBubble(){
  if(!hbEl) return;
  const h=S.hook;
  if(S.state!=='hookup'||G.sceneOnly){ hbEl.hidden=true; hbStop(); return; }
  const g=hookGeom(h), next=STEPS.find(s=>!stepDone(s.k)&&s.req);
  const tip=lessonCue(h,g,next);
  if(!tip){ hbEl.hidden=true; hbStop(); return; }
  const req=STEPS.filter(s=>s.req), done=req.filter(s=>stepDone(s.k)).length;
  hbEl.hidden=false;
  hbTarget=tip.id;
  if(hbTarget!=='hkDown') hbStop();
  $('hbStep').textContent=next?`Step ${done+1} of ${req.length}`:'Done';
  $('hbHint').textContent=tip.id==='hkDown'?'Hold':(tip.key.replace(/^Release J, then /i,''));
  $('hbTitle').textContent=tip.title;
  $('hbWhy').textContent=tip.why;
  hbAct.hidden=!tip.id;
  if(tip.id){
    const lbl={hkDown:'Hold to crank jack',hkLatch:'Close latch',hkPin:'Lock pin',hkStow:'Retract jack',hkChainD:'Driver chain',hkChainP:'Passenger chain',hkInspect:'Confirm receiver pin',hkCord:'Plug in cord',hkLights:'Run light check',hkDone:'Finish hookup'}[tip.id]||'Do step';
    if(hbAct.textContent!==lbl) hbAct.textContent=lbl;
  }
  // anchor near the active target hotspot if visible on screen
  const tSpot=HS.find(s=>s.target)||HS.find(s=>s.sel);
  if(tSpot){
    const bw=268, bh=126;
    const tx=clamp(tSpot.x+26,14,innerWidth-bw-14);
    const ty=clamp(tSpot.y-bh/2,70,innerHeight-bh-18);
    hbEl.style.left=`${Math.round(tx)}px`;
    hbEl.style.top=`${Math.round(ty)}px`;
    hbEl.style.bottom='auto';
  } else {
    hbEl.style.left='16px';
    hbEl.style.top='auto';
    hbEl.style.bottom='16px';
  }
}
const HOOK_UI={hover:null};
function hitHS(e){ for(const s of HS) if(Math.hypot(e.clientX-s.x,e.clientY-s.y)<=s.r) return s; return null; }
cv.addEventListener('pointerdown',e=>{ if(S.state!=='hookup') return; const s=hitHS(e); if(!s) return; e.stopImmediatePropagation(); e.preventDefault();
  if(s.hold){ S.hook.crank=1; const up=()=>{ if(S.hook.crank>0) S.hook.crank=0; window.removeEventListener('pointerup',up); }; window.addEventListener('pointerup',up); }
  else act(s.id,s.arg); },{capture:true});
cv.addEventListener('pointermove',e=>{ if(S.state!=='hookup'){ HOOK_UI.hover=null; return; } HOOK_UI.hover=hitHS(e); cv.style.cursor=HOOK_UI.hover?'pointer':''; });
// keys during hookup
const HKEY={l:'latch',p:'pin',t:'stow',c:'cord',i:'inspect',b:'lights'};
window.addEventListener('keydown',e=>{ if(R.world||S.state!=='hookup'||e.target.matches('input,select,textarea')||e.target.closest('#hookMenu,#viewDrawer')) return; const k=e.key.toLowerCase();
  if(k==='j'||k==='k'){ e.preventDefault(); e.stopImmediatePropagation(); S.hook.crank=k==='j'?1:-1; return; }
  if(e.repeat) return;
  if(HKEY[k]){ e.stopImmediatePropagation(); act(HKEY[k]); return; }
  if(k==='escape'&&S.hook.sel){ e.preventDefault(); e.stopImmediatePropagation(); act('chain',S.hook.sel); return; }
  if(k==='1'||k==='2'){ e.stopImmediatePropagation(); const s=k==='1'?'D':'P'; act(S.hook.sel?'loop':'chain',s); return; }
  if(k==='enter'&&!(e.target instanceof HTMLButtonElement)){ e.preventDefault(); e.stopImmediatePropagation(); act('finish'); } },{capture:true});
window.addEventListener('keyup',e=>{ const k=e.key.toLowerCase(); if((k==='j'&&S.hook.crank>0)||(k==='k'&&S.hook.crank<0)) S.hook.crank=0; });
window.addEventListener('blur',()=>{ S.hook.crank=0; });
// action bar buttons
document.querySelectorAll('#hookGrp button[data-act]').forEach(b=>{ const a=b.dataset.act;
  if(a==='down'||a==='up'){ const sgn=a==='down'?1:-1;
    b.addEventListener('pointerdown',e=>{ initAudio(); S.hook.crank=sgn; b.setPointerCapture?.(e.pointerId); });
    const stop=()=>{ if(S.hook.crank===sgn) S.hook.crank=0; }; b.addEventListener('pointerup',stop); b.addEventListener('pointercancel',stop); b.addEventListener('lostpointercapture',stop); }
  else b.addEventListener('click',()=>act(a==='chainD'?(S.hook.sel?'loop':'chain'):a==='chainP'?(S.hook.sel?'loop':'chain'):a, a==='chainD'?'D':a==='chainP'?'P':undefined)); });
$('resHook').addEventListener('click',()=>{ if(S.state==='parked') startHookup(); else redoHookup(); });

// Read-only coach: existing action validation and simulation remain authoritative.

export { hk$, startHookup, HS, hsScreen, drawHotspots, HOOK_UI, hitHS, HKEY };
