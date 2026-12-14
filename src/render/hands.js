// First-person hookup hands: shoulder, elbow, wrist and glove positions (sim frame, metres).
// Both renderers draw these limbs; the eased wrist positions live on S.hook.wrists.
import { S } from '../sim/state.js';
import { toWorld } from '../sim/geometry.js';
import { hotspots } from '../sim/hookup.js';
import { V3 } from './legacy3d.js';
import { VEST, SHIRT, GLOVE } from './models.js';
const lerp=(a,b,t)=>a+(b-a)*t;
const norm=v=>{ const l=Math.hypot(...v)||1; return v.map(x=>x/l); };
function hookHandLimbs(dt,t){
  const out=[];
  const h=S.hook, eye=V3.eye;
  const yaw=Math.atan2(V3.look[1]-eye[1],V3.look[0]-eye[0]);
  const f=[Math.cos(yaw),Math.sin(yaw),0], r=[-f[1],f[0],0];
  const add=(a,b,k=1)=>a.map((v,i)=>v+b[i]*k), sub=(a,b)=>add(a,b,-1);
  const parts=S.state==='hookup'&&(h.crank||h.sel)?hotspots():[];
  const crank=h.crank&&parts.find(p=>p.id==='crank');
  const selected=h.sel&&parts.find(p=>p.id==='chain'&&p.arg===h.sel);
  const cue=h.handCue, age=cue?t-cue.at:Infinity;
  const reach=age>=0&&age<0.72?Math.min(1,age/0.11,(0.72-age)/0.23):0;
  function limb(a,b,w,col){
    const d=sub(b,a), n=Math.hypot(...d); if(n<0.001) return;
    out.push({a,b,w,col});
  }
  for(const side of ['L','R']){
    const sign=side==='L'?-1:1;
    const shoulder=add(add(add(eye,f,0.28),r,sign*0.25),[0,0,-0.23]);
    const idle=add(add(add(eye,f,0.57),r,sign*0.30),[0,0,-0.59]);
    let target=idle;
    if(crank&&side==='R'){
      const ph=h.crankPh, p=crank.p;
      const d=toWorld([p[0],p[1]],S.tr.ph,0.13*Math.cos(ph),0.0);   // side-wind crank: the grip circles in the tongue's vertical plane
      target=[d[0],d[1],p[2]+0.13*Math.sin(ph)];
    } else if(reach>0&&cue.side===side&&S.state==='hookup') target=idle.map((v,i)=>lerp(v,cue.p[i],reach));
    else if(selected&&side===(h.sel==='D'?'L':'R')) target=selected.p;
    const delta=sub(target,shoulder), len=Math.hypot(...delta);
    if(len>1.16) target=add(shoulder,delta,1.16/len);
    const k=1-Math.exp(-dt*20), old=h.wrists[side]||idle;
    const hand=h.wrists[side]=old.map((v,i)=>lerp(v,target[i],k));
    const elbow=add(add(add(shoulder,sub(hand,shoulder),0.46),r,sign*0.10),[0,0,-0.13]);
    const wrist=add(hand,sub(elbow,hand),0.19);
    limb(shoulder,elbow,0.046,VEST); limb(elbow,wrist,0.040,SHIRT);
    limb(wrist,add(hand,norm(sub(hand,elbow)),0.038),0.051,GLOVE); if(out.at(-1)?.col===GLOVE) out.at(-1).side=side;
  }
  return out;
}

export { hookHandLimbs };
