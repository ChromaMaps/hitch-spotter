// Deck trailer with an ATV, smooth low-poly. Every part the hookup checklist touches is its own
// moving piece, posed each frame from the sim (S.hook, hookGeom): coupler and latch, latch pin,
// jack (tube, leg, foot, crank, stowed swing), safety chains, light cord, tail lights.
// Local frame = the sim's trailer frame: origin on the ground under the coupler, +X toward the
// truck, +Y up, +Z right. The tongue drops about the axle as the jack is cranked, as in the sim.
import * as THREE from 'three';
import { mat, ownMat, PAL, rbox, tube, wheel, shadows, beam, plate, sidePlate, profile, circle, hex, wire } from './kit.js';
import { TR } from '../../sim/constants.js';

const AXLE = TR.axle;            // -3.75
// Hookup hardware, in the trailer frame (x toward the truck, y up, z right). Real sizes: 3x2" tongue rails,
// 2-5/16" coupler, 2000 lb swivel jack, 1/4" chain with grab hooks, 7-way RV plug.
const SOCK_Y = 0.67;             // coupler ball-socket centre; on the 0.57 m ball once the tongue has dropped HK.SEAT
const RAIL_Y0 = 0.582, RAIL_Y1 = 0.45;   // tongue rail centre height at the apex (x -0.08) and at the frame (x -1.38)
const rail = { z: x => 0.03 + 0.77 * (-0.08 - x) / 1.3, y: x => RAIL_Y0 + (RAIL_Y1 - RAIL_Y0) * (-0.08 - x) / 1.3 };
const JX = -0.5, JY = 0.34, PIV_Y = rail.y(-0.5);   // jack on the passenger rail, swivels about z
const CH_X = -0.42;              // safety-chain anchors under the rails
const CORD_E = [-0.34, -0.17, 0.51], PLUG_H = [-0.9, -0.585, 0.5];   // cord leaves the rail here; plug holder
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const at = (o, x, y, z) => { o.position.set(x, y, z); return o; };

// grab hook with an eye at the origin, the bend about 5 cm along +x (its hook opens downward)
function makeHook(m) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.TorusGeometry(0.009, 0.004, 6, 12), m));
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0.008, 0, 0), V(0.035, 0, 0), V(0.055, -0.006, 0), V(0.062, -0.022, 0), V(0.05, -0.036, 0), V(0.032, -0.03, 0), V(0.028, -0.018, 0)]), 20, 0.0065, 8), m));
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}

