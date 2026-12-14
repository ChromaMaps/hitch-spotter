// Field worker: coveralls, hi-vis vest with reflective bands, hard hat, gloves, boots.
// Smooth and simplified, no face detail. Body frame: +X forward, +Y up, +Z to the worker's right;
// root on the ground between the feet. Arms and legs are posed by segment directions (shoulder to
// elbow, elbow to wrist, palm normal), so each hand signal is written as the shape it should show.
import * as THREE from 'three';
import { mat, PAL, rbox, shadows } from './kit.js';

const LU = 0.29, LF = 0.26, LT = 0.44, LS = 0.43;            // upper arm, forearm, thigh, shin
const SH = { R: new THREE.Vector3(0, 1.44, 0.205), L: new THREE.Vector3(0, 1.44, -0.205) };
const HIP = { R: new THREE.Vector3(0, 0.92, 0.1), L: new THREE.Vector3(0, 0.92, -0.1) };
const UP = new THREE.Vector3(0, 1, 0);
const V = (x, y, z) => new THREE.Vector3(x, y, z).normalize();

// ---- signal poses, right arm; the left arm mirrors z. u = shoulder to elbow, f = elbow to wrist, n = palm normal ----
const ARM = {
  idle: () => ({ u: V(0.06, -1, 0.12), f: V(0.22, -1, 0.06), n: V(0, 0, -1) }),
  ready: () => ({ u: V(0.55, -0.45, 0.4), f: V(0.12, 1, 0.08), n: V(-1, 0.1, 0) }),
  beckon: t => { const k = 0.5 + 0.5 * Math.sin(t * 8.5); return { u: V(0.62, -0.32, 0.36), f: V(0.75 - 0.9 * k, 0.65 + 0.35 * k, 0.04), n: V(-1, 0.25, 0) }; },
  slow: t => { const k = 0.5 + 0.5 * Math.sin(t * 6); return { u: V(0.75, -0.5, 0.5), f: V(0.85, -0.6 + 0.75 * k, 0.4), n: V(0, -1, 0) }; },   // low and forward, palm down, patting
  stop: () => ({ u: V(0.55, 0.3, 0.42), f: V(0.08, 1, 0.04), n: V(1, 0, 0) }),
  point: t => { const k = 0.5 + 0.5 * Math.sin(t * 4); return { u: V(0.05, 0.12, 1), f: V(0.1 - 0.5 * k, 0.15, 1), n: V(0, -0.3, 1) }; },   // shoulder height, sweeping toward the side
  push: t => { const k = 0.5 + 0.5 * Math.sin(t * 7); return { u: V(0.85, -0.25, 0.3), f: V(0.9 - 0.5 * k, 0.35 + 0.6 * k, 0.02), n: V(1, 0, 0) }; },
  wheel: () => ({ u: V(0.5, -0.62, 0.08), f: V(1, 0.3, -0.38), n: V(0, -0.2, -1) }),
};
const mirrorZ = p => ({ u: p.u.clone().setZ(-p.u.z), f: p.f.clone().setZ(-p.f.z), n: p.n.clone().setZ(-p.n.z) });
// which arms each signal uses (the other arm idles)
const SIGNALS = {
  none: { R: 'idle', L: 'idle' }, ready: { R: 'ready', L: 'idle' }, back: { R: 'beckon', L: 'beckon' }, slow: { R: 'slow', L: 'idle' },
  stop: { R: 'stop', L: 'stop' }, left: { R: 'idle', L: 'point' }, right: { R: 'point', L: 'idle' }, fwd: { R: 'push', L: 'push' }, sit: { R: 'wheel', L: 'wheel' },
};

