// ================= CONSTANTS =================
const D2R = Math.PI/180, clamp=(v,a,b)=>Math.max(a,Math.min(b,v)), lerp=(a,b,t)=>a+(b-a)*t;
const TK = { L:3.70, fo:1.28, ro:1.27, ball:1.47, w:2.03, maxSteer:32*D2R, steerRate:28*D2R };   // Slope Walk pickup: ball 3.32 m behind the centre of mass
const TR = { tongue:1.3, box:4.2, w:2.0, axle:-3.75, jack:-0.45 };
const DRV = { delay:0.5, vBack:0.70, vSlow:0.22, vFwd:0.35, acc:0.55, dec:1.4, decStop:3.0, parkHold:1.0, parkRange:1.0, lockHold:3.0 };
const PASS = 0.05;
const YARD = { x:0, y:-4, r:34 };     // the practice area: room for a 30 m reverse, and to pull past a bay and back in
const SIGS = ['back','slow','left','right','fwd','stop'];
const SPOT={local:[-0.5,-3.4]};   // trailer frame: 0.5 m back from the coupler, 3.4 m out on the driver's side (clear sight line to the ball)
const HK={SEAT:0.10, SQUAT:0.03, LMAX:0.38, RATE:0.055, STOWLIFT:0.12, LIFTTEST:0.03};
const STEPS=[
  {k:'seated', t:'Lower the jack until the coupler sits on the ball', req:true},
  {k:'weight', t:'Keep cranking until the truck takes the weight', req:true},
  {k:'latched',t:'Close the coupler latch', req:true},
  {k:'pinned', t:'Lock the latch with its pin', req:true},
  {k:'liftTest',t:'Lift test: jack up a little, coupler holds the ball', req:true},
  {k:'stowed', t:'Retract the jack foot and stow the jack', req:true},
  {k:'chains', t:'Cross the safety chains under the tongue', req:true},
  {k:'inspected',t:'Check the receiver hitch pin and clip', req:true},
  {k:'cord',   t:'Plug in the light cord, clear of the chains', req:true},
  {k:'lights', t:'Light check with the driver', req:true},
];
const LOOP={D:[-1.26,-0.036,0.415], P:[-1.26,0.036,0.415]}, SOCKET=[-1.344,-0.28,0.58];   // chain loops under the receiver; 7-way socket face in the bumper
// truck-frame point -> trailer-frame point (both on the ground plane), z adjusted for truck squat

export { D2R, clamp, lerp, TK, TR, DRV, PASS, YARD, SIGS, SPOT, HK, STEPS, LOOP, SOCKET };
