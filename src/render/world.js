// ======================================================================
//  World renderer (Three.js). Draws every view: top, spotter POV, 3D orbit,
//  the driver's seat (cab, mirrors, rear camera, chase) and every hookup view.
//  It only reads sim state. The old voxel WebGL + 2D top view in legacy3d.js /
//  top2d.js run only if this module fails to start.
//  Sim frame: x, y on the ground, z up, heading th (forward = cos th, sin th).
//  Three frame: X = x, Y = z, Z = y; a sim heading th is rotation.y = -th.
// ======================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CREW } from './vendor/crew.js';
import { S } from '../sim/state.js';
import { TK } from '../sim/constants.js';
import { ballPos, offset, spotterPose, truckPoly, trailerBox, hd } from '../sim/geometry.js';
import { hookOn, hookGeom } from '../sim/hookup.js';
import { PROPS, trailerNow, boxColour } from './models.js';
import { V3, AF, poseM, camera3d, view3Centre } from './legacy3d.js';
import { HC } from './views.js';
import { ARMS } from './arms.js';
import { viewArea } from './top2d.js';
import { HAND } from '../input/hands.js';
import { headStep, HEAD } from '../input/head.js';
import { G } from '../sim/state.js';
import { driveActive } from '../ui/controls.js';
import { hookHandLimbs } from './hands.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
const CGX = CREW.TRK_D.wheelbase / 2;          // rear axle to the pickup's centre of mass
// The Slope Walk pickup's ball sits 11 cm higher than the sim's hitch model, so the trailer is
// pitched about its axle to lift the coupler by the same amount. Points on the trailer side get the same lift.
const AXLE_X = -3.75, LIFT = 0.11, PITCH = Math.atan2(LIFT, -AXLE_X);
const w3 = (x, y, z) => new THREE.Vector3(x, z, y);   // sim point to three

// ---------- renderer, scene, light ----------
const canvas = document.createElement('canvas'); canvas.id = 'sw3';
document.body.insertBefore(canvas, document.getElementById('c'));
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
const SKY = new THREE.Color('#b8d6ea');
scene.background = SKY; scene.fog = new THREE.Fog(SKY, 45, 140);
scene.add(new THREE.HemisphereLight('#e6f2ff', '#5a6b3c', 1.25));
const sun = new THREE.DirectionalLight('#fff1dc', 2.1);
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
const grassT = noiseTex('#6aa548', .22, 256, .05); grassT.repeat.set(60, 60);
const gravelT = noiseTex('#a69f8f', .28, 256, .12); gravelT.repeat.set(14.5 / 2, 25 / 2);
const grass = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), new THREE.MeshLambertMaterial({ map: grassT }));
grass.rotation.x = -Math.PI / 2; grass.receiveShadow = true; scene.add(grass);
const pad = new THREE.Mesh(new THREE.PlaneGeometry(14.5, 25), new THREE.MeshLambertMaterial({ map: gravelT }));
pad.rotation.x = -Math.PI / 2; pad.position.set(0, 0.012, -15.25 + 12.5); pad.receiveShadow = true; scene.add(pad);
const lineM = new THREE.MeshLambertMaterial({ color: '#f2d45c' });
for (const x of [-4.2, 4.2]) { const l = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 8.4), lineM); l.rotation.x = -Math.PI / 2; l.position.set(x, 0.02, 3.2); l.receiveShadow = true; scene.add(l); }
// sim box lists (x, y, z ranges; r = yaw about the box centre) to one merged mesh
function boxGeo(list) {
  const gs = list.map(b => {
    const g = new THREE.BoxGeometry(b.x[1] - b.x[0], b.z[1] - b.z[0], b.y[1] - b.y[0]);
    if (b.r) g.rotateY(-b.r);
    g.translate((b.x[0] + b.x[1]) / 2, (b.z[0] + b.z[1]) / 2, (b.y[0] + b.y[1]) / 2);
    const c = new THREE.Color(b.c), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
  });
  const m = mergeGeometries(gs); gs.forEach(g => g.dispose()); return m;
}
const boxMesh = (list, mat = CREW.bodyMat) => { const m = new THREE.Mesh(boxGeo(list), mat); m.castShadow = m.receiveShadow = true; return m; };
for (const q of PROPS) { const m = boxMesh(q.m); m.position.set(q.p.x, 0, q.p.y); m.rotation.y = -q.p.th; scene.add(m); }
for (let i = 0; i < 40; i++) {                                    // a ring of trees for the horizon
  const a = i / 40 * Math.PI * 2 + Math.random() * .1, R = 24 + Math.random() * 18, x = Math.cos(a) * R, z = Math.sin(a) * R - 3;
  const s = .9 + Math.random() * .8, t = [{ x: [-.15, .15], y: [-.15, .15], z: [0, .8 * s], c: '#7d5532' }, { x: [-.6 * s, .6 * s], y: [-.6 * s, .6 * s], z: [.8 * s, 2 * s], c: '#3f8a2c' }, { x: [-.4 * s, .4 * s], y: [-.4 * s, .4 * s], z: [2 * s, 2.7 * s], c: '#57a83c' }];
  const m = boxMesh(t); m.position.set(x, 0, z); m.rotation.y = Math.random() * 3; scene.add(m);
}

