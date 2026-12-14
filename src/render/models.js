
import { LOOP, SOCKET, TR, clamp } from '../sim/constants.js';
import { tk2tr } from '../sim/geometry.js';
import { hookGeom, hookOn, lampOn } from '../sim/hookup.js';
import { S } from '../sim/state.js';

// ================= VOXEL MODELS =================
// Every vehicle and prop is a list of boxes in its own frame, in metres:
// +x forward, +y to the right (passenger side), +z up. {x:[x0,x1], y:[y0,y1], z:[z0,z1], c:colour}
// Optional: r (yaw about the box centre), steer (yaw = wheel angle about pv), tag (lights), a (opacity).
// The 2D view draws them in an oblique top-down projection; the 3D view (view3d) draws the same lists in WebGL.
const OBL = 0.8;  const OBX = 0.3;   // camera looks from the south-east: tops shift up and left, so south and east faces show
const HZ = 0.55;                  // hitch height used for the ball/socket markers and the ball path
const SUN = [0.30, 0.20];         // shadow offset per metre of height (sun from the north-west)
const LIGHT = [-0.5, 0.86];       // horizontal light direction for side-face shading
const B=(x0,x1,y0,y1,z0,z1,c,o={})=>({x:[x0,x1],y:[y0,y1],z:[z0,z1],c,...o});
const M=(x0,x1,ya,yb,z0,z1,c,o={})=>[B(x0,x1,ya,yb,z0,z1,c,o),B(x0,x1,-yb,-ya,z0,z1,c,{...o,pv:o.pv?[o.pv[0],-o.pv[1]]:undefined})];
const COL={ red:'#d8452f', redD:'#b9392a', dark:'#2b2e33', tire:'#24262a', hub:'#b3bac2', chrome:'#d3d9df', glass:'#8fd3f4',
  liner:'#3c4046', steel:'#5a6673', steelD:'#3d4651', deckA:'#bf8a52', deckB:'#ad7a45', yellow:'#f0b632', amber:'#ffb52e',
  green:'#57a83c', greenD:'#3f8a2c', trunk:'#7d5532', rock:'#9aa1a8', cone:'#ff7a1a', white:'#f2f2ee', concrete:'#b9b6ad' };

