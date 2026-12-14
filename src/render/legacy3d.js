import { hookHandLimbs } from './hands.js';

import { ARMS, updateArms } from './arms.js';
import { ARM, B, BOOT, CHAR, GLOVE, HAT, HZ, JEANS, MOD, PROPS, REFL, SHIRT, SKIN, VEST, boxColour, trailerNow, treeModel, vehicleDyn } from './models.js';
import { H, W, clean, cx, screenT } from './top2d.js';
import { HC, HOOK_ORBITS } from './views.js';
import { D2R, TK, clamp } from '../sim/constants.js';
import { ballPos, hd, offset, spotterPose, toWorld } from '../sim/geometry.js';
import { hookGeom, hookOn } from '../sim/hookup.js';
import { G, S } from '../sim/state.js';
import { backupActive, driveActive, mirrorActive } from '../ui/controls.js';
import { $ } from '../ui/dom.js';

// ================= 3D VIEW: a small WebGL voxel renderer =================
// Draws the same box lists as the top view. World stays in sim metres; converted to a right-handed frame (y flipped) for GL.
const V3={on:false,mode:'top',gl:null,prog:null,ok:null,eye:[0,0,0],look:[0,0,0],vp:null,yawOff:0,pitchOff:0,orbit:{az:-2.2,el:0.42,r:13},drag:null,lastT:0};
const AF={ I:()=>[1,0,0,0, 0,1,0,0, 0,0,1,0],
  T:(x,y,z)=>[1,0,0,x, 0,1,0,y, 0,0,1,z],
  Rz:t=>{const c=Math.cos(t),s=Math.sin(t); return [c,-s,0,0, s,c,0,0, 0,0,1,0];},
  Ry:t=>{const c=Math.cos(t),s=Math.sin(t); return [c,0,s,0, 0,1,0,0, -s,0,c,0];},
  Rx:t=>{const c=Math.cos(t),s=Math.sin(t); return [1,0,0,0, 0,c,-s,0, 0,s,c,0];},
  mul:(A,B)=>[ A[0]*B[0]+A[1]*B[4]+A[2]*B[8], A[0]*B[1]+A[1]*B[5]+A[2]*B[9], A[0]*B[2]+A[1]*B[6]+A[2]*B[10], A[0]*B[3]+A[1]*B[7]+A[2]*B[11]+A[3],
               A[4]*B[0]+A[5]*B[4]+A[6]*B[8], A[4]*B[1]+A[5]*B[5]+A[6]*B[9], A[4]*B[2]+A[5]*B[6]+A[6]*B[10], A[4]*B[3]+A[5]*B[7]+A[6]*B[11]+A[7],
               A[8]*B[0]+A[9]*B[4]+A[10]*B[8], A[8]*B[1]+A[9]*B[5]+A[10]*B[9], A[8]*B[2]+A[9]*B[6]+A[10]*B[10], A[8]*B[3]+A[9]*B[7]+A[10]*B[11]+A[11] ],
  ap:(A,x,y,z)=>[A[0]*x+A[1]*y+A[2]*z+A[3], A[4]*x+A[5]*y+A[6]*z+A[7], A[8]*x+A[9]*y+A[10]*z+A[11]] };
const poseM=p=>AF.mul(AF.T(p.x,p.y,p.z||0),AF.Rz(p.th));
function boxM(b,dyn){ let r=b.r||0, px, py; if(b.steer){ r=dyn.steer||0; [px,py]=b.pv; } else if(!r) return null; else { px=(b.x[0]+b.x[1])/2; py=(b.y[0]+b.y[1])/2; }
  return AF.mul(AF.T(px,py,0),AF.mul(AF.Rz(r),AF.T(-px,-py,0))); }
const hexRGB={}; function rgb(h){ if(hexRGB[h]) return hexRGB[h]; const n=parseInt(h.slice(1),16); return hexRGB[h]=[((n>>16)&255)/255,((n>>8)&255)/255,(n&255)/255]; }
const SUN3=[0.45,0.35];                                       // shadow offset per metre of height
const LDIR=(()=>{ const v=[-0.45,-0.35,1]; const l=Math.hypot(...v); return v.map(x=>x/l); })();
const FACES=[[0,2,6,4,[-1,0,0]],[1,5,7,3,[1,0,0]],[0,4,5,1,[0,-1,0]],[2,3,7,6,[0,1,0]],[0,1,3,2,[0,0,-1]],[4,6,7,5,[0,0,1]]];
class VBuf{ constructor(n=60000){ this.a=new Float32Array(n*7); this.n=0; }
  push(x,y,z,r,g,b,a){ if((this.n+1)*7>this.a.length){ const na=new Float32Array(this.a.length*2); na.set(this.a); this.a=na; } const i=this.n*7, A=this.a; A[i]=x; A[i+1]=-y; A[i+2]=z; A[i+3]=r; A[i+4]=g; A[i+5]=b; A[i+6]=a; this.n++; }
  reset(){ this.n=0; } }
