import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mesh, paint, type V3 } from './loft';
import { bikeWheel, buildCyclist, WHEEL as BIKE_WHEEL } from './cyclist';
import { buildEx30, wheel as ex30Wheel, WHEEL as EX30_WHEEL } from './ex30';
import { buildGolf, wheel as golfWheel, WHEEL as GOLF_WHEEL } from './golf';
import { buildMultivan, wheel as vanWheel, WHEEL as VAN_WHEEL } from './multivan';
import { type Loop, naca, tailSlope } from './outline';
import { buildPorsche917, FRONT, frontWheel, REAR, rearWheel } from './porsche917';
import { wingletTail, winglets } from './winglet';

/** Something that turns: a wheel, a propeller or a rotor. In metres, in the model's axes. */
export interface Turning {
  kind: 'wheel' | 'propeller' | 'rotor';
  at: V3;
  radius: number;
  /** half its width */
  half: number;
}

/** A point on the tail of a wing, in metres, and the way that is at right angles to where the tail points and to the tail itself. */
export interface Tail {
  at: V3;
  across: V3;
}

/** A solid shape as it is drawn, and as the air meets it. The nose is at -x, y is up. */
export interface Model {
  group: THREE.Group;
  /** nine numbers for each triangle, m */
  triangles: Float32Array;
  turning: Turning[];
  /** the tail of a wing from one end to the other, where the air has to leave it: see flow3d.ts */
  tail?: Tail[];
  /**
   * Put what moves where it is after this many metres of road, with the ball turned by
   * `spin` and rotors by `turns`, radians.
   */
  move(road: number, turns: number, spin: number): void;
}

/** The triangles of everything in the group but what `skip` says is not there for the air. */
function trianglesOf(group: THREE.Object3D, skip: (o: THREE.Object3D) => boolean): Float32Array {
  group.updateMatrixWorld(true);
  const chunks: Float32Array[] = [];
  let length = 0;
  const v = new THREE.Vector3();
  const m = new THREE.Matrix4();
  const visit = (o: THREE.Object3D) => {
    if (skip(o)) return;
    if (o instanceof THREE.Mesh) {
      const g = o.geometry as THREE.BufferGeometry;
      const p = g.getAttribute('position');
      const n = g.index ? g.index.count : p.count;
      const many = o instanceof THREE.InstancedMesh ? o.count : 1;
      for (let k = 0; k < many; k++) {
        if (o instanceof THREE.InstancedMesh) {
          o.getMatrixAt(k, m);
          m.premultiply(o.matrixWorld);
        } else m.copy(o.matrixWorld);
        const out = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) v.fromBufferAttribute(p, g.index ? g.index.getX(i) : i).applyMatrix4(m).toArray(out, i * 3);
        chunks.push(out);
        length += out.length;
      }
    }
    o.children.forEach(visit);
  };
  visit(group);
  const all = new Float32Array(length);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.length;
  }
  return all;
}

const nothing = () => false;

function shaded(group: THREE.Group): THREE.Group {
  group.traverse((o) => {
    if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true;
  });
  return group;
}

/** What the models exported from the other projects say about their moving parts (see tools/models/page.js). */
interface Marks {
  spin?: { radius: number };
  track?: { length: number; poses: number[][] };
  flip?: { index: number; count: number; every: number };
  rotor?: { axis: V3; way: number; radius: number };
}

const loader = new GLTFLoader();

const sceneOf = async (name: string): Promise<THREE.Group> => (await loader.loadAsync(`${import.meta.env.BASE_URL}models/${name}.glb`)).scene;

export const fromFile = async (name: string): Promise<Model> => fromScene(await sceneOf(name));

/** A train of two of the same vehicle, from one file. */
export async function trainOf(name: string, joint: Joint): Promise<Model> {
  const scene = await sceneOf(name);
  // the copy shares the shapes and the paint with the first
  const copy = scene.clone(true);
  return backToBack(fromScene(scene), fromScene(copy), joint);
}

/** What joins two vehicles, m: how far apart they are, and the size of the bellows between them. */
export interface Joint {
  gap: number;
  width: number;
  bottom: number;
  top: number;
}

