/**
 * What links the air on the grid to real air: scales, forces, and what other people
 * have measured. Speeds in m/s, lengths in m, unless it says otherwise.
 */

/** Air at sea level, 15 °C. */
export const AIR = { density: 1.225, viscosity: 1.48e-5 };

/** The thickest the air can be made, cells squared per step, at the highest speed. */
const THICKEST = 0.24;
/** The most the grid copes with. */
const LIMIT = 0.4;
/** How freely the air slides along a wall in the flat tunnel, whose layer of slow air is far thinner than a cell. More than this is not stable there. */
const FREEST = 0.7;
/**
 * How steep a climb in pressure the layer of slow air on a wall bears before it comes to a stop and the air lets go. The climb is
 * the rise over the size of the body, divided by density × speed², with the speed of the air that goes past.
 *
 * A smooth layer (Thwaites): it stops where θ²/ν · du/ds = −0.09. With θ² = 0.45 ν s/u, that is a climb of 0.2.
 * One stirred up by small swirls (Buri): where θ/u · du/ds · (uθ/ν)^¼ = −0.06. With θ = 0.036 s (us/ν)^−⅕, that is 3.8.
 * θ is how much of the wind the layer has lost, s how far it has come, for which the size of the body is taken.
 */
const BEARS = { smooth: 0.2, stirred: 3.8 };

export function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export interface Conditions {
  speed: number;
  /** the highest speed the shape is offered at */
  fastest: number;
  /** size of a cell */
  cell: number;
  /** speed on the grid at `fastest`, cells per step */
  top: number;
  /** the thinnest air the grid can carry, cells squared per step */
  thinnest: number;
  /** 0 for real air, up to 1 for the thickest */
  thick: number;
  /** length the Reynolds number is based on */
  length: number;
  /** size of what the air has to follow round; 0 for a shape with sharp edges, which the air leaves there whatever its speed */
  round: number;
}

export interface OnGrid {
  /** cells per step */
  wind: number;
  /** real seconds that one step stands for */
  step: number;
  /** cells squared per step */
  thickness: number;
  /** how freely the air slides along a wall, in the flat tunnel */
  slip: number;
  /** how thick real air would be on the grid, cells squared per step; as `thickness` when the air is made thicker */
  real: number;
  /** how steep a climb in pressure the slow layer on a wall bears, in the full tunnel */
  bears: number;
  /** Reynolds number of the air asked for */
  reynolds: number;
  /** Reynolds number the grid works at */
  reached: number;
}

/**
 * The wind on the grid goes with the square root of the real one. Were it in proportion, a
 * tenth of the speed would take ten times as long to watch; were it fixed, more wind would
 * not look like more. What changes along with it is how much the picture is slowed down.
 */
export function onGrid(c: Conditions): OnGrid {
  const speed = Math.max(c.speed, 1e-3);
  const wind = c.top * Math.sqrt(speed / c.fastest);
  const step = (wind * c.cell) / speed;
  const real = (AIR.viscosity * step) / (c.cell * c.cell);
  const syrup = c.thick > 0 ? c.thinnest * (THICKEST / c.thinnest) ** c.thick * Math.sqrt(c.fastest / speed) : 0;
  const thickness = Math.min(LIMIT, Math.max(real, syrup, c.thinnest));
  const reached = (wind * c.length) / c.cell / thickness;
  const reynolds = c.thick > 0 ? reached : (speed * c.length) / AIR.viscosity;
  // at a high Reynolds number the layer on the wall is stirred up before the air would let go
  const stirred = c.round > 0 ? smoothstep(5.3, 5.8, Math.log10((speed * c.round) / AIR.viscosity)) : 0;
  const slip = c.thick > 0 ? 0 : FREEST * stirred;
  const bears = BEARS.smooth + stirred * (BEARS.stirred - BEARS.smooth);
  return { wind, step, thickness, slip, real: c.thick > 0 ? thickness : real, bears, reynolds, reached };
}

/** Pressure of the wind brought to a stop, Pa. */
export const dynamicPressure = (speed: number): number => 0.5 * AIR.density * speed * speed;

export interface Walls {
  /** what the shape shows to the wind, as a share of the cross-section of the tunnel */
  blocked: number;
  /** 2D: chord over the height of the tunnel. 3D: 0 */
  chord: number;
  /** how much the shape itself narrows the way: 2D 0.74 A / h², 3D 0.96 V / C^1.5, with its area A or volume V */
  filled: number;
}

/**
 * A shape in a tunnel feels more wind than the same shape in the open: the air has to get
 * past in less room. These are the usual corrections for it (Barlow, Rae and Pope), the ones
 * real wind tunnels apply too.
 */
export function inOpenAir(cd: number, cl: number, w: Walls): { cd: number; cl: number } {
  const wake = 0.25 * Math.max(0, cd) * w.blocked;
  // what a shape takes up counts as if it were short; a long one cannot do more than narrow the way
  const e = Math.min(0.2, Math.min(w.filled, w.blocked / (1 - w.blocked)) + wake);
  const faster = (1 + e) ** 2;
  const curved = 0.2056 * w.chord * w.chord;
  return { cd: cd / faster, cl: (cl * (1 - curved)) / faster };
}

/** Drag of a long smooth post for each Reynolds number: the curve in any textbook, read off by eye. */
const POST: [number, number][] = [
  [1, 10],
  [10, 2.8],
  [20, 2.05],
  [40, 1.55],
  [100, 1.35],
  [200, 1.3],
  [500, 1.15],
  [1000, 1.0],
  [2000, 0.95],
  [5000, 1.0],
  [1e4, 1.15],
  [1e5, 1.2],
  [2e5, 1.15],
  [3e5, 0.75],
  [4e5, 0.35],
  [6e5, 0.3],
  [1e6, 0.38],
  [3e6, 0.62],
];

