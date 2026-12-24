import { TRAIL } from '../render/models.js';
import { setView } from '../render/views.js';
import { D2R, SIGS, TK } from '../sim/constants.js';
import { resetLightCheck } from '../sim/hookup.js';
import { G, H0, S, rnd, setSeed } from '../sim/state.js';
import { driveDisplay, practiceAligned } from './controls.js';
import { $, toast } from './dom.js';

/** Pick a start position without starting: the next restart uses it. */
function rollSetup(){
  setSeed((Date.now()%2147483646)+1);
  // easy: truck parked dead straight behind the trailer, ball on the coupler line. Only distance changes.
  S.setup = S.easy ? { trX:0, trPh:-Math.PI/2, tkX:0, tkDist:7+rnd()*3, tkTh:-Math.PI/2 }
                   : { trX:(rnd()-.5)*2.4, trPh:-Math.PI/2+(rnd()-.5)*16*D2R, tkX:(rnd()-.5)*2.4, tkDist:7+rnd()*3, tkTh:-Math.PI/2+(rnd()-.5)*14*D2R };
}
function newSetup(){
  if(G.practiceOnly) setView('top',true,false);
  G.practiceOnly=false; $('newBtn').textContent='New setup';
  rollSetup(); restart();
}
function restart(){
  G.overshoot=0; G.driveReview='';
  const u=S.setup;
  S.tr={x:u.trX,y:0,ph:u.trPh};
  const th=u.tkTh, bx=u.tkX, by=-u.tkDist;
  S.tk={x:bx+TK.ball*Math.cos(th), y:by+TK.ball*Math.sin(th), th, v:0, d:0};
  S.state='run'; S.t=0; S.stops=0; S.maxV=0; S.wasMoving=false; S.stopHeld=0; S.lockHeld=0; S.hist=[]; S.result=null; S.edge='';
  SIGS.forEach(k=>S.cmd[k]=false); S.attempt=1; S.cam.init=false;
  if(S.hook){ resetLightCheck(S.hook); S.hook=H0(); TRAIL.key=''; document.body.classList.remove('hookup'); }
  $('result').style.display='none';
  if(G.practiceOnly) practiceAligned();
  if(G.driverMode){G.drivePerspective='dash';setView('chase',true,false);driveDisplay();}
}

function setEasy(v,quiet){ S.easy=!!v; try{ localStorage.setItem('hitchEasy',S.easy?'1':'0'); }catch(e){}
  $('easyBtn').classList.toggle('on',S.easy); $('easyBtn').setAttribute('aria-pressed',String(S.easy));
  document.querySelectorAll('#start input[name=mode]').forEach(r=>r.checked=(r.value==='easy')===S.easy);
  newSetup(); if(!quiet) toast(S.easy?'<b>Easy mode</b>: truck starts lined up straight. Just bring it back and stop.':'<b>Normal mode</b>: random offset and angle. Steer as it comes back.',2600); }
function unpark(){ if(S.state!=='parked') return; S.state='run'; S.result=null; S.stopHeld=0; S.lockHeld=0; $('result').style.display='none'; S.attempt++; }

export { newSetup, rollSetup, restart, setEasy, unpark };
