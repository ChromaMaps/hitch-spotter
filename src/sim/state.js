import { SIGS } from './constants.js';

// app-wide flags that several modules change (were closure lets in the single-file version)
const G = { started:false, practiceOnly:false, driverMode:false, drivePerspective:'dash', overshoot:0, driveReview:'',
  keyboardLesson:false, guideEnabled:true, hookPanel:null, guideDetails:false, sceneOnly:false,
  highlightedHook:null, coachHeld:false, coachPointerCrank:false };
// ================= STATE =================
const S = {
  state:'run', t:0, attempt:1, stops:0, wasMoving:false, maxV:0,
  tk:{x:0,y:0,th:-Math.PI/2,v:0,d:0}, tr:{x:0,y:0,ph:-Math.PI/2},
  sig:{}, pad:{on:false,steer:0,gas:0}, hist:[], cmd:{}, stopHeld:0, lockHeld:0, guide:true, setup:null, result:null, edge:'', toastAt:{},
  cam:{s:20,cx:0,cy:0,init:false}, src:{}, lastBackT:-99, handSlowIgnored:false, easy:(()=>{ try{ return localStorage.getItem('hitchEasy')!=='0'; }catch(e){ return true; } })()
};
SIGS.forEach(k=>{S.sig[k]=false;S.cmd[k]=false;});

let seed = 7;
const setSeed = v => { seed = v; };
const rnd = () => { seed=(seed*16807)%2147483647; return seed/2147483647; };
const H0=()=>({L:0, crank:0, crankPh:0, goal:null, from:0, then:null, seatedOnce:false, latched:false, pinned:false, stowed:false, chainD:null, chainP:null, sel:null,
  cord:false, inspected:false, lights:false, liftTest:false, lightT:-1, lightTimer:null, t0:0, done:false, log:[], errs:{}, handCue:null, wrists:{}});
S.hook=H0();

export { G, S, seed, setSeed, rnd, H0 };
