import { BoxGeometry, type BufferGeometry, Euler, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, type Object3D, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { MAX_TAIL } from '../src/flow/flow3d';
import { divide } from '../src/shapes/bodywork';
import { type Solid, SOLIDS } from '../src/shapes/catalogue';
import { backToBack, ex30, fromScene, golf, type Model, multivan, porsche917, type Turning, wing, wingWithWinglets } from '../src/shapes/model';
import { distanceIn, solidify } from '../src/shapes/solid';
import { winglets } from '../src/shapes/winglet';
import { boxFor, discShares, turnOf, wakeAt } from '../src/tunnel/solid';
import { discPush, dynamicPressure } from '../src/physics';
import { boundsOf, modelOf } from './help/models';

/** what is drawn, as the triangles for the air are listed */
function drawn(group: Group): number[] {
  group.updateMatrixWorld(true);
  const out: number[] = [];
  group.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) out.push(...new Vector3().fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld));
  });
  return out;
}

const models = SOLIDS.map((s) => [s.id, s, modelOf(s)] as [string, Solid, Promise<Model>]);

describe('the models', () => {
  it.each(models)('%s stands with its nose at the front, as long as the catalogue says', async (_, s, made) => {
    const model = await made;
    const { lo, hi } = boundsOf(model.triangles);
    const [long, wide] = [hi[0] - lo[0], hi[2] - lo[2]];
    // two riders are named by the length of one
    const real = s.split === undefined ? long : long - 1.84;
    expect(s.length / real).toBeGreaterThan(0.97);
    expect(s.length / real).toBeLessThan(1.03);
    // the middle is in the middle, and what has a floor stands on it
    expect(Math.abs(hi[2] + lo[2])).toBeLessThan(0.06 * wide);
    if (s.floor === 0) expect(Math.abs(lo[1])).toBeLessThan(0.05 * (hi[1] - lo[1]) + 0.02);
    if (s.split !== undefined) {
      expect(lo[0]).toBeLessThan(s.split);
      expect(hi[0]).toBeGreaterThan(s.split);
    }
  });

  it.each(models.filter(([, s]) => s.angle?.axis === 'yaw'))('%s stays clear of the walls when it is turned', async (_, s, made) => {
    const model = await made;
    const box = boxFor(s, model, 240_000);
    const half = (box.nz * box.cell) / 2;
    const { lo, hi } = boundsOf(model.triangles);
    for (const angle of [s.angle!.min, s.angle!.max]) {
      const t = turnOf('yaw', angle);
      const out = Math.max(...[lo[0], hi[0]].flatMap((x) => [lo[2], hi[2]].map((z) => Math.abs(x * t[2] + z * t[8]))));
      // some room has to be left for the air to get past
      expect(out / half).toBeLessThan(0.9);
    }
  });

  it('bends the ends of the wing up, the right way out, and changes nothing else', () => {
    const [plain, bent] = [wing(1, 3), wingWithWinglets(1, 3)].map((m) => m.triangles);
    const { lo, hi } = boundsOf(bent);
    expect(hi[1]).toBeCloseTo(0.45, 1);
    expect(hi[2]).toBeCloseTo(1.77, 1);
    expect(lo[1]).toBeCloseTo(boundsOf(plain).lo[1], 2);
    /** m3, less than zero for a part that is inside out */
    const volume = (g: BufferGeometry) => {
      const p = g.getAttribute('position');
      const at = (i: number) => new Vector3().fromBufferAttribute(p, i);
      let v = 0;
      for (let i = 0; i < p.count; i += 3) v += at(i).dot(at(i + 1).cross(at(i + 2))) / 6;
      return v;
    };
    for (const g of winglets(1, 3)) {
      expect(volume(g)).toBeGreaterThan(0.02);
      expect(volume(g)).toBeLessThan(0.04);
    }
  });

  it.each([['wing', wing(1, 3)], ['wing with winglets', wingWithWinglets(1, 3)]] as const)('knows where the tail of the %s runs, and which way it points', (_, { tail, triangles }) => {
    expect(tail!.length).toBeGreaterThan(1);
    expect(tail!.length).toBeLessThanOrEqual(MAX_TAIL);
    const { lo, hi } = boundsOf(triangles);
    expect(tail![0].at[2]).toBeCloseTo(lo[2], 1);
    expect(tail![tail!.length - 1].at[2]).toBeCloseTo(hi[2], 1);
    for (const [i, { at, across }] of tail!.entries()) {
      // there is a corner of the model there, and none further back
      let nearest = Infinity;
      for (let k = 0; k < triangles.length; k += 3) nearest = Math.min(nearest, Math.hypot(triangles[k] - at[0], triangles[k + 1] - at[1], triangles[k + 2] - at[2]));
      expect(nearest).toBeLessThan(0.02);
      expect(at[0]).toBeCloseTo(hi[0], 2);
      // the middle of the wing slopes down to its tail, and across is at right angles to that, and to the tail itself
      expect(across[0]).toBeCloseTo(0.133, 2);
      expect(Math.hypot(across[1], across[2])).toBeCloseTo(1);
      const next = tail![i + 1];
      if (next) {
        const along = new Vector3(...next.at).sub(new Vector3(...at)).normalize();
        const way = new Vector3(...across).add(new Vector3(...next.across)).normalize();
        expect(Math.abs(along.dot(way))).toBeLessThan(0.01);
      }
    }
  });

  it('puts both wings with ends in tunnels of the same size, with the same grid', async () => {
    const [a, b] = await Promise.all(['wing3', 'winglet'].map(async (id) => {
      const [, s, made] = models.find((m) => m[0] === id)!;
      return boxFor(s, await made, 240_000);
    }));
    expect(b.cell / a.cell).toBeCloseTo(1, 2);
    expect([b.nx, b.ny, b.nz].map((n, i) => Math.abs(n - [a.nx, a.ny, a.nz][i]) <= 1)).toEqual([true, true, true]);
  });

  it('counts every one of a set of copies', () => {
    const many = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial(), 3);
    [0, 5, 10].forEach((x, i) => many.setMatrixAt(i, new Matrix4().makeTranslation(x, 0, 0)));
    const holder = new Group();
    holder.position.y = 2;
    holder.add(many);
    const scene = new Group();
    scene.add(holder);
    const { lo, hi } = boundsOf(fromScene(scene).triangles);
    expect(lo).toEqual([-0.5, 1.5, -0.5]);
    expect(hi).toEqual([10.5, 2.5, 0.5]);
  });

  it.each([
    ['Golf', golf, { length: 4.284, width: 1.789, mirrors: 2.073, height: 1.456, wheels: 2.636 }],
    ['EX30', ex30, { length: 4.233, width: 1.838, mirrors: 2.032, height: 1.555, wheels: 2.65 }],
    ['Multivan', multivan, { length: 4.973, width: 1.941, mirrors: 2.252, height: 1.907, wheels: 3.124 }],
  ] as const)('%s has the size that its maker gives', (_, make, size) => {
    const { triangles, turning } = make();
    expect(triangles.every(Number.isFinite)).toBe(true);
    const { lo, hi } = boundsOf(triangles);
    const near = (here: number, real: number, by: number) => expect(Math.abs(here - real), `${here} for ${real}`).toBeLessThan(by);
    // bumpers and badges stand out a little
    near(hi[0] - lo[0], size.length, 0.025);
    near(hi[2] - lo[2], size.mirrors, 0.012);
    near(turning[2].at[0] - turning[0].at[0], size.wheels, 0.002);
    // the roof without the aerial on it, and the body below the mirrors
    let [roof, side] = [0, 0];
    for (let i = 0; i < triangles.length; i += 3) {
      if (triangles[i] > 0.3 && triangles[i] < 1) roof = Math.max(roof, triangles[i + 1]);
      if (triangles[i + 1] < 0.8) side = Math.max(side, triangles[i + 2]);
    }
    near(roof, size.height, 0.006);
    near(2 * side, size.width, 0.03);
  });

  it('Porsche 917 K has the size that is published, and larger wheels at the back', () => {
    const { triangles, turning } = porsche917();
    expect(triangles.every(Number.isFinite)).toBe(true);
    const { lo, hi } = boundsOf(triangles);
    expect(Math.abs(hi[0] - lo[0] - 4.12)).toBeLessThan(0.01);
    expect(Math.abs(hi[1] - 0.94)).toBeLessThan(0.005);
    expect(Math.abs(hi[2] - lo[2] - 1.98)).toBeLessThan(0.01);
    // all four stand on the road
    expect(lo[1]).toBeCloseTo(0, 3);
    for (const w of turning) expect(w.at[1]).toBe(w.radius);
    expect(turning[2].at[0] - turning[0].at[0]).toBeCloseTo(2.3, 6);
    expect(turning[2].radius).toBeGreaterThan(turning[0].radius);
  });

  it.each([['Golf', golf, 2.21], ['EX30', ex30, 2.43], ['Porsche 917 K', porsche917, 1.546]] as const)('%s shows the wind as large a front as the real one', (_, make, area) => {
    const here = solidify(make().triangles, 0.05).frontal;
    expect(here / area).toBeGreaterThan(0.97);
    expect(here / area).toBeLessThan(1.03);
  });

  it('cuts a body of two colours along a line, and loses nothing', () => {
    const whole = new BoxGeometry(2, 1, 1, 3, 3, 3);
    const parts = divide(whole, (x, y) => y - 0.3 * x - 0.1);
    const area = (g: BufferGeometry) => {
      const p = (g.index ? g.toNonIndexed() : g).getAttribute('position');
      let sum = 0;
      for (let i = 0; i < p.count; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(p, i + k));
        sum += b.sub(a).cross(c.sub(a)).length() / 2;
      }
      return sum;
    };
    expect(area(parts[0]) + area(parts[1])).toBeCloseTo(area(whole), 6);
    parts.forEach((g, k) => {
      const p = g.getAttribute('position');
      expect(p.count).toBeGreaterThan(0);
      for (let i = 0; i < p.count; i++) expect((p.getY(i) - 0.3 * p.getX(i) - 0.1) * (k ? -1 : 1)).toBeGreaterThan(-1e-6);
    });
  });

  it('turns the wheels of the car the way it drives', () => {
    const model = golf();
    const at = (road: number) => {
      model.move(road, 0, 0);
      model.group.updateMatrixWorld(true);
      // a mark on top of the front wheel at the right
      const wheel = model.group.children.find((o) => o.position.z > 0.5 && o.position.x < 0)!;
      return wheel.localToWorld(new Vector3(0, 0.3, 0));
    };
    const [before, after] = [at(0), at(0.05)];
    // the nose is at -x: the top of a wheel moves forward
    expect(after.x).toBeLessThan(before.x);
  });

  it.each([['steam', 6], ['tgv', 8], ['truck', 4]] as const)('every wheel of the %s turns, as fast as the ground passes under it', async (id, count) => {
    const model = await models.find((m) => m[0] === id)![2];
    const wheels: { node: Object3D; radius: number }[] = [];
    model.group.traverse((o) => {
      const { spin } = o.userData as { spin?: { radius: number } };
      if (spin && o.getWorldPosition(new Vector3()).y < 1.3 * spin.radius) wheels.push({ node: o, radius: spin.radius });
    });
    expect(wheels.length).toBe(count);
    expect(model.turning.length).toBe(count);
    const road = 0.001;
    // where a wheel touches the ground it goes along with it, to the back
    model.move(0, 0, 0);
    model.group.updateMatrixWorld(true);
    const marks = wheels.map(({ node, radius }) => {
      const low = node.getWorldPosition(new Vector3());
      low.y -= radius;
      return { node, low, own: node.worldToLocal(low.clone()) };
    });
    model.move(road, 0, 0);
    model.group.updateMatrixWorld(true);
    for (const { node, low, own } of marks) expect((node.localToWorld(own).x - low.x) / road).toBeCloseTo(1, 3);
    model.move(0, 0, 0);
  });
});

