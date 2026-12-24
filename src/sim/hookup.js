import { emit } from './events.js';
import { HK, LOOP, SOCKET, clamp } from './constants.js';
import { toWorld } from './geometry.js';
import { S } from './state.js';

// ================= PHASE 4: HOOKUP =================
// Sequence: lower the jack until the coupler sits fully on the ball and the
// truck takes the weight; coupler latch locked with a pin; retract and stow the jack; safety chains crossed, not dragging;
// hitch pin through the receiver; cord not tangled in the chains; lights working.
// Jack model: L = how far the jack has been cranked (m of leg retraction). The tongue follows L until the coupler seats on the
// ball (SEAT); after that the truck takes the load (squats up to 3 cm), then the foot lifts off the ground.
function hookGeom(h=S.hook){
  let d, tz;
  if(h.L<=HK.SEAT){ d=h.L; tz=(h.latched&&h.seatedOnce)?HK.SEAT-h.L:0; }     // latched: lifting the tongue lifts the truck's ball too
  else { const s=clamp((h.L-HK.SEAT)*0.6,0,HK.SQUAT); d=HK.SEAT+s; tz=-s; }
  const foot=h.stowed?0.3:Math.max(0,h.L-d);
  return {d, tz, foot, seated:h.L>=HK.SEAT-0.004, weight:h.L>=HK.SEAT+0.05-1e-6};
}
const hookOn=()=>S.state==='hookup'||S.state==='hooked';
// truck safety loops and 7-pin socket, in the truck frame
function lampOn(b,dyn){ const h=S.hook; if(h.lightT<0) return null; const t=performance.now()/1000-h.lightT; if(t>=3.6) return null;
  const left=b.y[0]<0, ph=t<1.2?'brake':t<2.4?'L':'R', blink=(t*3)%1<0.55;
  return ph==='brake'?true:(ph==='L'?left:!left)&&blink; }

