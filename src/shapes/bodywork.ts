import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { type Arches, openingAt, sectionsAlong } from './arches';
import { box, drum, mesh, paint, ring, skin, steps, type V3 } from './loft';
import { distanceField, type Loop } from './outline';

/**
 * The body of a car, made from its outlines. The ground is at y = 0 and the nose at -x.
 *
 * The body is what lies inside its outline from the side and inside its outline from the front, with
 * the edge between the two rounded off and both ends curved back towards the sides. Whatever lies on
 * the body, such as glass and lamps, is laid on it from the side, the front, the back or above.
 */
export interface Outlines {
  /** seen from the side, along the middle of the car: up the front, back over the roof and down the tail */
  side: Loop;
  /** half the width of the body at a place along the car and a height */
  half(x: number, y: number): number;
  /** how far the front has gone back, `a` to the side of the middle */
  nose(a: number, x: number, y: number): number;
  /** how far the back has come forward there */
  tail(a: number, x: number, y: number): number;
  /** how much lower the top is there */
  crown(a: number, y: number): number;
  /** how far from the edge between top and side the rounding begins */
  round: number;
  arches: Arches;
  /** height of the bottom */
  sill: number;
  /** a height above the wheels and below the bonnet, and a place to the side of the middle: the sections go round it, in so many steps */
  heart: { y: number; z: number; steps: number };
  /** where the sections across the car end and the front and the back begin; how high the middle of each is, how much of it is seen flat, and how many rows it takes */
  front: End;
  back: End;
  /** more places along the car to put a section, where something small begins or ends */
  more?: readonly number[];
  /** places inside the body that everything on the front and the back is seen from */
  inside: { front: number; back: number };
}

interface End {
  x: number;
  up: number;
  flat: number;
  rows: readonly [number, number];
}

/** A place on the body: `u` is along the car, or across it at the front and the back; `v` is the height, or across it on the top. */
export type Lay = (u: number, v: number, off: number) => V3;

export interface Bodywork {
  /** the body in one skin, from the nose to the tail */
  skin(): THREE.BufferGeometry;
  /** where a line from inside the body comes out */
  out(from: V3, way: V3): V3;
  /** lay something on one side, 1 for the left and -1 for the right */
  onSide(s: number): Lay;
  onFront: Lay;
  onBack: Lay;
  onTop: Lay;
}

export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

export const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How far the body stands out in a lip round the wheels. */
export const lip = ({ at, up, radius }: Arches, by: number, x: number, y: number): number => at.reduce((sum, a) => sum + by * (1 - smooth(radius + 0.04, radius + 0.08, Math.hypot(x - a, y - up))), 0);

/** Distances to an outline from the side, looked up. */
function distancesTo(side: Loop): (x: number, y: number) => number {
  const SIZE = 512;
  const REACH = 2.8;
  const UP = 1;
  // worked out when it is first asked for: every car is loaded along with any of them
  let field: Float32Array | null = null;
  const at = (v: number) => Math.min(SIZE - 1.001, Math.max(0, ((v / REACH + 1) / 2) * SIZE - 0.5));
  return (x, y) => {
    field ??= distanceField([side.map(([a, b]) => [a, b - UP] as const)], REACH, SIZE);
    const [u, v] = [at(x), at(y - UP)];
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const k = j * SIZE + i;
    return REACH * mix(mix(field[k], field[k + 1], u - i), mix(field[k + SIZE], field[k + SIZE + 1], u - i), v - j);
  };
}

