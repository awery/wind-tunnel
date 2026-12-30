/** Runs the simulation on cases with known answers. Driven by tools/validate.mjs. */
import { CylinderGeometry } from 'three';
import { Flow2D } from '../../src/flow/flow2d';
import { Flow3D } from '../../src/flow/flow3d';
import { type GL, makeTexture, type Tex } from '../../src/flow/gl';
import { type Flat, shapeById, type Solid as SolidShape } from '../../src/shapes/catalogue';
import { distanceField, ellipse, type Loop } from '../../src/shapes/outline';
import { solidify } from '../../src/shapes/solid';
import { FlatTunnel } from '../../src/tunnel/flat';
import type { Settings } from '../../src/tunnel/settings';
import { boxFor, solidifyAside, SolidTunnel } from '../../src/tunnel/solid';
import { atFirst } from '../../src/ui/guide';

const canvas = document.createElement('canvas');
const gl = canvas.getContext('webgl2', { powerPreference: 'high-performance' }) as GL;
// what every use of 32-bit pictures as a target needs
gl.getExtension('EXT_color_buffer_float');
gl.getExtension('OES_texture_float_linear');

/** Without spin or turn: where the body stands as it is. */
const STILL = { turn: [1, 0, 0, 0, 1, 0, 0, 0, 1], spinners: [] };

/** The distances to a body, or to nothing at all, as a picture in space. */
function volume(size: [number, number, number], data: Float32Array): Tex {
  const tex = makeTexture(gl, size[0], size[1], { format: gl.R16F, linear: true, depth: size[2] });
  gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, 0, ...size, gl.RED, gl.FLOAT, data);
  return tex;
}

interface Case {
  /** thickness of the post, cells */
  d: number;
  reynolds: number;
  nx: number;
  ny: number;
  /** thicknesses of wind to let go by, and then to measure over */
  settle: number;
  measure: number;
}

const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

/** A round post, straight on the grid, without the corrections of the app. */
function post({ d, reynolds, nx, ny, settle, measure }: Case, kick = true) {
  const wind = 0.1;
  const flow = new Flow2D(gl, nx, ny);
  const loops: Loop[] = [ellipse(0.5, 0.5, 0, 0, 160)];
  const reach = 0.575;
  const size = 384;
  const tex = makeTexture(gl, size, size, { format: gl.R16F, linear: true });
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, size, size, gl.RED, gl.FLOAT, distanceField(loops, reach, size));
  const body = { distance: tex, reach: reach * d, pivot: [nx * 0.3, ny / 2] as [number, number], angle: 0, spin: 0 };
  const air = { wind, thickness: (wind * d) / reynolds, slip: 0 };
  const q = 0.5 * wind * wind * d;
  const unit = d / wind;
  // a short twist, so that swirls do not have to wait for rounding errors
  flow.place({ ...body, spin: kick ? (0.6 * wind) / d : 0 });
  flow.advance(Math.round(unit * 3), air);
  flow.place(body);
  flow.advance(Math.round(unit * settle), air);
  const every = Math.max(1, Math.round(unit / 8));
  const n = Math.round((unit * measure) / every);
  const forces = Array.from({ length: n }, () => {
    flow.advance(every, air);
    return flow.forceNow().map((v) => v / q);
  });
  flow.dispose();
  gl.deleteTexture(tex.tex);
  const lift = forces.map((f) => f[1]);
  const middle = mean(lift);
  // swirls: how often the lift crosses its mean going up
  const ups = lift.flatMap((v, i) => (i > 0 && lift[i - 1] < middle && v >= middle ? [i - (v - middle) / (v - lift[i - 1])] : []));
  const beat = ups.length > 1 ? ((ups.length - 1) / (ups[ups.length - 1] - ups[0])) * (unit / every) : 0;
  return { drag: mean(forces.map((f) => f[0])), beat };
}

/** The same post as a thin slice of the tunnel in three dimensions. */
function slice({ d, reynolds, nx, ny, settle, measure }: Case) {
  const wind = 0.1;
  const deep = 4;
  const solid = solidify(new Float32Array(new CylinderGeometry(0.5, 0.5, 3, 96).rotateX(Math.PI / 2).toNonIndexed().getAttribute('position').array), 1 / d);
  const flow = new Flow3D(gl, nx, ny, deep);
  const tex = volume(solid.size, solid.data);
  flow.place({
    ...STILL,
    distance: tex,
    corner: solid.origin.map((v) => v * d) as [number, number, number],
    sides: solid.size.map((v) => v * solid.step * d) as [number, number, number],
    scale: d,
    pivot: [nx * 0.3, ny / 2, deep / 2],
    floored: false,
  });
  const air = { wind, thickness: (wind * d) / reynolds, ground: 0 };
  const unit = d / wind;
  flow.advance(Math.round(unit * settle), air);
  const every = Math.max(1, Math.round(unit / 5));
  const drag = Array.from({ length: Math.round((unit * measure) / every) }, () => {
    flow.advance(every, air);
    return flow.forceNow()[0] / (0.5 * wind * wind * d * deep);
  });
  flow.dispose();
  gl.deleteTexture(tex.tex);
  return mean(drag);
}

