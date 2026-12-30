import { hush } from '../flow/flow2d';
import { discShare, Flow3D, MAX_SPINNERS, type Spinner3D, THINNEST_3D } from '../flow/flow3d';
import { type GL, makeTexture, type Tex } from '../flow/gl';
import { AIR, discPush, inOpenAir, type OnGrid, onGrid, propellerThrust } from '../physics';
import type { Solid as SolidShape } from '../shapes/catalogue';
import type { Model } from '../shapes/model';
import { distanceIn, type Solid } from '../shapes/solid';
import { Meter } from './meter';
import { creep, follow, type Reading, type Settings } from './settings';

const RAD = Math.PI / 180;
/** Speed on the grid when the wind is at its strongest, cells per step. */
export const TOP_SPEED_3D = 0.08;

export interface Box {
  /** size of a cell, m */
  cell: number;
  nx: number;
  ny: number;
  nz: number;
  /** where the model's own zero is, cells */
  pivot: [number, number, number];
}

/** The box of air round a model, cut into about `budget` cells. */
export function boxFor(shape: SolidShape, model: Model, budget: number): Box {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  const t = model.triangles;
  for (let i = 0; i < t.length; i++) {
    const a = i % 3;
    if (t[i] < lo[a]) lo[a] = t[i];
    if (t[i] > hi[a]) hi[a] = t[i];
  }
  // the discs of rotors belong to it too
  for (const d of model.turning) {
    const [along, up] = d.kind === 'propeller' ? [0, d.radius] : d.kind === 'rotor' ? [d.radius, 0] : [0, 0];
    lo[0] = Math.min(lo[0], d.at[0] - along);
    hi[0] = Math.max(hi[0], d.at[0] + along);
    hi[1] = Math.max(hi[1], d.at[1] + up);
    if (along) {
      lo[2] = Math.min(lo[2], d.at[2] - along);
      hi[2] = Math.max(hi[2], d.at[2] + along);
    }
  }
  const { front, back, side, above } = shape.room;
  const x0 = lo[0] - front;
  const x1 = hi[0] + back;
  const y0 = shape.floor === undefined ? lo[1] - above : -shape.floor;
  const y1 = hi[1] + above;
  const wide = 2 * (Math.max(hi[2], -lo[2]) + side);
  const cell = Math.cbrt(((x1 - x0) * (y1 - y0) * wide) / budget);
  const nx = Math.round((x1 - x0) / cell);
  const ny = Math.round((y1 - y0) / cell);
  const nz = Math.round(wide / cell);
  return { cell, nx, ny, nz, pivot: [-x0 / cell, -y0 / cell, nz / 2] };
}

/** Where a cut across the wind shows the wake best, as a share of the length of the tunnel: a little way behind the shape. */
export const wakeAt = (shape: SolidShape, box: Box): number => 1 - (0.8 * shape.room.back) / (box.nx * box.cell);

let worker: Worker | null = null;
/** gives up the job that is under way, if there is one */
let giveUp: ((why: string) => void) | null = null;

/**
 * Turns a model into a solid without holding up the page. Only the latest call counts: one that is
 * still under way when the next comes is given up, and fails.
 */
