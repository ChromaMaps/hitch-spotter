// Draws the tire change: plays each step's motion after the sim accepts it, and says where to put the labels.
// In tire mode the truck sits at the world origin facing +x, so truck frame = world frame.
import * as THREE from 'three';
import * as shop from './art/shop.js';
import { pack } from './art/kit.js';
import { TK } from '../sim/constants.js';
import { STAR_ORDER, tireNextStep } from '../sim/tire.js';
import { emit } from '../sim/events.js';
import { S } from '../sim/state.js';

const { R, lugAt, FACE } = shop, WZ = -0.8925, JZ = -0.5;       // rear left wheel; jack between the spring and the wheel
const FLAT_SAG = 0.064, CLEAR = 0.06, CONTACT = 0.35;           // truck sits this low on the flat; lift above level; share of the jack travel before it touches the axle
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const sm = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }, lerp = (a, b, t) => a + (b - a) * t;
const V = (x, y, z) => new THREE.Vector3(x, y, z), qe = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
const OUT = qe(0, Math.PI, 0), AX = V(0, 0, 1);

export function makeTireRig(scene, truck) {
  const rig = new THREE.Group(); rig.visible = false; scene.add(rig);
  const corner = new THREE.Group(); corner.position.set(0, R, WZ); corner.rotation.y = Math.PI; corner.visible = false; truck.root.add(corner); corner.add(pack(shop.makeHub()));
  const good = pack(shop.makeWheel()), holder = { good: new THREE.Group(), flat: new THREE.Group() };
  holder.good.add(good); holder.flat.add(pack(shop.makeWheel({ flat: true }))); rig.add(holder.good, holder.flat);
  const nuts = Array.from({ length: 6 }, () => { const n = shop.makeNut(); rig.add(n); return n; });
  const jack = shop.makeJack(), jackG = new THREE.Group(); jackG.add(pack(jack.root, jack.moving)); rig.add(jackG);
  const rods = pack(shop.makeHandle()); rods.position.set(-0.62, 0.008, -1.3); rods.rotation.y = -0.06; rig.add(rods);
  const blocks = [-1, 1].map(s => { const c = pack(shop.makeChock()); c.rotation.y = s < 0 ? 0 : Math.PI; c.position.z = 0.9; rig.add(c); return c; });
  const bag = pack(shop.makeToolBag()); bag.position.set(-0.66, 0, -1.5); bag.rotation.y = -0.1; rig.add(bag);
  const wrench = pack(shop.makeWrench()); rig.add(wrench);
  const A = { chock: 0, jack: 0, brk: 0, off: 0, swap: 0, on: 0, tq: 0, turn: 0 };
  let owner = null, quiet = false;
  const v1 = V(0, 0, 0), v2 = V(0, 0, 0), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion();
  const path = (keys, s, pos, quat) => { let i = 1; while (i < keys.length - 1 && s > keys[i][0]) i++; const a = keys[i - 1], b = keys[i], u = sm((s - a[0]) / (b[0] - a[0])); pos.lerpVectors(a[1], b[1], u); quat.slerpQuaternions(a[2], b[2], u); };
  const up = (x, z) => V(x, R, z);

  /** The step whose motion is still playing (forward, or undoing), or ''. */
  function playing() {
    const T = S.tire; if (!T) return '';
    if (T.goal != null) return T.lugsOn ? 'lower' : 'jack'; if (A.tq !== T.torqued.length) return 'torque';
    if (A.on !== (T.lugsOn ? 6 : 0)) return T.swapped && A.swap < 1 ? 'swap' : 'lugsOn'; if (A.swap !== (T.swapped ? 1 : 0)) return 'swap';
    if (A.off !== (T.lugsOff ? 6 : 0)) return 'lugsOff'; if (A.brk !== (T.broken ? 6 : 0)) return 'break'; if (A.chock !== (T.chocked ? 1 : 0)) return 'chock'; return '';
  }
  // move one motion toward its target; tick(n) runs each time it passes a whole number
  function go(k, to, rate, dt, tick) {
    const was = A[k]; if (was === to) return; const d = dt * rate * (still ? 8 : 1);
    A[k] = was < to ? Math.min(to, was + d) : Math.max(to, was - d * 2.2);
    if (tick && Math.floor(A[k] + 0.55) !== Math.floor(was + 0.55)) tick(Math.floor(was + 0.55));
  }
  const snd = (k, n) => { if (!quiet) emit('sound', k, n); };

  function update(dt) {
    const T = S.state === 'tire' ? S.tire : null;
    rig.visible = corner.visible = !!T; truck.spin[0].visible = !T;
    if (!T) { truck.pivots.forEach(p => { p.position.y = R; }); owner = null; return 0; }
    if (owner !== T) { owner = T; for (const k in A) A[k] = 0; }
    // seconds per step at these rates: blocks 6, loosen 14, nuts 13, swap 17, each nut tightened 3
    go('chock', T.chocked ? 1 : 0, 0.17, dt);
    go('brk', T.broken ? 6 : 0, 0.43, dt, n => snd('creak', n)); go('jack', T.broken && A.brk >= 6 ? 1 : 0, 0.55, dt);
    if (T.lugsOff || A.swap <= 0) go('off', T.lugsOff ? 6 : 0, 0.46, dt, n => snd('nut', n));
    if (T.swapped ? A.off >= 6 : A.on <= 0) { const w = A.swap; go('swap', T.swapped ? 1 : 0, 0.06, dt); for (const [at, s] of [[0.5, 'thud'], [0.97, 'clunk']]) if ((w < at) !== (A.swap < at)) snd(s); }
    if (!T.lugsOn || A.swap >= 1) go('on', T.lugsOn ? 6 : 0, 0.46, dt, n => snd('nut', n));
    go('tq', T.torqued.length, 0.32, dt, n => snd('tight', n));
    if (T.goal != null) { const w = A.turn; A.turn += Math.min(dt, 0.1) * 3 * Math.sign(T.goal - T.lift); if (Math.floor(w / 1.05) !== Math.floor(A.turn / 1.05)) snd('jack', T.lift); }
    if (T.pumping) { const w = A.turn; A.turn += dt * 4.2 * (T.pumping > 0 ? 1 : -1); if (Math.floor(w / 1.05) !== Math.floor(A.turn / 1.05)) snd('jack', T.lift); }

    const base = T.swapped ? 0 : -FLAT_SAG, L = T.lift, h = L < CONTACT ? base : lerp(base, CLEAR, sm((L - CONTACT) / (1 - CONTACT)));   // height of this corner against level
    truck.root.rotation.x = h / 1.785; truck.root.position.y = h / 2; truck.root.updateMatrixWorld();
    truck.pivots.forEach(p => { p.position.y = p.position.z < 0 && p.position.x > 1 ? R - h : R; });       // the front wheel on this side stays on the ground
    const axle = y => R + y - 0.042;
    const gone = T.lowered ? sm(A.tq) : 0, under = sm(A.jack) * (1 - gone), on = under > 0.97;                    // from the kit beside the wheel to its place under the axle, and back
    jack.pose(L < CONTACT ? lerp(lerp(0.13, 0.2, under), axle(base), sm(L / CONTACT)) : axle(h), A.turn, on); rods.visible = !on;
    { const a = sm(under / 0.55), b = sm((under - 0.45) / 0.55); jackG.position.set(lerp(-1.25, -0.8, a) + 0.8 * b, Math.sin(Math.min(1, under * 1.4) * Math.PI) * 0.05, lerp(-1.45, JZ, a)); jackG.rotation.y = (1 - b) * 0.5; }
    blocks.forEach((c, i) => { c.visible = A.chock > 0; c.position.x = TK.L + (i ? 1 : -1) * (0.36 + (1 - sm(A.chock * 1.3 - i * 0.3)) * 0.5); });

    corner.getWorldPosition(v1); corner.getWorldQuaternion(q1);
    const off = d => V(v1.x, v1.y, v1.z - d), lay = [V(-1.6, 0.135, -1.9), qe(-Math.PI / 2, 0, 0.5)];
    path([[0, off(0), q1], [0.16, off(0.4), OUT], [0.4, V(-1.3, 0.62, -1.8), qe(-0.6, Math.PI, 0)], [0.52, ...lay], [1, ...lay]], A.swap, holder.flat.position, holder.flat.quaternion);
    path([[0, up(1.32, -1.5), qe(0, Math.PI - 0.25, 0)], [0.46, up(1.32, -1.5), qe(0, Math.PI - 0.25, 0)], [0.74, up(0, -1.45), OUT], [0.84, off(0.45), OUT], [1, off(0), q1]], A.swap, holder.good.position, holder.good.quaternion);
    good.rotation.z = -2.6 * (1 - sm((A.swap - 0.46) / 0.28));

    let at = null, ang = 0;
    nuts.forEach((n, i) => {
      const k = STAR_ORDER.indexOf(i), out = sm(A.off - k) - sm(A.on - k), [x, y] = lugAt(i);
      v2.set(x, y, FACE + 0.002 + Math.min(out, 0.35) / 0.35 * 0.075).applyQuaternion(q1).add(v1);
      const bx = bag.position.x + (i % 3 - 1) * 0.055, bz = bag.position.z + (i < 3 ? -0.03 : 0.03), u = sm((out - 0.35) / 0.65);
      n.position.set(lerp(v2.x, bx, u), lerp(v2.y, 0.0085, u) + Math.sin(u * Math.PI) * 0.12, lerp(v2.z, bz, u));
      n.quaternion.copy(q1).multiply(q2.setFromAxisAngle(AX, out * -14 + sm(A.brk - k) * -0.8)); if (u > 0) n.quaternion.slerp(qe(-Math.PI / 2, 0, i), u);
      n.userData.mark.visible = T.torqued.includes(i) && A.tq >= k + 0.9;
      const turning = T.broken && A.brk < 6 && Math.floor(A.brk) === k ? A.brk - k : T.lowered && A.tq < T.torqued.length && Math.floor(A.tq) === k ? A.tq - k : null;
      if (turning != null) {
        const loosen = A.brk < 6;
        at = V(x, y, FACE + 0.01 + 0.1 * Math.max(0, Math.abs(turning - 0.5) * 2 - 0.8) / 0.2).applyQuaternion(q1).add(v1);
        ang = loosen ? 0.35 + sm((turning - 0.25) / 0.45) * 0.8 : 0.5 - sm((turning - 0.2) / 0.55) * 0.9;
      }
    });
    wrench.visible = !on || T.lowered;                    // while the jack is in use the wrench is on its handle
    if (at) { wrench.position.copy(at); wrench.quaternion.copy(q1).multiply(q2.setFromAxisAngle(AX, ang)); }
    else { wrench.position.set(bag.position.x - 0.2, 0.022, bag.position.z + 0.1); wrench.quaternion.copy(qe(-Math.PI / 2, 0, 0.12)); }
    return h;
  }
  /** Finish the motion that is playing. */
  function skip() { quiet = true; for (let i = 0; i < 8; i++) update(40); quiet = false; }
  /** Labels for the parts in play: [id, text, x, y, z] in world space (y up). */
  function spots() {
    const T = S.tire, now = playing() || tireNextStep()?.k, out = []; if (!T) return out;
    if (now === 'chock') out.push(['chock', 'Wheel blocks', 3.34, 0.2, 0.95]);
    if (now === 'jack' || now === 'lower') out.push([now, 'Turn the jack here', jack.hand[0], jack.hand[1], JZ], ['info', 'Under the axle, beside the flat', 0, R - 0.07 + truck.root.position.y, JZ]);
    if (now === 'lugsOff' || now === 'lugsOn') out.push([now, 'Nuts', bag.position.x, 0.03, bag.position.z]);
    if (now === 'swap') { const p = holder.good.position; out.push(['swap', 'Spare', p.x + 0.2, p.y + 0.3, p.z - 0.15]); }
    if (T.lowered && !T.done) for (let i = 0; i < 6; i++) { const [x, y] = lugAt(i); v2.set(x * 1.62, y * 1.62, FACE + 0.03); corner.localToWorld(v2); out.push(['nut' + i, String(STAR_ORDER.indexOf(i) + 1), v2.x, v2.y, v2.z]); }
    return out;
  }
  return { update, spots, playing, skip, A, finished: () => !!S.tire?.done && A.tq >= 6 };
}
