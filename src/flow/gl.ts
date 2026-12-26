/**
 * The little of WebGL2 the air simulation needs: programs that fill a rectangle
 * of a texture, and textures to fill.
 *
 * The simulation shares its context with Three.js, which keeps its own account of
 * the state. After any of this has run, call `renderer.resetState()`.
 */

export type GL = WebGL2RenderingContext;

const FILL = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

function shader(gl: GL, type: number, source: string): WebGLShader {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, source);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s) ?? '';
    const lines = source.split('\n').map((l, i) => `${i + 1}: ${l}`);
    const at = Number(/\d+:(\d+)/.exec(log)?.[1] ?? 1);
    throw new Error(`${log}\n${lines.slice(Math.max(0, at - 4), at + 3).join('\n')}`);
  }
  return s;
}

type Value = number | readonly number[] | Float32Array;

/** A fragment program run over a rectangle of its target. */
export class Pass {
  private readonly program: WebGLProgram;
  private readonly places = new Map<string, { at: WebGLUniformLocation; type: number }>();
  private readonly units = new Map<string, number>();

  constructor(
    private readonly gl: GL,
    fragment: string,
  ) {
    const p = gl.createProgram()!;
    const parts = [shader(gl, gl.VERTEX_SHADER, FILL), shader(gl, gl.FRAGMENT_SHADER, fragment)];
    for (const s of parts) gl.attachShader(p, s);
    gl.linkProgram(p);
    // the program keeps what it needs of them
    for (const s of parts) gl.deleteShader(s);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link failed');
    this.program = p;
    gl.useProgram(p);
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i)!;
      const name = info.name.replace(/\[0\]$/, '');
      const at = gl.getUniformLocation(p, info.name)!;
      this.places.set(name, { at, type: info.type });
      if (info.type === gl.SAMPLER_2D || info.type === gl.SAMPLER_3D) {
        gl.uniform1i(at, this.units.size);
        this.units.set(name, this.units.size);
      }
    }
  }

  use(): this {
    this.gl.useProgram(this.program);
    return this;
  }

  /** Set uniforms by name. Names the program does not use are passed over. */
  set(values: Record<string, Value>): this {
    const gl = this.gl;
    for (const [name, v] of Object.entries(values)) {
      const u = this.places.get(name);
      if (!u) continue;
      const a = typeof v === 'number' ? [v] : (v as Float32Array);
      switch (u.type) {
        case gl.FLOAT:
          gl.uniform1fv(u.at, a);
          break;
        case gl.FLOAT_VEC2:
          gl.uniform2fv(u.at, a);
          break;
        case gl.FLOAT_VEC3:
          gl.uniform3fv(u.at, a);
          break;
        case gl.FLOAT_VEC4:
          gl.uniform4fv(u.at, a);
          break;
        case gl.INT:
        case gl.BOOL:
          gl.uniform1iv(u.at, Array.from(a));
          break;
        case gl.INT_VEC2:
          gl.uniform2iv(u.at, Array.from(a));
          break;
        case gl.INT_VEC3:
          gl.uniform3iv(u.at, Array.from(a));
          break;
        case gl.FLOAT_MAT3:
          gl.uniformMatrix3fv(u.at, false, a);
          break;
        default:
          throw new Error(`uniform ${name}: type ${u.type} is not provided for`);
      }
    }
    return this;
  }

  /** Bind textures to the samplers of these names. */
  textures(list: Record<string, Tex>): this {
    const gl = this.gl;
    for (const [name, t] of Object.entries(list)) {
      const unit = this.units.get(name);
      if (unit === undefined) continue;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(t.target, t.tex);
    }
    return this;
  }

  /** Fill the target, or the rectangle `[x, y, w, h]` of it. */
  draw(target: Target, rect?: readonly [number, number, number, number]): void {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    const [x, y, w, h] = rect ?? [0, 0, target.width, target.height];
    gl.viewport(x, y, w, h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  dispose(): void {
    this.gl.deleteProgram(this.program);
  }
}

export interface Tex {
  tex: WebGLTexture;
  target: number;
  width: number;
  height: number;
  depth: number;
}

export interface TexOptions {
  /** sized internal format, such as gl.RGBA16F */
  format: number;
  linear?: boolean;
  /** makes it a 3D texture */
  depth?: number;
}

export function makeTexture(gl: GL, width: number, height: number, o: TexOptions): Tex {
  const target = o.depth ? gl.TEXTURE_3D : gl.TEXTURE_2D;
  const tex = gl.createTexture()!;
  gl.bindTexture(target, tex);
  if (o.depth) gl.texStorage3D(target, 1, o.format, width, height, o.depth);
  else gl.texStorage2D(target, 1, o.format, width, height);
  const f = o.linear ? gl.LINEAR : gl.NEAREST;
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, f);
  gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, f);
  gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  if (o.depth) gl.texParameteri(target, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
  return { tex, target, width, height, depth: o.depth ?? 1 };
}