export function bodywork(o: Outlines): Bodywork {
  const outline = distancesTo(o.side);

  /** How deep inside the body a point is: below zero inside, above it outside, and zero on its surface. */
  const depth = (x: number, y: number, z: number): number => {
    const a = Math.abs(z);
    const p = outline(x - o.nose(a, x, y) + o.tail(a, x, y), y + o.crown(a, y));
    const q = (a - o.half(x, y)) * 0.97;
    const near = Math.max(0, o.round - Math.abs(p - q)) / o.round;
    return Math.max(p, q) + (near * near * o.round) / 4;
  };

  const out = ([x, y, z]: V3, [dx, dy, dz]: V3): V3 => {
    const at = (t: number) => depth(x + t * dx, y + t * dy, z + t * dz);
    // the depth is nearly a distance, so a straight line between two places comes close (the Illinois method)
    let [a, b] = [0, 3];
    let [fa, fb] = [at(a), at(b)];
    let t = 0;
    for (let i = 0; i < 40 && b - a > 1e-6; i++) {
      t = (a * fb - b * fa) / (fb - fa);
      const f = at(t);
      if (Math.abs(f) < 1e-6) break;
      if (f < 0) [a, fa, fb] = [t, f, fb / 2];
      else [b, fb, fa] = [t, f, fa / 2];
    }
    return [x + t * dx, y + t * dy, z + t * dz];
  };

  /** A point a little way off the surface. */
  const lifted = ([x, y, z]: V3, by: number): V3 => {
    const e = 0.004;
    const n = [depth(x + e, y, z) - depth(x - e, y, z), depth(x, y + e, z) - depth(x, y - e, z), depth(x, y, z + e) - depth(x, y, z - e)];
    const k = by / Math.max(1e-9, Math.hypot(...n));
    return [x + n[0] * k, y + n[1] * k, z + n[2] * k];
  };

  const { sill, heart } = o;
  const { well } = o.arches;

  /** Half the outline of the body across the car at x, from the middle of the bottom up one side to the middle of the roof. */
  const section = (x: number): V3[] => {
    const from = Math.max(openingAt(o.arches, x), sill);
    const foot = out([x, Math.max(from, sill + 0.012), 0], [0, 0, 1])[2];
    const side: V3[] = steps(0, well, 6).map((z) => [x, sill, z]);
    for (const z of steps(well, foot - 0.02, 3)) side.push([x, from, z]);
    side.push([x, from + 1e-4, foot]);
    // straight out to the side as far as the shoulder, then round in a fan, then straight up
    for (const y of steps(from, heart.y, 26).slice(1)) side.push(out([x, y, 0], [0, 0, 1]));
    for (let i = 1; i <= heart.steps; i++) {
      const a = ((i / heart.steps) * Math.PI) / 2;
      side.push(out([x, heart.y, heart.z], [0, Math.sin(a), Math.cos(a)]));
    }
    for (const z of steps(heart.z, 0, 6).slice(1)) side.push(out([x, heart.y, z], [0, 1, 0]));
    return side;
  };

  /** The other half is the same, seen in a mirror. */
  const whole = (side: V3[]): V3[] => [...side, ...side.slice(1, -1).reverse().map(([x, y, z]) => [x, y, -z] as V3)];

  /** An end of the body: rows from its middle to the section next to it. `way` is -1 at the front and 1 at the back. */
  const cap = (edge: V3[], way: number, { x, up, flat, rows }: End): V3[][] => {
    const seen = steps(0.03, flat, rows[0]).map((s) => edge.map(([, y, z]) => out([x, up + (y - up) * s, z * s], [way, 0, 0])));
    const bent = steps(0, 1, rows[1])
      .slice(1, -1)
      .map((t) =>
        edge.map(([, y, z]) => {
          const [cy, cz] = [up + (y - up) * flat, z * flat];
          const far = Math.hypot(y - cy, z - cz);
          const a = (t * Math.PI) / 2;
          return out([x, cy, cz], [way * Math.cos(a), (Math.sin(a) * (y - cy)) / far, (Math.sin(a) * (z - cz)) / far]);
        }),
      );
    return [...seen, ...bent];
  };

  return {
    skin() {
      const middle = [...sectionsAlong(o.arches, o.front.x, o.back.x, 80), ...(o.more ?? [])].sort((a, b) => a - b).map(section);
      const rows = [...cap(middle[0], -1, o.front), ...middle, ...cap(middle[middle.length - 1], 1, o.back).reverse()].map(whole);
      return toCreasedNormals(skin(rows.map((r) => [...r].reverse()), true, true), 0.7);
    },
    out,
    onSide: (s) => (u, v, off) => {
      const [x, y, z] = lifted(out([u, v, 0], [0, 0, 1]), off);
      return [x, y, s * z];
    },
    onFront: (u, v, off) => lifted(out([o.inside.front, v, u], [-1, 0, 0]), off),
    onBack: (u, v, off) => lifted(out([o.inside.back, v, u], [1, 0, 0]), off),
    onTop: (u, v, off) => lifted(out([u, heart.y, v], [0, 1, 0]), off),
  };
}