/** Two vehicles on wheels coupled back to back, so that there is a nose at each end. */
export function backToBack(front: Model, rear: Model, { gap, width, bottom, top }: Joint): Model {
  let back = -Infinity;
  for (let i = 0; i < front.triangles.length; i += 3) back = Math.max(back, front.triangles[i]);
  const shift = back + gap / 2;
  front.group.position.x = -shift;
  rear.group.position.x = shift;
  rear.group.rotation.y = Math.PI;

  // folds, each a little narrower or wider than the last
  const folds = 7;
  const deep = (gap + 0.04) / folds;
  const bellows = Array.from({ length: folds }, (_, i) => {
    const inset = i % 2 ? 0.03 * width : 0;
    return new THREE.BoxGeometry(deep, top - bottom - 2 * inset, width - 2 * inset).translate((i - (folds - 1) / 2) * deep, (top + bottom) / 2, 0);
  });
  const joint = new THREE.Group();
  joint.add(mesh(bellows, paint(0x1d1f22, 0.9)));
  const group = new THREE.Group();
  group.add(front.group, rear.group, shaded(joint));

  const [a, b, c] = [front.triangles, rear.triangles, trianglesOf(joint, nothing)];
  const triangles = new Float32Array(a.length + b.length + c.length);
  for (let i = 0; i < a.length; i++) triangles[i] = i % 3 === 0 ? a[i] - shift : a[i];
  for (let i = 0; i < b.length; i++) triangles[a.length + i] = i % 3 === 0 ? shift - b[i] : i % 3 === 1 ? b[i] : -b[i];
  triangles.set(c, a.length + b.length);
  return {
    group,
    triangles,
    turning: [...front.turning.map((t) => ({ ...t, at: [t.at[0] - shift, t.at[1], t.at[2]] as V3 })), ...rear.turning.map((t) => ({ ...t, at: [shift - t.at[0], t.at[1], -t.at[2]] as V3 }))],
    move(road, turns, spin) {
      front.move(road, turns, spin);
      // this one runs backwards
      rear.move(-road, turns, spin);
    },
  };
}

/** A model from one of the files, with its moving parts as they are marked in it. */
export function fromScene(scene: THREE.Group): Model {
  const group = new THREE.Group();
  group.add(scene);
  group.updateMatrixWorld(true);

  const movers: ((road: number, turns: number) => void)[] = [];
  const turning: Turning[] = [];
  const blades = new Set<THREE.Object3D>();
  scene.traverse((o) => {
    const marks = o.userData as Marks;
    const at = o.getWorldPosition(new THREE.Vector3());
    if (marks.spin) {
      const start = o.quaternion.clone();
      const { radius } = marks.spin;
      const turn = new THREE.Quaternion();
      const z = new THREE.Vector3(0, 0, 1);
      // rolling towards -x, a wheel turns anticlockwise seen from +z
      movers.push((road) => o.quaternion.copy(turn.setFromAxisAngle(z, road / radius)).multiply(start));
      const box = new THREE.Box3().setFromObject(o);
      const half = (box.max.z - box.min.z) / 2;
      // gears and brake discs turn too, but not where the air could tell
      if (radius > 0 && box.min.y < radius * 0.3) turning.push({ kind: 'wheel', at: [at.x, at.y, (box.max.z + box.min.z) / 2], radius, half });
    }
    if (marks.track) {
      const { length, poses } = marks.track;
      const [a, b] = [new THREE.Quaternion(), new THREE.Quaternion()];
      movers.push((road) => {
        const t = (((road / length) % 1) + 1) % 1;
        const i = Math.floor(t * poses.length) % poses.length;
        const p = poses[i];
        const q = poses[(i + 1) % poses.length];
        const k = t * poses.length - Math.floor(t * poses.length);
        o.position.set(p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k);
        o.quaternion.slerpQuaternions(a.set(p[3], p[4], p[5], p[6]), b.set(q[3], q[4], q[5], q[6]), k);
      });
    }
    if (marks.flip) {
      const { index, count, every } = marks.flip;
      movers.push((road) => (o.visible = Math.floor((((road / every) % 1) + 1) * count) % count === index));
      if (index > 0) blades.add(o);
    }
    if (marks.rotor) {
      const start = o.quaternion.clone();
      const { axis, way, radius } = marks.rotor;
      const turn = new THREE.Quaternion();
      const about = new THREE.Vector3(...axis);
      movers.push((_, turns) => o.quaternion.copy(turn.setFromAxisAngle(about, way * turns)).multiply(start));
      turning.push({ kind: Math.abs(axis[1]) > 0.5 ? 'rotor' : 'propeller', at: at.toArray() as V3, radius, half: 0 });
      blades.add(o);
    }
  });
  const triangles = trianglesOf(group, (o) => blades.has(o));
  return { group: shaded(group), triangles, turning, move: (road, turns) => movers.forEach((f) => f(road, turns)) };
}

/** Two wheels, one on either side. */
interface Axle {
  make: () => THREE.Group;
  x: number;
  z: number;
  r: number;
  width: number;
}

/** A body on its wheels. */
function onAxles(group: THREE.Group, axles: readonly Axle[]): Model {
  const wheels: { group: THREE.Group; r: number }[] = [];
  const turning: Turning[] = [];
  for (const { make, x, z, r, width } of axles)
    for (const s of [1, -1]) {
      const w = make();
      w.position.set(x, r, s * z);
      group.add(w);
      wheels.push({ group: w, r });
      turning.push({ kind: 'wheel', at: [x, r, s * z], radius: r, half: width / 2 });
    }
  return { group: shaded(group), triangles: trianglesOf(group, nothing), turning, move: (road) => wheels.forEach((w) => (w.group.rotation.z = road / w.r)) };
}

/** A body on four wheels, all of them alike. */
const onWheels = (group: THREE.Group, make: () => THREE.Group, { front, rear, ...wheel }: typeof GOLF_WHEEL): Model => onAxles(group, [front, rear].map((x) => ({ make, x, ...wheel })));

