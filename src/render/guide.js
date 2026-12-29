// The guided camera: frames the part you are working on and eases to the next one.
// Dragging and scrolling still work; the offsets reset when the step changes.
// Views are in the parked truck's frame: x forward from the rear axle, y up, z to the passenger side.
import * as THREE from 'three';
import { V3 } from './legacy3d.js';
import { HC } from './views.js';
import { hookOn } from '../sim/hookup.js';

const VIEWS = {
  start: [[-11.6, 6.3, -12.8], [-1.5, 0.5, 0.1]], spot: [[-5.4, 4.6, -9.6], [-0.2, 0.5, -0.1]],
  'hook:jack': [[-2.45, 1.16, -1.5], [-1.5, 0.62, 0]], 'hook:latch': [[-2.0, 1.15, -0.8], [-1.52, 0.7, 0]], 'hook:stow': [[-2.05, 0.98, 2.0], [-1.86, 0.52, 0.2]],
  'hook:pin': [[-1.98, 1.02, -0.74], [-1.56, 0.7, -0.06]], 'hook:chains': [[-2.2, 0.17, -0.1], [-1.5, 0.27, 0]], 'hook:inspect': [[-1.55, 0.62, -0.82], [-1.24, 0.47, 0]], 'hook:cord': [[-2.25, 1.15, -2.15], [-1.82, 0.5, -0.32]],
  'hook:lights': [[-5.2, 1.9, -4.8], [-1.7, 0.85, 0]], 'hook:done': [[-4.5, 1.7, -4.5], [-1.4, 0.8, 0]], 'hook:all': [[-3.1, 1.5, -2.1], [-1.6, 0.55, 0]],
  'tire:chock': [[5.2, 0.98, 3.05], [3.7, 0.34, 0.86]], 'tire:break': [[-0.75, 0.8, -2.75], [0.02, 0.4, -0.95]], 'tire:set': [[-2.3, 0.62, -2.5], [-0.42, 0.26, -0.7]], 'tire:jack': [[-2.75, 0.78, -2.45], [-0.75, 0.34, -0.62]],
  'tire:lugsOff': [[-0.75, 0.95, -3.0], [-0.24, 0.31, -1.02]], 'tire:pull': [[0.3, 1.5, -5.0], [0.75, 0.3, -1.25]], 'tire:hang': [[0.1, 1.35, -4.6], [0.5, 0.32, -1.2]], 'tire:lugsOn': [[-0.75, 0.95, -3.0], [-0.24, 0.33, -1.02]], 'tire:lower': [[-2.75, 0.78, -2.45], [-0.75, 0.34, -0.62]],
  'tire:v-pov': [[-0.75, 1.45, -3.0], [0.02, 0.5, -0.9]], 'tire:v-behind': [[-4.0, 0.95, -1.5], [-0.5, 0.4, -0.55]], 'tire:v-low': [[-2.0, 0.24, -2.7], [-0.15, 0.36, -0.6]], 'tire:v-high': [[-1.5, 3.3, -3.0], [-0.1, 0.35, -0.95]], 'tire:v-other': [[5.6, 1.1, 3.5], [3.4, 0.4, 0.8]],
  'tire:torque': [[-0.4, 0.68, -2.35], [0, 0.41, -1.0]], 'tire:done': [[-2.7, 1.35, -4.4], [0.5, 0.7, -0.6]], 'tire:all': [[-2.3, 1.2, -4.3], [0.2, 0.45, -0.8]],
};
const cur = { p: new THREE.Vector3(), t: new THREE.Vector3(), key: '', init: false, fov: 34, left: 9 };
const p = new THREE.Vector3(), t = new THREE.Vector3(), o = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

/** frame = {x, z, th}: where the truck's rear axle is (or will be) parked. gap = metres the truck still has to go. fit = how much wider the view must be to clear the panels. */
export function guideCamera(camera, dt, key, frame, gap, fit) {
  const job = k => k.split(':')[0];
  if (!VIEWS[key]) key = job(key) + ':all';
  if (HC.mine) { if (job(key) === job(cur.key)) key = cur.key; else HC.mine = false; }              // once you have moved the view it is yours: it stays put from step to step
  if (key !== cur.key) {
    if (cur.key) { HC.az = HC.el = 0; HC.zoom = 1; V3.orbit = { az: -2.2, el: 0.42, r: 13 }; }
    if (job(key) !== job(cur.key) || job(key) === 'tire' && (VIEWS[key][0][2] > 1.5) !== (VIEWS[cur.key]?.[0][2] > 1.5)) cur.init = false;                    // cut to the other side of the truck, do not fly through it
    cur.key = key;
  }
  const [a, b] = VIEWS[key]; t.set(...b); p.set(...a).sub(t);
  // under the tongue there is no room to back up (a cross beam gets in the way), so a narrow screen gets a wider lens instead
  const reach = key === 'hook:chains' ? Math.min(fit, 1.12) : fit, lens = 2 * Math.atan(Math.tan(17 * Math.PI / 180) * fit / reach * (key === 'hook:chains' ? Math.min(1.7, Math.max(1, 1.2 / camera.aspect)) : 1)) * 180 / Math.PI;
  if (key === 'spot') { t.x += gap * 0.36; p.multiplyScalar(1 + gap * 0.1); }
  const hook = hookOn(), az = hook ? HC.az : V3.orbit.az + 2.2, el = hook ? HC.el : V3.orbit.el - 0.42, zoom = hook ? HC.zoom : V3.orbit.r / 13;
  if (key === 'start' && !still) p.applyAxisAngle(UP, Math.sin(performance.now() / 14000) * 0.22);
  const r = p.length(), el0 = Math.asin(p.y / r), a0 = Math.atan2(p.z, p.x), e = Math.max(0.03, Math.min(1.45, el0 + el)), A = a0 + az, rr = Math.max(0.45, r * reach * zoom);
  o.set(Math.cos(A) * Math.cos(e), Math.sin(e), Math.sin(A) * Math.cos(e)).multiplyScalar(rr);
  p.copy(t).add(o);
  const c = Math.cos(frame.th), s = Math.sin(frame.th), W = v => { const x = v.x * c - v.z * s, z = v.x * s + v.z * c; v.x = frame.x + x; v.z = frame.z + z; };
  W(p); W(t); p.y = Math.max(0.1, p.y);
  const k = cur.init && !still ? 1 - Math.exp(-dt * (V3.drag ? 14 : 2)) : 1; cur.init = true;
  cur.left = cur.p.distanceTo(p) * (1 - k); cur.p.lerp(p, k); cur.t.lerp(t, k); cur.fov += (Math.min(92, lens) - cur.fov) * k;
  camera.position.copy(cur.p); camera.up.copy(UP); camera.lookAt(cur.t); camera.fov = cur.fov; camera.near = 0.03;
}

/** How far the camera still has to travel, in metres. */
export const guideLeft = () => cur.left;
export const guideReset = () => { HC.mine = false; HC.az = HC.el = 0; HC.zoom = 1; V3.orbit = { az: -2.2, el: 0.42, r: 13 }; };
