// ======================================================================
//  World renderer (Three.js). Draws every view: top, spotter POV, 3D orbit,
//  the driver's seat (cab, mirrors, rear camera, chase) and every hookup view.
//  It only reads sim state. The old voxel WebGL + 2D top view in legacy3d.js /
//  top2d.js run only if this module fails to start.
//  Sim frame: x, y on the ground, z up, heading th (forward = cos th, sin th).
//  Three frame: X = x, Y = z, Z = y; a sim heading th is rotation.y = -th.
// ======================================================================
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { makeTruck } from './art/truck.js';
import { makeTrailer } from './art/trailer.js';
import { makeWorker } from './art/worker.js';
import { cone, makeYard } from './yard.js';
import { makeTireRig } from './tire3d.js';
import { guideCamera, guideLeft } from './guide.js';
import { PAL, pack } from './art/kit.js';
import { emit } from '../sim/events.js';
import { S } from '../sim/state.js';
import { DRV, PASS, STEPS, TK, LOOP, SOCKET } from '../sim/constants.js';
import { towMetrics } from '../sim/tow.js';
import { tireNextStep } from '../sim/tire.js';
import { ballPos, offset, spotterPose, truckPoly, trailerBox, tk2tr } from '../sim/geometry.js';
import { hookOn, hookGeom, lampOn, stepDone } from '../sim/hookup.js';
import { vehicleDyn } from './models.js';
import { V3, AF, poseM, camera3d } from './legacy3d.js';
import { HC } from './views.js';
import { ARMS } from './arms.js';
import { HAND } from '../input/hands.js';
import { headStep, HEAD } from '../input/head.js';
import { G } from '../sim/state.js';
import { driveActive } from '../ui/controls.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
const w3 = (x, y, z) => new THREE.Vector3(x, z, y);   // sim point to three

// ---------- renderer, scene, light ----------
const canvas = document.createElement('canvas'); canvas.id = 'sw3';
document.body.insertBefore(canvas, document.getElementById('c'));
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;   // once a frame, not once per mirror
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.02;
const scene = new THREE.Scene();
{ const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.62; }
const yard = makeYard(scene);
const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 400);

// ---------- truck, trailer, people (src/render/art) ----------
const truck = makeTruck();
scene.add(truck.root);
const driver = makeWorker({ hat: '#f4f6f7', vest: PAL.vestLime, seated: true });
driver.root.position.set(truck.seatHip.x, truck.seatHip.y - driver.seatedHipY, truck.seatHip.z); truck.root.add(driver.root);
const spotter = makeWorker({ hat: PAL.yellow });
scene.add(spotter.root);
const trailer = makeTrailer();
scene.add(trailer.root);
const tire = makeTireRig(scene, truck);
const lamp = s => lampOn({ y: [s < 0 ? -1 : 1, 0] }, {});

// ---------- first-person arms: one pool of capsule limbs ----------
const limbGeo = new THREE.CylinderGeometry(1, 1, 1, 16), jointGeo = new THREE.SphereGeometry(1, 16, 10);
// first-person arms wear the same coveralls and gloves as the worker
const RECOLOR = { '#ff7a1a': PAL.coverall, '#3b4048': PAL.coverall, '#e8c33a': PAL.glove };
const limbMats = {}, limbMat = c => limbMats[c] ||= new THREE.MeshStandardMaterial({ color: RECOLOR[c] || c, roughness: 0.8 });
const limbs = [];
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
function drawLimbs(list) {
  while (limbs.length < list.length) { const c = new THREE.Mesh(limbGeo), j = new THREE.Mesh(jointGeo), j0 = new THREE.Mesh(jointGeo); c.castShadow = j.castShadow = true; scene.add(c, j, j0); limbs.push({ c, j, j0 }); }
  limbs.forEach((l, i) => {
    const L = list[i]; l.c.visible = l.j.visible = l.j0.visible = !!L; if (!L) return;
    _a.set(L.a[0], L.a[2], L.a[1]); _b.set(L.b[0], L.b[2], L.b[1]); _d.subVectors(_b, _a); const n = _d.length();
    l.c.material = l.j.material = l.j0.material = limbMat(L.col);
    l.c.position.addVectors(_a, _b).multiplyScalar(.5); l.c.scale.set(L.w, n, L.w); l.c.quaternion.setFromUnitVectors(UP, _d.normalize());
    l.j.position.copy(_b); l.j.scale.setScalar(L.w); l.j0.position.copy(_a); l.j0.scale.setScalar(L.w);   // rounded ends
  });
}
// first-person gloves: leather work gloves posed from the wrist→fingertip limb (x forward, y back of hand, z right)
const GLOVE_COL = '#e8c33a';
function makeGlove(thumbSide) {
  const g = new THREE.Group(), L = new THREE.MeshStandardMaterial({ color: '#d4ad5a', roughness: 0.88 }), C = new THREE.MeshStandardMaterial({ color: '#b07f35', roughness: 0.9 });
  const cap = (a, b, r, m) => { const c = new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(0.001, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])), 4, 10), m);
    c.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); c.quaternion.setFromUnitVectors(UP, new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize()); g.add(c); };
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.046, 0.06, 18, 1, true), C); cuff.material.side = THREE.DoubleSide; cuff.rotation.z = -Math.PI / 2; cuff.position.x = 0.0; g.add(cuff);
  const palm = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), L); palm.scale.set(0.058, 0.022, 0.045); palm.position.set(0.07, 0, 0); g.add(palm);
  cap([0.03, 0, 0], [0.04, 0, 0], 0.03, L);                                                   // wrist
  [-0.03, -0.01, 0.01, 0.03].forEach((z, i) => {                                               // fingers, slightly curled
    const len = [0.055, 0.068, 0.065, 0.05][thumbSide < 0 ? 3 - i : i], zz = z * -thumbSide;
    cap([0.118, 0.004, zz], [0.118 + len * 0.8, -0.012, zz * 1.08], 0.0105, L);
    cap([0.118 + len * 0.8, -0.012, zz * 1.08], [0.118 + len * 1.05, -0.032, zz * 1.1], 0.0098, L);
  });
  cap([0.05, -0.012, thumbSide * 0.038], [0.095, -0.022, thumbSide * 0.068], 0.013, L);          // thumb
  cap([0.095, -0.022, thumbSide * 0.068], [0.125, -0.03, thumbSide * 0.07], 0.012, L);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  scene.add(g); g.visible = false;
  return g;
}
const gloves = { R: makeGlove(-1), L: makeGlove(1) };
const _f = new THREE.Vector3(), _n = new THREE.Vector3(), _sd = new THREE.Vector3(), _bm = new THREE.Matrix4();
function poseGloves(list) {
  gloves.R.visible = gloves.L.visible = false;
  for (const L of list) {
    const g = gloves[L.side || 'R']; g.visible = true;
    _a.set(L.a[0], L.a[2], L.a[1]); _b.set(L.b[0], L.b[2], L.b[1]); _f.subVectors(_b, _a).normalize();
    if (L.n) _n.set(L.n[0], L.n[2], L.n[1]); else _n.copy(UP);
    _n.addScaledVector(_f, -_n.dot(_f)); if (_n.lengthSq() < 1e-6) _n.set(1, 0, 0).addScaledVector(_f, -_f.x); _n.normalize();
    _sd.crossVectors(_f, _n);
    g.quaternion.setFromRotationMatrix(_bm.makeBasis(_f, _n, _sd)); g.position.copy(_a);
  }
}
// spotter arms in POV: the same joint maths as the old renderer, as limbs
function armLimbs(base, side, j, out) {
  const sg = side === 'R' ? 1 : -1;
  const sh0 = AF.mul(base, AF.T(0.32, sg * 0.30, 1.08));
  const up = AF.mul(sh0, AF.mul(AF.Ry(-Math.min(j.fwd, 1.35)), AF.Rx(sg * (j.side + 0.30))));
  const el = AF.mul(up, AF.mul(AF.T(0, 0, -0.29), AF.Ry(-j.elbow)));
  const wr = AF.mul(el, AF.mul(AF.T(0, 0, -0.27), AF.mul(AF.Ry(-j.wrist), AF.Rz(sg * j.palm))));
  const P = (m, x, y, z) => AF.ap(m, x, y, z);
  out.push({ a: P(el, 0, 0, 0), b: P(wr, 0, 0, 0), w: .055, col: '#3b4048' });
  out.push({ a: P(wr, 0, 0, 0), b: P(wr, .03, 0, -.13), w: .05, col: '#e8c33a', side, n: AF.ap(wr, sg, 0, 0).map((v, i) => v - P(wr, 0, 0, 0)[i]) });
}