// ---------- actions ----------
function hlog(kind,msg){ S.hook.log.push({t:S.t-S.hook.t0,kind,msg}); emit('hooklog',kind,msg); }
function mistake(id,msg){ const h=S.hook; h.errs[id]=(h.errs[id]||0)+1; hlog('err',msg); }
function resetLightCheck(h){
  if(h.lightTimer!==null) clearTimeout(h.lightTimer);
  h.lightTimer=null; h.lightT=-1; h.lights=false;
}
// One-click jack: 'goal' is where the jack is heading by itself; it eases in and out of each stop.
const JACK_CLEAR=HK.SEAT+HK.SQUAT+HK.STOWLIFT+0.012, JACK_LOADED=HK.SEAT+0.052;
function jackStep(dt){
  const h=S.hook; if(h.goal==null) return;
  const left=h.goal-h.L, dir=Math.sign(left), was=hookGeom(h), v=Math.min(HK.RATE,0.006+Math.abs(left)*1.6,0.006+Math.abs(h.L-h.from)*2.4);
  if(Math.abs(left)<=v*dt){ h.L=h.goal; h.goal=null; } else h.L+=dir*v*dt;
  h.crankPh+=dir*v/HK.RATE*dt*7;
  const g=hookGeom(h);
  if(dir>0&&g.seated&&!h.seatedOnce){ h.seatedOnce=true; hlog('ok','Coupler is down on the ball.'); }
  if(dir<0&&!g.seated&&!h.latched) h.seatedOnce=false;
  if(g.weight&&!was.weight) hlog('ok','The truck has taken the weight.');
  if(h.goal==null&&h.then){ const next=h.then; h.then=null; applyHookAction(next); }
}
/** Jump the jack to where it is heading, with whatever follows it. */
function hookSkip(){ for(let i=0;i<2000&&S.hook.goal!=null;i++) jackStep(0.05); }
const jackTo=L=>{ const h=S.hook; h.crank=0; h.from=h.L; h.goal=L; };
/** Undo the last thing done: put the current step back to its start, or reopen the step before it. Never counts as a mistake. */
function hookBack(){
  const h=S.hook, g=hookGeom(h); if(!hookOn()||h.goal!=null) return false;
  if(S.state==='hooked'){ S.state='hookup'; h.done=false; }
  h.crank=0; h.then=null;
  if(h.sel) h.sel=null;
  else if(h.lights||h.lightTimer!==null) resetLightCheck(h);
  else if(h.cord) h.cord=false;
  else if(h.inspected) h.inspected=false;
  else if(h.chainD||h.chainP) h.chainD=h.chainP=null;
  else if(h.stowed){ h.stowed=false; jackTo(JACK_LOADED); }
  else if(h.pinned&&h.L>JACK_LOADED+0.004) jackTo(JACK_LOADED);
  else if(h.liftTest) h.liftTest=false;
  else if(h.pinned) h.pinned=false;
  else if(h.latched) h.latched=false;
  else if(h.L>HK.SEAT+0.004) jackTo(HK.SEAT);
  else if(g.seated||h.L>0.001) jackTo(0);
  else return false;
  return true;
}
function crankStep(dt){
  jackStep(dt);
  const h=S.hook; if(S.state!=='hookup'||!h.crank) return;
  if(h.stowed){ h.crank=0; return mistake('crankStowed','The jack is stowed. Swing it down before cranking.'); }
  const g0=hookGeom(h); let L=h.L+h.crank*HK.RATE*dt;
  if(h.crank<0){ if(h.latched&&h.seatedOnce&&L<HK.SEAT-HK.LIFTTEST){ L=HK.SEAT-HK.LIFTTEST; if(!h.liftTest){ h.liftTest=true; hlog('ok','Lift test passed: the latched coupler holds the ball (the truck rose 3 cm).'); } } }
  h.L=clamp(L,0,HK.LMAX); h.crankPh+=h.crank*dt*7;
  const g=hookGeom(h);
  if(g.seated&&!h.seatedOnce){ h.seatedOnce=true; hlog('ok','Coupler is down on the ball.'); }
  if(g.weight&&!g0.weight) hlog('ok','The truck has taken the weight. Keep cranking to lift the jack foot.');
  if(h.seatedOnce&&!h.latched&&!g.seated&&g0.seated){ h.seatedOnce=false; hlog('info','Coupler lifted off the ball (it wasn\'t latched).'); }
  if(h.crank>0&&h.L>=HK.LMAX-1e-4) h.crank=0;
}
// Input-neutral action boundary: a future gesture adapter can use the same
// validated actions. The POV renderer only reads state; it cannot complete steps.
function act(a,arg){
  const h=S.hook, id=a==='inspect'?'inspect':a;
  if(S.hook.goal!=null&&a!=='finish'){                                          // the jack is moving by itself: wait for it, hands off
    if(S.easy||['jack','lift','stow','liftstow','inspect','lights'].includes(a)) return;
    S.hook.goal=S.hook.then=null; return mistake('pinch','Pinch point: keep your hands off the coupler, chains and cord while the jack is moving.');
  }
  const visual=['latch','pin','stow','chain','loop','cord','inspect'].includes(a);
  const part=visual&&S.state==='hookup'?hotspots().find(p=>p.id===id&&(arg==null||p.arg===arg)):null;
  const snapshot=()=>[h.latched,h.pinned,h.stowed,h.chainD,h.chainP,h.sel,h.cord,h.inspected,h.log.length];
  const before=part?snapshot():null;
  const result=applyHookAction(a,arg);
  const after=part?snapshot():null;
  if(part&&(before.slice(0,8).some((v,i)=>v!==after[i])||(a==='inspect'&&after[8]>before[8]&&h.log.at(-1)?.kind==='ok')))
    h.handCue={p:part.p, side:arg==='D'?'L':'R', at:performance.now()/1000};
  return result;
}
function applyHookAction(a,arg){
  const h=S.hook; if(S.state!=='hookup') return; const g=hookGeom(h);
  // pinch point: hands stay off the coupler, chains and cord while the jack is moving the tongue
  if(h.crank&&!h.stowed&&['latch','pin','chain','loop','cord'].includes(a)){ h.crank=0; return mistake('pinch','Pinch point: stop cranking before you put your hands on the coupler, chains or cord.'); }
  switch(a){
    case 'latch':
      if(h.latched){ if(h.pinned) return mistake('unlatchPinned','Pull the pin before opening the latch.'); h.latched=false; return hlog('info','Latch opened.'); }
      if(!g.seated) return mistake('latchEarly','Latch can\'t lock: the coupler isn\'t down on the ball yet. Lower the jack first.');
      h.latched=true; return hlog('ok','Coupler latch closed.');
    case 'pin':
      if(h.pinned){ if(h.stowed) return mistake('unpinStowed','Swing the jack down before pulling the pin.'); h.pinned=h.liftTest=false; return hlog('info','Pin pulled.'); }
      if(!h.latched) return mistake('pinEarly','The pin only goes in once the latch is closed.');
      h.pinned=true; return hlog('ok','Latch pinned.');
    case 'jack':                                                                  // one click: carry on to the jack's next stop
      if(h.stowed) return hlog('info','The jack is already stowed.');
      return jackTo(!g.seated?HK.SEAT:!g.weight?JACK_LOADED:JACK_CLEAR);
    case 'lift':                                                                  // one click: jack up until the truck lifts too, then back down
      if(h.stowed) return hlog('info','Swing the jack down before the lift test.');
      if(!(h.latched&&h.pinned)) return mistake('liftEarly','Close and pin the latch before the lift test, or the coupler comes off the ball.');
      h.then='liftdown'; return jackTo(HK.SEAT-HK.LIFTTEST);
    case 'liftdown': h.then='liftdone'; return jackTo(JACK_LOADED);
    case 'liftdone': h.liftTest=true; return hlog('ok','Lift test passed: the truck rose with the trailer, so the latch has hold of the ball.');
    case 'liftstow':                                                              // one click: foot clear of the ground, then stow
      if(!(h.latched&&h.pinned)) return mistake('stowEarly','Never stow the jack before the coupler is latched and pinned: the tongue could drop.');
      if(g.foot>=HK.STOWLIFT) return applyHookAction('stow');
      h.then='stow'; return jackTo(JACK_CLEAR);
    case 'cross':                                                                 // one click: both chains, each to the opposite loop
      if(h.chainD==='P'&&h.chainP==='D') return;
      if(!g.seated) return mistake('chainsEarly','Get the coupler down on the ball before you reach under for the chains.');
      h.sel=null; h.chainD='P'; h.chainP='D'; return hlog('ok','Safety chains crossed under the coupler.');
    case 'stow':
      if(h.stowed){ h.stowed=false; return hlog('info','Jack swung back down.'); }
      if(!(h.latched&&h.pinned)) return mistake('stowEarly','Never stow the jack before the coupler is latched and pinned: the tongue could drop.');
      if(g.foot<HK.STOWLIFT) return hlog('info',g.weight?'Keep cranking: lift the jack foot well clear of the ground first.':'The jack is still holding the tongue. Crank until the truck takes the weight.');
      h.stowed=true; return hlog('ok','Jack retracted and stowed.');
    case 'chain':
      if(h.sel===arg){ h.sel=null; return; }
      if((arg==='D'?h.chainD:h.chainP)){ if(arg==='D') h.chainD=null; else h.chainP=null; return hlog('info',`${arg==='D'?'Driver':'Passenger'}-side chain unhooked.`); }
      h.sel=arg; return hlog('info',`${arg==='D'?'Driver':'Passenger'}-side chain picked up. Now pick a loop on the truck.`);
    case 'loop':
      if(!h.sel) return hlog('info','Pick up a chain first.');
      if((h.sel==='D'?h.chainP:h.chainD)===arg) return hlog('info','That loop is taken. Use the other one.');
      if(h.sel==='D') h.chainD=arg; else h.chainP=arg;
      { const crossed=h.sel!==arg; emit('sound','blip',1200,.05,.08); hlog(crossed?'ok':'info',`${h.sel==='D'?'Driver':'Passenger'}-side chain hooked to the ${arg==='D'?'driver':'passenger'}-side loop${crossed?' (crossed).':'.'}`); }
      h.sel=null; return;
    case 'cord':
      resetLightCheck(h); h.cord=!h.cord; if(h.cord){ return hlog('ok','Light cord plugged in, routed above the chains.'); } return hlog('info','Cord unplugged.');
    case 'inspect': h.inspected=true; return hlog('ok','Receiver pin and clip are in place.');
    case 'lights':
      if(!h.cord){ h.lightT=-1; return mistake('noLights','Driver works the brakes and signals: no trailer lights. Plug in the cord.'); }
      if(h.lightTimer!==null) return emit('toast','Light check in progress. Wait for it to finish.',2200);
      resetLightCheck(h);
      h.lightT=performance.now()/1000;
      const timer=setTimeout(()=>{
        if(S.hook!==h||S.state!=='hookup'||!h.cord||h.lightTimer!==timer) return;
        h.lightTimer=null; h.lightT=-1; h.lights=true;
        hlog('ok','Brakes, left and right signals all work.');
      },3600);
      h.lightTimer=timer;
      return hlog('info','Light check in progress: brakes, left signal, right signal.');
    case 'finish': return emit('finish');
  }
}
function stepDone(k,h=S.hook){ const g=hookGeom(h);
  return k==='seated'?g.seated||h.stowed||h.latched : k==='weight'?(g.weight||h.stowed||!!h.then?.startsWith('lift')) : k==='chains'?(h.chainD==='P'&&h.chainP==='D') : !!h[k]; }
