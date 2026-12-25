// Field worker in Slope Walk's crisp blocky character style:
// dark coveralls, bright hi-vis vest with reflective bands, blocky hard hat with brim + ridge,
// leather work gloves (high contrast for mirror readability), safety glasses, sturdy boots.
// Body frame: +X forward, +Y up, +Z to the worker's right; root on the ground between feet.
// Keeps the exact makeWorker({ hat, vest, seated }) API and signal poses.
import * as THREE from 'three';
import { mat, PAL, shadows, pack } from './kit.js';

const LU = 0.28, LF = 0.26, LT = 0.42, LS = 0.42;
const SH = { R: new THREE.Vector3(0, 1.44, 0.27), L: new THREE.Vector3(0, 1.44, -0.27) };
const HIP = { R: new THREE.Vector3(0, 0.86, 0.115), L: new THREE.Vector3(0, 0.86, -0.115) };
const UP = new THREE.Vector3(0, 1, 0);
const V = (x, y, z) => new THREE.Vector3(x, y, z).normalize();

// Clear, expressive arm poses (right arm; left mirrors Z).
// u = shoulder→elbow, f = elbow→wrist, n = palm normal.
const ARM = {
  idle: () => ({ u: V(0.06, -1, 0.10), f: V(0.18, -1, 0.05), n: V(0, 0, -1) }),
  ready: () => ({ u: V(0.55, -0.25, 0.42), f: V(0.15, 1, 0.06), n: V(-1, 0.1, 0) }),
  beckon: t => {
    const k = 0.5 + 0.5 * Math.sin(t * 7.5);
    return { u: V(0.65, -0.18, 0.38), f: V(0.82 - 1.05 * k, 0.58 + 0.48 * k, 0.02), n: V(-1, 0.2, 0) };
  },
  slow: t => {
    const k = 0.5 + 0.5 * Math.sin(t * 5.8);
    return { u: V(0.75, -0.45, 0.52), f: V(0.85, -0.62 + 0.78 * k, 0.38), n: V(0, -1, 0) };
  },
  stop: () => ({ u: V(0.58, 0.40, 0.42), f: V(0.06, 1, 0.03), n: V(1, 0, 0) }),
  point: t => {
    const k = 0.5 + 0.5 * Math.sin(t * 4.2);
    return { u: V(0.08, 0.18, 1), f: V(0.12 - 0.55 * k, 0.22, 1), n: V(0, -0.3, 1) };
  },
  push: t => {
    const k = 0.5 + 0.5 * Math.sin(t * 6.5);
    return { u: V(0.88, -0.18, 0.28), f: V(0.92 - 0.55 * k, 0.30 + 0.58 * k, 0.02), n: V(1, 0, 0) };
  },
  wheel: () => ({ u: V(0.52, -0.58, 0.08), f: V(1, 0.28, -0.38), n: V(0, -0.2, -1) }),
};
const mirrorZ = p => ({ u: p.u.clone().setZ(-p.u.z), f: p.f.clone().setZ(-p.f.z), n: p.n.clone().setZ(-p.n.z) });
const SIGNALS = {
  none: { R: 'idle', L: 'idle' },
  ready: { R: 'ready', L: 'idle' },
  back: { R: 'beckon', L: 'beckon' },
  slow: { R: 'slow', L: 'idle' },
  stop: { R: 'stop', L: 'stop' },
  left: { R: 'idle', L: 'point' },
  right: { R: 'point', L: 'idle' },
  fwd: { R: 'push', L: 'push' },
  sit: { R: 'wheel', L: 'wheel' },
};

function box(w, h, d, x, y, z, m, parent) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  if (parent) parent.add(mesh);
  return mesh;
}

