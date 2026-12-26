import * as THREE from 'three';
import { blob, box, drum, limb, mesh, paint, ring, type V3 } from './loft';

/** A racing cyclist down on the drops. The ground is at y = 0 and the front wheel is at -x. */

export const WHEEL = { r: 0.335, front: -0.5, rear: 0.5 };
/** middle of the cranks */
export const CRANK: V3 = [0.075, 0.27, 0];
const ARM = 0.1725;
/** centimetres that the feet stand off the middle */
const PEDAL_Z = 0.115;
const HIP: V3 = [0.255, 0.985, 0.075];
const THIGH = 0.43;
const SHIN = 0.45;

export function bikeWheel(): THREE.Group {
  const g = new THREE.Group();
  g.add(mesh([ring([0, 0, 0], WHEEL.r - 0.0125, 0.0125)], paint(0x17181a, 0.9)));
  const rim = new THREE.LatheGeometry(
    [
      [WHEEL.r - 0.07, 0],
      [WHEEL.r - 0.045, 0.011],
      [WHEEL.r - 0.022, 0.011],
      [WHEEL.r - 0.022, -0.011],
      [WHEEL.r - 0.045, -0.011],
      [WHEEL.r - 0.07, 0],
    ].map(([a, b]) => new THREE.Vector2(a, b)),
    56,
  ).rotateX(Math.PI / 2);
  g.add(mesh([rim, drum([0, 0, 0], 0.022, 0.08, 16)], paint(0x2b2e33, 0.4, 0.3)));
  const spokes = Array.from({ length: 20 }, (_, i) => limb([0.02, 0, i % 2 ? 0.025 : -0.025], [WHEEL.r - 0.06, 0, 0], 0.0013, 0.0013, 5).rotateZ((i / 20) * 2 * Math.PI));
  g.add(mesh(spokes, paint(0xc9ced4, 0.3, 0.7)));
  return g;
}

/** Where the knee is, for a foot at `ankle`: the legs bend forward. */
function knee(hip: V3, ankle: V3): V3 {
  const dx = ankle[0] - hip[0];
  const dy = ankle[1] - hip[1];
  const dz = ankle[2] - hip[2];
  const d = Math.min(Math.hypot(dx, dy, dz), THIGH + SHIN - 1e-3);
  const a = (THIGH * THIGH - SHIN * SHIN + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, THIGH * THIGH - a * a));
  const len = Math.hypot(dx, dy);
  // at right angles to the line from hip to ankle, on the side of the wind
  return [hip[0] + (dx * a) / d + (dy / len) * h, hip[1] + (dy * a) / d - (dx / len) * h, hip[2] + (dz * a) / d];
}

export interface Rider {
  /** put the cranks at an angle, radians */
  pedal(angle: number): void;
}

/** One leg with its shoe and crank, rebuilt from unit pieces as it goes round. */
function leg(group: THREE.Group, side: number, skin: THREE.Material, shorts: THREE.Material, shoe: THREE.Material, metal: THREE.Material): (angle: number) => void {
  const piece = (a: V3, b: V3, ra: number, rb: number, m: THREE.Material) => {
    // drawn from the origin along +y, to be put in place
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const o = mesh([limb([0, 0, 0], [0, len, 0], ra, rb)], m);
    group.add(o);
    return o;
  };
  const up = new THREE.Vector3(0, 1, 0);
  const dir = new THREE.Vector3();
  const set = (o: THREE.Object3D, a: V3, b: V3) => {
    o.position.set(...a);
    dir.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    o.quaternion.setFromUnitVectors(up, dir);
  };
  const thigh = piece([0, 0, 0], [0, THIGH, 0], 0.088, 0.058, shorts);
  const shin = piece([0, 0, 0], [0, SHIN, 0], 0.056, 0.036, skin);
  const foot = mesh([blob([-0.055, -0.045, 0], [0.135, 0.036, 0.044]), box([0.09, 0.016, 0.07], [-0.09, -0.085, 0])], shoe);
  const crank = mesh([limb([0, 0, 0], [0, ARM, 0], 0.014, 0.011, 8)], metal);
  group.add(foot, crank);
  return (angle) => {
    const a = angle + (side > 0 ? 0 : Math.PI);
    // forward along the top, as the wheels turn
    const pedal: V3 = [CRANK[0] - ARM * Math.sin(a), CRANK[1] + ARM * Math.cos(a), side * PEDAL_Z];
    const ankle: V3 = [pedal[0] + 0.09, pedal[1] + 0.098, side * PEDAL_Z];
    const hip: V3 = [HIP[0], HIP[1], side * HIP[2]];
    const k = knee(hip, ankle);
    set(thigh, hip, k);
    set(shin, k, ankle);
    foot.position.set(...ankle);
    foot.rotation.z = 0.12;
    set(crank, [CRANK[0], CRANK[1], side * 0.07], [pedal[0], pedal[1], side * 0.07]);
  };
}