/** Between the points of a table, on a logarithmic scale of x. */
export function along(table: readonly [number, number][], x: number): number {
  if (x <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++)
    if (x <= table[i][0]) {
      const [a, ya] = table[i - 1];
      const [b, yb] = table[i];
      return ya + ((yb - ya) * Math.log(x / a)) / Math.log(b / a);
    }
  return table[table.length - 1][1];
}

export const postDrag = (reynolds: number): number => along(POST, reynolds);

/** Drag of a smooth ball (Morrison's fit to the measurements, good to a Reynolds number of a million). */
export function ballDrag(re: number): number {
  return 24 / re + (2.6 * (re / 5)) / (1 + (re / 5) ** 1.52) + (0.411 * (re / 2.63e5) ** -7.94) / (1 + (re / 2.63e5) ** -8) + (0.25 * (re / 1e6)) / (1 + re / 1e6);
}

/** Lift of a wing of finite length from that of its section (lifting-line theory). `slope` is per radian. */
export function finiteWing(slope: number, aspect: number, efficiency = 0.95): number {
  return slope / (1 + slope / (Math.PI * aspect * efficiency));
}

/** A propeller: thrust in N from the power that reaches the air, by momentum theory. */
export function propellerThrust(power: number, radius: number, speed: number): number {
  const area = Math.PI * radius * radius;
  // power = T (V + v), T = 2 rho A (V + v) v
  let lo = 0;
  let hi = 200;
  for (let i = 0; i < 60; i++) {
    const v = (lo + hi) / 2;
    if (2 * AIR.density * area * (speed + v) ** 2 * v > power) hi = v;
    else lo = v;
  }
  return 2 * AIR.density * area * (speed + lo) * lo;
}

/**
 * The push of a disc on a cell that takes its full share, such that all of it adds up to `thrust`, N.
 * `shares` is the sum of the shares of its cells, `cell` their size in m, `wind` the wind on the grid.
 */
export function discPush(thrust: number, speed: number, wind: number, cell: number, shares: number): number {
  if (shares <= 0) return 0;
  return ((thrust / dynamicPressure(speed)) * 0.5 * wind * wind) / (cell * cell * shares);
}

// ── units ──

export type Units = 'metric' | 'us';

export interface Quantity {
  unit: string;
  factor: number;
}

export const speedIn = (u: Units): Quantity => (u === 'metric' ? { unit: 'km/h', factor: 3.6 } : { unit: 'mph', factor: 2.236936 });
export const pressureIn = (u: Units): Quantity => (u === 'metric' ? { unit: 'Pa', factor: 1 } : { unit: 'lbf/ft²', factor: 0.0208854 });
export const areaIn = (u: Units): Quantity => (u === 'metric' ? { unit: 'm²', factor: 1 } : { unit: 'ft²', factor: 10.76391 });

/** Three figures, with thousands set apart. */
export function figures(v: number): string {
  if (!Number.isFinite(v)) return '–';
  // as it will be once rounded, so that 0.9999 is written like 1
  const a = Number(Math.abs(v).toPrecision(3));
  const digits = a >= 100 ? 0 : a >= 10 ? 1 : a >= 1 ? 2 : 3;
  let r = a >= 1000 ? Number(v.toPrecision(3)) : Number(v.toFixed(digits));
  if (r === 0) r = 0;
  return r.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }).replace('-', '−');
}

/** A force with a unit that suits its size. */
export function forceText(newtons: number, u: Units, span = false): { number: string; unit: string } {
  const per = span ? (u === 'metric' ? '/m' : '/ft') : '';
  if (u === 'us') return { number: figures(newtons * 0.2248089 * (span ? 0.3048 : 1)), unit: `lbf${per}` };
  if (Math.abs(newtons) >= 10000) return { number: figures(newtons / 1000), unit: `kN${per}` };
  return { number: figures(newtons), unit: `N${per}` };
}

export function powerText(watts: number, u: Units): { number: string; unit: string } {
  if (u === 'us') return { number: figures(watts / 745.7), unit: 'hp' };
  if (Math.abs(watts) >= 1e6) return { number: figures(watts / 1e6), unit: 'MW' };
  if (Math.abs(watts) >= 1000) return { number: figures(watts / 1000), unit: 'kW' };
  return { number: figures(watts), unit: 'W' };
}

/** A round length for a ruler, no longer than `most` m. */
export function rulerOf(most: number, u: Units): { length: number; text: string } {
  const foot = 0.3048;
  const base = u === 'metric' ? 1 : most >= foot ? foot : foot / 12;
  const ten = 10 ** Math.floor(Math.log10(most / base));
  const n = Number(([5, 2, 1].map((k) => k * ten).find((v) => v * base <= most) ?? ten).toPrecision(1));
  const text = u === 'us' ? `${n} ${base === foot ? 'ft' : 'in'}` : n < 0.01 ? `${+(n * 1000).toPrecision(2)} mm` : n < 1 ? `${+(n * 100).toPrecision(2)} cm` : `${n} m`;
  return { length: n * base, text };
}

/** 2 300 000 as "2.3 million". */
export function countText(v: number): string {
  if (v >= 1e6) return `${Number((v / 1e6).toPrecision(3)).toLocaleString('en-US')} million`;
  if (v >= 100) return Number(v.toPrecision(2)).toLocaleString('en-US');
  return String(Number(v.toPrecision(2)));
}
