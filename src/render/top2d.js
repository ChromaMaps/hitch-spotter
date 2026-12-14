
import { HAND } from '../input/hands.js';
import { CHAR, HZ, LIGHT, MOD, OBL, OBX, PROPS, SUN, boxColour, boxLocal, toW, trailerNow, vehicleDyn } from './models.js';
import { TK, clamp, lerp } from '../sim/constants.js';
import { ballPos, hd, offset, spotterPose, toWorld, trailerBox, truckPoly } from '../sim/geometry.js';
import { hookOn } from '../sim/hookup.js';
import { S } from '../sim/state.js';
import { $ } from '../ui/dom.js';

// ================= CANVAS + CAMERA VIEW =================
const cv=$('c'); let cx=cv.getContext('2d'), W=0,H=0,DPR=1;
function resize(){ if(cx.canvas!==cv) return; DPR=Math.min(2,window.devicePixelRatio||1); W=window.innerWidth; H=window.innerHeight; cv.width=W*DPR; cv.height=H*DPR; cv.style.width=W+'px'; cv.style.height=H+'px'; }
window.addEventListener('resize',resize); resize();
const clean=()=>document.body.classList.contains('clean');
function viewArea(){ const r=clean()?0:340, b=clean()?0:80, t=clean()?0:140;
  const l=(!clean()&&HAND.on&&!document.body.classList.contains('camMin'))?Math.min(340,W*0.3+20):0;   // keep the scene clear of the camera panel
  return {x0:l,x1:W-r,y0:t,y1:H-b}; }
function updateCam(dt){
  const hc=[S.tr.x,S.tr.y];
  const pts=hookOn()?[[hc[0]-1.7,hc[1]-1.5],[hc[0]+1.7,hc[1]+1.3]]:[...truckPoly(),...trailerBox()]; let a=1e9,b=-1e9,c=1e9,d=-1e9;
  for(const p of pts){ a=Math.min(a,p[0]); b=Math.max(b,p[0]); c=Math.min(c,p[1]); d=Math.max(d,p[1]); }
  const m=hookOn()?0.2:1.8; a-=m; b+=m; c-=m; d+=m; const v=viewArea();
  const s=Math.min((v.x1-v.x0)/(b-a),(v.y1-v.y0)/(d-c)), tx=(a+b)/2, ty=(c+d)/2;
  const k=S.cam.init?1-Math.exp(-dt*2.5):1; S.cam.init=true;
  S.cam.s=lerp(S.cam.s,s,k); S.cam.cx=lerp(S.cam.cx,tx,k); S.cam.cy=lerp(S.cam.cy,ty,k);
  S.cam.ox=(v.x0+v.x1)/2-S.cam.cx*S.cam.s; S.cam.oy=(v.y0+v.y1)/2-S.cam.cy*S.cam.s;
}
const SX=x=>S.cam.ox+x*S.cam.s, SY=y=>S.cam.oy+y*S.cam.s;
function worldT(){ cx.setTransform(DPR*S.cam.s,0,0,DPR*S.cam.s,DPR*S.cam.ox,DPR*S.cam.oy); }
function screenT(){ cx.setTransform(DPR,0,0,DPR,0,0); }
// ---- colour helpers ----
const _shc={};
function shade(hex,f){ const k=hex+f.toFixed(2); if(_shc[k]) return _shc[k];
  const n=parseInt(hex.slice(1),16), r=Math.min(255,((n>>16)&255)*f)|0, g=Math.min(255,((n>>8)&255)*f)|0, b=Math.min(255,(n&255)*f)|0;
  return _shc[k]=`rgb(${r},${g},${b})`; }

// ---- painter's order: box A is drawn before B when A is behind B along an axis that separates them ----
function orderBoxes(list,pose,dyn){
  const key=pose.th.toFixed(3)+'|'+(dyn.steer||0).toFixed(2); list._oc=list._oc||{}; if(list._oc.k===key) return list._oc.v;
  const res=orderBoxesRaw(list,pose,dyn); list._oc={k:key,v:res}; return res; }
