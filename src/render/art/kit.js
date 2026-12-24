// Shared look for the phase 2 models: a smooth, simplified style.
// Solid colours with a little roughness, rounded edges, no photo textures.
// Every model is built in code from these helpers, in metres.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const cache = new Map();
/** Standard material, cached by its settings. */
export function mat(color, { rough = 0.62, metal = 0, emissive = null, opacity = 1, side = THREE.FrontSide } = {}) {
  const key = [color, rough, metal, emissive, opacity, side].join('|');
  if (cache.has(key)) return cache.get(key);
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, side });
  if (emissive) { m.emissive.set(emissive); m.emissiveIntensity = 1; }
  if (opacity < 1) { m.transparent = true; m.opacity = opacity; m.depthWrite = false; }
  cache.set(key, m);
  return m;
}
/** A material of its own (for parts whose colour or glow changes at run time). */
export const ownMat = (color, o = {}) => { const m = mat(color, o).clone(); m.userData.live = true; return m; };

export const PAL = {
  paint: '#c8402e', paintDark: '#a83526', trim: '#24282d', chrome: '#c4cad0', steel: '#59636e', steelDark: '#3d454e',
  tire: '#1c1e21', rim: '#9aa3ab', liner: '#2c2f34', glass: '#8fb2c6', seat: '#33373d', dash: '#2a2d32',
  lampRed: '#7a1d1a', lampRedOn: '#ff3b2f', lampWhite: '#d9d9d2', amber: '#e5a12d', amberOn: '#ffc94a',
  yellow: '#f0b42e', red: '#cf3429', wood: '#b98652', woodDark: '#a5743f', atv: '#4f9a3a',
  coverall: '#2d4a6e', vest: '#ff7a1a', vestLime: '#c8e63a', reflect: '#e9eef0', skin: '#d9a07a', glove: '#e5bf3a', boot: '#4a3628',
};

/** Rounded box from its min/max corners. */
export function rbox(x0, x1, y0, y1, z0, z1, material, r = 0.03, seg = 2) {
  if (x0 > x1) [x0, x1] = [x1, x0]; if (y0 > y1) [y0, y1] = [y1, y0]; if (z0 > z1) [z0, z1] = [z1, z0];   // mirrored parts pass corners in either order
  const w = x1 - x0, h = y1 - y0, d = z1 - z0;
  const g = new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
  const m = new THREE.Mesh(g, material);
  m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  m.castShadow = m.receiveShadow = true;
  return m;
}
/** Cylinder between two points. */
export function tube(a, b, r, material, seg = 12) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), n = d.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, n, seg), material);
  m.position.copy(A).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  m.castShadow = m.receiveShadow = true;
  return m;
}
/** Side profile (x forward, y up) extruded across z, centred on z = zc. */
export function profile(points, depth, zc, material, bevel = 0.025) {
  const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: depth - 2 * bevel, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 10 });
  g.translate(0, 0, zc - (depth - 2 * bevel) / 2);
  const m = new THREE.Mesh(g, material);
  m.castShadow = m.receiveShadow = true;
  return m;
}
/** Arc points (for wheel arches in profiles), from angle a0 to a1 (radians). */
export function arc(cx, cy, r, a0, a1, n = 10) {
  const p = [];
  for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; p.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
  return p;
}
/** A tire with a rim; axis along z. */
export function wheel(r = 0.4, w = 0.28, rimColor = PAL.rim) {
  const g = new THREE.Group();
  const prof = [];
  const rr = r * 0.62;
  for (const [x, y] of [[rr, -w / 2], [r - 0.05, -w / 2], [r - 0.012, -w / 2 + 0.035], [r, -w / 2 + 0.07], [r, w / 2 - 0.07], [r - 0.012, w / 2 - 0.035], [r - 0.05, w / 2], [rr, w / 2]]) prof.push(new THREE.Vector2(x, y));
  const tire = new THREE.Mesh(new THREE.LatheGeometry(prof, 28), mat(PAL.tire, { rough: 0.92 }));
  tire.rotation.x = Math.PI / 2; tire.castShadow = true; g.add(tire);
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(rr, rr, w * 0.82, 24), mat(rimColor, { rough: 0.35, metal: 0.6 }));
  rim.rotation.x = Math.PI / 2; g.add(rim);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(rr * 0.35, rr * 0.4, w * 0.9, 12), mat(PAL.steelDark, { rough: 0.4, metal: 0.5 }));
  hub.rotation.x = Math.PI / 2; g.add(hub);
  for (let i = 0; i < 6; i++) {                      // spokes, so a turning wheel reads as turning
    const a = i / 6 * Math.PI * 2, s = new THREE.Mesh(new THREE.BoxGeometry(rr * 0.9, 0.04, w * 0.84), mat(PAL.steelDark, { rough: 0.5, metal: 0.4 }));
    s.position.set(Math.cos(a) * rr * 0.5, Math.sin(a) * rr * 0.5, 0); s.rotation.z = a; g.add(s);
  }
  return g;
}
const packed = new Map();
/**
 * Join the parts that never move against each other, so the graphics card gets a few big pieces instead of hundreds of small ones.
 * moving = the parts inside `root` that are posed on their own: each is joined within itself. Plain colours are written into the shape,
 * so parts that differ only in colour join too. See-through parts, pictures, instanced parts and `live` materials keep their own piece.
 */
