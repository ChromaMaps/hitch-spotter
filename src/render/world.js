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
import { makeProps } from './art/props.js';
import { PAL } from './art/kit.js';
import { S } from '../sim/state.js';
import { DRV, PASS, TK, LOOP, SOCKET } from '../sim/constants.js';
import { towMetrics } from '../sim/tow.js';
import { STAR_ORDER } from '../sim/tire.js';
import { ballPos, offset, spotterPose, truckPoly, trailerBox, tk2tr } from '../sim/geometry.js';
import { hookOn, hookGeom, lampOn } from '../sim/hookup.js';
import { vehicleDyn } from './models.js';
import { V3, AF, poseM, camera3d, view3Centre } from './legacy3d.js';
import { HC } from './views.js';
import { ARMS } from './arms.js';
import { viewArea } from './top2d.js';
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
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
const scene = new THREE.Scene();
const SKY = new THREE.Color('#b8d6ea');
scene.background = SKY; scene.fog = new THREE.Fog(SKY, 45, 140);
scene.add(new THREE.HemisphereLight('#e6f2ff', '#5a6b3c', 0.9));
{ const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.35; }
const sun = new THREE.DirectionalLight('#fff1dc', 2.4);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 70 });
scene.add(sun, sun.target);
const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 400);

// ---------- ground and props ----------
function noiseTex(base, vary, n = 256, speck = 0) {
  const c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'), col = new THREE.Color(base);
  const img = g.createImageData(n, n);
  for (let i = 0; i < n * n; i++) {
    let f = 1 + (Math.random() - .5) * vary; if (speck && Math.random() < speck) f *= Math.random() < .5 ? .72 : 1.22;
    img.data[i * 4] = clamp(col.r * 255 * f, 0, 255); img.data[i * 4 + 1] = clamp(col.g * 255 * f, 0, 255); img.data[i * 4 + 2] = clamp(col.b * 255 * f, 0, 255); img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const grassT = noiseTex('#8cb565', .16, 256, .05); grassT.repeat.set(60, 60);
const gravelT = noiseTex('#b5ad9c', .24, 256, .12); gravelT.repeat.set(14.5 / 2, 25 / 2);
const grass = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), new THREE.MeshLambertMaterial({ map: grassT }));
grass.rotation.x = -Math.PI / 2; grass.receiveShadow = true; scene.add(grass);
const pad = new THREE.Mesh(new THREE.PlaneGeometry(14.5, 25), new THREE.MeshLambertMaterial({ map: gravelT }));
pad.rotation.x = -Math.PI / 2; pad.position.set(0, 0.012, -15.25 + 12.5); pad.receiveShadow = true; scene.add(pad);
const lineM = new THREE.MeshLambertMaterial({ color: '#f2d45c' });
for (const x of [-4.2, 4.2]) { const l = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 8.4), lineM); l.rotation.x = -Math.PI / 2; l.position.set(x, 0.02, 3.2); l.receiveShadow = true; scene.add(l); }
scene.add(makeProps());