/** One or more textures drawn into together. */
export interface Target {
  /** null for the canvas itself */
  fbo: WebGLFramebuffer | null;
  width: number;
  height: number;
}

export function makeTarget(gl: GL, textures: Tex[], layer = 0, sorter?: Sorter): Target {
  const fbo = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  textures.forEach((t, i) => {
    if (t.target === gl.TEXTURE_3D) gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, t.tex, 0, layer);
    else gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t.tex, 0);
  });
  if (sorter) gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, sorter.buffer);
  gl.drawBuffers(textures.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  if (status !== gl.FRAMEBUFFER_COMPLETE) throw new Error(`framebuffer incomplete: 0x${status.toString(16)}`);
  return { fbo, width: textures[0].width, height: textures[0].height };
}

/**
 * Sorts the cells into two kinds, so that each is worked out by a program of its own: most
 * are open air and need little, the few at a wall or an edge need a lot, and a single program
 * for both would be slow for all. The kind is written as a depth, and the depth test,
 * which comes before the program is run, then lets only the right cells through.
 */
export class Sorter {
  readonly buffer: WebGLRenderbuffer;

  constructor(
    private readonly gl: GL,
    width: number,
    height: number,
  ) {
    this.buffer = gl.createRenderbuffer()!;
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.buffer);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, width, height);
  }

  /** Run `draw`, whose program writes a depth of 0.25 for special cells and 0.75 for open air. */
  mark(draw: () => void): void {
    const gl = this.gl;
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.ALWAYS);
    gl.depthMask(true);
    draw();
    gl.depthMask(false);
    gl.disable(gl.DEPTH_TEST);
  }

  /** From here on only cells of this kind are drawn, until `done`. */
  only(kind: 'open' | 'special'): void {
    const gl = this.gl;
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.depthFunc(kind === 'open' ? gl.LESS : gl.GREATER);
  }

  done(): void {
    this.gl.disable(this.gl.DEPTH_TEST);
  }

  dispose(): void {
    this.gl.deleteRenderbuffer(this.buffer);
  }
}

export const NONE = [0, 0, 0, 0] as const;

/** Clear the textures of a target, each to a value of its own. */
export function clearTarget(gl: GL, target: Target, values: readonly (readonly number[])[]): void {
  gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
  gl.viewport(0, 0, target.width, target.height);
  gl.disable(gl.SCISSOR_TEST);
  gl.colorMask(true, true, true, true);
  values.forEach((v, i) => gl.clearBufferfv(gl.COLOR, i, v as number[]));
}

/** Put the context in the state the passes expect, whatever was drawn before. */
export function begin(gl: GL): void {
  gl.bindVertexArray(null);
  gl.disable(gl.BLEND);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.STENCIL_TEST);
  gl.disable(gl.SCISSOR_TEST);
  gl.disable(gl.CULL_FACE);
  gl.disable(gl.RASTERIZER_DISCARD);
  gl.colorMask(true, true, true, true);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
}

/** What a context can do of what the simulation asks for. */
export interface Abilities {
  /** renders to float textures: without it nothing works */
  full: boolean;
  /** how many textures it can draw into at once: 3 for the 2D tunnel, 5 for the 3D one */
  buffers: number;
}

export function abilities(gl: GL): Abilities {
  const full = !!gl.getExtension('EXT_color_buffer_float');
  gl.getExtension('OES_texture_float_linear');
  const buffers = Math.min(gl.getParameter(gl.MAX_DRAW_BUFFERS) as number, gl.getParameter(gl.MAX_COLOR_ATTACHMENTS) as number);
  return { full, buffers };
}

/**
 * Adds up a texture on the graphics card and brings the total back without
 * making the page wait for it: the answer comes a frame or two later.
 */
export class Summer {
  private readonly pass: Pass;
  private readonly levels: { tex: Tex; target: Target }[] = [];
  private readonly slots: { buffer: WebGLBuffer; sync: WebGLSync | null; tag: number }[] = [];
  private readonly cells: number;
  private readonly out: Float32Array;

