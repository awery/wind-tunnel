import { Flow2D, hush, THINNEST_2D, TOP_SPEED } from '../flow/flow2d';
import { type GL, makeTexture, type Tex } from '../flow/gl';
import { inOpenAir, type OnGrid, onGrid } from '../physics';
import type { Flat } from '../shapes/catalogue';
import { areaOf, distanceField, extentOf, radiusOf } from '../shapes/outline';
import { Dye } from './dye';
import { Meter } from './meter';
import { creep, follow, type Reading, type Settings, type SmokeStyle } from './settings';

const RAD = Math.PI / 180;
/** Length of the tunnel over its height. Shorter, and the way in and out would press on the shape. */
export const ASPECT = 1.9;
/** Samples of the outline across the square it lies in. */
const FIELD = 448;

export interface Smoke {
  style: SmokeStyle;
  /** how many lines */
  lines: number;
  /** where the middle one is, as a share of the height; in 3D from one side to the other */
  place: number;
}

/** The flat tunnel: a thin slice of air, seen from the side. */
export class FlatTunnel {
  readonly flow: Flow2D;
  readonly dye: Dye;
  readonly meter: Meter;
  /** cells per metre */
  readonly scale: number;
  /** where the shape's own zero is, cells */
  readonly pivot: [number, number];
  /** as things stand, on their way to what was asked for; the angle in degrees, nose up */
  readonly now: { speed: number; angle: number; spin: number; thick: number };
  grid: OnGrid;
  /** how far the shape has turned by itself, radians, anticlockwise */
  turned = 0;
  /** how far the wind has come, cells */
  travel = 0;
  private readonly field: Tex;
  private readonly reach: number;
  private readonly radius: number;
  private readonly area: number;
  private readonly asked = new Map<number, { at: number; wind: number }>();
  private wanted = '';
  private style: SmokeStyle = 'lines';
  /** the step at which something last changed */
  private stirred = 0;
  /** how far the wind had come then, lengths */
  private touched = 0;
  /** whether the shape was moving when it was last placed */
  private moving = true;

