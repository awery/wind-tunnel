import * as THREE from 'three';
import { type Arches, linings } from './arches';
import { badge, band, between, bodywork, divide, type Lay, line, lip, mix, pairedSpokes, patch, pebble, roadWheel, smooth, spoiler, under, within } from './bodywork';
import { box, mesh, paint, through } from './loft';
import type { Loop } from './outline';

/**
 * A Volkswagen Golf 8, 4.284 m long, 1.789 m wide and 1.456 m high. Its outlines were read off the
 * drawings in Volkswagen's rescue sheet, which are in perspective: the near side is drawn 5% larger
 * than the middle. The ground is at y = 0 and the nose at -x.
 */

export const WHEEL = { r: 0.316, width: 0.215, front: -1.285, rear: 1.351, z: 0.768 };

const ARCHES: Arches = { at: [WHEEL.front, WHEEL.rear], up: WHEEL.r, radius: 0.366, well: 0.56 };
const SILL = 0.185;

/** The outline from the side, along the middle of the car, without the spoiler. */
const OUTLINE: Loop = [
  [-1.9, 0.185],
  [-2.05, 0.2],
  [-2.115, 0.218],
  [-2.136, 0.24],
  [-2.128, 0.285],
  [-2.126, 0.42],
  [-2.138, 0.445],
  [-2.142, 0.5],
  [-2.137, 0.54],
  [-2.113, 0.575],
  [-2.07, 0.62],
  [-2.06, 0.65],
  [-2.056, 0.68],
  [-2.04, 0.7],
  [-2.0, 0.737],
  [-1.95, 0.77],
  [-1.9, 0.798],
  [-1.8, 0.839],
  [-1.7, 0.869],
  [-1.6, 0.896],
  [-1.5, 0.92],
  [-1.4, 0.942],
  [-1.3, 0.961],
  [-1.2, 0.976],
  [-1.1, 0.988],
  [-1.0, 0.994],
  [-0.96, 1.0],
  [-0.9, 1.038],
  [-0.8, 1.098],
  [-0.7, 1.155],
  [-0.6, 1.208],
  [-0.5, 1.257],
  [-0.4, 1.304],
  [-0.3, 1.344],
  [-0.2, 1.377],
  [-0.1, 1.403],
  [0, 1.422],
  [0.1, 1.435],
  [0.2, 1.445],
  [0.35, 1.454],
  [0.5, 1.456],
  [0.65, 1.455],
  [0.8, 1.45],
  [1.0, 1.436],
  [1.2, 1.418],
  [1.4, 1.394],
  [1.6, 1.365],
  [1.64, 1.337],
  [1.75, 1.232],
  [1.85, 1.139],
  [1.95, 1.047],
  [2.025, 0.973],
  [2.043, 0.945],
  [2.048, 0.92],
  [2.049, 0.85],
  [2.04, 0.73],
  [2.042, 0.695],
  [2.056, 0.665],
  [2.087, 0.632],
  [2.115, 0.6],
  [2.127, 0.56],
  [2.131, 0.5],
  [2.142, 0.41],
  [2.139, 0.37],
  [2.1, 0.3],
  [2.03, 0.225],
  [1.9, 0.196],
  [1.8, 0.185],
];

/** half the width of the body at each height, up to the windows */
const width = through([
  [0.18, 0.84],
  [0.25, 0.852],
  [0.4, 0.87],
  [0.55, 0.882],
  [0.7, 0.8925],
  [0.79, 0.8945],
  [0.86, 0.887],
  [0.91, 0.862],
  [0.96, 0.81],
  [1.02, 0.77],
]);
/** and along the car at the foot of the windows and at the edge of the roof */
const waist = through([
  [-1.0, 0.795],
  [0, 0.795],
  [0.8, 0.78],
  [1.3, 0.75],
  [1.8, 0.7],
]);
const eaves = through([
  [-0.5, 0.665],
  [0.4, 0.62],
  [1.2, 0.592],
  [1.8, 0.565],
]);

function half(x: number, y: number): number {
  const cabin = mix(waist(x), eaves(x), (y - 0.97) / 0.36);
  let w = mix(width(y), cabin, smooth(0.92, 1.0, y)) + lip(ARCHES, 0.008, x, y);
  // the doors are hollowed above the sill
  w -= 0.014 * smooth(-0.9, -0.7, x) * (1 - smooth(0.85, 0.97, x)) * smooth(0.25, 0.36, y) * (1 - smooth(0.36, 0.62, y));
  return w;
}

