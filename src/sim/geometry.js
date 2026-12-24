import { SPOT, TK, TR, YARD, clamp } from './constants.js';
import { hookOn } from './hookup.js';
import { S } from './state.js';

// ================= GEOMETRY =================
const hd = th => [Math.cos(th), Math.sin(th)];
function toWorld(o,th,lx,ly){ const c=Math.cos(th),s=Math.sin(th); return [o[0]+lx*c-ly*s, o[1]+lx*s+ly*c]; }
function ballPos(tk=S.tk){ const h=hd(tk.th); return [tk.x-TK.ball*h[0], tk.y-TK.ball*h[1]]; }
function truckPoly(tk=S.tk){ return [[-TK.ro,-TK.w/2],[TK.L+TK.fo,-TK.w/2],[TK.L+TK.fo,TK.w/2],[-TK.ro,TK.w/2]].map(p=>toWorld([tk.x,tk.y],tk.th,p[0],p[1])); }
/** How far the outermost point is past the edge of the yard, in metres (minus = inside). */
const yardOut = pts => Math.max(...pts.map(p=>Math.hypot(p[0]-YARD.x,p[1]-YARD.y)))-YARD.r;
function trailerBox(){ const t=S.tr, f=-TR.tongue, b=f-TR.box; return [[f,-TR.w/2],[f,TR.w/2],[b,TR.w/2],[b,-TR.w/2]].map(p=>toWorld([t.x,t.y],t.ph,p[0],p[1])); }
function aFrame(){ const t=S.tr; const c=toWorld([t.x,t.y],t.ph,.06,0); return [[c,toWorld([t.x,t.y],t.ph,-TR.tongue,-.9)],[c,toWorld([t.x,t.y],t.ph,-TR.tongue,.9)]]; }
// ball offset from the coupler in the trailer frame: lon>0 = still short, lat>0 = ball right on screen
function offset(){
  const b=ballPos(), t=S.tr, rx=b[0]-t.x, ry=b[1]-t.y, u=hd(t.ph);
  return { lon: rx*u[0]+ry*u[1], lat: rx*-u[1]+ry*u[0], d: Math.hypot(rx,ry) };
}
function inPoly(p,P){ let ins=false; for(let i=0,j=P.length-1;i<P.length;j=i++){ const a=P[i],b=P[j];
  if(((a[1]>p[1])!==(b[1]>p[1])) && p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0]) ins=!ins; } return ins; }
function segX(a,b,c,d){ const o=(p,q,r)=>Math.sign((q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]));
  return o(a,b,c)!==o(a,b,d) && o(c,d,a)!==o(c,d,b); }
function polyHit(P,Q){ for(let i=0;i<P.length;i++) for(let j=0;j<Q.length;j++) if(segX(P[i],P[(i+1)%P.length],Q[j],Q[(j+1)%Q.length])) return true;
  return inPoly(P[0],Q)||inPoly(Q[0],P); }
function collision(){
  const T=truckPoly();
  const coup=toWorld([S.tr.x,S.tr.y],S.tr.ph,.06,0);
  if(inPoly(coup,T)) return 'The bumper hit the coupler. Signal stop earlier.';
  for(const [a,b] of aFrame()) for(let i=0;i<4;i++) if(segX(a,b,T[i],T[(i+1)%4])) return 'The truck hit the trailer tongue. Line up the ball before closing in.';
  if(polyHit(T,trailerBox())) return 'The truck hit the trailer.';
  return null;
}

function spotterPose(){
  if(hookOn()){ const p=toWorld([S.tr.x,S.tr.y],S.tr.ph,-0.35,-0.95); return {x:p[0],y:p[1],th:Math.atan2(S.tr.y-p[1],S.tr.x-p[0])}; }   // beside the tongue, driver's side
  const p=toWorld([S.tr.x,S.tr.y],S.tr.ph,SPOT.local[0],SPOT.local[1]);
  const mir=toWorld([S.tk.x,S.tk.y],S.tk.th,3.0,-1.15), b=ballPos();
  const tx=0.5*(mir[0]+b[0]), ty=0.5*(mir[1]+b[1]);                 // face between the driver's mirror and the hitch
  return {x:p[0],y:p[1],th:Math.atan2(ty-p[1],tx-p[0])};
}
function spotterHit(){ const p=spotterPose(), T=truckPoly(); if(inPoly([p.x,p.y],T)) return true;
  for(let i=0;i<4;i++){ const a=T[i], b=T[(i+1)%4], ex=b[0]-a[0], ey=b[1]-a[1], L=ex*ex+ey*ey, u=clamp(((p.x-a[0])*ex+(p.y-a[1])*ey)/L,0,1);
    if(Math.hypot(a[0]+u*ex-p.x,a[1]+u*ey-p.y)<0.3) return true; } return false; }

function tk2tr(p,tz){ const w=toWorld([S.tk.x,S.tk.y],S.tk.th,p[0],p[1]), c=Math.cos(S.tr.ph), s=Math.sin(S.tr.ph), dx=w[0]-S.tr.x, dy=w[1]-S.tr.y;
  return [dx*c+dy*s, -dx*s+dy*c, p[2]+tz]; }

export { hd, toWorld, ballPos, truckPoly, yardOut, trailerBox, aFrame, offset, inPoly, segX, polyHit, collision, spotterPose, spotterHit, tk2tr };
