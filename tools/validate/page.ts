/** Runs the simulation on cases with known answers. Driven by tools/validate.mjs. */
import { Flow2D } from '../../src/flow/flow2d';
import { Flow3D } from '../../src/flow/flow3d';
import { solidify } from '../../src/shapes/solid';
import { BoxGeometry, type BufferGeometry, CylinderGeometry, SphereGeometry } from 'three';
import { abilities, type GL, makeTexture, type Tex } from '../../src/flow/gl';
import { shapeById, type Solid as SolidShape, type Flat, SOLIDS, FLATS } from '../../src/shapes/catalogue';
import { boxFor, SolidTunnel, solidifyAside } from '../../src/tunnel/solid';
import { FlatTunnel } from '../../src/tunnel/flat';
import type { Settings } from '../../src/tunnel/settings';
import { distanceField, ellipse, type Loop, naca, radiusOf, rectangle } from '../../src/shapes/outline';

const canvas = document.createElement('canvas');
const gl = canvas.getContext('webgl2', { powerPreference: 'high-performance' }) as GL;
export const able = abilities(gl);

function field(loops: Loop[], size = 384): { tex: Tex; reach: number } {
  const reach = radiusOf(loops) * 1.15;
  const tex = makeTexture(gl, size, size, { format: gl.R16F, linear: true });
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, size, size, gl.RED, gl.FLOAT, distanceField(loops, reach, size));
  return { tex, reach };
}

interface Case {
  loops: Loop[];
  /** cells per metre */
  scale: number;
  /** cells the coefficients and the Reynolds number are based on */
  length: number;
  reynolds: number;
  nx: number;
  ny: number;
  wind?: number;
  angle?: number;
  spin?: number;
  slip?: number;
  at?: [number, number];
  /** lengths of travel to let go by, and then to measure over */
  kick?: number;
  settle: number;
  measure: number;
  full?: boolean;
}

function run(o: Case) {
  const wind = o.wind ?? 0.1;
  const flow = new Flow2D(gl, o.nx, o.ny, o.full);
  const { tex, reach } = field(o.loops);
  const body = { distance: tex, reach: reach * o.scale, pivot: o.at ?? ([o.nx * 0.3, o.ny / 2] as [number, number]), angle: o.angle ?? 0, spin: o.spin ?? 0 };
  const air = { wind, thickness: (wind * o.length) / o.reynolds, slip: o.slip ?? 0 };
  const q = 0.5 * wind * wind * o.length;
  const unit = o.length / wind;
  // a short twist, so that swirls do not have to wait for rounding errors
  flow.place({ ...body, spin: body.spin + (o.kick ?? 1) * ((0.6 * wind) / o.length) });
  flow.advance(Math.round(unit * 3), air);
  flow.place(body);
  flow.advance(Math.round(unit * o.settle), air);
  const every = Math.max(1, Math.round(unit / 8));
  const drag: number[] = [];
  const lift: number[] = [];
  const n = Math.round((unit * o.measure) / every);
  const t0 = performance.now();
  for (let i = 0; i < n; i++) {
    flow.advance(every, air);
    const [x, y] = flow.forceNow();
    drag.push(x / q);
    lift.push(y / q);
  }
  const ms = (performance.now() - t0) / (n * every);
  flow.dispose();
  gl.deleteTexture(tex.tex);
  const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
  const cd = mean(drag);
  const cl = mean(lift);
  // swirls: count how often the lift crosses its mean going up
  const ups: number[] = [];
  for (let i = 1; i < n; i++) if (lift[i - 1] < cl && lift[i] >= cl) ups.push(i - (lift[i] - cl) / (lift[i] - lift[i - 1]));
  const strouhal = ups.length > 1 ? ((ups.length - 1) / (ups[ups.length - 1] - ups[0])) * (unit / every) : 0;
  return { cd: +cd.toFixed(4), cl: +cl.toFixed(4), swing: +((Math.max(...lift) - Math.min(...lift)) / 2).toFixed(3), strouhal: +strouhal.toFixed(4), ms: +ms.toFixed(3) };
}

function trianglesOf(g: BufferGeometry): Float32Array {
  const flat = g.toNonIndexed();
  return new Float32Array(flat.getAttribute('position').array);
}

interface Case3 {
  shape: BufferGeometry;
  /** cells per metre, and cells of the reference length and area */
  scale: number;
  length: number;
  area: number;
  reynolds: number;
  size: [number, number, number];
  wind?: number;
  slip?: number;
  ground?: number;
  at?: [number, number, number];
  settle: number;
  measure: number;
  full?: boolean;
}

