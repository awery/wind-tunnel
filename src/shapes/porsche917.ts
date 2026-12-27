import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { type Arches, linings, openingAt, sectionsAlong } from './arches';
import { band, between, divide, type Lay, mix, patch, roadWheel, smooth, under } from './bodywork';
import { box, drum, limb, mesh, paint, skin, steps, through, type V3 } from './loft';

/**
 * A Porsche 917 K, the short-tailed car that won at Le Mans in 1970: 4.12 m long, 1.98 m wide and
 * 0.94 m high, with 2.3 m between the axles. Those sizes and the track are published; the rest was read
 * off photographs of the car in Porsche's museum, by eye. The ground is at y = 0 and the nose at -x.
 *
 * Its wings and its tail stand higher than what lies between them, so the body is not made like those of the
 * other cars. It is a height over every place, seen from above, with sides hung from the edge of that.
 */

export const FRONT = { x: -1.27, r: 0.3, width: 0.27, z: 0.782 };
export const REAR = { x: 1.03, r: 0.335, width: 0.38, z: 0.792 };

const NOSE = -2.06;
const TAIL = 2.06;
const ARCH_FRONT: Arches = { at: [FRONT.x], up: FRONT.r, radius: 0.342, well: 0.58 };
const ARCH_REAR: Arches = { at: [REAR.x], up: REAR.r, radius: 0.37, well: 0.56 };

/** the bonnet, and behind the cabin the floor of the trough between the two halves of the tail */
const middle = through([
  [NOSE, 0.27],
  [-2.03, 0.31],
  [-1.97, 0.338],
  [-1.85, 0.38],
  [-1.6, 0.45],
  [-1.3, 0.515],
  [-1.0, 0.565],
  [-0.6, 0.6],
  [0.4, 0.61],
  [1.0, 0.62],
  [TAIL, 0.6],
]);
/** the wings: over the front wheels, down past the doors, and up to the end of the tail */
const wings = through([
  [NOSE, 0.27],
  [-2.03, 0.315],
  [-1.97, 0.365],
  [-1.85, 0.45],
  [-1.7, 0.56],
  [-1.5, 0.66],
  [-1.3, 0.71],
  [-1.1, 0.725],
  [-0.9, 0.715],
  [-0.6, 0.685],
  [-0.2, 0.65],
  [0.15, 0.648],
  [0.5, 0.685],
  [0.9, 0.745],
  [1.3, 0.785],
  [1.7, 0.805],
  [1.95, 0.827],
  [TAIL, 0.85],
]);
/** how far from the middle they have reached that height, and how wide the slope up to it is */
const crest = through([
  [NOSE, 0.55],
  [-1.5, 0.64],
  [-1.0, 0.68],
  [-0.4, 0.72],
  [0.2, 0.64],
  [0.6, 0.47],
  [1.0, 0.39],
  [TAIL, 0.36],
]);
const slope = through([
  [NOSE, 0.25],
  [-1.2, 0.3],
  [-0.5, 0.16],
  [0.3, 0.14],
  [1.0, 0.09],
  [TAIL, 0.06],
]);
/** the cabin: its roof along the middle, and half its width where it meets the body */
const roof = through([
  [-1.06, 0.53],
  [-0.95, 0.605],
  [-0.8, 0.708],
  [-0.65, 0.8],
  [-0.5, 0.871],
  [-0.35, 0.916],
  [-0.2, 0.936],
  [-0.08, 0.94],
  [0.1, 0.934],
  [0.3, 0.908],
  [0.5, 0.866],
  [0.75, 0.795],
  [1.0, 0.72],
  [1.3, 0.645],
  [1.6, 0.58],
]);
const cabin = through([
  [-1.06, 0.5],
  [-0.7, 0.6],
  [-0.3, 0.63],
  [0.2, 0.61],
  [0.6, 0.5],
  [1.0, 0.4],
  [1.6, 0.3],
]);
/** half the width of the body, seen from above */
const wide = through([
  [NOSE, 0.36],
  [-2.045, 0.5],
  [-2.0, 0.64],
  [-1.94, 0.735],
  [-1.85, 0.81],
  [-1.7, 0.88],
  [-1.5, 0.93],
  [-1.27, 0.95],
  [-0.9, 0.94],
  [-0.5, 0.915],
  [0, 0.91],
  [0.5, 0.94],
  [0.8, 0.97],
  [1.1, 0.99],
  [1.4, 0.985],
  [1.75, 0.95],
  [TAIL, 0.905],
]);
/** how square the edge between top and side is */
const square = through([
  [NOSE, 2.4],
  [-1.5, 2.8],
  [-0.5, 3.2],
  [0.5, 4],
  [1.3, 7],
  [TAIL, 12],
]);
/** the height at which the body is widest */
const waist = through([
  [NOSE, 0.215],
  [-1.9, 0.25],
  [-1.6, 0.36],
  [-1.0, 0.44],
  [0, 0.43],
  [0.6, 0.46],
  [1.4, 0.56],
  [TAIL, 0.62],
]);
/** the lower edge at the sides, which ends behind the rear wheels, and the bottom in the middle */
const SILL = 0.115;
const hem = through([
  [NOSE, 0.155],
  [-2.04, 0.138],
  [-1.98, 0.128],
  [-1.85, 0.12],
  [-1.5, SILL],
  [1.385, SILL],
  [1.41, 0.47],
  [TAIL, 0.57],
]);
const bottom = through([
  [NOSE, 0.155],
  [-2.04, 0.138],
  [-1.98, 0.128],
  [-1.85, 0.12],
  [-1.5, SILL],
  [1.3, SILL],
  [1.6, 0.17],
  [1.9, 0.44],
  [TAIL, 0.57],
]);