function truckModel(){
  const W=[];
  W.push(B(-1.25,4.5,-0.7,0.7,0.35,0.82,COL.dark));                                       // chassis
  W.push(...M(-0.42,0.42,0.72,1.0,0,0.82,COL.tire), ...M(-0.17,0.17,1.0,1.03,0.24,0.58,COL.hub));  // rear wheels + hubs
  W.push(...M(3.26,4.10,0.72,1.0,0,0.82,COL.tire,{steer:1,pv:[3.68,0.86]}), ...M(3.51,3.85,1.0,1.03,0.24,0.58,COL.hub,{steer:1,pv:[3.68,0.86]}));
  W.push(B(-1.12,0.95,-0.86,0.86,0.82,0.98,COL.liner));                                   // bed floor
  W.push(...M(-1.25,0.95,0.86,1.0,0.82,1.32,COL.red));                                   // bed sides
  W.push(B(-1.25,-1.12,-0.86,0.86,0.82,1.28,COL.redD));                                  // tailgate
  W.push(...M(-1.29,-1.25,0.86,1.0,1.02,1.28,'#a5261e',{tag:'brake'}));                  // tail lights
  W.push(...M(-1.29,-1.25,0.86,1.0,0.88,1.02,'#d9d9d4',{tag:'rev'}));                    // reverse lights
  W.push(B(-1.33,-1.25,-1.0,1.0,0.55,0.82,COL.chrome));                                  // rear bumper
  W.push(B(-1.55,-1.33,-0.05,0.05,0.42,0.52,COL.dark));                                  // receiver
  W.push(B(-1.535,-1.465,-0.035,0.035,0.52,0.59,'#eef1f4',{tag:'ball'}));                // hitch ball (x = -1.50)
  W.push(B(0.95,3.3,-1.0,1.0,0.82,1.32,COL.red));                                        // cab lower
  W.push(B(1.15,3.05,-0.93,0.93,1.32,1.82,COL.glass,{tag:'glass'}));                     // cab glass
  W.push(...M(2.0,2.12,0.93,0.95,1.32,1.82,COL.red));                                    // B-pillars
  W.push(B(1.12,2.92,-0.96,0.96,1.82,1.96,COL.red));                                     // roof
  W.push(B(2.3,2.62,-0.5,0.5,1.96,2.06,COL.amber,{tag:'beacon'}));                       // amber light bar
  W.push(B(3.3,4.55,-0.98,0.98,0.82,1.22,COL.red));                                      // hood
  W.push(B(3.5,4.4,-0.3,0.3,1.22,1.25,COL.redD));                                        // hood stripe
  W.push(B(4.55,4.6,-0.62,0.62,0.9,1.18,COL.dark));                                      // grille
  W.push(...M(4.55,4.61,0.66,0.94,0.98,1.16,'#fff2b8'));                                 // headlights
  W.push(B(4.55,4.68,-1.0,1.0,0.55,0.9,COL.chrome));                                     // front bumper
  W.push(...M(2.95,3.12,1.0,1.24,1.36,1.56,COL.dark));                                   // mirrors
  return W;
}
function trailerModel(){
  const W=[];
  W.push(...M(-4.11,-3.39,1.02,1.24,0,0.66,COL.tire,{fixed:1}), ...M(-3.9,-3.6,1.24,1.27,0.18,0.48,COL.hub,{fixed:1}));
  W.push(...M(-4.3,-3.2,1.0,1.28,0.66,0.76,'#8a96a3',{fixed:1}));                                  // fenders
  W.push(B(-5.4,-1.4,-0.8,0.8,0.3,0.5,COL.steelD));                                      // frame
  for(let i=0;i<8;i++) W.push(B(-5.5,-1.3,-1+i*0.25,-0.75+i*0.25,0.5,0.6,i%2?COL.deckB:COL.deckA));   // deck planks
  W.push(...M(-5.5,-1.38,0.92,1.0,0.6,0.84,COL.steel));                                  // side rails
  W.push(B(-1.38,-1.3,-1.0,1.0,0.6,1.0,COL.steel));                                      // front rail
  W.push(B(-2.0,-1.42,-0.8,0.8,0.6,1.0,'#46525f'));                                      // toolbox
  W.push(B(-5.62,-5.5,-1.0,1.0,0.6,1.35,'#7f8b97'));                                     // ramp gate
  W.push(...M(-5.66,-5.62,0.72,0.95,0.62,0.72,'#a5261e',{tag:'tail'}));                  // tail lights
  const ang=Math.atan2(0.9,1.1), len=Math.hypot(1.1,0.9);                                 // A-frame beams
  W.push(B(-0.75-len/2,-0.75+len/2,0.45-0.05,0.45+0.05,0.4,0.52,COL.steelD,{r:-ang}));
  W.push(B(-0.75-len/2,-0.75+len/2,-0.45-0.05,-0.45+0.05,0.4,0.52,COL.steelD,{r:ang}));
  W.push(B(-0.34,-0.18,-0.07,0.07,0.42,0.62,COL.steelD));                                // coupler base
  W.push(B(-0.24,0.06,-0.075,0.075,0.62,0.76,'#3a4048',{a:0.72,tag:'coupler'}));         // coupler (raised on the jack)
  // latch, pin, jack, chains and cord are added by trailerNow() (Phase 4 hookup state)
  // field ATV strapped on the deck
  const z=0.6;
  W.push(...M(-4.75,-4.3,0.42,0.62,z,z+0.45,COL.tire), ...M(-3.3,-2.85,0.42,0.62,z,z+0.45,COL.tire));
  W.push(B(-4.6,-3.0,-0.42,0.42,z+0.2,z+0.55,COL.green));
  W.push(B(-4.2,-3.5,-0.25,0.25,z+0.55,z+0.67,COL.dark));
  W.push(B(-3.25,-2.9,-0.5,0.5,z+0.55,z+0.6,COL.dark), B(-4.7,-4.3,-0.5,0.5,z+0.55,z+0.6,COL.dark));
  W.push(B(-3.4,-3.3,-0.05,0.05,z+0.55,z+0.7,COL.dark), B(-3.4,-3.3,-0.42,0.42,z+0.7,z+0.76,COL.dark));
  W.push(...M(-3.0,-2.96,0.15,0.3,z+0.38,z+0.48,'#fff2b8'));
  return W;
}
function treeModel(s=1){ return [B(-0.15,0.15,-0.15,0.15,0,0.7*s,COL.trunk), B(-0.5*s,0.5*s,-0.5*s,0.5*s,0.7*s,1.7*s,COL.greenD), B(-0.35*s,0.35*s,-0.35*s,0.35*s,1.7*s,2.2*s,COL.green)]; }
function rockModel(){ return [B(-0.35,0.35,-0.3,0.3,0,0.3,COL.rock), B(-0.2,0.15,-0.15,0.2,0.3,0.45,'#b0b6bc')]; }
function coneModel(){ return [B(-0.2,0.2,-0.2,0.2,0,0.08,COL.cone), B(-0.12,0.12,-0.12,0.12,0.08,0.35,COL.cone), B(-0.1,0.1,-0.1,0.1,0.35,0.45,COL.white), B(-0.06,0.06,-0.06,0.06,0.45,0.6,COL.cone)]; }
function curbModel(){ const W=[]; for(let i=0;i<16;i++) W.push(B(-12+i*1.5,-10.5+i*1.5,7.6,7.95,0,0.16,i%2?COL.concrete:'#aeaba2')); return W; }
const MOD={ truck:truckModel(), trailerBase:trailerModel() };
const PROPS=[
  {m:treeModel(1.1),p:{x:-10.5,y:-6,th:0}}, {m:treeModel(0.9),p:{x:-11.5,y:2.5,th:0}}, {m:treeModel(1.2),p:{x:10.5,y:-2,th:0}},
  {m:treeModel(1),p:{x:9.8,y:5.5,th:0}}, {m:treeModel(0.85),p:{x:-9.6,y:8.5,th:0}}, {m:treeModel(1),p:{x:11,y:-10,th:0}},
  {m:rockModel(),p:{x:-8.6,y:-1,th:0.4}}, {m:rockModel(),p:{x:8.7,y:1.5,th:-0.3}},
  {m:coneModel(),p:{x:-3.6,y:6.9,th:0}}, {m:coneModel(),p:{x:3.6,y:6.9,th:0}},
  {m:curbModel(),p:{x:0,y:0,th:0}}
];