function orderBoxesRaw(list,pose,dyn){
  const c0=Math.cos(pose.th), s0=Math.sin(pose.th), vx=OBX*c0+OBL*s0, vy=-OBX*s0+OBL*c0, V=[vx,vy,1], n=list.length, eps=1e-4;
  const bb=list.map(b=>{ const L=boxLocal(b,dyn); const xs=L.map(q=>q[0]), ys=L.map(q=>q[1]);
    return {mn:[Math.min(...xs),Math.min(...ys),b.z[0]], mx:[Math.max(...xs),Math.max(...ys),b.z[1]]}; });
  const adj=Array.from({length:n},()=>[]), indeg=new Array(n).fill(0);
  for(let i=0;i<n;i++) for(let j=i+1;j<n;j++){ const A=bb[i], Bx=bb[j]; let rel=0;
    for(const k of [2,0,1]){ if(Math.abs(V[k])<1e-6) continue;
      if(A.mx[k]<=Bx.mn[k]+eps){ rel=V[k]>0?1:-1; break; }      // A on the low side of B
      if(A.mn[k]>=Bx.mx[k]-eps){ rel=V[k]>0?-1:1; break; } }
    if(rel===1){ adj[i].push(j); indeg[j]++; } else if(rel===-1){ adj[j].push(i); indeg[i]++; } }
  const depth=bb.map(q=>((q.mn[0]+q.mx[0])*V[0]+(q.mn[1]+q.mx[1])*V[1]+(q.mn[2]+q.mx[2])*V[2])/2);
  const done=new Array(n).fill(false), out=[];
  for(let c=0;c<n;c++){ let pick=-1;
    for(let i=0;i<n;i++) if(!done[i]&&indeg[i]===0&&(pick<0||depth[i]<depth[pick])) pick=i;
    if(pick<0) for(let i=0;i<n;i++) if(!done[i]&&(pick<0||depth[i]<depth[pick])) pick=i;   // cycle fallback
    done[pick]=true; out.push(pick); for(const j of adj[pick]) indeg[j]--; }
  return out;
}
const scr=(p,z)=>[p[0]-OBX*z,p[1]-OBL*z];
function poly(pts){ cx.beginPath(); cx.moveTo(pts[0][0],pts[0][1]); for(let i=1;i<pts.length;i++) cx.lineTo(pts[i][0],pts[i][1]); cx.closePath(); }
function drawModel(list,pose,dyn={}){
  worldT(); const lw=0.9/S.cam.s;
  for(const i of orderBoxes(list,pose,dyn)){
    const b=list[i], L=boxLocal(b,dyn).map(p=>toW(p,pose)), col=boxColour(b,dyn), [z0,z1]=b.z;
    cx.globalAlpha=b.a??1; cx.lineWidth=lw; cx.lineJoin='round';
    const cxm=(L[0][0]+L[2][0])/2, cym=(L[0][1]+L[2][1])/2;
    for(let k=0;k<4;k++){ const p=L[k], q=L[(k+1)%4]; let nx=(p[0]+q[0])/2-cxm, ny=(p[1]+q[1])/2-cym; const nl=Math.hypot(nx,ny)||1; nx/=nl; ny/=nl;
      if(nx*OBX+ny*OBL<=0.02) continue;                           // only faces turned toward the viewer show
      const f=clamp(0.6+0.25*(nx*LIGHT[0]+ny*LIGHT[1]),0.45,0.9);
      poly([scr(p,z0),scr(q,z0),scr(q,z1),scr(p,z1)]); cx.fillStyle=shade(col,f); cx.fill(); cx.strokeStyle=shade(col,f*0.62); cx.stroke(); }
    poly(L.map(p=>scr(p,z1))); cx.fillStyle=col; cx.fill(); cx.strokeStyle=shade(col,0.66); cx.stroke();
  }
  cx.globalAlpha=1;
}
// soft drop shadows: union of each box's footprint swept along the sun direction
function hull(P){ P=P.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1]); const cr=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);
  const lo=[],up=[]; for(const p of P){ while(lo.length>=2&&cr(lo[lo.length-2],lo[lo.length-1],p)<=0) lo.pop(); lo.push(p); }
  for(let i=P.length-1;i>=0;i--){ const p=P[i]; while(up.length>=2&&cr(up[up.length-2],up[up.length-1],p)<=0) up.pop(); up.push(p); }
  up.pop(); lo.pop(); return lo.concat(up); }