export function makeWorker({ hat = PAL.yellow, vest = PAL.vest, seated = false } = {}) {
  const root = new THREE.Group(); root.name = 'worker';
  const C = mat(PAL.coverall, { rough: 0.85 }), VE = mat(vest, { rough: 0.7 }), RF = mat(PAL.reflect, { rough: 0.3, metal: 0.2 });
  const SK = mat(PAL.skin, { rough: 0.8 }), G = mat(PAL.glove, { rough: 0.75 }), B = mat(PAL.boot, { rough: 0.8 }), HAT = mat(hat, { rough: 0.35 });
  // ---- torso: one lathe-turned body, oval in plan (narrow front to back), so there are no seams ----
  const lathe = (pts, m, depth = 0.62, seg = 28) => {
    const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
    const mesh = new THREE.Mesh(g, m); mesh.scale.set(depth, 1, 1); root.add(mesh); return mesh;
  };
  lathe([[0.001, 0.84], [0.15, 0.85], [0.172, 0.92], [0.168, 1.0], [0.162, 1.06], [0.178, 1.18], [0.198, 1.32], [0.2, 1.4], [0.17, 1.47], [0.1, 1.51], [0.055, 1.53], [0.001, 1.53]], C);
  lathe([[0.183, 1.07], [0.19, 1.12], [0.208, 1.26], [0.212, 1.38], [0.2, 1.45], [0.165, 1.49]], VE);            // vest
  for (const y of [1.17, 1.31]) lathe([[0.2 + (y - 1.17) * 0.09, y], [0.204 + (y - 1.17) * 0.09, y + 0.004], [0.204 + (y - 1.17) * 0.09, y + 0.03], [0.2 + (y - 1.17) * 0.09, y + 0.034]], RF);   // reflective bands, flush
  for (const z of [-0.085, 0.085]) root.add(rbox(0.122, 0.134, 1.1, 1.46, z - 0.018, z + 0.018, RF, 0.006));                 // front straps
  lathe([[0.171, 0.985], [0.176, 0.99], [0.176, 1.025], [0.171, 1.03]], mat('#22262b', { rough: 0.6 }));                    // belt
  root.add(rbox(0.1, 0.118, 0.982, 1.032, -0.035, 0.035, mat('#9aa3ab', { rough: 0.3, metal: 0.6 }), 0.008));               // buckle
  for (const z of [-0.205, 0.205]) { const sh = new THREE.Mesh(new THREE.SphereGeometry(0.066, 16, 12), C); sh.position.set(0, 1.43, z); root.add(sh); }  // shoulders
  root.add(new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.055, 0.1, 14), SK)).position.set(0, 1.55, 0);               // neck
  const head = new THREE.Group(); head.position.set(0, 1.56, 0); root.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.102, 24, 16), SK); skull.position.y = 0.105; skull.scale.set(1.02, 1.1, 0.92); head.add(skull);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.106, 24, 12, -Math.PI * 0.45, Math.PI * 0.9, Math.PI * 0.32, Math.PI * 0.3), mat('#5a4330', { rough: 0.9 }));
  hair.position.y = 0.105; hair.scale.set(1.02, 1.1, 0.94); head.add(hair);                                                // back of the head under the hat
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.118, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), HAT); dome.position.y = 0.16; dome.scale.set(1.08, 1, 0.98); head.add(dome);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.152, 0.012, 32), HAT); brim.position.set(0.025, 0.163, 0); brim.scale.set(1.12, 1, 0.94); head.add(brim);
  head.add(rbox(-0.11, 0.12, 0.262, 0.283, -0.018, 0.018, HAT, 0.008));                                                    // ridge
  head.add(rbox(0.088, 0.104, 0.115, 0.14, -0.075, 0.075, mat('#3b4a55', { rough: 0.15, metal: 0.2, opacity: 0.85 }), 0.01));   // safety glasses
  // ---- limbs: placed each frame from directions ----
  const cap = (r, len, m) => { const g = new THREE.CapsuleGeometry(r, len, 4, 10); const mesh = new THREE.Mesh(g, m); root.add(mesh); return mesh; };
  const arms = {}, legs = {};
  for (const s of ['R', 'L']) {
    const hand = new THREE.Group(); root.add(hand);
    const side = s === 'R' ? 1 : -1;                                             // thumb on local +z for the right hand
    hand.add(rbox(-0.018, 0.018, -0.1, 0, -0.045, 0.045, G, 0.016));               // palm
    hand.add(rbox(-0.015, 0.016, -0.19, -0.095, -0.042, 0.042, G, 0.014));          // fingers
    hand.add(rbox(-0.012, 0.022, -0.085, -0.025, side * 0.035, side * 0.072, G, 0.012));   // thumb
    hand.add(rbox(-0.024, 0.024, -0.005, 0.035, -0.05, 0.05, G, 0.018));            // cuff
    const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.05, 14, 10), C); root.add(elbow);
    const knee = new THREE.Mesh(new THREE.SphereGeometry(0.07, 14, 10), C); root.add(knee);
    arms[s] = { up: cap(0.057, LU - 0.1, C), fore: cap(0.048, LF - 0.08, C), elbow, hand, u: V(0.06, -1, 0.12 * side), f: V(0.2, -1, 0.06 * side), n: V(0, 0, -side) };
    legs[s] = { thigh: cap(0.08, LT - 0.14, C), shin: cap(0.066, LS - 0.12, C), knee, boot: rbox(-0.1, 0.17, 0, 0.12, -0.065, 0.065, B, 0.045) };
    root.add(legs[s].boot);
  }
  shadows(root);

  const _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
  function place(mesh, a, dir, len) { mesh.position.copy(a).addScaledVector(dir, len / 2); mesh.quaternion.setFromUnitVectors(UP, dir); }
  function placeArm(s) {
    const A = arms[s], S = SH[s], E = S.clone().addScaledVector(A.u, LU), W = E.clone().addScaledVector(A.f, LF);
    place(A.up, S, A.u, LU); place(A.fore, E, A.f, LF); A.elbow.position.copy(E);
    _y.copy(A.f).negate();                                                       // hand local -y = fingers along the forearm
    _x.copy(A.n).addScaledVector(_y, -A.n.dot(_y)).normalize();                  // palm normal, square to the fingers
    if (!isFinite(_x.x) || _x.lengthSq() < 0.5) _x.set(0, 0, 1);
    _z.crossVectors(_x, _y);
    A.hand.position.copy(W); A.hand.quaternion.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
  }
  function placeLegs(sit) {
    for (const s of ['R', 'L']) {
      const L = legs[s], H = HIP[s], t = sit ? V(1, -0.12, 0) : V(0, -1, 0.02 * (s === 'R' ? 1 : -1)), sh = sit ? V(0.12, -1, 0) : V(0, -1, 0);
      const K = H.clone().addScaledVector(t, LT), F = K.clone().addScaledVector(sh, LS);
      place(L.thigh, H, t, LT); place(L.shin, K, sh, LS); L.knee.position.copy(K); L.boot.position.set(F.x + 0.035, F.y - 0.06, F.z);
    }
  }
  placeLegs(seated); placeArm('R'); placeArm('L');

  let look = 0;
  /** Ease toward a signal pose. sig: none | ready | back | slow | stop | left | right | fwd | sit. headYaw: radians, + to the left. */
  function update(dt, sig = 'none', t = performance.now() / 1000, headYaw = 0) {
    const map = SIGNALS[sig] || SIGNALS.none, k = 1 - Math.exp(-dt * 12);
    for (const s of ['R', 'L']) {
      let p = ARM[map[s]](t); if (s === 'L') p = mirrorZ(p);
      const A = arms[s]; A.u.lerp(p.u, k).normalize(); A.f.lerp(p.f, k).normalize(); A.n.lerp(p.n, k).normalize();
      placeArm(s);
    }
    look += (headYaw - look) * k; head.rotation.y = look;
  }
  return { root, update, arms, head, seatedHipY: HIP.R.y };
}
