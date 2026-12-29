// ================= SIGNAL ENGINE =================
// Come back (beckon) = Wave Lab v6 detector, unchanged.
// Stop  = open palm facing the camera, fingers up, held still.   Overrides everything.
// Slow  = palm facing the ground (arm out, pushing down), held.   Driver creeps back.
// Point = index finger out sideways, the others folded, held.     Steers the hitch that way.
// Input frames: {t, h:[{s:'R'|'L', lm:[63 image coords], wl:[63 world coords]}]}
// Output per frame: {on, armed, anyHand, hands:{R|L:{sig,state,on,lm,armed,readyP}}}
export const BeckonEngine=(()=>{
  const D2R=Math.PI/180, clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const DEF={ready:true,readyDur:0.5,readyTilt:10,readyMove:0.25,dropMove:1.0,dupGate:0.5,jerk:0.05,
    startAmp:14,startDur:1.0,chain:0.6,maxHold:1.8,amp:14,maxDur:1.6,hold:0.9,need:2,mincut:1.0,beta:0.02,
    latRatio:2.0,maxTravel:1.4,flipFacing:false,flipLabel:false,
    stop:true,stopFace:-0.5,stopUp:50,stopWin:0.3,stopMove:0.2,stopTilt:10,stopOn:0.15,stopOff:0.3,stopFaceOff:0.1,
    slow:true,slowFace:0.6,slowFz:0.4,slowFy:0.6,slowLow:0.95,slowOn:0.45,slowOff:0.35,
    pointOn:0.25,pointOff:0.3,pointFlat:1.6,pointReach:1.15,pointFold:1.1};
  const P={...DEF}; let AR=16/9;

  class OneEuro{
    constructor(){ this.x=null; this.dx=0; this.t=0; }
    filter(x,t){
      if(this.x===null||t-this.t>0.5){ this.x=x; this.dx=0; this.t=t; return x; }
      const dt=Math.max(1e-3,t-this.t); this.t=t; const a=c=>{ const r=2*Math.PI*c*dt; return r/(r+1); };
      this.dx+=a(1.0)*((x-this.x)/dt-this.dx); const c=P.mincut+P.beta*Math.abs(this.dx);
      this.x+=a(c)*(x-this.x); return this.x;
    }
  }
  const pt=(a,i)=>({x:a[i*3],y:a[i*3+1],z:a[i*3+2]});
  function feats(h){
    const w0=pt(h.wl,0), t12=pt(h.wl,12), w5=pt(h.wl,5), w17=pt(h.wl,17);
    const vx=t12.x-w0.x, vy=t12.y-w0.y, vz=t12.z-w0.z;
    const pitch=Math.atan2(vz,-vy)/D2R, lat=Math.atan2(vx,-vy)/D2R;   // fingertip tilt toward/away from camera, and side to side
    const ax=w5.x-w0.x, ay=w5.y-w0.y, bx=w17.x-w0.x, by=w17.y-w0.y, nz=ax*by-ay*bx;
    let palmCam = h.s==='R' ? nz<0 : nz>0; if(P.flipFacing) palmCam=!palmCam;
    const l0=pt(h.lm,0), l9=pt(h.lm,9), hl=Math.hypot((l9.x-l0.x)*AR,l9.y-l0.y);
    const sgn=h.s==='L'?-1:1;
    const n=[sgn*((w5.y-w0.y)*(w17.z-w0.z)-(w5.z-w0.z)*(w17.y-w0.y)), sgn*((w5.z-w0.z)*(w17.x-w0.x)-(w5.x-w0.x)*(w17.z-w0.z)), sgn*nz];
    const nl=Math.hypot(...n)||1;                       // palm normal: z<0 palm faces the camera, y>0 palm faces the ground
    const up=Math.atan2((l9.x-l0.x)*AR,-(l9.y-l0.y))/D2R; // 0 = fingers straight up in the picture
    const fl=Math.hypot(vx,vy,vz)||1;                     // finger direction: fz>0 points away from the camera, fy>0 points down
    // pointing: the index finger is straight, the other three are folded, and it lies flatter than it stands
    const D=i=>{ const q=pt(h.wl,i); return Math.hypot(q.x-w0.x,q.y-w0.y,q.z-w0.z); }, l5=pt(h.lm,5), l8=pt(h.lm,8), px=(l8.x-l5.x)*AR, py=l8.y-l5.y;
    const reach=D(8)>P.pointReach*D(6)&&[12,16,20].every(i=>D(i)<P.pointFold*D(i-2)), point=reach&&Math.abs(px)>P.pointFlat*Math.abs(py)&&Math.abs(px)>0.45*hl?(px>0?'left':'right'):'';   // the picture is not mirrored: your left is its right
    return {pitch,lat,point,back:!palmCam,wx:l0.x*AR,wy:l0.y,hl:Math.max(hl,1e-3),nzc:n[2]/nl,nyc:n[1]/nl,up,fz:vz/fl,fy:vy/fl};
  }

  class Det{
    constructor(){ this.disarms=[]; this.arms=[]; this.reset(); this.stopOn=false; this.slowOn=false; this.ps={}; }
    // held poses (stop, slow): condition must hold `on` s to switch on, and fail `off` s to switch off
    pose(t,key,cond,onS,offS){ const p=this.ps[key]=this.ps[key]||{on:false,c0:null,b0:null};
      if(cond){ p.b0=null; if(p.c0==null) p.c0=t; if(!p.on&&t-p.c0>=onS) p.on=true; }
      else { p.c0=null; if(p.on){ if(p.b0==null) p.b0=t; if(t-p.b0>=offS) p.on=false; } }
      p.prog=p.on?1:p.c0==null?0:clamp((t-p.c0)/onS,0,1); return p.on; }
    updatePoses(t,f){
      this.nz=this.nz==null?f.nzc:this.nz+0.5*(f.nzc-this.nz); this.ny=this.ny==null?f.nyc:this.ny+0.5*(f.nyc-this.ny);
      const w=this.buf.filter(b=>b.t>=t-P.stopWin-1e-6); let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9,s0=1e9,s1=-1e9,l0=1e9,l1=-1e9,hl=0;
      for(const b of w){ x0=Math.min(x0,b.wx); x1=Math.max(x1,b.wx); y0=Math.min(y0,b.wy); y1=Math.max(y1,b.wy); s0=Math.min(s0,b.s); s1=Math.max(s1,b.s); l0=Math.min(l0,b.l); l1=Math.max(l1,b.l); hl+=b.hl; }
      hl/=Math.max(1,w.length);
      const still=w.length>=2&&Math.hypot(x1-x0,y1-y0)/hl<=P.stopMove&&s1-s0<=P.stopTilt&&l1-l0<=P.stopTilt;
      this.stopC={face:this.nz<P.stopFace, up:Math.abs(f.up)<P.stopUp, still};
      // stop releases fast once the palm turns away (0.1 s), slower for a little wobble while still facing (0.3 s)
      const sp=this.ps.stop; const wasOn=sp&&sp.on;
      this.stopOn=P.stop&&this.pose(t,'stop',this.stopC.face&&this.stopC.up&&still,P.stopOn,(this.stopC.face&&this.stopC.up)?P.stopOff:P.stopFaceOff);
      if(wasOn&&this.ps.stop.on&&!(this.stopC.face&&this.stopC.up)&&this.ps.stop.b0!=null&&t-this.ps.stop.b0>=P.stopFaceOff){ this.ps.stop.on=false; this.stopOn=false; }
      // slow: palm faces the ground and the fingers point out to the side or toward the camera (not curled back toward you, as when a hand drops)
      this.slowC={face:this.ny>P.slowFace, fingers:f.fz<P.slowFz&&f.fy<P.slowFy, low:f.wy<P.slowLow};
      const pl=this.pose(t,'left',f.point==='left',P.pointOn,P.pointOff), pr=this.pose(t,'right',f.point==='right',P.pointOn,P.pointOff); this.point=pl&&!pr?'left':pr&&!pl?'right':'';
      this.slowOn=P.slow&&this.pose(t,'slow',this.slowC.face&&this.slowC.fingers&&this.slowC.low,P.slowOn,P.slowOff);
    }
    reset(){ this.f=new OneEuro(); this.lf=new OneEuro(); this.buf=[]; this.swings=[]; this.mode=0; this.ext=null; this.extT=0; this.cur=0; this.curT=0; this.nearT=0;
      this.armT=null; this.readyP=0; this.on=false; this.onT=0; this.offT=-99; this.runReg=false; this.lastValid=-99; this.lastSeen=-99;
      this.state='nohand'; this.sig=0; this.lat=0; this.f0=null; this.nz=null; this.ny=null; this.stopOn=false; this.slowOn=false; this.point=''; this.ps={}; }
    update(t,f){
      if(t-this.lastSeen>0.5){ const keep=this.swings, was=this.armT!=null, ls=this.lastSeenPrev; this.reset(); this.swings=keep; if(was) this.disarms.push({t:ls??t,why:'lost'}); this.offT=t; }
      this.lastSeenPrev=t; this.lastSeen=t; this.f0=f;
      const s=this.f.filter(f.pitch,t), l=this.lf.filter(f.lat,t); this.sig=s; this.lat=l;
      this.buf.push({t,s,l,wx:f.wx,wy:f.wy,hl:f.hl}); while(this.buf.length&&this.buf[0].t<t-4) this.buf.shift();
      this.updateReady(t); this.updatePoses(t,f);
      const h=Math.max(4,P.amp*0.35);
      if(this.ext===null){ this.ext=s; this.extT=t; this.mode=0; return; }
      if(this.mode===0){
        if(Math.abs(s-this.ext)>=h){ this.mode=Math.sign(s-this.ext); this.cur=s; this.curT=t; this.nearT=t; this.runReg=false; }
        else if(t-this.extT>P.maxDur){ this.ext=s; this.extT=t; }
        return;
      }
      const up=this.mode===1;
      if(up? s>this.cur : s<this.cur){ this.cur=s; this.curT=t; this.nearT=t; }
      else if(Math.abs(s-this.cur)<h*0.3) this.nearT=t;
      if(!this.runReg && Math.abs(this.cur-this.ext)>=P.amp && this.curT-this.extT<=P.maxDur){ this.register(t); this.runReg=true; }
      if(up? this.cur-s>=h : s-this.cur>=h){
        if(!this.runReg) this.register(t);
        else { const sw=this.swings.at(-1); if(sw){ sw.amp=Math.abs(this.cur-this.ext); sw.dur=this.curT-this.extT; sw.t1=this.curT; sw.v=this.cur; } }
        this.ext=this.cur; this.extT=this.nearT; this.mode=-this.mode; this.cur=s; this.curT=t; this.nearT=t; this.runReg=false;
      }
    }
    // READY POSE: hand up and still for readyDur arms the hand. A big wrist move while not beckoning, or losing the hand, disarms it.
    updateReady(t){
      if(!P.ready){ this.armT=this.armT??-99; this.readyP=1; return; }
      const win=this.buf.filter(b=>b.t>=t-P.readyDur-1e-6), hl=win.reduce((a,b)=>a+b.hl,0)/Math.max(1,win.length);
      let smin=1e9,smax=-1e9,xmin=1e9,xmax=-1e9,ymin=1e9,ymax=-1e9;
      for(const b of win){ smin=Math.min(smin,b.s); smax=Math.max(smax,b.s); xmin=Math.min(xmin,b.wx); xmax=Math.max(xmax,b.wx); ymin=Math.min(ymin,b.wy); ymax=Math.max(ymax,b.wy); }
      const move=Math.hypot(xmax-xmin,ymax-ymin)/hl, still=smax-smin<=P.readyTilt&&move<=P.readyMove;
      if(this.armT==null){
        let k=this.buf.length-1, t0=t, a=1e9,b=-1e9,x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;
        for(;k>=0;k--){ const q=this.buf[k]; a=Math.min(a,q.s); b=Math.max(b,q.s); x0=Math.min(x0,q.wx); x1=Math.max(x1,q.wx); y0=Math.min(y0,q.wy); y1=Math.max(y1,q.wy);
          if(b-a>P.readyTilt||Math.hypot(x1-x0,y1-y0)/hl>P.readyMove) break; t0=q.t; if(t-t0>=P.readyDur) break; }
        this.readyP=clamp((t-t0)/P.readyDur,0,1);
        if(still&&win.length>=3&&win[0].t<=t-P.readyDur+0.07){ this.armT=t; this.readyP=1; this.arms.push(t); }
      } else if(!this.on){
        const w2=this.buf.filter(b=>b.t>=t-0.6); let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;
        for(const q of w2){ x0=Math.min(x0,q.wx); x1=Math.max(x1,q.wx); y0=Math.min(y0,q.wy); y1=Math.max(y1,q.wy); }
        if(Math.hypot(x1-x0,y1-y0)/hl>P.dropMove){ this.armT=null; this.readyP=0; this.disarms.push({t,why:'drop'}); }
      }
    }
    register(tc){
      const amp=Math.abs(this.cur-this.ext), dur=this.curT-this.extT;
      let lmin=1e9,lmax=-1e9,xmin=1e9,xmax=-1e9,ymin=1e9,ymax=-1e9,hl=0,n=0;
      for(const b of this.buf) if(b.t>=this.extT-1e-6&&b.t<=this.curT+1e-6){ lmin=Math.min(lmin,b.l); lmax=Math.max(lmax,b.l);
        xmin=Math.min(xmin,b.wx); xmax=Math.max(xmax,b.wx); ymin=Math.min(ymin,b.wy); ymax=Math.max(ymax,b.wy); hl+=b.hl; n++; }
      const latR=n?lmax-lmin:0, trav=n?Math.hypot(xmax-xmin,ymax-ymin)/(hl/n):0;
      const kind = amp<P.amp?'small' : dur>P.maxDur?'slow' : (P.jerk>0&&dur<P.jerk)?'jerk' : latR>amp*P.latRatio?'side' : trav>P.maxTravel?'move' : 'ok';
      if(kind==='small') return;
      this.swings.push({t0:this.extT,t1:this.curT,tc,amp,dur,kind,v:this.cur,latR,trav});
      while(this.swings.length&&this.swings[0].tc<tc-90) this.swings.shift();
      if(kind==='ok') this.lastValid=tc;
    }
    evalState(t,present){
      if(!present && t-this.lastSeen>0.25){ if(this.on) this.offT=t; this.on=false; this.stopOn=false; this.slowOn=false; this.point=''; this.ps={}; this.state='nohand'; return; }
      const win=P.maxDur*2+0.5;
      // start: the last `need` qualifying swings, made after the ready pose, must follow each other back to back
      const cand=this.armT==null?[]:this.swings.filter(s=>s.kind==='ok'&&t-s.tc<=win&&s.tc>this.offT&&s.tc>this.armT&&s.amp>=P.startAmp&&s.dur<=P.startDur);
      let ok=0; if(cand.length){ ok=1; for(let i=cand.length-1;i>0&&ok<P.need;i--){ if(cand[i].t0-cand[i-1].t1<=P.chain) ok++; else break; } }
      const bad=this.swings.filter(s=>(s.kind==='side'||s.kind==='move')&&t-s.tc<=2).length;
      // stop: no counted swing for `hold`, stretched for slow rhythms (1.3 x the usual gap, up to maxHold)
      const rec=this.swings.filter(s=>s.kind==='ok'&&t-s.tc<=4); let hold=P.hold;
      if(rec.length>=2){ const g=[]; for(let i=1;i<rec.length;i++) g.push(rec[i].tc-rec[i-1].tc); g.sort((a,b)=>a-b); hold=clamp(1.3*g[g.length>>1],P.hold,P.maxHold); }
      this.holdNow=hold;
      if(this.on){ if(t-this.lastValid>hold||bad>=2){ this.on=false; this.offT=t; } }
      else if(ok>=P.need&&bad<2&&present){ this.on=true; this.onT=t; }   // never switch on for a hand that isn't in view
      this.state=this.on?'beckon':bad>=2?'reject':this.armT==null?'unarmed':ok>0?'maybe':'idle';
    }
  }

  // hand identity: drop "ghost" hands (same fingertips as the real hand), then keep R/L steady between frames
  const hsize=h=>Math.max(1e-3,Math.hypot((h.lm[27]-h.lm[0])*AR,h.lm[28]-h.lm[1]));
  function assignOld(E,hs,t){
    if(hs.length!==2) return hs;
    const pR=E.last.R, pL=E.last.L, fresh=q=>q&&t-q.t<0.4;
    if(!fresh(pR)||!fresh(pL)) return hs;
    const d=(h,q)=>Math.hypot(h.lm[0]-q.x,h.lm[1]-q.y);
    const keep=d(hs[0],pR)+d(hs[1],pL), swap=d(hs[0],pL)+d(hs[1],pR);
    return keep<=swap?[{...hs[0],s:'R'},{...hs[1],s:'L'}]:[{...hs[0],s:'L'},{...hs[1],s:'R'}];
  }
  function assign(E,fr){
    let hs=fr.h.slice();
    if(P.dupGate>0&&hs.length===2){ const [a,b]=hs, sz=Math.min(hsize(a),hsize(b));
      const tip=[4,8,12,16,20].map(i=>Math.hypot((a.lm[i*3]-b.lm[i*3])*AR,a.lm[i*3+1]-b.lm[i*3+1])).sort((x,y)=>x-y)[2];
      if(tip<P.dupGate*sz){ E.dups++;
        const tr=['R','L'].map(k=>E.last[k]).filter(q=>q&&fr.t-q.t<0.4);
        if(tr.length){ const c=h=>Math.min(...tr.map(q=>Math.hypot((h.lm[0]-q.x)*AR,h.lm[1]-q.y))); hs=[c(a)<=c(b)?a:b]; }
        else hs=[a.lm[1]<=b.lm[1]?a:b]; } }
    return assignOld(E,hs,fr.t);
  }
  const newEngine=()=>({dets:{R:new Det(),L:new Det()},last:{},dups:0});
  function engineStep(E,fr){
    const hs=assign(E,fr);
    for(const h of hs) E.last[h.s]={x:h.lm[0],y:h.lm[1],t:fr.t};
    const out={t:fr.t,on:false,maybe:false,armed:false,anyHand:false,stop:false,slow:false,hands:{}};
    for(const side of ['R','L']){ const d=E.dets[side], h=hs.find(q=>q.s===side); d._h=h; if(h) d.update(fr.t,feats(h)); }
    const stopNow=E.dets.R.stopOn||E.dets.L.stopOn;
    for(const side of ['R','L']){
      const d=E.dets[side], h=d._h;
      // a stop cancels any beckon in progress: beckoning has to start again (a fresh chain of swings) after the stop
      if(stopNow){ if(d.on) d.on=false; d.offT=fr.t; }
      d.evalState(fr.t,!!h);
      if(h){ out.hands[side]={sig:d.sig,state:d.state,on:d.on,lm:h.lm,armed:d.armT!=null,readyP:d.readyP,stop:d.stopOn,slow:d.slowOn,point:d.point,
          stopP:d.ps.stop?.prog||0,slowP:d.ps.slow?.prog||0,nz:d.nz,ny:d.ny}; out.anyHand=true; out.armed=out.armed||d.armT!=null; }
      out.on=out.on||d.on; out.maybe=out.maybe||d.state==='maybe'; out.stop=out.stop||d.stopOn; out.slow=out.slow||d.slowOn;
    }
    const dirs=['R','L'].map(k=>E.dets[k].point).filter(Boolean); out.turn=out.stop||(dirs.length===2&&dirs[0]!==dirs[1])?'':dirs[0]||'';
    // the one signal the driver acts on: stop > slow > come back
    out.signal=out.stop?'stop':out.slow?'slow':out.on?'back':'none';
    return out;
  }
  return {P,DEF,feats,newEngine,engineStep,setAR:v=>{AR=v;},getAR:()=>AR};
})();