function run3(o: Case3) {
  const wind = o.wind ?? 0.1;
  const [nx, ny, nz] = o.size;
  const t = performance.now();
  const solid = solidify(trianglesOf(o.shape), 1 / o.scale);
  const solidMs = performance.now() - t;
  const flow = new Flow3D(gl, nx, ny, nz, o.full);
  const [sx, sy, sz] = solid.size;
  const tex = makeTexture(gl, sx, sy, { format: gl.R16F, linear: true, depth: sz });
  gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, 0, sx, sy, sz, gl.RED, gl.FLOAT, solid.data);
  const k = solid.step * o.scale;
  flow.place({
    distance: tex,
    corner: solid.origin.map((v) => v * o.scale) as [number, number, number],
    sides: solid.size.map((v) => v * k) as [number, number, number],
    scale: o.scale,
    pivot: o.at ?? [nx * 0.3, ny / 2, nz / 2],
    turn: [1, 0, 0, 0, 1, 0, 0, 0, 1],
    spinners: [],
    floored: o.ground !== undefined,
  });
  const air = { wind, thickness: (wind * o.length) / o.reynolds, slip: o.slip ?? 0, ground: o.ground ?? 0 };
  const unit = o.length / wind;
  flow.advance(Math.round(unit * o.settle), air);
  const every = Math.max(1, Math.round(unit / 5));
  const n = Math.round((unit * o.measure) / every);
  const sum = [0, 0, 0];
  const t0 = performance.now();
  for (let i = 0; i < n; i++) {
    flow.advance(every, air);
    flow.forceNow().forEach((v, a) => a < 3 && (sum[a] += v / n));
  }
  const ms = (performance.now() - t0) / (n * every);
  const q = 0.5 * wind * wind * o.area;
  flow.dispose();
  gl.deleteTexture(tex.tex);
  return { cd: +(sum[0] / q).toFixed(3), cl: +(sum[1] / q).toFixed(3), side: +(sum[2] / q).toFixed(3), frontal: +solid.frontal.toFixed(4), ms: +ms.toFixed(2), solidMs: Math.round(solidMs) };
}

/** Pictures of slices: the speed along the wind (grey is the wind, red slower or backwards, blue faster), and the pressure below it. */
function picture(t: SolidTunnel, slices: { z?: number; y?: number }[], k = 7): string {
  const { nx, ny, nz } = t.flow;
  const targets = (t.flow as unknown as { lookTargets: { fbo: WebGLFramebuffer }[] }).lookTargets;
  const all: Float32Array[] = [];
  for (let z = 0; z < nz; z++) {
    const out = new Float32Array(nx * ny * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, targets[z].fbo);
    gl.readPixels(0, 0, nx, ny, gl.RGBA, gl.FLOAT, out);
    all.push(out);
  }
  const c = document.createElement('canvas');
  c.width = nx * k;
  c.height = slices.reduce((h, s) => h + 2 * ((s.z !== undefined ? ny : nz) * k + 4), 0);
  const g = c.getContext('2d')!;
  let top = 0;
  const w = t.grid.wind;
  for (const s of slices)
    for (const what of [0, 3]) {
      const rows = s.z !== undefined ? ny : nz;
      for (let j = 0; j < rows; j++)
        for (let x = 0; x < nx; x++) {
          const i = ((s.z !== undefined ? j : s.y!) * nx + x) * 4;
          const d = all[s.z !== undefined ? s.z : j];
          const v = what === 0 ? d[i] / w - 1 : d[i + 3] / 1.5 / (w * w);
          const m = Math.max(-1, Math.min(1, v));
          const still = Math.hypot(d[i], d[i + 1], d[i + 2]) === 0;
          g.fillStyle = still ? '#ffd400' : m > 0 ? `rgb(${128 - 128 * m},${128 - 40 * m},${128 + 127 * m})` : `rgb(${128 - 127 * m},${128 + 90 * m},${128 + 128 * m})`;
          g.fillRect(x * k, top + (rows - 1 - j) * k, k, k);
        }
      top += rows * k + 4;
    }
  return c.toDataURL('image/png');
}