export function makeTrailer() {
  const root = new THREE.Group(); root.name = 'trailer';
  const body = new THREE.Group(); root.add(body);          // pitched about the axle by the tongue drop
  const S1 = mat(PAL.steel, { rough: 0.5, metal: 0.35 }), S2 = mat(PAL.steelDark, { rough: 0.55, metal: 0.3 });
  const W1 = mat(PAL.wood, { rough: 0.85 }), W2 = mat(PAL.woodDark, { rough: 0.85 });

  // ---- frame, deck, rails ----
  for (const z of [-0.8, 0.8]) body.add(rbox(-5.45, -1.35, 0.3, 0.5, z - 0.05, z + 0.05, S2, 0.02));
  for (let x = -5.3; x < -1.4; x += 0.65) body.add(rbox(x - 0.04, x + 0.04, 0.32, 0.48, -0.8, 0.8, S2, 0.015));
  for (let i = 0; i < 8; i++) body.add(rbox(-5.5, -1.32, 0.5, 0.58, -1 + i * 0.25 + 0.005, -0.75 + i * 0.25 - 0.005, i % 2 ? W2 : W1, 0.012));
  for (const z of [-0.96, 0.96]) body.add(rbox(-5.5, -1.36, 0.58, 0.82, z - 0.04, z + 0.04, S1, 0.02));
  body.add(rbox(-1.4, -1.32, 0.58, 1.0, -1.0, 1.0, S1, 0.02));                                    // front rail
  body.add(rbox(-2.0, -1.44, 0.6, 1.0, -0.8, 0.8, mat('#46525f', { rough: 0.55, metal: 0.2 }), 0.04)); // toolbox
  const gate = new THREE.Group(); gate.position.set(-5.5, 0.6, 0); body.add(gate);                  // ramp gate
  gate.add(rbox(-0.07, 0, 0, 0.78, -0.98, 0.98, mat('#7f8b97', { rough: 0.5, metal: 0.3 }), 0.02));
  for (let i = 0; i < 6; i++) gate.add(rbox(-0.075, -0.06, 0.06 + i * 0.13, 0.08 + i * 0.13, -0.95, 0.95, S2, 0.005));
  // ---- running gear: fenders and a tandem axle under them ----
  const wheels = [];
  for (const z of [-1, 1]) {
    for (const x of [AXLE - 0.36, AXLE + 0.36]) { const w = wheel(0.33, 0.22); w.position.set(x, 0.33, z * 1.13); if (z < 0) w.rotation.y = Math.PI; root.add(w); wheels.push(w); }
    const fender = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.3, 20, 1, true, -Math.PI / 2, Math.PI), mat('#8a96a3', { rough: 0.45, metal: 0.3, side: THREE.DoubleSide }));
    fender.rotation.x = Math.PI / 2; fender.position.set(AXLE, 0.18, z * 1.13); fender.scale.set(1, 1, 1); body.add(fender);
  }
  body.add(rbox(AXLE - 0.05, AXLE + 0.05, 0.25, 0.32, -1.1, 1.1, S2, 0.02));
  // ---- tail lights ----
  const tail = {};
  for (const s of [-1, 1]) { tail[s] = rbox(-5.6, -5.55, 0.66, 0.74, s * 0.72, s * 0.94, ownMat(PAL.lampRed, { rough: 0.3 }), 0.02); body.add(tail[s]); }
  // ---- A-frame tongue: 3x2" tube rails from the coupler apex down to the frame ----
  const BLK = mat('#1b1e22', { rough: 0.55, metal: 0.25 }), ZN = mat('#bfc5cb', { rough: 0.32, metal: 0.8 });
  for (const s of [-1, 1]) body.add(beam([-0.08, RAIL_Y0, s * 0.03], [-1.38, RAIL_Y1, s * 0.8], 0.05, 0.076, S2, 0.006));
  body.add(beam([-1.1, rail.y(-1.1) - 0.02, -rail.z(-1.1)], [-1.1, rail.y(-1.1) - 0.02, rail.z(-1.1)], 0.05, 0.05, S2, 0.005));   // cross brace
  // ---- A-frame coupler, 2-5/16": stamped zinc Posi-Lock housing with push-down trigger latch & integrated safety lock pin ----
  const coupler = new THREE.Group(); body.add(coupler);
  const SY = SOCK_Y;
  const ZN_BODY = mat('#c8cfd4', { rough: 0.28, metal: 0.82 });
  const ZN_DARK = mat('#9ca5ad', { rough: 0.36, metal: 0.78 });
  // stamped steel body + rounded ball cap dome
  coupler.add(profile([[0.045, SY - 0.015], [0.062, SY + 0.008], [0.064, SY + 0.032], [0.052, SY + 0.056], [0.028, SY + 0.066], [-0.11, SY + 0.066], [-0.19, SY + 0.054],
    [-0.27, SY + 0.024], [-0.34, SY - 0.002], [-0.34, SY - 0.045], [-0.072, SY - 0.045], [-0.045, SY - 0.015]], 0.114, 0, ZN_BODY, 0.009));
  // rolled lower lip flange around the ball socket
  coupler.add(plate([[0.068, -0.058], [0.068, 0.058], [-0.08, 0.068], [-0.34, 0.064], [-0.34, -0.064], [-0.08, -0.068]], SY - 0.048, SY - 0.038, ZN_DARK, [], 0.002));
  // dark mounting wings welded onto the A-frame rails
  coupler.add(plate([[-0.14, -0.062], [-0.36, -0.22], [-0.42, -0.22], [-0.42, 0.22], [-0.36, 0.22], [-0.14, 0.062]], SY - 0.054, SY - 0.046, BLK, [], 0.002));
  for (const s of [-1, 1]) for (const x of [-0.22, -0.32]) {                                       // hex bolts + washers through stamped sides
    const w = hex(0.016, 0.004, ZN); w.rotation.x = Math.PI / 2; w.position.set(x, SY - 0.016, s * 0.061); coupler.add(w);
    const b = hex(0.012, 0.012, ZN); b.rotation.x = Math.PI / 2; b.position.set(x, SY - 0.016, s * 0.066); coupler.add(b);
  }
  for (const s of [-1, 1]) { const b = hex(0.011, 0.012, ZN); b.position.set(-0.39, SY - 0.04, s * 0.19); coupler.add(b); }
  const cup = new THREE.Mesh(new THREE.SphereGeometry(0.031, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat('#0c0d0f', { rough: 0.7, side: THREE.DoubleSide }));
  cup.position.set(0, SY, 0); coupler.add(cup);                                                    // ball socket, open downward
  // front lock-saddle plate & low side ears (matching the stamped Posi-Lock style in the screenshot)
  coupler.add(rbox(-0.145, -0.032, SY + 0.062, SY + 0.072, -0.046, 0.046, ZN_DARK, 0.004));
  for (const z of [-0.036, 0.036]) coupler.add(sidePlate([[-0.125, SY + 0.068], [-0.045, SY + 0.068], [-0.038, SY + 0.098], [-0.078, SY + 0.106], [-0.12, SY + 0.096]], z - 0.0045, z + 0.0045, ZN_BODY, [circle(-0.088, SY + 0.085, 0.0068, 12)]));
  // push-and-lock Posi-Lock trigger lever: snaps flat down into the saddle when latched, lifts modestly when open
  const latch = new THREE.Group(); latch.position.set(-0.056, SY + 0.078, 0); body.add(latch);
  latch.add(rbox(-0.072, 0.014, -0.006, 0.022, -0.028, 0.028, ZN_BODY, 0.006));                    // sculpted thumb trigger body
  latch.add(rbox(-0.086, -0.058, 0.008, 0.032, -0.031, 0.031, ZN_DARK, 0.005));                    // ridged thumb push pad
  latch.add(rbox(-0.056, -0.012, -0.018, 0.0, -0.026, 0.026, ZN_DARK, 0.003));                     // internal jaw link
  latch.add(tube([0, 0, -0.042], [0, 0, 0.042], 0.0058, ZN));                                      // pivot rivet
  // safety lock pin: slides through both side ears, then its wire bail swings over the latch. One moving piece, axis along z,
  // stored in a clip on the driver's side of the housing until it is needed.
  const pin = new THREE.Group(), bail = new THREE.Group(); body.add(pin); pin.add(bail);
  pin.add(tube([0, 0, -0.052], [0, 0, 0.052], 0.0058, ZN), tube([0, 0, -0.052], [0, 0, -0.062], 0.010, ZN));
  bail.position.set(0, 0, -0.058);
  bail.add(wire([[0, 0, 0], [0, 0.033, 0.014], [0, 0.039, 0.058], [0, 0.033, 0.102], [0, 0, 0.110]], 0.0024, ZN, 26));
  const PIN_Q = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), Math.PI / 2), PIN_0 = new THREE.Quaternion();
  const PIN_PATH = [[0, V(-0.09, SY + 0.054, -0.078)], [0.16, V(-0.09, SY + 0.066, -0.13)], [0.42, V(-0.088, SY + 0.085, -0.205)], [0.5, V(-0.088, SY + 0.085, -0.205)], [0.8, V(-0.088, SY + 0.085, 0)], [1, V(-0.088, SY + 0.085, 0)]];
  body.add(rbox(-0.112, -0.068, SY + 0.046, SY + 0.05, -0.084, -0.066, ZN_DARK, 0.002));            // storage clip
  // safety-chain anchors under each rail
  for (const s of [-1, 1]) {
    const x = CH_X, z = s * rail.z(x), y = rail.y(x) - 0.038;
    body.add(sidePlate([[x - 0.03, y], [x + 0.03, y], [x + 0.022, y - 0.035], [x - 0.022, y - 0.035]], z - 0.004, z + 0.004, BLK, [circle(x, y - 0.019, 0.009, 12)]));
    body.add(rbox(-0.80, -0.76, rail.y(-0.78) - 0.03, rail.y(-0.78) + 0.01, s * (rail.z(-0.78) + 0.025), s * (rail.z(-0.78) + 0.034), BLK, 0.003));   // storage tab
  }
  // ---- swivel side-wind jack (2000 lb) on the passenger rail ----
  body.add(rbox(JX - 0.05, JX + 0.05, rail.y(JX) - 0.045, rail.y(JX) + 0.045, rail.z(JX) + 0.025, rail.z(JX) + 0.033, BLK, 0.004));   // weld plate
  body.add(tube([JX, PIV_Y, rail.z(JX) + 0.03], [JX, PIV_Y, JY - 0.028], 0.03, BLK, 18));                                           // swivel
  body.add(tube([JX, PIV_Y + 0.03, rail.z(JX) + 0.045], [JX, PIV_Y + 0.07, rail.z(JX) + 0.045], 0.006, ZN));                       // pull pin
  body.add(tube([JX, PIV_Y + 0.07, rail.z(JX) + 0.045], [JX, PIV_Y + 0.085, rail.z(JX) + 0.045], 0.012, mat(PAL.red, { rough: 0.4 })));
  const jack = new THREE.Group(); jack.position.set(JX, PIV_Y, JY); body.add(jack);
  jack.add(tube([0, -0.09, 0], [0, 0.35, 0], 0.028, BLK, 20));                                       // outer tube
  jack.add(tube([0, -0.035, 0], [0, 0.035, 0], 0.036, BLK, 20));                                     // swivel clamp
  jack.add(rbox(-0.045, 0.045, 0.33, 0.43, -0.045, 0.045, BLK, 0.02));                               // gear box
  jack.add(tube([0, 0.43, 0], [0, 0.445, 0], 0.03, BLK, 18));
  jack.add(rbox(-0.0285, -0.027, 0.2, 0.27, -0.014, 0.014, mat('#d8c27c', { rough: 0.6 }), 0.001)); // rating label
  jack.add(tube([0, 0.39, 0.045], [0, 0.39, 0.075], 0.008, ZN));
  const crank = new THREE.Group(); crank.position.set(0, 0.39, 0.075); jack.add(crank);
  crank.add(rbox(-0.012, 0.14, -0.009, 0.009, -0.004, 0.004, ZN, 0.003));
  crank.add(tube([0.13, 0, 0], [0.13, 0, 0.075], 0.007, ZN));
  crank.add(tube([0.13, 0, 0.012], [0.13, 0, 0.078], 0.013, BLK));                                   // grip
  const stowLeg = new THREE.Group(); jack.add(stowLeg);                                               // retracted leg and foot, for the swing
  stowLeg.add(tube([0, -0.09, 0], [0, -0.18, 0], 0.021, ZN)); stowLeg.add(tube([0, -0.18, 0], [0, -0.195, 0], 0.065, BLK, 24));
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 1, 16), ZN); root.add(leg);
  const foot = new THREE.Group(); root.add(foot);
  foot.add(tube([0, 0, 0], [0, 0.012, 0], 0.065, BLK, 24)); foot.add(tube([0, 0.012, 0], [0, 0.04, 0], 0.03, BLK, 16));
  // how far each move has played, 0 to 1: they follow the sim at hand speed and run backwards when a step is undone
  const M = { latch: 0, pin: 0, stow: 0, chainD: 0, chainP: 0, cord: 0 }, SECS = { latch: 1.6, pin: 3.4, stow: 1.8, chainD: 4.2, chainP: 4.2, cord: 3.2 };
  const sm = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }, part = (t, a, b) => sm((t - a) / (b - a));
  const along = (path, t) => { let i = 1; while (i < path.length - 1 && t > path[i][0]) i++; const [a, p] = path[i - 1], [b, q] = path[i]; return p.clone().lerp(q, sm((t - a) / (b - a))); };
  // ---- light cord: 7-way plug, a run zip-tied along the driver rail, and a holder for the plug ----
  const cordMat = mat('#1f2226', { rough: 0.8 });
  { const pts = []; for (let x = -1.25; x <= CORD_E[0] + 0.001; x += 0.05) pts.push(V(x, rail.y(x) - 0.046, -(rail.z(x) - 0.012)));
    body.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.0075, 6), cordMat));
    for (let x = -1.15; x < CORD_E[0]; x += 0.22) { const t = new THREE.Mesh(new THREE.TorusGeometry(0.012, 0.0025, 6, 12), BLK); t.position.set(x, rail.y(x) - 0.04, -(rail.z(x) - 0.012)); t.rotation.y = Math.PI / 2 + 0.6; body.add(t); } }
  body.add(rbox(PLUG_H[0] - 0.035, PLUG_H[0] + 0.035, rail.y(PLUG_H[0]) - 0.03, rail.y(PLUG_H[0]) + 0.02, -(rail.z(PLUG_H[0]) + 0.025), -(rail.z(PLUG_H[0]) + 0.033), BLK, 0.003));
  body.add(tube([PLUG_H[0] + 0.03, PLUG_H[2], PLUG_H[1]], [PLUG_H[0] - 0.01, PLUG_H[2], PLUG_H[1]], 0.036, BLK, 20));   // holder cup
  const plug = new THREE.Group(); root.add(plug);                                                    // front face at the origin, body along -x
  plug.add(tube([0, 0, 0], [-0.07, 0, 0], 0.028, mat('#2a2d31', { rough: 0.6 }), 20));
  for (let i = 0; i < 4; i++) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.0035, 6, 20), BLK); r.rotation.y = Math.PI / 2; r.position.x = -0.03 - i * 0.012; plug.add(r); }
  { const boot = at(new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.024, 0.05, 16), BLK), -0.095, 0, 0); boot.rotation.z = Math.PI / 2; plug.add(boot); }
  plug.add(tube([0.001, 0, 0], [-0.004, 0, 0], 0.022, mat('#8a6b2c', { rough: 0.4, metal: 0.6 }), 16));   // blades
  // ---- ATV strapped on the deck ----
  const atv = new THREE.Group(); atv.position.set(-3.8, 0.58, 0); body.add(atv);
  const A = mat(PAL.atv, { rough: 0.45, metal: 0.1 });
  for (const [x, z] of [[-0.72, -0.52], [-0.72, 0.52], [0.72, -0.52], [0.72, 0.52]]) { const w = wheel(0.27, 0.22, '#6b7176'); w.position.set(x, 0.27, z); if (z < 0) w.rotation.y = Math.PI; atv.add(w); }
  atv.add(rbox(-0.9, 0.9, 0.3, 0.62, -0.4, 0.4, A, 0.12));
  atv.add(rbox(-0.55, 0.15, 0.6, 0.74, -0.22, 0.22, mat(PAL.trim, { rough: 0.8 }), 0.06));          // seat
  atv.add(rbox(0.35, 0.95, 0.58, 0.66, -0.5, 0.5, mat(PAL.trim), 0.03)); atv.add(rbox(-1.0, -0.4, 0.58, 0.66, -0.5, 0.5, mat(PAL.trim), 0.03)); // racks
  atv.add(tube([0.45, 0.62, 0], [0.4, 0.88, 0], 0.025, mat(PAL.trim))); atv.add(tube([0.4, 0.88, -0.36], [0.4, 0.88, 0.36], 0.018, mat(PAL.trim)));
  for (const z of [-0.18, 0.18]) atv.add(rbox(0.88, 0.92, 0.48, 0.56, z - 0.06, z + 0.06, mat('#fff2b8', { rough: 0.2, emissive: '#2a271a' }), 0.02));
  for (const x of [-0.55, 0.55]) atv.add(tube([x, 0.62, -0.45], [x, 0.0, -0.95], 0.008, mat('#d9a62e'))), atv.add(tube([x, 0.62, 0.45], [x, 0.0, 0.95], 0.008, mat('#d9a62e')));  // ratchet straps
  shadows(root);

  // ---- chains and cord: built from the sim each frame (they hang from the tongue to the truck) ----
  const link = new THREE.TorusGeometry(0.0115, 0.0042, 6, 14).scale(1.45, 1, 1), chainMat = mat('#c3c8ce', { rough: 0.35, metal: 0.7 });
  const mats = { D: chainMat.clone(), P: chainMat.clone() };
  const chains = { D: new THREE.InstancedMesh(link, mats.D, 90), P: new THREE.InstancedMesh(link, mats.P, 90) };
  const hooks = { D: makeHook(mats.D), P: makeHook(mats.P) };
  // while the chains are being taught, the driver's is orange and the passenger's is blue, so the crossing is easy to follow
  const PLAIN = new THREE.Color('#c3c8ce'), TINT = { D: new THREE.Color('#ff8a2b'), P: new THREE.Color('#4aa8ff') }; let tintA = 0;
  function tint(to, dt) { tintA += (to - tintA) * Math.min(1, dt * 3); for (const k in mats) { mats[k].color.lerpColors(PLAIN, TINT[k], tintA); mats[k].metalness = 0.7 - 0.45 * tintA; } }
  for (const k in chains) { chains[k].castShadow = true; root.add(chains[k], hooks[k]); }
  let cord = null, cordKey = '';
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _t = new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0), _s = new THREE.Vector3(1, 1, 1), _r = new THREE.Quaternion().setFromAxisAngle(X, Math.PI / 2);
  // three point from a sim trailer-frame point [x, y, z], lowered by the tongue drop at its x
  const v = p => new THREE.Vector3(p[0], p[2], p[1]);
  const dropAt = (x, d) => d * ((x - AXLE) / -AXLE);
  const vd = (p, d) => v([p[0], p[1], p[2] - dropAt(p[0], d)]);
  function hang(a, b, sag, minY, n) {
    const pts = [];
    for (let i = 0; i <= n; i++) { const u = i / n, P = a.clone().lerp(b, u); P.y = Math.max(minY, P.y - sag * 4 * u * (1 - u)); pts.push(P); }
    return pts;
  }
  function layChain(mesh, pts) {
    let i = 0, carry = 0;
    for (let k = 1; k < pts.length && i < 90; k++) {
      const a = pts[k - 1], b = pts[k], len = a.distanceTo(b);
      _t.subVectors(b, a).normalize(); _q.setFromUnitVectors(X, _t);
      for (let s = carry; s < len && i < 90; s += 0.029, i++) {
        _p.copy(a).addScaledVector(_t, s);
        const q = _q.clone(); if (i % 2) q.multiply(_r);
        mesh.setMatrixAt(i, _m.compose(_p, q, _s));
        carry = s + 0.029 - len;
      }
    }
    mesh.count = i; mesh.instanceMatrix.needsUpdate = true;
  }
  // chain ending in a grab hook whose bend sits at the target point
  function chainTo(k, a, target, sag, minY) {
    let pts = hang(a, target, sag, minY, 10);
    const dir = target.clone().sub(pts[9]).normalize(), end = target.clone().addScaledVector(dir, -0.05);
    pts = hang(a, end, sag, minY, 10); layChain(chains[k], pts);
    const hk = hooks[k]; hk.position.copy(end); hk.quaternion.setFromUnitVectors(X, dir);
  }

  /**
   * Pose from the sim. g = hookGeom(h); ends = truck-side points in the trailer frame (null when not hooked up):
   * D and P chain loops, S socket face, S2 12 cm behind it along the truck (the plug's axis). lamp(side) -> true/false/null.
   */
  function update(h, g, ends, lamp, dt = 0.016, snap = false) {
    const d = g.d, ang = Math.atan2(d, -AXLE);                      // tongue drop about the axle
    body.rotation.z = -ang; body.position.set(AXLE * (1 - Math.cos(ang)), AXLE * Math.sin(ang), 0);   // pivot about the axle
    const goal = { latch: h.latched, pin: h.pinned, stow: h.stowed, chainD: h.chainD === 'P', chainP: h.chainP === 'D' && !(h.chainD === 'P' && M.chainD < 1), cord: h.cord };   // both at once: the driver's goes first
    for (const q in M) { const to = goal[q] ? 1 : 0; if (snap) M[q] = to; else if (M[q] !== to) M[q] = M[q] < to ? Math.min(to, M[q] + dt / SECS[q]) : Math.max(to, M[q] - dt / Math.min(2.4, SECS[q])); }
    latch.rotation.z = -0.62 * (1 - sm(M.latch));
    pin.position.copy(along(PIN_PATH, M.pin)); pin.quaternion.slerpQuaternions(PIN_Q, PIN_0, part(M.pin, 0.1, 0.4)); bail.rotation.x = -1.95 * part(M.pin, 0.14, 0.36) * (1 - part(M.pin, 0.82, 1));
    const stowA = sm(M.stow);
    jack.rotation.z = 0; stowLeg.visible = false; leg.visible = foot.visible = true;
    crank.rotation.z = h.crankPh;
    {                                                                 // vertical retract: leg and foot telescope smoothly up inside the outer tube (no sideways swing)
      const tb = PIV_Y - 0.09 - dropAt(JX, d);
      const fy = g.foot + stowA * Math.max(0, (tb - 0.055) - g.foot);
      const y0 = fy + 0.04, y1 = tb + 0.12;
      leg.position.set(JX, (y0 + y1) / 2, JY); leg.scale.y = Math.max(0.02, y1 - y0);
      foot.position.set(JX, fy, JY);
    }
    // chains: hooked to the truck loops, or draped with the hook on the storage tab
    for (const [kk, sy] of [['D', -1], ['P', 1]]) {
      const a = vd([CH_X, sy * rail.z(CH_X), rail.y(CH_X) - 0.057], d), rest = vd([-0.78, sy * (rail.z(-0.78) + 0.03), rail.y(-0.78) - 0.03], d);
      const to = kk === 'D' ? h.chainD : h.chainP, u = M['chain' + kk], crossing = to && to !== kk;
      if (!ends || (!crossing && !to && u <= 0)) { chainTo(kk, a, rest, 0.16, 0.14); continue; }
      if (to && !crossing) { chainTo(kk, a, v(ends[to]), 0.1, 0.14); continue; }                     // hooked straight: a mistake, shown as it is
      const loop = v(ends[kk === 'D' ? 'P' : 'D']), low = 0.27 - (kk === 'P' ? 0.045 : 0);
      const target = along([[0, rest], [0.14, rest.clone().add(V(0.02, 0.05, sy * 0.09))], [0.42, V(-0.42, low + 0.02, sy * 0.3)], [0.7, V(-0.02, low, -sy * 0.06)], [0.9, loop.clone().add(V(-0.05, -0.075, -sy * 0.03))], [1, loop]], u);
      chainTo(kk, a, target, 0.16 - 0.06 * sm(u) + (kk === 'P' ? 0.02 : 0), 0.14);
    }
    // cord: free end from the zip-tied run to the plug; plug in the truck socket or in its holder on the tongue
    const E = vd(CORD_E, d);
    let front, back;
    const hold = vd([PLUG_H[0] + 0.035, PLUG_H[1], PLUG_H[2]], d), holdB = vd([PLUG_H[0] - 0.085, PLUG_H[1], PLUG_H[2]], d);
    if (ends && M.cord > 0) {
      const S0 = v(ends.S), axis = v(ends.S2).sub(S0).normalize(), P = [[0, hold], [0.22, hold.clone().add(V(0.1, 0.08, -0.12))], [0.62, S0.clone().addScaledVector(axis, 0.2).add(V(0, 0.03, -0.1))], [0.8, S0.clone().addScaledVector(axis, 0.1)], [1, S0]];
      front = along(P, M.cord); back = front.clone().addScaledVector(_t.subVectors(holdB, hold).normalize().lerp(axis, part(M.cord, 0.2, 0.7)).normalize(), 0.12);
    } else { front = hold; back = holdB; }
    plug.position.copy(front); plug.quaternion.setFromUnitVectors(X, _t.subVectors(front, back).normalize());
    const key = [front.x, front.y, front.z, E.y].map(x => x.toFixed(3)).join();
    if (key !== cordKey) {
      cordKey = key; if (cord) { root.remove(cord); cord.geometry.dispose(); }
      const pts = hang(E, back, 0.18 - 0.12 * sm(M.cord), 0.12 + 0.18 * sm(M.cord), 12);
      cord = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, 0.0075, 6), cordMat); cord.castShadow = true; root.add(cord);
    }
    for (const s of [-1, 1]) { const on = h.cord && lamp(s); tail[s].material.color.set(on ? PAL.lampRedOn : PAL.lampRed); tail[s].material.emissive.set(on ? '#c0170f' : '#000000'); }
  }
  /** The move still playing, as a hookup step key, or ''. */
  function playing(h) {
    for (const [q, k, on] of [['latch', 'latched', h.latched], ['pin', 'pinned', h.pinned], ['stow', 'stowed', h.stowed], ['chainD', 'chains', h.chainD === 'P'], ['chainP', 'chains', h.chainP === 'D'], ['cord', 'cord', h.cord]]) if (M[q] !== (on ? 1 : 0)) return k;
    return '';
  }
  return { root, update, wheels, M, tint, playing, replay: q => { for (const k of q === 'chain' ? ['chainD', 'chainP'] : [q]) M[k] = 0; } };
}