/** The higher of two, with the corner between them filled in. */
const higher = (a: number, b: number, k: number): number => Math.max(a, b) + (Math.max(0, k - Math.abs(a - b)) ** 2 / k) * 0.25;

const openingOver = (x: number) => Math.max(openingAt(ARCH_FRONT, x), openingAt(ARCH_REAR, x));
const edge = (x: number) => Math.max(openingOver(x), hem(x));
const shoulder = (x: number) => Math.max(edge(x) + 0.012, Math.min(waist(x), wings(x) - 0.004));

/** The top of the body, `z` to the side of the middle. */
function top(x: number, z: number): number {
  const a = Math.min(Math.abs(z), wide(x));
  let y = mix(middle(x), wings(x), smooth(crest(x) - slope(x), crest(x), a));
  const foot = middle(x) - 0.03;
  if (x > -1.06 && x < 1.6 && roof(x) > foot) y = higher(y, foot + (roof(x) - foot) * Math.max(0, 1 - (a / cabin(x)) ** 3) ** 0.6, 0.05);
  // rounded off towards the shoulder
  const n = square(x);
  return y - Math.max(0, wings(x) - shoulder(x)) * (1 - (1 - (a / wide(x)) ** n) ** (1 / n));
}

/** Half the width at a height below the shoulder: the sides come in a little towards the bottom. */
const side = (x: number, y: number) => wide(x) - 0.055 * (1 - smooth(SILL, waist(x), y)) * smooth(-1.9, -1.5, x);

/** The end of the tail leans: its top stands out farthest. */
const lean = ([x, y, z]: V3): V3 => [x - 0.4 * smooth(1.6, TAIL, x) * Math.max(0, 0.85 - y), y, z];

const inside = (x: number, y: number, a: number) => x > NOSE && x < TAIL && y > hem(x) && (y < shoulder(x) ? a < side(x, y) : a < wide(x) && y < top(x, a));

/** The place between `a`, inside the body, and `b`, outside it, where the surface is. */
function surface(a: number, b: number, within: (v: number) => boolean): number {
  for (let i = 0; i < 24; i++) {
    const m = (a + b) / 2;
    if (within(m)) a = m;
    else b = m;
  }
  return a;
}

const onTop: Lay = (x, z, off) => {
  const e = 0.004;
  const n = [top(x - e, z) - top(x + e, z), 2 * e, top(x, z - e) - top(x, z + e)];
  const k = off / Math.hypot(...n);
  return lean([x + n[0] * k, top(x, z) + n[1] * k, z + n[2] * k]);
};
const onFront: Lay = (z, y, off) => [surface(-1.2, NOSE - 0.01, (x) => inside(x, y, Math.abs(z))) - off, y, z];
const onSide =
  (s: number): Lay =>
  (x, y, off) =>
    lean([x, y, s * (surface(0.3, 1.1, (a) => inside(x, y, a)) + off)]);
