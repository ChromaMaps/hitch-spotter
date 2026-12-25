// The inside of the cab: smooth, rounded parts, unlike the blocky outside. Built in the body frame of truck.js:
// x to the right (passenger), y up, -z forward. The driver sits at x = -0.45 with eyes near y = 1.69, z = -0.19.
import * as THREE from 'three';
import { mat, rbox as kitBox, tube, wire, circle } from './kit.js';

const V2 = p => new THREE.Vector2(...p), PI = Math.PI;
const PAD = mat('#24292e', { rough: 0.92 }), SOFT = mat('#30373d', { rough: 0.85 }), PANEL = mat('#4b535a', { rough: 0.78 }), DARK = mat('#14181b', { rough: 0.6 }), GLOSS = mat('#0d1013', { rough: 0.22 });
const HIDE = mat('#3d444a', { rough: 0.62 }), HIDE2 = mat('#545d64', { rough: 0.7 }), SEAM = mat('#8d989f', { rough: 0.8 }), CLOTH = mat('#cfccc2', { rough: 0.95 }), MAT = mat('#1b1f22', { rough: 0.98 });
const TRIM = mat('#b4bcc1', { rough: 0.32, metal: 0.8 }), STEEL = mat('#c9cfd3', { rough: 0.22, metal: 0.9 }), LIT = mat('#4fd1c5', { rough: 0.4, emissive: '#1f7f77' });

/** Rounded box; small corners get fewer steps, since nobody can see them and every triangle is drawn again for shadows and mirrors. */
const rbox = (x0, x1, y0, y1, z0, z1, m, r = 0.03, seg = 2) => kitBox(x0, x1, y0, y1, z0, z1, m, r, Math.min(seg, r < 0.01 ? 1 : r < 0.025 ? 2 : r < 0.045 ? 3 : 4));

