// ======================================================================
//  Webcam head tracking for the driver's seat (port of Slope Walk pov.js HEADTRACK).
//  MediaPipe Face Landmarker runs on this computer; no video leaves it.
//  Output: HEAD.yaw / pitch / roll (rad) and tx / ty / tz (m, lean) relative to the recentred pose.
// ======================================================================
import { HAND } from './hands.js';
import { emit } from '../sim/events.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const HEAD = { on: false, loading: false, err: '', vid: null, stream: null, own: false, lm: null, lastT: -1, lastMs: 0, raw: null, zero: null, seen: 0,
  yaw: 0, pitch: 0, roll: 0, tx: 0, ty: 0, tz: 0, tgt: { yaw: 0, pitch: 0, roll: 0, tx: 0, ty: 0, tz: 0 }, gain: 1.8 };
const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

// rotation-matrix to YXZ Euler (same convention as THREE.Euler 'YXZ'), from a column-major 4x4
function decompose(m) {
  const sx = Math.hypot(m[0], m[1], m[2]), sy = Math.hypot(m[4], m[5], m[6]), sz = Math.hypot(m[8], m[9], m[10]);
  const m11 = m[0] / sx, m13 = m[8] / sz, m21 = m[1] / sx, m22 = m[5] / sy, m23 = m[9] / sz, m31 = m[2] / sx, m33 = m[10] / sz;
  const x = Math.asin(-clamp(m23, -1, 1));
  const [y, z] = Math.abs(m23) < 0.9999999 ? [Math.atan2(m13, m33), Math.atan2(m21, m22)] : [Math.atan2(-m31, m11), 0];
  return { x, y, z, px: m[12], py: m[13], pz: m[14] };
}
export async function headStart() {
  if (HEAD.on || HEAD.loading) return;
  HEAD.loading = true; HEAD.err = ''; emit('head');
  try {
    let stream = HAND.stream;                                            // share the hand-signal camera when it is on
    if (!stream) { stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 360 }, facingMode: 'user', frameRate: { ideal: 30 } }, audio: false }); HEAD.own = true; }
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.srcObject = stream; await v.play();
    HEAD.stream = stream; HEAD.vid = v;
    if (!HEAD.lm) {
      const mp = await import(/* @vite-ignore */ `${MP}/vision_bundle.mjs`);
      const files = await mp.FilesetResolver.forVisionTasks(`${MP}/wasm`);
      const opt = d => ({ baseOptions: { modelAssetPath: MODEL, delegate: d }, runningMode: 'VIDEO', numFaces: 1, outputFacialTransformationMatrixes: true });
      try { HEAD.lm = await mp.FaceLandmarker.createFromOptions(files, opt('GPU')); } catch (e) { HEAD.lm = await mp.FaceLandmarker.createFromOptions(files, opt('CPU')); }
    }
    HEAD.on = true; HEAD.zero = null;
    emit('toast', 'Head tracking on. Look at the screen and press Z to recentre. Turn your head to check the mirrors.', 3600);
  } catch (e) {
    console.warn(e); headStop();
    HEAD.err = e.name === 'NotAllowedError' ? 'Camera permission denied' : 'Head tracking failed to start';
    emit('toast', HEAD.err + '. Keys and mouse still work.', 3200);
  } finally { HEAD.loading = false; emit('head'); }
}
export function headStop() {
  if (HEAD.own && HEAD.stream) HEAD.stream.getTracks().forEach(t => t.stop());
  HEAD.stream = null; HEAD.own = false; HEAD.vid = null; HEAD.on = false; HEAD.raw = null;
  for (const k in HEAD.tgt) HEAD.tgt[k] = 0; emit('head');
}
export function headRecentre() { if (HEAD.raw) HEAD.zero = { ...HEAD.raw }; }
export function headStep(dt) {
  if (HEAD.on && HEAD.vid && HEAD.vid.readyState >= 2 && HEAD.vid.currentTime !== HEAD.lastT) {
    HEAD.lastT = HEAD.vid.currentTime;
    try {
      const ts = Math.max(HEAD.lastMs + 1, Math.round(performance.now())); HEAD.lastMs = ts;
      const mat = HEAD.lm.detectForVideo(HEAD.vid, ts)?.facialTransformationMatrixes?.[0];
      if (mat && mat.data && mat.data.length >= 16) {
        const r = HEAD.raw = decompose(mat.data); HEAD.seen = performance.now();
        if (!HEAD.zero) HEAD.zero = { ...r };
        const z = HEAD.zero, dead = (v, d) => Math.abs(v) < d ? 0 : v - Math.sign(v) * d, D = Math.PI / 180;
        HEAD.tgt.yaw = clamp(dead(r.y - z.y, 1.5 * D) * HEAD.gain, -2.7, 2.7);      // a 30° head turn looks ~55° round the cab
        HEAD.tgt.pitch = clamp(-dead(r.x - z.x, 1.5 * D) * HEAD.gain, -1.2, 1.2);
        HEAD.tgt.roll = clamp(-dead(r.z - z.z, 1 * D) * .3, -.5, .5);
        HEAD.tgt.tx = clamp(-dead(r.px - z.px, 1) * .007, -.16, .16);               // lean: cm in front of the camera to m in the cab
        HEAD.tgt.ty = clamp(dead(r.py - z.py, 1) * .005, -.07, .08);
        HEAD.tgt.tz = clamp(-dead(r.pz - z.pz, 1.5) * .006, -.12, .10);
      }
    } catch (e) { }
  }
  if (HEAD.on && performance.now() - HEAD.seen > 1500) for (const k in HEAD.tgt) HEAD.tgt[k] *= .9;   // face lost: drift home
  const k = 1 - Math.exp(-dt * 14);
  for (const key of ['yaw', 'pitch', 'roll', 'tx', 'ty', 'tz']) HEAD[key] += (HEAD.tgt[key] - HEAD[key]) * k;
}
