import { along, num, PLANE, signed, STORED, tables } from './lattice';
import { begin, clearTarget, type GL, makeTarget, makeTexture, Pass, Probe, Sorter, Summer, type Target, type Tex } from './gl';

const { c: C, w: W } = PLANE;
const N = C.length;

/** Speed the simulation runs at when the wind is at its strongest, cells per step. */
export const TOP_SPEED = 0.11;
/** The thinnest air the grid can carry, cells squared per step. */
export const THINNEST_2D = 0.0012;

/** What a cell is, as kept in the second channel of the geometry. */
export const KIND = { air: 0, near: 1, solid: 2 } as const;

/** Reading the populations, and what comes back from a wall. Shared by the step and the force. */
const COMMON = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D f0, f1, f2, geo;
uniform vec2 wind;
uniform float slip;
/** size of the body, cells */
uniform float span;
const ivec2 SIZE = ivec2(NX, NY);
${tables(PLANE)}
${STORED}
const float FASTEST = 0.38;

float amount(int i, ivec2 q) {
  vec4 v = i < 4 ? texelFetch(f0, q, 0) : i < 8 ? texelFetch(f1, q, 0) : texelFetch(f2, q, 0);
  return v[i & 3] / SCALE;
}

/** What arrives at p in direction i when nothing solid is in the way. */
float arriving(int i, ivec2 p) {
  ivec2 q = p - C[i].xy;
  if (q.x < 0 || q.x >= SIZE.x) return 0.0;
  if (q.y < 0 || q.y >= SIZE.y) { i = FLIP_Y[i]; q.y = p.y; }
  return amount(i, q);
}

/**
 * How fast the air slides along the wall next to p. At a high Reynolds number the layer of
 * air held back by the wall is far thinner than a cell: all the grid can see of it is
 * air that goes past the wall almost unhindered. But that layer is slow, and where the pressure
 * rises steeply along the way it is the first to come to a stop: there the wall holds the air more,
 * and if it goes on, the air lets go of the wall. That is how a wing stalls.
 */
vec2 sliding(ivec2 p, vec2 wall) {
  if (slip <= 0.0) return vec2(0.0);
  vec2 n = vec2(texelFetch(geo, min(p + ivec2(1, 0), SIZE - 1), 0).x - texelFetch(geo, max(p - ivec2(1, 0), ivec2(0)), 0).x,
                texelFetch(geo, min(p + ivec2(0, 1), SIZE - 1), 0).x - texelFetch(geo, max(p - ivec2(0, 1), ivec2(0)), 0).x);
  n /= max(length(n), 1e-6);
  vec2 u = texelFetch(f2, p, 0).zw - wall;
  vec2 along = u - n * dot(u, n);
  // how much of the pressure of the wind it has to climb over the size of the body
  vec2 way = along / max(length(along), 1e-6), c = vec2(p) + 0.5 + 1.6 * n;
  float climb = (texture(f2, (c + 3.0 * way) / vec2(SIZE)).y - texture(f2, (c - 3.0 * way) / vec2(SIZE)).y) / 6.0 * span / (1.5 * dot(wind, wind));
  return slip * mix(1.0, 0.4, smoothstep(8.0, 20.0, climb)) * along;
}