describe('two vehicles back to back', () => {
  /** a low nose at the front, a tall back, a lump on the right side only, and one wheel at the left */
  const vehicle = () => {
    const group = new Group();
    const parts: [number, number, number, number, number, number][] = [
      [2, 1, 2, -2, 0.5, 0],
      [3, 3, 2, 0.5, 1.5, 0],
      [0.6, 0.6, 0.8, -1, 2, 1.2],
    ];
    for (const [w, h, d, x, y, z] of parts) group.add(new Mesh(new BoxGeometry(w, h, d).translate(x, y, z), new MeshBasicMaterial()));
    const road: number[] = [];
    const model: Model = { group, triangles: new Float32Array(drawn(group)), turning: [{ kind: 'wheel', at: [-2, 0.4, 0.8], radius: 0.4, half: 0.1 }], move: (r) => road.push(r) };
    return { model, road };
  };
  const [a, b] = [vehicle(), vehicle()];
  const train = backToBack(a.model, b.model, { gap: 0.6, width: 1.6, bottom: 0.5, top: 2.5 });

  it('have a nose at each end and are as long as both and the gap', () => {
    const { lo, hi } = boundsOf(train.triangles);
    expect(lo[0]).toBeCloseTo(-5.3);
    expect(hi[0]).toBeCloseTo(5.3);
    const high = (from: number, to: number) => Math.max(...Array.from({ length: train.triangles.length / 3 }, (_, i) => (train.triangles[i * 3] >= from && train.triangles[i * 3] <= to ? train.triangles[i * 3 + 1] : 0)));
    expect(high(-5.4, -4)).toBeCloseTo(1);
    expect(high(4, 5.4)).toBeCloseTo(1);
  });

  it('are drawn exactly where the air meets them, bellows and all', () => {
    const seen = drawn(train.group);
    expect(seen.length).toBe(train.triangles.length);
    expect(Math.max(...seen.map((v, i) => Math.abs(v - train.triangles[i])))).toBeLessThan(1e-5);
    // the lump is on the right of each, which is on opposite sides of the train
    const { lo, hi } = boundsOf(train.triangles);
    expect([lo[2], hi[2]].map((v) => +v.toFixed(4))).toEqual([-1.6, 1.6]);
    expect(train.turning.map((t) => t.at.map((v) => +v.toFixed(6)))).toEqual([[-4.3, 0.4, 0.8], [4.3, 0.4, -0.8]]);
  });

  it('roll the same way', () => {
    train.move(3, 0, 0);
    expect([a.road, b.road]).toEqual([[3], [-3]]);
  });

  it('are one solid, with no slit between them', () => {
    const s = solidify(train.triangles, 0.3);
    expect(distanceIn(s, 0, 2, 0)).toBeLessThan(0);
    expect(distanceIn(s, 5, 2, 0)).toBeGreaterThan(0);
  });
});