/** Outline in (depth z, height y), run from x0 to x1. */
function run(pts, x0, x1, m, bevel = 0.012) {
  const s = new THREE.Shape(new THREE.CatmullRomCurve3(pts.map(([z, y]) => new THREE.Vector3(z, y, 0)), true, 'catmullrom', 0.25).getPoints(56).map(v => new THREE.Vector2(v.x, v.y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: x1 - x0 - 2 * bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3 }); g.rotateY(-PI / 2); g.translate(x1 - bevel, 0, 0);
  const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; return o;
}
const lathe = (pts, m, x, y, z, seg = 32) => { const o = new THREE.Mesh(new THREE.LatheGeometry(pts.map(V2), seg), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o; };
const ringZ = (r, t, m, x, y, z) => { const o = new THREE.Mesh(new THREE.TorusGeometry(r, t, 10, 40), m); o.position.set(x, y, z); return o; };
function knob(x, y, z, r, m = DARK) { const g = new THREE.Group(); g.add(tube([x, y, z], [x, y, z + 0.024], r, m, 28), ringZ(r, 0.0022, TRIM, x, y, z + 0.022), rbox(x - 0.0015, x + 0.0015, y + r * 0.35, y + r * 0.85, z + 0.022, z + 0.0255, SEAM, 0.0005, 1)); return g; }
function vent(x, y, z, w = 0.125, h = 0.062) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.x = -0.12;
  g.add(rbox(-w / 2, w / 2, -h / 2, h / 2, -0.012, 0.006, TRIM, 0.018, 5), rbox(-w / 2 + 0.005, w / 2 - 0.005, -h / 2 + 0.005, h / 2 - 0.005, -0.008, 0.0085, GLOSS, 0.015, 5));
  for (let i = -1; i <= 1; i++) g.add(rbox(-w / 2 + 0.012, w / 2 - 0.012, i * 0.0145 - 0.0018, i * 0.0145 + 0.0018, 0.006, 0.0135, SOFT, 0.0015, 1)); g.add(rbox(-0.006, 0.006, -0.009, 0.009, 0.009, 0.018, TRIM, 0.003, 2)); return g;
}
function seat(x) {
  const g = new THREE.Group(); g.position.x = x;
  g.add(rbox(-0.2, 0.2, 0.8, 0.88, -0.42, 0.04, DARK, 0.02), rbox(-0.27, 0.27, 0.86, 1.0, -0.47, 0.08, HIDE, 0.06, 5), rbox(-0.17, 0.17, 0.93, 1.018, -0.45, 0.05, HIDE2, 0.035, 5));
  for (const s of [-1, 1]) g.add(rbox(s * 0.19, s * 0.29, 0.9, 1.055, -0.44, 0.06, HIDE, 0.045, 5), tube([s * 0.172, 1.017, -0.42], [s * 0.172, 1.017, 0.02], 0.003, SEAM, 6));
  for (const z of [-0.3, -0.16]) g.add(tube([-0.165, 1.0175, z], [0.165, 1.0175, z], 0.0026, SEAM, 6));
  const b = new THREE.Group(); b.position.set(0, 0.98, 0.09); b.rotation.x = 0.1; g.add(b);                    // backrest, leaned back a little
  b.add(rbox(-0.26, 0.26, 0, 0.67, 0, 0.14, HIDE, 0.065, 6), rbox(-0.16, 0.16, 0.06, 0.6, -0.022, 0.06, HIDE2, 0.035, 5));
  for (const s of [-1, 1]) b.add(rbox(s * 0.17, s * 0.28, 0.04, 0.55, -0.055, 0.1, HIDE, 0.05, 5), tube([s * 0.163, 0.08, -0.021], [s * 0.163, 0.58, -0.021], 0.003, SEAM, 6), tube([s * 0.07, 0.64, 0.075], [s * 0.07, 0.76, 0.075], 0.008, STEEL, 12));
  for (const y of [0.2, 0.34, 0.48]) b.add(tube([-0.155, y, -0.0215], [0.155, y, -0.0215], 0.0026, SEAM, 6));
  b.add(rbox(-0.14, 0.14, 0.7, 0.875, 0.015, 0.125, HIDE, 0.05, 6)); return g;
}
function door(s) {
  const g = new THREE.Group(), X = (a, b, ...r) => rbox(s * a, s * b, ...r);
  g.add(X(0.875, 0.93, 0.8, 1.56, -1.3, 0.5, PANEL, 0.02, 3), X(0.855, 0.92, 1.44, 1.575, -1.2, 0.48, PAD, 0.028, 5), X(0.862, 0.9, 1.08, 1.4, -0.92, 0.26, HIDE, 0.018, 4), tube([s * 0.866, 1.425, -1.03], [s * 0.866, 1.425, 0.33], 0.004, TRIM, 8));
  g.add(X(0.79, 0.895, 1.325, 1.385, -0.66, 0.06, HIDE2, 0.027, 5), X(0.8, 0.88, 1.372, 1.392, -0.62, -0.36, GLOSS, 0.008, 3)); for (const z of [-0.57, -0.51, -0.45, -0.4]) g.add(X(0.825, 0.852, 1.388, 1.4, z - 0.017, z + 0.017, DARK, 0.004, 2));
  g.add(wire([[s * 0.868, 1.475, -0.66], [s * 0.838, 1.478, -0.645], [s * 0.838, 1.478, -0.54], [s * 0.868, 1.475, -0.525]], 0.008, TRIM, 24));                // latch handle
  const sp = lathe([[0, 0.004], [0.07, 0.006], [0.082, 0]], DARK, s * 0.862, 1.0, -0.76, 36); sp.rotation.z = s * PI / 2; g.add(sp); const sr = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.004, 8, 40), TRIM); sr.rotation.y = PI / 2; sr.position.set(s * 0.861, 1.0, -0.76); g.add(sr);
  g.add(X(0.835, 0.88, 0.86, 0.97, -0.6, 0.22, SOFT, 0.02, 4)); return g;
}