// one box: 6 flat-shaded faces into `buf`; its drop shadow (projected onto the ground along the sun) into `sh`
function emitBox(buf,sh,b,Mw,col,alpha){
  const C=[]; for(let k=0;k<2;k++) for(let j=0;j<2;j++) for(let i=0;i<2;i++) C.push(AF.ap(Mw,b.x[i],b.y[j],b.z[k]));
  const c=rgb(col);
  for(const [a0,a1,a2,a3,n0] of FACES){
    const n=[Mw[0]*n0[0]+Mw[1]*n0[1]+Mw[2]*n0[2], Mw[4]*n0[0]+Mw[5]*n0[1]+Mw[6]*n0[2], Mw[8]*n0[0]+Mw[9]*n0[1]+Mw[10]*n0[2]];
    let f=0.52+0.5*Math.max(0,n[0]*LDIR[0]+n[1]*LDIR[1]+n[2]*LDIR[2])+0.08*n[2]; f=Math.min(1.08,f);
    const r=c[0]*f, g=c[1]*f, bl=c[2]*f, q=[C[a0],C[a1],C[a2],C[a3]];
    for(const k of [0,1,2,0,2,3]) buf.push(q[k][0],q[k][1],q[k][2],r,g,bl,alpha);
  }
  if(sh&&b.z[1]>0.05&&alpha>0.5){ const P=C.map(p=>[p[0]+SUN3[0]*p[2],p[1]+SUN3[1]*p[2]]), z=0.035;
    for(const [a0,a1,a2,a3] of FACES){ const q=[P[a0],P[a1],P[a2],P[a3]]; for(const k of [0,1,2,0,2,3]) sh.push(q[k][0],q[k][1],z,0,0,0,0.30); } }
}
function emitModel(buf,tbuf,sh,list,pose,dyn={},skip){
  const P=poseM(pose);
  for(const b of list){ if(skip&&skip(b)) continue;
    const bm=boxM(b,dyn), Mw=bm?AF.mul(P,bm):P, col=boxColour(b,dyn);
    const alpha=b.tag==='glass'?0.38:(b.a??1);
    emitBox(alpha<1?tbuf:buf, alpha<1?null:sh, b, Mw, col, alpha); }
}

