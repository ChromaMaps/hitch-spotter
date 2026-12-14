// Crew-cab ¾-ton pickup, smooth low-poly, no brand marks.
// Local frame = the sim's truck frame: origin on the ground under the rear axle,
// +X forward, +Y up, +Z to the right (passenger side). Wheelbase 3.70 m.
// The hitch ball, safety loops and 7-pin socket sit exactly where the sim puts them
// (TK.ball, LOOP, SOCKET in sim/constants.js), so chains, cord and hotspots line up.
import * as THREE from 'three';
import { mat, ownMat, PAL, rbox, tube, profile, arc, wheel, shadows } from './kit.js';
import { TK, LOOP, SOCKET } from '../../sim/constants.js';

const WB = TK.L, R = 0.40;             // wheelbase, tire radius
const BODY_W = 1.98, HW = BODY_W / 2;  // body width

export function makeTruck({ paint = PAL.paint } = {}) {
  const root = new THREE.Group(); root.name = 'truck';
  const P = mat(paint, { rough: 0.42, metal: 0.15 }), PD = mat(PAL.paintDark, { rough: 0.5, metal: 0.1 });
  const T = mat(PAL.trim, { rough: 0.7 }), CH = mat(PAL.chrome, { rough: 0.3, metal: 0.8 }), ST = mat(PAL.steel, { rough: 0.5, metal: 0.4 });
  const glassMat = ownMat('#5d7d90', { rough: 0.06, metal: 0.2, opacity: 0.45, side: THREE.DoubleSide });

  // ---- underbody and frame ----
  root.add(rbox(-1.15, 4.6, 0.34, 0.56, -0.46, 0.46, T, 0.04));
  // ---- front: hood and fenders (solid engine bay) ----
  const front = [[3.18, 0.5], ...arc(WB, R, 0.48, Math.PI, 0, 12), [4.88, 0.5], [4.98, 0.66], [4.98, 1.1], [4.86, 1.22], [3.24, 1.3]];
  root.add(profile(front, BODY_W, 0, P, 0.045));
  root.add(profile([[3.2, 1.28], [4.82, 1.215], [4.82, 1.235], [3.2, 1.305]], 0.7, 0, PD, 0.01));      // hood crease
  // ---- cab lower: two side panels, floor, firewall and back wall (hollow, so the driver sits inside) ----
  const side = [[0.98, 0.5], [3.2, 0.5], [3.2, 1.3], [0.98, 1.28]];
  for (const s of [-1, 1]) {
    root.add(profile(side, 0.07, s * (HW - 0.035), P, 0.02));
    root.add(rbox(1.0, 3.18, 0.5, 0.62, s * HW - 0.05, s * HW + 0.05, T, 0.03));                       // rocker
    root.add(rbox(2.02, 2.06, 0.64, 1.26, s * (HW + 0.004) - 0.004, s * (HW + 0.004) + 0.004, PD, 0.002)); // door seam
    root.add(rbox(2.5, 2.7, 1.04, 1.08, s * (HW + 0.012) - 0.012, s * (HW + 0.012) + 0.012, T, 0.01));     // door handles
    root.add(rbox(1.45, 1.65, 1.04, 1.08, s * (HW + 0.012) - 0.012, s * (HW + 0.012) + 0.012, T, 0.01));
  }
  root.add(rbox(1.0, 3.2, 0.5, 0.58, -HW + 0.06, HW - 0.06, mat(PAL.liner, { rough: 0.9 }), 0.02));      // cab floor
  root.add(rbox(3.12, 3.22, 0.56, 1.28, -HW + 0.06, HW - 0.06, T, 0.02));                                   // firewall
  root.add(rbox(0.98, 1.06, 0.56, 1.28, -HW + 0.06, HW - 0.06, P, 0.02));                                   // cab back wall
  // ---- cab upper: roof, pillars, glass ----
  const gh = { back: 0.98, top0: 1.1, top1: 2.72, front: 3.24, y0: 1.28, y1: 1.93 };
  root.add(profile([[gh.top0 - 0.02, gh.y1 - 0.06], [gh.top1 + 0.02, gh.y1 - 0.06], [gh.top1 + 0.04, gh.y1], [gh.top0 - 0.04, gh.y1 + 0.02]], 1.78, 0, P, 0.04));  // roof
  for (const s of [-1, 1]) {
    const z = s * 0.86;
    root.add(tube([gh.front, gh.y0, z], [gh.top1, gh.y1 - 0.03, z * 0.97], 0.045, P));                 // A-pillar
    root.add(tube([2.04, gh.y0, z], [2.04, gh.y1 - 0.03, z * 0.97], 0.04, T));                          // B-pillar (black trim)
    root.add(tube([gh.back + 0.02, gh.y0, z], [gh.top0, gh.y1 - 0.03, z * 0.97], 0.055, T));            // C-pillar (black trim)
    root.add(rbox(gh.back, gh.front, 1.27, 1.31, z * 1.12 - 0.012, z * 1.12 + 0.012, T, 0.01));         // beltline molding
  }
  const glass = (pts, z, depth) => { const m = profile(pts, depth, z, glassMat, 0); m.castShadow = false; m.renderOrder = 3; return m; };
  for (const s of [-1, 1]) root.add(glass([[gh.back + 0.04, gh.y0], [gh.front - 0.04, gh.y0], [gh.top1, gh.y1 - 0.06], [gh.top0, gh.y1 - 0.06]], s * 0.87, 0.01));
  {                                                                                                         // windshield and rear window
    const pane = (x0, x1, faceX) => {                                       // a pane from the sill at x0 to the roof edge at x1
      const p = new THREE.Mesh(new THREE.PlaneGeometry(1.7, Math.hypot(x1 - x0, gh.y1 - gh.y0)), glassMat);
      p.position.set((x0 + x1) / 2, (gh.y0 + gh.y1) / 2 - 0.03, 0); p.rotation.order = 'YXZ';
      p.rotation.y = faceX * Math.PI / 2; p.rotation.x = faceX * Math.atan2(x0 - x1, gh.y1 - gh.y0) * -1; p.renderOrder = 3; return p;
    };
    root.add(pane(gh.front, gh.top1, 1), pane(gh.back, gh.top0, -1));
  }
  root.add(rbox(2.25, 2.6, 1.93, 2.0, -0.42, 0.42, mat(PAL.amber, { rough: 0.4 }), 0.03));                // amber light bar
  const beacon = rbox(2.28, 2.57, 1.97, 2.02, -0.38, 0.38, ownMat(PAL.amber, { rough: 0.3 }), 0.02); root.add(beacon);

  // ---- bed ----
  const bedSide = [[-1.25, 0.5], ...arc(0, R, 0.48, Math.PI, 0, 12), [0.94, 0.5], [0.94, 1.32], [-1.25, 1.32]];
  for (const s of [-1, 1]) {
    root.add(profile(bedSide, 0.08, s * (HW - 0.04), P, 0.02));
    root.add(rbox(-1.25, 0.94, 1.3, 1.36, s * (HW - 0.04) - 0.06, s * (HW - 0.04) + 0.06, T, 0.02));    // bed rail cap
  }
  const liner = mat(PAL.liner, { rough: 0.9 });
  root.add(rbox(-1.2, 0.92, 0.78, 0.86, -HW + 0.08, HW - 0.08, liner, 0.02));                             // bed floor
  root.add(rbox(0.86, 0.94, 0.86, 1.32, -HW + 0.08, HW - 0.08, P, 0.02));                                 // bulkhead
  for (const s of [-1, 1]) root.add(rbox(-0.32, 0.32, 0.78, 1.02, s > 0 ? HW - 0.44 : -HW + 0.2, s > 0 ? HW - 0.2 : -HW + 0.44, liner, 0.04));  // wheel tubs
  const tailgate = new THREE.Group(); tailgate.position.set(-1.25, 0.62, 0); root.add(tailgate);           // hinged at the bottom
  tailgate.add(rbox(-0.07, 0.0, 0, 0.7, -HW + 0.02, HW - 0.02, P, 0.025));
  tailgate.add(rbox(-0.085, -0.065, 0.48, 0.56, -0.16, 0.16, T, 0.01));                                   // handle

  // ---- bumpers, grille, lights ----
  root.add(rbox(-1.31, -1.2, 0.5, 0.68, -HW, HW, CH, 0.04));                                              // rear bumper
  root.add(rbox(-1.32, -1.26, 0.665, 0.69, -0.35, 0.35, T, 0.01));                                         // step pad
  root.add(rbox(4.95, 5.06, 0.44, 0.76, -HW - 0.01, HW + 0.01, CH, 0.05));                                // front bumper
  root.add(rbox(4.96, 5.0, 0.76, 1.08, -0.62, 0.62, T, 0.03));                                            // grille
  for (let i = 0; i < 4; i++) root.add(rbox(4.99, 5.005, 0.8 + i * 0.075, 0.83 + i * 0.075, -0.58, 0.58, CH, 0.005));
  for (const s of [-1, 1]) root.add(rbox(4.94, 4.99, 0.86, 1.06, s * 0.66, s * 0.94, mat('#f4f1df', { rough: 0.2, emissive: '#3a372a' }), 0.03));
  const brake = {}, rev = {};
  for (const s of [-1, 1]) root.add(rbox(4.92, 4.96, 0.84, 1.08, s * 0.63, s * 0.97, T, 0.03));                     // headlight bezels
  for (const s of [-1, 1]) {
    root.add(rbox(-1.3, -1.255, 0.84, 1.29, s * (HW - 0.115), s * (HW + 0.004), T, 0.02));                  // lamp housing
    brake[s] = rbox(-1.31, -1.28, 0.99, 1.27, s * (HW - 0.1), s * (HW - 0.012), ownMat(PAL.lampRed, { rough: 0.25 }), 0.015); root.add(brake[s]);
    rev[s] = rbox(-1.31, -1.28, 0.865, 0.975, s * (HW - 0.1), s * (HW - 0.012), ownMat(PAL.lampWhite, { rough: 0.25 }), 0.015); root.add(rev[s]);
  }
  for (const [x, s] of [[-0.62, 1], [WB + 0.55, 1], [-0.62, -1], [WB + 0.55, -1]]) root.add(rbox(x - 0.03, x + 0.03, 0.22, 0.5, s * 0.72, s * 0.9, T, 0.01)); // mud flaps

  // ---- hitch: receiver, drop shank, ball; loops; 7-pin socket (sim positions) ----
  const bx = -TK.ball;
  root.add(rbox(-1.33, -0.9, 0.42, 0.52, -0.05, 0.05, T, 0.01));                                         // receiver tube
  root.add(rbox(bx - 0.02, -1.3, 0.44, 0.5, -0.035, 0.035, ST, 0.008));                                   // shank
  root.add(rbox(bx - 0.06, bx + 0.06, 0.5, 0.53, -0.05, 0.05, ST, 0.01));                                 // ball mount
  root.add(tube([bx, 0.53, 0], [bx, 0.55, 0], 0.022, CH));
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.03, 20, 14), CH); ball.position.set(bx, 0.57, 0); ball.castShadow = true; root.add(ball);
  root.add(tube([-1.4, 0.47, -0.07], [-1.4, 0.47, 0.07], 0.007, mat(PAL.red)));                          // receiver pin
  for (const k of ['D', 'P']) {
    const [x, y, z] = LOOP[k], loop = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.008, 8, 18), CH);
    loop.position.set(x, z, y); loop.rotation.y = Math.PI / 2; root.add(loop);
  }
  { const [x, y, z] = SOCKET; root.add(tube([x + 0.06, z, y], [x - 0.02, z, y], 0.032, T)); root.add(rbox(x - 0.03, x - 0.01, z - 0.035, z + 0.035, y - 0.035, y + 0.035, mat(PAL.steelDark), 0.01)); }

  // ---- fender flares: dark arches around each wheel ----
  for (const x of [0, WB]) for (const sd of [-1, 1]) {
    const sh = new THREE.Shape(); sh.absarc(x, R, 0.535, -0.08, Math.PI + 0.08, false); sh.absarc(x, R, 0.47, Math.PI + 0.08, -0.08, true);
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.06, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 20 });
    g.translate(0, 0, sd > 0 ? HW - 0.03 : -HW - 0.03);
    root.add(new THREE.Mesh(g, T));
  }
  // ---- wheels (front pair steers) ----
  const spin = [], steer = [];
  for (const [x, front] of [[0, false], [WB, true]]) for (const s of [-1, 1]) {
    const pivot = new THREE.Group(); pivot.position.set(x, R, s * 0.86); root.add(pivot);
    const w = wheel(R, 0.28); if (s < 0) w.rotation.y = Math.PI; pivot.add(w); spin.push(w);
    if (front) steer.push(pivot);
  }

  // ---- mirrors: tow-mirror heads on arms; the reflective faces are planes the renderer textures ----
  const mirrors = {};
  const mirrorFace = (w, h) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: '#7d8a94' })); m.castShadow = false; return m; };
  for (const [s, key] of [[-1, 'left'], [1, 'right']]) {
    const z0 = s * (HW + 0.01), z1 = s * (HW + 0.22);
    root.add(tube([3.0, 1.34, z0], [2.92, 1.48, z1], 0.014, T)); root.add(tube([3.05, 1.6, z0], [2.92, 1.62, z1], 0.014, T));
    root.add(rbox(2.9, 2.98, 1.35, 1.75, z1 - 0.14, z1 + 0.14, T, 0.035));
    const f = mirrorFace(0.25, 0.37); f.position.set(2.895, 1.55, z1); f.rotation.y = -Math.PI / 2; root.add(f); mirrors[key] = f;
  }
  { const f = mirrorFace(0.26, 0.075); f.position.set(2.78, 1.83, 0); f.rotation.y = -Math.PI / 2; root.add(f); mirrors.rear = f;
    root.add(rbox(2.79, 2.82, 1.79, 1.87, -0.15, 0.15, T, 0.015)); }

  // ---- interior: seats, dash, wheel, screens ----
  const SEAT = mat(PAL.seat, { rough: 0.85 }), DASH = mat(PAL.dash, { rough: 0.8 });
  for (const z of [-0.45, 0.45]) {
    root.add(rbox(1.78, 2.28, 0.62, 0.86, z - 0.26, z + 0.26, SEAT, 0.06));                               // cushion
    const back = rbox(-0.06, 0.06, 0, 0.66, -0.25, 0.25, SEAT, 0.05); back.position.add(new THREE.Vector3(1.78, 0.86 + 0.33, z)); back.rotation.z = -0.22; root.add(back);
    root.add(rbox(1.66, 1.76, 1.5, 1.66, z - 0.13, z + 0.13, SEAT, 0.04));                                // headrest
  }
  root.add(rbox(1.08, 1.5, 0.62, 0.84, -0.86, 0.86, SEAT, 0.06));                                         // rear bench
  root.add(rbox(1.08, 1.2, 0.84, 1.42, -0.86, 0.86, SEAT, 0.05));
  root.add(rbox(2.9, 3.14, 0.9, 1.3, -HW + 0.08, HW - 0.08, DASH, 0.06));                                // dash
  root.add(rbox(2.72, 2.95, 1.25, 1.38, -0.75, -0.18, DASH, 0.05));                                        // cluster hood
  root.add(rbox(2.4, 3.0, 0.6, 0.98, -0.12, 0.12, DASH, 0.04));                                            // console
  const steerWheel = new THREE.Group(); steerWheel.position.set(2.56, 1.24, -0.45); steerWheel.rotation.order = 'ZYX'; steerWheel.rotation.z = 1.05; root.add(steerWheel);
  steerWheel.add(new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.018, 8, 28), T)); steerWheel.children[0].rotation.y = Math.PI / 2;
  steerWheel.add(rbox(-0.012, 0.012, -0.03, 0.03, -0.19, 0.19, T, 0.01)); steerWheel.add(rbox(-0.012, 0.012, -0.19, 0.0, -0.025, 0.025, T, 0.01));
  root.add(tube([2.58, 1.24, -0.45], [2.84, 1.1, -0.45], 0.03, T));                                        // column
  const screen = (w, h, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: '#0d1217' })); m.position.set(x, y, z); m.rotation.y = -Math.PI / 2; m.rotation.order = 'YXZ'; m.rotation.x = -0.32; m.castShadow = false; root.add(m); return m; };
  mirrors.back = screen(0.44, 0.25, 2.86, 1.36, 0.02);                                                     // centre screen: rear camera
  mirrors.backHud = screen(0.44, 0.25, 2.858, 1.36, 0.02); mirrors.backHud.material.transparent = true; mirrors.backHud.renderOrder = 4;
  root.add(rbox(2.89, 2.93, 1.2, 1.52, -0.24, 0.28, T, 0.02));                                              // screen bezel
  const gauge = screen(0.36, 0.11, 2.74, 1.3, -0.46);
  { const c = document.createElement('canvas'); c.width = 256; c.height = 80; const g = c.getContext('2d');
    g.fillStyle = '#0d1217'; g.fillRect(0, 0, 256, 80); g.strokeStyle = '#ffffff'; g.lineWidth = 3;
    for (const x of [64, 192]) { g.beginPath(); g.arc(x, 44, 30, Math.PI * 0.8, Math.PI * 2.2); g.stroke(); }
    gauge.material.map = new THREE.CanvasTexture(c); gauge.material.map.colorSpace = THREE.SRGBColorSpace; gauge.material.needsUpdate = true; }

  shadows(root);
  for (const k in mirrors) mirrors[k].castShadow = false;
  // the driver's eyes, sitting in the left seat
  const eye = new THREE.Vector3(2.02, 1.62, -0.45);
  const seatHip = new THREE.Vector3(2.1, 0.86, -0.45);

  let roll = 0;
  function update(dt, { speed = 0, steer: st = 0, inCab = false, dyn = {} } = {}) {
    roll += speed * dt / R;
    for (const w of spin) w.rotation.z = -roll * (w.rotation.y ? -1 : 1);
    for (const p of steer) p.rotation.y = -st;
    steerWheel.rotation.x = -st * 3.2;
    glassMat.opacity = inCab ? 0.07 : 0.45;
    for (const s of [-1, 1]) {
      const on = dyn.lamp?.(s) ?? dyn.brake;
      brake[s].material.color.set(on ? PAL.lampRedOn : PAL.lampRed); brake[s].material.emissive.set(on ? '#c0170f' : '#000000');
      rev[s].material.emissive.set(dyn.rev ? '#e6e6dc' : '#000000');
    }
    beacon.material.emissive.set(dyn.beacon ? PAL.amberOn : '#000000');
  }
  return { root, eye, seatHip, mirrors, glass: glassMat, steerWheel, tailgate, update };
}