/** Cut a skin in two along a line on it, for a body of two colours: where `side` is above zero, and the rest. */
export function divide(g: THREE.BufferGeometry, side: (x: number, y: number, z: number) => number): [THREE.BufferGeometry, THREE.BufferGeometry] {
  const plain = g.index ? g.toNonIndexed() : g;
  const [p, n] = [plain.getAttribute('position').array, plain.getAttribute('normal').array];
  const [above, rest] = [0, 1].map(() => ({ at: [] as number[], normals: [] as number[] }));
  const push = (to: typeof above, corner: number[]) => {
    to.at.push(corner[0], corner[1], corner[2]);
    to.normals.push(corner[3], corner[4], corner[5]);
  };
  for (let i = 0; i < p.length; i += 9) {
    const corners = [i, i + 3, i + 6].map((k) => [p[k], p[k + 1], p[k + 2], n[k], n[k + 1], n[k + 2]]);
    const f = corners.map(([x, y, z]) => side(x, y, z));
    const count = f.filter((v) => v > 0).length;
    if (count % 3 === 0) {
      for (const c of corners) push(count ? above : rest, c);
      continue;
    }
    for (const to of [above, rest]) {
      const kept: number[][] = [];
      corners.forEach((c, k) => {
        const next = (k + 1) % 3;
        if (f[k] > 0 === (to === above)) kept.push(c);
        // where the line crosses an edge there is a new corner, the same one on both sides of it
        if (f[k] > 0 !== f[next] > 0) kept.push(c.map((v, j) => mix(v, corners[next][j], f[k] / (f[k] - f[next]))));
      });
      for (let k = 2; k < kept.length; k++) for (const c of [kept[0], kept[k - 1], kept[k]]) push(to, c);
    }
  }
  const [a, b] = [above, rest].map(({ at, normals }) => {
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    return out;
  });
  return [a, b];
}

/** Something between a ball and a box, such as the housing of a mirror. */
export function pebble([w, h, d]: V3, at: V3): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 28, 20);
  const p = g.getAttribute('position');
  const square = (v: number) => Math.sign(v) * Math.abs(v) ** 0.62;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, (square(p.getX(i)) * w) / 2, (square(p.getY(i)) * h) / 2, (square(p.getZ(i)) * d) / 2);
  g.computeVertexNormals();
  return g.translate(...at);
}

// ── what is laid on a body ──

/** Four-sided, with sides that may be curved: `at` gives a place for two numbers from 0 to 1. */
export function patch(lay: Lay, off: number, at: (s: number, t: number) => readonly [number, number], n = 16, m = 10): THREE.BufferGeometry {
  const rows = steps(0, 1, m).map((t) => steps(0, 1, n).map((s) => lay(...at(s, t), off)));
  // whichever way round it was given, it has to be seen from outside
  const [i, j] = [(n - 1) >> 1, (m - 1) >> 1];
  const [a, b, c, above] = [rows[j][i], rows[j][i + 1], rows[j + 1][i], lay(...at(i / n, j / m), off + 0.01)].map((p) => new THREE.Vector3(...p));
  const face = b.sub(a).cross(c.sub(a));
  const outward = above.sub(a);
  return skin(face.dot(outward) > 0 ? rows : rows.map((r) => r.reverse()), false);
}

/** Between two heights, from a curve on the left to one on the right. */
export const between =
  (low: number, high: number, left: (v: number) => number, right: (v: number) => number) =>
  (s: number, t: number): [number, number] => {
    const v = mix(low, high, t);
    return [mix(left(v), right(v), s), v];
  };

/** Between two places, from a curve below to one above. */
export const under =
  (from: number, to: number, low: (u: number) => number, high: (u: number) => number) =>
  (s: number, t: number): [number, number] => {
    const u = mix(from, to, s);
    return [u, mix(low(u), high(u), t)];
  };

/** Inside four curves: left and right go by the height, low and high by the place along. */
export const within =
  (left: (v: number) => number, right: (v: number) => number, low: (u: number) => number, high: (u: number) => number) =>
  (s: number, t: number): [number, number] => {
    let v = mix(low(left(1)), high(right(1)), 0.5);
    let u = 0;
    for (let i = 0; i < 8; i++) {
      u = mix(left(v), right(v), s);
      v = mix(low(u), high(u), t);
    }
    return [u, v];
  };

export const line = (a: readonly [number, number], b: readonly [number, number]) => (v: number) => a[1] + ((b[1] - a[1]) * (v - a[0])) / (b[0] - a[0]);