// ---------- truck, driver, spotter (Slope Walk crew.js) ----------
const truck = CREW.makeTruck({ paint: '#d8452f', stripe: '#f1f2ee' });
scene.add(truck.root);
const driver = CREW.makeCharacter({ hat: '#f4f6f7', seed: 3, body: 'm' });
driver.root.position.copy(truck.seats[0].p); driver.root.rotation.y = Math.PI; truck.root.add(driver.root);
const spotter = CREW.makeCharacter({ hat: '#f2c300', seed: 11, body: 'm' });
scene.add(spotter.root);

// ---------- trailer: the sim's own part list (latch, pin, jack, chains, cord move with the hookup) ----------
const trailerRoot = new THREE.Group(), trailerPivot = new THREE.Group(), trailerBody = new THREE.Group();
trailerPivot.position.x = AXLE_X; trailerPivot.rotation.z = PITCH; trailerBody.position.x = -AXLE_X;
trailerRoot.add(trailerPivot); trailerPivot.add(trailerBody); scene.add(trailerRoot);
const couplerMat = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: .72, depthWrite: false });
let trailerList = null, lamps = [];
function rebuildTrailer(list) {
  for (const o of [...trailerBody.children]) { trailerBody.remove(o); o.geometry.dispose(); }
  lamps = [];
  const solid = [], see = [];
  for (const b of list) {
    if (b.tag === 'tail') { const m = new THREE.Mesh(boxGeo([b]), new THREE.MeshBasicMaterial({ vertexColors: false, color: b.c })); trailerBody.add(m); lamps.push({ b, m }); }
    else if ((b.a ?? 1) < 1) see.push(b); else solid.push(b);
  }
  trailerBody.add(boxMesh(solid));
  if (see.length) { const m = new THREE.Mesh(boxGeo(see), couplerMat); m.renderOrder = 2; trailerBody.add(m); }
  trailerList = list;
}
// lift of a sim point that sits on the trailer side of the coupler (hotspots and hands follow the pitched trailer)
function trailerLift(p) {
  const u = hd(S.tr.ph), lx = (p[0] - S.tr.x) * u[0] + (p[1] - S.tr.y) * u[1];
  if (lx > -0.08) return p;
  return [p[0], p[1], p[2] + LIFT * clamp((lx - AXLE_X) / -AXLE_X, 0, 1)];
}

// ---------- first-person arms: one pool of capsule limbs ----------
const limbGeo = new THREE.CylinderGeometry(1, 1, 1, 12), jointGeo = new THREE.SphereGeometry(1, 12, 8);
const limbMats = {}, limbMat = c => limbMats[c] ||= new THREE.MeshLambertMaterial({ color: c });
const limbs = [];
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
function drawLimbs(list) {
  while (limbs.length < list.length) { const c = new THREE.Mesh(limbGeo), j = new THREE.Mesh(jointGeo); c.castShadow = j.castShadow = true; scene.add(c, j); limbs.push({ c, j }); }
  limbs.forEach((l, i) => {
    const L = list[i]; l.c.visible = l.j.visible = !!L; if (!L) return;
    _a.set(L.a[0], L.a[2], L.a[1]); _b.set(L.b[0], L.b[2], L.b[1]); _d.subVectors(_b, _a); const n = _d.length();
    l.c.material = l.j.material = limbMat(L.col);
    l.c.position.addVectors(_a, _b).multiplyScalar(.5); l.c.scale.set(L.w, n, L.w); l.c.quaternion.setFromUnitVectors(UP, _d.normalize());
    l.j.position.copy(_b); l.j.scale.setScalar(L.w * 1.08);
  });
}
// spotter arms in POV: the same joint maths as the old renderer, as limbs
function armLimbs(base, side, j, out) {
  const sg = side === 'R' ? 1 : -1;
  const sh0 = AF.mul(base, AF.T(0.32, sg * 0.30, 1.08));
  const up = AF.mul(sh0, AF.mul(AF.Ry(-Math.min(j.fwd, 1.35)), AF.Rx(sg * (j.side + 0.30))));
  const el = AF.mul(up, AF.mul(AF.T(0, 0, -0.29), AF.Ry(-j.elbow)));
  const wr = AF.mul(el, AF.mul(AF.T(0, 0, -0.27), AF.mul(AF.Ry(-j.wrist), AF.Rz(sg * j.palm))));
  const P = (m, x, y, z) => AF.ap(m, x, y, z);
  out.push({ a: P(up, 0, 0, 0), b: P(el, 0, 0, 0), w: .066, col: '#ff7a1a' });
  out.push({ a: P(el, 0, 0, 0), b: P(wr, 0, 0, 0), w: .055, col: '#3b4048' });
  out.push({ a: P(wr, 0, 0, 0), b: P(wr, .03, 0, -.13), w: .05, col: '#e8c33a' });
}

