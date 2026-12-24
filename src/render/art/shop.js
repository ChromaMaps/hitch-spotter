// Detailed tire-change models: tire with real tread, alloy wheel, lug nuts, brake and hub, and the
// kit that comes with a Chevrolet or Ford pickup: screw jack, handle, wheel wrench, wheel blocks, tool bag.
// All built in code, in metres.
// A wheel's own frame: axis along z, outside face toward +z.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mat, rbox, tube, sidePlate, circle, hex, shadows } from './kit.js';

export const R = 0.42, LUG_R = 0.078, FACE = 0.082;      // tire radius, lug circle, z of the wheel's mounting face
export const lugAt = i => [Math.cos(i / 6 * Math.PI * 2 + Math.PI / 2) * LUG_R, Math.sin(i / 6 * Math.PI * 2 + Math.PI / 2) * LUG_R];
const phys = (color, o) => new THREE.MeshPhysicalMaterial({ color, ...o });
const RUB = new THREE.MeshStandardMaterial({ color: '#1b1c1e', roughness: 0.86 });
const TREAD = new THREE.MeshStandardMaterial({ color: '#222326', roughness: 0.94 });
const ALLOY = phys('#c3c8cc', { metalness: 0.92, roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.18 });
const ALLOY_IN = phys('#565c62', { metalness: 0.8, roughness: 0.5, side: THREE.DoubleSide });
const CHROME = phys('#e2e6e9', { metalness: 1, roughness: 0.13 });
const STEEL = phys('#a9afb4', { metalness: 0.95, roughness: 0.34 });
const IRON = phys('#6c6a67', { metalness: 0.7, roughness: 0.62 });
const BLACK = mat('#17191b', { rough: 0.7 });