function shadowPath(list,pose,dyn){
  for(const b of list){ if(b.z[1]<0.12||(b.a??1)<1&&b.tag!=='coupler') continue;
    const L=boxLocal(b,dyn).map(p=>toW(p,pose)), P=[];
    for(const z of [b.z[0],b.z[1]]) for(const p of L) P.push([p[0]+SUN[0]*z,p[1]+SUN[1]*z]);
    const H=hull(P); cx.moveTo(H[0][0],H[0][1]); for(let i=1;i<H.length;i++) cx.lineTo(H[i][0],H[i][1]); cx.closePath(); }
}
// blocky ground: one pixel = one 0.5 m tile
function tileTex(base,vary,seed0,extra){ const t=document.createElement('canvas'); t.width=t.height=128; const g=t.getContext('2d'); let s=seed0;
  const r=()=>{s=(s*16807)%2147483647;return s/2147483647;}; const n=parseInt(base.slice(1),16);
  for(let y=0;y<128;y++) for(let x=0;x<128;x++){ const f=1+(r()-.5)*vary+(extra&&r()<extra.p?extra.d:0);
    g.fillStyle=`rgb(${Math.min(255,((n>>16)&255)*f)|0},${Math.min(255,((n>>8)&255)*f)|0},${Math.min(255,(n&255)*f)|0})`; g.fillRect(x,y,1,1); }
  return t; }
