import { emit } from './events.js';
import { DRV, PASS, TK, clamp } from './constants.js';
import { hd, offset, truckPoly, yardOut } from './geometry.js';
import { G, S } from './state.js';

// ================= DRIVER =================
function recordSignals(){
  S.hist.push({t:S.t, s:{...S.sig}});
  while(S.hist.length>2 && S.hist[1].t<=S.t-DRV.delay) S.hist.shift();
  const h=S.hist[0]; if(h && h.t<=S.t-DRV.delay) S.cmd={...h.s};
}
function driverStep(dt){
  const tk=S.tk, c=G.driverMode?{...S.sig,slow:S.sig.back&&S.sig.slow}:S.cmd;
  let vT=0, a=DRV.dec;
  if(c.stop){ vT=0; a=DRV.decStop; }
  else if(c.back||c.slow) { vT=-(c.slow?DRV.vSlow:DRV.vBack); a=DRV.acc; }
  else if(c.fwd){ vT=DRV.vFwd; a=DRV.acc; }
  if(G.driverMode&&S.pad.gas&&!c.stop) vT*=S.pad.gas;
  if(Math.abs(vT)<Math.abs(tk.v) || Math.sign(vT)!==Math.sign(tk.v)) a=Math.max(a, c.stop?DRV.decStop:DRV.dec);
  tk.v += clamp(vT-tk.v,-a*dt,a*dt);
  const dT = c.left&&!c.right ? -TK.maxSteer : c.right&&!c.left ? TK.maxSteer : 0;
  const pad=G.driverMode&&S.pad.on;                                  // a game controller: the wheel follows the stick, the trigger sets the speed
  tk.d += clamp((pad&&!dT?S.pad.steer*TK.maxSteer:dT)-tk.d,-TK.steerRate*dt,TK.steerRate*dt);
  const from={...tk}, out0=yardOut(truckPoly(tk)), n=4, h=dt/n;
  for(let k=0;k<n;k++){ const u=hd(tk.th); tk.x+=tk.v*u[0]*h; tk.y+=tk.v*u[1]*h; tk.th+=tk.v*Math.tan(tk.d)/TK.L*h; }
  const out=yardOut(truckPoly(tk));                                   // the edge of the yard: the truck stops, and only moves again the way it came
  if(out>0&&out>out0){ if(!S.edge) emit('sound','thud'); S.edge=tk.v<0?'back':'ahead'; Object.assign(tk,from,{v:0,d:tk.d}); } else if(out<-0.25) S.edge='';
  const moving=Math.abs(tk.v)>.01;
  if(moving) S.wasMoving=true; else if(S.wasMoving){ S.wasMoving=false; S.stops++; }
  S.maxV=Math.max(S.maxV,-tk.v);
  if(c.stop && !moving){ S.stopHeld+=dt; if(S.stopHeld>=DRV.parkHold && offset().d<DRV.parkRange) park(); }
  else S.stopHeld=0;
  // auto-lock dwell: hold the ball over the coupler for 3 s without needing Space
  const dist=offset().d;
  if(dist<=PASS && Math.abs(tk.v)<0.08){
    S.lockHeld=(S.lockHeld||0)+dt;
    if(S.lockHeld>=DRV.lockHold && S.state==='run') park();
  } else S.lockHeld=0;
}
function park(){
  const u=hd(S.tk.th), r=(Math.random()*2-1)*.02; S.tk.x+=u[0]*r; S.tk.y+=u[1]*r; S.tk.v=0;
  S.state='parked'; emit('sound','clunk'); emit('parked');
}

export { recordSignals, driverStep, park };