// ---------- tire ----------
const SIDE = [[0.214, 0.108], [0.226, 0.121], [0.245, 0.126], [0.28, 0.138], [0.32, 0.1445], [0.355, 0.142], [0.38, 0.132], [0.396, 0.116], [0.402, 0.1]];
const sideZ = r => { for (let i = 1; i < SIDE.length; i++) if (r <= SIDE[i][0]) { const [a, b] = [SIDE[i - 1], SIDE[i]], t = (r - a[0]) / (b[0] - a[0]); return a[1] + (b[1] - a[1]) * t; } return 0.1; };
function block(w, d, h, skew, r, z, a, tilt = 0) {          // w across, d along the tread, h tall; top slightly smaller
  const g = new THREE.BoxGeometry(d, h, w, 1, 1, 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const top = p.getY(i) > 0, k = top ? 0.86 : 1; p.setX(i, p.getX(i) * k + p.getZ(i) * skew); p.setZ(i, p.getZ(i) * (top ? 0.92 : 1)); }
  g.computeVertexNormals();
  if (tilt) g.rotateX(tilt);
  g.translate(0, r, z); g.rotateZ(a); return g;
}
function flatten(g) {                                       // the weight of the truck on a tire with no air
  const p = g.attributes.position, fl = -R + 0.068;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const r = Math.hypot(x, y); if (r < 0.225) continue;
    const k = Math.max(0, (-0.13 - y) / 0.29), w = (r - 0.225) / 0.195;
    z += Math.sign(z) * k * k * 0.075 * Math.sin(Math.min(1, w) * Math.PI) * (Math.abs(z) / 0.14); x *= 1 + k * 0.05;
    if (y < fl) y = fl + (y - fl) * 0.1;
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals(); return g;
}
let sideTex;
function sidewallTexture() {
  if (sideTex) return sideTex;
  const n = 2048, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'), S = n / 2 / 0.385;
  g.translate(n / 2, n / 2);
  const ring = (r, w, col) => { g.strokeStyle = col; g.lineWidth = w * S; g.beginPath(); g.arc(0, 0, r * S, 0, 7); g.stroke(); };
  ring(0.252, 0.003, '#3a3c40'); ring(0.262, 0.0015, '#303236'); ring(0.366, 0.0025, '#34363a');
  const text = (t, r, size, a0, col, font = '800') => {
    g.font = `${font} ${size * S}px "Arial Black",Arial,sans-serif`; g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle';
    const gap = size * 0.1 * S, ws = [...t].map(ch => g.measureText(ch).width + gap), tot = ws.reduce((a, b) => a + b, 0); let a = a0 - tot / 2 / (r * S);
    [...t].forEach((ch, i) => { a += ws[i] / 2 / (r * S); g.save(); g.rotate(a); g.translate(0, -r * S); g.fillText(ch, 0, 0); g.restore(); a += ws[i] / 2 / (r * S); });
  };
  text('YARDHAND', 0.322, 0.05, 0, '#d9dad6', '900'); text('YARDHAND', 0.322, 0.05, Math.PI, '#d9dad6', '900');
  text('LT265/70R17', 0.318, 0.026, Math.PI / 2, '#5b5e63'); text('ALL TERRAIN', 0.318, 0.026, -Math.PI / 2, '#5b5e63');
  text('MAX LOAD 1450 KG AT 550 KPA COLD', 0.28, 0.011, Math.PI / 2, '#4b4e52'); text('M+S   TUBELESS   STEEL BELTED', 0.28, 0.011, -Math.PI / 2, '#4b4e52');
  sideTex = new THREE.CanvasTexture(c); sideTex.colorSpace = THREE.SRGBColorSpace; sideTex.anisotropy = 8; return sideTex;
}
const cache = {};
function tireGeos(flat) {
  if (cache[flat]) return cache[flat];
  const pts = [...SIDE, ...SIDE.slice().reverse().map(([r, z]) => [r, -z])].map(([r, z]) => new THREE.Vector2(r, z));
  const body = new THREE.LatheGeometry(pts.reverse(), 72).rotateX(Math.PI / 2);
  const N = 46, bl = [];
  for (let i = 0; i < N; i++) {
    const a = i / N * Math.PI * 2, h = Math.PI / N, L = 2 * Math.PI * R / N;
    bl.push(block(0.036, L * 0.78, 0.024, 0.12, 0.409, 0, a), block(0.04, L * 0.72, 0.024, 0.42, 0.409, 0.046, a + h * 0.6), block(0.04, L * 0.72, 0.024, 0.42, 0.409, -0.046, a + h * 1.4));
    for (const s of [-1, 1]) {
      const long = i % 2 ? 1 : 0.72;
      bl.push(block(0.044, L * 0.74, 0.024, 0, 0.406, s * 0.096, a + h, s * 0.13), block(0.02, L * 0.7, 0.03 * long, 0, 0.389, s * 0.124, a + h, s * 0.62));
    }
  }
  const tread = mergeGeometries(bl); bl.forEach(b => b.dispose());
  const label = new THREE.RingGeometry(0.236, 0.384, 80, 8);
  { const p = label.attributes.position, uv = label.attributes.uv; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, sideZ(Math.hypot(x, y)) + 0.0012); uv.setXY(i, x / 0.77 + 0.5, y / 0.77 + 0.5); } label.computeVertexNormals(); }
  const all = [body, tread, label]; if (flat) all.forEach(flatten);
  return cache[flat] = all;
}
// ---------- wheel ----------
const rr = (n, f) => Array.from({ length: n }, (_, i) => f(i));
let rimGeos;
function rimParts() {
  if (rimGeos) return rimGeos;
  const s = new THREE.Shape(circle(0, 0, 0.211, 64).map(p => new THREE.Vector2(...p)));
  for (let i = 0; i < 6; i++) {
    const a = (i + 0.5) / 6 * Math.PI * 2 + Math.PI / 2, W = [], r0 = 0.116, r1 = 0.186;
    const h0 = 0.2, h1 = 0.32, pt = (r, t) => [Math.cos(a + t) * r, Math.sin(a + t) * r];
    for (let k = 0; k <= 10; k++) W.push(pt(r1 - 0.004 * Math.abs(k - 5) / 5, -h1 + 2 * h1 * k / 10));
    for (let k = 0; k <= 8; k++) W.push(pt(r0 + 0.006 * Math.abs(k - 4) / 4, h0 - 2 * h0 * k / 8));
    s.holes.push(new THREE.Path(new THREE.CatmullRomCurve3(W.map(([x, y]) => new THREE.Vector3(x, y, 0)), true, 'catmullrom', 0.35).getPoints(30).map(v => new THREE.Vector2(v.x, v.y))));
    const [lx, ly] = lugAt(i); s.holes.push(new THREE.Path(circle(lx, ly, 0.0145, 14).map(p => new THREE.Vector2(...p))));
  }
  const face = new THREE.ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: true, bevelSize: 0.005, bevelThickness: 0.006, bevelSegments: 2, curveSegments: 8 });
  face.translate(0, 0, FACE - 0.026);
  const barrel = new THREE.LatheGeometry([[0.212, -0.118], [0.229, -0.122], [0.231, -0.128], [0.227, -0.13], [0.208, -0.12], [0.2, -0.09], [0.198, 0.03], [0.207, 0.09], [0.21, 0.112], [0.227, 0.127], [0.233, 0.125], [0.231, 0.118], [0.216, 0.112]].map(p => new THREE.Vector2(...p)), 64).rotateX(Math.PI / 2);
  return rimGeos = { face, barrel };
}
export function makeWheel({ flat = false } = {}) {
  const g = new THREE.Group(), [body, tread, label] = tireGeos(flat), rp = rimParts();
  g.add(new THREE.Mesh(body, RUB), new THREE.Mesh(tread, TREAD));
  const lm = new THREE.MeshStandardMaterial({ map: sidewallTexture(), transparent: true, roughness: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  g.add(new THREE.Mesh(label, lm));
  g.add(new THREE.Mesh(rp.face, ALLOY), new THREE.Mesh(rp.barrel, ALLOY_IN));
  const lip = new THREE.Mesh(new THREE.TorusGeometry(0.2275, 0.0055, 8, 64), ALLOY); lip.position.z = 0.1235; g.add(lip);
  const cap = new THREE.Mesh(new THREE.LatheGeometry([[0, 0.014], [0.022, 0.0125], [0.034, 0.008], [0.041, 0], [0.043, -0.012]].map(p => new THREE.Vector2(...p)), 40).rotateX(Math.PI / 2), BLACK); cap.position.z = FACE + 0.004; cap.material.side = THREE.DoubleSide; g.add(cap);
  const cr = new THREE.Mesh(new THREE.TorusGeometry(0.0425, 0.003, 8, 48), CHROME); cr.position.z = FACE + 0.003; g.add(cr);
  const v = tube([0.2, 0.05, 0.108], [0.185, 0.046, 0.142], 0.0045, BLACK, 10); g.add(v, tube([0.187, 0.0465, 0.139], [0.183, 0.0455, 0.147], 0.0056, CHROME, 10));
  shadows(g); g.children[2].castShadow = false;
  return g;
}
let nutGeo;
export function makeNut() {
  if (!nutGeo) {
    const h = new THREE.CylinderGeometry(0.0125, 0.0125, 0.02, 6).toNonIndexed(); h.rotateX(Math.PI / 2); h.translate(0, 0, 0.014); h.computeVertexNormals();
    const cone = new THREE.CylinderGeometry(0.0134, 0.0098, 0.007, 28).toNonIndexed(); cone.rotateX(Math.PI / 2); cone.translate(0, 0, 0.001);
    const dome = new THREE.SphereGeometry(0.0108, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2).toNonIndexed(); dome.rotateX(Math.PI / 2); dome.translate(0, 0, 0.0235);
    nutGeo = mergeGeometries([h, cone, dome]);
  }
  const g = new THREE.Group(), m = new THREE.Mesh(nutGeo, CHROME); g.add(m);
  const mark = new THREE.Mesh(new THREE.BoxGeometry(0.0035, 0.016, 0.002), new THREE.MeshStandardMaterial({ color: '#ffd12a', roughness: 0.6 })); mark.position.set(0, 0.0075, 0.031); mark.rotation.x = -0.5; mark.visible = false; g.add(mark);   // paint stroke once torqued
  g.userData.mark = mark; m.castShadow = true; return g;
}
// ---------- what is behind the wheel ----------
export function makeHub() {
  const g = new THREE.Group();
  const s = new THREE.Shape(circle(0, 0, 0.176, 72).map(p => new THREE.Vector2(...p)));
  for (let i = 0; i < 24; i++) for (const [r, o] of [[0.112, 0], [0.134, 0.1], [0.156, 0.2]]) { const a = i / 24 * Math.PI * 2 + o; s.holes.push(new THREE.Path(circle(Math.cos(a) * r, Math.sin(a) * r, 0.0042, 8).map(p => new THREE.Vector2(...p)))); }
  const ro = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.007, bevelEnabled: true, bevelSize: 0.001, bevelThickness: 0.001, bevelSegments: 1 }), STEEL); ro.position.z = 0.012; g.add(ro);
  const ro2 = ro.clone(); ro2.position.z = -0.014; g.add(ro2);
  for (let i = 0; i < 36; i++) { const a = i / 36 * Math.PI * 2, v = rbox(0.09, 0.172, -0.002, 0.002, -0.006, 0.012, IRON, 0.001, 1), h = new THREE.Group(); h.add(v); h.rotation.z = a; g.add(h); }
  const hat = new THREE.Mesh(new THREE.LatheGeometry([[0.092, 0.014], [0.092, 0.046], [0.088, 0.05], [0.04, 0.05], [0.038, 0.058], [0.036, 0.064], [0, 0.066]].map(p => new THREE.Vector2(...p)), 48).rotateX(Math.PI / 2), IRON); hat.material.side = THREE.DoubleSide; g.add(hat);
  const th = []; for (let i = 0; i <= 26; i++) th.push(new THREE.Vector2(i % 2 ? 0.0066 : 0.0056, i * 0.0021)); th.push(new THREE.Vector2(0, 0.056));
  const sg = new THREE.LatheGeometry(th, 16).rotateX(Math.PI / 2);
  for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(sg, STEEL), [x, y] = lugAt(i); m.position.set(x, y, 0.05); g.add(m); }
  const cal = new THREE.Group(); cal.rotation.z = 0.35; g.add(cal);   // caliper
  cal.add(rbox(-0.205, -0.115, -0.085, 0.085, 0.022, 0.05, IRON, 0.012, 4), rbox(-0.205, -0.115, -0.085, 0.085, -0.055, -0.018, IRON, 0.012, 4), rbox(-0.21, -0.182, -0.07, 0.07, -0.05, 0.045, IRON, 0.01, 4));
  for (const y of [-0.05, 0.05]) { const b = hex(0.009, 0.01, CHROME); b.rotation.x = Math.PI / 2; b.position.set(-0.16, y, 0.053); cal.add(b); }
  return shadows(g);
}
export function makeAxle() {                                 // truck frame: rear axle, springs, dampers
  const g = new THREE.Group(), A = mat('#23262a', { rough: 0.65, metal: 0.4 });
  g.add(tube([0, R, -0.86], [0, R, 0.86], 0.042, A, 24));
  const d = new THREE.Mesh(new THREE.SphereGeometry(0.13, 28, 18), A); d.scale.set(1.05, 1, 0.8); d.position.set(0, R, 0.05); g.add(d);
  for (const s of [-1, 1]) {
    for (let k = 0; k < 4; k++) { const pts = rr(13, i => { const x = (-0.62 + i / 12 * 1.24) * (1 - k * 0.2); return new THREE.Vector3(x, R + 0.055 - k * 0.012 + x * x * 0.32, s * 0.56); });
      const c = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.0065, 6), A); c.scale.z = 1; g.add(c); const c2 = c.clone(); c2.position.z = 0.02; const c3 = c.clone(); c3.position.z = -0.02; g.add(c2, c3); }
    g.add(rbox(-0.06, 0.06, R - 0.055, R - 0.043, s * 0.56 - 0.045, s * 0.56 + 0.045, A, 0.004));
    for (const x of [-0.045, 0.045]) for (const z of [-0.034, 0.034]) g.add(tube([x, R - 0.07, s * 0.56 + z], [x, R + 0.075, s * 0.56 + z], 0.006, STEEL, 8));
    g.add(tube([-0.09, R - 0.02, s * 0.47], [-0.24, R + 0.42, s * 0.42], 0.026, mat('#c9a227', { rough: 0.4, metal: 0.3 }), 18), tube([-0.05, R - 0.09, s * 0.48], [-0.12, R + 0.07, s * 0.466], 0.012, CHROME, 12));
  }
  return shadows(g);
}
// ---------- tools ----------
// The jack stored in the cab: a mechanical screw ("bottle") jack. Its grooved head cradles the axle tube.
// The handle hooks into the side and runs out behind the bumper, where the wheel wrench turns it.
const WL = 0.19;                                              // reach of the wrench when it turns the handle
export function makeJack() {
  const root = new THREE.Group(), BODY = phys('#23272b', { metalness: 0.35, roughness: 0.48, clearcoat: 0.35 }), ZINC = phys('#c9b87a', { metalness: 0.85, roughness: 0.36 });
  root.add(rbox(-0.075, 0.075, 0, 0.012, -0.062, 0.062, BODY, 0.005, 3));
  const lathe = (pts, m, seg = 40) => new THREE.Mesh(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), seg), m);
  root.add(lathe([[0, 0.012], [0.056, 0.012], [0.054, 0.022], [0.046, 0.05], [0.041, 0.1], [0.039, 0.165], [0.044, 0.168], [0.044, 0.184], [0.034, 0.188], [0, 0.188]], BODY));
  for (const s of [-1, 1]) root.add(rbox(-0.004, 0.004, 0.012, 0.1, s * 0.04, s * 0.058, BODY, 0.002, 1));   // cast ribs
  root.add(rbox(-0.085, -0.03, 0.036, 0.092, -0.027, 0.027, BODY, 0.01, 3), tube([-0.105, 0.064, 0], [-0.08, 0.064, 0], 0.014, ZINC, 20));   // gear housing and input
  const eye = new THREE.Mesh(new THREE.TorusGeometry(0.013, 0.004, 8, 20), ZINC); eye.position.set(-0.117, 0.064, 0); root.add(eye);
  root.add(rbox(0.0385, 0.0405, 0.085, 0.145, -0.019, 0.019, mat('#e8c23c', { rough: 0.6 }), 0.001, 1));      // warning label
  const outer = new THREE.Group(), inner = new THREE.Group(); root.add(outer, inner);
  const thread = (r, h) => { const p = [[0, 0]]; for (let y = 0; y < h; y += 0.004) p.push([r, y], [r * 0.9, y + 0.002]); p.push([0, h]); return lathe(p, STEEL, 28); };
  const t1 = thread(0.026, 0.15), t2 = thread(0.017, 0.15); outer.add(t1); inner.add(t2);
  const head = new THREE.Group(); head.position.y = 0.15; inner.add(head);                                     // grooved head: two lips along z hold the round axle
  head.add(rbox(-0.036, 0.036, -0.004, 0.008, -0.03, 0.03, BODY, 0.003), rbox(-0.036, -0.024, 0.004, 0.026, -0.03, 0.03, BODY, 0.004), rbox(0.024, 0.036, 0.004, 0.026, -0.03, 0.03, BODY, 0.004));
  const drive = new THREE.Group(); drive.position.set(-0.117, 0.064, 0); root.add(drive);                       // handle, two extensions and the wrench, turning together
  const ROD = phys('#2b2f33', { metalness: 0.7, roughness: 0.42 }), end = -1.5;
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.012, 0.004, 8, 18, 4.4), ROD); hook.rotation.y = Math.PI / 2; hook.position.x = -0.006; drive.add(hook);
  drive.add(tube([-0.018, 0, 0], [end, 0, 0], 0.0062, ROD, 12));
  for (const x of [-0.5, -0.98]) drive.add(tube([x - 0.035, 0, 0], [x + 0.035, 0, 0], 0.0098, ZINC, 14));       // couplings
  drive.add(tube([end - 0.02, 0, 0], [end + 0.05, 0, 0], 0.013, ROD, 16), tube([end - 0.012, 0, 0], [end - 0.012, WL, 0], 0.0085, ROD, 14), tube([end - 0.012, WL, 0], [end - 0.15, WL, 0], 0.0085, ROD, 14), tube([end - 0.05, WL, 0], [end - 0.15, WL, 0], 0.0135, BLACK, 16));
  shadows(root);
  // h = height of the head that carries the axle; turn = handle angle (radians)
  function pose(h, turn = 0) { const up = Math.max(0, h - 0.2); outer.position.y = 0.045 + Math.min(0.12, up * 0.55); inner.position.y = h - 0.158; drive.rotation.x = turn; }
  return { root, pose, moving: [outer, inner, drive], handleEnd: [end - 0.25, 0.1] };
}
export function makeChock() {
  const g = new THREE.Group(), M = new THREE.MeshStandardMaterial({ color: '#f07d1a', roughness: 0.74 });
  const face = rr(9, i => { const t = i / 8, a = 1.35 * t; return [0.13 - 0.2 * Math.sin(a) * 0.98 + 0.005, 0.012 + 0.2 * (1 - Math.cos(a))]; });
  g.add(sidePlate([[-0.13, 0], [0.135, 0], ...face, [-0.1, 0.165], [-0.125, 0.15]], -0.085, 0.085, M, [circle(-0.075, 0.075, 0.022)], 0.006));
  for (let i = 1; i < 8; i++) { const [x, y] = face[i]; g.add(tube([x, y, -0.078], [x, y, 0.078], 0.0055, M, 8)); }
  g.add(rbox(-0.13, 0.13, 0, 0.008, -0.092, 0.092, BLACK, 0.003));
  const pts = [[-0.075, 0.075, 0.08], [-0.13, 0.05, 0.14], [-0.2, 0.012, 0.16], [-0.3, 0.012, 0.1], [-0.34, 0.012, 0.2]].map(p => new THREE.Vector3(...p));
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 30, 0.006, 8), mat('#e8c23c', { rough: 0.9 })));
  return shadows(g);
}
export function makeWrench() {                               // wheel wrench from the truck kit; socket opening at z = 0, bar along +x
  const g = new THREE.Group(), W = phys('#33383d', { metalness: 0.75, roughness: 0.4 });
  g.add(tube([0, 0, 0], [0, 0, 0.045], 0.0185, W, 28), tube([0, 0, 0.045], [0, 0, 0.075], 0.0125, W, 20));
  const c = new THREE.CatmullRomCurve3([[0, 0, 0.07], [0.004, 0, 0.088], [0.022, 0, 0.098], [0.06, 0, 0.1], [0.4, 0, 0.1]].map(p => new THREE.Vector3(...p)));
  g.add(new THREE.Mesh(new THREE.TubeGeometry(c, 50, 0.0095, 14), W));
  g.add(tube([0.395, 0, 0.1], [0.42, 0, 0.1], 0.0125, W, 16), rbox(0.415, 0.45, -0.011, 0.011, 0.096, 0.104, W, 0.003, 2));   // flattened tip for wheel covers
  return shadows(g);
}
export function makeToolBag() {                              // vinyl tool roll, opened on the ground, to keep the nuts out of the gravel
  const g = new THREE.Group(), V = mat('#2a3442', { rough: 0.92 }), E = mat('#d8752a', { rough: 0.8 });
  g.add(rbox(-0.33, 0.33, 0, 0.007, -0.17, 0.17, V, 0.003, 2), rbox(-0.33, 0.33, 0.004, 0.0095, -0.17, -0.158, E, 0.002, 1), rbox(-0.33, 0.33, 0.004, 0.0095, 0.158, 0.17, E, 0.002, 1));
  for (const x of [-0.12, 0.1]) g.add(rbox(x - 0.002, x + 0.002, 0.004, 0.0085, -0.15, 0.15, E, 0.001, 1));
  return shadows(g);
}
/** Six nuts as one mesh, for the wheels that never come off. */
export function makeNutRing() {
  makeNut();
  const g = mergeGeometries(Array.from({ length: 6 }, (_, i) => { const [x, y] = lugAt(i); return nutGeo.clone().translate(x, y, FACE + 0.002); }));
  const m = new THREE.Mesh(g, CHROME); m.castShadow = true; return m;
}