const TEX={grass:tileTex('#6aaa48',0.06,11,{p:0.04,d:0.1}), gravel:tileTex('#a8a090',0.05,5,{p:0.04,d:-0.08})};
let PAT=null;
function drawGround(){
  screenT(); cx.fillStyle='#0b0f14'; cx.fillRect(0,0,W,H);
  worldT(); cx.imageSmoothingEnabled=false;
  if(!PAT){ PAT={}; for(const k in TEX){ PAT[k]=cx.createPattern(TEX[k],'repeat'); PAT[k]?.setTransform?.(new DOMMatrix().scale(0.5)); } }
  cx.fillStyle=PAT.grass||'#6aaa48'; cx.fillRect(-60,-60,120,120);
  cx.fillStyle='rgba(0,0,0,.12)'; cx.fillRect(-7.5,-15.5,15,25.5);                       // pad edge
  cx.fillStyle=PAT.gravel||'#a39b8b'; cx.fillRect(-7.25,-15.25,14.5,25);
  cx.imageSmoothingEnabled=true;
  cx.fillStyle='rgba(245,214,92,.85)'; for(const x of [-4.2,4.2]) cx.fillRect(x-0.06,-1,0.12,8.4);   // stall lines
}
const STATIC={ppm:40, x0:-24, y0:-22, w:48, h:38, cv:null};
function bakeStatic(){
  const C=document.createElement('canvas'); C.width=STATIC.w*STATIC.ppm; C.height=STATIC.h*STATIC.ppm; const g=C.getContext('2d');
  const keep={cx, W, H, cam:{...S.cam}};
  cx=g; W=C.width; H=C.height; DPR=1; S.cam.s=STATIC.ppm; S.cam.ox=-STATIC.x0*STATIC.ppm; S.cam.oy=-STATIC.y0*STATIC.ppm; PAT=null;
  drawGround(); worldT(); g.beginPath(); for(const q of PROPS) shadowPath(q.m,q.p,{}); g.fillStyle='rgba(20,30,20,.26)'; g.fill('nonzero');
  for(const q of [...PROPS].sort((a,b)=>a.p.y-b.p.y)) drawModel(q.m,q.p,{});
  cx=keep.cx; W=keep.W; H=keep.H; Object.assign(S.cam,keep.cam); PAT=null; resize(); STATIC.cv=C;
}
function drawScene(){
  if(!STATIC.cv) bakeStatic();
  screenT(); cx.fillStyle='#5f9c40'; cx.fillRect(0,0,W,H);
  worldT(); cx.imageSmoothingEnabled=S.cam.s<80; cx.drawImage(STATIC.cv,STATIC.x0,STATIC.y0,STATIC.w,STATIC.h); cx.imageSmoothingEnabled=true;
  const dyn=vehicleDyn(), tp={x:S.tk.x,y:S.tk.y,th:S.tk.th}, rp={x:S.tr.x,y:S.tr.y,th:S.tr.ph};
  const sp=spotterPose();
  const items=[{m:MOD.truck,p:tp,d:dyn,y:toWorld([tp.x,tp.y],tp.th,1.7,0)[1]}, {m:trailerNow(),p:rp,d:{tr:1},y:toWorld([rp.x,rp.y],rp.th,-3.4,0)[1]}, {m:CHAR.spotter2d,p:sp,d:{},y:sp.y}];
  worldT(); cx.beginPath(); for(const it of items) shadowPath(it.m,it.p,it.d); cx.fillStyle='rgba(20,30,20,.26)'; cx.fill('nonzero');
  if(dyn.rev){ const r=toWorld([tp.x,tp.y],tp.th,-1.4,0), g=cx.createRadialGradient(r[0],r[1],.1,r[0],r[1],2.4);
    g.addColorStop(0,'rgba(255,255,230,.22)'); g.addColorStop(1,'rgba(255,255,230,0)'); cx.fillStyle=g; cx.beginPath(); cx.arc(r[0],r[1],2.4,0,7); cx.fill(); }
  items.sort((a,b)=>a.y-b.y);                       // farther (up-screen) models first
  for(const it of items) drawModel(it.m,it.p,it.d);
}
function drawGuide(){
  if(!S.guide||S.state!=='run') return;
  const tk={...S.tk}; const pts=[ballPos(tk)]; const step=.1;
  for(let i=0;i<30;i++){ const u=hd(tk.th); tk.x-=u[0]*step; tk.y-=u[1]*step; tk.th-=step*Math.tan(tk.d)/TK.L; pts.push(ballPos(tk)); }
  worldT(); cx.save(); cx.setLineDash([.12,.1]); cx.strokeStyle='rgba(94,240,230,.85)'; cx.lineWidth=.045;
  cx.beginPath(); pts.forEach((p,i)=>i?cx.lineTo(p[0]-OBX*HZ,p[1]-OBL*HZ):cx.moveTo(p[0]-OBX*HZ,p[1]-OBL*HZ)); cx.stroke(); cx.restore();
}
function drawMarkers(){
  const o=offset(); if(o.d>2.5||S.state==='crash'||hookOn()) return;
  worldT(); const b=ballPos(), lw=1.6/S.cam.s;
  cx.strokeStyle='rgba(94,240,230,.95)'; cx.lineWidth=lw; cx.beginPath(); cx.arc(S.tr.x-OBX*HZ,S.tr.y-OBL*HZ,0.06,0,7); cx.stroke();          // coupler socket
  cx.fillStyle='#ffffff'; cx.strokeStyle='#2b2e33'; cx.beginPath(); cx.arc(b[0]-OBX*HZ,b[1]-OBL*HZ,0.032,0,7); cx.fill(); cx.stroke();      // hitch ball
}
function drawLabels(){
  screenT(); cx.font='600 12px system-ui'; cx.textAlign='center';
  const o=offset(), b=ballPos();
  if(o.d>.6){ cx.fillStyle='rgba(255,255,255,.92)'; cx.strokeStyle='rgba(0,0,0,.45)'; cx.lineWidth=3; const t=`${o.d.toFixed(1)} m`, x=SX(b[0]-OBX*HZ), y=SY(b[1]-OBL*HZ)+22; cx.strokeText(t,x,y); cx.fillText(t,x,y); }
}

export { cv, cx, W, H, DPR, resize, clean, viewArea, updateCam, SX, SY, worldT, screenT, _shc, shade, orderBoxes, orderBoxesRaw, scr, poly, drawModel, hull, shadowPath, tileTex, TEX, PAT, drawGround, STATIC, bakeStatic, drawScene, drawGuide, drawMarkers, drawLabels };