// Renderer-only character upgrade. Use Three.js geometry when available and
// equivalent local geometry offline. The original renderer owns depth and POV.
function makeWorker(T){
  const cache=new Map(), pi=Math.PI;
  function sphere(lo,hi){
    const k=lo+':'+hi;if(cache.has(k))return cache.get(k);
    const w=12,h=hi-lo===pi?8:4,a=[];
    if(T){const g=new T.SphereGeometry(1,w,h,0,2*pi,lo,hi-lo),p=g.attributes.position;
      for(const i of g.index.array)a.push(p.getX(i),-p.getZ(i),p.getY(i));g.dispose();}
    else{
      const p=(i,j)=>{const u=i/w*2*pi,t=lo+(hi-lo)*j/h;return [-Math.cos(u)*Math.sin(t),-Math.sin(u)*Math.sin(t),Math.cos(t)];};
      for(let j=0;j<h;j++)for(let i=0;i<w;i++){
        const A=p(i+1,j),B=p(i,j),C=p(i,j+1),D=p(i+1,j+1);
        if(j||lo!==0)a.push(...A,...B,...D);if(j<h-1||hi!==pi)a.push(...B,...C,...D);
      }
    }
    const q=new Float32Array(a);cache.set(k,q);return q;
  }
  function ell(x,y,z,rx,ry,rz,col,lo=0,hi=pi){
    const q=sphere(lo,hi),a=new Float32Array(q.length*2);
    for(let i=0,j=0;i<q.length;i+=3,j+=6){
      const u=q[i]/rx,v=q[i+1]/ry,w=q[i+2]/rz,l=Math.hypot(u,v,w);
      a[j]=x+q[i]*rx;a[j+1]=y+q[i+1]*ry;a[j+2]=z+q[i+2]*rz;
      a[j+3]=u/l;a[j+4]=v/l;a[j+5]=w/l;
    }
    return {a,col:rgb(col)};
  }
  const lower=[];
  for(const y of [-.114,.114])lower.push(ell(.048,y,.073,.151,.093,.073,BOOT),ell(-.005,y,.35,.096,.092,.29,JEANS));
  const body=[...lower,ell(-.014,0,.62,.127,.188,.14,JEANS),ell(-.01,0,.91,.151,.228,.302,VEST),
    ell(-.01,0,.91,.153,.230,.304,REFL,1.52,1.66),ell(-.01,0,.91,.153,.230,.304,REFL,1.91,2.06),
    ell(.016,0,1.20,.070,.070,.11,SKIN),ell(.023,0,1.37,.115,.104,.147,SKIN),ell(.133,0,1.36,.026,.027,.035,SKIN),
    ell(.027,0,1.49,.145,.123,.114,HAT,0,1.66),ell(.051,0,1.474,.174,.137,.018,HAT),ell(.018,0,1.56,.10,.022,.042,'#dcdcd6')];
  for(const y of [-1,1])body.push(ell(.023,y*.102,1.36,.032,.022,.046,SKIN),ell(.126,y*.044,1.40,.009,.014,.010,'#302922'));
  const upper=[ell(0,0,-.139,.067,.067,.17,SHIRT),ell(0,0,-.026,.074,.074,.066,VEST)];
  const fore=[ell(0,0,-.13,.056,.055,.15,SHIRT),ell(0,0,-.25,.049,.048,.036,GLOVE)];
  const hand=[ell(.013,0,-.064,.047,.061,.092,GLOVE),ell(.048,.038,-.067,.025,.025,.055,GLOVE)];
  return {body,lower,upper,fore,hand,limb:[ell(0,0,.5,1,1,.57,'#ffffff')],source:T?'Three.js':'offline'};
}
let fieldWorker=makeWorker(null);
const fieldShadow=new VBuf(1024);
function emitWorker(buf,parts,m,sx=1,sy=1,sz=1,tint=null){
  const scaled=sx!==1||sy!==1||sz!==1;
  for(const {a,col} of parts){
    const [r,g,b]=tint||col;
    for(let i=0;i<a.length;i+=6){
      const x=a[i]*sx,y=a[i+1]*sy,z=a[i+2]*sz;
      let nx=a[i+3],ny=a[i+4],nz=a[i+5];
      if(scaled){nx/=sx;ny/=sy;nz/=sz;const l=Math.hypot(nx,ny,nz);nx/=l;ny/=l;nz/=l;}
      const u=m[0]*nx+m[1]*ny+m[2]*nz,v=m[4]*nx+m[5]*ny+m[6]*nz,w=m[8]*nx+m[9]*ny+m[10]*nz;
      const f=.49+.51*Math.max(0,u*LDIR[0]+v*LDIR[1]+w*LDIR[2])+.06*w;
      buf.push(m[0]*x+m[1]*y+m[2]*z+m[3],m[4]*x+m[5]*y+m[6]*z+m[7],m[8]*x+m[9]*y+m[10]*z+m[11],r*f,g*f,b*f,1);
    }
  }
}
function emitArm(buf,sh,base,side,j,pov){
  const sg=side==='R'?1:-1;
  // POV: arms hang off the camera, low and wide like a first-person game, and swing outward so the raised hand never hides the hitch
  const sh0=AF.mul(base,AF.T(pov?0.32:0,sg*(pov?0.30:0.31),pov?1.08:1.12));
  const up=AF.mul(sh0,AF.mul(AF.Ry(-(pov?Math.min(j.fwd,1.35):j.fwd)),AF.Rx(sg*(j.side+(pov?0.30:0)))));
  const el=AF.mul(up,AF.mul(AF.T(0,0,-0.29),AF.Ry(-j.elbow)));
  const wr=AF.mul(el,AF.mul(AF.T(0,0,-0.27),AF.mul(AF.Ry(-j.wrist),AF.Rz(sg*j.palm))));
  emitWorker(buf,fieldWorker.upper,up);
  if(sh){fieldShadow.reset();for(const b of ARM.upper)emitBox(fieldShadow,sh,b,up,b.c,1);}
  emitWorker(buf,fieldWorker.fore,el);
  if(sh){fieldShadow.reset();for(const b of ARM.fore)emitBox(fieldShadow,sh,b,el,b.c,1);}
  emitWorker(buf,fieldWorker.hand,wr);
  if(sh){fieldShadow.reset();for(const b of ARM.hand)emitBox(fieldShadow,sh,b,wr,b.c,1);}
}
// ---- static world: blocky ground, pad, props, plus a ring of trees for the horizon ----
let STATIC3=null;
function buildStatic3(){
  const g=new VBuf(120000), sh=new VBuf(20000); let s=17; const r=()=>{ s=(s*16807)%2147483647; return s/2147483647; };
  const tile=(x0,y0,x1,y1,z,base,vary)=>{ const c=rgb(base), f=1+(r()-0.5)*vary; for(const [x,y] of [[x0,y0],[x1,y0],[x1,y1],[x0,y0],[x1,y1],[x0,y1]]) g.push(x,y,z,c[0]*f,c[1]*f,c[2]*f,1); };
  for(let y=-60;y<60;y++) for(let x=-60;x<60;x++){ if(x>=-8&&x<8&&y>=-16&&y<11) continue; tile(x,y,x+1,y+1,0,'#6aaa48',0.12); }
  for(let y=-16;y<11;y+=1) for(let x=-8;x<8;x+=1){ const inPad=x>=-7.25&&x+1<=7.25&&y>=-15.25&&y+1<=9.75; if(!inPad) tile(x,y,x+1,y+1,0,'#6aaa48',0.12); }
  for(let y=-15.25;y<9.75-1e-6;y+=0.5) for(let x=-7.25;x<7.25-1e-6;x+=0.5) tile(x,y,x+0.5,y+0.5,0.02,'#aaa292',0.10);
  for(const x of [-4.2,4.2]) emitBox(g,null,B(x-0.06,x+0.06,-1,7.4,0.02,0.03,'#f2d45c'),AF.I(),'#f2d45c',1);   // stall lines
  emitBox(g,null,B(-7.35,7.35,-15.35,9.85,0,0.012,'#8f887a'),AF.I(),'#8f887a',1);                             // pad edge (below the pad tiles)
  for(const q of PROPS) emitModel(g,g,sh,q.m,q.p,{});
  for(let i=0;i<46;i++){ const a=i/46*Math.PI*2+r()*0.1, R=19+r()*14, x=Math.cos(a)*R, y=Math.sin(a)*R*0.9-2; if(Math.abs(x)<9&&y>-18&&y<12) continue;
    emitModel(g,g,sh,treeModel(0.8+r()*0.9),{x,y,th:r()*3},{}); }
  return {g,sh};
}
// ---- GL plumbing ----
function initGL(){
  if(V3.ok!==null) return V3.ok;
  const c=$('g3'), gl=c.getContext('webgl',{antialias:true,stencil:true,alpha:false});
  if(!gl){ V3.ok=false; return false; }
  const vs=`attribute vec3 p; attribute vec4 c; uniform mat4 vp; uniform vec3 eye; varying vec4 vc; varying float fd;
    void main(){ gl_Position=vp*vec4(p,1.0); vc=c; fd=distance(p,eye); }`;
  const fs=`precision mediump float; varying vec4 vc; varying float fd; uniform vec3 fogc;
    void main(){ float f=clamp((fd-22.0)/38.0,0.0,0.75); gl_FragColor=vec4(mix(vc.rgb,fogc,f),vc.a); }`;
  const sh=(t,src)=>{ const s=gl.createShader(t); gl.shaderSource(s,src); gl.compileShader(s); if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  try{ const p=gl.createProgram(); gl.attachShader(p,sh(gl.VERTEX_SHADER,vs)); gl.attachShader(p,sh(gl.FRAGMENT_SHADER,fs)); gl.linkProgram(p);
    if(!gl.getProgramParameter(p,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    V3.gl=gl; V3.prog=p; V3.loc={p:gl.getAttribLocation(p,'p'),c:gl.getAttribLocation(p,'c'),vp:gl.getUniformLocation(p,'vp'),eye:gl.getUniformLocation(p,'eye'),fogc:gl.getUniformLocation(p,'fogc')};
    STATIC3=buildStatic3();
    V3.bufS=gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,V3.bufS); gl.bufferData(gl.ARRAY_BUFFER,STATIC3.g.a.subarray(0,STATIC3.g.n*7),gl.STATIC_DRAW);
    V3.bufSS=gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,V3.bufSS); gl.bufferData(gl.ARRAY_BUFFER,STATIC3.sh.a.subarray(0,STATIC3.sh.n*7),gl.STATIC_DRAW);
    V3.bufD=gl.createBuffer(); V3.dyn=new VBuf(20000); V3.tr=new VBuf(2000); V3.dsh=new VBuf(20000);
    V3.ok=true;
  }catch(e){ console.error(e); V3.ok=false; }
  return V3.ok;
}
function perspective(fy,a,n,f){ const t=1/Math.tan(fy/2); return [t/a,0,0,0, 0,t,0,0, 0,0,(f+n)/(n-f),-1, 0,0,2*f*n/(n-f),0]; }
function lookAt(e,c,u){ const z=norm([e[0]-c[0],e[1]-c[1],e[2]-c[2]]), x=norm(cross(u,z)), y=cross(z,x);
  return [x[0],y[0],z[0],0, x[1],y[1],z[1],0, x[2],y[2],z[2],0, -dot(x,e),-dot(y,e),-dot(z,e),1]; }
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2], cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]], norm=v=>{ const l=Math.hypot(...v)||1; return v.map(x=>x/l); };
function mat4mul(a,b){ const o=new Array(16); for(let i=0;i<4;i++) for(let j=0;j<4;j++){ let s=0; for(let k=0;k<4;k++) s+=a[k*4+j]*b[i*4+k]; o[i*4+j]=s; } return o; }
const g3=p=>[p[0],-p[1],p[2]];        // sim -> GL world
function drawBuf(buf,n){ const gl=V3.gl, L=V3.loc; gl.bindBuffer(gl.ARRAY_BUFFER,buf);
  gl.enableVertexAttribArray(L.p); gl.vertexAttribPointer(L.p,3,gl.FLOAT,false,28,0);
  gl.enableVertexAttribArray(L.c); gl.vertexAttribPointer(L.c,4,gl.FLOAT,false,28,12); gl.drawArrays(gl.TRIANGLES,0,n); }