  constructor(
    private readonly gl: GL,
    width: number,
    height: number,
  ) {
    this.pass = new Pass(
      gl,
      `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D source;
out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy) * 8;
  ivec2 size = textureSize(source, 0);
  vec4 s = vec4(0.0);
  for (int y = 0; y < 8; y++) for (int x = 0; x < 8; x++) {
    ivec2 q = p + ivec2(x, y);
    if (q.x < size.x && q.y < size.y) s += texelFetch(source, q, 0);
  }
  o = s;
}`,
    );
    let w = width;
    let h = height;
    do {
      w = Math.ceil(w / 8);
      h = Math.ceil(h / 8);
      const tex = makeTexture(gl, w, h, { format: gl.RGBA32F });
      this.levels.push({ tex, target: makeTarget(gl, [tex]) });
    } while (w * h > 64);
    this.cells = w * h;
    this.out = new Float32Array(this.cells * 4);
    for (let i = 0; i < 3; i++) {
      const buffer = gl.createBuffer()!;
      this.slots.push({ buffer, sync: null, tag: 0 });
    }
  }

  /** Start adding up. `tag` comes back with the total. Skipped when three totals are still on their way. */
  request(source: Tex, tag: number): void {
    const gl = this.gl;
    const slot = this.slots.find((s) => !s.sync);
    if (!slot) return;
    const last = this.reduce(source);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, slot.buffer);
    // fresh memory each time, or Chrome complains of a buffer that was written twice
    gl.bufferData(gl.PIXEL_PACK_BUFFER, this.out.byteLength, gl.STREAM_READ);
    gl.readPixels(0, 0, last.width, last.height, gl.RGBA, gl.FLOAT, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    slot.sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    slot.tag = tag;
  }

  /** Hand over the totals that have arrived, oldest first. */
  collect(give: (total: [number, number, number, number], tag: number) => void): void {
    const gl = this.gl;
    for (const slot of [...this.slots].sort((a, b) => a.tag - b.tag)) {
      if (!slot.sync) continue;
      const state = gl.clientWaitSync(slot.sync, 0, 0);
      if (state === gl.TIMEOUT_EXPIRED) continue;
      gl.deleteSync(slot.sync);
      slot.sync = null;
      if (state === gl.WAIT_FAILED) continue;
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, slot.buffer);
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, this.out);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      give(this.total(), slot.tag);
    }
  }

  /** The total at once, holding everything up until the graphics card is done. For tests. */
  now(source: Tex): [number, number, number, number] {
    const gl = this.gl;
    const last = this.reduce(source);
    gl.readPixels(0, 0, last.width, last.height, gl.RGBA, gl.FLOAT, this.out);
    return this.total();
  }

  private reduce(source: Tex): Target {
    this.pass.use();
    let from = source;
    let last!: Target;
    for (const l of this.levels) {
      this.pass.textures({ source: from }).draw(l.target);
      from = l.tex;
      last = l.target;
    }
    return last;
  }

  private total(): [number, number, number, number] {
    const t: [number, number, number, number] = [0, 0, 0, 0];
    for (let i = 0; i < this.out.length; i++) t[i & 3] += this.out[i];
    return t;
  }

  dispose(): void {
    const gl = this.gl;
    this.pass.dispose();
    for (const l of this.levels) {
      gl.deleteTexture(l.tex.tex);
      gl.deleteFramebuffer(l.target.fbo);
    }
    for (const s of this.slots) {
      gl.deleteBuffer(s.buffer);
      if (s.sync) gl.deleteSync(s.sync);
    }
  }
}

/** Reads one cell of a texture without making the page wait: the value comes a frame or two later. */
export class Probe {
  private readonly buffer: WebGLBuffer;
  private sync: WebGLSync | null = null;
  private readonly out = new Float32Array(4);

  constructor(private readonly gl: GL) {
    this.buffer = gl.createBuffer()!;
  }

  /** Ask for the cell at x, y of the target's `n`th texture. Skipped while an answer is on its way. */
  request(target: Target, n: number, x: number, y: number): void {
    const gl = this.gl;
    if (this.sync || x < 0 || y < 0 || x >= target.width || y >= target.height) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    gl.readBuffer(gl.COLOR_ATTACHMENT0 + n);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.buffer);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, 16, gl.STREAM_READ);
    gl.readPixels(x, y, 1, 1, gl.RGBA, gl.FLOAT, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.readBuffer(gl.COLOR_ATTACHMENT0);
    this.sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  }

  collect(give: (value: Float32Array) => void): void {
    const gl = this.gl;
    if (!this.sync) return;
    const state = gl.clientWaitSync(this.sync, 0, 0);
    if (state === gl.TIMEOUT_EXPIRED) return;
    gl.deleteSync(this.sync);
    this.sync = null;
    if (state === gl.WAIT_FAILED) return;
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.buffer);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, this.out);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    give(this.out);
  }

  dispose(): void {
    if (this.sync) this.gl.deleteSync(this.sync);
    this.gl.deleteBuffer(this.buffer);
  }
}
