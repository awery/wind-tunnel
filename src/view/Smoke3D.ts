import * as THREE from 'three';
import { begin, clearTarget, type GL, makeTarget, makeTexture, Pass, type Target, type Tex } from '../flow/gl';
import type { SolidTunnel } from '../tunnel/solid';
import type { SmokeStyle } from '../tunnel/settings';

export const MOST_NOZZLES = 96;

/** Where the smoke comes out, cells: y and z of each nozzle, all at the same x. */
export interface Rake {
  x: number;
  at: [number, number][];
  /** from one nozzle to the next, cells: threads are drawn thin enough to stay apart */
  gap: number;
}

/**
 * Smoke for the tunnel in three dimensions: specks carried along by the air. Each
 * belongs to a nozzle and is let out by it again and again, at moments spread evenly, so
 * that the specks of one nozzle make a thread.
 */
const CARRY = `#version 300 es
precision highp float;
precision highp sampler3D;
uniform sampler2D was;
uniform sampler3D air;
uniform vec3 size;
uniform float steps, clock, since, life, wind, start, wide;
uniform int nozzles;
uniform bool puffs;
uniform vec2 at[${MOST_NOZZLES}];
out vec4 o;
float chance(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  ivec2 n = textureSize(was, 0);
  int id = p.y * n.x + p.x;
  int k = id % nozzles, turn = id / nozzles, turns = n.x * n.y / nozzles;
  float age = mod(clock - (float(turn) + chance(float(k))) / float(turns) * life, life);
  if (age < since) {
    bool on = !puffs || fract((clock - age) / 24.0) < 0.42;
    float a = 6.2832 * chance(float(id) + 0.5), r = wide * sqrt(chance(float(id) + 0.7));
    o = on && turn < turns ? vec4(start + age, at[k] + r * vec2(cos(a), sin(a)), 1.0) : vec4(-1000.0);
    return;
  }
  vec4 s = texelFetch(was, p, 0);
  if (s.x < -900.0) { o = s; return; }
  vec3 u = texture(air, s.xyz / size).xyz;
  vec3 v = texture(air, (s.xyz + 0.5 * steps * u) / size).xyz;
  s.xyz += steps * v;
  s.w = length(v) / wind;
  bool gone = s.x > size.x - 1.5 || s.y < 0.0 || s.z < 0.0 || s.y > size.y || s.z > size.z || age > life - 3.0;
  o = gone ? vec4(-1000.0) : s;
}`;

export class Smoke3D {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly pass: Pass;
  private readonly sets: { tex: Tex; target: Target; seen: THREE.ExternalTexture }[];
  private readonly spots = new Float32Array(MOST_NOZZLES * 2);
  private now = 0;
  private clock = 0;

  constructor(
    private readonly gl: GL,
    width: number,
    height: number,
  ) {
    this.pass = new Pass(gl, CARRY);
    this.sets = [0, 1].map(() => {
      const tex = makeTexture(gl, width, height, { format: gl.RGBA32F });
      return { tex, target: makeTarget(gl, [tex]), seen: new THREE.ExternalTexture(tex.tex) };
    });
    const g = new THREE.BufferGeometry();
    g.setDrawRange(0, width * height);
    this.points = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        transparent: true,
        depthWrite: false,
        uniforms: { state: { value: this.sets[0].seen }, size: { value: 0.75 }, tall: { value: 800 }, bySpeed: { value: false }, dense: { value: 0.3 } },
        vertexShader: `
uniform highp sampler2D state;
uniform float size, tall;
uniform bool bySpeed;
out vec3 colour;
out float faint;
void main() {
  ivec2 n = textureSize(state, 0);
  vec4 s = texelFetch(state, ivec2(gl_VertexID % n.x, gl_VertexID / n.x), 0);
  if (s.x < -900.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.0; return; }
  vec4 seen = modelViewMatrix * vec4(s.xyz, 1.0);
  gl_Position = projectionMatrix * seen;
  float cell = length(modelViewMatrix[0].xyz);
  float px = size * cell * projectionMatrix[1][1] * tall / -seen.z;
  gl_PointSize = clamp(px, 2.0, 48.0);
  faint = min(1.0, px / 2.0) * smoothstep(1.0, 4.0, s.x);
  colour = vec3(0.86, 0.9, 0.94);
  if (bySpeed) {
    float d = clamp((s.w - 1.0) * 1.8, -1.0, 1.0);
    colour = d > 0.0 ? mix(colour, vec3(0.2, 0.55, 1.0), d) : mix(colour, vec3(1.0, 0.36, 0.2), -d);
  }
}`,
        fragmentShader: `
uniform float dense;
in vec3 colour;
in float faint;
out vec4 o;
void main() {
  vec2 d = gl_PointCoord * 2.0 - 1.0;
  float a = 1.0 - dot(d, d);
  if (a <= 0.0) discard;
  o = vec4(colour, a * dense * faint);
}`,
      }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    this.clear();
  }

  clear(): void {
    begin(this.gl);
    for (const s of this.sets) {
      clearTarget(this.gl, s.target, 1);
      this.gl.clearBufferfv(this.gl.COLOR, 0, [-1000, -1000, -1000, -1000]);
    }
  }

  carry(t: SolidTunnel, steps: number, style: SmokeStyle, rake: Rake): void {
    this.points.visible = style !== 'off' && rake.at.length > 0;
    if (!this.points.visible) return;
    const { wind } = t.grid;
    const { nx, ny, nz } = t.box;
    rake.at.forEach(([y, z], i) => this.spots.set([y, z], i * 2));
    this.clock += steps * wind;
    begin(this.gl);
    this.pass
      .use()
      .set({ size: [nx, ny, nz], steps, clock: this.clock, since: steps * wind, life: 1.8 * nx, wind, start: rake.x, wide: Math.min(0.3, 0.09 * rake.gap), nozzles: Math.min(MOST_NOZZLES, rake.at.length), puffs: style === 'puffs' ? 1 : 0, at: this.spots })
      .textures({ was: this.sets[this.now].tex, air: t.flow.look })
      .draw(this.sets[1 - this.now].target);
    this.now = 1 - this.now;
    this.points.material.uniforms.state.value = this.sets[this.now].seen;
    this.points.material.uniforms.size.value = Math.min(0.32, Math.max(0.15, 0.17 * rake.gap));
  }

  dispose(): void {
    this.pass.dispose();
    this.points.geometry.dispose();
    this.points.material.dispose();
    for (const s of this.sets) {
      this.gl.deleteTexture(s.tex.tex);
      this.gl.deleteFramebuffer(s.target.fbo);
    }
  }
}
