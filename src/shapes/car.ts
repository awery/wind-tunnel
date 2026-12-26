import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { box, drum, mesh, paint, ring, skin, through, type V3 } from './loft';

/** An everyday hatchback, 4.3 m long. The ground is at y = 0 and the nose at -x. */

export const WHEEL = { r: 0.32, width: 0.21, front: -1.36, rear: 1.26, z: 0.78 };

const NOSE = -2.15;
const TAIL = 2.15;
/** half the width of the body at its widest, along the car */
const half = through([
  [NOSE, 0.6],
  [-2.05, 0.74],
  [-1.7, 0.85],
  [-1.0, 0.895],
  [0.6, 0.9],
  [1.5, 0.88],
  [2.0, 0.81],
  [TAIL, 0.76],
]);
/** the line where the windows start; the bonnet in front of them */
const waist = through([
  [NOSE, 0.6],
  [-2.08, 0.69],
  [-1.9, 0.76],
  [-1.3, 0.88],
  [-0.85, 0.95],
  [0.2, 0.97],
  [1.4, 1.02],
  [2.0, 1.03],
  [TAIL, 0.98],
]);
const roof = through([
  [-0.95, 0.955],
  [-0.75, 1.04],
  [-0.15, 1.36],
  [0.15, 1.44],
  [0.6, 1.475],
  [1.2, 1.45],
  [1.62, 1.385],
  [1.8, 1.29],
  [2.02, 1.04],
]);
const sill = through([
  [NOSE, 0.36],
  [-2.05, 0.24],
  [-1.7, 0.2],
  [1.6, 0.2],
  [2.0, 0.27],
  [TAIL, 0.4],
]);

/** radius of the opening in the side round a wheel, and how far in the wheel well goes */
const ARCH = 0.385;
const WELL = 0.6;

/** How high the opening over a wheel reaches here; 0 where there is none. */
function arch(x: number): number {
  for (const at of [WHEEL.front, WHEEL.rear]) if (Math.abs(x - at) < ARCH) return WHEEL.r + Math.sqrt(ARCH * ARCH - (x - at) ** 2);
  return 0;
}

/** The outline of the body across the car, from the bottom up one side and down the other. */
function section(x: number): V3[] {
  const w = half(x);
  const lo = sill(x);
  const hi = waist(x);
  const open = arch(x);
  const out: V3[] = [];
  const side: [number, number][] = [
    [0, lo],
    [WELL, lo],
    [WELL, open || lo],
    [w * (open ? 0.94 : 0.82), open || lo],
    [w * 0.95, Math.max(open, lo + 0.06)],
    [w * 0.985, Math.max(open, lo + (hi - lo) * 0.35)],
    [w, Math.max(open, lo + (hi - lo) * 0.62)],
    [w * 0.985, Math.max(open, lo + (hi - lo) * 0.82)],
    [w * 0.94, hi - 0.03],
    [w * 0.86, hi],
    [w * 0.45, hi + 0.018],
    [0, hi + 0.022],
  ];
  for (const [z, y] of side) out.push([x, y, z]);
  for (const [z, y] of side.slice(1, -1).reverse()) out.push([x, y, -z]);
  return out;
}

/** The outline of the cabin, open at the bottom where it sits on the body. */
function cabin(x: number, grow = 0): V3[] {
  const w = half(x) * 0.875 + grow;
  const base = waist(x) - 0.02;
  const top = Math.max(base + 0.01, roof(x) + grow);
  const lean = 0.2 * (top - base);
  const side: [number, number][] = [
    [w, base],
    [w - lean * 0.55, base + (top - base) * 0.5],
    [w - lean, base + (top - base) * 0.84],
    [w - lean - 0.06, base + (top - base) * 0.955],
    [w - lean - 0.18, top - 0.005],
    [0, top + 0.012],
  ];
  return [...side.map(([z, y]) => [x, y, z] as V3), ...side.slice(0, -1).reverse().map(([z, y]) => [x, y, -z] as V3)];
}

const steps = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

/** A pane of glass lying on the cabin between two places along it and two heights of its side. */
function pane(x0: (t: number) => number, x1: (t: number) => number, v0: number, v1: number, side: number): THREE.BufferGeometry {
  const at = (x: number, v: number): V3 => {
    const s = cabin(x, 0.006).slice(0, 6);
    const base = s[0][1];
    const y = base + (s[5][1] - base) * v;
    let k = 0;
    while (k < 4 && s[k + 1][1] < y) k++;
    const t = (y - s[k][1]) / (s[k + 1][1] - s[k][1]);
    return [x, y, side * (s[k][2] + (s[k + 1][2] - s[k][2]) * t)];
  };
  const rows = steps(0, 1, 5).map((t) => steps(0, 1, 14).map((u) => at(x0(t) + (x1(t) - x0(t)) * u, v0 + (v1 - v0) * t)));
  return skin(side > 0 ? rows : rows.map((r) => r.reverse()), false);
}

/** Glass right across the cabin: the windscreen and the rear window. */
function screen(x0: number, x1: number, inset: number): THREE.BufferGeometry {
  const rows = steps(x0, x1, 12).map((x) => {
    const s = cabin(x, 0.007).slice(0, 6);
    const w = Math.max(0.05, s[3][2] - inset);
    // the height of the cabin at a place across it
    const over = (z: number) => {
      let k = 5;
      while (k > 1 && s[k - 1][2] < z) k--;
      const t = (z - s[k][2]) / (s[k - 1][2] - s[k][2]);
      return s[k][1] + (s[k - 1][1] - s[k][1]) * t;
    };
    return steps(-1, 1, 16).map((u) => [x, over(Math.abs(u) * w), u * w] as V3);
  });
  return skin(rows.map((r) => r.reverse()), false);
}

