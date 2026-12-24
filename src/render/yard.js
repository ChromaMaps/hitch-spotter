// The night yard: a lit gravel circle with survey crosses in the dark around it, one work light that follows the job.
import * as THREE from 'three';
import { mat, pack, rbox } from './art/kit.js';
import { YARD } from '../sim/constants.js';

const CX = YARD.x, CZ = YARD.y, RAD = YARD.r;                    // yard centre and radius

function noise(base, vary, n = 512, speck = 0) {
  const c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'), k = new THREE.Color(base).convertLinearToSRGB(), im = g.createImageData(n, n); let s = 7;
  const r = () => (s = s * 16807 % 2147483647) / 2147483647, u8 = v => Math.max(0, Math.min(255, v));
  for (let i = 0; i < n * n; i++) { let f = 1 + (r() - 0.5) * vary; if (r() < speck) f *= r() < 0.5 ? 0.7 : 1.25; im.data[i * 4] = u8(k.r * 255 * f); im.data[i * 4 + 1] = u8(k.g * 255 * f); im.data[i * 4 + 2] = u8(k.b * 255 * f); im.data[i * 4 + 3] = 255; }
  g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function pine(x, z, s) {
  const cols = ['#33503a', '#3c5c40', '#2c4633'], g = new THREE.Group(), tr = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, 0.9, 7), mat('#5d4632', { rough: 0.95 })); tr.position.y = 0.45; g.add(tr);
  for (let i = 0; i < 4; i++) { const c = new THREE.Mesh(new THREE.ConeGeometry(1.05 - i * 0.23, 1.25 - i * 0.1, 8), new THREE.MeshStandardMaterial({ color: cols[(i + Math.abs(Math.round(x))) % 3], roughness: 0.95, flatShading: true })); c.position.y = 1 + i * 0.68; c.rotation.y = i + x; c.castShadow = true; g.add(c); }
  g.position.set(x, 0, z); g.scale.setScalar(s); return g;
}
export function cone() {
  const O = mat('#ff6a1a', { rough: 0.55 }), g = new THREE.Group(), c = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.6, 24), O), w = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.094, 0.12, 24), mat('#f4f6f7', { rough: 0.35 }));
  c.position.y = 0.34; w.position.y = 0.32; c.castShadow = true; g.add(rbox(-0.19, 0.19, 0, 0.05, -0.19, 0.19, O, 0.02), c, w); return g;
}
function lightTower(x, z, face) {
  const Y = mat('#e0b32c', { rough: 0.5, metal: 0.2 }), g = new THREE.Group(); g.position.set(x, 0, z);
  for (let i = 0; i < 3; i++) { const a = i * 2.1, l = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1, 8), Y); l.position.set(Math.cos(a) * 0.27, 0.42, Math.sin(a) * 0.27); l.rotation.set(-Math.sin(a) * 0.55, 0, Math.cos(a) * 0.55); g.add(l); }
  const po = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 3.2, 10), Y); po.position.y = 2.1; g.add(po);
  const head = new THREE.Group(); head.position.y = 3.7; head.rotation.set(0.35, face, 0, 'YXZ'); g.add(head);
  for (const s of [-1, 1]) { head.add(rbox(s * 0.24 - 0.2, s * 0.24 + 0.2, -0.13, 0.13, -0.1, 0, mat('#22272c', { rough: 0.5 }), 0.02)); const f = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.2), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.6, 2), fog: false })); f.position.set(s * 0.24, 0, 0.004); head.add(f); }
  return g;
}

export function makeYard(scene) {
  scene.background = new THREE.Color('#0b1016'); scene.fog = new THREE.Fog('#0b1016', 16, 52);
  const hemi = new THREE.HemisphereLight('#7fa0c8', '#1b1712', 0.42); scene.add(hemi);
  const key = new THREE.SpotLight('#ffe0b0', 120, 0, 0.72, 0.55, 1.7);
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0002; key.shadow.normalBias = 0.012; key.shadow.camera.near = 1.2; key.shadow.camera.far = 40; key.shadow.radius = 5; scene.add(key, key.target);
  const rim = new THREE.SpotLight('#6fa8ff', 120, 0, 0.9, 0.8, 1.8); scene.add(rim, rim.target);

  const gt = noise('#6f685c', 0.26, 512, 0.12); gt.repeat.set(RAD * 1.75, RAD * 1.75);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(RAD, 128), new THREE.MeshStandardMaterial({ map: gt, bumpMap: gt, bumpScale: 1.6, roughness: 0.97 })); ground.rotation.x = -Math.PI / 2; ground.position.set(CX, 0, CZ); ground.receiveShadow = true; scene.add(ground);
  const ring = new THREE.Mesh(new THREE.RingGeometry(RAD, RAD + 0.07, 200), new THREE.MeshBasicMaterial({ color: '#d6f04a', fog: false })); ring.rotation.x = -Math.PI / 2; ring.position.set(CX, 0.004, CZ); scene.add(ring);
  const pts = []; for (let x = -46; x <= 46; x += 1.5) for (let z = -46; z <= 46; z += 1.5) if (Math.hypot(x, z) > RAD + 0.6) pts.push(x - 0.09, 0, z, x + 0.09, 0, z, x, 0, z - 0.09, x, 0, z + 0.09);
  const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const cr = new THREE.LineSegments(bg, new THREE.LineBasicMaterial({ color: '#6d86a0' })); cr.position.set(CX, -0.03, CZ); scene.add(cr);

  const still = new THREE.Group();
  for (const [x, z, s] of [[-19.5, 9, 1.2], [-21.5, 3, 1.1], [13.8, 3.2, 1.1], [15.6, -2, 0.85], [12.2, 7, 0.9], [-22, -13, 1.2], [15, -11.5, 1], [-6.5, 12.4, 1], [6.8, 12.2, 1.15], [2.2, 13, 0.8]]) still.add(pine(x, z, s));
  still.add(lightTower(8.6, 2.6, -2.1), lightTower(11.8, -11, -1.2));
  for (const [x, z] of [[-5.4, 5.6], [-3.2, 6.2], [3.2, 6.2], [5.4, 5.6]]) { const c = cone(); c.position.set(x, 0, z); still.add(c); }
  scene.add(pack(still));

  const T = new THREE.Vector3(), W = new THREE.Vector3(); let wide = 0, init = false;
  /** Aim the work light at the job. spread 0 = one part up close, 1 = truck and trailer on the move. fx, fz = truck heading. */
  function aim(dt, x, y, z, spread, fx, fz, flip = 1, high = false) {
    const k = init ? 1 - Math.exp(-dt * 3) : 1; init = true;
    T.lerp(W.set(x, y, z), k); wide += (spread - wide) * k;
    const back = 4.4 + wide * 5, side = (5.2 + wide * 4) * flip, up = 5.6 + wide * 7;      // behind the truck, on the driver's side
    key.position.set(T.x - fx * back + fz * side, up, T.z - fz * back - fx * side); key.target.position.copy(T);
    key.intensity = 120 + wide * 520; key.angle = 0.72 + wide * 0.12;
    rim.position.set(T.x + fx * back - fz * side, up * 0.8, T.z + fz * back + fx * side); rim.target.position.copy(T); rim.intensity = 110 + wide * 330;
    hemi.intensity = high ? 1.5 : 0.36 + wide * 0.3; scene.fog.near = high ? 60 : 16; scene.fog.far = high ? 160 : 52;   // looking straight down needs more light and no haze
  }
  return { aim };
}
