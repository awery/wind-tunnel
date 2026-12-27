import * as THREE from 'three';
import { type Arches, linings } from './arches';
import { badge, band, between, bodywork, type Lay, line, lip, mix, pairedSpokes, patch, roadWheel, smooth, spoiler, under } from './bodywork';
import { box, mesh, paint, through } from './loft';
import type { Loop } from './outline';

/**
 * A Volkswagen Multivan T7 of the shorter kind: 4.973 m long, 1.941 m wide and 1.907 m high. Its
 * outlines were read off the drawings in Volkswagen's own guide for body builders. The ground is
 * at y = 0 and the nose at -x.
 */

export const WHEEL = { r: 0.35, width: 0.225, front: -1.534, rear: 1.59, z: 0.83 };

const ARCHES: Arches = { at: [WHEEL.front, WHEEL.rear], up: WHEEL.r, radius: 0.43, well: 0.6 };
/** half its length */
const END = 2.4865;

/** The outline from the side, along the middle of the car: up the front, back over the roof and down the tail, without the bumper there. */
const OUTLINE: Loop = [
  [-2.3, 0.225],
  [-2.42, 0.27],
  [-2.475, 0.33],
  [-END, 0.42],
  [-END, 0.68],
  [-2.468, 0.745],
  [-2.455, 0.85],
  [-2.435, 0.94],
  [-2.395, 1.01],
  [-2.32, 1.07],
  [-2.2, 1.125],
  [-2.05, 1.175],
  [-1.88, 1.212],
  [-1.7, 1.24],
  [-1.6, 1.27],
  [-1.435, 1.374],
  [-1.126, 1.571],
  [-0.9, 1.71],
  [-0.76, 1.785],
  [-0.64, 1.832],
  [-0.5, 1.863],
  [-0.315, 1.882],
  [0.03, 1.899],
  [0.65, 1.907],
  [1.23, 1.896],
  [1.81, 1.868],
  [2.08, 1.848],
  [2.19, 1.825],
  [2.25, 1.709],
  [2.351, 1.492],
  [2.4, 1.256],
  [2.417, 1.098],
  [2.41, 0.76],
  [2.402, 0.5],
  [2.395, 0.34],
  [2.36, 0.27],
  [2.25, 0.225],
  [2.12, 0.195],
  [-2.06, 0.195],
];

/** half the width of the body at each height */
const width = through([
  [0.19, 0.915],
  [0.3, 0.93],
  [0.45, 0.948],
  [0.65, 0.962],
  [0.82, 0.9675],
  [0.95, 0.948],
  [1.075, 0.915],
  [1.1, 0.9],
  [1.22, 0.874],
  [1.47, 0.814],
  [1.8, 0.742],
  [1.95, 0.7],
]);

/** Half the width of the body here: a lip stands out round the wheels, and the doors are hollowed below. */
function half(x: number, y: number): number {
  let w = width(y) + lip(ARCHES, 0.012, x, y);
  // the crease rises behind the front wheel, then runs level
  const crease = 0.36 + 0.21 * smooth(-1.02, -0.35, x);
  w -= 0.022 * smooth(-1.02, -0.8, x) * (1 - smooth(1.0, 1.12, x)) * (1 - smooth(crease - 0.05, crease + 0.01, y)) * smooth(0.24, 0.42, y);
  return w;
}

const SILL = 0.195;

const { skin: body, out, onSide, onFront, onBack } = bodywork({
  side: OUTLINE,
  half,
  nose: (a, x, y) => (0.3 - 0.11 * smooth(1.0, 1.35, y)) * (a / 0.87) ** 2.4 * (1 - smooth(-1.0, 0.4, x)),
  tail: (a, x) => 0.28 * (a / 0.87) ** 4.6 * smooth(0.8, 2.0, x),
  crown: (a, y) => 0.03 * (a / 0.8) ** 2 * smooth(0.9, 1.3, y),
  round: 0.13,
  arches: ARCHES,
  sill: SILL,
  heart: { y: 0.86, z: 0.42, steps: 34 },
  front: { x: -2.02, up: 0.68, flat: 0.55, rows: [9, 20] },
  back: { x: 2.08, up: 0.95, flat: 0.8, rows: [9, 20] },
  inside: { front: -0.3, back: 1.6 },
});