export const golf = (): Model => onWheels(buildGolf(), golfWheel, GOLF_WHEEL);

export const ex30 = (): Model => onWheels(buildEx30(), ex30Wheel, EX30_WHEEL);

export const multivan = (): Model => onWheels(buildMultivan(), vanWheel, VAN_WHEEL);

export const porsche917 = (): Model => onAxles(buildPorsche917(), [{ make: frontWheel, ...FRONT }, { make: rearWheel, ...REAR }]);

/** One rider, or several one behind the other. */
export function cyclists(places: readonly { x: number; shirt: number }[]): Model {
  const group = new THREE.Group();
  const wheels: THREE.Group[] = [];
  const turning: Turning[] = [];
  const riders = places.map(({ x, shirt }, i) => {
    const { group: g, rider } = buildCyclist(shirt);
    g.position.x = x;
    group.add(g);
    for (const at of [BIKE_WHEEL.front, BIKE_WHEEL.rear]) {
      const w = bikeWheel();
      w.position.set(at, BIKE_WHEEL.r, 0);
      g.add(w);
      wheels.push(w);
      turning.push({ kind: 'wheel', at: [x + at, BIKE_WHEEL.r, 0], radius: BIKE_WHEEL.r, half: 0.02 });
    }
    return { rider, start: 1.2 + i * 1.1 };
  });
  return {
    group: shaded(group),
    triangles: trianglesOf(group, nothing),
    turning,
    move(road) {
      for (const w of wheels) w.rotation.z = road / BIKE_WHEEL.r;
      // 6.4 m to a turn of the cranks
      for (const r of riders) r.rider.pedal(r.start + (road / 6.4) * 2 * Math.PI);
    },
  };
}

export function ball(radius: number): Model {
  const group = new THREE.Group();
  const inner = new THREE.Group();
  const parts: [THREE.BufferGeometry[], THREE.BufferGeometry[]] = [[], []];
  // slices like those of a beach ball, so that it shows when it turns
  for (let i = 0; i < 8; i++) parts[i % 2].push(new THREE.SphereGeometry(radius, 10, 40, (i / 8) * 2 * Math.PI, Math.PI / 4).rotateX(Math.PI / 2));
  inner.add(mesh(parts[0], paint(0xe9ecef, 0.35)), mesh(parts[1], paint(0x2f6db5, 0.35)));
  group.add(inner);
  return {
    group: shaded(group),
    triangles: trianglesOf(group, nothing),
    turning: [{ kind: 'wheel', at: [0, 0, 0], radius, half: radius }],
    move: (_, __, spin) => (inner.rotation.z = spin),
  };
}

export function cube(side: number): Model {
  const group = new THREE.Group();
  group.add(mesh([new THREE.BoxGeometry(side, side, side)], paint(0xb98a4e, 0.7)));
  return { group: shaded(group), triangles: trianglesOf(group, nothing), turning: [], move: () => {} };
}

const WING = 0x46698c;
const TIP = 0xc9792b;

/** A flat shape drawn out across the tunnel. */
export function drawnOut(loop: Loop, span: number, color = WING): Model {
  const shape = new THREE.Shape(loop.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: span, bevelEnabled: false }).translate(0, 0, -span / 2);
  const group = new THREE.Group();
  group.add(mesh([g], paint(color, 0.3, 0.1)));
  // coloured tips, where the air spills round
  const tip = (z: number) => new THREE.ExtrudeGeometry(shape, { depth: span * 0.03, bevelEnabled: false }).scale(1.004, 1.02, 1).translate(0, 0, z);
  group.add(mesh([tip(-span / 2 - 0.002), tip(span / 2 - span * 0.03 + 0.002)], paint(TIP, 0.35)));
  return { group: shaded(group), triangles: trianglesOf(group, nothing), turning: [], move: () => {} };
}

const wingSection = (chord: number): Loop => naca(0.04, 0.4, 0.12, 40).map(([x, y]) => [x * chord, y * chord] as const);

/** The tail of a level wing with that section, from left to right. */
const wingTail = (chord: number, span: number): Tail[] => [-1, 1].map((side) => ({ at: [0.75 * chord, 0, (side * span) / 2], across: [-tailSlope(0.04, 0.4), 1, 0] }));

export const wing = (chord: number, span: number): Model => ({ ...drawnOut(wingSection(chord), span), tail: wingTail(chord, span) });

/** The same wing with its ends bent up. */
export function wingWithWinglets(chord: number, span: number): Model {
  const shape = new THREE.Shape(wingSection(chord).map(([x, y]) => new THREE.Vector2(x, y)));
  const group = new THREE.Group();
  group.add(mesh([new THREE.ExtrudeGeometry(shape, { depth: span, bevelEnabled: false }).translate(0, 0, -span / 2)], paint(WING, 0.3, 0.1)));
  group.add(mesh(winglets(chord, span), paint(TIP, 0.35)));
  return { group: shaded(group), triangles: trianglesOf(group, nothing), turning: [], tail: [...wingletTail(chord, span, -1).reverse(), ...wingletTail(chord, span, 1)], move: () => {} };
}