export function makeWorker({ hat = PAL.yellow, vest = PAL.vest, seated = false } = {}) {
  const root = new THREE.Group();
  root.name = 'worker';

  const SHIRT = mat('#34587d', { rough: 0.8 });
  const PANTS = mat('#2a3542', { rough: 0.85 });
  const VEST = mat(vest, { rough: 0.65 });
  const REF = mat('#e7eef2', { rough: 0.28, metal: 0.25 });
  const SKIN = mat('#d9a47c', { rough: 0.78 });
  const HAIR = mat('#4b3828', { rough: 0.9 });
  const EYE = mat('#16191c', { rough: 0.4 });
  const GLASS = mat('#2a3a44', { rough: 0.4 }), WHITE = mat('#f6f4ee', { rough: 0.5 }), LENS = mat('#cfeaf2', { rough: 0.08, opacity: 0.2 }), MOUTH = mat('#9a5f45', { rough: 0.8 });
  const GLOVE = mat('#f2c83a', { rough: 0.72 });
  const BOOT = mat('#3d2b1f', { rough: 0.88 });
  const BELT = mat('#23282d', { rough: 0.65 });
  const BUCKLE = mat('#bcc4ca', { rough: 0.3, metal: 0.7 });
  const HAT = mat(hat, { rough: 0.35 });

  // ---- upper body group (allows subtle sway when waving) ----
  const upper = new THREE.Group();
  upper.position.set(0, 0.86, 0);
  root.add(upper);

  // blocky torso (Slope Walk proportions: broad shoulders, crisp vest + H reflective stripes)
  box(0.28, 0.62, 0.48, 0, 0.31, 0, SHIRT, upper);                  // shirt core
  box(0.32, 0.48, 0.52, 0, 0.36, 0, VEST, upper);                   // hi-vis vest shell
  box(0.335, 0.052, 0.535, 0, 0.25, 0, REF, upper);                 // lower reflective band
  box(0.335, 0.052, 0.535, 0, 0.44, 0, REF, upper);                 // upper reflective band
  for (const z of [-0.145, 0.145]) {
    box(0.335, 0.32, 0.05, 0, 0.44, z, REF, upper);                 // vertical shoulder stripes
  }
  box(0.30, 0.075, 0.50, 0, 0.04, 0, BELT, upper);                  // waist belt
  box(0.03, 0.065, 0.085, 0.155, 0.04, 0, BUCKLE, upper);           // belt buckle
  box(0.24, 0.06, 0.18, 0, 0.62, 0, SHIRT, upper);                  // collar

  // ---- blocky head (Slope Walk style) ----
  const head = new THREE.Group();
  head.position.set(0, 0.66, 0);
  upper.add(head);

  box(0.32, 0.32, 0.32, 0, 0.16, 0, SKIN, head);                    // head cube
  box(0.34, 0.09, 0.34, 0, 0.285, 0, HAIR, head);                   // hair crown
  box(0.06, 0.22, 0.34, -0.145, 0.17, 0, HAIR, head);               // back hair
  box(0.18, 0.14, 0.035, -0.05, 0.20, 0.162, HAIR, head);           // sideburn R
  box(0.18, 0.14, 0.035, -0.05, 0.20, -0.162, HAIR, head);          // sideburn L
  box(0.03, 0.05, 0.055, 0.168, 0.14, 0, SKIN, head);               // nose
  for (const z of [-0.075, 0.075]) {                                // two eyes: white, a dark pupil, and a clear safety lens in front
    box(0.012, 0.058, 0.072, 0.161, 0.178, z, WHITE, head);
    box(0.012, 0.046, 0.036, 0.165, 0.178, z * 0.93, EYE, head);
    const lens = box(0.006, 0.084, 0.115, 0.187, 0.18, z, LENS, head); lens.castShadow = false;
    box(0.2, 0.012, 0.01, 0.086, 0.208, Math.sign(z) * 0.166, GLASS, head);                       // arm of the glasses
  }
  box(0.012, 0.011, 0.27, 0.187, 0.224, 0, GLASS, head);            // top rim
  box(0.012, 0.01, 0.036, 0.187, 0.212, 0, GLASS, head);            // bridge
  box(0.012, 0.012, 0.09, 0.163, 0.08, 0, MOUTH, head);

  // blocky Slope Walk hard hat: wide brim + tall square dome + top ridge
  box(0.46, 0.038, 0.43, 0.035, 0.315, 0, HAT, head);               // front-biased brim
  box(0.37, 0.145, 0.37, 0, 0.395, 0, HAT, head);                   // crown
  box(0.39, 0.042, 0.07, 0, 0.472, 0, HAT, head);                   // center ridge

  // ---- blocky articulated limbs ----
  const arms = {}, legs = {};
  for (const s of ['R', 'L']) {
    const side = s === 'R' ? 1 : -1;
    const up = new THREE.Mesh(new THREE.BoxGeometry(0.135, LU, 0.145), SHIRT);
    const fore = new THREE.Mesh(new THREE.BoxGeometry(0.12, LF, 0.13), SHIRT);
    const elbow = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.10, 0.135), SHIRT);
    up.castShadow = fore.castShadow = elbow.castShadow = true;
    root.add(up, fore, elbow);

    // chunky yellow work glove (easy to read from the driver's mirror!)
    const hand = new THREE.Group();
    root.add(hand);
    box(0.045, 0.115, 0.11, 0, -0.055, 0, GLOVE, hand);             // palm
    box(0.04, 0.095, 0.105, 0, -0.145, 0, GLOVE, hand);             // fingers
    box(0.038, 0.065, 0.042, 0, -0.06, side * 0.07, GLOVE, hand);   // thumb
    box(0.055, 0.042, 0.122, 0, 0.015, 0, mat('#b67d2d', { rough: 0.85 }), hand); // cuff

    arms[s] = {
      up, fore, elbow, hand,
      u: V(0.06, -1, 0.1 * side),
      f: V(0.18, -1, 0.05 * side),
      n: V(0, 0, -side),
    };

    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.175, LT, 0.185), PANTS);
    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.16, LS, 0.17), PANTS);
    const knee = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.11, 0.175), PANTS);
    const boot = box(0.28, 0.14, 0.185, 0, 0.07, 0, BOOT, root);
    thigh.castShadow = shin.castShadow = knee.castShadow = true;
    root.add(thigh, shin, knee);
    legs[s] = { thigh, shin, knee, boot };
  }

  shadows(root);

  const _m = new THREE.Matrix4(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
  function place(mesh, a, dir, len) {
    mesh.position.copy(a).addScaledVector(dir, len / 2);
    mesh.quaternion.setFromUnitVectors(UP, dir);
  }
  function placeArm(s) {
    const A = arms[s];
    const S = SH[s];
    const E = S.clone().addScaledVector(A.u, LU);
    const W = E.clone().addScaledVector(A.f, LF);
    place(A.up, S, A.u, LU);
    place(A.fore, E, A.f, LF);
    A.elbow.position.copy(E);
    _y.copy(A.f).negate();
    _x.copy(A.n).addScaledVector(_y, -A.n.dot(_y)).normalize();
    if (!isFinite(_x.x) || _x.lengthSq() < 0.5) _x.set(0, 0, 1);
    _z.crossVectors(_x, _y);
    A.hand.position.copy(W);
    A.hand.quaternion.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
  }
  function placeLegs(sit) {
    for (const s of ['R', 'L']) {
      const L = legs[s], H = HIP[s];
      const t = sit ? V(1, -0.08, 0) : V(0, -1, 0.02 * (s === 'R' ? 1 : -1));
      const sh = sit ? V(0.08, -1, 0) : V(0, -1, 0);
      const K = H.clone().addScaledVector(t, LT);
      const F = K.clone().addScaledVector(sh, LS);
      place(L.thigh, H, t, LT);
      place(L.shin, K, sh, LS);
      L.knee.position.copy(K);
      L.boot.position.set(F.x + 0.045, F.y - 0.07, F.z);
    }
  }
  placeLegs(seated);
  placeArm('R');
  placeArm('L');

  pack(root, [upper, head, ...['R', 'L'].flatMap(s => { const A = arms[s]; return [A.up, A.fore, A.elbow, A.hand]; })]);           // the legs stay as they are placed

  let look = 0;
  function update(dt, sig = 'none', t = performance.now() / 1000, headYaw = 0) {
    const map = SIGNALS[sig] || SIGNALS.none, k = 1 - Math.exp(-dt * 12);
    for (const s of ['R', 'L']) {
      let p = ARM[map[s]](t);
      if (s === 'L') p = mirrorZ(p);
      const A = arms[s];
      A.u.lerp(p.u, k).normalize();
      A.f.lerp(p.f, k).normalize();
      A.n.lerp(p.n, k).normalize();
      placeArm(s);
    }
    // subtle torso sway when actively signalling so the spotter feels alive
    const sway = sig === 'back' || sig === 'slow' || sig === 'fwd' ? Math.sin(t * 3.8) * 0.045 : 0;
    upper.rotation.x += (sway - upper.rotation.x) * k;
    look += (headYaw - look) * k;
    head.rotation.y = look;
  }

  return { root, update, arms, head, seatedHipY: HIP.R.y };
}