export function pack(root, moving = []) {
  const stops = new Set([root, ...moving]), at = new THREE.Matrix4(), back = new THREE.Matrix4(); root.updateMatrixWorld(true);
  for (const top of stops) {
    const sets = new Map(), used = [];
    const walk = o => {
      if (o !== top && stops.has(o)) return;
      if (o.isMesh && !o.isInstancedMesh && o.visible && !o.renderOrder && o.material.isMeshStandardMaterial && !o.material.transparent && !o.material.map) {
        const m = o.material, plain = !m.userData.live && !m.isMeshPhysicalMaterial && m.emissive.getHex() === 0;
        const key = [plain ? [m.roughness, m.metalness, m.side, m.flatShading].join() : m.uuid, o.castShadow, o.receiveShadow].join('|');
        if (!sets.has(key)) sets.set(key, { plain, m, list: [] }); sets.get(key).list.push(o);
      }
      o.children.forEach(walk);
    };
    walk(top); back.copy(top.matrixWorld).invert();
    for (const { plain, m, list } of sets.values()) {
      if (list.length < 2) continue;
      const geos = list.map(o => {
        const s = o.geometry, g = new THREE.BufferGeometry(), n = s.attributes.position.count; at.multiplyMatrices(back, o.matrixWorld);
        g.setAttribute('position', s.attributes.position.clone()); g.setAttribute('normal', s.attributes.normal.clone()); g.applyMatrix4(at);
        const index = s.index ? Array.from(s.index.array) : Array.from({ length: n }, (_, i) => i);
        if (at.determinant() < 0) for (let i = 0; i < index.length; i += 3) [index[i], index[i + 1]] = [index[i + 1], index[i]];
        g.setIndex(index);
        if (plain) { const c = o.material.color, v = o.material.vertexColors && s.attributes.color, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r * (v ? v.getX(i) : 1); a[i * 3 + 1] = c.g * (v ? v.getY(i) : 1); a[i * 3 + 2] = c.b * (v ? v.getZ(i) : 1); } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); }
        return g;
      });
      let material = m;
      if (plain) { const k = [m.roughness, m.metalness, m.side, m.flatShading].join(); if (!packed.has(k)) packed.set(k, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: m.roughness, metalness: m.metalness, side: m.side, flatShading: m.flatShading })); material = packed.get(k); }
      const one = new THREE.Mesh(mergeGeometries(geos), material); one.castShadow = list[0].castShadow; one.receiveShadow = list[0].receiveShadow; geos.forEach(g => g.dispose());
      used.push([one, list]);
    }
    for (const [one, list] of used) { for (const o of list) if (o === top || o.children.length) o.geometry = NOTHING; else o.removeFromParent(); top.add(one); }
  }
  return root;
}
const NOTHING = new THREE.BufferGeometry();
/** Mark every mesh in a group as shadow-casting. */
export function shadows(obj) { obj.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); return obj; }
/** Rounded box from point a to point b (length along a→b), w wide and h tall. */
export function beam(a, b, w, h, material, r = 0.008) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), n = d.length();
  const m = new THREE.Mesh(new RoundedBoxGeometry(n, h, w, 2, Math.min(r, h / 2.01, w / 2.01)), material);
  m.position.copy(A).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), d.normalize());
  m.castShadow = m.receiveShadow = true;
  return m;
}
/** Flat plate from a top-view outline [[x, z], ...] between heights y0 and y1; holes are outlines too. */
export function plate(points, y0, y1, material, holes = [], bevel = 0.002) {
  const s = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, z)));
  for (const h of holes) s.holes.push(new THREE.Path(h.map(([x, z]) => new THREE.Vector2(x, z))));
  const t = y1 - y0, g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.001, t - 2 * bevel), bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, curveSegments: 16 });
  g.rotateX(Math.PI / 2); g.translate(0, y1 - bevel, 0);
  const m = new THREE.Mesh(g, material); m.castShadow = m.receiveShadow = true;
  return m;
}
/** Side plate from a side-view outline [[x, y], ...], between z0 and z1, with optional holes. */
export function sidePlate(points, z0, z1, material, holes = [], bevel = 0.002) {
  const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const h of holes) s.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.001, z1 - z0 - 2 * bevel), bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, curveSegments: 16 });
  g.translate(0, 0, z0 + bevel);
  const m = new THREE.Mesh(g, material); m.castShadow = m.receiveShadow = true;
  return m;
}
/** Circle outline (for plate holes and round plates). */
export const circle = (cx, cy, r, n = 20) => Array.from({ length: n }, (_, i) => [cx + Math.cos(-i / n * Math.PI * 2) * r, cy + Math.sin(-i / n * Math.PI * 2) * r]);
/** Hex nut or bolt head; axis along y, centred at the origin. */
export function hex(r, h, material) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 6), material);
  m.castShadow = true; return m;
}
/** Wire bent along a path of points (pins, clips, hooks). */
export function wire(points, r, material, seg = 32) {
  const c = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  const m = new THREE.Mesh(new THREE.TubeGeometry(c, seg, r, 8), material); m.castShadow = true;
  return m;
}