  constructor(
    private readonly gl: GL,
    readonly shape: Flat,
    ny: number,
    start: Settings,
  ) {
    const nx = Math.round((ny * ASPECT) / 8) * 8;
    this.flow = new Flow2D(gl, nx, ny);
    this.dye = new Dye(gl, nx, ny);
    this.scale = ny / shape.tunnel;
    this.radius = radiusOf(shape.loops);
    this.reach = this.radius * 1.12;
    this.area = shape.loops.reduce((a, l) => a + Math.abs(areaOf(l)), 0);
    const box = extentOf(shape.loops);
    // the wake needs more room than the air in front
    this.pivot = [nx * 0.3 - ((box.x0 + box.x1) / 2) * this.scale, ny / 2 - ((box.y0 + box.y1) / 2) * this.scale];
    this.field = makeTexture(gl, FIELD, FIELD, { format: gl.R16F, linear: true });
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, FIELD, FIELD, gl.RED, gl.FLOAT, distanceField(shape.loops, this.reach, FIELD));
    this.meter = new Meter({ settle: shape.settle, window: shape.window, count: 4 });
    this.now = { speed: start.speed, angle: start.angle, spin: start.spin, thick: start.thick };
    this.grid = this.conditions();
    this.flow.reset(this.grid.wind);
    this.place(0);
  }

  private conditions(): OnGrid {
    const { speed, thick, spin } = this.now;
    const s = this.shape;
    // a surface that turns throws the air round faster than the wind: the grid has to leave room for that
    const top = Math.min(TOP_SPEED, 0.22 / (2 + Math.abs(spin)));
    return onGrid({ speed, fastest: s.speed.max, cell: 1 / this.scale, top, thinnest: THINNEST_2D, thick, length: s.length, round: s.round });
  }

  /** The angle the shape stands at, radians, anticlockwise. */
  get angle(): number {
    return this.turned - this.now.angle * RAD;
  }

  /** Radians per step that the surface turns by itself. */
  private get rate(): number {
    return this.now.spin === 0 ? 0 : (-this.now.spin * this.grid.wind) / (this.radius * this.scale);
  }

  /**
   * Behind a post the air is balanced on a knife's edge: left alone it may take ages to begin to sway.
   * For a moment after each change the surface turns a little, as if the shape had been touched.
   */
  private get nudge(): number {
    return this.shape.spin && this.shape.settle > 8 && this.now.spin === 0 && this.travelled < this.touched + 3 ? (0.4 * this.grid.wind) / (this.radius * this.scale) : 0;
  }

  /** Length of the shape along the wind, m, where that is not what the coefficients are based on. */
  private get along(): number {
    return Math.max(this.shape.length, this.shape.round);
  }

  private place(extra: number): void {
    this.flow.place({
      distance: this.field,
      reach: this.reach * this.scale,
      pivot: this.pivot,
      angle: this.angle,
      spin: this.rate + extra,
      split: this.shape.split === undefined ? undefined : this.pivot[0] + this.shape.split * this.scale,
    });
  }

  private change(at: number): void {
    this.meter.change(at);
    this.stirred = this.flow.steps;
    this.touched = at;
  }

  /** Let `steps` steps go by, `dt` seconds on the clock. */
  advance(steps: number, dt: number, want: Settings, smoke: Smoke, hand: { x: number; y: number } | null): void {
    const { now, shape } = this;
    const at = this.travelled;
    const wanted = [want.speed, want.angle, want.spin, want.thick].join();
    if (this.wanted && wanted !== this.wanted) this.change(at);
    this.wanted = wanted;
    now.speed = follow(now.speed, want.speed, dt, 0.8);
    now.thick = follow(now.thick, want.thick, dt, 0.8, 1e-3);
    now.spin = follow(now.spin, want.spin, dt, 1.2, 1e-3);
    if (now.spin === 0 && this.turned !== 0) {
      // back to where it stood, the shortest way
      const part = Math.PI * 2;
      this.turned -= Math.round(this.turned / part) * part;
    }
    if (now.speed !== want.speed || now.thick !== want.thick || now.spin !== want.spin || now.angle !== want.angle || (now.spin === 0 && this.turned !== 0)) this.change(at);
    this.grid = this.conditions();
    const { stall } = shape;
    this.meter.o.window = stall && Math.abs(want.angle) > stall.angle ? stall.window : shape.window;

    const air = { wind: this.grid.wind, thickness: this.grid.thickness, slip: this.grid.slip, span: this.along * this.scale };
    // slowly enough that the surface does not sweep the air along faster than the wind
    const most = Math.min(0.03, 0.35 * this.grid.wind) / (this.radius * this.scale);
    let left = steps;
    while (left > 0) {
      const back = now.spin === 0 && this.turned !== 0;
      const { nudge } = this;
      const moves = now.angle !== want.angle || now.spin !== 0 || back || nudge !== 0;
      const n = moves ? Math.min(left, 5) : left;
      const before = this.angle;
      now.angle = creep(now.angle, want.angle, (most * n) / RAD);
      if (back) this.turned = creep(this.turned, 0, most * n);
      const swing = (this.angle - before) / n;
      if (now.spin !== 0) this.turned += this.rate * n;
      if (moves || this.moving) this.place(swing + nudge);
      this.moving = moves;
      const calm = hush(2 * Math.sqrt(3) * this.flow.ny, this.flow.steps - this.stirred);
      this.flow.advance(n, { ...air, calm });
      this.travel += n * this.grid.wind;
      left -= n;
    }
    // smoke in two colours fills everything: it would take long to blow away
    if ((this.style === 'halves') !== (smoke.style === 'halves')) this.dye.clear();
    this.style = smoke.style;
    this.dye.carry(this.flow, steps, this.travel, smoke.style, smoke.lines, smoke.place, hand);

    this.asked.set(this.flow.steps, { at: this.travelled, wind: this.grid.wind });
    this.flow.askForce();
    this.flow.forces((x, y, second, step) => {
      const how = this.asked.get(step);
      if (!how) return;
      for (const k of this.asked.keys()) if (k <= step) this.asked.delete(k);
      const q = 0.5 * how.wind * how.wind * shape.length * this.scale;
      this.meter.add(how.at, [x / q, y / q, 0, second / q]);
    });
  }

  /** How far the wind has come, in lengths of the shape. */
  get travelled(): number {
    return this.travel / (this.shape.length * this.scale);
  }

  /** Height of the shape as the wind sees it, m. */
  get seen(): number {
    const e = extentOf(this.shape.loops, this.angle);
    return e.y1 - e.y0;
  }

  /** A reading as it would be in the open, without the walls of the tunnel. */
  private open(v: number[]): Reading {
    const { shape } = this;
    const h = shape.tunnel;
    const { seen } = this;
    const wing = shape.round >= shape.length && this.now.spin === 0;
    const { cd, cl } = inOpenAir((v[0] * shape.length) / seen, v[1], { blocked: seen / h, chord: wing ? this.along / h : 0, filled: (0.74 * this.area) / (h * h) });
    const drag = (cd * seen) / shape.length;
    return { drag, lift: cl, side: 0, second: v[0] !== 0 ? v[3] * (drag / v[0]) : 0 };
  }

  reading(): Reading | null {
    const v = this.meter.mean();
    return v && this.open(v);
  }

  /** The last moments, for the chart: how far the wind had come, and the reading then. */
  history(lengths: number): { at: number; drag: number; lift: number }[] {
    const { samples } = this.meter;
    const last = samples[samples.length - 1]?.at ?? 0;
    const mean = this.meter.mean();
    if (!mean) return [];
    const open = this.open(mean);
    const [kd, kl] = [mean[0] ? open.drag / mean[0] : 1, mean[1] ? open.lift / mean[1] : 1];
    return samples.filter((s) => s.at >= last - lengths).map((s) => ({ at: s.at, drag: s.values[0] * kd, lift: s.values[1] * kl }));
  }

  reset(): void {
    this.flow.reset(this.grid.wind);
    this.dye.clear();
    this.meter.reset();
    this.asked.clear();
    this.travel = this.stirred = this.touched = 0;
  }

  dispose(): void {
    this.flow.dispose();
    this.dye.dispose();
    this.gl.deleteTexture(this.field.tex);
  }
}