// ---------- marker ring + shrinking green approach ring on the coupler ----------
const ring = new THREE.Mesh(new THREE.TorusGeometry(.09, .01, 8, 36), new THREE.MeshBasicMaterial({ color: '#39e09b', transparent: true, opacity: .95, depthTest: false }));
ring.rotation.x = Math.PI / 2; ring.renderOrder = 5; scene.add(ring);
const approachRing = new THREE.Mesh(new THREE.TorusGeometry(1, .022, 8, 48), new THREE.MeshBasicMaterial({ color: '#39e09b', transparent: true, opacity: .82, depthTest: false }));
approachRing.rotation.x = Math.PI / 2; approachRing.renderOrder = 5; scene.add(approachRing);

// ---------- target parking bay + cones for Tow mode ----------
const towBay = new THREE.Group(); towBay.visible = false; scene.add(towBay);
const bayFillMat = new THREE.MeshBasicMaterial({ color: '#ff8a3c', transparent: true, opacity: 0.14, depthWrite: false, side: THREE.DoubleSide });
const bayFill = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 6.4), bayFillMat);
bayFill.rotation.x = -Math.PI / 2; bayFill.position.y = 0.03; towBay.add(bayFill);
const bayEdgeMat = new THREE.LineBasicMaterial({ color: '#ff8a3c' });
const bayEdge = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([
  new THREE.Vector3(-1.6, 0.045, -3.2), new THREE.Vector3(1.6, 0.045, -3.2),
  new THREE.Vector3(1.6, 0.045, 3.2), new THREE.Vector3(-1.6, 0.045, 3.2),
]), bayEdgeMat);
towBay.add(bayEdge);
const bayCones = [0, 1, 2, 3].map(() => { const c = pack(cone()), g = new THREE.Group(); c.scale.setScalar(1.25); g.add(c); g.userData.fall = 0; g.visible = false; scene.add(g); return g; }), _fall = new THREE.Vector3();

// the line the trailer's wheels should follow into the bay, as dashes on the mat (Easy, and while the coach drives)
const towPath = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: '#ffb469', transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide })); towPath.visible = false; towPath.frustumCulled = false; scene.add(towPath);
let pathOf = null;
function drawPath(pts) {
  const v = [], w = 0.09; let on = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i], l = Math.hypot(bx - ax, by - ay) || 1; on += l; if (on % 0.9 > 0.55) continue;
    const nx = -(by - ay) / l * w, ny = (bx - ax) / l * w; v.push(ax + nx, 0.02, ay + ny, ax - nx, 0.02, ay - ny, bx + nx, 0.02, by + ny, bx + nx, 0.02, by + ny, ax - nx, 0.02, ay - ny, bx - nx, 0.02, by - ny);
  }
  towPath.geometry.dispose(); towPath.geometry = new THREE.BufferGeometry(); towPath.geometry.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
}

