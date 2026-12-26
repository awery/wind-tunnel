import { begin, clearTarget, type GL, makeTarget, makeTexture, NONE, Pass, type Target, type Tex } from '../flow/gl';
import type { Flow2D } from '../flow/flow2d';
import type { SmokeStyle } from './settings';

/** Smoke pixels to a cell, each way. */
export const FINER = 2;

/**
 * Smoke for the flat tunnel: a picture carried along by the air. The first two channels
 * hold two kinds of smoke let in at the left, the third what the user blows in by hand.
 */
const CARRY = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D smoke, air, geo;
uniform vec2 size;
uniform float steps, travel, spacing, middle;
uniform int style;
uniform vec4 hand;
uniform vec2 handWas;
out vec4 o;

vec2 speed(vec2 p) { return texture(air, p / size).zw; }

/** Catmull-Rom in five reads, held within what is there so that it cannot ring. */
vec4 sharp(vec2 uv) {
  vec2 n = vec2(textureSize(smoke, 0));
  vec2 at = uv * n;
  vec2 c = floor(at - 0.5) + 0.5;
  vec2 f = at - c;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 t0 = (c - 1.0) / n, t3 = (c + 2.0) / n, t12 = (c + w2 / w12) / n;
  vec4 a = texture(smoke, vec2(t12.x, t0.y)) * (w12.x * w0.y) + texture(smoke, vec2(t0.x, t12.y)) * (w0.x * w12.y)
         + texture(smoke, t12) * (w12.x * w12.y) + texture(smoke, vec2(t3.x, t12.y)) * (w3.x * w12.y) + texture(smoke, vec2(t12.x, t3.y)) * (w12.x * w3.y);
  float w = w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;
  return clamp(a / w, 0.0, 1.5);
}

/** The smoke let in at the left, as a pattern that comes in with the wind. */
vec4 let_in(vec2 p) {
  if (style == 0) return vec4(0.0);
  float x = travel - p.x;
  if (style == 3) {
    float up = smoothstep(-0.7, 0.7, p.y - middle);
    return vec4(up, 1.0 - up, 0.0, 0.0) * 0.8;
  }
  float d = abs(fract((p.y - middle) / spacing) - 0.5) * spacing;
  float a = exp(-d * d / 1.1);
  if (style == 2) a *= smoothstep(0.0, 0.08, fract(x / 26.0)) * smoothstep(0.5, 0.42, fract(x / 26.0));
  return vec4(a, 0.0, 0.0, 0.0);
}

void main() {
  vec2 p = gl_FragCoord.xy / float(${FINER});
  if (texture(geo, p / size).x < -0.6) { o = vec4(0.0); return; }
  vec2 half_way = p - 0.5 * steps * speed(p);
  vec2 from = p - steps * speed(half_way);
  if (from.x < 3.0) o = let_in(vec2(from.x + steps * speed(p).x, p.y));
  else o = sharp(from / size) * 0.9996;
  if (hand.w > 0.0) {
    vec2 a = hand.xy - handWas;
    float t = clamp(dot(p - handWas, a) / max(dot(a, a), 1e-4), 0.0, 1.0);
    float d = length(p - handWas - a * t) / hand.z;
    o.b = max(o.b, hand.w * exp(-d * d * 2.0));
  }
}`;

const STYLES: Record<SmokeStyle, number> = { off: 0, lines: 1, puffs: 2, halves: 3 };

export class Dye {
  private readonly pass: Pass;
  private readonly sets: { tex: Tex; target: Target }[];
  private now = 0;
  private hand: { x: number; y: number } | null = null;

  constructor(
    private readonly gl: GL,
    private readonly nx: number,
    private readonly ny: number,
  ) {
    this.pass = new Pass(gl, CARRY);
    this.sets = [0, 1].map(() => {
      const tex = makeTexture(gl, nx * FINER, ny * FINER, { format: gl.RGBA16F, linear: true });
      return { tex, target: makeTarget(gl, [tex]) };
    });
    this.clear();
  }

  clear(): void {
    begin(this.gl);
    for (const s of this.sets) clearTarget(this.gl, s.target, [NONE]);
  }

  get texture(): Tex {
    return this.sets[this.now].tex;
  }

  /** Carry the smoke along for as many steps as the air has just taken. `travel` is how far the wind has come, cells. */
  carry(flow: Flow2D, steps: number, travel: number, style: SmokeStyle, lines: number, height: number, hand: { x: number; y: number } | null): void {
    begin(this.gl);
    const was = this.hand ?? hand;
    this.hand = hand;
    this.pass
      .use()
      .set({
        size: [this.nx, this.ny],
        steps,
        travel,
        spacing: this.ny / lines,
        middle: height * this.ny,
        style: STYLES[style],
        hand: hand ? [hand.x, hand.y, this.ny * 0.012, 1] : [0, 0, 1, 0],
        handWas: was ? [was.x, was.y] : [0, 0],
      })
      .textures({ smoke: this.texture, air: flow.state, geo: flow.geometry })
      .draw(this.sets[1 - this.now].target);
    this.now = 1 - this.now;
  }

  dispose(): void {
    this.pass.dispose();
    for (const s of this.sets) {
      this.gl.deleteTexture(s.tex.tex);
      this.gl.deleteFramebuffer(s.target.fbo);
    }
  }
}
