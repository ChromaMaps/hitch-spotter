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
  // ---- torso and head ----
  root.add(rbox(-0.12, 0.12, 0.86, 1.04, -0.17, 0.17, C, 0.07));                     // pelvis
  root.add(rbox(-0.13, 0.13, 1.0, 1.5, -0.2, 0.2, C, 0.09));                         // chest
  root.add(rbox(-0.145, 0.145, 1.08, 1.47, -0.212, 0.212, VE, 0.08));                // vest
  for (const y of [1.18, 1.32]) root.add(rbox(-0.149, 0.149, y, y + 0.035, -0.216, 0.216, RF, 0.015));   // reflective bands
  for (const z of [-0.1, 0.1]) root.add(rbox(0.143, 0.152, 1.1, 1.47, z - 0.022, z + 0.022, RF, 0.008));  // front straps
  root.add(rbox(-0.06, 0.06, 1.47, 1.56, -0.06, 0.06, SK, 0.04));                     // neck
  const head = new THREE.Group(); head.position.set(0, 1.56, 0); root.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.105, 20, 14), SK); skull.position.y = 0.1; skull.scale.set(1, 1.08, 0.95); head.add(skull);
  head.add(rbox(0.07, 0.11, 0.1, 0.135, -0.07, 0.07, mat('#20252b', { rough: 0.2, metal: 0.3 }), 0.012));   // safety glasses
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.122, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), HAT); dome.position.y = 0.155; head.add(dome);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.012, 24), HAT); brim.position.set(0.02, 0.158, 0); brim.scale.set(1.12, 1, 0.96); head.add(brim);
  head.add(rbox(-0.012, 0.012, 0.2, 0.285, -0.11, 0.11, HAT, 0.01));                 // hat ridge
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
    arms[s] = { up: cap(0.052, LU - 0.08, C), fore: cap(0.045, LF - 0.07, C), hand, u: V(0.06, -1, 0.12 * side), f: V(0.2, -1, 0.06 * side), n: V(0, 0, -side) };
    legs[s] = { thigh: cap(0.075, LT - 0.12, C), shin: cap(0.062, LS - 0.1, C), boot: rbox(-0.1, 0.17, 0, 0.11, -0.06, 0.06, B, 0.04) };
    root.add(legs[s].boot);
  }
  shadows(root);

  const _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
  function place(mesh, a, dir, len) { mesh.position.copy(a).addScaledVector(dir, len / 2); mesh.quaternion.setFromUnitVectors(UP, dir); }
  function placeArm(s) {
    const A = arms[s], S = SH[s], E = S.clone().addScaledVector(A.u, LU), W = E.clone().addScaledVector(A.f, LF);
    place(A.up, S, A.u, LU); place(A.fore, E, A.f, LF);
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
      place(L.thigh, H, t, LT); place(L.shin, K, sh, LS); L.boot.position.set(F.x + 0.035, F.y - 0.06, F.z);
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