/** Lets the graphics card finish, and the browser take its turn: only then do forces come back. */
async function breathe(px: Float32Array): Promise<void> {
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, px);
  await new Promise<void>((done) => {
    const c = new MessageChannel();
    c.port1.onmessage = () => done();
    c.port2.postMessage(0);
  });
}

const api = {
  /** Drag and beat of a post at a Reynolds number at which the air stays in one plane. */
  post: (reynolds: number) => post({ d: 24, reynolds, nx: 720, ny: 480, settle: 30, measure: 40 }),

  /** The drag of a post in the flat tunnel, and in a slice of the other one. */
  slice(reynolds: number) {
    const same = { d: 12, reynolds, nx: 240, ny: 120, settle: 25, measure: 5 };
    return { flat: post(same, false).drag, solid: slice(same) };
  },

  /**
   * All the air blows, and the floor under it stands still from one moment to the next. How the slow layer grows is
   * known exactly (Rayleigh): the speed at a quarter, a half and the whole of its thickness, and half as high again.
   */
  floor() {
    const [wind, thickness, steps, x] = [0.1, 0.02, 1000, 130];
    const flow = new Flow3D(gl, 160, 160, 4);
    // nothing stands in the tunnel
    const tex = volume([2, 2, 2], new Float32Array(8).fill(9));
    flow.place({ ...STILL, distance: tex, corner: [0, 0, 0], sides: [1, 1, 1], scale: 1, pivot: [30, 16, 2], floored: true });
    flow.reset(wind);
    // not so long that the air which came in later gets as far as `x`
    flow.advance(steps, { wind, thickness, ground: 0 });
    const u = Array.from({ length: 24 }, (_, y) => flow.row(y, 2)[x * 4] / wind);
    flow.dispose();
    gl.deleteTexture(tex.tex);
    const unit = 2 * Math.sqrt(thickness * steps);
    return [0.25, 0.5, 1, 1.5].map((times) => {
      const y = times * unit - 0.5;
      const i = Math.floor(y);
      return u[i] + (u[i + 1] - u[i]) * (y - i);
    });
  },

  /**
   * A shape from the catalogue, driven as the app drives it, until its numbers have settled or `patience` seconds have gone by.
   * In the full tunnel it can be moved up by `nudge` cells.
   */
  async drive(id: string, change: Partial<Settings> = {}, budget = 0, nudge = 0, patience = 90) {
    const shape = shapeById(id) as SolidShape | Flat;
    const want: Settings = { ...atFirst(shape), ...change };
    let tunnel: FlatTunnel | SolidTunnel;
    if (shape.kind === 'solid') {
      const model = await shape.load();
      const box = boxFor(shape, model, budget || 240_000);
      box.pivot[1] += nudge;
      tunnel = new SolidTunnel(gl, shape, model, box, await solidifyAside(model.triangles, box.cell, shape.skirt), want);
    } else tunnel = new FlatTunnel(gl, shape, budget || 360, want);
    const start = performance.now();
    const px = new Float32Array(4);
    // once settled, half as long again
    let end = Infinity;
    while (tunnel.travelled < end && performance.now() - start < patience * 1000) {
      if (tunnel instanceof SolidTunnel) tunnel.advance(10, 0.05, want);
      else tunnel.advance(20, 0.05, want, { style: 'lines', lines: 20, place: 0.5 }, null);
      await breathe(px);
      if (end === Infinity && tunnel.meter.settled >= 1) end = tunnel.travelled + tunnel.meter.o.window / 2;
    }
    const r = tunnel.reading()!;
    const { grid, meter } = tunnel;
    const area = tunnel instanceof SolidTunnel ? tunnel.area : shape.length;
    const known = shape.known({ angle: want.angle, spin: want.spin, thick: want.thick > 0, reynolds: grid.reynolds });
    // how much drag and lift swing about their means
    const late = meter.samples.filter((v) => v.at > tunnel.travelled - meter.o.window);
    const [dragSwing, liftSwing] = [0, 1].map((k) => {
      const m = mean(late.map((v) => v.values[k]));
      return Math.sqrt(mean(late.map((v) => (v.values[k] - m) ** 2)));
    });
    const out = {
      ...r, spread: 'swirl' in r && r.swirl !== undefined ? r.swirl / r.lift ** 2 : 0, dragSwing, liftSwing, area, settled: meter.settled, reynolds: grid.reynolds, beat: meter.beat(1), seconds: (performance.now() - start) / 1000,
      known: { drag: known.drag && [known.drag.low, known.drag.high], lift: known.lift && [known.lift.low, known.lift.high] },
    };
    tunnel.dispose();
    return out;
  },

  /** How much the lift changes as the shape is moved about between the cells: from the least to the most, as a share of the mean. */
  async moved(id: string, change: Partial<Settings> = {}) {
    const lift: number[] = [];
    let settled = 1;
    for (const nudge of [0, 0.25, 0.5, 0.75]) {
      const r = await api.drive(id, change, 0, nudge);
      lift.push(r.lift);
      settled = Math.min(settled, r.settled);
    }
    return { apart: (Math.max(...lift) - Math.min(...lift)) / mean(lift), settled };
  },
};
(window as unknown as { api: typeof api }).api = api;
