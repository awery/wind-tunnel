import { describe, expect, it } from 'vitest';
import { areaOf, distanceAt, extentOf, type Loop, type Point, rectangle } from '../src/shapes/outline';
import { covered, drawingIn, even, fitted, mirrored, steady } from '../src/ui/Pad';

describe('a drawing', () => {
  it('is cut into even steps', () => {
    const p = even(rectangle(4, 2), 60);
    const steps = p.map((a, i) => Math.hypot(a[0] - p[(i + 1) % 60][0], a[1] - p[(i + 1) % 60][1]));
    expect(p.length).toBe(60);
    expect(Math.max(...steps)).toBeCloseTo(0.2, 5);
    expect(Math.min(...steps)).toBeGreaterThan(0.13);
  });

  it('loses its tremble but not its corners', () => {
    const square = even(rectangle(100, 100), 200);
    const shaky = square.map(([x, y], i) => [x + (i % 2 ? 0.3 : -0.3), y + (i % 2 ? 0.3 : -0.3)] as const);
    const smooth = steady(shaky);
    // away from the corners, where nothing is moved
    const off = (l: readonly (readonly [number, number])[]) =>
      Math.max(...l.filter(([x, y]) => Math.min(Math.abs(x), Math.abs(y)) < 44).map(([x, y]) => Math.abs(distanceAt([rectangle(100, 100)], x, y))));
    expect(off(smooth)).toBeLessThan(0.3 * off(shaky));
    const corner = Math.min(...steady(square).map(([x, y]) => Math.hypot(x - 50, y - 50)));
    expect(corner).toBeLessThan(1);
  });

  it('becomes 1 m long, upright and centred', () => {
    // on the page y counts downwards: the narrow end is at the top
    const [l] = fitted([[[100, 100], [300, 100], [260, 60]]]);
    const e = extentOf([l]);
    expect(e.x1 - e.x0).toBeCloseTo(1);
    expect(e.x0 + e.x1).toBeCloseTo(0);
    expect(e.y0 + e.y1).toBeCloseTo(0);
    expect(l[2][1]).toBeGreaterThan(l[0][1]);
  });

  it('is made to fit when it is taller than long', () => {
    const e = extentOf(fitted([rectangle(20, 200)]));
    expect(e.y1 - e.y0).toBeCloseTo(0.7);
  });
});

describe('a drawing of several parts', () => {
  it('has no hole where two parts overlap, whichever way round they were drawn', () => {
    const one = rectangle(100, 100, 0, 0);
    const other = [...rectangle(100, 100, 50, 50)].reverse();
    for (const l of fitted([one, other])) expect(areaOf(l)).toBeGreaterThan(0);
  });

  it('is measured by what it covers, also where its line crosses itself', () => {
    const eight: Loop = [[0, 0], [100, 100], [100, 0], [0, 100]];
    expect(Math.abs(areaOf(eight))).toBeLessThan(1);
    expect(covered(eight) / 5000).toBeGreaterThan(0.9);
    expect(covered(eight) / 5000).toBeLessThan(1.1);
    expect(covered(rectangle(100, 1))).toBeLessThan(400);
  });
});

describe('the same above and below', () => {
  const middle = 100;
  const same = (loops: Loop[]) => {
    for (const [x, y] of [[30, 90], [50, 60], [70, 95], [50, 20], [10, 80]]) expect(distanceAt(loops, x, y) < 0).toBe(distanceAt(loops, x, 2 * middle - y) < 0);
  };

  it('makes one shape of a line drawn over the middle, open below', () => {
    const l: Point[] = [[0, 100], [20, 60], [80, 60], [100, 100]];
    const loops = mirrored(l, middle);
    expect(loops.length).toBe(1);
    expect(extentOf(loops)).toEqual({ x0: 0, x1: 100, y0: 60, y1: 140 });
    same(loops);
    // nothing is left of the line along the middle: the inside is one piece
    expect(distanceAt(loops, 50, 100)).toBeCloseTo(-40);
  });

  it('closes a line that ends just short of the middle', () => {
    const loops = mirrored([[0, 92], [20, 60], [80, 60], [100, 95]], middle);
    expect(loops.length).toBe(1);
    expect(distanceAt(loops, 50, 100)).toBeCloseTo(-40);
  });

  it('keeps the larger half of a whole outline', () => {
    // 60 above the middle, 20 below
    const above = mirrored(rectangle(100, 80, 50, 80), middle);
    expect(extentOf(above)).toEqual({ x0: 0, x1: 100, y0: 40, y1: 160 });
    const below = mirrored(rectangle(100, 80, 50, 120), middle);
    expect(extentOf(below)).toEqual({ x0: 0, x1: 100, y0: 40, y1: 160 });
  });

  it('makes a pair of what does not touch the middle', () => {
    const loops = mirrored(rectangle(60, 20, 50, 40), middle);
    expect(loops.map((l) => extentOf([l]))).toEqual([{ x0: 20, x1: 80, y0: 30, y1: 50 }, { x0: 20, x1: 80, y0: 150, y1: 170 }]);
  });

  it('fills a hollow that closes, and keeps two humps apart', () => {
    const arch: Point[] = [[0, 120], [0, 20], [100, 20], [100, 120], [80, 120], [80, 60], [20, 60], [20, 120]];
    expect(mirrored(arch, middle).length).toBe(1);
    expect(distanceAt(mirrored(arch, middle), 50, 100)).toBeLessThan(0);
    const humps: Point[] = [[0, 110], [20, 40], [40, 110], [60, 110], [80, 40], [100, 110]];
    const loops = mirrored(humps, middle);
    expect(loops.length).toBe(2);
    expect(distanceAt(loops, 50, 100)).toBeGreaterThan(0);
    same(loops);
  });
});

describe('a drawing that was kept', () => {
  const good = fitted([rectangle(200, 80), rectangle(40, 90, 60, 0)]);

  it('comes back', () => {
    expect(drawingIn(JSON.stringify(good))).toEqual(good.map((l) => l.map((p) => [...p])));
    expect(drawingIn(JSON.stringify(fitted([rectangle(20, 300)])))).not.toBeNull();
  });

  it('is refused when it is not one', () => {
    for (const text of [null, '', 'null', '7', '{}', '[]', '[[]]', '[[[0,0],[1,0]]]', '[[["a",1],[2,3],[4,5]]]', '[[null,null,null]]', '[[[0,0,0],[1,0,0],[1,1,0]]]', '[[[0,0],[0,0],[0,0]]]', '[[[-0.5,0],[0.5,0],[0,0]]]', '[[[0,0],[1e9,0],[0,1e9]]]', '[[[5,5],[6,5],[6,5.5]]]', '[[[0,0]'])
      expect(drawingIn(text)).toBeNull();
  });
});
