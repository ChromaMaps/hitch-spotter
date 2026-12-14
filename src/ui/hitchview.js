import { PASS } from '../sim/constants.js';
import { offset } from '../sim/geometry.js';
import { S } from '../sim/state.js';
import { $ } from './dom.js';

function prep(c){ const r=c.getBoundingClientRect(), d=Math.min(2,window.devicePixelRatio||1); if(!r.width) return null;
  if(c.width!==Math.round(r.width*d)||c.height!==Math.round(r.height*d)){ c.width=Math.round(r.width*d); c.height=Math.round(r.height*d); }
  const g=c.getContext('2d'); g.setTransform(d,0,0,d,0,0); g.clearRect(0,0,r.width,r.height); return {g,w:r.width,h:r.height}; }
function drawHitch(){
  const k0=prep($('hitch')); if(!k0) return; const {g,w,h}=k0, mx=w/2, my=h/2;
  const o=offset(); const k=Math.min(w,h)/(o.d>.25?Math.min(2.2,o.d*2.3):.5);
  const step=k>600?.05:k>150?.1:.5; g.strokeStyle='rgba(255,255,255,.06)'; g.lineWidth=1;
  for(let v=-10;v<=10;v+=step){ const p=v*k; if(Math.abs(p)>w) continue; g.beginPath(); g.moveTo(mx+p,0); g.lineTo(mx+p,h); g.moveTo(0,my+p); g.lineTo(w,my+p); g.stroke(); }
  g.strokeStyle='#2d333a'; g.lineWidth=Math.max(3,.1*k); g.lineCap='round'; g.beginPath(); g.moveTo(mx-.9*k,my+1.3*k); g.lineTo(mx,my+.15*k); g.lineTo(mx+.9*k,my+1.3*k); g.stroke();
  g.setLineDash([5,4]); g.strokeStyle='rgba(70,211,154,.7)'; g.lineWidth=1.5; g.beginPath(); g.arc(mx,my,Math.max(4,PASS*k),0,7); g.stroke(); g.setLineDash([]);
  const bx=mx+o.lat*k, by=my-o.lon*k, al=S.tk.th-S.tr.ph;
  if(Math.abs(bx-mx)<w/2-8&&Math.abs(by-my)<h/2-8){
    g.strokeStyle='#22262b'; g.lineWidth=Math.max(3,.08*k); g.beginPath(); g.moveTo(bx,by); g.lineTo(bx+Math.sin(al)*.5*k, by-Math.cos(al)*.5*k); g.stroke();
    g.fillStyle='#d8dde3'; g.beginPath(); g.arc(bx,by,Math.max(4,.029*k),0,7); g.fill(); g.strokeStyle='#8a939c'; g.lineWidth=1; g.stroke();
  } else {
    const a=Math.atan2(by-my,bx-mx), R=Math.min(w,h)/2-18, px=mx+Math.cos(a)*R, py=my+Math.sin(a)*R;
    g.fillStyle='#d8dde3'; g.save(); g.translate(px,py); g.rotate(a); g.beginPath(); g.moveTo(10,0); g.lineTo(-6,-7); g.lineTo(-6,7); g.closePath(); g.fill(); g.restore();
  }
  g.globalAlpha=.55; g.fillStyle='#39414a'; g.beginPath(); g.roundRect?g.roundRect(mx-.065*k,my-.07*k,.13*k,.29*k,.05*k):g.rect(mx-.065*k,my-.07*k,.13*k,.29*k); g.fill(); g.globalAlpha=1;
  g.strokeStyle='#5ef0e6'; g.lineWidth=2; g.beginPath(); g.arc(mx,my,Math.max(5,.03*k),0,7); g.stroke();
  g.beginPath(); g.moveTo(mx-10,my); g.lineTo(mx+10,my); g.moveTo(mx,my-10); g.lineTo(mx,my+10); g.stroke();
  g.font='600 11px system-ui'; g.fillStyle='rgba(255,255,255,.55)'; g.textAlign='left'; g.fillText('toward truck ↑',8,16);
  g.textAlign='right'; g.fillText(step>=.5?'grid 50 cm':step>=.1?'grid 10 cm':'grid 5 cm',w-8,h-8);
}

export { prep, drawHitch };