// ---------- hotspots: clickable parts, drawn over the 2D or 3D view ----------
function hotspots(){
  const h=S.hook, g=hookGeom(h), d=g.d, jy=0.34, L=[], tr=(x,y,z)=>{ const w=toWorld([S.tr.x,S.tr.y],S.tr.ph,x,y); return [w[0],w[1],z]; };
  const tk=(p)=>{ const w=toWorld([S.tk.x,S.tk.y],S.tk.th,p[0],p[1]); return [w[0],w[1],p[2]+g.tz]; };
  if(!h.stowed) L.push({id:'crank',p:tr(-0.5,jy+0.115,0.93-d),lab:'Jack crank (hold, or hold J)',ico:'J',hold:true});
  L.push({id:'latch',p:tr(-0.12,0,0.775-d),lab:h.latched?'Open latch':'Close latch (L)',ico:'L',done:h.latched});
  L.push({id:'pin',p:tr(-0.09,h.pinned?-0.06:-0.075,(h.pinned?0.755:0.724)-d),lab:h.pinned?'Pull pin':'Insert pin (P)',ico:'P',done:h.pinned});
  L.push({id:'stow',p:tr(-0.5,jy,0.62-d),lab:h.stowed?'Swing jack down':'Stow jack (T)',ico:'T',done:h.stowed});
  for(const s of ['D','P']){ const hooked=s==='D'?h.chainD:h.chainP; L.push({id:'chain',arg:s,p:tr(-0.58,(s==='D'?-1:1)*0.36,0.36-d),lab:hooked?`Unhook ${s==='D'?'driver':'passenger'}-side chain`:`${s==='D'?'Driver':'Passenger'}-side chain (${s==='D'?1:2})`,ico:s==='D'?'1':'2',sel:h.sel===s,done:!!hooked}); }
  if(h.sel) for(const s of ['D','P']) L.push({id:'loop',arg:s,p:tk(LOOP[s]),lab:`${s==='D'?'Driver':'Passenger'}-side loop (${s==='D'?1:2})`,ico:s==='D'?'1':'2',target:true});
  L.push({id:'cord',p:h.cord?tk(SOCKET):tr(-0.9,-0.585,0.56-d),lab:h.cord?'Unplug cord':'Light cord (C)',ico:'C',done:h.cord});
  L.push({id:'inspect',p:tk([-1.215,-0.062,0.43]),lab:'Receiver pin (I)',ico:'I',done:h.inspected});
  return L;
}
// First-person hookup rig. The keyboard and existing buttons still own input.

export { hookSkip, hookBack, hookGeom, hookOn, lampOn, hlog, mistake, resetLightCheck, crankStep, act, applyHookAction, stepDone, hotspots };