/** how far the bumpers curve back towards the sides, seen from above */
const front = through([
  [0, 0],
  [0.24, 0.007],
  [0.46, 0.04],
  [0.61, 0.107],
  [0.735, 0.24],
  [0.8, 0.35],
  [0.865, 0.56],
  [0.9, 0.75],
]);
const rear = through([
  [0, 0],
  [0.28, 0.011],
  [0.52, 0.045],
  [0.68, 0.1],
  [0.745, 0.168],
  [0.815, 0.31],
  [0.88, 0.5],
]);

const { skin: body, out, onSide, onFront, onBack } = bodywork({
  side: OUTLINE,
  half,
  nose: (a, x, y) => x > -0.7 ? 0 : mix(front(a), 0.15 * (a / 0.77) ** 2, smooth(0.86, 1.02, y)) * (1 - smooth(-1.5, -0.7, x)),
  tail: (a, x, y) => x < 1 ? 0 : mix(rear(a), 0.17 * (a / 0.7) ** 3, smooth(0.88, 1.02, y)) * smooth(1.0, 1.6, x),
  crown: (a, y) => 0.035 * (a / 0.6) ** 2 * smooth(1.0, 1.3, y),
  round: 0.085,
  arches: ARCHES,
  sill: SILL,
  heart: { y: 0.735, z: 0.42, steps: 50 },
  front: { x: -1.7, up: 0.5, flat: 0.72, rows: [22, 22] },
  back: { x: 1.76, up: 0.82, flat: 0.8, rows: [40, 22] },
  inside: { front: -0.4, back: 1.35 },
});

export const wheel = (): THREE.Group => roadWheel(WHEEL, 0.216, 0.265, pairedSpokes(0.17, WHEEL.width));

