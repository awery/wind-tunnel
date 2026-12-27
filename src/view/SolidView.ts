import * as THREE from 'three';
import type { GL } from '../flow/gl';
import { type SolidTunnel } from '../tunnel/solid';
import type { Smoke } from '../tunnel/flat';
import { buildGround } from './ground';
import { DRAG, LIFT, type Picture, PRESSURE_SPAN, RAMPS, SIDE, SPEED_SPAN } from './paint';
import { MOST_NOZZLES, type Rake, Smoke3D } from './Smoke3D';
import { LENGTH, type Stage, type ViewName } from './Stage';

/** Which way the cut through the air goes: along the middle, level like a tabletop, or across the wind. */
export type Cut = 'along' | 'level' | 'across';
export type RakeKind = 'upright' | 'level' | 'grid';

export interface SolidLook {
  picture: Picture;
  cut: Cut;
  /** where the cut is, from 0 to 1 */
  cutAt: number;
  /** pressure painted on the body */
  painted: boolean;
  smoke: Smoke;
  rake: RakeKind;
  bySpeed: boolean;
  arrows: boolean;
}

const CUTS: Record<Cut, number> = { across: 0, level: 1, along: 2 };

const FIELD = `
precision highp sampler3D;
uniform sampler3D air;
uniform vec3 size;
/** wind: cells per step; gust: how much more than the wind the colours have to cover */
uniform float wind, gust;
${RAMPS}
// The method leaves a faint checkerboard in the pressure: eight reads round the place even it out.
vec4 even(vec3 c) {
  vec4 s = vec4(0.0);
  for (int i = 0; i < 8; i++) s += texture(air, (c + vec3(i & 1, (i >> 1) & 1, i >> 2) - 0.5) / size);
  return s / 8.0;
}
vec3 pressureColour(float p) { return sideColour(0.5 + p / 1.5 / (wind * wind * gust * gust) / ${(2 * PRESSURE_SPAN).toFixed(1)}); }
`;

/** A word that always faces the camera. */
function label(text: string): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.font = '600 38px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 9;
  g.lineJoin = 'round';
  g.strokeStyle = '#0f1012';
  g.strokeText(text, 80, 32);
  g.fillStyle = '#efefef';
  g.fillText(text, 80, 32);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false, transparent: true, toneMapped: false, sizeAttenuation: false }));
  s.scale.set(0.075, 0.03, 1);
  s.renderOrder = 21;
  return s;
}

/** Free what these hold on the graphics card: shapes, materials and the pictures on them, each of them once. */
function discard(...roots: THREE.Object3D[]): void {
  const all = new Set<{ dispose(): void }>();
  for (const root of roots)
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh || o instanceof THREE.LineSegments || o instanceof THREE.Sprite)) return;
      if (o instanceof THREE.InstancedMesh) all.add(o);
      // all words share one shape, which belongs to Three
      if (!(o instanceof THREE.Sprite)) all.add(o.geometry);
      for (const m of [o.material].flat() as THREE.Material[]) {
        all.add(m);
        for (const v of Object.values(m)) if (v instanceof THREE.Texture) all.add(v);
      }
    });
  for (const v of all) v.dispose();
}