// ---------- pose from the sim ----------
const P = { ball: new THREE.Vector3(), coup: new THREE.Vector3() };
function poseScene(dt, kind) {
  const start = kind === 'guide' && !G.started, tr = S.tr, g = hookGeom(), t = performance.now() / 1000;
  const tk = start ? { ...parked(), v: 0, d: 0 } : S.tk, dyn = { ...vehicleDyn(), lamp: s => lamp(s) };       // the start screen shows the rig hooked up
  const rolling = !hookOn() && S.state !== 'tire';
  if (start) { dyn.brake = dyn.rev = false; } dyn.beacon = rolling && (t % 0.9) < 0.45;
  truck.root.position.set(tk.x, hookOn() ? g.tz : 0, tk.y); truck.root.rotation.set(0, -tk.th, 0);
  tire.update(dt);
  truck.update(dt, { speed: tk.v, steer: tk.d, heading: tk.th, inCab: kind === 'cab', dyn, socketOpen: hookOn() && S.hook.cord });
  driver.update(dt, 'sit', t);
  trailer.root.position.set(tr.x, 0, tr.y); trailer.root.rotation.y = -tr.ph;
  const towOn = S.state === 'tow' && !!S.tow;
  const ends = (hookOn() || towOn) ? { D: tk2tr(LOOP.D, g.tz), P: tk2tr(LOOP.P, g.tz), S: tk2tr(SOCKET, g.tz), S2: tk2tr([SOCKET[0] - 0.12, SOCKET[1], SOCKET[2]], g.tz) } : null;
  const th = towOn ? { ...S.hook, L: 0.13, latched: true, pinned: true, stowed: true, chainD: 'P', chainP: 'D', cord: true } : S.hook;
  const tg = towOn ? { ...g, d: 0.10, foot: 0.22, tz: 0 } : g;
  const was = { ...trailer.M }, snap = !hookOn() || S.hook !== hookShown || skip > 0; if (skip) skip--; hookShown = S.hook;                 // a new hookup starts from rest, without playing the old one backwards
  trailer.update(th, tg, ends, lamp, dt, snap); trailer.tint(guideKey === 'hook:chains' && !snap ? 1 : 0, dt);
  if (!snap) for (const [k, at, s] of [['latch', 0.8, 'latch'], ['pin', 0.16, 'nut'], ['pin', 0.78, 'pin'], ['stow', 0.95, 'clunk'], ['chainD', 0.16, 'chain'], ['chainD', 0.97, 'latch'], ['chainP', 0.16, 'chain'], ['chainP', 0.97, 'latch'], ['cord', 0.95, 'plug']]) if ((was[k] < at) !== (trailer.M[k] < at)) emit('sound', s);
  towBay.visible = towOn; yard.cones.visible = !towOn; if (!towOn) towPath.visible = false;
  bayCones.forEach((g, i) => {
    g.visible = towOn; const c = towOn && S.tow.cones[i]; if (!c) return;
    g.userData.fall = c.hit ? Math.min(1, g.userData.fall + dt * 4) : 0; const f = g.userData.fall;       // a cone you hit is knocked over and pushed aside
    g.position.set(c.x + (c.fall ? c.fall[0] * f * 0.45 : 0), f * 0.14, c.y + (c.fall ? c.fall[1] * f * 0.45 : 0)); g.quaternion.identity(); if (f) g.quaternion.setFromAxisAngle(_fall.set(c.fall[1], 0, -c.fall[0]), f * 1.5);
  });
  if (towOn) {
    const bay = S.tow.bay;
    towBay.position.set(bay.x, 0, bay.y);
    towBay.rotation.y = -bay.ph - Math.PI / 2;
    bayFill.scale.set(bay.w / 3.2, bay.l / 6.4, 1); bayEdge.scale.set(bay.w / 3.2, 1, bay.l / 6.4);
    if (pathOf !== S.tow) { pathOf = S.tow; drawPath(S.tow.path); }
    towPath.visible = (S.easy || S.tow.demo) && !S.tow.done;
    const m = towMetrics();
    bayFillMat.color.set(S.tow.done || m.inside ? '#8fe0b8' : '#ff8a3c');
    bayFillMat.opacity = S.tow.done ? 0.30 : m.inside ? 0.26 : 0.12;
  }
  let sp = spotterPose(), sig = hookOn() || S.state === 'tire' ? 'none' : start ? 'back' : spotterSignal();
  const beside = (x, y, th) => { const c = Math.cos(tk.th), s = Math.sin(tk.th); return { x: tk.x + x * c - y * s, y: tk.y + x * s + y * c, th: tk.th + th }; };   // a place in the parked truck's frame
  if (start) sp = beside(-1.85, -2.75, -0.35); else if (hookOn()) sp = beside(-2.6, 2.3, 0.7 - Math.PI / 2 - 0.9); else if (S.state === 'tire') sp = beside(1.7, -1.9, 2.1);
  spotter.root.position.set(sp.x, 0, sp.y); spotter.root.rotation.y = -sp.th;
  spotter.root.visible = kind !== 'pov' && S.state !== 'tow' && !(hookOn() && !/lights|done/.test(guideKey)) && S.state !== 'tire';   // out of the way of close-ups
  driver.root.visible = kind !== 'cab' && S.state !== 'tire';
  trailer.root.visible = S.state !== 'tire';
  spotter.update(dt, sig, t);
  const b = ballPos(); P.ball.set(b[0], .57, b[1]);
  P.coup.set(tr.x, .69 - g.d, tr.y);
  const od = offset().d, showRing = ['guide', 'top', 'pov'].includes(kind) && G.started && S.state !== 'tire' && S.state !== 'tow' && od < 3.2 && !hookOn() && S.state !== 'crash';
  ring.position.copy(P.coup); ring.visible = showRing;
  approachRing.position.copy(P.coup); approachRing.visible = showRing && S.state === 'run';
  if (approachRing.visible) {
    const frac = clamp((od - PASS) / 2.75, 0, 1);
    const rad = 0.095 + frac * 0.72;
    approachRing.scale.setScalar(rad);
    const locked = od <= PASS;
    approachRing.material.color.set(locked ? '#8fe0b8' : '#ff8a3c');
    approachRing.material.opacity = locked ? 0.96 : 0.45 + (1 - frac) * 0.42;
  }
  const fx = Math.cos(tk.th), fz = Math.sin(tk.th), near = hookOn() || S.state === 'tire';
  if (S.state === 'tire') { const far = camera.position.z > 0.6; yard.aim(dt, far ? 3.7 : 0.1, 0.3, far ? 0.9 : -1, 0, fx, fz, far ? -1 : 1); } else if (near) yard.aim(dt, tr.x, 0.4, tr.y, 0, fx, fz, guideKey === 'hook:stow' && kind === 'guide' ? -1 : 1, kind === 'top');
  else yard.aim(dt, (tk.x * 1.1 + tr.x) / 2.1, 0.4, (tk.y * 1.1 + tr.y) / 2.1, start ? 0.12 : 1, 0, -1, 1, kind === 'top');
}

// where the truck ends up when it is lined up: the frame the guided camera works in
function parked() { const t = S.tr; return S.state === 'tire' ? { x: 0, y: 0, th: 0 } : { x: t.x + TK.ball * Math.cos(t.ph), y: t.y + TK.ball * Math.sin(t.ph), th: t.ph }; }
let guideKey = 'start', hookShown = null, skip = 0, guideJob = null, guideLast = '', want = '';
const HOOK_VIEW = { seated: 'jack', weight: 'jack', liftTest: 'jack', latched: 'latch', pinned: 'pin', stowed: 'stow', chains: 'chains', inspected: 'inspect', cord: 'cord', lights: 'lights' };
function pickGuide() {
  if (!G.started) return 'start';
  const isTire = S.state === 'tire', h = S.hook;
  if (isTire || hookOn()) {
    const job = isTire ? S.tire : h; if (job !== guideJob) { guideJob = job; guideLast = want = ''; }
    if (isTire && HC.tire !== 'close') return 'tire:v-' + HC.tire;
    const next = isTire ? tireNextStep()?.k : STEPS.find(s => !stepDone(s.k))?.k;
    const now = isTire ? tire.playing() : h.lightT >= 0 ? 'lights' : trailer.playing(h) || (h.goal != null || h.then ? h.then === 'stow' ? 'stowed' : h.then ? 'liftTest' : next : '');
    if (now) want = '';
    guideLast = now || want || guideLast || next || 'all';                                             // when a step ends the view stays; it moves when the next one starts
    return isTire ? 'tire:' + guideLast : 'hook:' + (HOOK_VIEW[guideLast] || 'all');
  }
  return 'spot';
}
// the part of the screen the panels leave free
const free = { top: 0, bottom: 0, left: 0, right: 0 };
const area = () => ({ x0: free.left, x1: innerWidth - free.right, y0: free.top, y1: innerHeight - free.bottom });

