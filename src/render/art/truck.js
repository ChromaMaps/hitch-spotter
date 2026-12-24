// Field pickup adapted from Slope Walk's crew.js makeTruck() design.
// Local frame = the sim's truck frame: origin on the ground under the rear axle,
// +X forward, +Y up, +Z to the right (passenger side). Wheelbase 3.70 m.
// The hitch ball, safety loops and 7-pin socket sit exactly where the sim puts them
// (TK.ball, LOOP, SOCKET in sim/constants.js), so chains, cord and hotspots line up.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mat, ownMat, PAL, rbox, tube, arc, pack, shadows, plate, sidePlate, circle, hex, wire } from './kit.js';
import { makeAxle, makeNutRing, makeWheel } from './shop.js';
import { TK, LOOP, SOCKET } from '../../sim/constants.js';

const WB = TK.L, R = 0.42, TRACK = 1.75; // wheelbase, tire radius, track (matches Slope Walk TRK_D)

const _col = new THREE.Color();
function paintGeo(g, hexCol) {
  _col.set(hexCol);
  const n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = _col.r; a[i * 3 + 1] = _col.g; a[i * 3 + 2] = _col.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
function mergeDispose(gs) {
  const m = mergeGeometries(gs);
  for (const g of gs) g.dispose();
  return m;
}
export function vox(list) {
  return mergeDispose(list.map(([w, h, d, x, y, z, c]) => paintGeo(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c)));
}
function plainBoxes(list) {
  return mergeDispose(list.map(([w, h, d, x, y, z]) => new THREE.BoxGeometry(w, h, d).translate(x, y, z)));
}
export function paintable(list, paintMat) {
  const out = new THREE.Group();
  const base = list.filter(b => b[6] !== 'P'), body = list.filter(b => b[6] === 'P');
  if (base.length) {
    const m = new THREE.Mesh(vox(base), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, metalness: 0.08 }));
    m.castShadow = m.receiveShadow = true;
    out.add(m);
  }
  if (body.length) {
    const m = new THREE.Mesh(plainBoxes(body), paintMat);
    m.castShadow = m.receiveShadow = true;
    out.add(m);
  }
  return out;
}
function rrect(c, x, y, w, h, r) {
  c.beginPath(); c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
  c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
  c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath();
}
function fmtClock() {
  const d = new Date(), h24 = d.getHours(), h12 = h24 % 12 || 12, mm = String(d.getMinutes()).padStart(2, '0'), ap = h24 >= 12 ? 'PM' : 'AM';
  return { hm: `${h12}:${mm}`, ap, full: `${h12}:${mm} ${ap}` };
}