export function makeCab() {
  const g = new THREE.Group();
  // ---- dash: a soft pad on top, a lighter panel below, one bright strip across
  g.add(run([[-1.37, 1.44], [-1.37, 1.575], [-1.24, 1.605], [-1.08, 1.603], [-0.985, 1.585], [-0.962, 1.548], [-0.985, 1.505], [-1.1, 1.46]], -0.91, 0.91, PAD));
  g.add(run([[-1.3, 1.14], [-1.3, 1.5], [-1.05, 1.51], [-0.992, 1.48], [-0.982, 1.4], [-1.0, 1.3], [-1.06, 1.2], [-1.16, 1.13]], -0.905, 0.905, PANEL));
  for (const [a, b] of [[-0.87, -0.7], [0.25, 0.87]]) g.add(rbox(a, b, 1.492, 1.504, -0.992, -0.972, TRIM, 0.005, 3));
  for (const x of [-0.78, 0.8, -0.22, 0.3]) g.add(vent(x, 1.445, -0.972));
  // gauge hood
  { const o = new THREE.Shape(), r = 0.07, w = 0.258, y0 = -0.085, y1 = 0.095; o.moveTo(-w, y0); o.lineTo(-w, y1 - r); o.quadraticCurveTo(-w, y1, -w + r, y1 + 0.006); o.lineTo(w - r, y1 + 0.006); o.quadraticCurveTo(w, y1, w, y1 - r); o.lineTo(w, y0); o.closePath();
    const h = new THREE.Path(), a = 0.233, b = 0.07, q = 0.03; h.moveTo(-a, -b); h.lineTo(-a, b - q); h.quadraticCurveTo(-a, b, -a + q, b); h.lineTo(a - q, b); h.quadraticCurveTo(a, b, a, b - q); h.lineTo(a, -b); h.closePath(); o.holes.push(h);
    const m = new THREE.Mesh(new THREE.ExtrudeGeometry(o, { depth: 0.13, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.008, bevelSegments: 4, curveSegments: 14 }), PAD); m.position.set(-0.45, 1.588, -1.02); m.rotation.x = -0.12; m.castShadow = m.receiveShadow = true; g.add(m, rbox(-0.7, -0.2, 1.5, 1.665, -1.03, -0.958, GLOSS, 0.012, 3)); }
  // ---- centre stack: climate and switches under the screen
  g.add(rbox(-0.205, 0.205, 1.13, 1.42, -1.08, -0.958, SOFT, 0.03, 5), rbox(-0.185, 0.185, 1.3, 1.385, -0.98, -0.952, GLOSS, 0.012, 4), rbox(-0.06, 0.06, 1.33, 1.358, -0.956, -0.9505, LIT, 0.004, 2));
  for (const x of [-0.13, 0.13]) g.add(knob(x, 1.343, -0.955, 0.026)); for (let i = 0; i < 6; i++) g.add(rbox(-0.158 + i * 0.055, -0.115 + i * 0.055, 1.245, 1.275, -0.965, -0.949, i === 2 ? mat('#c23a2c', { rough: 0.5 }) : DARK, 0.006, 3));
  g.add(knob(-0.135, 1.19, -0.958, 0.028, SOFT));                                                               // 4x4 dial
  g.add(rbox(-0.34, -0.25, 1.235, 1.285, -1.02, -0.95, DARK, 0.01, 4), rbox(-0.325, -0.285, 1.263, 1.275, -0.955, -0.9485, LIT, 0.002, 1), rbox(-0.279, -0.262, 1.243, 1.276, -0.955, -0.94, TRIM, 0.004, 2));   // trailer brake controller
  // glove box
  g.add(rbox(0.36, 0.86, 1.17, 1.39, -1.05, -0.975, HIDE, 0.022, 5), rbox(0.565, 0.655, 1.345, 1.365, -0.98, -0.965, TRIM, 0.006, 3)); g.add(rbox(-0.86, -0.44, 1.13, 1.2, -1.12, -1.02, SOFT, 0.03, 4));
  // two-way radio and its handset
  g.add(rbox(0.225, 0.35, 1.2, 1.255, -1.03, -0.93, DARK, 0.008, 4), rbox(0.24, 0.305, 1.217, 1.242, -0.934, -0.9285, mat('#2aff6a', { rough: 0.4, emissive: '#127a33' }), 0.002, 1), knob(0.329, 1.229, -0.932, 0.011));
  g.add(rbox(0.36, 0.41, 1.25, 1.345, -0.978, -0.94, DARK, 0.014, 5), rbox(0.372, 0.398, 1.3, 1.33, -0.942, -0.937, SOFT, 0.004, 2));
  { const c = []; for (let i = 0; i <= 150; i++) { const t = i / 150, a = t * PI * 26; c.push([0.385 - t * 0.055 + Math.cos(a) * 0.007, 1.25 - Math.sin(t * PI) * 0.1 - t * 0.03, -0.94 + Math.sin(a) * 0.007]); } g.add(wire(c, 0.0022, DARK, 300)); }
  // ---- console, armrest, cups
  g.add(rbox(-0.165, 0.165, 0.79, 1.115, -1.0, 0.12, SOFT, 0.045, 5), rbox(-0.13, 0.13, 1.105, 1.124, -0.86, -0.29, GLOSS, 0.014, 4), rbox(-0.158, 0.158, 1.1, 1.185, -0.25, 0.12, HIDE, 0.036, 6)); for (const s of [-1, 1]) g.add(tube([s * 0.115, 1.184, -0.22], [s * 0.115, 1.184, 0.09], 0.0028, SEAM, 6));
  for (const x of [-0.068, 0.068]) { const r = ringZ(0.048, 0.005, TRIM, x, 1.124, -0.37); r.rotation.x = PI / 2; g.add(r, lathe([[0, 0], [0.045, 0]], DARK, x, 1.1255, -0.37)); }
  g.add(lathe([[0, 0], [0.034, 0], [0.036, 0.006], [0.041, 0.13], [0.041, 0.138], [0.036, 0.14]], STEEL, -0.068, 1.1, -0.37), lathe([[0.0425, 0], [0.043, 0.012], [0.038, 0.02], [0.012, 0.022], [0, 0.022]], DARK, -0.068, 1.238, -0.37));            // travel mug
  // ---- column, stalks, pedals
  g.add(tube([-0.45, 1.42, -1.04], [-0.45, 1.488, -0.8], 0.038, SOFT, 26), tube([-0.45, 1.47, -0.86], [-0.45, 1.492, -0.785], 0.047, DARK, 28));
  for (const s of [-1, 1]) g.add(tube([-0.45 + s * 0.03, 1.488, -0.83], [-0.45 + s * 0.17, 1.51, -0.82], 0.0065, DARK, 12), tube([-0.45 + s * 0.13, 1.504, -0.822], [-0.45 + s * 0.178, 1.511, -0.82], 0.0095, SOFT, 14));
  g.add(rbox(-0.5, -0.36, 0.93, 1.0, -1.17, -1.145, MAT, 0.01, 3), tube([-0.43, 0.97, -1.17], [-0.43, 1.22, -1.24], 0.009, STEEL), rbox(-0.31, -0.25, 0.86, 1.02, -1.19, -1.17, MAT, 0.01, 3), rbox(-0.81, -0.71, 0.82, 1.0, -1.21, -1.18, MAT, 0.012, 3));
  g.add(seat(-0.45), seat(0.45), door(-1), door(1));
  // ---- roof lining, visors, map lights, mirror housing
  g.add(rbox(-0.9, 0.9, 2.17, 2.196, -1.0, 0.58, CLOTH, 0.012, 3), rbox(-0.1, 0.1, 2.128, 2.18, -0.94, -0.58, PANEL, 0.022, 5)); for (const x of [-0.045, 0.045]) g.add(lathe([[0, 0], [0.02, 0.001], [0.024, 0.006]], mat('#fff3d2', { rough: 0.4, emissive: '#8f7c46' }), x, 2.125, -0.83, 24));
  for (const x of [-0.46, 0.46]) g.add(rbox(x - 0.24, x + 0.24, 2.14, 2.162, -1.04, -0.86, CLOTH, 0.01, 4), tube([x - 0.21, 2.158, -1.035], [x + 0.21, 2.158, -1.035], 0.006, TRIM, 10));
  g.add(rbox(-0.118, 0.118, 2.044, 2.116, -1.062, -1.027, DARK, 0.017, 6), tube([0, 2.1, -1.05], [0, 2.17, -1.02], 0.009, DARK, 14));
  for (const s of [-1, 1]) {
    g.add(wire([[s * 0.85, 2.13, -0.2], [s * 0.83, 2.095, -0.19], [s * 0.83, 2.09, 0.0], [s * 0.85, 2.13, 0.01]], 0.011, PANEL, 30));                                  // grab handle
    const belt = rbox(s * 0.862, s * 0.872, 1.1, 2.0, -0.318, -0.272, DARK, 0.003, 1); belt.rotation.x = -0.05; g.add(belt, rbox(s * 0.858, s * 0.892, 1.93, 2.03, -0.33, -0.27, PANEL, 0.012, 4));
    const mt = rbox(s * 0.45 - 0.29, s * 0.45 + 0.29, 0.782, 0.796, -1.12, -0.44, MAT, 0.006, 2); g.add(mt); for (let i = 0; i < 9; i++) g.add(rbox(s * 0.45 - 0.24, s * 0.45 + 0.24, 0.794, 0.801, -1.06 + i * 0.07, -1.04 + i * 0.07, MAT, 0.003, 1));
  }
  // ---- things a crew leaves around: field book, hard hat, clipboard
  { const b = rbox(-0.065, 0.065, 0, 0.016, -0.09, 0.09, mat('#f2c300', { rough: 0.7 }), 0.004, 2); b.position.set(0.6, 1.612, -1.14); b.rotation.set(0.02, 0.5, 0); g.add(b); }
  { const Y = mat('#f2c300', { rough: 0.34 }), h = new THREE.Group(); h.position.set(0.45, 1.02, -0.16); h.rotation.set(-0.06, 0.5, 0); g.add(h);
    const d = lathe([[0.136, 0], [0.137, 0.03], [0.13, 0.075], [0.107, 0.118], [0.068, 0.144], [0, 0.153]], Y, 0, 0.008, 0, 44); d.scale.z = 1.16; const br = lathe([[0.13, 0.004], [0.158, 0], [0.163, 0.004], [0.158, 0.01], [0.13, 0.014]], Y, 0, 0, -0.012, 44); br.scale.z = 1.2; h.add(d, br);
    const c = []; for (let i = 0; i <= 14; i++) { const a = PI * (0.12 + i / 14 * 0.76); c.push([0, 0.012 + Math.sin(a) * 0.15, -Math.cos(a) * 0.156]); } for (const x of [-0.022, 0, 0.022]) h.add(wire(c.map(q => [x, q[1], q[2]]), 0.008, Y, 40)); }
  { const c = new THREE.Group(); c.position.set(0.43, 1.03, -0.4); c.rotation.set(0.03, -0.2, 0); g.add(c); c.add(rbox(-0.115, 0.115, 0, 0.006, -0.02, 0.29, mat('#8b5e34', { rough: 0.75 }), 0.003, 2), rbox(-0.1, 0.1, 0.005, 0.0085, -0.0, 0.275, mat('#f4f3ec', { rough: 0.9 }), 0.001, 1), rbox(-0.045, 0.045, 0.006, 0.018, -0.018, 0.012, STEEL, 0.005, 3)); c.rotation.y = -0.2; c.position.z = -0.62; }

  // ---- steering wheel
  const steer = new THREE.Group(), sw = new THREE.Mesh(new THREE.TorusGeometry(0.187, 0.0165, 12, 56), HIDE); sw.castShadow = true; steer.add(sw);
  for (const a of [0.35, PI - 0.35]) { const o = new THREE.Mesh(new THREE.TorusGeometry(0.187, 0.0185, 12, 10, 0.5), PAD); o.rotation.z = a - 0.25; steer.add(o); }                                   // thumb grips
  for (const s of [-1, 1]) steer.add(rbox(s * 0.055, s * 0.182, -0.024, 0.022, -0.016, 0.004, SOFT, 0.012, 5), rbox(s * 0.075, s * 0.13, -0.014, 0.014, 0, 0.0085, GLOSS, 0.008, 4), tube([s * 0.09, 0, 0.007], [s * 0.09, 0, 0.0115], 0.006, TRIM, 16), tube([s * 0.115, 0, 0.007], [s * 0.115, 0, 0.0115], 0.006, TRIM, 16));
  for (const x of [-0.024, 0.024]) steer.add(tube([x, -0.04, -0.008], [x * 1.4, -0.178, -0.004], 0.009, TRIM, 14));
  { const c = circle(0, 0, 1, 40).map(([x, y]) => [Math.sign(x) * Math.abs(x) ** 0.75 * 0.074, Math.sign(y) * Math.abs(y) ** 0.75 * 0.057]), o = new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape(c.map(V2)), { depth: 0.018, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.014, bevelSegments: 6 }), SOFT); o.position.z = -0.012; o.castShadow = true; steer.add(o, ringZ(0.017, 0.0022, TRIM, 0, 0, 0.0205)); }
  // ---- shifter: boot, rod, knob
  const shift = new THREE.Group(); shift.add(lathe([[0.056, 0], [0.05, 0.012], [0.034, 0.032], [0.026, 0.045], [0.017, 0.066], [0.011, 0.07]], HIDE, 0, 0, 0), tube([0, 0.05, 0], [0, 0.17, 0], 0.0075, STEEL, 16), lathe([[0, 0], [0.015, 0.002], [0.024, 0.02], [0.027, 0.045], [0.023, 0.064], [0.012, 0.073], [0, 0.074]], PAD, 0, 0.155, 0), ringZ(0.0245, 0.002, TRIM, 0, 0.176, 0)); shift.children[3].rotation.x = PI / 2;
  return { root: g, steer, shift };
}