// ---------- spotter signals: the player's in Spotter mode, an AI spotter in Drive mode ----------
const AI = { sig: 'none', why: '' };
function aiSpotter() {
  const o = offset();
  if (S.state !== 'run' || hookOn()) { AI.sig = 'none'; AI.why = ''; return; }
  if (o.lon < -0.05 && o.d < 1) { AI.sig = 'fwd'; AI.why = 'Past the coupler. Pull ahead a little.'; return; }
  if (o.d <= PASS) {
    const left = Math.max(0, DRV.lockHold - (S.lockHeld || 0));
    AI.sig = 'stop';
    AI.why = left > 0 ? `Over the ball! Hold steady — ${left.toFixed(1)} s to lock on.` : 'Lined up! Ready for hookup.';
    return;
  }
  const latN = o.d > 2.5 ? 0.25 : 0.06;
  if (Math.abs(o.lat) > latN && o.lon > 0.3) { AI.sig = o.lat > 0 ? 'left' : 'right'; AI.why = `Hitch ${o.lat > 0 ? 'left' : 'right'}: ${Math.round(Math.abs(o.lat) * 100)} cm off line.`; return; }
  if (o.d > 2.5) { AI.sig = 'back'; AI.why = `Come back. ${o.d.toFixed(1)} m to go.`; return; }
  AI.sig = o.lon > 0.07 ? 'slow' : 'stop';
  AI.why = o.lon > 0.35 ? `Slow. ${o.lon >= 1 ? `${o.lon.toFixed(1)} m` : `${Math.round(o.lon * 100)} cm`} to go.` : `Easy. ${Math.round(o.lon * 100)} cm. Creep and stop.`;
}
function spotterSignal() {
  if (driveActive()) return AI.sig;
  const g = S.sig;
  return g.stop ? 'stop' : S.src.left === 'hand' ? 'left' : S.src.right === 'hand' ? 'right' : g.slow ? 'slow' : g.back ? 'back' : g.left ? 'left' : g.right ? 'right' : g.fwd ? 'fwd' : (HAND.on && HAND.out?.armed) ? 'ready' : 'none';
}
// ---------- cameras ----------
// glances in the driver's seat, yaw + to the left of straight ahead
// a mirror glance also narrows the view, the way your eyes settle on the mirror
const GLANCE = { both: { yaw: 0, pitch: -.13, fov: 62 }, dash: { yaw: -.42, pitch: -.2, fov: 58 }, left: { yaw: .73, pitch: .02, fov: 30 }, right: { yaw: -1.11, pitch: .01, fov: 30 }, rear: { yaw: -Math.PI, pitch: -.13, fov: 58, at: [-.42, .3, .45] } };
const cab = { yaw: 0, pitch: 0, at: [0, 0, 0], fov: 66 };                      // looking back you turn and lean in between the seats, so the rear window is clear
const _v = new THREE.Vector3(), _qa = new THREE.Quaternion(), _ea = new THREE.Euler(0, 0, 0, 'YXZ');
function cabCamera(dt, mode) {
  const g = GLANCE[mode] || GLANCE.dash, k = 1 - Math.exp(-dt * 7);
  cab.yaw += (g.yaw - cab.yaw) * k; cab.pitch += (g.pitch - cab.pitch) * k; for (let i = 0; i < 3; i++) cab.at[i] += ((g.at?.[i] || 0) - cab.at[i]) * k; cab.fov += (g.fov - cab.fov) * k;
  const o = V3.orbit, my = o.az + 2.2, mp = o.el - .42;                     // mouse drag in the cab looks around
  truck.root.updateMatrixWorld();
  const e = truck.eye;                                                       // truck frame: +x forward, +z right
  _v.set(e.x + HEAD.tz + cab.at[0], e.y + HEAD.ty + cab.at[1], e.z + HEAD.tx + cab.at[2]); truck.root.localToWorld(_v);
  camera.position.copy(_v);
  _ea.set(cab.pitch + mp + HEAD.pitch, -Math.PI / 2 + cab.yaw - my + HEAD.yaw, HEAD.roll, 'YXZ');
  camera.quaternion.copy(truck.root.quaternion).multiply(_qa.setFromEuler(_ea));
  camera.fov = cab.fov; camera.near = .04;
}
const BACKCAM = { x: -1.35, y: 1.3, pitch: -.74, fov: 88 };          // on the tailgate, looking back and down at the ball
function poseBackCam(cam) {
  truck.root.updateMatrixWorld();
  _v.set(BACKCAM.x, BACKCAM.y, 0); truck.root.localToWorld(_v); cam.position.copy(_v);
  _ea.set(BACKCAM.pitch, Math.PI / 2, 0, 'YXZ'); cam.quaternion.copy(truck.root.quaternion).multiply(_qa.setFromEuler(_ea));
}
function chaseCamera() {                                                    // ahead of the truck, looking back over it at the hitch
  const o = V3.orbit, tk = S.tk, a = -tk.th + (o.az + 2.2), el = clamp(o.el + .12, .12, 1.3), r = clamp(o.r * 1.05, 6, 28);
  const c = w3(tk.x - Math.cos(tk.th) * 2.2, tk.y - Math.sin(tk.th) * 2.2, .8);
  camera.position.set(c.x + Math.cos(a) * Math.cos(el) * r, c.y + Math.sin(el) * r, c.z - Math.sin(a) * Math.cos(el) * r);
  camera.lookAt(c); camera.fov = 55; camera.near = .1;
}
// Spotter POV, 3D orbit and the hookup orbits use the old camera maths (camera3d), so drags, zoom and resets behave as before
function legacyCamera(dt) {
  camera3d(dt);
  camera.position.set(V3.eye[0], V3.eye[2], V3.eye[1]); camera.up.set(0, 1, 0);
  camera.lookAt(V3.look[0], V3.look[2], V3.look[1]);
  camera.fov = V3.mode === 'pov' ? (hookOn() ? clamp(64 * HC.zoom, 43, 86) : 62) : 48; camera.near = .05;
}
// top: high oblique view that fits the rig (or the hitch area during hookup) into the free part of the screen
const TOP = { c: new THREE.Vector3(), d: 20, init: false };
function topCamera(dt) {
  let pts;
  if (hookOn()) pts = [[S.tr.x - 0.85, S.tr.y - 0.65], [S.tr.x + 0.45, S.tr.y + 0.65]];
  else pts = [...truckPoly(), ...trailerBox()];
  const tow = S.state === 'tow' && S.tow, side = tow ? tow.bay.x > 0 ? -1 : 1 : 0;            // Tow from above: seen from the lane, across to the bay, so the long way runs along the screen
  if (tow) pts = [...pts, ...tow.cones.map(c => [c.x, c.y])].map(([x, y]) => [y, x]);
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  const m = hookOn() ? .12 : 1.6; x0 -= m; x1 += m; y0 -= m; y1 += m;
  const va = area(), W = innerWidth, H = innerHeight, vf = 42 * Math.PI / 180, hf = 2 * Math.atan(Math.tan(vf / 2) * W / H);
  const dBase = Math.max((x1 - x0) / 2 * W / Math.max(1, va.x1 - va.x0) / Math.tan(hf / 2), (y1 - y0) / 2 * H / Math.max(1, va.y1 - va.y0) / Math.tan(vf / 2) * 1.08);
  const d = hookOn() ? dBase * clamp(HC.zoom, 0.45, 2.2) : dBase;
  const k = TOP.init ? 1 - Math.exp(-dt * 2.5) : 1; TOP.init = true;
  TOP.c.lerp(tow ? w3((y0 + y1) / 2, (x0 + x1) / 2, 0) : w3((x0 + x1) / 2, (y0 + y1) / 2, 0), k); TOP.d = lerp(TOP.d, d, k);
  const el = hookOn() ? 1.48 : tow ? 0.95 : 1.18;                                     // hookup: true close-up top-down (~85°)
  camera.position.set(TOP.c.x + side * Math.cos(el) * TOP.d, TOP.c.y + Math.sin(el) * TOP.d, TOP.c.z + (tow ? 0 : Math.cos(el) * TOP.d));
  camera.up.set(0, 1, 0); camera.lookAt(TOP.c); camera.fov = 42; camera.near = .1;
  return va;
}