/** A narrow band from place to place. */
export function band(lay: Lay, off: number, wide: number, ...places: [number, number][]): THREE.BufferGeometry[] {
  return places.slice(1).map(([x1, y1], i) => {
    const [x0, y0] = places[i];
    const l = Math.hypot(x1 - x0, y1 - y0);
    const [nx, ny] = [((y0 - y1) / l) * (wide / 2), ((x1 - x0) / l) * (wide / 2)];
    return patch(lay, off, (s, t) => [mix(x0, x1, s) + nx * (2 * t - 1), mix(y0, y1, s) + ny * (2 * t - 1)], Math.max(1, Math.ceil(l / 0.05)), 1);
  });
}

/** The round badge of Volkswagen, with a V over a W. */
export function badge(lay: Lay, up: number, r: number, dark: THREE.Material, bright: THREE.Material): THREE.Mesh[] {
  const disc = patch(lay, 0.012, (s, t) => [r * t * Math.cos(2 * Math.PI * s), up + r * t * Math.sin(2 * Math.PI * s)], 40, 3);
  const rim = patch(lay, 0.016, (s, t) => [r * mix(0.88, 1, t) * Math.cos(2 * Math.PI * s), up + r * mix(0.88, 1, t) * Math.sin(2 * Math.PI * s)], 40, 1);
  const stroke = (...p: [number, number][]) => band(lay, 0.017, 0.13 * r, ...p.map(([x, y]) => [x * r, up + y * r] as [number, number]));
  const letters = [...stroke([-0.34, 0.76], [0, 0.1], [0.34, 0.76]), ...stroke([-0.72, 0.42], [-0.36, -0.7], [0, -0.04], [0.36, -0.7], [0.72, 0.42])];
  return [mesh([disc], dark), mesh([rim, ...letters], bright)];
}

/**
 * Carries the roof on past the rear window, `half` as far to either side. The first `top` places of its
 * profile are seen from above. It goes down towards the sides as `drop` says, and its ends go back to `root`.
 * Gives its top and its underside.
 */
export function spoiler(profile: readonly (readonly [number, number])[], { top, half, root, drop }: { top: number; half: number; root: number; drop: (z: number) => number }): [THREE.BufferGeometry, THREE.BufferGeometry] {
  const wing = steps(-1, 1, 36).map((t) => {
    const z = half * t;
    const down = drop(Math.abs(z));
    const back = 1 - 0.3 * Math.abs(t) ** 3 - 0.7 * smooth(0.88, 1, Math.abs(t));
    return profile.map(([x, y]) => [Math.min(x, mix(root, x, back)), y - down, z] as V3);
  });
  return [toCreasedNormals(skin(wing.map((p) => p.slice(0, top).reverse()), false), 0.6), skin(wing.map((p) => p.slice(top - 1).reverse()), false)];
}

/** A wheel standing in the plane of the wind: `rim` and `wall` are the radii where the tyre begins and where it is widest. */
export function roadWheel({ r, width: w }: { r: number; width: number }, rim: number, wall: number, spokes: THREE.BufferGeometry[]): THREE.Group {
  const g = new THREE.Group();
  const tyre = new THREE.LatheGeometry(
    [
      [rim, -w / 2 + 0.012],
      [wall, -w / 2],
      [r - 0.014, -w / 2 + 0.028],
      [r, -w / 2 + 0.06],
      [r, w / 2 - 0.06],
      [r - 0.014, w / 2 - 0.028],
      [wall, w / 2],
      [rim, w / 2 - 0.012],
    ].map(([a, b]) => new THREE.Vector2(a, b)),
    48,
  ).rotateX(Math.PI / 2);
  g.add(mesh([tyre], paint(0x1b1c1e, 0.9)));
  g.add(mesh([...spokes, drum([0, 0, 0], 0.055, w * 0.88), ring([0, 0, w / 2 - 0.022], rim - 0.012, 0.014), ring([0, 0, -w / 2 + 0.022], rim - 0.012, 0.014)], paint(0xc2c6cc, 0.28, 0.8)));
  g.add(mesh([drum([0, 0, 0], rim - 0.01, w * 0.45)], paint(0x25272a, 0.7)));
  return g;
}

/** Five pairs of thin spokes. */
export const pairedSpokes = (reach: number, width: number): THREE.BufferGeometry[] =>
  Array.from({ length: 10 }, (_, i) => box([reach, 0.03, width * 0.84], [reach / 2 + 0.0325, 0, 0]).rotateZ(((Math.floor(i / 2) + (i % 2 ? 0.17 : -0.17)) / 5) * 2 * Math.PI));