export function makeTruck({ paint = '#f1f2ee', stripe = '#3aa0e0' } = {}) {
  const root = new THREE.Group(); root.name = 'truck';

  // Slope Walk body group: origin at ground level midway between axles, -Z forward, +X right.
  // Rotating by -PI/2 around Y maps -Z -> +X (forward), +X -> +Z (right).
  // Translating by (+1.85, 0, 0) puts rear axle (sz=+1.85) at hx=0 and front axle (sz=-1.85) at hx=3.70.
  const g = new THREE.Group();
  g.position.set(WB / 2, 0, 0);
  g.rotation.y = -Math.PI / 2;
  root.add(g);

  const paintMat = new THREE.MeshStandardMaterial({ color: paint, roughness: 0.44, metalness: 0.08 });
  const glassMat = ownMat('#9cc2d6', { rough: 0.08, metal: 0.15, opacity: 0.36, side: THREE.DoubleSide });
  const W = 'P', K = '#24292d', S = '#a3abb0', I = '#3d454b', D = '#2c3237';

  // ---- hollow pickup chassis, engine bay, bed, and open cab shell ----
  g.add(paintable([
    [0.95, 0.22, 5.4, 0, 0.52, 0.05, K],
    [1.20, 0.66, 1.50, 0, 1.00, -2.10, K], [1.90, 0.66, 0.05, 0, 1.00, -2.875, W],                                                                                // engine bay front body
    [1.10, 0.66, 2.24, 0, 1.00, 1.75, K], [1.90, 0.66, 0.05, 0, 1.00, 2.895, W],                                                                                 // truck bed lower body
    [1.84, 0.06, 1.92, 0, 0.75, -0.36, D], [0.34, 0.14, 1.90, 0, 0.85, -0.36, '#23282d'],                                 // cab floor pan + centre tunnel
    [1.84, 0.78, 0.06, 0, 1.17, -1.30, '#23282d'],                                                                        // front firewall
    [1.84, 0.78, 0.06, 0, 1.17, 0.58, W], [1.78, 0.74, 0.03, 0, 1.17, 0.54, '#32383e'],                                   // rear cab lower bulkhead (window above stays open)
    ...[-1, 1].flatMap(sx => [
      [0.07, 0.88, 1.92, sx * 0.945, 1.12, -0.36, W],                                                                     // hollow left & right door outer skins
      [0.025, 0.07, 5.77, sx * 0.985, 1.02, 0.05, stripe],                                                                // exterior body stripe
      [0.085, 0.62, 0.085, sx * 0.93, 1.88, -0.34, W], [0.085, 0.62, 0.085, sx * 0.93, 1.88, 0.58, W],                   // B-pillars & C-pillars
      [0.06, 0.06, 1.66, sx * 0.92, 2.20, -0.21, W],                                                                      // side roof drip rails
      // Tow mirrors mounted cleanly outside front door windows (tall head + lower convex blind-spot mirror)
      [0.22, 0.34, 0.08, sx * 1.17, 1.74, -1.04, K],
      [0.19, 0.035, 0.04, sx * 1.01, 1.83, -1.04, K],
      [0.19, 0.035, 0.04, sx * 1.01, 1.65, -1.04, K],
      [0.03, 0.05, 0.16, sx * 0.995, 1.50, -0.74, K], [0.03, 0.05, 0.16, sx * 0.995, 1.50, 0.20, K],
      [0.02, 0.32, 0.02, sx * 0.985, 1.17, -0.39, D],
    ]),
    // sculpted hood, raised fender shoulders (visible from driver seat to judge width), cowl grille
    [1.90, 0.12, 1.58, 0, 1.39, -2.12, W], [1.14, 0.06, 1.34, 0, 1.47, -2.16, '#e4e6e2'],
    ...[-1, 1].map(sx => [0.16, 0.05, 1.48, sx * 0.85, 1.47, -2.12, W]), [1.86, 0.05, 0.16, 0, 1.51, -1.36, '#1c2024'],
    [1.72, 0.44, 0.08, 0, 1.06, -2.93, K], [1.5, 0.05, 0.09, 0, 0.96, -2.95, S], [1.5, 0.05, 0.09, 0, 1.08, -2.95, S], [1.5, 0.05, 0.09, 0, 1.2, -2.95, S],
    [2.08, 0.24, 0.3, 0, 0.6, -2.98, K],
                                                  // rear bumper face at sz=3.16 -> hx=-1.31
    [1.92, 0.10, 1.68, 0, 2.24, -0.21, W],                                                                                // cab roof
    [1.2, 0.10, 0.26, 0, 2.34, -0.78, K],                                                                                 // roof lightbar base
    // bed, side rails, low bulkhead (clear rear-window sightline!), recessed diamond-plate toolbox, red fuel can
    [1.84, 0.05, 2.25, 0, 1.33, 1.72, I],
    ...[-1, 1].map(sx => [0.08, 0.34, 2.3, sx * 0.94, 1.5, 1.72, W]),
    ...[-1, 1].map(sx => [0.1, 0.05, 2.32, sx * 0.94, 1.69, 1.72, K]),
    [1.96, 0.34, 0.08, 0, 1.5, 2.87, W], [1.84, 0.22, 0.06, 0, 1.44, 0.6, W],
    [1.8, 0.24, 0.46, 0, 1.48, 0.88, S], [1.82, 0.03, 0.48, 0, 1.615, 0.88, '#c3c9cd'],                                    // recessed toolbox (doesn't block rear window)
    [0.5, 0.3, 0.36, 0.45, 1.5, 2.3, '#d9483b'], [0.52, 0.06, 0.38, 0.45, 1.68, 2.3, '#f1f2ee'],                          // red fuel can
    ...[-1, 1].flatMap(sx => [[0.26, 0.3, 0.03, sx * 0.86, 0.5, -1.3, K], [0.26, 0.3, 0.03, sx * 0.86, 0.5, 2.42, K]]),   // mud flaps
    [1.82, 0.22, 0.32, 0, 1.44, -1.16, '#2d3338'],                                                                        // lower dash core
    // bolstered front bucket seats, headrests + metal posts, B-pillar seatbelts
    ...[-1, 1].flatMap(sx => [
      [0.56, 0.13, 0.52, sx * 0.45, 0.94, -0.20, I], [0.56, 0.68, 0.13, sx * 0.45, 1.32, 0.14, I], [0.30, 0.16, 0.11, sx * 0.45, 1.75, 0.16, '#2d3439'],
      [0.024, 0.10, 0.024, sx * 0.45 - 0.08, 1.66, 0.155, S], [0.024, 0.10, 0.024, sx * 0.45 + 0.08, 1.66, 0.155, S],     // headrest posts
      [0.06, 0.15, 0.48, sx * 0.45 - 0.25, 0.99, -0.20, '#32393f'], [0.06, 0.15, 0.48, sx * 0.45 + 0.25, 0.99, -0.20, '#32393f'],
      [0.03, 0.44, 0.03, sx * 0.87, 1.72, -0.30, '#181c20'],
    ]),
  ], paintMat));

  // side panels with real wheel openings, faceted to match the truck's blocky style
  for (const s of [-1, 1]) for (const [x0, x1, cx] of [[-1.07, 1.27, 0], [3.15, 4.75, WB]]) {
    const a0 = Math.asin(0.25 / 0.53), cut = arc(cx, R, 0.53, Math.PI - a0, a0, 7);
    root.add(sidePlate([[x0, 0.67], ...cut, [x1, 0.67], [x1, 1.33], [x0, 1.33]], s < 0 ? -0.98 : 0.9, s < 0 ? -0.9 : 0.98, paintMat, [], 0.004));
    const flare = [...arc(cx, R, 0.595, Math.PI - 0.18, 0.18, 7), ...arc(cx, R, 0.528, 0.2, Math.PI - 0.2, 7)];
    root.add(sidePlate(flare, s < 0 ? -1.045 : 0.965, s < 0 ? -0.965 : 1.045, mat(K, { rough: 0.8 }), [], 0.006));
    const tub = [...arc(cx, R, 0.56, Math.PI - 0.3, 0.3, 12), ...arc(cx, R, 0.535, 0.3, Math.PI - 0.3, 12)];
    root.add(sidePlate(tub, s < 0 ? -0.91 : 0.55, s < 0 ? -0.55 : 0.91, mat('#15181b', { rough: 0.95 }), [], 0));
  }
  // rounded step bumper with a grip pad
  root.add(rbox(-1.31, -1.07, 0.5, 0.7, -1.03, 1.03, mat('#2a2f34', { rough: 0.5, metal: 0.3 }), 0.035, 5));
  root.add(rbox(-1.30, -1.08, 0.695, 0.712, -0.45, 0.45, mat('#16191c', { rough: 0.95 }), 0.007, 3));
  for (let i = 0; i < 17; i++) for (let j = 0; j < 4; j++) root.add(rbox(-1.285 + j * 0.05, -1.255 + j * 0.05, 0.71, 0.716, -0.425 + i * 0.05, -0.395 + i * 0.05, mat('#23272b', { rough: 0.9 }), 0.002, 1));

  // raked A-pillars + interior grab handles
  const aPillarGeo = new THREE.BoxGeometry(0.08, 0.72, 0.085);
  const aGrabGeo = new THREE.BoxGeometry(0.032, 0.30, 0.032);
  const grabMat = mat('#262b30', { rough: 0.75 });
  for (const sx of [-1, 1]) {
    const ap = new THREE.Mesh(aPillarGeo, paintMat); ap.position.set(sx * 0.92, 1.88, -1.19); ap.rotation.x = 0.44; ap.castShadow = true; g.add(ap);
    const ag = new THREE.Mesh(aGrabGeo, grabMat); ag.position.set(sx * 0.855, 1.86, -1.14); ag.rotation.x = 0.44; g.add(ag);
  }

  // glass panes: raked windshield (+ sun strip), side door windows, unobstructed rear cab window
  const wsGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.80, 0.70), glassMat);
  wsGlass.position.set(0, 1.88, -1.19); wsGlass.rotation.x = 0.44; wsGlass.renderOrder = 3; g.add(wsGlass);
  const sunStrip = new THREE.Mesh(new THREE.PlaneGeometry(1.78, 0.11), new THREE.MeshBasicMaterial({ color: '#0c1824', transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide }));
  sunStrip.position.set(0, 2.14, -1.07); sunStrip.rotation.x = 0.44; g.add(sunStrip);
  const sideGlass = new THREE.Mesh(plainBoxes([
    [0.016, 0.60, 1.62, -0.92, 1.88, -0.23],
    [0.016, 0.60, 1.62, 0.92, 1.88, -0.23],
    [1.76, 0.58, 0.016, 0, 1.88, 0.58],
  ]), glassMat);
  sideGlass.renderOrder = 3; g.add(sideGlass);

  // headlights, amber markers, tail lights (wired to dyn.lamp / dyn.rev)
  g.add(new THREE.Mesh(plainBoxes([[0.36, 0.16, 0.05, -0.74, 1.15, -2.96], [0.36, 0.16, 0.05, 0.74, 1.15, -2.96]]), ownMat('#f6f2dc', { rough: 0.2, emissive: '#6e6a50' })));
  g.add(new THREE.Mesh(plainBoxes([[0.12, 0.08, 0.05, -0.96, 0.98, -2.94], [0.12, 0.08, 0.05, 0.96, 0.98, -2.94]]), ownMat(PAL.amber, { rough: 0.3, emissive: '#6e4300' })));
  const brake = {}, rev = {};
  for (const s of [-1, 1]) {
    brake[s] = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.24, 0.05), ownMat(PAL.lampRed, { rough: 0.25 }));
    brake[s].position.set(s * 0.92, 1.54, 2.93); g.add(brake[s]);
    rev[s] = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.10, 0.05), ownMat(PAL.lampWhite, { rough: 0.25 }));
    rev[s].position.set(s * 0.92, 1.36, 2.93); g.add(rev[s]);
  }

  // steering wheel (Slope Walk placement & spoke design)
  const steerWheel = new THREE.Group();
  steerWheel.position.set(-0.45, 1.50, -0.76);
  steerWheel.rotation.x = -0.36;
  g.add(steerWheel);
  const swMat = mat('#1d2124', { rough: 0.7 });
  steerWheel.add(new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.026, 8, 24), swMat));
  steerWheel.add(new THREE.Mesh(vox([
    [0.34, 0.03, 0.03, 0, 0, 0, '#1d2124'],
    [0.03, 0.2, 0.03, 0, -0.09, 0, '#1d2124'],
    [0.1, 0.1, 0.05, 0, 0, 0.01, '#2e3438'],
  ]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65 })));

  // ---- cab interior: Slope Walk's sculpted dash, trailer brake controller, VHF radio, console, mug, hard hat, clipboard ----
  const cabInt = new THREE.Mesh(vox([
    [1.84, 0.055, 0.38, 0, 1.56, -1.15, '#2a2f33'], [0.48, 0.04, 0.14, -0.45, 1.675, -1.01, '#23272b'],                   // dash top + gauge hood
    [0.44, 0.34, 0.06, 0, 1.35, -0.99, '#23282d'], [0.30, 0.022, 0.012, 0, 1.33, -0.958, '#4fd1c5'],                      // centre stack bezel + climate bar
    ...[-0.09, 0, 0.09].map(x => [0.038, 0.038, 0.03, x, 1.255, -0.952, '#8d969b']),                                      // climate knobs
    [0.048, 0.048, 0.03, -0.175, 1.26, -0.955, '#b9bec2'],                                                                // 4x4 selector dial
    [0.075, 0.04, 0.04, -0.275, 1.26, -0.96, '#1a1e22'], [0.045, 0.016, 0.01, -0.275, 1.265, -0.938, '#4fd1c5'],          // trailer brake controller
    ...[-0.76, 0.76, -0.26, 0.28].map(x => [0.10, 0.05, 0.022, x, 1.44, -0.955, '#16191c']),                              // dash air vents
    [0.44, 0.20, 0.04, 0.54, 1.28, -1.00, '#33393e'], [0.12, 0.025, 0.02, 0.54, 1.36, -0.975, '#8d969b'],                 // glovebox + latch
    [0.34, 0.26, 0.96, 0, 1.00, -0.40, '#2c3135'], [0.31, 0.06, 0.36, 0, 1.15, -0.05, '#3d454b'],                         // centre console + armrest
    [0.088, 0.015, 0.088, -0.075, 1.135, -0.42, '#14171a'], [0.088, 0.015, 0.088, 0.075, 1.135, -0.42, '#14171a'],        // cupholders
    [0.072, 0.16, 0.072, -0.075, 1.21, -0.42, '#aeb7bd'], [0.078, 0.028, 0.078, -0.075, 1.295, -0.42, '#1c2024'],         // stainless travel mug
    // 2-way VHF field radio + handset
    [0.15, 0.06, 0.14, 0.29, 1.25, -0.96, '#1c2024'], [0.085, 0.026, 0.01, 0.29, 1.255, -0.888, '#2aff6a'],
    [0.048, 0.088, 0.036, 0.25, 1.39, -0.94, '#171a1d'], [0.02, 0.02, 0.02, 0.25, 1.44, -0.94, '#d8261d'],
    // steering column + stalks + footwell pedals
    [0.06, 0.06, 0.26, -0.45, 1.50, -0.88, '#1d2124'], [0.16, 0.018, 0.018, -0.58, 1.52, -0.83, '#16191c'], [0.14, 0.018, 0.018, -0.32, 1.52, -0.83, '#16191c'],
    [0.11, 0.07, 0.025, -0.43, 0.97, -1.16, '#1a1e22'], [0.025, 0.24, 0.025, -0.43, 1.10, -1.18, '#6a7278'],
    [0.055, 0.14, 0.02, -0.28, 0.94, -1.18, '#1a1e22'], [0.10, 0.18, 0.03, -0.76, 0.91, -1.18, '#23282d'],
    // door cards, armrests, latches, window switches, speakers
    ...[-1, 1].flatMap(sx => [
      [0.05, 0.52, 1.44, sx * 0.90, 1.28, -0.35, '#3a4146'], [0.085, 0.055, 0.66, sx * 0.86, 1.36, -0.30, '#2c3135'],
      [0.04, 0.04, 0.10, sx * 0.87, 1.45, -0.55, '#b9bec2'], [0.045, 0.025, 0.14, sx * 0.855, 1.395, -0.46, '#16191c'],
      [0.02, 0.18, 0.20, sx * 0.875, 1.06, -0.64, '#1c2024'],
    ]),
    // headliner, overhead map-light console, sun visors, rearview housing
    [1.78, 0.02, 1.62, 0, 2.185, -0.21, '#cfcbc0'], [0.22, 0.045, 0.36, 0, 2.16, -0.78, '#2c3237'],
    ...[-0.05, 0.05].map(x => [0.04, 0.015, 0.04, x, 2.135, -0.84, '#fff0c2']),
    ...[-0.45, 0.45].map(x => [0.46, 0.02, 0.18, x, 2.165, -0.96, '#cfc8b5']),
    [0.22, 0.06, 0.022, 0, 2.08, -1.04, '#16191c'], [0.025, 0.08, 0.025, 0, 2.14, -1.04, '#16191c'],
    // lower convex blind-spot mirror strips replaced by live planes below
    // rubber floor mats, dash notebook (flush on dash), passenger hard hat & field clipboard
    ...[-0.45, 0.45].map(x => [0.62, 0.016, 0.74, x, 0.79, -0.76, '#1a1d20']), [0.13, 0.018, 0.28, -0.20, 1.588, -1.18, '#f2c300'],
    [0.22, 0.04, 0.26, 0.46, 1.03, -0.24, '#f2c300'], [0.18, 0.10, 0.20, 0.46, 1.09, -0.24, '#f2c300'],
    [0.22, 0.018, 0.28, 0.44, 1.02, -0.46, '#8b5e34'], [0.18, 0.01, 0.23, 0.44, 1.031, -0.46, '#eef2f5'],
  ]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
  cabInt.receiveShadow = true;
  g.add(cabInt);

  // animated console shifter + windshield wipers
  const shifter = new THREE.Group(); shifter.position.set(0, 1.13, -0.62); g.add(shifter);
  shifter.add(new THREE.Mesh(vox([
    [0.10, 0.03, 0.14, 0, 0.01, 0, '#181c20'],
    [0.028, 0.20, 0.028, 0, 0.10, 0, '#16191c'],
    [0.062, 0.062, 0.085, 0, 0.21, 0, '#b9bec2'],
  ]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65 })));
  const wiperFrame = new THREE.Group(); wiperFrame.position.set(0, 1.56, -1.35); wiperFrame.rotation.x = 0.44; g.add(wiperFrame);
  const wiperGeo = vox([[0.018, 0.46, 0.016, 0, 0.23, 0, '#14171a'], [0.014, 0.36, 0.012, 0.018, 0.27, 0, '#23282d']]);
  const wiperMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
  const wiperL = new THREE.Group(); wiperL.position.set(-0.72, 0.02, 0); wiperL.rotation.z = -1.38; wiperL.add(new THREE.Mesh(wiperGeo, wiperMat));
  const wiperR = new THREE.Group(); wiperR.position.set(-0.04, 0.02, 0); wiperR.rotation.z = -1.38; wiperR.add(new THREE.Mesh(wiperGeo, wiperMat));
  wiperFrame.add(wiperL, wiperR);

  // amber light bar on the roof + whip antenna with orange flag
  const barMat = ownMat('#ffb020', { rough: 0.3 });
  g.add(new THREE.Mesh(plainBoxes([-0.42, -0.14, 0.14, 0.42].map(x => [0.24, 0.08, 0.2, x, 2.41, -0.78])), barMat));
  const whip = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.02, 2.6, 5), mat('#24292d', { rough: 0.6 }));
  whip.position.set(0.95, 2.8, 2.95);
  const flag = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.22, 0.34).translate(0, 0, 0.17), mat('#ff7a1a', { rough: 0.75 }));
  flag.position.set(0.95, 3.98, 2.95);
  g.add(whip, flag);

  // ---- live instrument cluster (Slope Walk design) ----
  const gc = document.createElement('canvas'); gc.width = 384; gc.height = 112; const gg = gc.getContext('2d');
  const gtex = new THREE.CanvasTexture(gc); gtex.colorSpace = THREE.SRGBColorSpace;
  const gauges = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.135), new THREE.MeshBasicMaterial({ map: gtex, toneMapped: false }));
  gauges.position.set(-0.45, 1.585, -0.944); gauges.rotation.x = -0.15; g.add(gauges);

  function drawTruckGauges(st = {}) {
    const v = st.speed || 0, kmh = Math.abs(v) * 3.6;
    const gear = Math.abs(v) < 0.04 ? 'P' : v < 0 ? 'R' : 'D';
    const rpm = Math.min(6, 0.8 + (kmh / 10) * 1.4);
    const hdg = (((-(st.heading || 0) * 180 / Math.PI) % 360) + 360) % 360;
    gg.fillStyle = '#090d11'; gg.fillRect(0, 0, 384, 112);
    const dial = (cx, val, max, lab) => {
      gg.strokeStyle = '#253038'; gg.lineWidth = 6; gg.beginPath(); gg.arc(cx, 60, 40, Math.PI * 0.75, Math.PI * 2.25); gg.stroke();
      gg.strokeStyle = '#4fd1c5'; gg.lineWidth = 3; gg.beginPath(); gg.arc(cx, 60, 40, Math.PI * 0.75, Math.PI * 0.75 + Math.min(1, val / max) * Math.PI * 1.5); gg.stroke();
      const ang = Math.PI * 0.75 + Math.min(1, val / max) * Math.PI * 1.5;
      gg.strokeStyle = '#ff5a3a'; gg.lineWidth = 3; gg.beginPath(); gg.moveTo(cx, 60); gg.lineTo(cx + Math.cos(ang) * 34, 60 + Math.sin(ang) * 34); gg.stroke();
      gg.fillStyle = '#eef5f8'; gg.font = '700 18px monospace'; gg.textAlign = 'center'; gg.fillText(Math.round(val), cx, 84);
      gg.fillStyle = '#7f93a0'; gg.font = '600 10px monospace'; gg.fillText(lab, cx, 100);
    };
    dial(78, kmh, 40, 'KM/H');
    dial(306, rpm * 1000, 6000, 'RPM');
    gg.fillStyle = '#141b22'; gg.fillRect(142, 16, 100, 80);
    gg.fillStyle = gear === 'R' ? '#ff9f43' : '#4fd1c5'; gg.font = '700 32px monospace'; gg.textAlign = 'center'; gg.fillText(gear, 192, 54);
    gg.fillStyle = '#ffd27a'; gg.font = '700 12px monospace'; gg.fillText('4×4 HI', 192, 76);
    gg.fillStyle = '#8fa3ae'; gg.font = '600 11px monospace'; gg.fillText(`${String(Math.round(hdg)).padStart(3, '0')}°`, 192, 91);
    gtex.needsUpdate = true;
  }

  // ---- raised tablet-style center infotainment screen (hosts live rear camera PIP + HUD) ----
  const screenGroup = new THREE.Group();
  screenGroup.position.set(0.03, 1.525, -0.908);
  screenGroup.rotation.order = 'YXZ';
  screenGroup.rotation.set(-0.12, -0.11, 0);
  g.add(screenGroup);
  screenGroup.add(new THREE.Mesh(vox([
    [0.436, 0.258, 0.020, 0, 0, -0.012, '#14181c'],
    [0.442, 0.264, 0.010, 0, 0, -0.018, '#465059'],
    [0.13, 0.085, 0.075, 0, -0.035, -0.052, '#1d2227'],
  ]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65 })));
  const scrGeo = new THREE.PlaneGeometry(0.41, 0.23);
  const sc = document.createElement('canvas'); sc.width = 512; sc.height = 288; const sg = sc.getContext('2d');
  const stex = new THREE.CanvasTexture(sc); stex.colorSpace = THREE.SRGBColorSpace;
  const standbyScreen = new THREE.Mesh(scrGeo, new THREE.MeshBasicMaterial({ map: stex, toneMapped: false }));
  screenGroup.add(standbyScreen);

  function drawStandbyScreen(st = {}) {
    const ck = fmtClock(), v = st.speed || 0, gear = Math.abs(v) < 0.04 ? 'P' : v < 0 ? 'R' : 'D';
    sg.fillStyle = '#070e16'; sg.fillRect(0, 0, 512, 288);
    sg.fillStyle = '#0d1926'; sg.fillRect(0, 0, 512, 36);
    rrect(sg, 14, 9, 44, 18, 5); sg.fillStyle = 'rgba(79,209,197,.18)'; sg.fill();
    sg.fillStyle = '#4fd1c5'; sg.font = '700 11px monospace'; sg.textAlign = 'center'; sg.fillText('4×4', 36, 22);
    rrect(sg, 66, 9, 54, 18, 5); sg.fillStyle = 'rgba(255,210,122,.22)'; sg.fill();
    sg.fillStyle = '#ffd27a'; sg.fillText('TOW', 93, 22);
    sg.fillStyle = '#9db5c4'; sg.font = '600 12px monospace'; sg.textAlign = 'right';
    sg.fillText(ck.full, 496, 22);
    rrect(sg, 14, 48, 484, 192, 12); sg.fillStyle = '#0d1824'; sg.fill();
    sg.strokeStyle = 'rgba(79,209,197,.32)'; sg.lineWidth = 1.5; sg.stroke();
    sg.fillStyle = '#4fd1c5'; sg.font = '700 18px system-ui,sans-serif'; sg.textAlign = 'center';
    sg.fillText('HITCH SPOTTER · TOW MODE', 256, 124);
    sg.fillStyle = '#dbe8f0'; sg.font = '600 14px monospace';
    sg.fillText(`GEAR ${gear}  ·  REAR CAMERA LIVE`, 256, 158);
    sg.fillStyle = '#8fa7b8'; sg.font = '600 12px system-ui,sans-serif';
    sg.fillText('Q Left Mirror   ·   C Dash   ·   E Right Mirror   ·   X Rear Window', 256, 272);
    stex.needsUpdate = true;
  }

  // ---- reflective mirror planes (textured live by world.js) ----
  const mirrors = {};
  const mirrorFace = (w, h) => new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: '#9cb6c7' }));
  mirrors.rear = mirrorFace(0.20, 0.052);
  mirrors.rear.position.set(0, 2.08, -1.024); g.add(mirrors.rear);
  mirrors.left = mirrorFace(0.19, 0.25);
  mirrors.left.position.set(-1.17, 1.78, -0.992); g.add(mirrors.left);
  mirrors.right = mirrorFace(0.19, 0.25);
  mirrors.right.position.set(1.17, 1.78, -0.992); g.add(mirrors.right);
  // lower convex blind-spot mirror strips (live tint matching main tow mirrors)
  mirrors.leftSpot = new THREE.Mesh(new THREE.PlaneGeometry(0.185, 0.068), new THREE.MeshBasicMaterial({ color: '#9ab4c4' }));
  mirrors.leftSpot.position.set(-1.17, 1.615, -0.992); g.add(mirrors.leftSpot);
  mirrors.rightSpot = new THREE.Mesh(new THREE.PlaneGeometry(0.185, 0.068), new THREE.MeshBasicMaterial({ color: '#9ab4c4' }));
  mirrors.rightSpot.position.set(1.17, 1.615, -0.992); g.add(mirrors.rightSpot);
  mirrors.back = new THREE.Mesh(scrGeo, new THREE.MeshBasicMaterial({ color: '#0d1217', toneMapped: false }));
  mirrors.back.position.set(0, 0, 0.002); screenGroup.add(mirrors.back);
  mirrors.backHud = new THREE.Mesh(scrGeo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false }));
  mirrors.backHud.position.set(0, 0, 0.004); mirrors.backHud.renderOrder = 4; screenGroup.add(mirrors.backHud);

  // ---- Class IV hitch (exact hitch-spotter coordinates so hookup, chains, cord & hotspots align) ----
  const BLK = mat('#1b1e22', { rough: 0.55, metal: 0.25 }), ZN = mat('#bfc5cb', { rough: 0.32, metal: 0.8 });
  const CH = mat(PAL.chrome, { rough: 0.3, metal: 0.8 });
  const bx = -TK.ball, RY = 0.47;
  root.add(rbox(-1.23, -1.15, 0.43, 0.51, -0.56, 0.56, BLK, 0.01));                                       // crossmember
  for (const s of [-1, 1]) root.add(rbox(-1.23, -0.85, 0.40, 0.56, s * 0.45, s * 0.47, BLK, 0.006));     // side brackets to frame
  root.add(rbox(-1.30, -1.15, RY - 0.032, RY + 0.032, -0.032, 0.032, BLK, 0.006));                        // receiver tube
  root.add(rbox(-1.305, -1.27, RY - 0.037, RY + 0.037, -0.037, 0.037, BLK, 0.006));                       // mouth collar
  for (const s of [-1, 1]) {
    const [lx, ly, lz] = LOOP[s < 0 ? 'D' : 'P'];
    const out = [[-1.30, 0.452], [-1.30, lz - 0.01], [lx - 0.03, lz - 0.026], [lx + 0.02, lz - 0.026], [-1.20, lz + 0.006], [-1.20, 0.452]];
    root.add(sidePlate(out, ly - 0.004, ly + 0.004, BLK, [circle(lx, lz, 0.011, 14)]));
  }
  const px = -1.215;
  root.add(tube([px, RY, -0.052], [px, RY, 0.058], 0.008, ZN));
  root.add(wire([[px, RY, -0.052], [px, RY - 0.004, -0.06], [px, RY - 0.02, -0.062], [px, RY - 0.07, -0.062]], 0.008, ZN, 12));
  root.add(wire([[px - 0.02, RY + 0.001, 0.063], [px + 0.025, RY + 0.001, 0.063], [px + 0.038, RY - 0.012, 0.065], [px + 0.025, RY - 0.03, 0.066], [px - 0.01, RY - 0.03, 0.066], [px - 0.032, RY - 0.012, 0.064], [px - 0.026, RY, 0.063]], 0.0024, ZN, 40));
  root.add(rbox(-1.39, -1.30, RY - 0.0254, RY + 0.0254, -0.0254, 0.0254, ZN, 0.004));
  root.add(rbox(-1.415, -1.385, RY - 0.03, 0.53, -0.0375, 0.0375, ZN, 0.006));
  const pl = [[-1.40, -0.0375]];
  for (let i = 0; i <= 12; i++) { const a = -Math.PI / 2 - i / 12 * Math.PI; pl.push([bx + Math.cos(a) * 0.0375, Math.sin(a) * 0.0375]); }
  pl.push([-1.40, 0.0375]);
  root.add(plate(pl, 0.506, 0.53, ZN, [], 0.003));
  const base = hex(0.04, 0.013, CH); base.position.set(bx, 0.5365, 0); root.add(base);
  root.add(tube([bx, 0.543, 0], [bx, 0.553, 0], 0.0185, CH, 20));
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.0294, 28, 18), mat('#e4e8eb', { rough: 0.12, metal: 0.95 }));
  ball.position.set(bx, 0.57, 0); ball.castShadow = true; root.add(ball);
  root.add(tube([bx, 0.47, 0], [bx, 0.506, 0], 0.0127, ZN));
  const nut = hex(0.024, 0.02, ZN); nut.position.set(bx, 0.492, 0); root.add(nut);
  const [sx, sy, sz] = SOCKET;
  root.add(rbox(sx + 0.026, sx + 0.03, sz - 0.04, sz + 0.04, sy - 0.04, sy + 0.04, BLK, 0.006));
  root.add(tube([sx + 0.028, sz, sy], [sx + 0.004, sz, sy], 0.033, BLK, 24));
  root.add(tube([sx + 0.004, sz, sy], [sx + 0.002, sz, sy], 0.026, mat('#0c0d0f'), 20));
  const lid = new THREE.Group(); lid.position.set(sx + 0.004, sz + 0.036, sy); root.add(lid);
  lid.add(tube([-0.002, -0.036, 0], [-0.011, -0.036, 0], 0.035, BLK, 24));
  lid.add(rbox(-0.012, -0.004, -0.082, -0.07, -0.01, 0.01, BLK, 0.003));
  lid.add(tube([0, 0, -0.02], [0, 0, 0.02], 0.004, ZN));
  let lidA = 0;

  // ---- wheels (front pair steers) ----
  const spin = [], steer = [], pivots = [];
  root.add(makeAxle());
  for (const [x, front] of [[0, false], [WB, true]]) for (const s of [-1, 1]) {
    const pivot = new THREE.Group(); pivot.position.set(x, R, s * (TRACK / 2 * 1.02)); root.add(pivot);
    const side = new THREE.Group(); if (s < 0) side.rotation.y = Math.PI; pivot.add(side);
    const w = makeWheel(); w.add(makeNutRing()); w.userData.left = s < 0; side.add(w); spin.push(w); pivots.push(pivot);
    if (front) steer.push(pivot);
  }

  const tailgate = new THREE.Group(); tailgate.position.set(-1.02, 1.32, 0); root.add(tailgate);

  shadows(root);
  for (const k in mirrors) mirrors[k].castShadow = false;
  standbyScreen.castShadow = false;
  gauges.castShadow = false;
  wsGlass.castShadow = false;
  sunStrip.castShadow = false;
  sideGlass.castShadow = false;

  pack(root, [g, steerWheel, shifter, flag, lid, ...pivots, ...spin]);

  // Driver's eyes & hip in root frame (Slope Walk seat at sx=-0.45, sz=-0.22 -> hx=2.07, hz=-0.45)
  const eye = new THREE.Vector3(2.04, 1.69, -0.45);
  const seatHip = new THREE.Vector3(2.07, 1.00, -0.45);

  drawTruckGauges({});
  drawStandbyScreen({});

  let roll = 0, t = 0, dashT = 0;
  function update(dt, { speed = 0, steer: st = 0, heading = 0, inCab = false, dyn = {}, socketOpen = false } = {}) {
    t += dt;
    lidA += ((socketOpen ? -1.95 : 0) - lidA) * Math.min(1, dt * 10); lid.rotation.z = lidA;
    roll += speed * dt / R;
    for (const w of spin) w.rotation.z = -roll * (w.userData.left ? -1 : 1);
    for (const p of steer) p.rotation.y = -st;
    steerWheel.rotation.z = -st * 2.8;
    shifter.rotation.x = Math.abs(speed) < 0.04 ? -0.22 : speed < 0 ? -0.08 : 0.18;
    flag.rotation.y = Math.sin(t * 3.3) * 0.3 + Math.min(0.8, Math.abs(speed) * 0.05);
    glassMat.opacity = inCab ? 0.08 : 0.36;
    for (const s of [-1, 1]) {
      const on = dyn.lamp?.(s) ?? dyn.brake;
      brake[s].material.color.set(on ? PAL.lampRedOn : PAL.lampRed);
      brake[s].material.emissive.set(on ? '#c0170f' : '#000000');
      rev[s].material.emissive.set(dyn.rev ? '#e6e6dc' : '#000000');
    }
    barMat.color.set(dyn.beacon ? '#ffd060' : '#d89018');
    barMat.emissive.set(dyn.beacon ? PAL.amberOn : '#000000');
    if (inCab && (dashT -= dt) <= 0) {
      dashT = 0.08;
      drawTruckGauges({ speed, heading });
      if (!mirrors.back.visible) drawStandbyScreen({ speed });
    }
  }
  return { root, spin, pivots, eye, seatHip, mirrors, glass: glassMat, steerWheel, tailgate, update };
}