// ---------- marker ring on the coupler ----------
const ring = new THREE.Mesh(new THREE.TorusGeometry(.09, .008, 8, 36), new THREE.MeshBasicMaterial({ color: '#5ef0e6', transparent: true, opacity: .9, depthTest: false }));
ring.rotation.x = Math.PI / 2; ring.renderOrder = 5; scene.add(ring);

// ---------- pose from the sim ----------
const P = { ball: new THREE.Vector3(), coup: new THREE.Vector3() };
function poseScene(dt, kind) {
  const tk = S.tk, tr = S.tr, hk = hookOn() ? hookGeom() : null, h = hd(tk.th);
  truck.root.position.set(tk.x + h[0] * CGX, CREW.TRK_D.cgH + (hk ? hk.tz : 0), tk.y + h[1] * CGX);
  truck.root.rotation.set(0, -Math.PI / 2 - tk.th, 0);
  const inCab = kind === 'cab';
  truck.update(dt, { speed: tk.v, steer: tk.d / 0.47, inCab, hdg: -tk.th * 180 / Math.PI + 90 });
  truck.parts.glass.opacity = inCab ? 0.06 : 0.3;
  driver.update(dt, { action: 'sit', sit: 1, speed: 0, ride: 'truck', role: 'drive' });
  const list = trailerNow(); if (list !== trailerList) rebuildTrailer(list);
  for (const L of lamps) L.m.material.color.set(boxColour(L.b, { tr: 1 }));
  trailerRoot.position.set(tr.x, 0, tr.y); trailerRoot.rotation.y = -tr.ph;
  const sp = spotterPose();
  spotter.root.position.set(sp.x, 0, sp.y); spotter.root.rotation.y = Math.PI / 2 - sp.th;
  spotter.root.visible = kind !== 'pov' && kind !== 'hookorbit';   // during hookup the player is the spotter, beside the tongue
  spotter.update(dt, { action: 'idle', speed: 0 });
  if (!hookOn()) armSignal(spotter, spotterSignal(), performance.now() / 1000);
  const b = ballPos(); P.ball.set(b[0], .7, b[1]);
  P.coup.set(tr.x, .69 + LIFT, tr.y);
  ring.position.copy(P.coup); ring.visible = ['orbit', 'top', 'pov'].includes(kind) && offset().d < 3 && !hookOn() && S.state !== 'crash';
  sun.target.position.set(tr.x, 0, tr.y); sun.position.set(tr.x - 14, 22, tr.y - 9);
}

