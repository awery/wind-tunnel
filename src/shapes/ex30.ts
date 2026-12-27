import * as THREE from 'three';
import { type Arches, linings } from './arches';
import { band, between, bodywork, divide, type Lay, line, lip, mix, patch, pebble, roadWheel, smooth, spoiler, under, within } from './bodywork';
import { box, mesh, paint, through } from './loft';
import type { Loop } from './outline';

/**
 * A Volvo EX30, 4.233 m long, 1.838 m wide and 1.55 m high. Its outlines were read off the drawings
 * in Volvo's rescue sheet. The ground is at y = 0 and the nose at -x.
 */

export const WHEEL = { r: 0.352, width: 0.235, front: -1.319, rear: 1.33, z: 0.79 };

const ARCHES: Arches = { at: [WHEEL.front, WHEEL.rear], up: WHEEL.r, radius: 0.412, well: 0.58 };
const SILL = 0.2;

/** The outline from the side, along the middle of the car, without the spoiler. */
const OUTLINE: Loop = [
  [-1.8, 0.2],
  [-1.95, 0.212],
  [-2.06, 0.235],
  [-2.098, 0.26],
  [-2.098, 0.285],
  [-2.108, 0.35],
  [-2.102, 0.39],
  [-2.084, 0.44],
  [-2.088, 0.475],
  [-2.108, 0.5],
  [-2.115, 0.525],
  [-2.113, 0.55],
  [-2.096, 0.585],
  [-2.094, 0.64],
  [-2.1, 0.77],
  [-2.088, 0.792],
  [-2.05, 0.822],
  [-2.0, 0.856],
  [-1.9, 0.904],
  [-1.8, 0.946],
  [-1.7, 0.977],
  [-1.6, 0.999],
  [-1.5, 1.018],
  [-1.4, 1.036],
  [-1.3, 1.052],
  [-1.2, 1.065],
  [-1.12, 1.07],
  [-1.04, 1.068],
  [-0.95, 1.064],
  [-0.9, 1.098],
  [-0.8, 1.17],
  [-0.7, 1.237],
  [-0.6, 1.301],
  [-0.5, 1.36],
  [-0.4, 1.412],
  [-0.3, 1.46],
  [-0.2, 1.495],
  [-0.1, 1.518],
  [0, 1.531],
  [0.2, 1.548],
  [0.4, 1.555],
  [0.55, 1.556],
  [0.8, 1.549],
  [1.0, 1.533],
  [1.2, 1.512],
  [1.4, 1.483],
  [1.6, 1.448],
  [1.69, 1.428],
  [1.79, 1.36],
  [2.035, 1.137],
  [2.066, 1.11],
  [2.078, 1.085],
  [2.082, 1.04],
  [2.092, 0.9],
  [2.092, 0.81],
  [2.084, 0.785],
  [2.085, 0.755],
  [2.115, 0.67],
  [2.1165, 0.645],
  [2.105, 0.615],
  [2.1, 0.58],
  [2.106, 0.53],
  [2.1165, 0.462],
  [2.108, 0.42],
  [2.086, 0.38],
  [2.05, 0.342],
  [1.98, 0.31],
  [1.9, 0.27],
  [1.85, 0.215],
  [1.8, 0.2],
];

/** half the width of the body at each height, up to the windows */
const width = through([
  [0.2, 0.862],
  [0.3, 0.878],
  [0.42, 0.888],
  [0.6, 0.905],
  [0.72, 0.916],
  [0.84, 0.919],
  [0.93, 0.91],
  [1.0, 0.89],
  [1.05, 0.855],
  [1.12, 0.8],
]);
/** and along the car at the foot of the windows and at the edge of the roof */
const waist = through([
  [-1.0, 0.8],
  [0.2, 0.808],
  [0.9, 0.785],
  [1.3, 0.75],
  [1.8, 0.69],
  [2.1, 0.62],
]);
const eaves = through([
  [-0.4, 0.68],
  [0.2, 0.632],
  [0.9, 0.603],
  [1.4, 0.585],
  [1.8, 0.555],
]);

