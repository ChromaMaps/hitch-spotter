// Site props in the same smooth style: trees, rocks, cones, a curb. Positions match the 2D scene.
import * as THREE from 'three';
import { mat, rbox } from './kit.js';

function tree(s, seed) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.1 * s, 0.14 * s, 0.9 * s, 8), mat('#6d4b2e', { rough: 0.9 }));
  trunk.position.y = 0.45 * s; g.add(trunk);
  const greens = ['#3f8a2c', '#4e9a36', '#5aa83e'];
  for (let i = 0; i < 3; i++) {                                     // stacked soft cones read as a spruce
    const c = new THREE.Mesh(new THREE.ConeGeometry((1.0 - i * 0.26) * s, (1.3 - i * 0.18) * s, 9), mat(greens[(i + seed) % 3], { rough: 0.85 }));
    c.position.y = (0.95 + i * 0.62) * s; c.rotation.y = seed + i; g.add(c);
  }
  return g;
}
function rock(seed) {
  const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.4, 0), mat('#9aa1a8', { rough: 0.9 }));
  m.scale.set(1, 0.55, 0.8); m.position.y = 0.16; m.rotation.set(seed, seed * 2, 0); return m;
}
function cone() {
  const g = new THREE.Group(), O = mat('#ff7a1a', { rough: 0.5 }), Wt = mat('#f2f2ee', { rough: 0.4 });
  g.add(rbox(-0.2, 0.2, 0, 0.05, -0.2, 0.2, O, 0.02));
  const c = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.15, 0.62, 16), O); c.position.y = 0.36; g.add(c);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.083, 0.1, 0.1, 16), Wt); band.position.y = 0.42; g.add(band);
  return g;
}
export function makeProps() {
  const g = new THREE.Group();
  const add = (o, x, y, th = 0) => { o.position.x = x; o.position.z = y; o.rotation.y = -th; g.add(o); };
  [[-10.5, -6, 1.1], [-11.5, 2.5, 0.9], [10.5, -2, 1.2], [9.8, 5.5, 1], [-9.6, 8.5, 0.85], [11, -10, 1]].forEach(([x, y, s], i) => add(tree(s, i), x, y));
  add(rock(0.4), -8.6, -1, 0.4); add(rock(1.3), 8.7, 1.5, -0.3);
  add(cone(), -3.6, 6.9); add(cone(), 3.6, 6.9);
  for (let i = 0; i < 16; i++) g.add(rbox(-12 + i * 1.5 + 0.02, -10.5 + i * 1.5 - 0.02, 0, 0.16, 7.6, 7.95, mat(i % 2 ? '#b9b6ad' : '#aeaba2', { rough: 0.9 }), 0.03));
  // horizon ring of trees
  let r = 17; const rnd = () => { r = (r * 16807) % 2147483647; return r / 2147483647; };
  for (let i = 0; i < 44; i++) {
    const a = i / 44 * Math.PI * 2 + rnd() * 0.1, R = 24 + rnd() * 18, x = Math.cos(a) * R, y = Math.sin(a) * R - 3;
    add(tree(0.9 + rnd() * 0.8, i), x, y);
  }
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}