export function solidifyAside(triangles: Float32Array, cell: number, skirt?: number): Promise<Solid> {
  giveUp?.('another shape was asked for');
  return new Promise<Solid>((done, fail) => {
    // a worker that has failed, or is busy with something else, is of no more use
    giveUp = (why) => {
      worker?.terminate();
      worker = giveUp = null;
      fail(new Error(why));
    };
    worker ??= new Worker(new URL('./solidify.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<Solid>) => {
      giveUp = null;
      done(e.data);
    };
    worker.onerror = (e) => giveUp?.(e.message || 'the worker could not be loaded');
    worker.onmessageerror = () => giveUp?.('what the worker sent back could not be read');
    worker.postMessage({ triangles, cell, skirt });
  });
}

/** Half the depth of the stretch of air that a propeller or a rotor pushes, cells. */
const DISC_HALF = 1.25;

/**
 * How many cells' worth of push each disc has: next to the body and inside it there is none, and how many
 * layers of cells a disc covers depends on how it lies between them. The same rules as in flow3d's geometry.
 */
export function discShares(discs: Model['turning'], solid: Solid, box: Box, turn: number[]): number[] {
  const { cell, pivot, nx, ny, nz } = box;
  /** from cells of the tunnel to metres in the model's axes */
  const own = (x: number, y: number, z: number): [number, number, number] => {
    const [dx, dy, dz] = [(x - pivot[0]) * cell, (y - pivot[1]) * cell, (z - pivot[2]) * cell];
    return [0, 3, 6].map((c) => dx * turn[c] + dy * turn[c + 1] + dz * turn[c + 2]) as [number, number, number];
  };
  const low = solid.origin;
  const high = low.map((v, a) => v + solid.size[a] * solid.step);
  /** from a point to the body, cells; round the body there are always a few cells for which it is known */
  const far = ([x, y, z]: [number, number, number]) => (x > low[0] && y > low[1] && z > low[2] && x < high[0] && y < high[1] && z < high[2] ? distanceIn(solid, x, y, z) / cell : 2);
  /** whether neither this cell nor one next to it is in the body */
  const free = (i: number, j: number, k: number): boolean => {
    if (far(own(i, j, k)) >= 2) return true;
    for (let z = -1; z <= 1; z++) for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) if (Math.abs(x) + Math.abs(y) + Math.abs(z) < 3 && far(own(i + x, j + y, k + z)) < -1e-3) return false;
    return true;
  };
  const taken = new Set<number>();
  return discs.map((d) => {
    const c = [0, 1, 2].map((a) => pivot[a] + (d.at[0] * turn[a] + d.at[1] * turn[3 + a] + d.at[2] * turn[6 + a]) / cell);
    const r = d.radius / cell + 2;
    const from = c.map((v) => Math.max(0, Math.floor(v - r)));
    const to = [nx, ny, nz].map((n, a) => Math.min(n, Math.ceil(c[a] + r)));
    let sum = 0;
    for (let k = from[2]; k < to[2]; k++)
      for (let j = from[1]; j < to[1]; j++)
        for (let i = from[0]; i < to[0]; i++) {
          const p = own(i + 0.5, j + 0.5, k + 0.5).map((v, a) => (v - d.at[a]) / cell);
          const [off, a, b] = d.kind === 'propeller' ? p : [p[1], p[0], p[2]];
          const share = Math.abs(off) < DISC_HALF ? discShare(Math.hypot(a, b) / (d.radius / cell)) : 0;
          const id = (k * ny + j) * nx + i;
          if (share === 0 || taken.has(id) || !free(i + 0.5, j + 0.5, k + 0.5)) continue;
          taken.add(id);
          sum += share;
        }
    return sum;
  });
}

/** From the model's axes to the tunnel's, column by column. Angles in degrees. */
export function turnOf(axis: 'pitch' | 'yaw' | undefined, angle: number): number[] {
  const a = (axis === 'yaw' ? angle : -angle) * RAD;
  const c = Math.cos(a);
  const s = Math.sin(a);
  if (axis === 'yaw') return [c, 0, -s, 0, 1, 0, s, 0, c];
  return [c, s, 0, -s, c, 0, 0, 0, 1];
}

/** The tunnel in three dimensions: a box of air with a model in it. */
export class SolidTunnel {
  readonly flow: Flow3D;
  readonly meter: Meter;
  /** the same for what goes round the tips of a wing */
  private readonly trail: Meter | null;
  readonly now: { speed: number; angle: number; spin: number; thick: number; engine: number; floor: number };
  readonly turning: Model['turning'];
  /** what the coefficients are based on, m2 */
  readonly area: number;
  grid: OnGrid;
  travel = 0;
  /** how much faster than the wind the scale of the pictures has to reach: more than 1 when rotors blow harder */
  gust = 1;
  /** metres of road gone by, and how far the ball has turned, radians */
  road = 0;
  turned = 0;
  private readonly field: Tex;
  private readonly asked = new Map<number, { at: number; wind: number }>();
  private wanted = '';
  private placed = '';
  private shares: { angle: number; of: Map<Model['turning'][number], number> } | null = null;
  /** the step at which something last changed */
  private stirred = 0;