describe('the box round a model', () => {
  const plain = (triangles: Float32Array, turning: Model['turning'] = []): Model => ({ group: new Group(), triangles, turning, move: () => {} });
  const body = new Float32Array(new BoxGeometry(4, 2, 2).translate(0, 2, 0).toNonIndexed().getAttribute('position').array);
  const shape = { ...SOLIDS[0], room: { front: 3, back: 9, side: 2, above: 4 } } as Solid;

  it('leaves the room that is asked for, and has about as many cells as are allowed', () => {
    const b = boxFor({ ...shape, floor: 1 }, plain(body), 200_000);
    expect(b.nx * b.cell).toBeCloseTo(3 + 4 + 9, 0);
    // from the floor, one below the model's zero, to 4 above it
    expect(b.ny * b.cell).toBeCloseTo(1 + 3 + 4, 0);
    expect(b.nz * b.cell).toBeCloseTo(2 + 4, 0);
    expect(b.pivot[0] * b.cell).toBeCloseTo(2 + 3);
    expect(b.pivot[1] * b.cell).toBeCloseTo(1);
    expect((b.nx * b.ny * b.nz) / 200_000).toBeGreaterThan(0.95);
    expect((b.nx * b.ny * b.nz) / 200_000).toBeLessThan(1.05);
    // without a floor there is as much room below
    expect(boxFor({ ...shape, floor: undefined }, plain(body), 200_000).pivot[1] * b.cell).toBeCloseTo(4 - 1, 0);
  });

  it('takes in the discs of rotors and propellers', () => {
    const rotor = boxFor({ ...shape, floor: 1 }, plain(body, [{ kind: 'rotor', at: [1, 4, 0], radius: 5, half: 0 }]), 200_000);
    expect(rotor.nx * rotor.cell).toBeCloseTo(3 + 10 + 9, 0);
    expect(rotor.nz * rotor.cell).toBeCloseTo(10 + 4, 0);
    const propeller = boxFor({ ...shape, floor: 1 }, plain(body, [{ kind: 'propeller', at: [-2, 2, 0], radius: 2.5, half: 0 }]), 200_000);
    expect(propeller.ny * propeller.cell).toBeCloseTo(1 + 4.5 + 4, 0);
    expect(propeller.nx * propeller.cell).toBeCloseTo(16, 0);
  });

  it.each(models)('%s: a cut across the wind stands behind it, not in it', async (_, s, made) => {
    const model = await made;
    const box = boxFor(s, model, 240_000);
    const { hi } = boundsOf(model.triangles);
    const x = wakeAt(s, box) * box.nx - box.pivot[0];
    expect(x * box.cell).toBeGreaterThan(hi[0]);
    expect(wakeAt(s, box)).toBeLessThan(0.95);
  });
});

