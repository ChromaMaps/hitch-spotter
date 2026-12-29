import { HAND } from '../input/hands.js';
import { V3 } from './legacy3d.js';
import { S } from '../sim/state.js';

// ---- arm animation: target joint angles per signal, eased toward ----
// fwd = raise forward, side = raise outward, elbow = forearm bend forward, wrist = hand tilt, palm = hand turn (0 palm in, 1.57 palm forward)
const POSES={
  idle:  {fwd:0.08,side:0.10,elbow:0.15,wrist:0,palm:0},
  ready: {fwd:1.25,side:0.30,elbow:1.25,wrist:0.0,palm:-1.4},
  back:  {fwd:1.25,side:0.30,elbow:1.35,wrist:0.0,palm:-1.4},
  stop:  {fwd:2.05,side:0.18,elbow:0.35,wrist:-0.5,palm:1.57},
  slow:  {fwd:0.35,side:1.45,elbow:0.10,wrist:0.0,palm:0},
  point: {fwd:0.25,side:1.50,elbow:0.0,wrist:0,palm:0},
  fwd:   {fwd:1.45,side:0.15,elbow:0.35,wrist:-0.6,palm:1.57},
};
const ARMS={R:{...POSES.idle},L:{...POSES.idle}};
function armTargets(t){
  // which signal is showing and which arm gives it: the tracked hand if signalling by camera, else the right arm
  const ho=HAND.out, hs=ho?.signal||'none', side=hs!=='none'?(['R','L'].find(k=>ho.hands[k]&&(hs==='stop'?ho.hands[k].stop:hs==='slow'?ho.hands[k].slow:ho.hands[k].on))||'R'):(V3.mode==='pov'?'L':'R');   // in spotter view the keyboard signals show on the left arm, clear of the side panel
  const sig=S.sig.stop?'stop':S.src.left==='hand'?'left':S.src.right==='hand'?'right':S.sig.slow?'slow':S.sig.back?'back':S.sig.left?'left':S.sig.right?'right':S.sig.fwd?'fwd':(HAND.on&&ho?.armed)?'ready':'none';
  const tgt={R:{...POSES.idle},L:{...POSES.idle}};
  const sway=0.05*Math.sin(t*1.3); tgt.R.fwd+=sway; tgt.L.fwd-=sway;
  if(sig==='left'||sig==='right'){ tgt[sig==='left'?'L':'R']={...POSES.point}; }
  else if(sig==='fwd'){ const e=0.35+0.35*(0.5+0.5*Math.sin(t*7)); tgt.R={...POSES.fwd,elbow:e}; tgt.L={...POSES.fwd,elbow:e}; }
  else if(sig!=='none'){ const a={...POSES[sig]};
    if(sig==='back') a.elbow=1.0+0.75*(0.5+0.5*Math.sin(t*8.5));        // beckon: forearm waves back toward the face
    if(sig==='slow') a.side=1.35+0.18*(0.5+0.5*Math.sin(t*6));          // slow: pat down
    tgt[side]=a; }
  return tgt;
}
function updateArms(dt,t){ const tg=armTargets(t), k=1-Math.exp(-dt*14);
  for(const s of ['R','L']) for(const j in tg[s]) ARMS[s][j]+=(tg[s][j]-ARMS[s][j])*k; }

export { POSES, ARMS, armTargets, updateArms };