/** What comes back in direction i from a wall that the air at p meets on its way to p - c. */
float returning(int i, ivec2 p, float s, vec4 wall, vec2 slide) {
  int o = OPPOSITE[i];
  ivec2 c = C[i].xy;
  float t = clamp(s / (s - wall.x), 0.02, 1.0);
  float push = W[i] * dot(vec2(c), wall.zw + slide - wind);
  float back = amount(o, p);
  if (t < 0.5) {
    // one cell further from the wall, if there is air there: in a narrow gap there may be another wall
    ivec2 q = p + c;
    bool air = all(greaterThanEqual(q, ivec2(0))) && all(lessThan(q, SIZE)) && texelFetch(geo, q, 0).x > 0.0;
    float further = air ? amount(o, q) : back;
    return 2.0 * t * back + (1.0 - 2.0 * t) * further + 6.0 * push;
  }
  return back / (2.0 * t) + (1.0 - 0.5 / t) * amount(i, p) + 3.0 / t * push;
}
`;

const OUTPUTS = `
uniform float tau, smag, calm;
layout(location = 0) out vec4 o0;
layout(location = 1) out vec4 o1;
layout(location = 2) out vec4 o2;
`;

/** What happens in a cell once all has arrived. */
const SETTLE = `
  // how much air, where it goes and how it presses, all less the undisturbed stream
  float dr = ${signed(C.map((_, i) => [1, `f[${i}]`]))};
  vec2 dj = vec2(${signed(C.map((d, i) => [d[0], `f[${i}]`]))}, ${signed(C.map((d, i) => [d[1], `f[${i}]`]))});
  float sxx = ${signed(C.map((d, i) => [d[0] * d[0], `f[${i}]`]))};
  float syy = ${signed(C.map((d, i) => [d[1] * d[1], `f[${i}]`]))};
  float sxy = ${signed(C.map((d, i) => [d[0] * d[1], `f[${i}]`]))};
  // Where the air gets faster than the method can follow, it is held, and made thicker (below).
  // A cell that has lost its way altogether starts again as undisturbed air.
  if (!(abs(dr) < 0.6)) { dr = 0.0; dj = vec2(0.0); sxx = syy = sxy = 0.0; }
  float r = 1.0 + dr;
  vec2 u = (wind + dj) / r;
  float fast = length(u);
  if (fast > FASTEST) { u *= FASTEST / fast; dj = r * u - wind; }

  // the pressure tensor in equilibrium, and how far the air is from it
  float exx = r * u.x * u.x - wind.x * wind.x;
  float eyy = r * u.y * u.y;
  float exy = r * u.x * u.y;
  float nxx = sxx - dr / 3.0 - exx;
  float nyy = syy - dr / 3.0 - eyy;
  float nxy = sxy - exy;

  // eddies too small for the grid act as extra thickness (Smagorinsky)
  float strain = sqrt(nxx * nxx + nyy * nyy + 2.0 * nxy * nxy);
  float t = 0.5 * (tau + sqrt(tau * tau + eddies * strain / r));
  t += 3.0 * max(fast - 0.24, 0.0);
  // the last stretch before the exit is thicker, so that swirls die before they reach it
  float exit = smoothstep(0.9, 1.0, float(p.x) / float(SIZE.x));
  t += 0.25 * exit;
  float keep = 1.0 - 1.0 / t;

  // What squeezes the air is taken out whole, not turned back and forth with the rest: air this slow is
  // hardly squeezed at all, and sound as short as a cell would otherwise never die.
  float squeeze = 0.5 * (nxx + nyy);
  nxx -= squeeze;
  nyy -= squeeze;
  float axx = exx + keep * nxx, ayy = eyy + keep * nyy, axy = exy + keep * nxy;
  float third = keep;
  float axxy = r * u.x * u.x * u.y + third * (2.0 * u.x * nxy + u.y * nxx);
  float axyy = r * u.x * u.y * u.y + third * (2.0 * u.y * nxy + u.x * nyy);
  // At the way out only the pressure is brought back to what it was: a wake has to leave as it
  // is, for were it made to speed up again, that would pull at the body like a pump.
  float base = dr * (1.0 - max(0.04 * exit, calm)) - 1.5 * (axx + ayy);
${C.map((d, i) => {
  const [x, y] = d;
  const lin = signed([
    [x, 'dj.x'],
    [y, 'dj.y'],
  ]);
  const hxxy = (x * x - 1 / 3) * y;
  const hxyy = (y * y - 1 / 3) * x;
  return `  f[${i}] = ${num(W[i])} * (base + 3.0 * (${lin}) + 4.5 * (${along(d, 'a')}) + 13.5 * (${num(hxxy)} * axxy + ${num(hxyy)} * axyy));`;
}).join('\n')}

  // just behind the way in, sound is swallowed
  float hush = 1.0 - 0.06 * max(1.0 - float(p.x) / 16.0, 0.0);
  o0 = stored(vec4(f[0], f[1], f[2], f[3]) * hush);
  o1 = stored(vec4(f[4], f[5], f[6], f[7]) * hush);
  o2 = vec4(stored(vec4(f[8] * hush)).x, dr, u);
`;

const OPEN = `${COMMON}${OUTPUTS}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  float eddies = smag;
  float f[${N}];