export function buildGolf(): THREE.Group {
  const car = new THREE.Group();
  const blue = paint(0x1b4f93, 0.24, 0.35);
  const black = paint(0x101114, 0.4);
  const gap = paint(0x07162b, 0.8);
  const dark = paint(0x0c1014, 0.07, 0.35);
  const clear = paint(0x27323a, 0.06, 0.35);
  const chrome = paint(0xd6dade, 0.2, 0.85);
  const lamp = paint(0xe8f1f7, 0.08, 0.15);

  // below, the bumper at the back is dark
  const [lower, painted] = divide(body(), (x, y, z) => Math.min(x - WHEEL.rear, 0.345 - 0.05 * smooth(0.55, 0.8, Math.abs(z)) - y));
  car.add(mesh([painted], blue), mesh([lower], black));
  car.add(linings(ARCHES, () => 0.88, () => SILL));
  car.add(mesh([box([1.86, 0.04, 1.6], [0.03, SILL - 0.01, 0])], black));

  // ── glass ──
  const screen = line([1.02, 0.745], [1.38, 0.6]);
  car.add(mesh([patch(onFront, 0.004, between(1.012, 1.372, (v) => -screen(v), screen), 28, 16)], black));
  car.add(mesh([patch(onFront, 0.007, between(1.04, 1.35, (v) => -screen(v) + 0.025, (v) => screen(v) - 0.025), 28, 16)], clear));

  // one dark band along the side, with the panes in it
  const belt = line([-0.9, 0.948], [1.32, 1.032]);
  const low = (x: number) => belt(x) + 0.075 * smooth(1.25, 1.34, x);
  const head = through([
    [-0.9, 0.955],
    [-0.8, 1.01],
    [-0.65, 1.09],
    [-0.5, 1.165],
    [-0.35, 1.232],
    [-0.2, 1.288],
    [-0.05, 1.324],
    [0.1, 1.344],
    [0.3, 1.355],
    [0.6, 1.353],
    [0.9, 1.341],
    [1.1, 1.325],
    [1.17, 1.312],
    [1.23, 1.255],
    [1.3, 1.16],
    [1.34, 1.11],
  ]);
  const [panes, tinted, bands, gaps, trims]: THREE.BufferGeometry[][] = [[], [], [], [], []];
  const inner = (x: number) => low(x) + 0.014;
  const upper = (x: number) => head(x) - 0.02;
  const pillar = line([0.99, 0.2], [1.33, 0.285]);
  for (const s of [1, -1]) {
    const lay = onSide(s);
    bands.push(patch(lay, 0.004, under(-0.87, 1.335, low, head), 72, 12));
    panes.push(patch(lay, 0.007, within(() => -0.61, (v) => pillar(v), inner, upper), 24, 10), patch(lay, 0.007, under(-0.78, -0.635, inner, upper), 6, 4));
    tinted.push(patch(lay, 0.007, within((v) => pillar(v) + 0.13, line([1.02, 1.0], [1.33, 1.035]), inner, upper), 18, 10));
    tinted.push(patch(lay, 0.007, within(line([1.02, 1.025], [1.33, 1.06]), () => 1.31, inner, upper), 10, 10));
    trims.push(...band(lay, 0.007, 0.009, [-0.84, belt(-0.84)], [0.2, belt(0.2)], [1.26, belt(1.26)]));
    // the doors
    gaps.push(...band(lay, 0.003, 0.008, [-0.8, 0.945], [-0.855, 0.8], [-0.862, 0.6], [-0.85, 0.42], [-0.82, 0.27]));
    gaps.push(...band(lay, 0.003, 0.008, [0.315, 0.985], [0.27, 0.78], [0.25, 0.55], [0.25, 0.27]));
    gaps.push(...band(lay, 0.003, 0.008, [1.29, 1.03], [1.2, 0.86], [1.1, 0.71], [1.0, 0.57], [0.9, 0.425]), ...band(lay, 0.003, 0.008, [0.95, 0.5], [0.87, 0.375], [0.8, 0.315], [0.7, 0.285]));
    gaps.push(...band(lay, 0.003, 0.006, [-0.82, 0.27], [0.25, 0.27], [0.7, 0.285]));
    // bonnet and wing, bumper and wing
    gaps.push(...band(lay, 0.003, 0.006, [-1.55, 0.83], [-1.35, 0.858], [-1.15, 0.876], [-1.05, 0.91]), ...band(lay, 0.003, 0.006, [-1.55, 0.742], [-1.43, 0.665]));
    gaps.push(...band(lay, 0.003, 0.006, [1.72, 0.8], [1.6, 0.6]));
  }
  // the lid over the filler is on the right only
  gaps.push(...band(onSide(-1), 0.003, 0.006, [1.4, 0.93], [1.58, 0.93], [1.56, 0.78], [1.38, 0.78], [1.4, 0.93]));
  const back = line([0.985, 0.69], [1.25, 0.565]);
  bands.push(patch(onBack, 0.004, between(0.98, 1.27, (v) => -back(v), back), 32, 12));
  tinted.push(patch(onBack, 0.007, between(1.01, 1.25, (v) => -back(v) + 0.045, (v) => back(v) - 0.045), 30, 12));
  car.add(mesh(panes, clear), mesh(tinted, dark), mesh(bands, black));

  // ── the front ──
  const shell: THREE.BufferGeometry[] = [];
  const lamps: THREE.BufferGeometry[] = [];
  const housings: THREE.BufferGeometry[] = [];
  const face: THREE.BufferGeometry[] = [patch(onFront, 0.004, under(-0.45, 0.45, () => 0.652, () => 0.692), 30, 2)];
  trims.push(patch(onFront, 0.007, under(-0.4, 0.4, () => 0.674, () => 0.681), 30, 1));
  // the wide opening below: its ends slope outwards
  const side = line([0.285, 0.8], [0.475, 0.6]);
  face.push(patch(onFront, 0.004, within((v) => -side(v), side, () => 0.285, (u) => 0.468 + 0.008 * smooth(0.3, 0.6, Math.abs(u))), 48, 8));
  shell.push(...[0.345, 0.405].map((v) => patch(onFront, 0.007, under(-0.42, 0.42, () => v - 0.003, () => v + 0.003), 30, 1)));
  trims.push(patch(onFront, 0.007, under(-0.76, 0.76, () => 0.297, () => 0.304), 48, 1));
  const topOf = through([[0.4, 0.695], [0.6, 0.703], [0.7, 0.717], [0.8, 0.745], [0.85, 0.762]]);
  const footOf = through([[0.4, 0.668], [0.5, 0.615], [0.58, 0.592], [0.66, 0.6], [0.74, 0.645], [0.8, 0.7], [0.85, 0.752]]);
  const lights: THREE.BufferGeometry[] = [];
  const glow: THREE.BufferGeometry[] = [];
  const signals: THREE.BufferGeometry[] = [];
  const base = through([[0.4, 0.862], [0.45, 0.838], [0.62, 0.822], [0.64, 0.806], [0.87, 0.8]]);
  const roof = through([[0.4, 0.918], [0.62, 0.932], [0.87, 0.944]]);
  for (const s of [1, -1]) {
    const lay: Lay = (u, v, off) => onFront(s * u, v, off);
    housings.push(patch(lay, 0.0055, under(0.4, 0.85, footOf, topOf), 30, 6));
    // a light in each half, and a strip above them by day
    lamps.push(patch(lay, 0.008, under(0.49, 0.59, (u) => footOf(u) + 0.02, (u) => topOf(u) - 0.03), 8, 3), patch(lay, 0.008, under(0.61, 0.72, (u) => footOf(u) + 0.018, (u) => topOf(u) - 0.03), 8, 3));
    lamps.push(patch(lay, 0.008, under(0.44, 0.83, (u) => topOf(u) - 0.018, (u) => topOf(u) - 0.007), 20, 1));
    for (const [v, from] of [[0.335, 0.5], [0.378, 0.48], [0.42, 0.5]]) shell.push(patch(lay, 0.007, under(from, side(v) - 0.03, (u) => v - 0.009 * smooth(from, 0.6, u), (u) => v + 0.009 * smooth(from, 0.6, u)), 14, 1));
    // ── the back ──
    const tail: Lay = (u, v, off) => onBack(s * u, v, off);
    lights.push(patch(tail, 0.005, within(() => 0.4, line([0.8, 0.85], [0.944, 0.79]), base, roof), 30, 5), patch(onSide(s), 0.005, between(0.8, 0.944, line([0.8, 1.71], [0.944, 1.79]), () => 1.93), 10, 5));
    glow.push(patch(tail, 0.009, under(0.47, 0.62, () => 0.873, () => 0.889), 10, 1), patch(tail, 0.009, under(0.65, 0.83, () => 0.868, () => 0.892), 12, 1));
    signals.push(patch(tail, 0.004, under(0.52, 0.76, () => 0.508, (u) => 0.53 - 0.012 * smooth(0.6, 0.52, u)), 12, 1));
    // the gap round the tailgate
    gaps.push(...band(tail, 0.004, 0.008, [0.635, 0.8], [0.6, 0.7], [0.565, 0.668], [0, 0.66]));
  }
  car.add(mesh(face, black), mesh(housings, dark), mesh(shell, paint(0x8d9298, 0.35, 0.6)), mesh(lamps, lamp));
  car.add(mesh([...lights, ...signals], paint(0x5e0810, 0.12, 0.2)), mesh(glow, paint(0xe0303a, 0.25)));
  car.add(mesh(gaps, gap), mesh(trims, chrome));
  car.add(...badge(onFront, 0.672, 0.066, black, chrome), ...badge(onBack, 0.848, 0.055, black, chrome));
  const plate = (lay: Lay, up: number) => patch(lay, 0.01, (s, t) => [mix(-0.26, 0.26, s), up + mix(-0.055, 0.055, t)], 12, 2);
  car.add(mesh([plate(onFront, 0.525), plate(onBack, 0.47)], paint(0xe6e8ea, 0.5)));

  // ── what stands out from the body ──
  const over = (z: number) => out([1.56, 1.2, z], [0, 1, 0])[1];
  const [top, below] = spoiler([[1.48, 1.37], [1.5, 1.383], [1.64, 1.362], [1.776, 1.334], [1.774, 1.318], [1.69, 1.288], [1.6, 1.3]], { top: 5, half: 0.54, root: 1.56, drop: (z) => over(0) - over(z) });
  car.add(mesh([top], blue), mesh([below], black));
  const mirrors: THREE.BufferGeometry[] = [];
  const shells: THREE.BufferGeometry[] = [];
  for (const s of [1, -1]) {
    // painted above, black below
    const [cap, foot] = divide(pebble([0.16, 0.135, 0.22], [-0.63, 0.995, s * 0.926]), (_, y) => y - 0.965);
    shells.push(cap);
    mirrors.push(foot, box([0.09, 0.03, 0.14], [-0.65, 0.935, s * 0.84]));
    for (const [x, y] of [[0.115, 0.842], [1.03, 0.89]]) {
      const z = out([x, y, 0], [0, 0, 1])[2];
      shells.push(new THREE.SphereGeometry(1, 20, 12).scale(0.115, 0.02, 0.022).translate(x, y, s * (z + 0.006)));
    }
  }
  car.add(mesh(mirrors, black), mesh(shells, blue));
  car.add(mesh([box([0.12, 0.045, 0.022], [1.38, 1.412, 0], -0.4)], black));
  return car;
}