export function wheel(): THREE.Group {
  const g = new THREE.Group();
  const { r, width } = WHEEL;
  const tyre = new THREE.LatheGeometry(
    [
      [0.215, -width / 2 + 0.01],
      [0.29, -width / 2],
      [r - 0.012, -width / 2 + 0.03],
      [r, -width / 2 + 0.06],
      [r, width / 2 - 0.06],
      [r - 0.012, width / 2 - 0.03],
      [0.29, width / 2],
      [0.215, width / 2 - 0.01],
    ].map(([a, b]) => new THREE.Vector2(a, b)),
    40,
  ).rotateX(Math.PI / 2);
  g.add(mesh([tyre], paint(0x1b1c1e, 0.9)));
  const spokes = Array.from({ length: 5 }, (_, i) => box([0.2, 0.055, width * 0.8], [0.11, 0, 0]).rotateZ((i / 5) * 2 * Math.PI));
  g.add(mesh([...spokes, drum([0, 0, 0], 0.05, width * 0.86), ring([0, 0, width / 2 - 0.03], 0.205, 0.016), ring([0, 0, -width / 2 + 0.03], 0.205, 0.016)], paint(0xb9bec5, 0.3, 0.8)));
  g.add(mesh([drum([0, 0, 0], 0.21, width * 0.45)], paint(0x2a2c30, 0.7)));
  return g;
}

export function buildCar(): THREE.Group {
  const car = new THREE.Group();
  const red = paint(0xb3202c, 0.28, 0.25);
  const black = paint(0x17181b, 0.6);
  const glass = paint(0x10161c, 0.08, 0.3);
  glass.side = THREE.DoubleSide;

  // rows close together where the openings for the wheels curve
  const along = new Set(steps(NOSE, TAIL, 44));
  for (const at of [WHEEL.front, WHEEL.rear]) {
    for (const x of along) if (Math.abs(x - at) < ARCH + 0.02) along.delete(x);
    for (let i = 0; i <= 26; i++) along.add(at - (ARCH - 1e-5) * Math.cos((i / 26) * Math.PI));
    along.add(at - ARCH - 1e-5).add(at + ARCH + 1e-5);
  }
  const body = [...along].sort((a, b) => a - b).map(section);
  car.add(mesh([toCreasedNormals(skin(body.map((r) => [...r].reverse()), true, true), 0.7)], red));
  const top = steps(-0.95, 2.02, 44).map((x) => cabin(x));
  car.add(mesh([skin(top.map((r) => [...r].reverse()), false)], red));

  // glass: the side windows are cut by a pillar between the doors
  const lower = 0.1;
  const upper = 0.83;
  const front = (t: number) => -0.6 + 0.46 * t;
  const back = (t: number) => 1.62 - 0.14 * t;
  const windows: THREE.BufferGeometry[] = [];
  for (const s of [1, -1]) {
    windows.push(pane(front, () => 0.46, lower, upper, s), pane(() => 0.54, back, lower, upper, s));
  }
  windows.push(screen(-0.82, 0.02, 0.05), screen(1.72, 1.98, 0.06));
  car.add(mesh(windows, glass));

  // the wells are black inside, down to the sill
  const wells: THREE.BufferGeometry[] = [];
  for (const x of [WHEEL.front, WHEEL.rear])
    for (const s of [1, -1]) {
      const r = ARCH - 0.004;
      const depth = half(x) - WELL - 0.03;
      const from = Math.acos((WHEEL.r - sill(x)) / r);
      const arc = 2 * (Math.PI - from);
      wells.push(new THREE.CylinderGeometry(r, r, depth, 40, 1, true, from, arc).rotateX(Math.PI / 2).translate(x, WHEEL.r, s * (WELL + depth / 2)));
      const wall = new THREE.Shape().absarc(0, 0, r, from - Math.PI / 2, from - Math.PI / 2 + arc, false);
      wells.push(new THREE.ExtrudeGeometry(wall, { depth: 0.01, bevelEnabled: false, curveSegments: 40 }).translate(x, WHEEL.r, s * (WELL + 0.006) - 0.005));
    }
  const lining = paint(0x0c0d0f, 1);
  lining.side = THREE.DoubleSide;
  car.add(mesh(wells, lining));
  car.add(mesh([box([0.05, 0.13, 1.1], [NOSE + 0.02, 0.47, 0]), box([0.04, 0.1, 1.2], [TAIL - 0.01, 0.42, 0]), box([1.8, 0.07, 1.74], [-0.05, 0.23, 0])], black));

  const lamps: THREE.BufferGeometry[] = [];
  const tails: THREE.BufferGeometry[] = [];
  for (const s of [1, -1]) {
    lamps.push(new THREE.SphereGeometry(1, 20, 12).scale(0.16, 0.06, 0.17).rotateY(s * 0.55).translate(-2.0, 0.66, s * 0.56));
    tails.push(box([0.07, 0.16, 0.3], [2.13, 0.87, s * 0.56]));
  }
  car.add(mesh(lamps, paint(0xdfe8ee, 0.1, 0.2)));
  car.add(mesh(tails, paint(0x7c0d14, 0.25)));

  // mirrors
  const mirrors: THREE.BufferGeometry[] = [];
  for (const s of [1, -1]) mirrors.push(new THREE.SphereGeometry(1, 16, 12).scale(0.09, 0.065, 0.1).translate(-0.52, 1.03, s * 0.95), box([0.05, 0.03, 0.14], [-0.5, 1.0, s * 0.85]));
  car.add(mesh(mirrors, red));
  return car;
}