${C.map((d, i) => `  f[${i}] = texelFetch(f${i >> 2}, p - ivec2(${d[0]}, ${d[1]}), 0).${'rgba'[i & 3]} / SCALE;`).join('\n')}
${SETTLE}
}`;

const SPECIAL = `${COMMON}${OUTPUTS}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 g = texelFetch(geo, p, 0);
  float f[${N}];
  if (g.y > 1.5) {
    // inside the body the air goes along with it, ready for when the body moves off
    vec2 u = g.zw;
    for (int i = 0; i < ${N}; i++) {
      vec2 c = vec2(C[i].xy);
      float a = dot(c, u), b = dot(c, wind);
      f[i] = W[i] * (3.0 * (a - b) + 4.5 * (a * a - b * b) - 1.5 * (dot(u, u) - dot(wind, wind)));
    }
    o0 = stored(vec4(f[0], f[1], f[2], f[3]));
    o1 = stored(vec4(f[4], f[5], f[6], f[7]));
    o2 = vec4(stored(vec4(f[8])).x, 0.0, u);
    return;
  }
  if (p.x == SIZE.x - 1) {
    // the last cells take after the ones before them
    ivec2 q = p - ivec2(1, 0);
    o0 = texelFetch(f0, q, 0);
    o1 = texelFetch(f1, q, 0);
    o2 = texelFetch(f2, q, 0);
    return;
  }
  // next to a wall there is no room for eddies
  float eddies = g.y > 0.5 ? 0.0 : smag;
  f[0] = amount(0, p);
  vec2 slide = g.y > 0.5 ? sliding(p, vec2(0.0)) : vec2(0.0);
  for (int i = 1; i < ${N}; i++) {
    vec4 there = g.y > 0.5 ? texelFetch(geo, clamp(p - C[i].xy, ivec2(0), SIZE - 1), 0) : vec4(1.0);
    f[i] = there.x < 0.0 ? returning(i, p, g.x, there, slide) : arriving(i, p);
  }
