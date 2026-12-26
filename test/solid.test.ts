import { BoxGeometry, type BufferGeometry, Group, SphereGeometry, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { backToBack, type Model } from '../src/shapes/model';
import { closeBelow, distanceIn, fillHollows, solidify } from '../src/shapes/solid';

const triangles = (...parts: BufferGeometry[]): Float32Array => {
  const all = parts.flatMap((g) => Array.from(g.toNonIndexed().getAttribute('position').array));
  return new Float32Array(all);
};

describe('a model turned into a solid', () => {
  it('finds the size of a cube', () => {
    const s = solidify(triangles(new BoxGeometry(1, 1, 1)), 0.1);
    expect(s.frontal).toBeGreaterThan(0.95);
    expect(s.frontal).toBeLessThan(1.1);
    expect(s.volume).toBeGreaterThan(0.9);
    expect(s.volume).toBeLessThan(1.15);
    expect(distanceIn(s, 0, 0, 0)).toBeCloseTo(-0.5, 1);
    expect(distanceIn(s, 0.6, 0, 0)).toBeCloseTo(0.1, 1);
  });

  it('finds the size of a ball', () => {
    const s = solidify(triangles(new SphereGeometry(0.5, 48, 32)), 0.06);
    expect(Math.abs(s.frontal / (Math.PI / 4) - 1)).toBeLessThan(0.04);
    expect(Math.abs(s.volume / (Math.PI / 6) - 1)).toBeLessThan(0.06);
  });

  it('takes loose parts that overlap for one body', () => {
    const one = solidify(triangles(new BoxGeometry(2, 1, 1)), 0.1);
    const two = solidify(triangles(new BoxGeometry(1.2, 1, 1).translate(-0.4, 0, 0), new BoxGeometry(1.2, 1, 1).translate(0.4, 0, 0)), 0.1);
    expect(two.volume).toBeCloseTo(one.volume, 1);
    expect(distanceIn(two, 0, 0, 0)).toBeLessThan(-0.3);
  });

  it('leaves out wires that the grid would make many times too thick', () => {
    const cell = 0.1;
    const body = solidify(triangles(new BoxGeometry(1, 1, 1)), cell);
    const wired = solidify(triangles(new BoxGeometry(1, 1, 1), new BoxGeometry(0.01, 2, 0.01).translate(0, 1, 0)), cell);
    expect(distanceIn(wired, 0, 1.5, 0)).toBeGreaterThan(cell);
    expect(wired.frontal).toBeCloseTo(body.frontal, 1);
  });

  it('keeps a thin sheet, just thick enough to hold the air', () => {
    const cell = 0.1;
    const s = solidify(triangles(new BoxGeometry(2, 0.01, 2)), cell);
    expect(distanceIn(s, 0, 0, 0)).toBeLessThan(0);
    expect(distanceIn(s, 0, cell * 1.2, 0)).toBeGreaterThan(0);
  });
});

describe('filling', () => {
  const size = [7, 7, 7] as const;
  const at = (x: number, y: number, z: number) => (z * 7 + y) * 7 + x;
  /** a box without a bottom, walls one cube thick */
  const lid = () => {
    const full = new Uint8Array(343);
    for (let z = 1; z < 6; z++) for (let y = 1; y < 6; y++) for (let x = 1; x < 6; x++) if (x === 1 || x === 5 || z === 1 || z === 5 || y === 5) full[at(x, y, z)] = 1;
    return full;
  };

  it('fills what is open below', () => {
    const full = lid();
    fillHollows(full, size);
    expect(full[at(3, 2, 3)]).toBe(1);
    expect(full[at(3, 0, 3)]).toBe(0);
    expect(full[at(0, 3, 3)]).toBe(0);
  });

  it('leaves a tunnel open at one end alone', () => {
    const full = lid();
    for (let z = 2; z < 5; z++) for (let y = 1; y < 5; y++) full[at(5, y, z)] = 0;
    fillHollows(full, size);
    expect(full[at(3, 2, 3)]).toBe(0);
  });

  it('closes the space under what hangs low, and only there', () => {
    const full = new Uint8Array(343);
    full[at(2, 2, 3)] = 1;
    full[at(4, 5, 3)] = 1;
    closeBelow(full, size, 4);
    expect([0, 1].map((y) => full[at(2, y, 3)])).toEqual([1, 1]);
    expect([0, 1, 2, 3, 4].map((y) => full[at(4, y, 3)])).toEqual([0, 0, 0, 0, 0]);
    expect(full[at(3, 0, 3)]).toBe(0);
  });
});

describe('two vehicles back to back', () => {
  const car = () => {
    const road: number[] = [];
    // a low nose at the front, a tall back, and one wheel left of the middle
    const shape = triangles(new BoxGeometry(2, 1, 2).translate(-2, 0.5, 0), new BoxGeometry(3, 3, 2).translate(0.5, 1.5, 0));
    const model: Model = { group: new Group(), triangles: shape, turning: [{ kind: 'wheel', at: [-2, 0.4, 0.8], radius: 0.4, half: 0.1 }], move: (r) => road.push(r) };
    return { model, road };
  };
  const [a, b] = [car(), car()];
  const train = backToBack(a.model, b.model, 0.6);

  it('have a nose at each end and are as long as both and the gap', () => {
    const x = Array.from(train.triangles).filter((_, i) => i % 3 === 0);
    expect(Math.min(...x)).toBeCloseTo(-5.3);
    expect(Math.max(...x)).toBeCloseTo(5.3);
    const high = (from: number, to: number) => Math.max(...Array.from({ length: train.triangles.length / 3 }, (_, i) => (train.triangles[i * 3] >= from && train.triangles[i * 3] <= to ? train.triangles[i * 3 + 1] : 0)));
    expect(high(-5.4, -4)).toBeCloseTo(1);
    expect(high(4, 5.4)).toBeCloseTo(1);
  });

  it('are drawn where the air meets them', () => {
    train.group.updateMatrixWorld(true);
    const [front, rear] = train.group.children;
    expect(front.localToWorld(new Vector3(-3, 0, 1)).toArray().map((v) => +v.toFixed(6))).toEqual([-5.3, 0, 1]);
    expect(rear.localToWorld(new Vector3(-3, 0, 1)).toArray().map((v) => +v.toFixed(6))).toEqual([5.3, 0, -1]);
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