describe('turning a model', () => {
  const put = (turn: number[], [x, y, z]: number[]) => [0, 1, 2].map((a) => +(turn[a] * x + turn[3 + a] * y + turn[6 + a] * z).toFixed(6) + 0);

  it('raises the nose, which is at -x', () => {
    const t = turnOf('pitch', 90);
    expect(put(t, [-1, 0, 0])).toEqual([0, 1, 0]);
    expect(put(t, [0, 0, 1])).toEqual([0, 0, 1]);
  });

  it('turns the nose to one side in a side wind, and leaves it level', () => {
    const [x, y, z] = put(turnOf('yaw', 90), [-1, 0, 0]);
    expect([Math.abs(x), y, Math.abs(z)]).toEqual([0, 0, 1]);
    expect(put(turnOf('yaw', 30), [0, 1, 0])).toEqual([0, 1, 0]);
    // the same turn as Three makes about its own axis, so that what is drawn stands where the air meets it
    const q = new Quaternion().setFromEuler(new Euler(0, Math.PI / 6, 0));
    expect(put(turnOf('yaw', 30), [-1, 0, 0])).toEqual(new Vector3(-1, 0, 0).applyQuaternion(q).toArray().map((v) => +v.toFixed(6) + 0));
  });
});

describe('the discs of propellers and rotors', () => {
  const body = new Float32Array(new BoxGeometry(1, 1, 1).toNonIndexed().getAttribute('position').array);
  const cell = 0.25;
  const box = { cell, nx: 80, ny: 60, nz: 60, pivot: [30, 30, 30] as [number, number, number] };
  const solid = solidify(body, cell);
  const turned = turnOf('pitch', 17);

  it('push as hard as they are asked to, however they lie between the cells', () => {
    const [thrust, speed, wind] = [5000, 30, 0.08];
    for (const at of [[3, 0, 0], [3.1, 0.07, -0.13]] as [number, number, number][]) {
      const [shares] = discShares([{ kind: 'propeller', at, radius: 2, half: 0 }], solid, box, turned);
      const all = discPush(thrust, speed, wind, cell, shares) * shares;
      // in the units of the grid, what a pressure of q over one square metre comes to
      expect(all / ((0.5 * wind * wind) / cell ** 2)).toBeCloseTo(thrust / dynamicPressure(speed), 6);
      // about a disc's worth of cells, two and a half deep, less towards the rim
      const cells = Math.PI * (2 / cell) ** 2 * 2.5 * (2 / 3);
      expect(shares / cells).toBeGreaterThan(0.9);
      expect(shares / cells).toBeLessThan(1.1);
    }
  });

  it('have no cells inside the body, and none twice', () => {
    const free: Turning = { kind: 'rotor', at: [0, 3, 0], radius: 2, half: 0 };
    const through: Turning = { ...free, at: [0, 0, 0] };
    const turn = turnOf('pitch', 0);
    const [a] = discShares([free], solid, box, turn);
    const [b] = discShares([through], solid, box, turn);
    expect(b).toBeLessThan(0.95 * a);
    const two = discShares([free, { ...free }], solid, box, turn);
    expect(two[0]).toBe(a);
    expect(two[1]).toBe(0);
    expect(discPush(1000, 10, 0.05, cell, 0)).toBe(0);
  });
});