/** Where the air is fastest and where the pressure is highest and lowest, in cells from the model's zero. */
function extremes(t: SolidTunnel) {
  const { nx, ny, nz } = t.flow;
  const targets = (t.flow as unknown as { lookTargets: { fbo: WebGLFramebuffer }[] }).lookTargets;
  const out = new Float32Array(nx * ny * 4);
  const best: Record<string, { v: number; at: number[] }> = { fast: { v: 0, at: [] }, high: { v: -9, at: [] }, low: { v: 9, at: [] } };
  const w = t.grid.wind;
  for (let z = 0; z < nz; z++) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, targets[z].fbo);
    gl.readPixels(0, 0, nx, ny, gl.RGBA, gl.FLOAT, out);
    for (let i = 0; i < nx * ny; i++) {
      const u = Math.hypot(out[i * 4], out[i * 4 + 1], out[i * 4 + 2]) / w;
      const p = out[i * 4 + 3] / 3 / (0.5 * w * w);
      const at = () => [i % nx, Math.floor(i / nx), z, ...[0, 1, 2].map((k) => +(out[i * 4 + k] / w).toFixed(2))];
      if (u > best.fast.v) best.fast = { v: u, at: at() };
      if (p > best.high.v) best.high = { v: p, at: at() };
      if (p < best.low.v) best.low = { v: p, at: at() };
    }
  }
  return { pivot: t.box.pivot.map((v) => +v.toFixed(1)), ...best };
}

const turn = () =>
  new Promise<void>((done) => {
    const c = new MessageChannel();
    c.port1.onmessage = () => done();
    c.port2.postMessage(0);
  });

const post = (d: number): Loop[] => [ellipse(d / 2, d / 2, 0, 0, 160)];