// ---------- truck, trailer, people (src/render/art) ----------
const truck = makeTruck();
scene.add(truck.root);
const driver = makeWorker({ hat: '#f4f6f7', vest: PAL.vestLime, seated: true });
driver.root.position.set(truck.seatHip.x, truck.seatHip.y - driver.seatedHipY, truck.seatHip.z); truck.root.add(driver.root);
const spotter = makeWorker({ hat: PAL.yellow });
scene.add(spotter.root);
const trailer = makeTrailer();
scene.add(trailer.root);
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
const bayFillMat = new THREE.MeshBasicMaterial({ color: '#39c6a5', transparent: true, opacity: 0.14, depthWrite: false, side: THREE.DoubleSide });
const bayFill = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 6.4), bayFillMat);
bayFill.rotation.x = -Math.PI / 2; bayFill.position.y = 0.03; towBay.add(bayFill);
const bayEdgeMat = new THREE.LineBasicMaterial({ color: '#46f5a8' });
const bayEdge = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([
  new THREE.Vector3(-1.6, 0.045, -3.2), new THREE.Vector3(1.6, 0.045, -3.2),
  new THREE.Vector3(1.6, 0.045, 3.2), new THREE.Vector3(-1.6, 0.045, 3.2),
]), bayEdgeMat);
towBay.add(bayEdge);
const coneMat = new THREE.MeshStandardMaterial({ color: '#ff6a1a', roughness: 0.6 });
const coneBandMat = new THREE.MeshStandardMaterial({ color: '#f4f6f7', roughness: 0.4 });
for (const [cx, cz] of [[-1.6, -3.2], [1.6, -3.2], [-1.6, 3.2], [1.6, 3.2]]) {
  const cg = new THREE.Group(); cg.position.set(cx, 0, cz);
  const body = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.52, 12), coneMat); body.position.y = 0.26; body.castShadow = true; cg.add(body);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.105, 0.1, 12), coneBandMat); band.position.y = 0.30; cg.add(band);
  towBay.add(cg);
}
const tireRig = new THREE.Group(); tireRig.visible = false; scene.add(tireRig);
// orange wheel chock at the opposite front-right tire (x=3.70, z=+0.89)
const chockMat = new THREE.MeshStandardMaterial({ color: '#ff6a1a', roughness: 0.72 });
const chockG = new THREE.Group(); chockG.visible = false; tireRig.add(chockG);
for (const dx of [-0.46, 0.46]) {
  const c = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.26), chockMat);
  c.position.set(3.70 + dx, 0.07, 0.89); c.castShadow = true; chockG.add(c);
}
// rolling red floor jack beside driver-side rear frame rail
const jackMat = new THREE.MeshStandardMaterial({ color: '#c8352a', roughness: 0.45, metal: 0.35 });
const steelMat = new THREE.MeshStandardMaterial({ color: '#8f9aa3', roughness: 0.35, metal: 0.75 });
const floorJack = new THREE.Group(); floorJack.position.set(0.32, 0, -0.82); tireRig.add(floorJack);
const jackBase = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.08, 0.56), jackMat);
jackBase.position.set(0, 0.06, -0.18); jackBase.castShadow = true; floorJack.add(jackBase);
const jackArm = new THREE.Group(); jackArm.position.set(0, 0.10, 0.02); floorJack.add(jackArm);
const jackBeam = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.045, 0.34), jackMat);
jackBeam.position.set(0, 0, -0.12); jackBeam.castShadow = true; jackArm.add(jackBeam);
const jackPad = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 16), steelMat);
jackPad.position.set(0, 0.03, -0.02); jackPad.castShadow = true; jackArm.add(jackPad);
const jackHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.92, 12), steelMat);
jackHandle.position.set(0, 0.44, -0.42); jackHandle.rotation.x = -0.32; jackHandle.castShadow = true; floorJack.add(jackHandle);
// 6 interactive hub lug nuts (color shows star-pattern torque progress)
const lugGroup = new THREE.Group(); tireRig.add(lugGroup);
const lugMeshes = [];
const lugGeo = new THREE.CylinderGeometry(0.019, 0.019, 0.038, 6); lugGeo.rotateX(Math.PI / 2);
for (let i = 0; i < 6; i++) {
  const a = i / 6 * Math.PI * 2;
  const m = new THREE.Mesh(lugGeo, new THREE.MeshStandardMaterial({ color: '#cbd2d9', roughness: 0.3, metal: 0.8 }));
  m.position.set(Math.cos(a) * 0.105, Math.sin(a) * 0.105, 0);
  lugGroup.add(m); lugMeshes.push(m);
}
// flat tire resting on ground once swapped
const flatTire = new THREE.Group(); flatTire.visible = false; tireRig.add(flatTire);
const flatMesh = new THREE.Mesh(new THREE.TorusGeometry(0.30, 0.12, 12, 24), new THREE.MeshStandardMaterial({ color: '#262a2e', roughness: 0.92 }));
flatMesh.rotation.x = Math.PI / 2; flatMesh.position.set(-0.78, 0.12, -1.65); flatMesh.castShadow = true; flatTire.add(flatMesh);
const flatRim = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.18, 16), steelMat);
flatRim.position.set(-0.78, 0.12, -1.65); flatTire.add(flatRim);