export function buildCyclist(shirt = 0xf2b705): { group: THREE.Group; rider: Rider } {
  const g = new THREE.Group();
  const frame = paint(0x1f4fa3, 0.3, 0.3);
  const dark = paint(0x1c1d20, 0.7);
  const metal = paint(0xb7bcc3, 0.3, 0.8);
  const flesh = paint(0xc98f6b, 0.65);
  const jersey = paint(shirt, 0.6);
  const shorts = paint(0x1a1c22, 0.65);

  // ── bicycle ──
  const seat: V3 = [0.225, 0.8, 0];
  const headTop: V3 = [-0.375, 0.79, 0];
  const headLow: V3 = [-0.41, 0.655, 0];
  const rear: V3 = [WHEEL.rear, WHEEL.r, 0];
  const tubes = [
    limb(CRANK, seat, 0.017, 0.016, 10),
    limb([seat[0] - 0.01, 0.755, 0], headTop, 0.016, 0.017, 10),
    limb(CRANK, headLow, 0.023, 0.021, 10),
    limb(headLow, headTop, 0.021, 0.021, 10),
  ];
  for (const s of [1, -1]) {
    tubes.push(limb([CRANK[0], CRANK[1], s * 0.03], [rear[0], rear[1], s * 0.065], 0.011, 0.009, 8));
    tubes.push(limb([seat[0] - 0.005, 0.74, s * 0.018], [rear[0], rear[1], s * 0.065], 0.008, 0.007, 8));
    tubes.push(limb([-0.418, 0.64, s * 0.042], [WHEEL.front, WHEEL.r, s * 0.05], 0.014, 0.008, 8));
  }
  g.add(mesh(tubes, frame));
  const post = [limb(seat, [0.262, 0.905, 0], 0.0135, 0.0135, 10), limb(headTop, [-0.47, 0.83, 0], 0.014, 0.014, 10), limb([-0.47, 0.83, -0.2], [-0.47, 0.83, 0.2], 0.0145, 0.0145, 10)];
  for (const s of [1, -1]) {
    // the drops: forward, round and back
    const bend: V3[] = [
      [-0.47, 0.83, s * 0.2],
      [-0.545, 0.822, s * 0.205],
      [-0.573, 0.77, s * 0.207],
      [-0.545, 0.715, s * 0.209],
      [-0.45, 0.7, s * 0.21],
    ];
    for (let i = 0; i < 4; i++) post.push(limb(bend[i], bend[i + 1], 0.0145, 0.0145, 10));
  }
  g.add(mesh([...post, blob([0.25, 0.925, 0], [0.14, 0.022, 0.05], -0.03), blob([0.31, 0.93, 0], [0.07, 0.025, 0.07])], dark));
  g.add(mesh([drum([CRANK[0], CRANK[1], 0.05], 0.1, 0.004, 40), drum([rear[0], rear[1], 0.035], 0.045, 0.03, 24), limb([CRANK[0], CRANK[1] + 0.098, 0.05], [rear[0], rear[1] + 0.043, 0.04], 0.004, 0.004, 6), limb([CRANK[0], CRANK[1] - 0.098, 0.05], [rear[0], rear[1] - 0.043, 0.04], 0.004, 0.004, 6), drum(CRANK, 0.02, 0.15, 12)], metal));

  // ── rider ──
  const torso = [blob([0.235, 1.0, 0], [0.15, 0.12, 0.165], 0.5), blob([0.06, 1.1, 0], [0.235, 0.115, 0.16], -0.42), blob([-0.12, 1.17, 0], [0.19, 0.115, 0.185], -0.36)];
  const arms: THREE.BufferGeometry[] = [];
  const hands: THREE.BufferGeometry[] = [];
  const sleeves: THREE.BufferGeometry[] = [];
  for (const s of [1, -1]) {
    const shoulder: V3 = [-0.215, 1.18, s * 0.175];
    const elbow: V3 = [-0.29, 0.93, s * 0.225];
    const wrist: V3 = [-0.47, 0.745, s * 0.212];
    sleeves.push(limb(shoulder, [-0.25, 1.06, s * 0.197], 0.062, 0.052));
    arms.push(limb([-0.25, 1.06, s * 0.197], elbow, 0.046, 0.04), limb(elbow, wrist, 0.039, 0.027));
    hands.push(blob([-0.5, 0.722, s * 0.21], [0.05, 0.032, 0.034], 0.6));
  }
  g.add(mesh([...torso, ...sleeves], jersey));
  g.add(mesh([blob([0.265, 0.965, 0], [0.12, 0.12, 0.168], 0.4)], shorts));
  g.add(mesh([...arms, ...hands, limb([-0.25, 1.225, 0], [-0.345, 1.285, 0], 0.058, 0.055), blob([-0.4, 1.315, 0], [0.098, 0.112, 0.076], 0.35)], flesh));
  // helmet
  g.add(mesh([blob([-0.375, 1.372, 0], [0.15, 0.083, 0.094], -0.16), blob([-0.285, 1.385, 0], [0.1, 0.05, 0.07], -0.3)], paint(0xf4f4f2, 0.35)));
  g.add(mesh([blob([-0.484, 1.325, 0], [0.018, 0.022, 0.066], 0.2)], dark));

  const left = leg(g, 1, flesh, shorts, paint(0xeeeeee, 0.4), metal);
  const right = leg(g, -1, flesh, shorts, paint(0xeeeeee, 0.4), metal);
  const rider = {
    pedal(a: number) {
      left(a);
      right(a);
    },
  };
  rider.pedal(1.2);
  return { group: g, rider };
}