function upload(v){ const gl=V3.gl; gl.bindBuffer(gl.ARRAY_BUFFER,V3.bufD); gl.bufferData(gl.ARRAY_BUFFER,v.a.subarray(0,v.n*7),gl.DYNAMIC_DRAW); return v.n; }
// ---- cameras ----
function camera3d(dt){
  if(mirrorActive()){
    const t=S.tk, u=hd(t.th), side=G.drivePerspective==='left'?-1:1, right=[-u[1],u[0]];
    V3.eye=[t.x+u[0]*2.05+right[0]*side*1.22,t.y+u[1]*2.05+right[1]*side*1.22,1.66];
    V3.look=[V3.eye[0]-u[0]*5.5+right[0]*side*.45,V3.eye[1]-u[1]*5.5+right[1]*side*.45,.68];
    return;
  }
  if(backupActive()){
    const t=S.tk, u=hd(t.th), b=ballPos();
    V3.eye=[b[0]+u[0]*.15,b[1]+u[1]*.15,1.35];
    V3.look=[b[0]-u[0]*1.18,b[1]-u[1]*1.18,.36];
    return;
  }
  const sp=spotterPose(), b=ballPos(), cp=[S.tr.x,S.tr.y];
  if(hookOn()){
    const c=[S.tr.x,S.tr.y,0.55];
    if(V3.mode==='pov'){ const eye=[...toWorld([sp.x,sp.y],sp.th,-0.05,0),1.5], yaw=Math.atan2(c[1]-eye[1],c[0]-eye[0])+V3.yawOff, dist=Math.hypot(c[0]-eye[0],c[1]-eye[1]);
      const pitch=clamp(Math.atan2(c[2]-eye[2],dist)+V3.pitchOff,-1.45,0.9); V3.eye=eye; V3.look=[eye[0]+Math.cos(yaw)*Math.cos(pitch),eye[1]+Math.sin(yaw)*Math.cos(pitch),eye[2]+Math.sin(pitch)]; }
    else {
      const [a,e,r0]=HOOK_ORBITS[HC.angle]||HOOK_ORBITS.side;
      const az=S.tr.ph+a+HC.az, el=clamp(e+HC.el,0.07,1.48), r=clamp(r0*HC.zoom,1.15,7.2);
      V3.eye=[c[0]+Math.cos(az)*Math.cos(el)*r,c[1]+Math.sin(az)*Math.cos(el)*r,c[2]+Math.sin(el)*r]; V3.look=c;
    }
    return;
  }
  if(V3.mode==='pov'){
    // spotter's eyes; looks between the hitch and the truck. Drag to look around.
    const eye=[...toWorld([sp.x,sp.y],sp.th,-0.32,0),1.58];
    const aC=Math.atan2(cp[1]-eye[1],cp[0]-eye[0]), aB=Math.atan2(b[1]-eye[1],b[0]-eye[0]);
    let d=aB-aC; while(d>Math.PI) d-=2*Math.PI; while(d<-Math.PI) d+=2*Math.PI;
    const yaw=aC+d*0.5+V3.yawOff, mid=[0.5*(cp[0]+b[0]),0.5*(cp[1]+b[1])], dist=Math.hypot(mid[0]-eye[0],mid[1]-eye[1]);
    const pitch=clamp(Math.atan2(0.6-eye[2],dist)+V3.pitchOff,-1.3,1.0);
    V3.eye=eye; V3.look=[eye[0]+Math.cos(yaw)*Math.cos(pitch),eye[1]+Math.sin(yaw)*Math.cos(pitch),eye[2]+Math.sin(pitch)];
  } else {
    // third person: orbit around the hitch area; drag to orbit, wheel to zoom
    const c=[0.5*(cp[0]+b[0])*0.6+sp.x*0.4, 0.5*(cp[1]+b[1])*0.6+sp.y*0.4, 0.6], o=V3.orbit;
    const az=Math.atan2(sp.y-c[1],sp.x-c[0])+o.az+2.2;
    V3.eye=[c[0]+Math.cos(az)*Math.cos(o.el)*o.r, c[1]+Math.sin(az)*Math.cos(o.el)*o.r, c[2]+Math.sin(o.el)*o.r]; V3.look=c;
  }
}
function view3Centre(){ if(driveActive()) return innerWidth/2; if(hookOn()) return (innerWidth-(G.hookPanel==='check'&&innerWidth>650?326:0))/2; const r=(clean()?0:(innerWidth>900?340:0)); return (innerWidth-r)/2; }
function render3d(dt){
  if(!initGL()) return false;
  const gl=V3.gl, c=$('g3'), d=Math.min(2,window.devicePixelRatio||1), w=Math.round(innerWidth*d), h=Math.round(innerHeight*d);
  if(c.width!==w||c.height!==h){ c.width=w; c.height=h; }
  const t=performance.now()/1000; updateArms(dt,t); camera3d(dt);
  const fov=(mirrorActive()?48:backupActive()?Math.max(96,Math.min(110,64*innerHeight/innerWidth)):V3.mode==='pov'?(hookOn()?clamp(64*HC.zoom,43,86):62):48)*D2R, P=perspective(fov,w/h,0.05,140), Vw=lookAt(g3(V3.eye),g3(V3.look),[0,0,1]);
  V3.cx=view3Centre(); P[8]=-(V3.cx/innerWidth*2-1);          // shift the image centre left of the side panel
  V3.vp=mat4mul(P,Vw);
  // dynamic geometry: truck, trailer, driver, spotter (in POV only your own arms show)
  const D=V3.dyn, T=V3.tr, SH=V3.dsh; D.reset(); T.reset(); SH.reset();
  const dyn=vehicleDyn(), tp={x:S.tk.x,y:S.tk.y,th:S.tk.th}, rp={x:S.tr.x,y:S.tr.y,th:S.tr.ph};
  tp.z=hookOn()?hookGeom().tz:0; emitModel(D,T,SH,MOD.truck,tp,dyn); emitModel(D,T,SH,trailerNow(),rp,{tr:1});
  const lookBack=Math.abs(S.tk.v)>0.02||S.cmd.back||S.cmd.slow;
  const dp=AF.mul(poseM(tp),AF.T(2.15,-0.47,0)), hy=lookBack?-1.1:0;                 // driver turns to the mirror while reversing
  for(const b of CHAR.driver){ const Mw=b.part==='dhead'?AF.mul(dp,AF.mul(AF.T(0,0,1.57),AF.mul(AF.Rz(hy),AF.T(0,0,-1.57)))):dp; emitBox(D,null,b,Mw,b.c,1); }
  const sp=spotterPose(), spM=poseM(sp), pov=V3.mode==='pov';
  emitWorker(D,pov?fieldWorker.lower:fieldWorker.body,spM);
  if(!pov){fieldShadow.reset();for(const b of CHAR.spotter)emitBox(fieldShadow,SH,b,spM,b.c,1);}
  let armBase=spM;
  if(pov&&!hookOn()){ // arms face the centre of the visible picture (left of the side panel), so they show beside the hitch, not under the panel
    const yaw=Math.atan2(V3.look[1]-V3.eye[1],V3.look[0]-V3.eye[0]);
    let best=yaw, be=1e9; for(let a=-0.6;a<=0.6;a+=0.02){ const p=proj3(V3.eye[0]+Math.cos(yaw+a)*5,V3.eye[1]+Math.sin(yaw+a)*5,V3.eye[2]); if(p&&Math.abs(p[0]-V3.cx)<be){ be=Math.abs(p[0]-V3.cx); best=yaw+a; } }
    armBase=poseM({x:V3.eye[0],y:V3.eye[1],th:best}); }
  if(pov&&hookOn()) drawHookHands(D,dt,t);
  else { emitArm(D,pov?null:SH,armBase,'R',ARMS.R,pov); emitArm(D,pov?null:SH,armBase,'L',ARMS.L,pov); }
  // draw
  gl.viewport(0,0,w,h); gl.clearColor(0.70,0.85,0.95,1); gl.clearStencil(0); gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT|gl.STENCIL_BUFFER_BIT);
  gl.useProgram(V3.prog); gl.uniformMatrix4fv(V3.loc.vp,false,V3.vp); gl.uniform3fv(V3.loc.eye,g3(V3.eye)); gl.uniform3fv(V3.loc.fogc,[0.70,0.85,0.95]);
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND); gl.depthMask(true); gl.disable(gl.STENCIL_TEST);
  drawBuf(V3.bufS,STATIC3.g.n);
  drawBuf(V3.bufD,upload(D));
  // shadows: each ground pixel darkened once (stencil), on top of the ground but under everything else
  gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
  gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.EQUAL,0,0xff); gl.stencilOp(gl.KEEP,gl.KEEP,gl.INCR);
  drawBuf(V3.bufSS,STATIC3.sh.n); drawBuf(V3.bufD,upload(SH));
  gl.disable(gl.STENCIL_TEST);
  // see-through cab glass and coupler last
  drawBuf(V3.bufD,upload(T));
  gl.depthMask(true); gl.disable(gl.BLEND);
  return true;
}
// project a sim point to screen pixels (CSS); null if behind the camera
function proj3(x,y,z){ const m=V3.vp, p=g3([x,y,z]); const cx_=m[0]*p[0]+m[4]*p[1]+m[8]*p[2]+m[12], cy_=m[1]*p[0]+m[5]*p[1]+m[9]*p[2]+m[13], cw=m[3]*p[0]+m[7]*p[1]+m[11]*p[2]+m[15];
  if(cw<0.05) return null; return [(cx_/cw*0.5+0.5)*innerWidth,(1-(cy_/cw*0.5+0.5))*innerHeight,cw]; }
