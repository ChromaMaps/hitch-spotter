import { V3, initGL } from './legacy3d.js';
import { R } from './bridge.js';
import { cv } from './top2d.js';
import { clamp } from '../sim/constants.js';
import { hookOn } from '../sim/hookup.js';
import { G, S } from '../sim/state.js';
import { stopCoach } from '../ui/coach.js';
import { driveActive, toggleDriverView } from '../ui/controls.js';
import { $, toast } from '../ui/dom.js';

// ---- view switching and mouse look ----
const VIEWS=['top','pov','chase'], VNAME={top:'Top',pov:'Spotter',chase:'3D'};
function setView(m,quiet,remember=true){
  if(m!=='top'&&!R.world&&!initGL()){ toast('3D view needs WebGL, which this browser has turned off. Staying in top view.',3200); m='top'; }
  if(m==='pov'&&S.hook) S.hook.wrists={};
  V3.mode=m; V3.on=m!=='top'; document.body.classList.toggle('v3',V3.on); $('viewBtn').textContent='View: '+VNAME[m]; V3.yawOff=0; V3.pitchOff=0;
  if(remember) try{ localStorage.setItem('hitchView2',m); }catch(e){}
  S.cam.init=false; if(!quiet) toast(m==='pov'?'<b>Spotter view</b>: what you see standing by the trailer. Drag to look around.':m==='chase'?'<b>3D view</b>: drag to orbit, scroll to zoom.':'<b>Top view</b>',2200);
}
const HOOK_ANGLES=['pov','side','close','high','top'];
const HOOK_ORBITS={side:[1.62,0.14,1.55],close:[-1.95,0.62,1.55],high:[1.78,1.18,2.6]};
const HC={angle:'pov',tire:'close',mine:false,az:0,el:0,zoom:1};   // mine: you have moved the guided view, so it no longer follows the steps
function resetHookView(){
  HC.az=HC.el=V3.yawOff=V3.pitchOff=0; HC.zoom=1; HC.mine=false; V3.drag=null;
  if(S.hook) S.hook.wrists={};
}
function setHookAngle(angle){
  if(!HOOK_ANGLES.includes(angle)) return;
  HC.angle=angle; resetHookView(); setView(angle==='pov'?'pov':angle==='top'?'top':'chase',true,false);
  if(!V3.on) HC.angle='top';
  $('hookAngle').value=HC.angle; $('hookAngle').disabled=V3.ok===false&&!R.world; $('resetAngle').disabled=!V3.on;
  document.querySelectorAll('#hookViewSeg button[data-hview]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.hview===HC.angle)));
}
function cycleView(){
  if(driveActive()) return toggleDriverView();
  if(!hookOn()) return setView(VIEWS[(VIEWS.indexOf(V3.mode)+1)%3]);
  if(V3.ok===false&&!R.world) return toast('3D is unavailable. Staying in Top view.',2200);
  setHookAngle(HOOK_ANGLES[(HOOK_ANGLES.indexOf(HC.angle)+1)%HOOK_ANGLES.length]);
}
function adjustHookView(dx,dy){
  HC.mine=true;
  if(V3.mode==='pov'){ V3.yawOff=clamp(V3.yawOff-dx*0.004,-2.6,2.6); V3.pitchOff=clamp(V3.pitchOff-dy*0.004,-1,0.9); }
  else { HC.az=(HC.az-dx*0.006)%(2*Math.PI); HC.el=clamp(HC.el+dy*0.005,-0.32,1.22); }
}
function zoomHookView(delta){ HC.mine=true; HC.zoom=clamp(HC.zoom*Math.exp(delta),0.66,2.25); }

function setHookPanel(panel){
  G.hookPanel=panel;
  $('viewDrawer').hidden=panel!=='view'; $('hookMenu').hidden=panel!=='menu';
  for(const [id,on] of [['viewMenu',panel==='view'],['checkMenu',panel==='check'],['mainMenu',panel==='menu'||panel==='controls'],['allControls',panel==='controls']]) $(id).setAttribute('aria-expanded',String(on));
  document.body.classList.toggle('hook-check',panel==='check'); document.body.classList.toggle('hook-controls',panel==='controls');
}
for(const [id,panel] of [['viewMenu','view'],['checkMenu','check'],['mainMenu','menu'],['allControls','controls']]) $(id).addEventListener('click',()=>setHookPanel(G.hookPanel===panel||(panel==='menu'&&G.hookPanel==='controls')?(panel==='controls'?'menu':null):panel));
$('allControls').addEventListener('click',()=>{if(G.hookPanel==='controls') $('hkDown').focus();});

for(const [id,cls,on,off] of [['guideDetails','hook-details','Hide guide details','Show guide details'],['sceneOnly','hook-scene-only','Show coaching strip','Clean view']]){
  $(id).addEventListener('click',()=>{
    const active=document.body.classList.toggle(cls);
    if(id==='guideDetails') G.guideDetails=active; else {G.sceneOnly=active; if(active) stopCoach();}
    $(id).setAttribute('aria-pressed',String(active)); $(id).textContent=active?on:off;
    setHookPanel(null); $('mainMenu').focus();
  });
}
$('menuGuide').addEventListener('click',()=>{ if(G.keyboardLesson) $('hookGuide').click(); setHookPanel(null); });
$('hookMenu').querySelectorAll('[data-proxy]').forEach(b=>b.addEventListener('click',()=>{setHookPanel(null); $(b.dataset.proxy).click();}));
$('hookAngle').addEventListener('change',e=>setHookAngle(e.target.value));
document.querySelectorAll('#hookViewSeg button[data-hview]').forEach(b=>b.addEventListener('click',()=>{ setHookAngle(b.dataset.hview); b.blur(); }));
$('resetAngle').addEventListener('click',resetHookView);
$('viewBtn').addEventListener('click',cycleView);
window.addEventListener('keydown',e=>{
  if(hookOn()&&G.hookPanel&&e.key==='Escape'){ const id=G.hookPanel==='check'?'checkMenu':G.hookPanel==='view'?'viewMenu':'mainMenu'; setHookPanel(null); $(id).focus(); e.preventDefault(); e.stopImmediatePropagation(); return; }
  if(e.ctrlKey||e.altKey||e.metaKey||e.target.matches('input,select,textarea,[contenteditable]')||e.target.closest('#hookMenu,#viewDrawer')||document.querySelector('.modal.open')) return;
  if(e.key.toLowerCase()==='v'&&!e.repeat){ cycleView(); return; }
  if(!hookOn()||!V3.on) return;
  const d={ArrowLeft:[-24,0],ArrowRight:[24,0],ArrowUp:[0,20],ArrowDown:[0,-20]}[e.key];
  if(!d&&!['+','=','-','_'].includes(e.key)) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if(d) adjustHookView(...d); else zoomHookView(e.key==='+'||e.key==='='?-0.12:0.12);
},{capture:true});
cv.addEventListener('pointerdown',e=>{ if(!V3.on) return; V3.drag={x:e.clientX,y:e.clientY}; cv.setPointerCapture?.(e.pointerId); });
cv.addEventListener('pointermove',e=>{ if(!V3.drag) return; const dx=e.clientX-V3.drag.x, dy=e.clientY-V3.drag.y; V3.drag={x:e.clientX,y:e.clientY};
  if(hookOn()){ adjustHookView(dx,dy); return; }
  if(V3.mode==='pov'){ V3.yawOff=clamp(V3.yawOff-dx*0.004,-2.6,2.6); V3.pitchOff=clamp(V3.pitchOff-dy*0.004,-1.0,0.9); }
  else { HC.mine=S.state==='tire'; V3.orbit.az-=dx*0.006; V3.orbit.el=clamp(V3.orbit.el+dy*0.005,0.08,1.35); } });
const endDrag=()=>{ V3.drag=null; }; cv.addEventListener('pointerup',endDrag); cv.addEventListener('pointercancel',endDrag); cv.addEventListener('lostpointercapture',endDrag);
cv.addEventListener('dblclick',()=>{ if(hookOn()){ resetHookView(); return; } HC.mine=false; V3.yawOff=0; V3.pitchOff=0; V3.orbit={az:-2.2,el:0.42,r:13}; });
cv.addEventListener('wheel',e=>{ if(hookOn()){ e.preventDefault(); zoomHookView(clamp(e.deltaY,-180,180)*0.0015); return; } if(V3.mode!=='chase') return; e.preventDefault(); HC.mine=S.state==='tire'; V3.orbit.r=clamp(V3.orbit.r*Math.exp(e.deltaY*0.001),4,30); },{passive:false});

export { VIEWS, VNAME, setView, HOOK_ANGLES, HOOK_ORBITS, HC, resetHookView, setHookAngle, cycleView, adjustHookView, zoomHookView, setHookPanel, endDrag };