// ---- geometry: box corners in world, with yaw about the box centre or a pivot ----
function boxLocal(b,dyn){
  let r=b.r||0, px, py;
  if(b.steer){ r=dyn.steer||0; [px,py]=b.pv; } else { px=(b.x[0]+b.x[1])/2; py=(b.y[0]+b.y[1])/2; }
  const c=Math.cos(r), s=Math.sin(r);
  return [[b.x[0],b.y[0]],[b.x[1],b.y[0]],[b.x[1],b.y[1]],[b.x[0],b.y[1]]].map(([x,y])=>{ const dx=x-px, dy=y-py; return [px+dx*c-dy*s, py+dx*s+dy*c]; });
}
function toW(p,pose){ const c=Math.cos(pose.th), s=Math.sin(pose.th); return [pose.x+p[0]*c-p[1]*s, pose.y+p[0]*s+p[1]*c]; }

function boxColour(b,dyn){
  switch(b.tag){
    case 'brake': { const l=lampOn(b,dyn); return (l??dyn.brake)?'#ff3b30':'#a5261e'; }
    case 'tail':  { const l=S.hook.cord?lampOn(b,dyn):null; return l?'#ff3b30':'#a5261e'; }
    case 'rev':   return dyn.rev?'#ffffff':'#d9d9d4';
    case 'beacon':return dyn.beacon?'#ffd36b':'#c98a1a';
    default: return b.c;
  }
}
function vehicleDyn(){
  const tk=S.tk, rev=tk.v<-.01||((S.cmd.back||S.cmd.slow)&&S.state==='run'), brake=!!S.cmd.stop||(Math.abs(tk.v)<.01&&S.state!=='parked');
  return {steer:tk.d, rev, brake, beacon:Math.abs(tk.v)>.01&&(performance.now()%700)<350};
}
// ================= CHARACTERS (Unrailed-style voxel people) =================
// Same box format as the vehicles, in the character's own frame: +x forward, +y right, z up, feet at z=0.
// Arms are separate limbs with shoulder/elbow joints so they can act out the spotter signals.
const SKIN='#e2aa7e', SHIRT='#3b4048', VEST='#ff7a1a', REFL='#eef3f5', JEANS='#30507f', BOOT='#4a3526', HAT='#f6f6f2', GLOVE='#e8c33a';
function spotterBody(){
  return [
    ...M(-0.10,0.15,0.03,0.21,0,0.12,BOOT),                              // boots
    ...M(-0.08,0.08,0.04,0.19,0.12,0.62,JEANS),                           // legs
    B(-0.13,0.13,-0.23,0.23,0.60,1.18,SHIRT),                             // shirt
    B(-0.15,0.15,-0.25,0.25,0.68,1.16,VEST),                              // hi-vis vest
    B(-0.155,0.155,-0.255,0.255,0.80,0.85,REFL), B(-0.155,0.155,-0.255,0.255,0.97,1.02,REFL),   // reflective bands
    ...M(0.150,0.157,0.09,0.14,0.68,1.16,REFL), ...M(-0.157,-0.150,0.09,0.14,0.68,1.16,REFL),   // reflective braces
    B(-0.20,0.20,-0.21,0.21,1.18,1.58,SKIN,{part:'head'}),                // big Unrailed head
    ...M(0.200,0.207,0.06,0.12,1.37,1.46,'#1d1f24',{part:'head'}),        // eyes
    B(0.200,0.206,-0.05,0.05,1.25,1.28,'#b86e52',{part:'head'}),          // mouth
    B(-0.21,0.17,-0.215,0.215,1.46,1.56,'#6b4a2f',{part:'head'}),         // hair under the hat
    B(-0.22,0.22,-0.23,0.23,1.56,1.70,HAT,{part:'head'}),                 // hard hat
    B(-0.24,0.31,-0.25,0.25,1.56,1.60,HAT,{part:'head'}),                 // hat brim (peak forward)
    B(-0.03,0.03,-0.235,0.235,1.62,1.68,'#dcdcd6',{part:'head'}),         // hat ridge
  ];
}
// one arm: boxes hang from the joint along -z
const ARM={ upper:[B(-0.065,0.065,-0.07,0.07,-0.30,0.02,VEST)],
            fore:[B(-0.058,0.058,-0.06,0.06,-0.27,0,SHIRT)],
            hand:[B(-0.03,0.07,-0.075,0.075,-0.15,0,GLOVE), B(0.05,0.075,-0.02,0.04,-0.11,-0.03,GLOVE)] };   // glove + thumb