const api = {
  able,
  /** Undisturbed air has to stay undisturbed: the wind speed at the exit after crossing the tunnel. */
  calm(full: boolean) {
    const flow = new Flow2D(gl, 512, 128, full);
    flow.advance(8000, { wind: 0.1, thickness: 0.002, slip: 0 });
    const s = flow.read(400, 64, 1, 1);
    flow.dispose();
    return { density: s[1], u: s[2], v: s[3] };
  },
  post(reynolds: number, d = 24, nx = 720, ny = 480, full = false, wind = 0.1, settle = 30, slip = 0) {
    return run({ loops: post(1), scale: d, length: d, reynolds, nx, ny, full, wind, slip, settle, measure: 40 });
  },
  wing(code: [number, number, number], degrees: number, reynolds: number, slip = 0, chord = 120, nx = 480, ny = 320, wind = 0.1) {
    return run({ loops: [naca(...code)], scale: chord, length: chord, reynolds, nx, ny, wind, slip, angle: (-degrees * Math.PI) / 180, kick: 0, settle: 7, measure: 5 });
  },
  /** Milliseconds per step with a body in the way. Only meaningful when nothing else is running. */
  pace(warmUp = 0): Record<string, number> {
    if (warmUp > 0) {
      const flow = new Flow2D(gl, 960, 540);
      const end = performance.now() + warmUp * 1000;
      while (performance.now() < end) {
        flow.advance(50, { wind: 0.1, thickness: 0.002, slip: 0 });
        flow.read(0, 0, 1, 1);
      }
      flow.dispose();
    }
    const out: Record<string, number> = {};
    const still = { wind: 0.1, thickness: 0.002, slip: 0.7 };
    const px = new Float32Array(4);
    for (const [nx, ny] of [[512, 288], [640, 360], [960, 540]]) {
      const flow = new Flow2D(gl, nx, ny);
      const { tex, reach } = field(post(ny / 8), 64);
      flow.place({ distance: tex, reach, pivot: [nx * 0.3, ny / 2], angle: 0, spin: 0 });
      flow.advance(20, still);
      px.set(flow.read(0, 0, 1, 1));
      const t = performance.now();
      flow.advance(300, still);
      px.set(flow.read(0, 0, 1, 1));
      out[`${nx}x${ny}`] = +((performance.now() - t) / 300).toFixed(3);
      flow.dispose();
    }
    for (const [nx, ny, nz] of [[96, 40, 48], [128, 48, 64], [176, 64, 88]]) {
      const flow = new Flow3D(gl, nx, ny, nz);
      const solid = solidify(trianglesOf(new BoxGeometry(nx / 3, ny / 4, nz / 4)), 1);
      const [sx, sy, sz] = solid.size;
      const tex = makeTexture(gl, sx, sy, { format: gl.R16F, linear: true, depth: sz });
      gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, 0, sx, sy, sz, gl.RED, gl.FLOAT, solid.data);
      flow.place({ distance: tex, corner: solid.origin, sides: solid.size.map((v) => v * solid.step) as [number, number, number], scale: 1, pivot: [nx * 0.4, ny / 2, nz / 2], turn: [1, 0, 0, 0, 1, 0, 0, 0, 1], spinners: [], floored: false });
      const air = { ...still, ground: 0 };
      flow.advance(10, air);
      flow.forceNow();
      const t = performance.now();
      flow.advance(100, air);
      flow.forceNow();
      out[`${nx}x${ny}x${nz}`] = +((performance.now() - t) / 100).toFixed(3);
      flow.dispose();
    }
    return out;
  },
  calm3(ground: number | null) {
    const flow = new Flow3D(gl, 96, 32, 32);
    // an empty tunnel: a body far too small to hold a single cell
    const tex = makeTexture(gl, 2, 2, { format: gl.R16F, linear: true, depth: 2 });
    gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, 0, 2, 2, 2, gl.RED, gl.FLOAT, new Float32Array(8).fill(9));
    flow.place({ distance: tex, corner: [0, 0, 0], sides: [1, 1, 1], scale: 1, pivot: [30, 16, 16], turn: [1, 0, 0, 0, 1, 0, 0, 0, 1], spinners: [], floored: ground !== null });
    flow.advance(2000, { wind: 0.1, thickness: 0.002, slip: 0, ground: ground ?? 0 });
    const r = flow.row(1, 16);
    const at = (x: number) => Array.from(r.slice(x * 4, x * 4 + 4)).map((v) => +v.toFixed(5));
    flow.dispose();
    return { start: at(2), middle: at(48), end: at(90) };
  },
  /** The post of the flat tunnel, as a slice of the other one: both have to agree. */
  slice(reynolds: number, d = 12, nx = 240, ny = 120, settle = 25, measure = 5, square = false) {
    const shape = square ? new BoxGeometry(1, 1, 3) : new CylinderGeometry(0.5, 0.5, 3, 96).rotateX(Math.PI / 2);
    const solid = run3({ shape, scale: d, length: d, area: d * 4, reynolds, size: [nx, ny, 4], settle, measure });
    const flat = run({ loops: square ? [rectangle(1, 1)] : post(1), scale: d, length: d, reynolds, nx, ny, kick: 0, settle, measure });
    return { solid, flat };
  },
  /** Air slowed by a standing floor: the speed at heights where Blasius gives 0.330, 0.630, 0.846 and 0.956 of the wind. */
  floor(thickness = 0.01, x = 60, nx = 160, ny = 48, steps = 6000, show = false) {
    const flow = new Flow3D(gl, nx, ny, 4);
    const tex = makeTexture(gl, 2, 2, { format: gl.R16F, linear: true, depth: 2 });
    gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, 0, 2, 2, 2, gl.RED, gl.FLOAT, new Float32Array(8).fill(9));
    flow.place({ distance: tex, corner: [0, 0, 0], sides: [1, 1, 1], scale: 1, pivot: [30, 16, 2], turn: [1, 0, 0, 0, 1, 0, 0, 0, 1], spinners: [], floored: true });
    flow.advance(steps, { wind: 0.1, thickness, slip: 0, ground: 0 });
    const rows = Array.from({ length: 24 }, (_, y) => flow.row(y, 2));
    const u = rows.map((r) => r[x * 4] / 0.1);
    if (show) {
      const list = (y: number, k: number, by: number) => Array.from({ length: Math.floor(nx / 20) }, (_, i) => +(flow.row(y, 2)[i * 80 + k] * by).toFixed(4));
      return { steps: flow.steps, heights: u.map((v) => +v.toFixed(3)), u0: list(0, 0, 10), u10: list(10, 0, 10), uTop: list(ny - 2, 0, 10), v10: list(10, 1, 10), p: list(20, 3, 200 / 3), pTop: list(ny - 2, 3, 200 / 3) };
    }
    flow.dispose();
    const at = (y: number) => { const k = Math.max(0, y - 0.5); const i = Math.floor(k); return u[i] + (u[i + 1] - u[i]) * (k - i); };
    const unit = Math.sqrt((thickness * x) / 0.1);
    return { unit: +unit.toFixed(2), found: [1, 2, 3, 4].map((e) => +at(e * unit).toFixed(3)), blasius: [0.33, 0.63, 0.846, 0.956] };
  },
  ball(reynolds: number, d = 16, slip = 0, size: [number, number, number] = [112, 64, 64], full = false, settle = 20, measure = 10) {
    return run3({ shape: new SphereGeometry(0.5, 48, 32), scale: d, length: d, area: (Math.PI * d * d) / 4, reynolds, size, slip, full, settle, measure });
  },
  cube(reynolds: number, d = 14, slip = 0, size: [number, number, number] = [112, 64, 64]) {
    return run3({ shape: new BoxGeometry(1, 1, 1), scale: d, length: d, area: d * d, reynolds, size, slip, settle: 20, measure: 15 });
  },
  square(reynolds: number, d = 24, nx = 720, ny = 480) {
    return run({ loops: [rectangle(1, 1)], scale: d, length: d, reynolds, nx, ny, settle: 30, measure: 50 });
  },
  spinning(reynolds: number, ratio: number, d = 24, nx = 720, ny = 480) {
    // anticlockwise spin is negative lift with the wind from the left
    return run({ loops: post(1), scale: d, length: d, reynolds, nx, ny, spin: (-ratio * 0.1) / (d / 2), kick: 0, settle: 30, measure: 20 });
  },
  names: () => ({ flats: FLATS.map((f) => f.id), solids: SOLIDS.map((f) => f.id) }),
  /** A shape from the catalogue, driven as the app drives it, for `lengths` lengths of wind or `patience` seconds. */
  async drive(id: string, change: Partial<Settings> = {}, budget = 260000, other: Partial<SolidShape> = {}, lengths = 0, wheels = true, look = false, patience = 25) {
    const shape = { ...shapeById(id)!, ...other } as SolidShape | Flat;
    const want: Settings = { speed: shape.speed.start, angle: shape.angle?.start ?? 0, spin: 0, thick: 0, ground: true, engine: (shape as SolidShape).engine?.start ?? 0, ...change };
    const t0 = performance.now();
    let tunnel: FlatTunnel | SolidTunnel;
    const about: Record<string, unknown> = {};
    if (shape.kind === 'solid') {
      const model = await shape.load();
      if (!wheels) model.turning = [];
      const box = boxFor(shape, model, budget);
      const solid = await solidifyAside(model.triangles, box.cell, shape.skirt);
      tunnel = new SolidTunnel(gl, shape, model, box, solid, want);
      Object.assign(about, { box: `${box.nx}x${box.ny}x${box.nz}`, cell: +box.cell.toFixed(4), solidMs: Math.round(performance.now() - t0), frontal: +solid.frontal.toFixed(3), triangles: model.triangles.length / 9, wheels: tunnel.turning.length });
    } else tunnel = new FlatTunnel(gl, shape, budget < 1500 ? budget : 360, want);
    const end = lengths || shape.settle + shape.window * 1.5;
    const t1 = performance.now();
    const px = new Float32Array(4);
    while (tunnel.travelled < end) {
      if (tunnel instanceof SolidTunnel) tunnel.advance(10, 0.05, want);
      else tunnel.advance(20, 0.05, want, { style: 'lines', lines: 20, place: 0.5 }, null);
      // wait for the card, and give the browser its turn: only then do forces come back
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, px);
      await turn();
      if (performance.now() - t1 > patience * 1000) break;
    }
    const r = tunnel.reading()!;
    const g = tunnel.grid;
    // how much drag and lift still swing over the last stretch
    const late = tunnel.meter.samples.filter((v) => v.at > tunnel.travelled - shape.window * 0.7).map((v) => v.values);
    const swing = [0, 1].map((k) => {
      const m = late.reduce((a, v) => a + v[k], 0) / late.length;
      return +Math.sqrt(late.reduce((a, v) => a + (v[k] - m) ** 2, 0) / late.length).toFixed(3);
    });
    const known = shape.known({ angle: want.angle, spin: want.spin, thick: want.thick > 0, reynolds: g.reynolds });
    const out = {
      ...about, lengths: +tunnel.travelled.toFixed(1), settled: +tunnel.meter.settled.toFixed(2), ms: +((performance.now() - t1) / tunnel.flow.steps).toFixed(2),
      drag: +r.drag.toFixed(3), lift: +r.lift.toFixed(3), side: +r.side.toFixed(3), second: +r.second.toFixed(3), beat: +tunnel.meter.beat(1).toFixed(3),
      swing, slip: +g.slip.toFixed(2), re: Math.round(g.reynolds), reached: Math.round(g.reached), slow: Math.round(1 / (g.step * 60 * 8)),
      known: [known.drag, known.lift].map((k) => k && [+k.low.toFixed(3), +k.high.toFixed(3)]),
    };
    if ((window as unknown as { trace?: boolean }).trace) {
      // drag and lift every half length
      const every: string[] = [];
      let next = 0;
      for (const v of tunnel.meter.samples)
        if (v.at >= next) {
          every.push(`${v.values[0].toFixed(2)}/${v.values[1].toFixed(2)}`);
          next += (window as unknown as { every?: number }).every ?? 0.5;
        }
      Object.assign(out, { trace: every.join(' ') });
    }
    if (look && tunnel instanceof SolidTunnel) Object.assign(out, extremes(tunnel), { image: picture(tunnel, [{ z: Math.floor(tunnel.box.nz / 2) }, { y: 1 }]) });
    tunnel.dispose();
    return out;
  },
};
export type Api = typeof api;
(window as unknown as { api: Api }).api = api;