/** the side of the cabin, above the doors */
const onCabin =
  (s: number): Lay =>
  (x, y, off) => {
    const z = surface(0, crest(x) - 0.02, (a) => top(x, a) > y);
    const [u, v, w] = onTop(x, z, off);
    return [u, v, s * w];
  };

function body(): THREE.BufferGeometry[] {
  const at = [NOSE, -2.052, -2.04, -2.02, -1.995, -1.965, -1.93, ...sectionsAlong(ARCH_FRONT, -1.89, -0.1, 34), ...sectionsAlong(ARCH_REAR, -0.06, TAIL, 42)];
  const over = (x: number): V3[] => steps(1, 0, 64).map((t) => Math.sin((t * Math.PI) / 2) * wide(x)).map((z) => [x, top(x, z), z]);
  const section = (x: number): V3[] => {
    const [low, from, s] = [bottom(x), edge(x), shoulder(x)];
    // behind the wheels there is only the gearbox in the middle
    const well = x > 1.405 ? 0.24 : Math.min(0.56, 0.6 * wide(x));
    const foot = side(x, from);
    const half: V3[] = [...steps(0, well, 6).map((z) => [x, low, z] as V3), ...steps(well, foot - 0.02, 3).map((z) => [x, from, z] as V3)];
    for (const y of steps(from + 1e-4, s, 14).slice(0, -1)) half.push([x, y, side(x, y)]);
    half.push(...over(x));
    return [...half, ...half.slice(1, -1).reverse().map(([p, y, z]) => [p, y, -z] as V3)].map(lean);
  };
  // the ends are closed straight up and down, since the trough reaches the end of the tail
  const end = (x: number): V3[][] => {
    const line = over(x);
    const across = [...line, ...line.slice(0, -1).reverse().map(([p, y, z]) => [p, y, -z] as V3)];
    return [across.map(lean), across.map(([p, y, z]) => lean([p, Math.min(y, hem(x)), z]))];
  };
  const rows = at.map(section).map((r) => r.reverse());
  return [toCreasedNormals(skin(rows, true), 0.6), skin(end(NOSE), false), skin(end(TAIL).reverse(), false)];
}

const spokes = (reach: number, width: number) => Array.from({ length: 5 }, (_, i) => box([reach, 0.05, width * 0.8], [reach / 2 + 0.03, 0, 0]).rotateZ((i / 5) * 2 * Math.PI));

export const frontWheel = (): THREE.Group => roadWheel(FRONT, 0.2, 0.25, spokes(0.16, FRONT.width));
export const rearWheel = (): THREE.Group => roadWheel(REAR, 0.2, 0.27, spokes(0.16, REAR.width));

/** An oval, `long` along the direction it is turned to. */
const oval =
  (u: number, v: number, long: number, broad: number, turn: number) =>
  (s: number, t: number): [number, number] => {
    const a = 2 * Math.PI * s;
    const [p, q] = [long * t * Math.cos(a), broad * t * Math.sin(a)];
    return [u + p * Math.cos(turn) - q * Math.sin(turn), v + p * Math.sin(turn) + q * Math.cos(turn)];
  };

/** The two figures of its start number, each in a box one high. */
const TWO_STROKES: [number, number][] = [[-0.25, 0.28], [-0.16, 0.44], [0.02, 0.5], [0.2, 0.43], [0.26, 0.26], [0.17, 0.06], [-0.27, -0.45], [0.28, -0.45]];
const THREE_STROKES: [number, number][] = [[-0.24, 0.34], [-0.1, 0.48], [0.1, 0.48], [0.23, 0.34], [0.2, 0.14], [0.02, 0.05], [0.22, -0.06], [0.27, -0.25], [0.14, -0.43], [-0.08, -0.47], [-0.27, -0.33]];