// ---------- pose from the sim ----------
const P = { ball: new THREE.Vector3(), coup: new THREE.Vector3() };
function poseScene(dt, kind) {
  const tk = S.tk, tr = S.tr, g = hookGeom(), t = performance.now() / 1000, dyn = { ...vehicleDyn(), lamp: s => lamp(s) };
  const tireOn = S.state === 'tire' && !!S.tire;
  const liftY = tireOn ? S.tire.lift * 0.11 : 0;
  truck.root.position.set(tk.x, hookOn() ? g.tz : liftY, tk.y); truck.root.rotation.y = -tk.th;
  tireRig.visible = tireOn;
  if (tireOn) {
    chockG.visible = S.tire.chocked;
    jackArm.position.y = 0.10 + liftY;
    jackHandle.rotation.x = -0.32 + Math.sin(t * (S.tire.pumping ? 10 : 0)) * 0.18;
    lugGroup.position.set(0, 0.42 + liftY, -1.045);
    lugGroup.visible = !S.tire.lugsOff || S.tire.lugsOn;
    const nextIdx = S.tire.lowered && !S.tire.done ? STAR_ORDER[S.tire.torqued.length] : -1;
    lugMeshes.forEach((m, i) => {
      const done = S.tire.torqued.includes(i);
      m.material.color.set(done ? '#46f5a8' : i === nextIdx ? '#ff8a2b' : S.tire.broken ? '#ffd27a' : '#cbd2d9');
    });
    flatTire.visible = S.tire.swapped;
  }
  truck.update(dt, { speed: tk.v, steer: tk.d, heading: tk.th, inCab: kind === 'cab', dyn, socketOpen: hookOn() && S.hook.cord });
  driver.update(dt, 'sit', t);
  trailer.root.position.set(tr.x, 0, tr.y); trailer.root.rotation.y = -tr.ph;
  const towOn = S.state === 'tow' && !!S.tow;
  const ends = (hookOn() || towOn) ? { D: tk2tr(LOOP.D, g.tz), P: tk2tr(LOOP.P, g.tz), S: tk2tr(SOCKET, g.tz), S2: tk2tr([SOCKET[0] - 0.12, SOCKET[1], SOCKET[2]], g.tz) } : null;
  const th = towOn ? { ...S.hook, L: 0.13, latched: true, pinned: true, stowed: true, chainD: 'P', chainP: 'D', cord: true } : S.hook;
  const tg = towOn ? { ...g, d: 0.10, foot: 0.22, tz: 0 } : g;
  trailer.update(th, tg, ends, lamp, dt);
  towBay.visible = towOn;
  if (towOn) {
    const bay = S.tow.bay;
    towBay.position.set(bay.x, 0, bay.y);
    towBay.rotation.y = -bay.ph - Math.PI / 2;
    bayFill.scale.set(bay.w / 3.2, bay.l / 6.4, 1);
    const m = towMetrics();
    bayFillMat.color.set(S.tow.done ? '#46f5a8' : m.inside ? '#6de0a7' : '#39c6a5');
    bayFillMat.opacity = S.tow.done ? 0.30 : m.inside ? 0.26 : 0.12;
  }
  const sp = spotterPose();
  spotter.root.position.set(sp.x, 0, sp.y); spotter.root.rotation.y = -sp.th;
  spotter.root.visible = kind !== 'pov' && kind !== 'hookorbit' && S.state !== 'tow' && S.state !== 'tire';   // during hookup/tire/tow hide spotter
  trailer.root.visible = S.state !== 'tire';
  spotter.update(dt, hookOn() ? 'none' : spotterSignal(), t);
  const b = ballPos(); P.ball.set(b[0], .57, b[1]);
  P.coup.set(tr.x, .69 - g.d, tr.y);
  const od = offset().d, showRing = ['orbit', 'top', 'pov'].includes(kind) && od < 3.2 && !hookOn() && S.state !== 'crash';
  ring.position.copy(P.coup); ring.visible = showRing;
  approachRing.position.copy(P.coup); approachRing.visible = showRing && S.state === 'run';
  if (approachRing.visible) {
    const frac = clamp((od - PASS) / 2.75, 0, 1);
    const rad = 0.095 + frac * 0.72;
    approachRing.scale.setScalar(rad);
    const locked = od <= PASS;
    approachRing.material.color.set(locked ? '#46f5a8' : '#39c6a5');
    approachRing.material.opacity = locked ? 0.96 : 0.45 + (1 - frac) * 0.42;
  }
  sun.target.position.set(tr.x, 0, tr.y); sun.position.set(tr.x - 14, 22, tr.y - 9);
}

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
  AI.why = o.lon > 0.35 ? `Slow. ${Math.round(o.lon * 100)} cm to go.` : `Easy. ${Math.round(o.lon * 100)} cm. Creep and stop.`;
}
function spotterSignal() {
  if (driveActive()) return AI.sig;
  const g = S.sig;
  return g.stop ? 'stop' : g.slow ? 'slow' : g.back ? 'back' : g.left ? 'left' : g.right ? 'right' : g.fwd ? 'fwd' : (HAND.on && HAND.out?.armed) ? 'ready' : 'none';
}
// ---------- cameras ----------
// glances in the driver's seat, yaw + to the left of straight ahead
// a mirror glance also narrows the view, the way your eyes settle on the mirror
const GLANCE = { dash: { yaw: -.42, pitch: -.2, fov: 58 }, left: { yaw: .73, pitch: .02, fov: 30 }, right: { yaw: -1.11, pitch: .01, fov: 30 }, rear: { yaw: -2.62, pitch: -.16, fov: 66 } };
const cab = { yaw: 0, pitch: 0, lean: 0, fov: 66 };
const _v = new THREE.Vector3(), _qa = new THREE.Quaternion(), _ea = new THREE.Euler(0, 0, 0, 'YXZ');
function cabCamera(dt, mode) {
  const g = GLANCE[mode] || GLANCE.dash, k = 1 - Math.exp(-dt * 7);
  cab.yaw += (g.yaw - cab.yaw) * k; cab.pitch += (g.pitch - cab.pitch) * k; cab.lean += ((mode === 'rear' ? .26 : 0) - cab.lean) * k; cab.fov += (g.fov - cab.fov) * k;
  const o = V3.orbit, my = o.az + 2.2, mp = o.el - .42;                     // mouse drag in the cab looks around
  truck.root.updateMatrixWorld();
  const e = truck.eye;                                                       // truck frame: +x forward, +z right
  _v.set(e.x + HEAD.tz, e.y + HEAD.ty + (mode === 'rear' ? .07 : 0), e.z + HEAD.tx + cab.lean); truck.root.localToWorld(_v);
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
  const o = V3.orbit, tk = S.tk, a = -tk.th + (o.az + 2.2), el = clamp(o.el + .12, .12, 1.3), r = clamp(o.r * .9, 6, 24);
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
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  const m = hookOn() ? .12 : 1.6; x0 -= m; x1 += m; y0 -= m; y1 += m;
  const va = viewArea(), W = innerWidth, H = innerHeight, vf = 42 * Math.PI / 180, hf = 2 * Math.atan(Math.tan(vf / 2) * W / H);
  const dBase = Math.max((x1 - x0) / 2 * W / Math.max(1, va.x1 - va.x0) / Math.tan(hf / 2), (y1 - y0) / 2 * H / Math.max(1, va.y1 - va.y0) / Math.tan(vf / 2) * 1.08);
  const d = hookOn() ? dBase * clamp(HC.zoom, 0.45, 2.2) : dBase;
  const k = TOP.init ? 1 - Math.exp(-dt * 2.5) : 1; TOP.init = true;
  TOP.c.lerp(w3((x0 + x1) / 2, (y0 + y1) / 2, 0), k); TOP.d = lerp(TOP.d, d, k);
  const el = hookOn() ? 1.48 : 1.18;                                     // hookup: true close-up top-down (~85°)
  camera.position.set(TOP.c.x, TOP.c.y + Math.sin(el) * TOP.d, TOP.c.z + Math.cos(el) * TOP.d);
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
function snap(lx, ly, lz, rx, ry, fov, aspect, rt) {
  vCam.fov = fov; vCam.aspect = aspect; vCam.updateProjectionMatrix();
  _v.set(lx, ly, lz); truck.root.localToWorld(_v); vCam.position.copy(_v);
  _ea.set(rx, ry, 0, 'YXZ'); vCam.quaternion.copy(truck.root.quaternion).multiply(_qa.setFromEuler(_ea)); vCam.updateMatrixWorld();
  renderer.setRenderTarget(rt); renderer.render(scene, vCam);
}
function renderMirrors() {
  tick++;
  MIR.rear.visible = MIR.left.visible = MIR.right.visible = MIR.back.visible = MIR.backHud.visible = false;
  if (MIR.leftSpot) MIR.leftSpot.visible = MIR.rightSpot.visible = false;
  if (tick & 1) snap(2.86, 2.08, 0, -.06, Math.PI / 2, 40, 320 / 96, RT.rear);
  // tow mirrors look along the truck flank and slightly back toward the trailer + spotter
  snap(2.83, 1.78, -1.20, -.08, Math.PI / 2 - .12, 50, 2 / 3, RT.left);
  snap(2.83, 1.78, 1.20, -.08, Math.PI / 2 + .12, 50, 2 / 3, RT.right);
  vCam.fov = BACKCAM.fov; vCam.aspect = 16 / 9; vCam.updateProjectionMatrix(); poseBackCam(vCam); vCam.updateMatrixWorld();
  renderer.setRenderTarget(RT.back); renderer.render(scene, vCam);
  drawGuides(hud, 640, 360, vCam, true); hudT.needsUpdate = true;
  renderer.setRenderTarget(null);
  MIR.rear.visible = MIR.left.visible = MIR.right.visible = MIR.back.visible = MIR.backHud.visible = true;
  if (MIR.leftSpot) MIR.leftSpot.visible = MIR.rightSpot.visible = true;
}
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
  if (S.state === 'tow' && S.tow) {
    const gDeg = Math.round(S.tow.gamma * 180 / Math.PI);
    const col = S.tow.jackknife ? '#ff5446' : S.tow.warn ? '#f4b63a' : '#46f5a8';
    g.fillStyle = 'rgba(7,12,18,.78)'; g.fillRect(0, 0, w, 30 * s);
    g.fillStyle = col; g.beginPath(); g.arc(16 * s, 15 * s, 5 * s, 0, 7); g.fill();
    g.font = `700 ${14 * s}px system-ui`; g.fillStyle = '#eef5f8'; g.textAlign = 'left'; g.fillText('TOW MODE · TRAILER HITCH', 28 * s, 20 * s);
    g.textAlign = 'right'; g.fillStyle = col; g.fillText(`γ ${Math.abs(gDeg)}° ${Math.abs(gDeg) < 2 ? '' : gDeg > 0 ? 'R' : 'L'}`, w - 12 * s, 20 * s);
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
function viewKind() {
  if (S.state === 'tire') return 'tire';
  if (driveActive()) { const p = G.drivePerspective; return ['dash', 'left', 'right', 'rear'].includes(p) ? 'cab' : p === 'full' ? 'full' : 'chase'; }
  if (hookOn()) return HC.angle === 'top' ? 'top' : HC.angle === 'pov' ? 'pov' : 'hookorbit';
  return V3.mode === 'top' ? 'top' : V3.mode === 'pov' ? 'pov' : 'orbit';
}
function render(dt) {
  const w = innerWidth, h = innerHeight, pr = renderer.getPixelRatio();
  if (canvas.width !== Math.round(w * pr) || canvas.height !== Math.round(h * pr)) renderer.setSize(w, h, false);
  camera.aspect = w / h;
  headStep(dt); aiSpotter();
  const k0 = viewKind(); if (k0 !== kind || hookOn() !== TOP.hook) { TOP.init = false; TOP.hook = hookOn(); } kind = k0;   // snap the top camera when the view changes
  poseScene(dt, kind);
  const fp = [];
  let centreX = view3Centre(), centreY = null;
  driver.root.visible = kind !== 'cab';
  setMirrorsLive(kind === 'cab');
  if (kind === 'cab') { cabCamera(dt, G.drivePerspective); renderMirrors(); centreX = w / 2; }
  else {
    MIR.back.visible = MIR.backHud.visible = false;
    if (kind === 'tire') {
      const o = V3.orbit, az = o.az + 0.65, el = clamp(o.el - 0.12, 0.12, 1.35), r = clamp(o.r * 0.17, 1.55, 3.8);
      const c = w3(0.05, -0.92, 0.44 + (S.tire ? S.tire.lift * 0.06 : 0));
      camera.position.set(c.x + Math.cos(az) * Math.cos(el) * r, c.y + Math.sin(el) * r, c.z + Math.sin(az) * Math.cos(el) * r);
      camera.lookAt(c); camera.fov = 48; camera.near = .06; centreX = w / 2;
    }
    else if (kind === 'chase') { chaseCamera(); centreX = w / 2; }
    else if (kind === 'full') { poseBackCam(camera); camera.fov = BACKCAM.fov; camera.near = .05; centreX = w / 2; }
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
}
// 2D overlay on the classic canvas (cx in CSS pixels)
let showAI = true;
function overlay(g, W, H) {
  g.clearRect(0, 0, W, H);
  if (kind === 'full') { drawGuides(g, W, H, camera, true, false); return; }   // the 3D canvas is mirrored by CSS, like a real backup camera
  if (driveActive() && AI.sig !== 'none' && showAI) {
    const lab = { back: 'Come back', slow: 'Slow', stop: 'Stop', left: 'Hitch left', right: 'Hitch right', fwd: 'Pull ahead' }[AI.sig];
    const col = { stop: '#ff5446', slow: '#f4b63a', fwd: '#f4b63a', left: '#7cc0ff', right: '#7cc0ff' }[AI.sig] || '#39c6a5';
    const bar = document.getElementById('driveBar');
    const y0 = Math.max(62, (bar ? Math.round(bar.getBoundingClientRect().bottom) : 54) + 10);
    g.textAlign = 'center';
    g.font = '700 15px "Barlow Semi Condensed", system-ui, sans-serif';
    const t = `Spotter: ${lab}`, tw = g.measureText(t).width;
    g.font = '500 13px "Barlow Semi Condensed", system-ui, sans-serif';
    const sw = AI.why ? g.measureText(AI.why).width : 0;
    const pw = Math.max(tw, sw) + 32, ph = AI.why ? 50 : 30, px = W / 2 - pw / 2;
    g.fillStyle = 'rgba(18,27,36,.9)'; g.strokeStyle = 'rgba(214,228,240,.16)'; g.lineWidth = 1;
    g.beginPath(); g.roundRect(px, y0, pw, ph, 10); g.fill(); g.stroke();
    g.fillStyle = col; g.fillRect(px + 12, y0, pw - 24, 2.5);
    g.font = '700 15px "Barlow Semi Condensed", system-ui, sans-serif';
    g.fillStyle = col; g.fillText(t, W / 2, y0 + 21);
    if (AI.why) {
      g.font = '500 13px "Barlow Semi Condensed", system-ui, sans-serif';
      g.fillStyle = '#e6edf2'; g.fillText(AI.why, W / 2, y0 + 40);
    }
  }
  if (['top', 'orbit', 'pov'].includes(kind) && !hookOn() && S.state !== 'crash') {
    if (S.guide && S.state === 'run') {                                     // ball path
      const pts = pathPoints(30, .1); g.setLineDash([8, 7]); g.strokeStyle = 'rgba(94,240,230,.9)'; g.lineWidth = 2.5; g.beginPath(); let pen = false;
      for (const p of pts) { const q = project(camera, p[2][0], .6, p[2][1], W, H, false); if (!q) { pen = false; continue; } pen ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); pen = true; }
      g.stroke(); g.setLineDash([]);
    }
    const o = offset();
    if (o.d > .6) { const p = project(camera, P.ball.x, P.ball.y, P.ball.z, W, H, false);
      if (p) { g.font = '700 14px system-ui'; g.textAlign = 'center'; g.lineWidth = 4; g.strokeStyle = 'rgba(0,0,0,.55)'; g.fillStyle = '#fff'; const t = `${o.d.toFixed(1)} m`; g.strokeText(t, p[0], p[1] - 22); g.fillText(t, p[0], p[1] - 22); } }
  }
  if (kind === 'pov' && !hookOn()) { g.font = '600 12px system-ui'; g.textAlign = 'center'; g.fillStyle = 'rgba(255,255,255,.75)'; const m = 'Spotter view · drag to look around · double-click to recentre'; g.fillText(m, view3Centre(), H - 96); }
  if (HEAD.on && kind === 'cab') {
    const ok = performance.now() - (HEAD.seen || 0) < 800;
    g.font = '600 11px system-ui'; g.textAlign = 'right'; g.fillStyle = ok ? 'rgba(110,224,167,.9)' : 'rgba(255,176,168,.9)';
    g.fillText(ok ? '● head tracking' : '● head lost: look at the screen', W - 14, H - 54);
  }
}
// screen position of a hookup hotspot (CSS pixels) for the click targets
function hotspotScreen(s) {
  const p = s.p, q = project(camera, p[0], p[2], p[1], innerWidth, innerHeight, false);
  return q ? [q[0], q[1], 1] : null;
}

export const WORLD = { ready: true, debugCam: null, render, overlay, hotspotScreen, AI, scene, camera, renderer, truck, spotter,
  get kind() { return kind; }, toggleAI() { showAI = !showAI; return showAI; } };