function driverBody(){
  return [
    B(-0.16,0.14,-0.20,0.20,0.95,1.40,'#2f6db5'),                         // shirt
    B(-0.17,0.17,-0.17,0.17,1.40,1.74,'#c98d5e',{part:'dhead'}),           // head
    ...M(0.170,0.176,0.05,0.10,1.56,1.63,'#1d1f24',{part:'dhead'}),       // eyes
    B(-0.18,0.18,-0.18,0.18,1.70,1.80,'#2b2e33',{part:'dhead'}),           // cap
    B(0.0,0.30,-0.16,0.16,1.70,1.73,'#2b2e33',{part:'dhead'}),             // cap peak
    B(0.10,0.22,-0.30,0.30,1.08,1.18,'#2b2e33'),                           // arms on the wheel
  ];
}
const CHAR={ spotter:spotterBody(), driver:driverBody() };
CHAR.spotter2d=[...CHAR.spotter, ...M(-0.07,0.07,0.25,0.38,0.50,1.12,VEST), ...M(-0.07,0.07,0.25,0.38,0.38,0.52,GLOVE)];   // top view: arms down

// where the spotter stands: driver's side of the trailer tongue, clear of the truck's path, in the driver's mirror
// (WSP SWP: stand on the driver's side, stay visible in the mirror, don't walk with the truck)
function sagBoxes(out,a,b,sag,minZ,col,sz=0.032){
  const n=Math.max(4,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2])/0.055));
  for(let i=0;i<=n;i++){ const u=i/n, x=a[0]+(b[0]-a[0])*u, y=a[1]+(b[1]-a[1])*u, z=Math.max(minZ,a[2]+(b[2]-a[2])*u-sag*4*u*(1-u));
    out.push(B(x-sz/2,x+sz/2,y-sz/2,y+sz/2,z-sz/2,z+sz/2,col,{tag:'hk'})); }
}
// trailer boxes for the current hookup state. The base model has no jack, latch, pin, chains or cord; those are added here.
let TRAIL={key:'',list:null};
function trailerNow(){
  const h=S.hook, g=hookGeom(h), drive=!hookOn();
  const lp=drive?null:{D:tk2tr(LOOP.D,g.tz),P:tk2tr(LOOP.P,g.tz),S:tk2tr(SOCKET,g.tz)};
  const r3=v=>v.toFixed(3);
  const key=[r3(h.L),h.latched,h.pinned,h.stowed,h.chainD,h.chainP,h.cord,Math.round(h.crankPh*4)%4,lp?[lp.D,lp.P,lp.S].flat().map(r3).join(','):''].join('|');
  if(TRAIL.key===key) return TRAIL.list;
  const W=[], axle=TR.axle, dz=x=>-g.d*clamp((x-axle)/(0-axle),0,1);          // tongue drops; the axle stays put
  for(const b of MOD.trailerBase){ const xc=(b.x[0]+b.x[1])/2, s=b.fixed?0:dz(xc); W.push(s?{...b,z:[b.z[0]+s,b.z[1]+s]}:b); }
  const d=-dz(-0.3), jy=0.34;                                                // drop at the hitch area (positive = lower)
  // latch (yellow lever): up when open, flat when closed; pin through it when locked, else hanging on its tether
  if(h.latched) W.push(B(-0.2,-0.08,-0.022,0.022,0.76-d,0.80-d,COL.yellow,{tag:'latch'}));
  else W.push(B(-0.2,-0.165,-0.022,0.022,0.76-d,0.93-d,COL.yellow,{tag:'latch'}));
  if(h.pinned) W.push(B(-0.125,-0.105,-0.07,0.07,0.755-d,0.775-d,'#d23a30'), B(-0.125,-0.105,0.07,0.095,0.73-d,0.78-d,'#d23a30'));
  else W.push(B(-0.25,-0.23,0.09,0.11,0.56-d,0.68-d,'#d23a30'));
  // jack: outer tube on the A-frame, inner leg down to the foot; stowed = swung up along the tongue
  if(!h.stowed){ const top=0.98-d, tb=0.45-d, ft=g.foot, ph=h.crankPh;
    W.push(B(-0.56,-0.44,jy-0.06,jy+0.06,tb,top,COL.yellow,{tag:'jack'}));
    if(tb+0.05>ft+0.1) W.push(B(-0.535,-0.465,jy-0.035,jy+0.035,ft+0.1,tb+0.05,'#c9cfd6'));
    W.push(B(-0.6,-0.4,jy-0.1,jy+0.1,ft,ft+0.1,COL.dark));
    const hx=0.07*Math.cos(ph), hy=0.07*Math.sin(ph);                         // crank handle turns as you crank
    W.push(B(-0.505,-0.495,jy+0.06,jy+0.12,top-0.05,top-0.02,COL.dark), B(-0.5+hx-0.012,-0.5+hx+0.012,jy+0.12+hy*0.4-0.012,jy+0.12+hy*0.4+0.012,top-0.06,top+0.04,COL.dark));
  } else W.push(B(-1.12,-0.5,jy-0.06,jy+0.06,0.55-d,0.67-d,COL.yellow,{tag:'jack'}), B(-1.24,-1.12,jy-0.1,jy+0.1,0.5-d,0.72-d,COL.dark));
  // safety chains: coiled on the tongue until hooked; hooked chains hang to the loop with a little sag, never touching the ground
  for(const [side,sy] of [['D',-1],['P',1]]){ const to=side==='D'?h.chainD:h.chainP, a=[-0.42,sy*0.13,0.5-d];
    if(!to) for(const [x,y] of [[-0.55,0.17],[-0.45,0.22],[-0.34,0.24],[-0.24,0.2]]) W.push(B(x-0.025,x+0.025,sy*y-0.025,sy*y+0.025,0.52+dz(x),0.56+dz(x),COL.chrome,{tag:'chain'+side}));
    else sagBoxes(W,a,lp[to],0.09+(to!==side?0.02:0)*(side==='D'?1:-1),0.16,'#c7ccd2'); }
  // light cord: coiled on the tongue, or run to the truck's socket above the chains
  if(!h.cord) for(let i=0;i<6;i++){ const a=i/6*2*Math.PI; W.push(B(-0.78+0.07*Math.cos(a)-0.02,-0.78+0.07*Math.cos(a)+0.02,-0.3+0.07*Math.sin(a)-0.02,-0.3+0.07*Math.sin(a)+0.02,0.6-d,0.64-d,'#1f2226',{tag:'cord'})); }
  else sagBoxes(W,[-0.62,-0.14,0.55-d],lp.S,0.05,0.38,'#1f2226',0.026);
  TRAIL={key,list:W}; return W;
}
// what each lamp shows: during the light check the driver works brakes, then left, then right signal

export { OBL, OBX, HZ, SUN, LIGHT, B, M, COL, truckModel, trailerModel, treeModel, rockModel, coneModel, curbModel, MOD, PROPS, boxLocal, toW, boxColour, vehicleDyn, SKIN, SHIRT, VEST, REFL, JEANS, BOOT, HAT, GLOVE, spotterBody, ARM, driverBody, CHAR, sagBoxes, TRAIL, trailerNow };