// ---------- spotter signals: the player's in Spotter mode, an AI spotter in Drive mode ----------
const AI = { sig: 'none', why: '' };
function aiSpotter() {
  const o = offset();
  if (S.state !== 'run' || hookOn()) { AI.sig = 'none'; AI.why = ''; return; }
  if (o.lon < -0.05 && o.d < 1) { AI.sig = 'fwd'; AI.why = 'Past the coupler. Pull ahead a little.'; return; }
  if (o.d <= 0.05) { AI.sig = 'stop'; AI.why = 'Stop! Ball is under the coupler. Hold Space to park.'; return; }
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
// crew arms are one piece from the shoulder: rotation.x < 0 raises forward, rotation.z > 0 swings the right arm out
function armSignal(ch, sig, t) {
  const R = ch.armR, L = ch.armL;
  switch (sig) {
    case 'back': R.rotation.set(-1.9 - .55 * (.5 + .5 * Math.sin(t * 8.5)), 0, .15); break;
    case 'slow': R.rotation.set(-.15, 0, 1.25 + .2 * (.5 + .5 * Math.sin(t * 6))); break;
    case 'stop': R.rotation.set(-2.75, 0, .05); L.rotation.set(-2.75, 0, -.05); break;
    case 'left': L.rotation.set(-.1, 0, -1.5); break;
    case 'right': R.rotation.set(-.1, 0, 1.5); break;
    case 'fwd': { const k = .5 + .5 * Math.sin(t * 7); R.rotation.set(-1.4 + .5 * k, 0, .1); L.rotation.set(-1.4 + .5 * k, 0, -.1); break; }
    case 'ready': R.rotation.set(-2.2, 0, .1); break;
  }
}

// ---------- cameras ----------
const GLANCE = { dash: { yaw: -.38, pitch: -.28 }, left: { yaw: .8, pitch: -.15 }, right: { yaw: -1.2, pitch: -.13 }, rear: { yaw: -2.55, pitch: -.2 } };
const cab = { yaw: 0, pitch: 0, lean: 0 };
const _v = new THREE.Vector3(), _qa = new THREE.Quaternion(), _ea = new THREE.Euler(0, 0, 0, 'YXZ');
function cabCamera(dt, mode) {
  const g = GLANCE[mode] || GLANCE.dash, k = 1 - Math.exp(-dt * 7);
  cab.yaw += (g.yaw - cab.yaw) * k; cab.pitch += (g.pitch - cab.pitch) * k; cab.lean += ((mode === 'rear' ? .18 : 0) - cab.lean) * k;
  const o = V3.orbit, my = o.az + 2.2, mp = o.el - .42;                     // mouse drag in the cab looks around
  truck.root.updateMatrixWorld();
  const st = truck.seats[0].p;
  _v.set(st.x + HEAD.tx + cab.lean, st.y + .92 + HEAD.ty, st.z - .04 + HEAD.tz); truck.root.localToWorld(_v);
  camera.position.copy(_v);
  _ea.set(cab.pitch + mp + HEAD.pitch, cab.yaw - my + HEAD.yaw, HEAD.roll, 'YXZ');
  camera.quaternion.copy(truck.root.quaternion).multiply(_qa.setFromEuler(_ea));
  camera.fov = 66; camera.near = .04;
}
const BACKCAM = { y: 1.36 - CREW.TRK_D.cgH, z: 3.02, pitch: -.66, fov: 92 };
function poseBackCam(cam) {
  truck.root.updateMatrixWorld();
  _v.set(0, BACKCAM.y, BACKCAM.z); truck.root.localToWorld(_v); cam.position.copy(_v);
  _ea.set(BACKCAM.pitch, Math.PI, 0, 'YXZ'); cam.quaternion.copy(truck.root.quaternion).multiply(_qa.setFromEuler(_ea));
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
  if (hookOn()) pts = [[S.tr.x - 1.7, S.tr.y - 1.5], [S.tr.x + 1.7, S.tr.y + 1.3]];
  else pts = [...truckPoly(), ...trailerBox()];
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  const m = hookOn() ? .2 : 1.6; x0 -= m; x1 += m; y0 -= m; y1 += m;
  const va = viewArea(), W = innerWidth, H = innerHeight, vf = 42 * Math.PI / 180, hf = 2 * Math.atan(Math.tan(vf / 2) * W / H);
  const d = Math.max((x1 - x0) / 2 * W / Math.max(1, va.x1 - va.x0) / Math.tan(hf / 2), (y1 - y0) / 2 * H / Math.max(1, va.y1 - va.y0) / Math.tan(vf / 2) * 1.08);
  const k = TOP.init ? 1 - Math.exp(-dt * 2.5) : 1; TOP.init = true;
  TOP.c.lerp(w3((x0 + x1) / 2, (y0 + y1) / 2, 0), k); TOP.d = lerp(TOP.d, d, k);
  const el = 1.18;                                                       // about 68° down, from the south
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
const RT = { rear: makeRT(320, 96), left: makeRT(200, 256), right: makeRT(200, 256), back: makeRT(640, 360) };
const MIR = truck.parts.mirrors;
for (const k of ['rear', 'left', 'right', 'back']) { MIR[k].material.map = RT[k].texture; MIR[k].material.color.set('#ffffff'); MIR[k].material.needsUpdate = true; }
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
  tick++; const cg = CREW.TRK_D.cgH;
  MIR.rear.visible = MIR.left.visible = MIR.right.visible = MIR.back.visible = MIR.backHud.visible = false;
  if (tick & 1) snap(0, 2.02 - cg, .62, -.10, Math.PI, 48, 320 / 96, RT.rear);
  snap(-1.18, 1.74 - cg, -.94, -.10, Math.PI - .10, 44, 200 / 256, RT.left);
  snap(1.18, 1.74 - cg, -.94, -.10, Math.PI + .10, 44, 200 / 256, RT.right);
  vCam.fov = BACKCAM.fov; vCam.aspect = 16 / 9; vCam.updateProjectionMatrix(); poseBackCam(vCam); vCam.updateMatrixWorld();
  renderer.setRenderTarget(RT.back); renderer.render(scene, vCam);
  drawGuides(hud, 640, 360, vCam, true); hudT.needsUpdate = true;
  renderer.setRenderTarget(null);
  MIR.rear.visible = MIR.left.visible = MIR.right.visible = MIR.back.visible = MIR.backHud.visible = true;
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
  if (cp && S.state === 'run') { g.strokeStyle = '#5ef0e6'; g.lineWidth = 2.5 * s; g.beginPath(); g.arc(cp[0], cp[1], 11 * s, 0, 7); g.stroke(); }
  const o = offset();
  g.fillStyle = 'rgba(7,12,18,.74)'; g.fillRect(0, 0, w, 30 * s);
  g.fillStyle = '#ff5a3a'; g.beginPath(); g.arc(16 * s, 15 * s, 5 * s, 0, 7); g.fill();
  g.font = `700 ${14 * s}px system-ui`; g.fillStyle = '#eef5f8'; g.textAlign = 'left'; g.fillText('REAR CAMERA · HITCH VIEW', 28 * s, 20 * s);
  g.textAlign = 'right'; g.fillStyle = o.d < .06 ? '#6de0a7' : '#ffd27a';
  g.fillText(o.d >= 1 ? `${o.d.toFixed(1)} m` : `${Math.round(o.d * 100)} cm`, w - 12 * s, 20 * s);
}

// ---------- main render ----------
let kind = 'top';
function viewKind() {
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
  if (kind === 'cab') { cabCamera(dt, G.drivePerspective); renderMirrors(); centreX = w / 2; }
  else {
    MIR.back.visible = MIR.backHud.visible = false;
    if (kind === 'chase') { chaseCamera(); centreX = w / 2; }
    else if (kind === 'full') { poseBackCam(camera); camera.fov = BACKCAM.fov; camera.near = .05; centreX = w / 2; }
    else if (kind === 'top') { const va = topCamera(dt); centreX = (va.x0 + va.x1) / 2; centreY = (va.y0 + va.y1) / 2; }
    else legacyCamera(dt);
  }
  // first-person hands
  if (kind === 'pov' && hookOn()) for (const L of hookHandLimbs(dt, performance.now() / 1000)) fp.push({ ...L, a: trailerLift(L.a), b: trailerLift(L.b) });
  else if (kind === 'pov') {
    const yaw = Math.atan2(V3.look[1] - V3.eye[1], V3.look[0] - V3.eye[0]);
    const hf = 2 * Math.atan(Math.tan(camera.fov * Math.PI / 360) * w / h);
    const shift = Math.atan((centreX - w / 2) / (w / 2) * Math.tan(hf / 2));       // arms sit in the free part of the screen, not under the side panel
    const base = poseM({ x: V3.eye[0], y: V3.eye[1], th: yaw + shift });
    armLimbs(base, 'R', ARMS.R, fp); armLimbs(base, 'L', ARMS.L, fp);
  }
  drawLimbs(fp);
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
    const lab = { back: 'COME BACK', slow: 'SLOW', stop: 'STOP', left: 'HITCH LEFT', right: 'HITCH RIGHT', fwd: 'PULL AHEAD' }[AI.sig];
    const col = { stop: '#ff5a4f', slow: '#f3b23c', fwd: '#f3b23c' }[AI.sig] || '#5ef0e6';
    g.font = '800 15px system-ui'; const t = `Spotter: ${lab}`, tw = g.measureText(t).width;
    g.fillStyle = 'rgba(11,15,20,.82)'; g.fillRect(W / 2 - tw / 2 - 14, 62, tw + 28, 30);
    g.fillStyle = col; g.textAlign = 'center'; g.fillText(t, W / 2, 83);
    g.font = '600 12px system-ui'; g.fillStyle = 'rgba(233,238,244,.8)'; g.fillText(AI.why, W / 2, 108);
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
  const p = trailerLift(s.p), q = project(camera, p[0], p[2], p[1], innerWidth, innerHeight, false);
  return q ? [q[0], q[1], 1] : null;
}

export const WORLD = { ready: true, render, overlay, hotspotScreen, AI, scene, camera, renderer, truck, spotter,
  get kind() { return kind; }, toggleAI() { showAI = !showAI; return showAI; } };
