// The measuring mat: a teal cutting mat with a metre grid that every job stands on. Bold lines are one metre, fine lines ten centimetres,
// and a close look shows centimetres. The orange circle is the edge of the practice area.
import * as THREE from 'three';
import { mat, pack, rbox } from './art/kit.js';
import { YARD } from '../sim/constants.js';

const CX = YARD.x, CZ = YARD.y, RAD = YARD.r, BASE = '#123b45', HAZE = '#27464e';            // centre and radius of the practice area; HAZE comes out as BASE after tone mapping, so the mat fades into the sky

export function cone() {
  const O = mat('#ff6a1a', { rough: 0.55 }), g = new THREE.Group(), c = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.6, 24), O), w = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.094, 0.12, 24), mat('#f4f6f7', { rough: 0.35 }));
  c.position.y = 0.34; w.position.y = 0.32; c.castShadow = true; g.add(rbox(-0.19, 0.19, 0, 0.05, -0.19, 0.19, O, 0.02), c, w); return g;
}

/** Metre numbers along the two centre lines, as one mesh. */
function numbers() {
  const n = Math.floor(RAD), cell = 128, cols = 5, rows = Math.ceil((n + 1) / cols), c = document.createElement('canvas'); c.width = cell * cols; c.height = cell * rows; const g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const draw = () => { g.clearRect(0, 0, c.width, c.height); g.fillStyle = '#dcefdc'; g.font = '700 84px "Archivo Variable",Arial,sans-serif'; g.textAlign = 'left'; g.textBaseline = 'top'; for (let i = 0; i <= n; i++) g.fillText(String(i), i % cols * cell + 6, Math.floor(i / cols) * cell + 22); tex.needsUpdate = true; };
  draw(); document.fonts?.load?.('700 84px "Archivo Variable"').then(draw, () => {});
  const P = [], U = [], I = [], s = 0.24;
  const put = (i, x, z) => { const k = P.length / 3, u = i % cols / cols, v = 1 - Math.floor(i / cols) / rows, du = 1 / cols, dv = 1 / rows; P.push(x, 0, z, x - s, 0, z, x - s, 0, z - s, x, 0, z - s); U.push(u, v, u + du, v, u + du, v - dv, u, v - dv); I.push(k, k + 1, k + 2, k, k + 2, k + 3); };
  for (let i = 1; i <= n; i++) for (const d of [-1, 1]) { put(i, CX + d * i - 0.05, CZ - 0.05); put(i, CX - 0.05, CZ + d * i - 0.05); }
  const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); b.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); b.setIndex(I);
  const m = new THREE.Mesh(b, new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide })); m.position.y = 0.004; return m;
}

export function makeYard(scene) {
  scene.background = new THREE.Color(BASE); scene.fog = new THREE.Fog(HAZE, 20, 58);
  const hemi = new THREE.HemisphereLight('#ffffff', '#1f5561', 0.55); scene.add(hemi);
  const key = new THREE.DirectionalLight('#fff3e2', 2.4), cam = key.shadow.camera;
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0003; key.shadow.normalBias = 0.015; key.shadow.radius = 4; cam.near = 1; cam.far = 60; scene.add(key, key.target);

  const m = new THREE.MeshStandardMaterial({ color: '#17505c', roughness: 0.82, envMapIntensity: 0.5 });
  m.onBeforeCompile = s => {                                                 // the grid is drawn by the material, so it stays sharp at any distance
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 wp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nwp=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 wp;
      float gl1(vec2 p,float w){vec2 f=max(fwidth(p),vec2(1e-5)),g=abs(fract(p-.5)-.5)/f;return (1.-smoothstep(w,w+1.,min(g.x,g.y)))*(1.-smoothstep(.12,.42,max(f.x,f.y)));}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec2 p=wp.xz; float r=length(p-vec2(${CX.toFixed(1)},${CZ.toFixed(1)})),out1=smoothstep(${RAD.toFixed(1)},${(RAD + 0.05).toFixed(2)},r);
        float a=max(max(gl1(p,.3)*.5,gl1(p*10.,0.)*.13),gl1(p*100.,0.)*.06); a=max(a,gl1(vec2(p.x+p.y,p.x-p.y)*.35355,0.)*.16);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.93,.84),a*(1.-.72*out1))*(1.-.45*out1); }`);
  };
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), m); plane.rotation.x = -Math.PI / 2; plane.position.set(CX, 0, CZ); plane.receiveShadow = true; scene.add(plane);
  const edge = new THREE.Mesh(new THREE.RingGeometry(RAD, RAD + 0.09, 200), new THREE.MeshBasicMaterial({ color: '#ff8a3c' })); edge.rotation.x = -Math.PI / 2; edge.position.set(CX, 0.004, CZ); scene.add(edge, numbers());
  const still = new THREE.Group(); for (const [x, z] of [[-5.4, 5.6], [-3.2, 6.2], [3.2, 6.2], [5.4, 5.6]]) { const c = cone(); c.position.set(x, 0, z); still.add(c); }
  const cones = pack(still); scene.add(cones);

  const T = new THREE.Vector3(), W = new THREE.Vector3(); let wide = 0, init = false, span = 0;
  /** Follow the job with the light, so shadows stay sharp. spread 0 = one part up close, 1 = truck and trailer on the move. fx, fz = truck heading. */
  function aim(dt, x, y, z, spread, fx, fz, flip = 1, high = false) {
    const k = init ? 1 - Math.exp(-dt * 3) : 1; init = true;
    T.lerp(W.set(x, y, z), k); wide += (spread - wide) * k;
    const back = 9, side = 11 * flip; key.position.set(T.x - fx * back + fz * side, 17, T.z - fz * back - fx * side); key.target.position.copy(T);      // from behind the truck, on the driver's side
    const r = 6.5 + wide * 8; if (Math.abs(r - span) > 0.05) { span = r; cam.left = cam.bottom = -r; cam.right = cam.top = r; cam.updateProjectionMatrix(); }
    scene.fog.near = high ? 150 : 20; scene.fog.far = high ? 400 : 58;                                                                                    // no haze when looking straight down
  }
  return { aim, cones };
}