${SETTLE}
}`;

/**
 * The push of the air on the body, cell by cell: x, y, the turning moment about the pivot, and
 * x once more for what lies behind the dividing line alone.
 */
const FORCE = `${COMMON}
uniform vec2 pivot;
uniform float split;
out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 g = texelFetch(geo, p, 0);
  o = vec4(0.0);
  if (g.y < 0.5 || g.y > 1.5) return;
  vec2 slide = sliding(p, vec2(0.0));
  for (int i = 1; i < ${N}; i++) {
    vec4 wall = texelFetch(geo, clamp(p - C[i].xy, ivec2(0), SIZE - 1), 0);
    if (wall.x >= 0.0) continue;
    vec2 c = vec2(C[i].xy);
    float a = dot(c, wind);
    float even = W[i] * (4.5 * a * a - 1.5 * dot(wind, wind));
    float gone = amount(OPPOSITE[i], p) + even - 3.0 * W[i] * a;
    float back = returning(i, p, g.x, wall, slide) + even + 3.0 * W[i] * a;
    vec2 push = -c * (gone + back) - wall.zw * (gone - back);
    vec2 arm = vec2(p) + 0.5 - pivot - c * g.x / (g.x - wall.x);
    o += vec4(push, arm.x * push.y - arm.y * push.x, float(p.x) > split ? push.x : 0.0);
  }
}`;

/** Lays the body on the grid: how far each cell is from its surface, what kind of cell it is and how the surface moves. */
const GEOMETRY = `#version 300 es
precision highp float;
uniform sampler2D shape;
uniform vec2 pivot;
uniform float angle, reach, spin;
layout(location = 0) out vec4 o;
const vec2 SIZE = vec2(NX, NY);
float distanceTo(vec2 p) {
  vec2 d = p - pivot;
  float c = cos(angle), s = sin(angle);
  vec2 b = vec2(c * d.x + s * d.y, -s * d.x + c * d.y) / reach;
  vec2 k = clamp(b, -0.99, 0.99);
  return (texture(shape, k * 0.5 + 0.5).x + length(b - k)) * reach;
}
void main() {
  vec2 p = gl_FragCoord.xy;
  float s = distanceTo(p);
  // a cell that lies on the surface to the last digit counts as outside
  if (abs(s) < 1e-3) s = 1e-3;
  float kind = 0.0;
  if (s < 0.0) kind = 2.0;
  else if (s < 3.0) {
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) if (distanceTo(p + vec2(x, y)) < -1e-3) kind = 1.0;
  }
  vec2 d = p - pivot;
  o = vec4(clamp(s, -60.0, 60.0), kind, spin * vec2(-d.y, d.x));
  bool edge = p.x < 1.0 || p.y < 1.0 || p.x > SIZE.x - 1.0 || p.y > SIZE.y - 1.0;
  gl_FragDepth = kind > 0.0 || edge ? 0.25 : 0.75;
}`;

export interface Body2D {
  /** distance to the surface in the body's own axes, as a share of `reach`; negative inside */
  distance: Tex;
  /** half the side of the square the distance is given over, cells */
  reach: number;
  /** where the body's origin is, cells */
  pivot: [number, number];
  /** turned anticlockwise by this, radians */
  angle: number;
  /** turning anticlockwise at this rate, radians per step */
  spin: number;
  /** where one body ends and a second begins, cells from the start of the tunnel */
  split?: number;
}

export interface Air2D {
  /** speed of the undisturbed stream, cells per step */
  wind: number;
  /** kinematic viscosity, cells squared per step */
  thickness: number;
  /** how freely the air slides along the body: 0 sticks to it, 1 does not feel it */
  slip: number;
  /** share of the pressure taken away each step, to silence sound: see `hush` */
  calm?: number;
  /** size of the body, cells */
  span?: number;
}

/**
 * A body that is all at once in the wind makes a bang, and between the walls of a tunnel that would
 * ring on for a long time. For the first three times that sound goes across and back,
 * it is taken away; after that the air is left to itself. `period` and `since` in steps.
 */
export function hush(period: number, since: number): number {
  const k = Math.min(1, since / (3 * period));
  return (8 / period) * (1 - k * k * (3 - 2 * k));
}

export class Flow2D {
  readonly geometry: Tex;
  /** steps taken since the start */
  steps = 0;
  private readonly sets: { tex: Tex[]; target: Target }[];
  private readonly geometryTarget: Target;
  private readonly forceTex: Tex;
  private readonly forceTarget: Target;
  private readonly sorter: Sorter;
  private readonly open: Pass;
  private readonly special: Pass;
  private readonly force: Pass;
  private readonly lay: Pass;
  private readonly summer: Summer;
  private readonly probe: Probe;
  private split = Infinity;
  private now = 0;
  private wind = 0;
  private slip = 0;
  private span = 0;
  private box: [number, number, number, number];
  private pivot: [number, number] = [0, 0];

  constructor(
    private readonly gl: GL,
    readonly nx: number,
    readonly ny: number,
    full = false,
  ) {
    begin(gl);
    const at = (s: string) => s.replace(/\bNX\b/g, String(nx)).replace(/\bNY\b/g, String(ny)).replace(/\bHALF\b/g, String(!full));
    this.sorter = new Sorter(gl, nx, ny);
    this.open = new Pass(gl, at(OPEN));
    this.special = new Pass(gl, at(SPECIAL));
    this.force = new Pass(gl, at(FORCE));
    this.lay = new Pass(gl, at(GEOMETRY.replace('vec2(NX, NY)', `vec2(${num(nx)}, ${num(ny)})`)));
    const format = full ? gl.RGBA32F : gl.RGBA16F;
    this.sets = [0, 1].map(() => {
      const tex = [0, 1, 2].map(() => makeTexture(gl, nx, ny, { format, linear: true }));
      return { tex, target: makeTarget(gl, tex, 0, this.sorter) };
    });
    this.geometry = makeTexture(gl, nx, ny, { format: gl.RGBA16F, linear: true });
    this.geometryTarget = makeTarget(gl, [this.geometry], 0, this.sorter);
    this.forceTex = makeTexture(gl, nx, ny, { format: gl.RGBA32F });
    this.forceTarget = makeTarget(gl, [this.forceTex], 0, this.sorter);
    this.summer = new Summer(gl, nx, ny);
    this.probe = new Probe(gl);
    this.box = [0, 0, nx, ny];
    this.reset();
  }

  /** Undisturbed air everywhere. */
  reset(): void {
    begin(this.gl);
    for (const s of this.sets) clearTarget(this.gl, s.target, 3);
    this.steps = 0;
  }

  /** Put the body where it is now. */
  place(body: Body2D): void {
    begin(this.gl);
    const { pivot, reach, angle, spin } = body;
    this.pivot = pivot;
    this.split = body.split ?? 1e9;
    this.lay.use().set({ pivot, reach, angle, spin }).textures({ shape: body.distance });
    this.sorter.mark(() => this.lay.draw(this.geometryTarget));
    const r = reach * 1.42 + 3;
    const x = Math.max(0, Math.floor(pivot[0] - r));
    const y = Math.max(0, Math.floor(pivot[1] - r));
    this.box = [x, y, Math.min(this.nx, Math.ceil(pivot[0] + r)) - x, Math.min(this.ny, Math.ceil(pivot[1] + r)) - y];
  }

  advance(n: number, air: Air2D): void {
    begin(this.gl);
    this.wind = air.wind;
    this.slip = air.slip;
    this.span = air.span ?? 0;
    const uniforms = { wind: [air.wind, 0], slip: air.slip, span: this.span, calm: air.calm ?? 0, tau: 3 * air.thickness + 0.5, smag: 18 * Math.SQRT2 * 0.1 * 0.1 };
    this.open.use().set(uniforms);
    this.special.use().set(uniforms);
    for (let i = 0; i < n; i++) {
      const [f0, f1, f2] = this.sets[this.now].tex;
      const to = this.sets[1 - this.now].target;
      const from = { f0, f1, f2, geo: this.geometry };
      this.sorter.only('open');
      this.open.use().textures(from).draw(to);
      this.sorter.only('special');
      this.special.use().textures(from).draw(to);
      this.now = 1 - this.now;
    }
    this.sorter.done();
    this.steps += n;
  }

  /** Per cell: a population, pressure (as density less one), and the velocity in the last two channels. */
  get state(): Tex {
    return this.sets[this.now].tex[2];
  }

  private drawForce(): void {
    begin(this.gl);
    const [f0, f1, f2] = this.sets[this.now].tex;
    clearTarget(this.gl, this.forceTarget, 1);
    this.sorter.only('special');
    this.force.use().set({ wind: [this.wind, 0], slip: this.slip, span: this.span, pivot: this.pivot, split: this.split }).textures({ f0, f1, f2, geo: this.geometry }).draw(this.forceTarget, this.box);
    this.sorter.done();
  }

  /** Ask for the push on the body; it arrives through `forces` a little later. */
  askForce(): void {
    this.drawForce();
    this.summer.request(this.forceTex, this.steps);
  }

  forces(give: (x: number, y: number, moment: number, second: number, step: number) => void): void {
    this.summer.collect(([x, y, m, second], step) => give(x, y, m, second, step));
  }

  /** Ask for the state of one cell; it arrives through `probed` a little later. */
  askAt(x: number, y: number): void {
    begin(this.gl);
    this.probe.request(this.sets[this.now].target, 2, Math.floor(x), Math.floor(y));
  }

  probed(give: (pressure: number, x: number, y: number) => void): void {
    this.probe.collect((v) => give(v[1], v[2], v[3]));
  }

  /** The push at once, for tests. */
  forceNow(): [number, number, number] {
    this.drawForce();
    const [x, y, m] = this.summer.now(this.forceTex);
    return [x, y, m];
  }

  /** The state of a rectangle of cells, for tests. */
  read(x: number, y: number, w: number, h: number): Float32Array {
    const gl = this.gl;
    const out = new Float32Array(w * h * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sets[this.now].target.fbo);
    gl.readBuffer(gl.COLOR_ATTACHMENT2);
    gl.readPixels(x, y, w, h, gl.RGBA, gl.FLOAT, out);
    gl.readBuffer(gl.COLOR_ATTACHMENT0);
    return out;
  }

  dispose(): void {
    const gl = this.gl;
    for (const s of this.sets) {
      for (const t of s.tex) gl.deleteTexture(t.tex);
      gl.deleteFramebuffer(s.target.fbo);
    }
    for (const t of [this.geometry, this.forceTex]) gl.deleteTexture(t.tex);
    for (const t of [this.geometryTarget, this.forceTarget]) gl.deleteFramebuffer(t.fbo);
    this.sorter.dispose();
    this.open.dispose();
    this.special.dispose();
    this.force.dispose();
    this.lay.dispose();
    this.summer.dispose();
    this.probe.dispose();
  }
}