  constructor(
    private readonly gl: GL,
    readonly shape: SolidShape,
    readonly model: Model,
    readonly box: Box,
    private readonly solid: Solid,
    start: Settings,
  ) {
    this.flow = new Flow3D(gl, box.nx, box.ny, box.nz);
    const [sx, sy, sz] = solid.size;
    this.field = makeTexture(gl, sx, sy, { format: gl.R16F, linear: true, depth: sz });
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, 0, sx, sy, sz, gl.RED, gl.FLOAT, solid.data);
    this.area = shape.area ?? solid.frontal;
    // wheels too small for the grid to tell a rim from a hub are left standing
    this.turning = model.turning
      .filter((d) => d.kind !== 'wheel' || d.radius > 2 * box.cell)
      .sort((a, b) => b.radius - a.radius)
      .slice(0, MAX_SPINNERS);
    this.meter = new Meter({ settle: shape.settle, window: shape.window, count: 4 });
    this.trail = shape.wake === undefined ? null : new Meter({ settle: shape.settle, window: shape.window, count: 1 });
    this.now = { speed: start.speed, angle: start.angle, spin: start.spin, thick: start.thick, engine: start.engine, floor: start.ground ? 1 : 0 };
    this.grid = this.conditions();
    this.flow.reset(this.grid.wind);
    this.place();
  }

  private conditions(): OnGrid {
    const { speed, thick } = this.now;
    const s = this.shape;
    return onGrid({ speed, fastest: s.speed.max, cell: this.box.cell, top: TOP_SPEED_3D, thinnest: THINNEST_3D, thick, length: s.length, round: s.round });
  }

  get turn(): number[] {
    return turnOf(this.shape.angle?.axis, this.now.angle);
  }

  /** How many cells' worth of push a disc has at the angle the model is at. */
  private shareOf(d: Model['turning'][number]): number {
    const { angle } = this.now;
    if (this.shares?.angle !== angle) {
      const discs = this.turning.filter((t) => t.kind !== 'wheel');
      const sums = discShares(discs, this.solid, this.box, this.turn);
      this.shares = { angle, of: new Map(discs.map((t, i) => [t, sums[i]])) };
    }
    return this.shares.of.get(d) ?? 0;
  }

  private spinners(): Spinner3D[] {
    const { cell } = this.box;
    const { wind } = this.grid;
    const { engine } = this.shape;
    this.gust = 1;
    const cells = (v: readonly number[]) => v.map((k) => k / cell) as [number, number, number];
    return this.turning.flatMap((d): Spinner3D[] => {
      const radius = d.radius / cell;
      if (d.kind === 'wheel') {
        const value = this.shape.spin ? (-this.now.spin * wind) / radius : (this.now.floor * wind) / radius;
        return [{ kind: 'wheel', at: cells(d.at), radius, half: d.half / cell, value }];
      }
      if (!engine || this.now.engine < 0.005) return [];
      const thrust = d.kind === 'propeller' ? propellerThrust(engine.each * this.now.engine, d.radius, this.now.speed) : engine.each * this.now.engine;
      const { speed } = this.now;
      const jet = Math.sqrt(speed * speed + (2 * thrust) / (AIR.density * Math.PI * d.radius * d.radius));
      this.gust = Math.max(this.gust, jet / speed / 1.9);
      return [{ kind: d.kind, at: cells(d.at), radius, half: DISC_HALF, value: Math.min(0.02, discPush(thrust, speed, wind, cell, this.shareOf(d))) }];
    });
  }

  /** Lay the model on the grid again, if anything about it has changed. */
  private place(): void {
    const spinners = this.spinners();
    const key = JSON.stringify([this.now.angle, spinners.map((s) => s.value.toFixed(6))]);
    if (key === this.placed) return;
    this.placed = key;
    const { cell, pivot } = this.box;
    const { origin, size, step } = this.solid;
    this.flow.place({
      distance: this.field,
      corner: origin.map((v) => v / cell) as [number, number, number],
      sides: size.map((v) => (v * step) / cell) as [number, number, number],
      scale: 1 / cell,
      pivot,
      turn: this.turn,
      spinners,
      tail: this.model.tail?.map(({ at, across }) => ({ at: at.map((v) => v / cell) as [number, number, number], across })),
      floored: this.shape.floor !== undefined,
      split: this.shape.split === undefined ? undefined : pivot[0] + this.shape.split / cell,
    });
  }

  private change(at: number): void {
    this.meter.change(at);
    this.trail?.change(at);
    this.stirred = this.flow.steps;
  }

  advance(steps: number, dt: number, want: Settings): void {
    const { now } = this;
    const at = this.travelled;
    const floor = want.ground ? 1 : 0;
    const wanted = [want.speed, want.angle, want.spin, want.thick, want.engine, floor].join();
    if (this.wanted && wanted !== this.wanted) this.change(at);
    this.wanted = wanted;
    now.speed = follow(now.speed, want.speed, dt, 0.8);
    now.thick = follow(now.thick, want.thick, dt, 0.8, 1e-3);
    now.spin = follow(now.spin, want.spin, dt, 1.2, 1e-3);
    now.engine = follow(now.engine, want.engine, dt, 1.2, 1e-3);
    now.floor = follow(now.floor, floor, dt, 1.2, 1e-3);
    now.angle = creep(now.angle, want.angle, 14 * dt);
    if (now.speed !== want.speed || now.thick !== want.thick || now.spin !== want.spin || now.engine !== want.engine || now.floor !== floor || now.angle !== want.angle) this.change(at);
    this.grid = this.conditions();
    const { wind, thickness, real, bears, step } = this.grid;
    this.place();
    const calm = hush(Math.sqrt(3) * Math.max(2 * this.box.ny, this.box.nz), this.flow.steps - this.stirred);
    this.flow.advance(steps, { wind, thickness, skin: { real, span: this.shape.round / this.box.cell, bears }, ground: now.floor, calm });
    this.flow.refresh();
    this.travel += steps * wind;
    this.road += now.floor * now.speed * steps * step;
    this.turned += (-now.spin * wind * steps) / ((this.turning[0]?.radius ?? 1) / this.box.cell);

    this.asked.set(this.flow.steps, { at: this.travelled, wind });
    if (this.trail) {
      this.flow.askAcross(this.box.pivot[0] + this.shape.wake! / this.box.cell);
      this.flow.acrossed((sum, stepAt) => {
        const how = this.asked.get(stepAt);
        // what the air in the cut has been given to turn is what the wing has paid for it, as drag
        if (how) this.trail!.add(how.at, [(sum * this.box.cell ** 2) / (how.wind * how.wind * this.area)]);
      });
    }
    this.flow.askForce();
    this.flow.forces((x, y, z, second, stepAt) => {
      const how = this.asked.get(stepAt);
      if (!how) return;
      for (const k of this.asked.keys()) if (k <= stepAt) this.asked.delete(k);
      const q = (0.5 * how.wind * how.wind * this.area) / this.box.cell ** 2;
      this.meter.add(how.at, [x / q, y / q, z / q, second / q]);
    });
  }

  /** How far the wind has come, in lengths of the shape. */
  get travelled(): number {
    return (this.travel * this.box.cell) / this.shape.length;
  }

  /** A reading as it would be in the open, with room on all sides. */
  private open(v: number[]): Reading {
    const { cell, ny, nz } = this.box;
    const across = ny * nz * cell * cell;
    const { cd, cl } = inOpenAir(v[0], v[1], { blocked: this.area / across, chord: 0, filled: (0.96 * this.solid.volume) / across ** 1.5 });
    const k = v[0] !== 0 ? cd / v[0] : 1;
    return { drag: cd, lift: cl, side: v[2] * k, second: v[3] * k };
  }

  reading(): Reading | null {
    const v = this.meter.mean();
    if (!v) return null;
    const r = this.open(v);
    const swirl = this.trail?.mean()?.[0];
    return swirl === undefined ? r : { ...r, swirl: swirl * (v[0] !== 0 ? r.drag / v[0] : 1) };
  }

  history(lengths: number): { at: number; drag: number; lift: number }[] {
    const { samples } = this.meter;
    const last = samples[samples.length - 1]?.at ?? 0;
    const mean = this.meter.mean();
    if (!mean) return [];
    const open = this.open(mean);
    const k = mean[0] ? open.drag / mean[0] : 1;
    return samples.filter((s) => s.at >= last - lengths).map((s) => ({ at: s.at, drag: s.values[0] * k, lift: s.values[1] * k }));
  }

  reset(): void {
    this.flow.reset(this.grid.wind);
    this.meter.reset();
    this.trail?.reset();
    this.asked.clear();
    this.travel = this.stirred = 0;
  }

  dispose(): void {
    this.flow.dispose();
    this.gl.deleteTexture(this.field.tex);
  }
}