// ---------- live mirrors + dash backup screen (port of Slope Walk pov.js MIRRORS) ----------
const vCam = new THREE.PerspectiveCamera(48, 1, .05, 300);
function makeRT(w, h) {
  const rt = new THREE.WebGLRenderTarget(w, h); rt.texture.colorSpace = THREE.SRGBColorSpace;
  rt.texture.wrapS = THREE.RepeatWrapping; rt.texture.repeat.x = -1; rt.texture.offset.x = 1; return rt;   // mirror image
}
const RT = { rear: makeRT(320, 96), left: makeRT(320, 480), right: makeRT(320, 480), back: makeRT(640, 360) };
const MIR = truck.mirrors;
for (const k of ['rear', 'left', 'right', 'back']) { MIR[k].material.map = RT[k].texture; MIR[k].material.color.set('#ffffff'); MIR[k].material.needsUpdate = true; }
for (const [sk, rk] of [['leftSpot', 'left'], ['rightSpot', 'right']]) if (MIR[sk]) { MIR[sk].material.map = RT[rk].texture; MIR[sk].material.color.set('#d8e2e8'); MIR[sk].material.needsUpdate = true; }
// outside the cab the mirrors are not rendered live: show them as plain mirror glass
const idleMirror = new THREE.MeshStandardMaterial({ color: '#a9bccb', roughness: 0.12, metalness: 0.9 });
const liveMirror = {}; for (const k of ['rear', 'left', 'right', 'leftSpot', 'rightSpot']) if (MIR[k]) liveMirror[k] = MIR[k].material;
let mirrorsLive = null;
function setMirrorsLive(on) { if (on === mirrorsLive) return; mirrorsLive = on; for (const k in liveMirror) MIR[k].material = on ? liveMirror[k] : idleMirror; }
const hudC = document.createElement('canvas'); hudC.width = 640; hudC.height = 360; const hud = hudC.getContext('2d');
const hudT = new THREE.CanvasTexture(hudC); hudT.colorSpace = THREE.SRGBColorSpace;
MIR.backHud.material.map = hudT; MIR.backHud.material.needsUpdate = true;
let tick = 0;
// ---------- the tow mirrors, large, over the windshield: both of them, or the one you turned to ----------
const sides = () => ({ both: [-1, 1], left: [-1], right: [1] })[G.drivePerspective] || [];
const mirScene = new THREE.Scene(), mirCam = new THREE.OrthographicCamera(0, 1, 1, 0, -10, 10);
const glassPart = (w, h) => { const rt = makeRT(w, h); const m = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ map: rt.texture })); m.position.z = 1; mirScene.add(m); return { rt, m, aspect: w / h }; };
const panels = {}; for (const s of [-1, 1]) { const c = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: '#0a2127', toneMapped: false })); mirScene.add(c); panels[s] = { flat: glassPart(640, 560), wide: glassPart(640, 256), c }; }
function roundRect(x, y, w, h, r) {                                          // with picture coordinates across the whole rectangle
  const p = new THREE.Shape(); p.moveTo(x + r, y); p.lineTo(x + w - r, y); p.quadraticCurveTo(x + w, y, x + w, y + r); p.lineTo(x + w, y + h - r); p.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  p.lineTo(x + r, y + h); p.quadraticCurveTo(x, y + h, x, y + h - r); p.lineTo(x, y + r); p.quadraticCurveTo(x, y, x + r, y);
  const g = new THREE.ShapeGeometry(p, 8), a = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < a.count; i++) u.setXY(i, (a.getX(i) - x) / w, (a.getY(i) - y) / h); return g;
}
let mirKey = '';
function drawMirrorPanels(w, h) {
  const x0 = free.left + 12, x1 = w - free.right - 12, top = free.top + 6, bot = h - free.bottom - 14, on = sides(), one = on.length === 1, key = [w, h, x0, x1, top, bot, on].join();
  if (key !== mirKey) {
    mirKey = key; const PH = Math.min(bot - top, one ? x1 - x0 : (x1 - x0) * 0.46 / 0.8), PW = one ? PH : PH * 0.8, b = Math.max(5, PH * 0.016), gw = PW - 2 * b, wideH = gw * 256 / 640, flatH = PH - 3 * b - wideH;
    mirCam.right = w; mirCam.top = h; mirCam.updateProjectionMatrix();
    for (const s of on) {
      const P = panels[s], x = one ? (x0 + x1 - PW) / 2 : s < 0 ? x0 : x1 - PW, y = h - top - PH, swap = (m, g) => { m.geometry.dispose(); m.geometry = g; };
      swap(P.c, roundRect(x, y, PW, PH, PH * 0.05)); swap(P.wide.m, roundRect(x + b, y + b, gw, wideH, PH * 0.03)); swap(P.flat.m, roundRect(x + b, y + 2 * b + wideH, gw, flatH, PH * 0.035));
      P.flat.aspect = gw / flatH;
    }
  }
  const watch = S.easy && S.state === 'tow' && !S.tow.done ? S.tow.coach?.more : '';
  showGlass(on, false);
  for (const s of on) panels[s].c.material.color.set(watch === (s < 0 ? 'left' : 'right') ? '#ff8a3c' : '#0a2127');
  renderer.autoClear = false; renderer.clearDepth(); renderer.render(mirScene, mirCam); renderer.autoClear = true;
}
function snap(lx, ly, lz, rx, ry, fov, aspect, rt) {
  vCam.fov = fov; vCam.aspect = aspect; vCam.updateProjectionMatrix();
  _v.set(lx, ly, lz); truck.root.localToWorld(_v); vCam.position.copy(_v);
  _ea.set(rx, ry, 0, 'YXZ'); vCam.quaternion.copy(truck.root.quaternion).multiply(_qa.setFromEuler(_ea)); vCam.updateMatrixWorld();
  renderer.setRenderTarget(rt); renderer.render(scene, vCam);
}
function renderMirrors() {
  tick++;
  const on = sides(), back = G.drivePerspective === 'rear', one = on.length === 1, due = n => tick % n === 0;      // glass that is out of sight is not drawn, and small glass is drawn every other frame
  MIR.rear.visible = MIR.left.visible = MIR.right.visible = MIR.back.visible = MIR.backHud.visible = false;
  if (MIR.leftSpot) MIR.leftSpot.visible = MIR.rightSpot.visible = false;
  scene.background.copy(GLASS_SKY);
  if (!back && due(one ? 8 : 2)) snap(2.86, 2.08, 0, -.06, Math.PI / 2, 40, 320 / 96, RT.rear);
  // tow mirrors look along the truck flank and slightly back toward the trailer + spotter
  for (const s of on) {                                                      // flat glass on top, wide-angle glass below
    const p = panels[s]; snap(2.83, 1.80, s * 1.22, -.1, Math.PI / 2 + s * .15, 31, p.flat.aspect, p.flat.rt);
    if (!p.drawn || (tick & 1) === (s > 0 ? 1 : 0)) p.drawn = true, snap(2.83, 1.64, s * 1.22, -.24, Math.PI / 2 + s * .34, 58, p.wide.aspect, p.wide.rt);
  }
  if (!on.length && !back) for (const [s, k] of [[-1, 'left'], [1, 'right']]) if (!RT[k].drawn || (tick & 1) === (s > 0 ? 1 : 0)) RT[k].drawn = true, snap(2.83, 1.78, s * 1.20, -.08, Math.PI / 2 + s * .12, 50, 2 / 3, RT[k]);
  if (!camDrawn || due(one ? 6 : on.length ? 2 : 1)) {
    camDrawn = true; vCam.fov = BACKCAM.fov; vCam.aspect = 16 / 9; vCam.updateProjectionMatrix(); poseBackCam(vCam); vCam.updateMatrixWorld();
    renderer.setRenderTarget(RT.back); renderer.render(scene, vCam);
    drawGuides(hud, 640, 360, vCam, true); hudT.needsUpdate = true;
  }
  renderer.setRenderTarget(null); scene.background.copy(SKY);
  MIR.rear.visible = MIR.left.visible = MIR.right.visible = MIR.back.visible = MIR.backHud.visible = true;
  if (MIR.leftSpot) MIR.leftSpot.visible = MIR.rightSpot.visible = true;
}
let camDrawn = false; const SKY = scene.background.clone(), GLASS_SKY = scene.fog.color.clone();                 // the picture in the glass is tone-mapped later, the sky behind it is not
// Look back: you cannot see the ball over the tailgate, so the rear camera picture sits under the window
const camPart = (o, z) => { const m = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ toneMapped: false, ...o })); m.position.z = z; mirScene.add(m); return m; };
const camPanel = { c: camPart({ color: '#0a2127' }, 0), pic: camPart({ map: RT.back.texture }, 1), hud: camPart({ map: hudT, transparent: true, depthTest: false }, 2) };
let camKey = '';
function drawCamPanel(w, h) {
  const x0 = free.left + 12, x1 = w - free.right - 12, y = free.bottom + 14, W = Math.min((x1 - x0) * 0.62, (h - free.top - y) * 0.42 * 16 / 9), H = W * 9 / 16, x = (x0 + x1 - W) / 2, key = [w, h, x, y, W].join();
  if (key !== camKey) {
    camKey = key; mirKey = ''; mirCam.right = w; mirCam.top = h; mirCam.updateProjectionMatrix();
    camPanel.c.geometry.dispose(); camPanel.c.geometry = roundRect(x - 5, y - 5, W + 10, H + 10, 14); for (const m of [camPanel.pic, camPanel.hud]) { m.geometry.dispose(); m.geometry = roundRect(x, y, W, H, 10); }
  }
  showGlass([], true); renderer.autoClear = false; renderer.clearDepth(); renderer.render(mirScene, mirCam); renderer.autoClear = true;
}
function showGlass(on, cam) { for (const s of [-1, 1]) { const P = panels[s]; P.c.visible = P.flat.m.visible = P.wide.m.visible = on.includes(s); } for (const k in camPanel) camPanel[k].visible = cam; }
// predicted ball path (same model as the sim)
function pathPoints(n = 40, ds = .085) {
  const t = { ...S.tk }, out = [];
  for (let i = 0; i <= n; i++) {
    const b = ballPos(t), ux = Math.cos(t.th), uy = Math.sin(t.th), w = .39;
    out.push([[b[0] + uy * w, b[1] - ux * w], [b[0] - uy * w, b[1] + ux * w], b]);
    t.x -= ux * ds; t.y -= uy * ds; t.th -= ds * Math.tan(t.d) / TK.L;
  }
  return out;
}
function project(cam, x, y, z, w, h, mirror) {          // three point to canvas pixels
  _v.set(x, y, z).project(cam); if (_v.z > 1 || _v.z < -1) return null;
  const u = mirror ? 1 - (_v.x * .5 + .5) : _v.x * .5 + .5;
  return [u * w, (1 - (_v.y * .5 + .5)) * h];
}
function drawGuides(g, w, h, cam, mirror, clear = true) {
  if (clear) g.clearRect(0, 0, w, h);
  cam.updateMatrixWorld(); const pts = pathPoints(), s = w / 640;
  const line = (a, b, c, lw) => { if (!a || !b) return; g.strokeStyle = c; g.lineWidth = lw * s; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); };
  const pr = (p, z) => project(cam, p[0], z, p[1], w, h, mirror);
  g.lineCap = 'round';
  for (let i = 1; i < pts.length; i++) { const c = i < 9 ? '#ff646c' : i < 22 ? '#ffce58' : '#6de0a7'; for (const k of [0, 1]) line(pr(pts[i - 1][k], .03), pr(pts[i][k], .03), c, 3.5); }
  for (const [i, c] of [[8, '#ff646c'], [21, '#ffce58'], [40, '#6de0a7']]) line(pr(pts[i][0], .03), pr(pts[i][1], .03), c, 2.5);
  g.setLineDash([6 * s, 7 * s]); for (let i = 1; i < pts.length; i++) line(pr(pts[i - 1][2], .66), pr(pts[i][2], .66), 'rgba(255,255,255,.7)', 2); g.setLineDash([]);
  const cp = project(cam, P.coup.x, P.coup.y, P.coup.z, w, h, mirror);
  const o = offset();
  if (cp && S.state === 'run') {
    const locked = o.d <= PASS;
    const baseR = 11 * s;
    // Inner coupler socket target ring
    g.strokeStyle = locked ? '#46f5a8' : '#5ef0e6';
    g.lineWidth = (locked ? 3.5 : 2.5) * s;
    g.beginPath(); g.arc(cp[0], cp[1], baseR, 0, Math.PI * 2); g.stroke();
    // Large shrinking green approach circle as the ball closes in
    if (o.d < 3.2) {
      const frac = clamp((o.d - PASS) / 2.75, 0, 1);
      const outerR = baseR + frac * 76 * s;
      g.strokeStyle = locked ? 'rgba(70,245,168,0.95)' : `rgba(57,224,155,${(0.38 + (1 - frac) * 0.55).toFixed(2)})`;
      g.lineWidth = (locked ? 4.5 : 3.2) * s;
      g.beginPath(); g.arc(cp[0], cp[1], outerR, 0, Math.PI * 2); g.stroke();
      if (!locked && frac > 0.08) {
        g.fillStyle = `rgba(57,224,155,${(0.05 + (1 - frac) * 0.08).toFixed(2)})`;
        g.beginPath(); g.arc(cp[0], cp[1], outerR, 0, Math.PI * 2); g.fill();
      }
    }
    // 3-second radial dwell progress ring when held over the ball
    const pct = clamp((S.lockHeld || 0) / DRV.lockHold, 0, 1);
    if (pct > 0.01) {
      g.strokeStyle = '#46f5a8';
      g.lineWidth = 6 * s;
      g.beginPath();
      g.arc(cp[0], cp[1], baseR + 10 * s, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
      g.stroke();
      const rem = Math.max(0, DRV.lockHold - (S.lockHeld || 0));
      const lbl = rem > 0 ? `HOLD ${rem.toFixed(1)} s` : 'LOCKED!';
      g.font = `800 ${13 * s}px system-ui`; g.textAlign = 'center';
      const tw = g.measureText(lbl).width + 18 * s;
      g.fillStyle = 'rgba(11,15,20,.88)';
      g.beginPath(); g.roundRect(cp[0] - tw / 2, cp[1] + baseR + 18 * s, tw, 24 * s, 6 * s); g.fill();
      g.fillStyle = '#46f5a8'; g.fillText(lbl, cp[0], cp[1] + baseR + 34 * s);
    }
  }
  if (!clear) return;                                                      // full screen: the deck already shows these numbers
  if (S.state === 'tow' && S.tow) {
    const gDeg = Math.round(S.tow.gamma * 180 / Math.PI);
    const col = S.tow.jackknife ? '#ff5446' : S.tow.warn ? '#f4b63a' : '#46f5a8';
    g.fillStyle = 'rgba(7,12,18,.78)'; g.fillRect(0, 0, w, 30 * s);
    g.fillStyle = col; g.beginPath(); g.arc(16 * s, 15 * s, 5 * s, 0, 7); g.fill();
    g.font = `700 ${14 * s}px system-ui`; g.fillStyle = '#eef5f8'; g.textAlign = 'left'; g.fillText('REAR CAMERA · HITCH', 28 * s, 20 * s);
    g.textAlign = 'right'; g.fillStyle = col; g.fillText(`TRAILER ${Math.abs(gDeg)}°`, w - 12 * s, 20 * s);
    // live top-down articulation mini-arc at bottom center
    const ax = w / 2, ay = h - 18 * s, ar = 42 * s;
    g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = 4 * s;
    g.beginPath(); g.arc(ax, ay, ar, Math.PI, 0, false); g.stroke();
    g.strokeStyle = col; g.lineWidth = 6 * s;
    g.beginPath(); g.arc(ax, ay, ar, -Math.PI / 2, -Math.PI / 2 + clamp(S.tow.gamma, -1.2, 1.2) * 1.1, S.tow.gamma < 0); g.stroke();
    return;
  }
  g.fillStyle = 'rgba(7,12,18,.74)'; g.fillRect(0, 0, w, 30 * s);
  g.fillStyle = '#ff5a3a'; g.beginPath(); g.arc(16 * s, 15 * s, 5 * s, 0, 7); g.fill();
  g.font = `700 ${14 * s}px system-ui`; g.fillStyle = '#eef5f8'; g.textAlign = 'left'; g.fillText('REAR CAMERA · HITCH VIEW', 28 * s, 20 * s);
  g.textAlign = 'right'; g.fillStyle = o.d < .06 ? '#6de0a7' : '#ffd27a';
  g.fillText(o.d >= 1 ? `${o.d.toFixed(1)} m` : `${Math.round(o.d * 100)} cm`, w - 12 * s, 20 * s);
}