function half(x: number, y: number): number {
  const cabin = mix(waist(x), eaves(x), (y - 1.07) / 0.37);
  // the shoulder rises towards the back
  const rise = 0.07 * smooth(0.4, 1.7, x);
  let w = mix(width(y - rise * smooth(0.8, 1.0, y)), cabin, smooth(1.0 + rise, 1.1 + rise, y)) + lip(ARCHES, 0.006, x, y);
  // a wide hollow runs along the doors
  w -= 0.022 * smooth(-0.88, -0.74, x) * (1 - smooth(0.78, 0.95, x)) * smooth(0.36, 0.52, y) * (1 - smooth(0.6, 0.76, y));
  return w;
}

/** how far the bumpers curve back towards the sides, seen from above */
const front = through([
  [0, 0],
  [0.27, 0.013],
  [0.5, 0.062],
  [0.68, 0.147],
  [0.78, 0.225],
  [0.85, 0.34],
  [0.9, 0.5],
  [0.92, 0.65],
]);
const rear = through([
  [0, 0],
  [0.33, 0.016],
  [0.6, 0.07],
  [0.73, 0.145],
  [0.8, 0.215],
  [0.89, 0.39],
  [0.92, 0.55],
]);

const { skin: body, out, onSide, onFront, onBack } = bodywork({
  side: OUTLINE,
  half,
  nose: (a, x, y) => x > -0.7 ? 0 : mix(front(a), 0.13 * (a / 0.77) ** 2, smooth(0.95, 1.1, y)) * (1 - smooth(-1.5, -0.7, x)),
  tail: (a, x, y) => x < 1 ? 0 : mix(rear(a), 0.2 * (a / 0.7) ** 3, smooth(1.08, 1.2, y)) * smooth(1.0, 1.6, x),
  crown: (a, y) => 0.035 * (a / 0.6) ** 2 * smooth(1.1, 1.4, y),
  round: 0.08,
  arches: ARCHES,
  sill: SILL,
  heart: { y: 0.82, z: 0.42, steps: 46 },
  front: { x: -1.77, up: 0.55, flat: 0.75, rows: [26, 22] },
  back: { x: 1.79, up: 0.92, flat: 0.8, rows: [28, 22] },
  more: [1.225, 1.24, 1.255, 1.27, 1.285, 1.3, 1.315, 1.33],
  inside: { front: -0.35, back: 1.35 },
});

/** the foot of the windows, which rises towards the back */
const belt = through([
  [-0.96, 1.05],
  [-0.76, 1.052],
  [0.2, 1.095],
  [0.7, 1.12],
  [0.95, 1.152],
  [1.31, 1.24],
]);

/** Above zero where the body is dark on top: from the windscreen back over the roof, down to the foot of the windows and, behind the doors, to a level line. */
const onRoof = (x: number, y: number, z: number): number => {
  const doors = Math.min(y - belt(x), 1.318 - x - 0.46 * (y - 1.235));
  return Math.min(x + 0.955 - 0.17 * z * z, Math.max(doors, y - 1.342));
};

/** Above zero where it is bare plastic at the bottom: the sills and both bumpers. */
const onSkirt = (x: number, y: number, z: number): number => {
  const a = Math.abs(z);
  // the bumper at the front leaves a painted corner on either side
  if (x < WHEEL.front) return Math.max(0.39, Math.min(0.56, 0.39 + (0.665 - a) * 0.85)) - y;
  if (x > WHEEL.rear) return 0.585 - 0.1 * smooth(0.5, 0.8, a) - y;
  return 0.386 + 0.0187 * x - y;
};