/** The bumper at the back stands out from the body with a step above it. */
const onBumper: Lay = (u, v, off) => onBack(u, v, off + 0.0865 * (1 - smooth(0.46, 0.57, v)) * smooth(0.225, 0.33, v) * (1 - smooth(0.64, 0.86, Math.abs(u))));

export const wheel = (): THREE.Group => roadWheel(WHEEL, 0.232, 0.29, pairedSpokes(0.185, WHEEL.width));

export function buildMultivan(): THREE.Group {
  const van = new THREE.Group();
  const red = paint(0xa50f1c, 0.26, 0.3);
  const black = paint(0x121316, 0.45);
  const gap = paint(0x2a0507, 0.8);
  const dark = paint(0x0b0f13, 0.07, 0.35);
  const clear = paint(0x27323a, 0.06, 0.35);
  const chrome = paint(0xd6dade, 0.2, 0.85);
  const lamp = paint(0xe8f1f7, 0.08, 0.15);

  // ── the body, from the nose to the tail in one skin ──
  van.add(mesh([body()], red));
  van.add(linings(ARCHES, () => 0.95, () => SILL));
  van.add(mesh([box([2.1, 0.04, 1.76], [0.03, SILL - 0.01, 0])], black));

  // ── glass ──
  const belt = 1.245;
  const head = 1.795;
  const screen = line([1.26, 0.805], [1.775, 0.668]);
  van.add(mesh([patch(onFront, 0.005, between(1.262, 1.785, (v) => -screen(v) - 0.012, (v) => screen(v) + 0.012), 28, 16)], black));
  van.add(mesh([patch(onFront, 0.008, between(1.3, 1.755, (v) => -screen(v) + 0.02, (v) => screen(v) - 0.02), 28, 16)], clear));

  // one dark band along the side, with the panes in it
  const pillar = line([belt, -1.33], [head, -0.46]);
  const end = through([
    [belt, 1.87],
    [1.265, 1.925],
    [1.31, 1.965],
    [1.4, 1.985],
    [1.62, 1.965],
    [1.72, 1.925],
    [1.775, 1.86],
    [head, 1.76],
  ]);
  const rail = line([belt, -0.915], [head, -0.5]);
  const [panes, tinted, bands, gaps]: THREE.BufferGeometry[][] = [[], [], [], []];
  for (const s of [1, -1]) {
    const lay = onSide(s);
    bands.push(patch(lay, 0.005, between(belt, head, pillar, end), 64, 14));
    panes.push(patch(lay, 0.008, between(belt + 0.03, head - 0.15, (v) => pillar(v) + 0.07, (v) => rail(v) - 0.09), 6, 10));
    panes.push(patch(lay, 0.008, between(belt + 0.025, head - 0.03, (v) => rail(v) + 0.02, line([belt, -0.115], [head, -0.03])), 16, 12));
    tinted.push(patch(lay, 0.008, between(belt + 0.02, head - 0.02, () => 0.06, () => 1.2), 22, 12));
    tinted.push(patch(lay, 0.008, between(belt + 0.02, head - 0.02, () => 1.22, (v) => end(v) - 0.025), 16, 12));
    // the doors
    const line3 = [[-1.084, 1.21], [-1.084, 0.47], [-1.07, 0.24]] as [number, number][];
    gaps.push(...band(lay, 0.004, 0.009, ...line3), ...band(lay, 0.004, 0.009, [0.025, belt], [0.02, 0.24]), ...band(lay, 0.004, 0.009, [1.212, belt], [1.212, 0.6]));
    gaps.push(...band(lay, 0.004, 0.007, [-2.06, 1.01], [-1.95, 1.07], [-1.82, 1.13], [-1.7, 1.175]), ...band(lay, 0.004, 0.007, [2.06, 0.96], [1.86, 0.74]));
    // the rail that the sliding door hangs on
    bands.push(...band(lay, 0.005, 0.02, [1.22, 1.128], [2.03, 1.128]));
  }
  // the lid over the filler is on the left only
  gaps.push(...band(onSide(1), 0.004, 0.007, [1.36, 1.03], [1.6, 1.03], [1.6, 0.87], [1.36, 0.87], [1.36, 1.03]));
  const back = line([1.255, 0.765], [1.7, 0.655]);
  bands.push(patch(onBack, 0.005, between(1.24, 1.74, (v) => -back(v) - 0.05, (v) => back(v) + 0.05), 30, 14));
  tinted.push(patch(onBack, 0.009, between(1.27, 1.69, (v) => -back(v) + 0.02, (v) => back(v) - 0.02), 30, 14));
  van.add(mesh(panes, clear), mesh(tinted, dark), mesh(bands, black));

  // ── the front ──
  const upper = through([
    [0, 1.0],
    [0.5, 1.0],
    [0.7, 1.012],
    [0.9, 1.0],
  ]);
  const lower = through([
    [0, 0.905],
    [0.48, 0.9],
    [0.62, 0.862],
    [0.8, 0.855],
    [0.9, 0.9],
  ]);
  const across = (a: number, b: number, f: (u: number) => number) => ({ a, b, f: (u: number) => f(Math.abs(u)) });
  const face = across(-0.9, 0.9, lower);
  const trim = [patch(onFront, 0.004, under(face.a, face.b, face.f, (u) => upper(Math.abs(u))), 60, 6)];
  const slot = (wide: number, low: number, high: number, taper: number) => patch(onFront, 0.004, under(-wide, wide, (u) => low + taper * smooth(0.62 * wide, wide, Math.abs(u)), (u) => high - 0.012 * smooth(0.7 * wide, wide, Math.abs(u))), 48, 4);
  trim.push(slot(0.36, 0.74, 0.766, 0), slot(0.83, 0.612, 0.682, 0.04), slot(0.83, 0.342, 0.472, 0.075));
  trim.push(patch(onFront, 0.004, under(-0.75, 0.75, () => 0.262, () => 0.29), 40, 2));
  van.add(mesh(trim, black));
  // bars across the grilles, in the colour of the car
  const bars = [slot(0.72, 0.643, 0.652, 0), slot(0.8, 0.429, 0.437, 0), slot(0.72, 0.386, 0.394, 0)].map((g) => g.translate(-0.006, 0, 0));
  van.add(mesh(bars, red));
  const lamps: THREE.BufferGeometry[] = [];
  const lights: THREE.BufferGeometry[] = [];
  const glow: THREE.BufferGeometry[] = [];
  const signals: THREE.BufferGeometry[] = [];
  for (const s of [1, -1]) {
    const lay: Lay = (u, v, off) => onFront(s * u, v, off);
    lamps.push(patch(lay, 0.009, under(0.56, 0.7, (u) => lower(u) + 0.022, (u) => upper(u) - 0.05), 8, 4), patch(lay, 0.009, under(0.715, 0.85, (u) => lower(u) + 0.022, (u) => upper(u) - 0.05), 8, 4));
    lamps.push(patch(lay, 0.009, under(0.5, 0.875, (u) => upper(u) - 0.034, (u) => upper(u) - 0.016), 18, 1), patch(lay, 0.009, under(0.115, 0.485, () => 0.95, () => 0.958), 14, 1));
    // ── the back ──
    const rear: Lay = (u, v, off) => onBack(s * u, v, off);
    const from = 0.44;
    const low = (u: number) => 1.045 - 0.065 * smooth(from, 0.62, u);
    const high = (u: number) => 1.06 + 0.042 * smooth(from, 0.62, u);
    lights.push(patch(rear, 0.007, under(from, 0.89, low, high), 26, 5), patch(onSide(s), 0.007, between(0.985, 1.098, line([0.985, 2.09], [1.098, 1.99]), () => 2.17), 8, 5));
    glow.push(patch(rear, 0.011, under(0.5, 0.86, (u) => mix(low(u), high(u), 0.42), (u) => mix(low(u), high(u), 0.62)), 22, 2));
    signals.push(patch((u, v, off) => onBumper(s * u, v, off), 0.006, under(0.55, 0.84, () => 0.335, () => 0.362), 12, 1));
    gaps.push(...band(rear, 0.004, 0.009, [0.725, 0.97], [0.725, 0.6]));
  }
  van.add(mesh(lamps, lamp), mesh([...lights, ...signals], paint(0x5e0810, 0.12, 0.2)), mesh(glow, paint(0xe0303a, 0.25)));
  gaps.push(...band(onBumper, 0.005, 0.009, [-0.725, 0.6], [0.725, 0.6]), ...band(onBack, 0.004, 0.006, [-0.44, 1.085], [0.44, 1.085]));
  gaps.push(...band(onBack, 0.004, 0.007, [-0.66, 0.72], [-0.4, 0.94], [0.4, 0.94], [0.66, 0.72]));
  van.add(mesh(gaps, gap));
  van.add(...badge(onFront, 0.95, 0.09, black, chrome), ...badge(onBack, 1.085, 0.068, black, chrome));
  const plate = (lay: Lay, up: number) => patch(lay, 0.01, (s, t) => [mix(-0.26, 0.26, s), up + mix(-0.055, 0.055, t)], 12, 2);
  van.add(mesh([plate(onFront, 0.542), plate(onBack, 0.85)], paint(0xe6e8ea, 0.5)));

  // ── what stands out from the body ──
  van.add(mesh([patch(onBumper, 0.001, between(0.235, 0.585, () => -0.86, () => 0.86), 56, 26)], red));
  // the spoiler carries the roof on past the rear window; its ends run into the body
  const [top, below] = spoiler([[1.98, 1.845], [2.0, 1.861], [2.2, 1.838], [2.372, 1.797], [2.37, 1.782], [2.2, 1.745], [2.1, 1.74]], { top: 5, half: 0.7, root: 2.05, drop: (z) => 0.03 * (z / 0.8) ** 2 + 0.02 * smooth(0.82, 1, z / 0.7) });
  van.add(mesh([top], red), mesh([below], black));
  const mirrors: THREE.BufferGeometry[] = [];
  const caps: THREE.BufferGeometry[] = [];
  const handles: THREE.BufferGeometry[] = [];
  for (const s of [1, -1]) {
    mirrors.push(new THREE.SphereGeometry(1, 24, 16, 0, 2 * Math.PI, Math.PI * 0.42, Math.PI * 0.58).scale(0.1, 0.085, 0.115).translate(-0.83, 1.3, s * 1.01));
    mirrors.push(box([0.09, 0.03, 0.18], [-0.86, 1.245, s * 0.92]));
    caps.push(new THREE.SphereGeometry(1, 24, 16, 0, 2 * Math.PI, 0, Math.PI * 0.45).scale(0.1, 0.085, 0.115).translate(-0.83, 1.302, s * 1.01));
    for (const x of [-0.14, 0.23]) {
      const z = out([x, 1.1, 0], [0, 0, 1])[2];
      handles.push(new THREE.SphereGeometry(1, 20, 12).scale(0.115, 0.02, 0.024).translate(x, 1.1, s * (z + 0.006)));
    }
  }
  van.add(mesh(mirrors, black), mesh([...caps, ...handles], red));
  van.add(mesh([box([0.13, 0.05, 0.025], [-0.42, 1.892, 0], -0.35)], black));
  return van;
}
