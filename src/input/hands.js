import { blip, initAudio } from '../audio.js';
import { BeckonEngine } from './beckon.js';

import { DRV, clamp } from '../sim/constants.js';
import { offset } from '../sim/geometry.js';
import { S } from '../sim/state.js';
import { $, toast } from '../ui/dom.js';
import { prep } from '../ui/hitchview.js';

// ================= HAND SIGNALS (camera) =================
const HAND={on:false,loading:false,was:'none',lm:null,video:$('v'),lastT:-1,stream:null,E:BeckonEngine.newEngine(),out:null,armed:{},lost:{},t0:performance.now()/1000,fps:0,luma:-1,lumaT:0,fpsN:0,fpsT:0,replay:null};
async function loadTracker(st){
  st('Loading hand tracker…');
  const vision=await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs');
  const files=await vision.FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm');
  const make=delegate=>vision.HandLandmarker.createFromOptions(files,{baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',delegate},
    runningMode:'VIDEO',numHands:2,minHandDetectionConfidence:.6,minHandPresenceConfidence:.6,minTrackingConfidence:.5});
  try{ HAND.lm=await make('GPU'); }catch(e){ HAND.lm=await make('CPU'); }
}
const r4=v=>Math.round(v*1e4)/1e4, r5=v=>Math.round(v*1e5)/1e5;
function toFrame(res,t){
  const P=BeckonEngine.P, lms=res.landmarks||[], wls=res.worldLandmarks||[], hdn=res.handedness||res.handednesses||[];
  let hs=lms.map((l,i)=>{ const lab=hdn[i]?.[0]?.categoryName||'Right'; let s=lab==='Right'?'R':'L'; if(P.flipLabel) s=s==='R'?'L':'R';
    return {s,lm:l.flatMap(p=>[r4(p.x),r4(p.y),r4(p.z)]),wl:(wls[i]||l).flatMap(p=>[r5(p.x),r5(p.y),r5(p.z)])}; });
  if(hs.length===2&&hs[0].s===hs[1].s){ hs.sort((a,b)=>a.lm[0]-b.lm[0]); hs[0].s=P.flipLabel?'L':'R'; hs[1].s=P.flipLabel?'R':'L'; }
  return {t,h:hs};
}
function handFrame(fr){
  const out=BeckonEngine.engineStep(HAND.E,fr); HAND.out=out;
  if(out.signal!==HAND.was){ if(out.signal==='stop'){ blip(330,.1,.14,0,'square'); blip(330,.1,.1,.13,'square'); } else if(out.signal==='slow') blip(600,.12,.1,0,'triangle'); HAND.was=out.signal; }
  for(const k of ['R','L']){ const d=HAND.E.dets[k], a=d.armT!=null;
    if(a&&!HAND.armed[k]) blip(1320,.06,.08,0,'triangle');
    if(!a&&HAND.armed[k]){ const w=d.disarms.at(-1); HAND.lost[k]={at:performance.now(),why:w?.why||'lost'}; blip(300,.12,.06,0,'triangle'); }
    HAND.armed[k]=a; }
}
function trackHands(){
  if(!HAND.on||!HAND.lm) return; const v=HAND.video; if(v.readyState<2||v.currentTime===HAND.lastT) return; HAND.lastT=v.currentTime;
  const now=performance.now(); handFrame(toFrame(HAND.lm.detectForVideo(v,now),now/1000-HAND.t0));
  HAND.fpsN++; if(now-HAND.fpsT>1000){ HAND.fps=HAND.fpsN*1000/(now-HAND.fpsT); HAND.fpsN=0; HAND.fpsT=now; }
}
async function startCamera(){
  if(HAND.on||HAND.loading) return; HAND.loading=true; initAudio();
  const st=m=>{ $('startStatus').textContent=m; $('camTxt').textContent=m; };
  try{
    st('Asking for the camera…');
    const stream=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:640},height:{ideal:480},frameRate:{ideal:30},facingMode:'user'},audio:false});
    HAND.stream=stream; HAND.video.srcObject=stream; await HAND.video.play();
    BeckonEngine.setAR((HAND.video.videoWidth||16)/(HAND.video.videoHeight||9));
    await loadTracker(st);
    HAND.E=BeckonEngine.newEngine(); HAND.out=null; HAND.on=true; document.body.classList.add('camOn'); $('camBtn').classList.add('on'); $('camBtn').setAttribute('aria-pressed','true');
    S.cam.init=false; return true;
  }catch(err){
    console.error(err); if(HAND.stream){ HAND.stream.getTracks().forEach(t=>t.stop()); HAND.stream=null; }
    st(`Camera or hand tracker failed: ${err.message||err}. Check camera permission and internet. Keyboard still works.`);
    toast('Camera unavailable. Using keyboard and buttons.',3200); return false;
  }finally{ HAND.loading=false; }
}
function stopCamera(){
  if(HAND.stream) HAND.stream.getTracks().forEach(t=>t.stop()); HAND.stream=null; HAND.on=false; HAND.out=null; HAND.E=BeckonEngine.newEngine(); HAND.armed={};
  document.body.classList.remove('camOn'); $('camBtn').classList.remove('on'); $('camBtn').setAttribute('aria-pressed','false'); S.cam.init=false;
}
const BONES=[[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
const HCOL={beckon:'#5ef0e6',maybe:'#f3b23c',reject:'#ff8a7f',idle:'#46d39a',unarmed:'#c9d3dd',nohand:'#5d6874'}, SCOL={stop:'#ff5a4f',slow:'#f3b23c',back:'#5ef0e6'};
/** The one thing that would help the camera most right now, or ''. */
function camTip(o,fps,luma){
  if(luma>=0&&luma<45) return 'Too dark to see your hand well. Turn on a light in front of you.';
  if(fps>0&&fps<12) return 'The camera is running slowly. More light or fewer open tabs will help.';
  const q=o&&(o.hands.R||o.hands.L); if(!q) return '';
  const lm=q.lm, size=Math.hypot((lm[27]-lm[0])*BeckonEngine.getAR(),lm[28]-lm[1]); let edge=false; for(let i=0;i<21;i++) if(lm[i*3]<.015||lm[i*3]>.985||lm[i*3+1]<.015||lm[i*3+1]>.985) edge=true;
  return size<.09?'Your hand is small in the picture. Move closer to the camera.':edge?'Keep your whole hand inside the picture.':'';
}
const probe=document.createElement('canvas'); probe.width=16; probe.height=12;
function readLight(v){                                                                  // average brightness of the picture, once a second
  const now=performance.now(); if(now-HAND.lumaT<1000||v.readyState<2) return; HAND.lumaT=now;
  const g=probe.getContext('2d',{willReadFrequently:true}); g.drawImage(v,0,0,16,12); const d=g.getImageData(0,0,16,12).data; let n=0; for(let i=0;i<d.length;i+=4) n+=d[i]*.3+d[i+1]*.59+d[i+2]*.11; HAND.luma=n/(d.length/4);
}
function drawCamPanel(){
  if(!HAND.on) return;
  readLight(HAND.video);
  const o=HAND.out, turn=o?.turn||'', sig=o?.signal||'none', any=!!o?.anyHand, armed=!!o?.armed;
  const dot=$('camDot'); dot.className=sig==='stop'?'stop':turn?'go':sig==='slow'?'slow':sig==='back'?'go':armed?'ready':any?'hold':'';
  $('camTxt').textContent=sig==='stop'?'STOP':turn?`HITCH ${turn.toUpperCase()}`:sig==='slow'?(S.handSlowIgnored?'SLOW · truck not moving':'SLOW'):sig==='back'?'COME BACK':armed?'Ready':any?'Hold your hand still':'No hand · driver stops';
  const tip=camTip(o,HAND.fps,HAND.luma);
  $('camSub').textContent=sig==='none'&&!turn&&tip?tip:turn?(Math.abs(S.tk.v)<.01&&sig!=='back'?'Beckon first, then point while the truck moves.':`The driver steers the hitch to your ${turn}`):sig==='stop'?(S.state==='run'&&Math.abs(S.tk.v)<.01&&offset().d<DRV.parkRange?'Keep holding to park':'Driver brakes and holds'):sig==='slow'?(S.handSlowIgnored?'Slow only keeps a reverse going. Beckon first.':'Driver creeps back'):sig==='back'?'Keep beckoning to keep the truck moving'
    :armed?'Beckon · point = steer · palm down = slow · palm out = stop':any?'Palm toward you until the ring turns green':'Raise your hand into view';
  if(document.body.classList.contains('camMin')) return;
  const k=prep($('camView')); if(!k) return; const {g,w,h}=k, v=HAND.video;
  if(v.readyState>=2){ g.save(); g.translate(w,0); g.scale(-1,1); g.drawImage(v,0,0,w,h); g.restore(); g.fillStyle='rgba(8,12,18,.35)'; g.fillRect(0,0,w,h); }
  if(!o) return;
  for(const side of ['R','L']){ const q=o.hands[side]; if(!q) continue; const col=q.stop?SCOL.stop:q.point?SCOL.back:q.slow?SCOL.slow:HCOL[q.state]||'#c9d3dd';
    const X=i=>(1-q.lm[i*3])*w, Y=i=>q.lm[i*3+1]*h;
    g.strokeStyle=col; g.lineWidth=q.on?3:2; g.lineCap='round'; g.beginPath(); for(const [a,b] of BONES){ g.moveTo(X(a),Y(a)); g.lineTo(X(b),Y(b)); } g.stroke();
    const x0=(X(0)+X(9))/2, y0=(Y(0)+Y(9))/2, r=clamp(1.1*Math.hypot(X(9)-X(0),Y(9)-Y(0)),12,40);
    g.lineWidth=4; g.strokeStyle='rgba(255,255,255,.15)'; g.beginPath(); g.arc(x0,y0,r,0,7); g.stroke();
    const [rc,rp]=q.stop||q.stopP>0?[SCOL.stop,q.stop?1:q.stopP]:q.slow||q.slowP>0?[SCOL.slow,q.slow?1:q.slowP]:[q.armed?'#46d39a':'#f3b23c',q.armed?1:q.readyP];
    g.strokeStyle=rc; g.beginPath(); g.arc(x0,y0,r,-Math.PI/2,-Math.PI/2+2*Math.PI*rp); g.stroke();
    if(q.stop||q.slow){ g.fillStyle=rc; g.font='800 12px system-ui'; g.textAlign='center'; g.fillText(q.stop?'STOP':'SLOW',x0,Math.max(12,y0-r-6)); }
    const lost=HAND.lost[side]; if(lost&&performance.now()-lost.at<1400){ g.fillStyle='rgba(255,90,79,.95)'; g.font='700 11px system-ui'; g.textAlign='center'; g.fillText(lost.why==='drop'?'ready lost':'hand lost',x0,Math.min(h-6,y0+r+14)); }
  }
}
function stepReplay(){
  const R=HAND.replay; if(!R) return; const el=performance.now()/1000-R.w0;
  while(R.i<R.rec.frames.length&&R.rec.frames[R.i].t<=el){ handFrame(R.rec.frames[R.i]); R.i++; }
  if(R.i>=R.rec.frames.length) HAND.replay=null;
}

export { HAND, camTip, loadTracker, r4, r5, toFrame, handFrame, trackHands, startCamera, stopCamera, BONES, HCOL, SCOL, drawCamPanel, stepReplay };