// ---------- main render ----------
let kind = 'top';
// sharp on a good graphics card; steps the resolution down if frames keep taking too long
const pace = { at: 0, sum: 0, n: 0, slow: 0 };
function keepPace() {
  const now = performance.now(), d = now - pace.at; pace.at = now; if (document.hidden) return;
  if (d > 400) { if (++pace.slow >= 8) { pace.slow = 0; easeOff(); } return; }                    // one long gap is a pause, eight in a row is a slow machine
  pace.slow = 0; pace.sum += d; if (++pace.n < 90) return;
  const avg = pace.sum / pace.n; pace.sum = pace.n = 0;
  if (avg > 27) easeOff(); else if (avg < 20 && !pace.eased) smoothGlass(4);
}
const smoothGlass = n => { for (const s of [-1, 1]) for (const g of [panels[s].flat, panels[s].wide]) if (g.rt.samples !== n) { g.rt.dispose(); g.rt.samples = n; } };      // edge smoothing in the large mirrors: only once the machine has shown it is quick
function easeOff() {
  pace.eased = true; smoothGlass(0);
  const r = renderer.getPixelRatio(); if (r > 0.75) renderer.setPixelRatio(r > 1 ? 1 : 0.75);
}
function viewKind() {
  if (S.state === 'tire' || !G.started) return 'guide';
  if (driveActive()) { const p = G.drivePerspective; return ['both', 'dash', 'left', 'right', 'rear'].includes(p) ? 'cab' : p === 'full' ? 'full' : p === 'above' ? 'top' : 'chase'; }
  if (hookOn()) return HC.angle === 'top' ? 'top' : HC.angle === 'pov' ? 'pov' : HC.angle === 'close' ? 'guide' : 'hookorbit';
  return V3.mode === 'top' ? 'top' : V3.mode === 'pov' ? 'pov' : 'guide';
}
function render(dt) {
  keepPace();
  const w = innerWidth, h = innerHeight, pr = renderer.getPixelRatio();
  if (canvas.width !== Math.floor(w * pr) || canvas.height !== Math.floor(h * pr)) renderer.setSize(w, h, false);
  camera.aspect = w / h;
  headStep(dt); aiSpotter();
  const k0 = viewKind(); if (k0 !== kind || hookOn() !== TOP.hook) { TOP.init = false; TOP.hook = hookOn(); } kind = k0;   // snap the top camera when the view changes
  if (kind === 'guide' || hookOn()) guideKey = pickGuide();
  poseScene(dt, kind); renderer.shadowMap.needsUpdate = true;
  const fp = [];
  let centreX = (free.left + w - free.right) / 2, centreY = (free.top + h - free.bottom) / 2;
  setMirrorsLive(kind === 'cab');
  if (kind === 'cab') { cabCamera(dt, G.drivePerspective); renderMirrors(); centreX = (w - free.right) / 2; }
  else {
    MIR.back.visible = MIR.backHud.visible = false;
    if (kind === 'guide') {
      const f = parked(), fw = w - free.left - free.right, fh = Math.max(200, h - free.top - free.bottom);
      const fit = clamp(Math.max(1.3 / (fw / fh), 1) * h / fh * 0.86, 0.95, 2.6);                              // keep the subject inside the free area
      guideCamera(camera, dt, guideKey, { x: f.x, z: f.y, th: f.th }, G.started && !hookOn() && S.state !== 'tire' ? clamp(offset().lon, 0, 12) : 0, fit);
    }
    else if (kind === 'chase') { chaseCamera(); centreX = (w - free.right) / 2; }
    else if (kind === 'full') { poseBackCam(camera); camera.fov = BACKCAM.fov; camera.near = .05; centreY = h / 2 + (free.right ? 0 : 60); centreX = (w - free.right) / 2; }
    else if (kind === 'top') { const va = topCamera(dt); centreX = (va.x0 + va.x1) / 2; centreY = (va.y0 + va.y1) / 2; }
    else legacyCamera(dt);
  }
  // first-person hands (spotter mode only — removed in hookup for a clean unobstructed view)
  if (kind === 'pov' && !hookOn()) {
    const yaw = Math.atan2(V3.look[1] - V3.eye[1], V3.look[0] - V3.eye[0]);
    const hf = 2 * Math.atan(Math.tan(camera.fov * Math.PI / 360) * w / h);
    const shift = Math.atan((centreX - w / 2) / (w / 2) * Math.tan(hf / 2));       // arms sit in the free part of the screen, not under the side panel
    const base = poseM({ x: V3.eye[0], y: V3.eye[1], th: yaw + shift });
    armLimbs(base, 'R', ARMS.R, fp); armLimbs(base, 'L', ARMS.L, fp);
  }
  drawLimbs(fp.filter(L => L.col !== GLOVE_COL)); poseGloves(fp.filter(L => L.col === GLOVE_COL));
  if (WORLD.debugCam) {                                                       // fixed camera for tools/look.mjs screenshots
    const d = WORLD.debugCam; camera.position.set(...d.eye); camera.up.set(0, 1, 0); camera.lookAt(...d.look); camera.fov = 40; centreX = w / 2; centreY = null;
  }
  camera.updateProjectionMatrix();
  const e = camera.projectionMatrix.elements;
  e[8] = -(centreX / w * 2 - 1); if (centreY != null) e[9] = centreY / h * 2 - 1;
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  renderer.render(scene, camera);
  if (kind === 'cab' && sides().length) drawMirrorPanels(w, h); else if (kind === 'cab' && G.drivePerspective === 'rear') drawCamPanel(w, h);
}
// 2D overlay on the classic canvas (cx in CSS pixels)
let showAI = true;
function overlay(g, W, H) {
  g.clearRect(0, 0, W, H);
  if (kind === 'full') { drawGuides(g, W, H, camera, true, false); return; }   // the 3D canvas is mirrored by CSS, like a real backup camera
  if (['top', 'guide', 'pov'].includes(kind) && G.started && ['run', 'parked'].includes(S.state)) {
    if (S.guide && S.state === 'run') {                                     // ball path
      const pts = pathPoints(30, .1); g.setLineDash([8, 7]); g.strokeStyle = 'rgba(255,164,92,.95)'; g.lineWidth = 2.5; g.beginPath(); let pen = false;
      for (const p of pts) { const q = project(camera, p[2][0], .6, p[2][1], W, H, false); if (!q) { pen = false; continue; } pen ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); pen = true; }
      g.stroke(); g.setLineDash([]);
    }
    const o = offset();
    if (o.d > .6) { const p = project(camera, P.ball.x, P.ball.y, P.ball.z, W, H, false);
      if (p) { g.font = '700 14px system-ui'; g.textAlign = 'center'; g.lineWidth = 4; g.strokeStyle = 'rgba(0,0,0,.55)'; g.fillStyle = '#fff'; const t = `${o.d.toFixed(1)} m`; g.strokeText(t, p[0], p[1] - 22); g.fillText(t, p[0], p[1] - 22); } }
  }
  if (HEAD.on && kind === 'cab') {
    const ok = performance.now() - (HEAD.seen || 0) < 800;
    g.font = '600 11px system-ui'; g.textAlign = 'right'; g.fillStyle = ok ? 'rgba(110,224,167,.9)' : 'rgba(255,176,168,.9)';
    g.fillText(ok ? '● head tracking' : '● head lost: look at the screen', W - 18, free.top + 22);
  }
}
// screen position of a hookup hotspot (CSS pixels) for the click targets
function hotspotScreen(s) {
  const p = s.p, q = project(camera, p[0], p[2], p[1], innerWidth, innerHeight, false);
  return q ? [q[0], q[1], 1] : null;
}

export const WORLD = { ready: true, debugCam: null, render, overlay, hotspotScreen, AI, scene, camera, renderer, truck, spotter,
  tire, trailer, free,
  /** Point the guided camera at a step before it plays. */
  focus(k) { want = k; guideKey = pickGuide(); }, arrived: () => kind !== 'guide' || HC.mine || guideLeft() < 0.1,
  /** Finish the move that is playing. */
  skipMoves() { skip = 4; tire.skip(); }, get kind() { return kind; }, get guideKey() { return guideKey; }, get cue() { return showAI && S.state === 'run' ? AI : null; }, toggleAI() { showAI = !showAI; return showAI; },
  /** world point (y up) to CSS pixels, or null when behind the camera */
  screen: (x, y, z) => project(camera, x, y, z, innerWidth, innerHeight, false) };
