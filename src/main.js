import '@fontsource-variable/archivo/wdth.css';
import './ui/styles.css';
import './ui/night.css';
import { deck } from './ui/deck.js';
import { barSync } from './ui/bar.js';
import { audioStep, blip, clunk, sound } from './audio.js';
import { on } from './sim/events.js';
import { R } from './render/bridge.js';
import { setHookAngle, HC } from './render/views.js';
import { finishHookup } from './ui/result.js';
import { uiHead } from './ui/controls.js';
import './ui/coach.js';
import './ui/hookup.js';
import './input/keys.js';
import { BeckonEngine } from './input/beckon.js';
import { HAND, camTip, drawCamPanel, handFrame, stepReplay, trackHands } from './input/hands.js';
import { syncSignals } from './input/keys.js';
import { readPad } from './input/pad.js';
import { ARMS, updateArms } from './render/arms.js';
import { V3, overlay3d, render3d, view3Centre } from './render/legacy3d.js';
import { CHAR, MOD, PROPS } from './render/models.js';
import { H, W, cx, drawGuide, drawLabels, drawMarkers, drawScene, orderBoxes, screenT, updateCam } from './render/top2d.js';
import { setView } from './render/views.js';
import { DRV, STEPS, TK, TR } from './sim/constants.js';
import { driverStep, recordSignals } from './sim/driver.js';
import { TOW_CFG, initTow, towMetrics, towStep } from './sim/tow.js';
import { TIRE_STEPS, initTire, tireAct, tireBack, tireNextStep, tireSkip, tireStep } from './sim/tire.js';
import { ballPos, collision, offset, spotterHit, spotterPose } from './sim/geometry.js';
import { act, crankStep, hookBack, hookGeom, hookOn, hotspots, stepDone } from './sim/hookup.js';
import { G, S } from './sim/state.js';
import { hookHud } from './ui/coach.js';
import { chooseDriverView, goMode, driveActive, driveDisplay } from './ui/controls.js';
import { $, coach, toast } from './ui/dom.js';
import { drawHitch } from './ui/hitchview.js';
import { drawHotspots, startHookup } from './ui/hookup.js';
import { hud } from './ui/hud.js';
import { showResult } from './ui/result.js';
import { newSetup, restart, setEasy } from './ui/session.js';

// ================= LOOP =================
function step(dt){
  syncSignals(); if(S.state==='hookup'){ S.t+=dt; crankStep(dt); }
  if(G.started && S.state==='tow'){ S.t+=dt; towStep(dt); }
  if(G.started && S.state==='tire'){ S.t+=dt; tireStep(dt); }
  if(G.started && S.state==='run'){
    S.t+=dt; recordSignals(); driverStep(dt);
    const hit=collision()||(spotterHit()?'The truck hit you. Stand on the driver\'s side, clear of the truck\'s path.':null); if(hit){ S.state='crash'; S.tk.v=0; clunk(); blip(140,.4,.4,0,'sawtooth',.4); showResult(hit); }
    const o=offset();
    if(G.driverMode&&o.d<1.0) G.overshoot=Math.max(G.overshoot,-o.lon);
    if(S.state==='run'&&!G.driverMode){
      if(o.d<1.5 && S.tk.v<-.45 && S.src.back!=='hand') coach('fast','Too fast this close. Hold <b>Slow</b> for the last metre.');
      if(o.lon<-.12 && o.d<.5) coach('past','Ball is past the socket. Signal <b>Stop</b>, then <b>Pull ahead</b>.');
      if(S.cmd.stop && Math.abs(S.tk.v)<.01 && o.d>=DRV.parkRange) coach('far','Driver stopped. Too far from the trailer to park.',8);
      if(HAND.on && S.tk.v<-.05 && !HAND.out?.anyHand) coach('lost','Driver lost sight of your hand and is stopping.',5);
      if(HAND.on && S.handSlowIgnored && Math.abs(S.tk.v)<.01) coach('slowIdle','<b>Slow</b> keeps a reverse going. Beckon first, then switch to slow.',6);
      if(HAND.on && o.d<1.5 && S.tk.v<-.45 && S.src.back==='hand') coach('handSlow','Close now. Switch to <b>Slow</b>: arm out, palm facing the ground.',6);
    }
  }
}
// ================= FRAME =================
let last=performance.now();
function frame(now){
  const dt=Math.min(.05,(now-last)/1000); last=now;
  if(!R.world&&!document.body.classList.contains('classic')) return requestAnimationFrame(frame);   // still loading: the cover is up
  trackHands(); stepReplay(); readPad();
  step(dt); audioStep(G.started); updateCam(dt);
  if(R.world){ updateArms(dt,now/1000); R.world.render(dt); screenT(); R.world.overlay(cx,W,H); }
  else if(V3.on&&render3d(dt)) overlay3d();
  else { if(V3.on) setView('top',true); updateArms(dt,now/1000); drawScene(); drawGuide(); drawMarkers(); drawLabels(); }
  if(!R.world) drawHotspots(); if(!hookOn()&&!driveActive()) drawHitch(); drawCamPanel(); hud(); hookHud(); driveDisplay(); barSync(); deck();
  requestAnimationFrame(frame);
}

// ================= EVENTS FROM THE SIM =================
on('sound',sound);
on('toast',(m,ms)=>toast(m,ms));
on('parked',()=>showResult());
on('finish',()=>finishHookup());
on('head',()=>uiHead());
on('hooklog',(kind,msg)=>{
  if(kind==='err'){ blip(220,.18,.18,0,'sawtooth',.7); toast('⚠ '+msg,3200); }
  else if(kind==='ok'){ blip(990,.08,.1); if(G.guideDetails&&!G.sceneOnly) toast(msg,1800); }
  else if(G.guideDetails&&!G.sceneOnly) toast(msg,2200);
});

// ================= START =================
setEasy(S.easy,true);
setView((()=>{ try{ return localStorage.getItem('hitchView2')||'chase'; }catch{ return 'chase'; } })(),true,false);
// the Three.js world loads on its own; until it does (or if WebGL is off) the old renderer draws
import('./render/world.js').then(m=>{ R.world=m.WORLD; document.body.classList.add('sw3ready','night'); S.cam.init=false; })
  .catch(e=>{ document.body.classList.add('classic'); console.warn('World renderer unavailable, using the classic views',e); });
// test hooks: drive the sim headlessly, or replay a Wave Lab recording through the beckon engine
window.__hitch={toast,sound,hookOn,view3Centre,R,G,driveInfo:()=>({active:driveActive(),perspective:G.drivePerspective,driverMode:G.driverMode}),setPerspective:m=>chooseDriverView(m),startDrive:()=>$('driveStart').click(),
  hook:()=>S.hook,act,hookBack,tireBack,startHookup,startTow:initTow,startTire:initTire,goMode,tireAct,tireSkip,tireNextStep,TIRE_STEPS,towMetrics,TOW_CFG,hookGeom,STEPS,stepDone,hotspots,V3,setView,setHookAngle,HC,render3d,spotterPose,ARMS,CHAR,S,setEasy,MOD,PROPS,orderBoxes,step,offset,collision,newSetup,restart,ballPos,TK,TR,DRV,HAND,handFrame,BeckonEngine,camTip,setStarted:v=>G.started=v,
  replay:rec=>{ BeckonEngine.setAR(rec.ar||16/9); HAND.E=BeckonEngine.newEngine(); HAND.out=null; HAND.replay={rec,i:0,w0:performance.now()/1000}; }};
requestAnimationFrame(frame);