export function buildPorsche917(): THREE.Group {
  const car = new THREE.Group();
  const red = paint(0xb3170f, 0.24, 0.1);
  const white = paint(0xf1efe9, 0.35);
  const black = paint(0x101114, 0.5);
  const dark = paint(0x14181c, 0.08, 0.35);
  const metal = paint(0x8d9298, 0.4, 0.7);
  const lamp = paint(0xc4d0d8, 0.12, 0.6);

  const [skinned, ...ends] = body();
  // the bottom is black
  const [painted, below] = divide(skinned, (x, y, z) => (x > 0 && Math.abs(z) < 0.6 ? y - 0.56 : y - hem(x) - 0.012));
  car.add(mesh([painted, ends[1]], red), mesh([below], black), mesh([ends[0]], red));
  car.add(linings(ARCH_FRONT, () => 0.93, () => SILL), linings(ARCH_REAR, () => 0.965, () => REAR.r));

  const stripes: THREE.BufferGeometry[] = [];
  const covers: THREE.BufferGeometry[] = [];
  const lamps: THREE.BufferGeometry[] = [];
  const glass: THREE.BufferGeometry[] = [];
  const frames: THREE.BufferGeometry[] = [];
  const holes: THREE.BufferGeometry[] = [];
  const gaps: THREE.BufferGeometry[] = [];
  const figures: THREE.BufferGeometry[] = [];

  // ── glass: the screen comes round to the doors ──
  const reach = through([[-0.99, 0.12], [-0.96, 0.24], [-0.9, 0.36], [-0.8, 0.455], [-0.65, 0.5], [-0.5, 0.49], [-0.4, 0.46]]);
  frames.push(patch(onTop, 0.003, (s, t) => {
    const x = mix(-1.0, -0.395, t);
    return [x, mix(-1, 1, s) * (reach(x) + 0.014)];
  }, 44, 24));
  glass.push(patch(onTop, 0.006, (s, t) => {
    const x = mix(-0.98, -0.415, t);
    return [x, mix(-1, 1, s) * reach(x)];
  }, 44, 24));

  // ── the front ──
  holes.push(patch(onFront, 0.004, under(-0.33, 0.33, () => 0.178, () => 0.25), 30, 4));
  for (const s of [1, -1]) {
    const up: Lay = (x, z, off) => {
      const [a, b, c] = onTop(x, z, off);
      return [a, b, s * c];
    };
    const beside = onSide(s);
    holes.push(patch(onFront, 0.004, under(s > 0 ? 0.42 : -0.56, s > 0 ? 0.56 : -0.42, () => 0.182, () => 0.238), 8, 4));
    // two lamps behind one clear cover, with white round it, and stripes from there back over the wing
    const cover = oval(-1.735, 0.685, 0.275, 0.165, 0.3);
    stripes.push(patch(up, 0.005, (p, q) => {
      const [x, z] = cover(p, q);
      return [x, Math.min(z, 0.96 * wide(x))];
    }, 48, 12));
    covers.push(patch(up, 0.009, oval(-1.75, 0.68, 0.225, 0.12, 0.3), 48, 10));
    lamps.push(patch(up, 0.013, oval(-1.66, 0.705, 0.062, 0.064, 0), 24, 3), patch(up, 0.013, oval(-1.835, 0.655, 0.044, 0.05, 0), 24, 3));
    const stripe = (half: number, ...places: [number, number][]) => {
      const z = through(places);
      return patch(up, 0.005, under(places[0][0], places[places.length - 1][0], (x) => z(x) - half, (x) => z(x) + half), 60, 4);
    };
    stripes.push(stripe(0.032, [-1.6, 0.56], [-1.3, 0.585], [-1.0, 0.63], [-0.6, 0.69]), stripe(0.032, [-1.55, 0.8], [-1.3, 0.79], [-1.0, 0.785], [-0.6, 0.78]));
    stripes.push(stripe(0.007, [-0.6, 0.735], [-0.3, 0.765], [0.1, 0.75], [0.6, 0.68], [1.2, 0.62], [1.95, 0.6]), stripe(0.007, [0.4, 0.83], [1.2, 0.79], [1.95, 0.76]));
    // ── the side ──
    stripes.push(patch(beside, 0.004, under(-0.86, 0.6, () => 0.155, () => 0.2), 24, 2));
    const round = (u: number, v: number): Lay => (a, b, off) => beside(u + s * a, v + b, off);
    const plate = round(-0.36, 0.41);
    figures.push(...band(plate, 0.012, 0.03, ...TWO_STROKES.map(([a, b]) => [a * 0.2 - 0.075, b * 0.2] as [number, number])), ...band(plate, 0.012, 0.03, ...THREE_STROKES.map(([a, b]) => [a * 0.2 + 0.075, b * 0.2] as [number, number])));
    stripes.push(patch(plate, 0.0055, (p, q) => [mix(-0.17, 0.17, p), mix(-0.14, 0.14, q)], 12, 8));
    // the window in the door, in two panes
    const cab = onCabin(s);
    const [belt, head] = [(x: number) => 0.7 - 0.02 * smooth(-0.3, 0.2, x), through([[-0.42, 0.78], [-0.34, 0.835], [-0.2, 0.868], [0, 0.872], [0.12, 0.862], [0.2, 0.84]])];
    frames.push(patch(cab, 0.003, under(-0.4, 0.2, (x) => belt(x) - 0.012, (x) => head(x) + 0.012), 28, 8));
    glass.push(patch(cab, 0.006, under(-0.385, -0.12, belt, head), 14, 8), patch(cab, 0.006, under(-0.105, 0.185, belt, head), 14, 8));
    // the door, and the lid over the engine
    gaps.push(...band(beside, 0.003, 0.007, [-0.62, 0.62], [-0.65, 0.45], [-0.63, 0.22], [0.12, 0.22], [0.16, 0.45], [0.18, 0.62]));
    gaps.push(...band(up, 0.003, 0.007, [0.3, 0.2], [0.3, 0.55], [0.32, 0.85]));
    holes.push(patch(up, 0.004, under(0.42, 0.56, () => 0.7, (x) => 0.7 + 0.06 * smooth(0.42, 0.5, x)), 8, 3));
    // a slot beside the bonnet lets the air out of the radiator
    holes.push(patch(up, 0.004, under(-1.78, -1.7, () => 0.4, () => 0.5), 4, 6));
  }
  // the number on the bonnet, to be read from the front
  const bonnet: Lay = (a, b, off) => onTop(-1.33 + b, a, off);
  stripes.push(patch(bonnet, 0.003, (p, q) => [mix(-0.19, 0.19, p), mix(-0.17, 0.17, q)], 12, 8));
  for (const [figure, across] of [[TWO_STROKES, -0.085], [THREE_STROKES, 0.085]] as const) figures.push(...band(bonnet, 0.011, 0.034, ...figure.map(([a, b]) => [across + a * 0.23, b * 0.23] as [number, number])));

  // ── behind the cabin the engine lies open, under slats ──
  holes.push(patch(onTop, 0.004, (s, t) => {
    const x = mix(0.42, 1.45, t);
    return [x, mix(-1, 1, s) * mix(0.33, 0.25, smooth(0.42, 1.0, x))];
  }, 24, 40));
  const slats = steps(0.62, 1.38, 9).map((x) => patch(onTop, 0.012, between(-0.24, 0.24, () => x - 0.012, () => x + 0.012), 2, 16));
  slats.push(...band(onTop, 0.012, 0.03, [0.46, -0.3], [0.46, 0.3]));

  car.add(mesh(stripes, white), mesh(covers, dark), mesh(lamps, lamp), mesh(frames, black), mesh(glass, dark), mesh(holes, black), mesh(gaps, paint(0x4a0c0a, 0.8)), mesh(figures, black), mesh(slats, red));

  // ── below the tail: the gearbox, the pipes and the lamps ──
  const works: THREE.BufferGeometry[] = [box([0.6, 0.26, 0.44], [1.5, 0.33, 0])];
  // the end of the sill, before the rear wheel
  for (const s of [1, -1]) works.push(box([0.004, 0.225, 0.385], [REAR.x - ARCH_REAR.radius + 0.003, 0.23, s * 0.755]));
  const pipes: THREE.BufferGeometry[] = [drum([1.7, 0.33, 0], 0.09, 0.34)];
  const tails: THREE.BufferGeometry[] = [];
  for (const s of [1, -1]) {
    pipes.push(limb([1.45, 0.24, s * 0.26], [1.9, 0.27, s * 0.27], 0.045, 0.045));
    works.push(limb([1.45, 0.3, s * 0.3], [1.88, 0.53, s * 0.42], 0.013, 0.013), box([0.05, 0.075, 0.2], [1.9, 0.53, s * 0.55]));
    tails.push(box([0.02, 0.055, 0.17], [1.932, 0.53, s * 0.55]));
  }
  car.add(mesh(works, black), mesh(pipes, metal), mesh(tails, paint(0xb3261a, 0.2, 0.1)));
  return car;
}
