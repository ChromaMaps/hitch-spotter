// Deck trailer with an ATV, smooth low-poly. Every part the hookup checklist touches is its own
// moving piece, posed each frame from the sim (S.hook, hookGeom): coupler and latch, latch pin,
// jack (tube, leg, foot, crank, stowed swing), safety chains, light cord, tail lights.
// Local frame = the sim's trailer frame: origin on the ground under the coupler, +X toward the
// truck, +Y up, +Z right. The tongue drops about the axle as the jack is cranked, as in the sim.
import * as THREE from 'three';
import { mat, ownMat, PAL, rbox, tube, wheel, shadows } from './kit.js';
import { TR } from '../../sim/constants.js';

const AXLE = TR.axle;            // -3.75
const JY = 0.34;                 // jack on the right (passenger) side of the tongue

export function makeTrailer() {
  const root = new THREE.Group(); root.name = 'trailer';
  const body = new THREE.Group(); root.add(body);          // pitched about the axle by the tongue drop
  const S1 = mat(PAL.steel, { rough: 0.5, metal: 0.35 }), S2 = mat(PAL.steelDark, { rough: 0.55, metal: 0.3 });
  const W1 = mat(PAL.wood, { rough: 0.85 }), W2 = mat(PAL.woodDark, { rough: 0.85 }), Y = mat(PAL.yellow, { rough: 0.5 });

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
  // ---- A-frame tongue and coupler ----
  for (const s of [-1, 1]) body.add(tube([-0.28, 0.46, s * 0.06], [-1.38, 0.46, s * 0.9], 0.055, S2));
  body.add(rbox(-0.36, -0.16, 0.4, 0.62, -0.08, 0.08, S2, 0.02));                                   // coupler base
  const coupler = new THREE.Group(); body.add(coupler);
  coupler.add(rbox(-0.25, 0.07, 0.63, 0.76, -0.075, 0.075, mat('#3a4048', { rough: 0.45, metal: 0.4 }), 0.05));
  const cup = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat('#16191c', { rough: 0.6, side: THREE.DoubleSide }));
  cup.position.set(0, 0.632, 0); coupler.add(cup);                                                // ball socket, open downward
  // latch lever (hinged at its back end) and its pin
  const latch = new THREE.Group(); latch.position.set(-0.2, 0.775, 0); body.add(latch);
  latch.add(rbox(0, 0.13, 0, 0.03, -0.022, 0.022, Y, 0.012));
  const pinIn = tube([-0.115, 0.765, -0.075], [-0.115, 0.765, 0.075], 0.01, mat(PAL.red, { rough: 0.4 })); body.add(pinIn);
  const pinHang = tube([-0.24, 0.6, 0.1], [-0.24, 0.68, 0.1], 0.01, mat(PAL.red, { rough: 0.4 })); body.add(pinHang);
  // jack: outer tube on the tongue; the leg and foot reach the ground; the crank turns; stowed swings it up
  const jack = new THREE.Group(); jack.position.set(-0.5, 0.98, JY); body.add(jack);
  jack.add(rbox(-0.06, 0.06, -0.53, 0, -0.06, 0.06, Y, 0.025));                                    // outer tube (top at 0.98)
  jack.add(rbox(-0.08, 0.08, -0.02, 0.06, -0.08, 0.08, Y, 0.03));                                   // gear head
  const crank = new THREE.Group(); crank.position.set(0, 0.02, 0.09); jack.add(crank);
  crank.add(tube([0, 0, 0], [0.07, 0, 0], 0.008, mat(PAL.trim))); crank.add(tube([0.07, 0, 0], [0.07, 0, 0.07], 0.012, mat(PAL.trim)));
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 12), mat('#c9cfd6', { rough: 0.35, metal: 0.6 })); root.add(leg);
  const foot = rbox(-0.1, 0.1, 0, 0.06, -0.1, 0.1, mat(PAL.trim), 0.02); root.add(foot);
  const stowed = new THREE.Group(); body.add(stowed);
  stowed.add(rbox(-1.12, -0.5, 0.55, 0.67, JY - 0.06, JY + 0.06, Y, 0.025)); stowed.add(rbox(-1.24, -1.12, 0.5, 0.72, JY - 0.1, JY + 0.1, mat(PAL.trim), 0.02));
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
  const link = new THREE.TorusGeometry(0.022, 0.006, 6, 12), chainMat = mat('#c3c8ce', { rough: 0.35, metal: 0.7 });
  const chains = { D: new THREE.InstancedMesh(link, chainMat, 40), P: new THREE.InstancedMesh(link, chainMat, 40) };
  for (const k in chains) { chains[k].castShadow = true; root.add(chains[k]); }
  const cordMat = mat('#1f2226', { rough: 0.8 });
  let cord = null, cordKey = '';
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _t = new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0), _s = new THREE.Vector3(1, 1, 1);
  // three point from a sim trailer-frame point [x, y, z]
  const v = p => new THREE.Vector3(p[0], p[2], p[1]);
  function hang(a, b, sag, minY, n) {
    const pts = [];
    for (let i = 0; i <= n; i++) { const u = i / n, P = a.clone().lerp(b, u); P.y = Math.max(minY, P.y - sag * 4 * u * (1 - u)); pts.push(P); }
    return pts;
  }
  function layChain(mesh, pts) {
    let i = 0;
    for (let k = 1; k < pts.length && i < mesh.count; k++) {
      const a = pts[k - 1], b = pts[k], len = a.distanceTo(b), n = Math.max(1, Math.round(len / 0.036));
      _t.subVectors(b, a).normalize(); _q.setFromUnitVectors(X, _t);
      for (let j = 0; j < n && i < mesh.count; j++, i++) {
        _p.copy(a).lerp(b, j / n);
        const q = _q.clone(); if (i % 2) q.multiply(new THREE.Quaternion().setFromAxisAngle(X, Math.PI / 2));
        mesh.setMatrixAt(i, _m.compose(_p, q, _s));
      }
    }
    mesh.count = i; mesh.instanceMatrix.needsUpdate = true;
  }

  /**
   * Pose from the sim. g = hookGeom(h); ends = truck-side points in the trailer frame (null when not hooked up).
   * lamp(side) -> true/false/null for the light check.
   */
  function update(h, g, ends, lamp) {
    const d = g.d, ang = Math.atan2(d, -AXLE);                      // tongue drop about the axle
    body.rotation.z = -ang; body.position.set(AXLE * (1 - Math.cos(ang)), AXLE * Math.sin(ang), 0);   // pivot about the axle
    latch.rotation.z = h.latched ? 0 : 1.15;
    pinIn.visible = h.pinned; pinHang.visible = !h.pinned;
    jack.visible = !h.stowed; stowed.visible = h.stowed; leg.visible = foot.visible = !h.stowed;
    crank.rotation.y = h.crankPh;
    if (!h.stowed) {                                                // leg from the foot (on the ground or lifted) up into the tube
      const top = 0.98 - d * ((-0.5 - AXLE) / -AXLE) - 0.48, fy = g.foot;
      leg.position.set(-0.5, (fy + 0.06 + top) / 2, JY); leg.scale.y = Math.max(0.02, top - fy - 0.06);
      foot.position.set(-0.5, fy + 0.03, JY);
    }
    // chains: coiled on the tongue, or hung from the tongue to the truck loops
    for (const [k, sy] of [['D', -1], ['P', 1]]) {
      const drop = d * ((-0.42 - AXLE) / -AXLE), a = v([-0.42, sy * 0.13, 0.5 - drop]);
      const to = k === 'D' ? h.chainD : h.chainP;
      if (to && ends) layChain(chains[k], hang(a, v(ends[to]), 0.09 + (to !== k ? 0.02 : 0), 0.16, 8));
      else { const pts = []; for (let i = 0; i <= 10; i++) { const u = i / 10 * Math.PI * 1.6; pts.push(v([-0.48 + Math.cos(u) * 0.08, sy * (0.19 + Math.sin(u) * 0.06), 0.53 - drop])); } layChain(chains[k], pts); }
    }
    // cord: a coil on the tongue, or a cable to the truck socket above the chains
    const drop = d * ((-0.62 - AXLE) / -AXLE), key = h.cord && ends ? ends.S.map(x => x.toFixed(3)).join() + d.toFixed(3) : 'coil' + d.toFixed(3);
    if (key !== cordKey) {
      cordKey = key; if (cord) { root.remove(cord); cord.geometry.dispose(); }
      const geo = h.cord && ends
        ? new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hang(v([-0.62, -0.14, 0.55 - drop]), v(ends.S), 0.05, 0.38, 10)), 24, 0.011, 6)
        : new THREE.TorusGeometry(0.075, 0.012, 6, 20).rotateX(Math.PI / 2).translate(-0.78, 0.62 - drop, -0.3);
      cord = new THREE.Mesh(geo, cordMat); cord.castShadow = true; root.add(cord);
    }
    for (const s of [-1, 1]) { const on = h.cord && lamp(s); tail[s].material.color.set(on ? PAL.lampRedOn : PAL.lampRed); tail[s].material.emissive.set(on ? '#c0170f' : '#000000'); }
  }
  return { root, update, wheels };
}
