/**
 * The two sets of directions the air is allowed to move in, and the pieces of
 * shader written out from them.
 *
 * The simulation is a lattice Boltzmann method. Every cell holds, for each
 * direction to a neighbour, how much air is on its way there. A step moves all of it
 * one cell on and then lets what met in each cell settle a little towards
 * equilibrium; how little decides how thick the air is.
 *
 * What is stored is not the amount itself but how far it is from that of the
 * undisturbed stream. Undisturbed air is then exactly zero, and 16-bit
 * numbers are enough for the rest.
 */

export type Dir = readonly [number, number, number];

export interface Lattice {
  readonly c: readonly Dir[];
  readonly w: readonly number[];
  readonly opposite: readonly number[];
  /** the direction with the sign of one component changed, for walls that air slides along */
  mirrored(i: number, axis: 0 | 1 | 2): number;
}

function lattice(c: Dir[], weight: (steps: number) => number): Lattice {
  const find = (d: Dir) => c.findIndex((e) => e[0] === d[0] && e[1] === d[1] && e[2] === d[2]);
  return {
    c,
    w: c.map((d) => weight(Math.abs(d[0]) + Math.abs(d[1]) + Math.abs(d[2]))),
    opposite: c.map(([x, y, z]) => find([-x || 0, -y || 0, -z || 0])),
    mirrored: (i, axis) => {
      const d = [...c[i]] as [number, number, number];
      d[axis] = -d[axis] || 0;
      return find(d);
    },
  };
}

function directions(depth: number, longest: number): Dir[] {
  const out: Dir[] = [];
  for (let z = -depth; z <= depth; z++)
    for (let y = -1; y <= 1; y++)
      for (let x = -1; x <= 1; x++) if (Math.abs(x) + Math.abs(y) + Math.abs(z) <= longest) out.push([x, y, z]);
  // the one at rest first
  return out.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
}

/** Nine directions in a plane. */
export const PLANE = lattice(directions(0, 2), (n) => [4 / 9, 1 / 9, 1 / 36][n]);
/** Nineteen directions in space. */
export const SPACE = lattice(directions(1, 2), (n) => [1 / 3, 1 / 18, 1 / 36][n]);

const f = (v: number): string => (Number.isInteger(v) ? v.toFixed(1) : v.toPrecision(10));

/** `a + b - c` of the terms whose factor is 1 or -1. */
export function signed(terms: [number, string][]): string {
  const s = terms
    .filter(([k]) => k !== 0)
    .map(([k, t]) => (k > 0 ? `+${t}` : `-${t}`))
    .join('');
  return s === '' ? '0.0' : s.replace(/^\+/, '');
}

/** The tables of a lattice, for the places in a shader that go through the directions in a loop. */
export function tables(l: Lattice): string {
  const n = l.c.length;
  const ints = (name: string, v: readonly number[]) => `const int ${name}[${n}] = int[${n}](${v.join(', ')});`;
  return [
    `const ivec3 C[${n}] = ivec3[${n}](${l.c.map((d) => `ivec3(${d.join(', ')})`).join(', ')});`,
    `const float W[${n}] = float[${n}](${l.w.map(f).join(', ')});`,
    ints('OPPOSITE', l.opposite),
    ints('FLIP_Y', l.c.map((_, i) => l.mirrored(i, 1))),
    ints('FLIP_Z', l.c.map((_, i) => l.mirrored(i, 2))),
  ].join('\n');
}

/** The second-order sum of a symmetric tensor `a` along direction `d`, minus its trace over three: `c.a.c`. */
export function along(d: Dir, name: string): string {
  const [x, y, z] = d;
  return signed([
    [x * x, `${name}xx`],
    [y * y, `${name}yy`],
    [z * z, `${name}zz`],
    [x * y, `2.0*${name}xy`],
    [x * z, `2.0*${name}xz`],
    [y * z, `2.0*${name}yz`],
  ]);
}

export const num = f;

/**
 * How the populations are written down. A graphics card may simply cut off the digits
 * that do not fit a 16-bit number, and with thousands of steps that adds up: every
 * disturbance would shrink a little at each step, as if something held the air back. So
 * they are rounded here, to a value that fits exactly. The factor keeps the faintest
 * of them clear of the smallest numbers, which have fewer digits.
 * `HALF` stands for whether the textures are 16-bit.
 */
export const STORED = `const float SCALE = 256.0;
vec4 stored(vec4 v) {
  v *= SCALE;
  return HALF ? uintBitsToFloat((floatBitsToUint(v) + 0x1000u) & 0xffffe000u) : v;
}`;