/** Five broad dark blades, with a bright wedge beside each. */
export function wheel(): THREE.Group {
  const { width: w } = WHEEL;
  const flat = (points: [number, number][], thick: number) => new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([a, b]) => new THREE.Vector2(a, b))), { depth: thick, bevelEnabled: false }).translate(0, 0, -thick / 2);
  const wedge = flat([[0.09, 0.012], [0.228, 0.03], [0.216, 0.085], [0.13, 0.05]], w * 0.86);
  const blade = flat([[0.03, -0.045], [0.23, -0.06], [0.232, 0.03], [0.09, 0.012], [0.03, 0.03]], w * 0.84);
  const five = (g: THREE.BufferGeometry) => Array.from({ length: 5 }, (_, i) => g.clone().rotateZ((i / 5) * 2 * Math.PI));
  const g = roadWheel(WHEEL, 0.248, 0.3, five(wedge));
  g.add(mesh(five(blade), paint(0x17181b, 0.35, 0.3)));
  return g;
}

export function buildEx30(): THREE.Group {
  const car = new THREE.Group();
  const yellow = paint(0xc3bb2c, 0.3, 0.25);
  const black = paint(0x101114, 0.35);
  const plastic = paint(0x26282b, 0.75);
  const gap = paint(0x2b2906, 0.8);
  const dark = paint(0x0c1014, 0.07, 0.35);
  const clear = paint(0x27323a, 0.06, 0.35);
  const chrome = paint(0xd6dade, 0.2, 0.85);
  const lamp = paint(0xe8f1f7, 0.08, 0.15);

  const [roof, below] = divide(body(), onRoof);
  const [skirt, painted] = divide(below, onSkirt);
  car.add(mesh([painted], yellow), mesh([skirt], plastic));
  car.add(linings(ARCHES, () => 0.9, () => SILL));
  car.add(mesh([box([1.8, 0.04, 1.66], [0.01, SILL - 0.01, 0])], black));

  // ── glass ──
  const screen = line([1.08, 0.77], [1.44, 0.6]);
  const bands: THREE.BufferGeometry[] = [roof];
  const panes: THREE.BufferGeometry[] = [patch(onFront, 0.004, between(1.1, 1.425, (v) => -screen(v) + 0.025, (v) => screen(v) - 0.025), 28, 16)];
  const head = through([
    [-0.8, 1.07],
    [-0.7, 1.12],
    [-0.55, 1.215],
    [-0.4, 1.295],
    [-0.25, 1.36],
    [-0.1, 1.405],
    [0.1, 1.435],
    [0.4, 1.45],
    [0.8, 1.44],
    [1.0, 1.422],
    [1.12, 1.405],
    [1.19, 1.37],
    [1.24, 1.3],
    [1.275, 1.235],
  ]);
  const [tinted, gaps, trims, lamps, housings, lights, signals, parts]: THREE.BufferGeometry[][] = [[], [], [], [], [], [], [], []];
  const inner = (x: number) => belt(x) + 0.018;
  const pillar = line([1.1, 0.205], [1.44, 0.305]);
  for (const s of [1, -1]) {
    const lay = onSide(s);
    panes.push(patch(lay, 0.007, within(() => -0.55, pillar, inner, head), 26, 12), patch(lay, 0.007, within(() => -0.76, () => -0.575, inner, head), 8, 5));
    tinted.push(patch(lay, 0.007, within(line([1.1, 0.4], [1.44, 0.445]), line([1.15, 0.94], [1.42, 0.98]), inner, head), 18, 12));
    tinted.push(patch(lay, 0.007, within(line([1.15, 0.965], [1.42, 1.005]), line([1.23, 1.255], [1.34, 1.2]), inner, head), 10, 12));
    // the doors
    gaps.push(...band(lay, 0.003, 0.008, [-0.79, 1.03], [-0.815, 0.94], [-0.82, 0.7], [-0.815, 0.4]));
    gaps.push(...band(lay, 0.003, 0.008, [0.32, 1.09], [0.275, 0.95], [0.25, 0.78], [0.225, 0.5], [0.225, 0.4]));
    gaps.push(...band(lay, 0.003, 0.008, [1.3, 1.22], [1.235, 1.0], [1.175, 0.8]));
    gaps.push(...band(lay, 0.003, 0.006, [1.725, 0.73], [1.8, 0.86]), ...band(lay, 0.003, 0.006, [-1.63, 0.77], [-1.5, 0.735]));
    gaps.push(...band(lay, 0.003, 0.006, [-1.78, 0.89], [-1.55, 0.95], [-1.3, 0.985], [-1.05, 1.02]));
  }
  // the lid over the plug is on the left only
  gaps.push(...band(onSide(1), 0.003, 0.006, [1.31, 1.02], [1.5, 1.035], [1.56, 1.0], [1.52, 0.885], [1.3, 0.87], [1.285, 0.91], [1.31, 1.02]));
  const back = line([1.13, 0.66], [1.36, 0.54]);
  bands.push(patch(onBack, 0.004, between(1.125, 1.385, (v) => -back(v), back), 34, 12));
  tinted.push(patch(onBack, 0.007, between(1.145, 1.36, (v) => -back(v) + 0.13, (v) => back(v) - 0.13), 28, 12));
  car.add(mesh(panes, clear), mesh(tinted, dark));

  // ── the front ──
  // a dark line runs below the shield from lamp to lamp
  bands.push(patch(onFront, 0.004, under(-0.84, 0.84, (u) => 0.54 + 0.03 * smooth(0.55, 0.84, Math.abs(u)), (u) => 0.572 + 0.035 * smooth(0.55, 0.84, Math.abs(u))), 50, 2));
  bands.push(patch(onFront, 0.007, under(-0.6, 0.6, () => 0.278, () => 0.345), 34, 4));
  trims.push(patch(onFront, 0.009, under(-0.58, 0.58, () => 0.31, () => 0.314), 34, 1));
  // the badge: an iron mark with a bar across
  const at = 0.695;
  trims.push(...band(onFront, 0.004, 0.012, [-0.235, at - 0.078], [-0.05, at - 0.017]), ...band(onFront, 0.004, 0.012, [0.05, at + 0.017], [0.235, at + 0.078]));
  const round = (from: number, to: number, off: number) => patch(onFront, off, (s, t) => [mix(from, to, t) * Math.cos(2 * Math.PI * s), at + mix(from, to, t) * Math.sin(2 * Math.PI * s)], 40, 2);
  bands.push(round(0, 0.068, 0.01));
  trims.push(round(0.06, 0.07, 0.013));
  // the name of the make: on the badge, and across the tailgate
  const name = (lay: Lay, up: number, tall: number, wide: number, step: number, thick: number, off: number) => {
    const letters: Record<string, [number, number][]> = { V: [[-1, 1], [0, -1], [1, 1]], O: [[-1, 0.4], [-0.5, 1], [0.5, 1], [1, 0.4], [1, -0.4], [0.5, -1], [-0.5, -1], [-1, -0.4], [-1, 0.4]], L: [[-1, 1], [-1, -1], [1, -1]] };
    return [...'VOLVO'].flatMap((c, i) => band(lay, off, thick, ...letters[c].map(([a, b]) => [(i - 2) * step + (a * wide) / 2, up + (b * tall) / 2] as [number, number])));
  };
  trims.push(...name(onFront, at, 0.013, 0.013, 0.021, 0.0035, 0.014));
  // seen from behind, right is left
  trims.push(...name((u, v, off) => onBack(-u, v, off), 0.965, 0.042, 0.046, 0.135, 0.009, 0.006));

  // as far to the side as the lamps can be seen from behind
  const side = through([[0.86, 0.865], [0.95, 0.86], [1.03, 0.84], [1.09, 0.79]]);
  const top = through([[0.42, 0.79], [0.6, 0.815], [0.75, 0.85], [0.87, 0.875]]);
  const foot = through([[0.42, 0.762], [0.58, 0.735], [0.7, 0.735], [0.74, 0.7], [0.87, 0.7]]);
  for (const s of [1, -1]) {
    const lay: Lay = (u, v, off) => onFront(s * u, v, off);
    housings.push(patch(lay, 0.004, under(0.42, 0.875, foot, top), 32, 8), patch(lay, 0.004, between(0.59, 0.72, () => 0.815, () => 0.862), 4, 8));
    lamps.push(patch(lay, 0.008, within(() => 0.46, () => 0.84, (u) => mix(foot(u), top(u), 0.52), (u) => mix(foot(u), top(u), 0.8)), 26, 3), patch(lay, 0.008, within(() => 0.775, () => 0.84, () => 0.72, () => 0.81), 6, 5));
    // ── the back ──
    const tail: Lay = (u, v, off) => onBack(s * u, v, off);
    housings.push(patch(tail, 0.005, within(() => 0.655, side, () => 0.862, () => 1.086), 16, 12), patch(onSide(s), 0.005, between(0.862, 1.084, () => 1.79, () => 2.0), 12, 14));
    for (const v of [0.885, 0.915, 0.945, 0.975, 1.005, 1.035]) lights.push(patch(tail, 0.009, under(0.69, side(v) - 0.02, () => v - 0.009, () => v + 0.009), 10, 1), patch(onSide(s), 0.009, under(1.82, 1.97, () => v - 0.009, () => v + 0.009), 6, 1));
    lights.push(patch(tail, 0.009, under(0.67, side(1.07) - 0.02, () => 1.055, () => 1.075), 12, 1));
    // beside the rear window another lamp goes up to the roof
    for (let i = 0; i < 8; i++) {
      const v = 1.15 + i * 0.026;
      lights.push(patch(tail, 0.008, under(back(v) - 0.095, back(v) - 0.015, () => v - 0.007, () => v + 0.007), 5, 1));
    }
    signals.push(patch(tail, 0.005, under(0.5, 0.74, () => 0.602, () => 0.62), 10, 1));
  }
  // two dark lines hold the panel with the name
  bands.push(patch(onBack, 0.004, under(-0.67, 0.67, () => 1.05, () => 1.08), 40, 2), patch(onBack, 0.004, under(-0.67, 0.67, () => 0.835, () => 0.862), 40, 2));
  gaps.push(...band(onBack, 0.004, 0.007, [-0.655, 0.835], [-0.635, 0.68], [0.635, 0.68], [0.655, 0.835]));
  car.add(mesh(bands, black), mesh(housings, dark), mesh(lamps, lamp), mesh(lights, paint(0xc21f2c, 0.3)), mesh(signals, paint(0x5e0810, 0.12, 0.2)));
  car.add(mesh(gaps, gap), mesh(trims, chrome));
  const plate = (lay: Lay, up: number) => patch(lay, 0.012, (s, t) => [mix(-0.26, 0.26, s), up + mix(-0.055, 0.055, t)], 12, 2);
  car.add(mesh([plate(onFront, 0.455), plate(onBack, 0.475)], paint(0xe6e8ea, 0.5)));

  // ── what stands out from the body ──
  const over = (z: number) => out([1.58, 1.25, z], [0, 1, 0])[1];
  const wing = spoiler([[1.5, 1.455], [1.52, 1.474], [1.7, 1.44], [1.87, 1.388], [1.868, 1.372], [1.78, 1.352], [1.66, 1.36]], { top: 5, half: 0.53, root: 1.6, drop: (z) => over(0) - over(z) });
  parts.push(...wing);
  const handles: THREE.BufferGeometry[] = [];
  for (const s of [1, -1]) {
    parts.push(pebble([0.13, 0.135, 0.21], [-0.55, 1.13, s * 0.911]));
    parts.push(box([0.08, 0.03, 0.12], [-0.58, 1.07, s * 0.855]));
    for (const [x, y] of [[0.05, 0.945], [1.0, 0.985]]) {
      const z = out([x, y, 0], [0, 0, 1])[2];
      handles.push(new THREE.SphereGeometry(1, 20, 12).scale(0.115, 0.02, 0.022).translate(x, y, s * (z + 0.006)));
    }
  }
  car.add(mesh(parts, black), mesh(handles, yellow));
  car.add(mesh([box([0.12, 0.045, 0.022], [1.4, 1.5, 0], -0.4)], black));
  return car;
}
