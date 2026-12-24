// Argo 8x8 in rubber tracks, from SlopeWalk's crew.js makeArgo(). Here it only rides on the trailer, so nothing moves.
// Built in SlopeWalk's frame (forward -Z, right +X, ground at y = 0) and turned to face the truck (+X).
import * as THREE from 'three';
import { paintable, vox } from './truck.js';

const WHEEL_R = 0.28, HALF = 1.1, TRACK = 1.44;

export function makeArgo({ paint = '#5c625f' } = {}) {
  const root = new THREE.Group(), g = new THREE.Group(); g.rotation.y = -Math.PI / 2; root.add(g);
  const P = 'P', K = '#1f2326', I = '#3a3f43', bars = [];
  const bar = (x0, y0, z0, x1, y1, z1) => {
    const A = new THREE.Vector3(x0, y0, z0), B = new THREE.Vector3(x1, y1, z1), L = A.distanceTo(B), m = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, L), cageMat);
    m.position.copy(A).add(B).multiplyScalar(0.5); m.lookAt(B); bars.push(m); g.add(m);
  };
  const cageMat = new THREE.MeshStandardMaterial({ color: '#17191b', roughness: 0.55, metalness: 0.2 });
  for (const s of [-1, 1]) {
    const x = s * 0.84;
    bar(x, 1.12, -1.62, x, 2.22, -0.88); bar(x, 1.1, -0.95, x, 2.25, -0.88); bar(x, 1.1, 1.3, x, 2.25, 1.25);          // roll cage uprights
    bar(x, 2.25, -0.88, x, 2.25, 1.25); bar(x, 1.6, -0.9, x, 1.6, 1.28); bar(s * 0.78, 0.96, -1.96, s * 0.78, 1.12, -1.78);
    bar(s * 0.52, 0.86, -2.04, s * 0.52, 1.06, -1.98);
  }
  for (const z of [-0.88, 1.25, 0.2]) bar(-0.84, 2.25, z, 0.84, 2.25, z);
  bar(-0.82, 1.06, -1.98, 0.82, 1.06, -1.98); bar(-0.52, 0.86, -2.04, 0.52, 0.86, -2.04);                              // brush guard
  g.add(paintable([
    [1.84, .1, 3.2, 0, .74, 0, P], [1.6, .3, 3.0, 0, .6, 0, I], ...[-1, 1].map(s => [.1, .4, 3.2, s * .9, .99, 0, P]), [1.84, .4, .1, 0, .99, 1.58, P],
    [1.84, .34, .42, 0, .94, -1.72, P], [1.64, .24, .26, 0, .78, -1.94, P], [1.84, .14, .72, 0, 1.14, -1.52, P],        // tub and cowl
    [.86, .12, .68, 0, 1.24, -1.56, P], [.68, .08, .54, 0, 1.29, -1.62, P], ...[-.22, 0, .22].map(x => [.12, .025, .26, x, 1.335, -1.58, '#1b1f23']),
    ...[-1, 1].flatMap(s => [[.38, .12, .66, s * .68, 1.21, -1.56, P], [.26, .06, .36, s * .68, 1.27, -1.64, '#24292e'], [.4, .06, 3.3, s * .75, .82, 0, P]]),   // fenders
    [.6, .12, .55, 0, .9, -.55, I], [.6, .55, .12, 0, 1.17, -.25, I], ...[-1, 1].flatMap(s => [[.5, .12, .5, s * .42, .9, .62, I], [.5, .5, .12, s * .42, 1.15, .93, I]]),   // seats
    [.72, .16, .22, 0, 1.12, -1.24, K], ...[-1, 1].map(s => [.04, .22, .04, s * .79, 1.85, -.90, '#2a2f34']),
    [.44, .2, .22, 0, .82, -2.06, K], [.06, .06, .14, 0, .80, -2.18, '#a3abb0'], [.12, .3, .12, .78, 1.55, 1.35, '#d8261d'], [.06, .06, .06, .78, 1.73, 1.35, '#17191b'],   // winch, extinguisher
    [1.5, .06, .5, 0, 1.24, 1.42, K],
    [.055, .26, .055, 0, 1.12, -1.01, '#22262a'], [.62, .035, .035, 0, 1.29, -.96, '#262b30'], ...[-1, 1].flatMap(s => [[.15, .044, .1, s * .37, 1.30, -.90, '#14171a'], [.16, .095, .025, s * .40, 1.32, -.97, '#1c2024']]),   // handlebars
  ], new THREE.MeshStandardMaterial({ color: paint, roughness: 0.6, metalness: 0.05 })));
  g.add(new THREE.Mesh(vox([[.2, .14, .04, -.55, .95, -1.95, '#fff2c8'], [.2, .14, .04, .55, .95, -1.95, '#fff2c8'], [.14, .12, .14, .3, 2.33, -.85, '#ffb020']]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3 })));
  const tire = new THREE.MeshStandardMaterial({ color: '#2b2f32', roughness: 0.9 }), hub = new THREE.MeshStandardMaterial({ color: '#8d969b', roughness: 0.4, metalness: 0.4 });
  const wg = new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.26, 18).rotateZ(Math.PI / 2), hg = new THREE.CylinderGeometry(0.12, 0.12, 0.27, 10).rotateZ(Math.PI / 2);
  for (const s of [-1, 1]) for (const z of [-1.1, -0.37, 0.37, 1.1]) for (const m of [new THREE.Mesh(wg, tire), new THREE.Mesh(hg, hub)]) { m.position.set(s * TRACK / 2, 0.34, z); g.add(m); }
  // rubber tracks: lugs laid around each side's loop
  const R = 0.34, straight = HALF * 2, per = 2 * straight + 2 * Math.PI * R, n = 34;
  const lugs = new THREE.InstancedMesh(vox([[.34, .07, .1, 0, 0, 0, '#1c1e20'], [.36, .03, .04, 0, .045, 0, '#2a2d30']]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }), n * 2);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
  for (const [j, s] of [[0, -1], [1, 1]]) for (let k = 0; k < n; k++) {
    let u = k / n * per, y, z, a;
    if (u < straight) { z = -HALF + u; y = 0.035; a = 0; }
    else if ((u -= straight) < Math.PI * R) { a = u / R; z = HALF + Math.sin(a) * R; y = 0.34 - Math.cos(a) * (R - 0.035); }
    else if ((u -= Math.PI * R) < straight) { z = HALF - u; y = 0.645; a = Math.PI; }
    else { u -= straight; a = Math.PI + u / R; z = -HALF + Math.sin(a) * R; y = 0.34 - Math.cos(a) * (R - 0.035); }
    lugs.setMatrixAt(j * n + k, m4.compose(v.set(s * TRACK / 2, y, z), q.setFromEuler(e.set(-a, 0, 0)), one));
  }
  g.add(lugs);
  root.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  return root;
}