/** What the 3D scene shows of a tunnel. */
export class SolidView {
  readonly smoke: Smoke3D;
  /** middle of the body and how large it is, in the units of the scene */
  private readonly middle = new THREE.Vector3();
  private readonly across: number;
  /** holds everything, in metres, with the model's own zero at the origin */
  private readonly world = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly ground: ReturnType<typeof buildGround> | null = null;
  private readonly cut: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly skin: THREE.ShaderMaterial;
  private readonly plain = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  private painted = false;
  private readonly nozzles = new THREE.Group();
  private readonly metal = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.35, metalness: 0.7 });
  private rakeKey = '';
  private rake: Rake = { x: 5, at: [], gap: 1 };
  private readonly arrows: { of: 'drag' | 'lift' | 'side'; group: THREE.Group; shaft: THREE.Mesh; head: THREE.Mesh; name: THREE.Sprite; value: number }[] = [];
  private turns = 0;

  constructor(
    gl: GL,
    private readonly stage: Stage,
    private readonly tunnel: SolidTunnel,
    /** leave the camera where it is: the same shape, on another grid */
    stay = false,
  ) {
    const { box, shape, model } = tunnel;
    const { cell, nx, ny, nz, pivot } = box;
    const scale = LENGTH / (nx * cell);
    this.world.scale.setScalar(scale);
    this.world.position.x = -LENGTH / 2 + pivot[0] * cell * scale;
    stage.scene.add(this.world);

    this.body.add(model.group);
    this.world.add(this.body);
    this.world.updateMatrixWorld(true);
    const extent = new THREE.Box3().setFromObject(model.group);
    const size = extent.getSize(new THREE.Vector3());
    this.across = Math.min(LENGTH * 0.75, Math.max(size.x * 0.95, size.y * 1.6, size.z * 0.95) * 1.25);
    extent.getCenter(this.middle);
    this.middle.x += size.x * 0.12;

    const [x0, x1] = [-pivot[0] * cell, (nx - pivot[0]) * cell];
    const [y0, y1] = [-pivot[1] * cell, (ny - pivot[1]) * cell];
    const wide = nz * cell;
    if (shape.floor !== undefined) {
      this.ground = buildGround(shape.ground ?? 'road', x0, x1, wide, shape.angle?.axis === 'yaw' ? shape.angle.max * THREE.MathUtils.DEG2RAD : 0);
      this.ground.group.position.y = y0;
      this.world.add(this.ground.group);
      this.ground.clip();
    }
    const frame = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(x1 - x0, y1 - y0, wide)), new THREE.LineBasicMaterial({ color: 0x5a6068, transparent: true, opacity: 0.45 }));
    frame.position.set((x0 + x1) / 2, (y0 + y1) / 2, 0);
    this.world.add(frame);

    // the texture is made by the simulation; Three only has to bind it
    const air = new THREE.Data3DTexture(null, nx, ny, nz);
    (stage.renderer.properties.get(air) as { __webglTexture: WebGLTexture }).__webglTexture = tunnel.flow.look.tex;
    const field = { air: { value: air }, size: { value: new THREE.Vector3(nx, ny, nz) }, wind: { value: 0.1 }, gust: { value: 1 } };

    this.smoke = new Smoke3D(gl, 256, 256);
    this.smoke.points.scale.setScalar(cell);
    this.smoke.points.position.set(-pivot[0] * cell, -pivot[1] * cell, -pivot[2] * cell);
    this.world.add(this.smoke.points);

    this.cut = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        side: THREE.DoubleSide,
        transparent: true,
        // smoke is let out exactly in the cut along the middle: half of it would be hidden
        depthWrite: false,
        uniforms: { ...field, picture: { value: 1 }, axis: { value: 2 }, at: { value: 0.5 }, curl: { value: 1 } },
        vertexShader: `
uniform vec3 size;
uniform int axis;
uniform float at;
out vec3 cell;
void main() {
  vec2 p = position.xy + 0.5;
  vec3 k = axis == 0 ? vec3(at, p.y, p.x) : axis == 1 ? vec3(p.x, at, p.y) : vec3(p.x, p.y, at);
  cell = k * size;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(cell, 1.0);
}`,
        fragmentShader: `
${FIELD}
uniform int picture, axis;
uniform float curl;
in vec3 cell;
out vec4 o;
void main() {
  vec4 a = even(cell);
  vec3 c;
  if (picture == 1) c = speedColour(length(a.xyz) / wind / gust / ${SPEED_SPAN.toFixed(1)});
  else if (picture == 2) c = pressureColour(a.w);
  else {
    vec3 x = vec3(1.0, 0.0, 0.0), y = x.yxy, z = x.yyx;
    vec3 dx = even(cell + x).xyz - even(cell - x).xyz, dy = even(cell + y).xyz - even(cell - y).xyz, dz = even(cell + z).xyz - even(cell - z).xyz;
    vec3 w = 0.5 * vec3(dy.z - dz.y, dz.x - dx.z, dx.y - dy.x);
    c = sideColour(0.5 + 0.5 * w[axis] * curl / wind / gust);
  }
  o = vec4(pow(c, vec3(2.2)), 0.9);
  o = linearToOutputTexel(o);
}`,
      }),
    );
    this.cut.frustumCulled = false;
    this.cut.scale.copy(this.smoke.points.scale);
    this.cut.position.copy(this.smoke.points.position);
    this.cut.material.uniforms.curl.value = Math.cbrt(nx * ny * nz) * 0.06;
    this.cut.renderOrder = 2;
    this.world.add(this.cut);

    const inverse = new THREE.Matrix4();
    this.skin = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      side: THREE.DoubleSide,
      uniforms: { ...field, toCell: { value: inverse } },
      vertexShader: `
uniform mat4 toCell;
out vec3 cell, way;
void main() {
  vec4 p = vec4(position, 1.0);
  vec3 n = normal;
  #ifdef USE_INSTANCING
    p = instanceMatrix * p;
    n = mat3(instanceMatrix) * n;
  #endif
  vec4 there = modelMatrix * p;
  cell = (toCell * there).xyz;
  way = normalize(mat3(modelMatrix) * n);
  gl_Position = projectionMatrix * viewMatrix * there;
}`,
      fragmentShader: `
${FIELD}
in vec3 cell, way;
out vec4 o;
void main() {
  vec3 n = normalize(way) * (gl_FrontFacing ? 1.0 : -1.0);
  float p = even(cell + n * 1.6).w;
  float light = 0.72 + 0.28 * dot(n, normalize(vec3(-0.3, 0.8, 0.5)));
  o = vec4(pow(pressureColour(p), vec3(2.2)) * light, 1.0);
  o = linearToOutputTexel(o);
}`,
    });
    this.world.updateMatrixWorld(true);
    inverse.copy(this.smoke.points.matrixWorld).invert();

    this.world.add(this.nozzles);
    for (const [of, color] of [
      ['drag', DRAG],
      ['lift', LIFT],
      ['side', SIDE],
    ] as const) {
      const m = new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, toneMapped: false });
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 16).translate(0, 0.5, 0), m);
      const head = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.28, 20).translate(0, 0.14, 0), m);
      const group = new THREE.Group();
      const name = label({ drag: 'Drag', lift: 'Lift', side: 'Side' }[of]);
      group.add(shaft, head, name);
      shaft.renderOrder = head.renderOrder = 20;
      group.position.copy(this.middle).setX(extent.getCenter(new THREE.Vector3()).x);
      this.arrows.push({ of, group, shaft, head, name, value: 0 });
      stage.scene.add(group);
    }
    if (!stay) stage.look('corner', this.middle, this.across, true);
  }

  view(name: ViewName): void {
    this.stage.look(name, this.middle, name === 'front' ? this.across * 0.8 : this.across);
  }

  /** Whether the cut is seen from its far side, where what turns one way seems to turn the other. */
  fromBehind(look: SolidLook): boolean {
    const eye = this.stage.camera.position.clone().applyMatrix4(this.skin.uniforms.toCell.value as THREE.Matrix4);
    const { nx, ny, nz } = this.tunnel.box;
    const a = CUTS[look.cut];
    return eye.getComponent(a) < look.cutAt * [nx, ny, nz][a];
  }

  /** Put the nozzles where they are asked for. */
  private setRake(kind: RakeKind, smoke: Smoke): void {
    const key = [kind, smoke.lines, smoke.place.toFixed(3), smoke.style === 'off'].join();
    if (key === this.rakeKey) return;
    this.rakeKey = key;
    const { box, shape, model } = this.tunnel;
    const { nx, ny, nz, cell, pivot } = box;
    const floored = shape.floor !== undefined;
    // round the body, not over the whole width of the tunnel
    const e = new THREE.Box3().setFromObject(model.group);
    const k = 1 / (this.world.scale.x * cell);
    const tall = Math.min(ny * (floored ? 0.92 : 0.86), (e.max.y - e.min.y) * k * 1.35 + 3);
    const wide = Math.min(nz * 0.9, (e.max.z - e.min.z) * k * 1.25 + 3);
    const mid = ((e.max.y + e.min.y) / 2 - this.world.position.y) * k + pivot[1];
    const low = floored && shape.floor === 0 ? 1.2 : Math.max(1, mid - tall / 2);
    const high = Math.min(ny - 1, low + tall);
    const at: [number, number][] = [];
    const n = Math.min(MOST_NOZZLES, smoke.lines);
    if (kind === 'upright') for (let i = 0; i < n; i++) at.push([low + ((high - low) * (i + 0.5)) / n, nz * (0.5 + (smoke.place - 0.5) * 0.9 * (wide / nz))]);
    else if (kind === 'level') for (let i = 0; i < n; i++) at.push([low + (high - low) * smoke.place, nz / 2 + wide * ((i + 0.5) / n - 0.5)]);
    else {
      const rows = Math.max(2, Math.round(Math.sqrt((n * tall) / wide)));
      const cols = Math.max(2, Math.floor(MOST_NOZZLES / rows) < Math.round((n * 1.5) / rows) ? Math.floor(MOST_NOZZLES / rows) : Math.round((n * 1.5) / rows));
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) at.push([low + ((high - low) * (j + 0.5)) / rows, nz / 2 + wide * ((i + 0.5) / cols - 0.5)]);
    }
    const gap = kind === 'upright' ? (high - low) / n : kind === 'level' ? wide / n : 2.2;
    this.rake = { x: Math.max(3, nx * 0.03), at, gap };

    for (const o of [...this.nozzles.children]) {
      this.nozzles.remove(o);
      (o as THREE.Mesh).geometry.dispose();
    }
    if (smoke.style === 'off') return;
    const place = (g: THREE.BufferGeometry, x: number, y: number, z: number) => this.nozzles.add(new THREE.Mesh(g.translate((x - pivot[0]) * cell, (y - pivot[1]) * cell, (z - pivot[2]) * cell), this.metal));
    const r = 0.32 * cell;
    const back = this.rake.x - 3;
    for (const [y, z] of at) place(new THREE.CylinderGeometry(r * 0.75, r, 3 * cell, 8).rotateZ(-Math.PI / 2), back + 1.5, y, z);
    if (kind === 'level') place(new THREE.BoxGeometry(cell * 1.2, cell * 0.5, (wide + 1) * cell), back, at[0][0], nz / 2);
    else for (const z of new Set(at.map((v) => v[1]))) place(new THREE.BoxGeometry(cell * 1.2, (high - (floored ? 0 : low - 1)) * cell, cell * 0.5), back, (high + (floored ? 0 : low - 1)) / 2, z);
  }

  /** Bring everything up to date and draw. `steps` is how many the air has just taken. */
  draw(dt: number, steps: number, look: SolidLook): void {
    const { tunnel, stage } = this;
    const { grid, now, box } = tunnel;
    this.setRake(look.rake, look.smoke);
    const smoky = (this.smoke.points.visible = look.smoke.style !== 'off');
    if (steps > 0 && smoky) this.smoke.carry(tunnel, steps, look.smoke.style, this.rake);
    const points = this.smoke.points.material.uniforms;
    points.tall.value = stage.renderer.domElement.height;
    points.bySpeed.value = look.bySpeed;
    points.dense.value = look.rake === 'grid' ? 0.24 : 0.34;

    const m = tunnel.turn;
    this.body.quaternion.setFromRotationMatrix(new THREE.Matrix4().set(m[0], m[3], m[6], 0, m[1], m[4], m[7], 0, m[2], m[5], m[8], 0, 0, 0, 0, 1));
    // a rotor is shown at a speed the eye can follow, not at its own
    if (steps > 0) this.turns += dt * 9 * now.engine;
    tunnel.model.move(tunnel.road, this.turns, tunnel.turned);
    this.ground?.run(tunnel.road, tunnel.shape.angle?.axis === 'yaw' ? now.angle * THREE.MathUtils.DEG2RAD : 0);

    const u = this.cut.material.uniforms;
    this.cut.visible = look.picture !== 'none';
    u.picture.value = ['none', 'speed', 'pressure', 'swirl'].indexOf(look.picture);
    u.axis.value = CUTS[look.cut];
    u.at.value = look.cut === 'along' && Math.abs(look.cutAt - 0.5) < 0.01 ? 0.5 : look.cutAt;
    u.wind.value = this.skin.uniforms.wind.value = grid.wind;
    u.gust.value = this.skin.uniforms.gust.value = tunnel.gust;
    if (look.painted !== this.painted) this.paint(look.painted);

    const r = tunnel.reading();
    const reach = this.across * 0.3;
    for (const a of this.arrows) {
      const shown = look.arrows && (a.of !== 'side' || (tunnel.shape.angle?.axis === 'yaw' && Math.abs(now.angle) > 0.5));
      const v = r && shown ? r[a.of] : 0;
      a.value += (v - a.value) * 0.08;
      const s = tunnel.area / box.cell ** 2 / 200;
      const len = reach * (1 - Math.exp(-Math.abs(a.value) * Math.max(0.6, Math.min(1.4, s))));
      a.group.visible = shown && len > 0.12;
      a.shaft.scale.y = Math.max(0.01, len - 0.2);
      a.head.position.y = Math.max(0, len - 0.24);
      a.name.position.y = len + (a.of === 'lift' ? 0.24 : 0.34);
      const sign = Math.sign(a.value);
      a.group.rotation.set(a.of === 'side' ? (sign * Math.PI) / 2 : a.of === 'lift' && sign < 0 ? Math.PI : 0, 0, a.of === 'drag' ? (-sign * Math.PI) / 2 : 0);
    }
    stage.render(dt);
  }

  /** Paint the pressure on the body, or give it its own colours back. */
  private paint(on: boolean): void {
    this.painted = on;
    if (on) {
      this.body.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        this.plain.set(o, o.material);
        o.material = this.skin;
      });
    } else {
      for (const [o, m] of this.plain) o.material = m;
      this.plain.clear();
    }
  }

  /** The place in the air under the pointer, cells, if the pointer is on the cut. */
  cellUnder(x: number, y: number, look: SolidLook): [number, number, number] | null {
    if (look.picture === 'none') return null;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(x, y), this.stage.camera);
    const { nx, ny, nz } = this.tunnel.box;
    const size = [nx, ny, nz];
    const toCell = this.skin.uniforms.toCell.value as THREE.Matrix4;
    const from = ray.ray.origin.clone().applyMatrix4(toCell).toArray();
    const way = ray.ray.direction.clone().transformDirection(toCell).toArray();
    const a = CUTS[look.cut];
    const t = (look.cutAt * size[a] - from[a]) / way[a];
    if (!(t > 0)) return null;
    const p = from.map((v, i) => v + t * way[i]) as [number, number, number];
    return p.every((v, i) => v >= 0 && v < size[i]) ? p : null;
  }

  dispose(): void {
    this.paint(false);
    this.smoke.dispose();
    const groups = this.arrows.map((a) => a.group);
    this.stage.scene.remove(this.world, ...groups);
    discard(this.world, ...groups);
    this.metal.dispose();
    this.skin.dispose();
  }
}