// overlay on the 2D canvas: ball path, ball/socket rings, distance label
function backupGuides(){
  const t={...S.tk}, rows=[], ds=.085, n=40;
  const project=(x,y,z)=>{const a=proj3(x,y,z);return a?[W-a[0],a[1]]:null;};
  for(let i=0;i<=n;i++){
    const b=ballPos(t), u=hd(t.th), w=.39;
    rows.push([project(b[0]-u[1]*w,b[1]+u[0]*w,.04),project(b[0]+u[1]*w,b[1]-u[0]*w,.04),project(b[0],b[1],HZ)]);
    t.x-=u[0]*ds;t.y-=u[1]*ds;t.th-=ds*Math.tan(t.d)/TK.L;
  }
  cx.save(); cx.lineCap='round';
  function line(a,b,color,width){if(!a||!b)return;cx.strokeStyle=color;cx.lineWidth=width;cx.beginPath();cx.moveTo(a[0],a[1]);cx.lineTo(b[0],b[1]);cx.stroke();}
  for(let i=1;i<=n;i++){const c=i<9?'#ff646c':i<22?'#ffce58':'#6de0a7';for(const k of [0,1])line(rows[i-1][k],rows[i][k],c,3);}
  for(const [i,c] of [[8,'#ff646c'],[21,'#ffce58'],[40,'#6de0a7']])line(rows[i][0],rows[i][1],c,2);
  cx.setLineDash([5,6]);for(let i=1;i<=n;i++)line(rows[i-1][2],rows[i][2],'rgba(255,255,255,.62)',1.5);cx.setLineDash([]);
  const b=ballPos(), a=project(b[0],b[1],HZ);if(a){cx.strokeStyle='#fff';cx.lineWidth=2;cx.beginPath();cx.arc(a[0],a[1],5,0,Math.PI*2);cx.stroke();}cx.restore();
}
function overlay3d(){
  screenT(); cx.clearRect(0,0,W,H); if(!V3.vp) return;
  if(driveActive()){if(backupActive()) backupGuides();return;}
  if(S.guide&&S.state==='run'){ const tk={...S.tk}; const pts=[]; const st=.1;
    for(let i=0;i<=30;i++){ const b=ballPos(tk); pts.push(proj3(b[0],b[1],HZ)); const u=hd(tk.th); tk.x-=u[0]*st; tk.y-=u[1]*st; tk.th-=st*Math.tan(tk.d)/TK.L; }
    cx.setLineDash([8,7]); cx.strokeStyle='rgba(94,240,230,.9)'; cx.lineWidth=2.5; cx.beginPath(); let pen=false;
    for(const p of pts){ if(!p){ pen=false; continue; } pen?cx.lineTo(p[0],p[1]):cx.moveTo(p[0],p[1]); pen=true; } cx.stroke(); cx.setLineDash([]); }
  const o=offset(), b=ballPos(), pb=proj3(b[0],b[1],0.56), pc=proj3(S.tr.x,S.tr.y,0.69);
  if(o.d<3&&S.state!=='crash'&&!hookOn()){ const rr=p=>clamp(60/p[2],4,30);
    if(pc){ cx.strokeStyle='rgba(94,240,230,.95)'; cx.lineWidth=2.5; cx.beginPath(); cx.arc(pc[0],pc[1],rr(pc)*1.4,0,7); cx.stroke(); }
    if(pb){ cx.strokeStyle='#fff'; cx.lineWidth=2; cx.beginPath(); cx.arc(pb[0],pb[1],rr(pb),0,7); cx.stroke(); } }
  if(o.d>.6&&pb){ cx.font='700 14px system-ui'; cx.textAlign='center'; cx.lineWidth=4; cx.strokeStyle='rgba(0,0,0,.55)'; cx.fillStyle='#fff';
    const t=`${o.d.toFixed(1)} m`; cx.strokeText(t,pb[0],pb[1]-18); cx.fillText(t,pb[0],pb[1]-18); }
  if(V3.mode==='pov'&&!hookOn()){ cx.font='600 12px system-ui'; cx.textAlign='center'; cx.fillStyle='rgba(255,255,255,.75)'; cx.strokeStyle='rgba(0,0,0,.4)'; cx.lineWidth=3;
    const msg=hookOn()?'Hookup POV · keyboard controls · drag to look · V changes view':'Spotter view · drag to look around · double-click to recentre'; cx.strokeText(msg,V3.cx||W/2,H-96); cx.fillText(msg,V3.cx||W/2,H-96); }
}
function drawHookHands(buf,dt,t){
  for(const L of hookHandLimbs(dt,t)){
    const d=[L.b[0]-L.a[0],L.b[1]-L.a[1],L.b[2]-L.a[2]], n=Math.hypot(...d); if(n<0.001) continue;
    const z=d.map(v=>v/n), x=norm(cross(Math.abs(z[2])>0.95?[0,1,0]:[0,0,1],z)), y=cross(z,x), a=L.a;
    emitWorker(buf,fieldWorker.limb,[x[0],y[0],z[0],a[0],x[1],y[1],z[1],a[1],x[2],y[2],z[2],a[2]],L.w,L.w,n,rgb(L.col));
  }
}

export { V3, AF, poseM, boxM, hexRGB, rgb, SUN3, LDIR, FACES, VBuf, emitBox, emitModel, makeWorker, fieldWorker, fieldShadow, emitWorker, emitArm, STATIC3, buildStatic3, initGL, perspective, lookAt, dot, cross, norm, mat4mul, g3, drawBuf, upload, camera3d, view3Centre, render3d, proj3, backupGuides, overlay3d, drawHookHands };
