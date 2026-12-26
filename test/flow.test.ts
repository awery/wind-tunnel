import { describe, expect, it } from 'vitest';
import { hush } from '../src/flow/flow2d';
import { layout } from '../src/flow/flow3d';
import { along, type Lattice, PLANE, signed, SPACE } from '../src/flow/lattice';

const sum = (l: Lattice, f: (d: readonly number[]) => number) => l.c.reduce((s, d, i) => s + l.w[i] * f(d), 0);

describe.each([
  ['in a plane', PLANE, 9, 2],
  ['in space', SPACE, 19, 3],
] as const)('the lattice %s', (_, l, count, dimensions) => {
  it('has the moments that make it behave like air', () => {
    expect(l.c.length).toBe(count);
    expect(sum(l, () => 1)).toBeCloseTo(1, 12);
    for (let a = 0; a < dimensions; a++) {
      expect(sum(l, (d) => d[a])).toBeCloseTo(0, 12);
      for (let b = 0; b < dimensions; b++) {
        expect(sum(l, (d) => d[a] * d[b])).toBeCloseTo(a === b ? 1 / 3 : 0, 12);
        expect(sum(l, (d) => d[a] ** 2 * d[b] ** 2)).toBeCloseTo(a === b ? 1 / 3 : 1 / 9, 12);
      }
    }
  });

  it('knows the way back and the way off a mirror', () => {
    l.c.forEach((d, i) => {
      const back = l.c[l.opposite[i]];
      expect(d.every((v, k) => v + back[k] === 0)).toBe(true);
      const off = l.c[l.mirrored(i, 1)];
      expect(off[0]).toBe(d[0]);
      expect(off[1] + d[1]).toBe(0);
      expect(off[2]).toBe(d[2]);
    });
  });
});

describe('pieces of shader', () => {
  it('writes sums', () => {
    expect(signed([[1, 'a'], [0, 'b'], [-1, 'c']])).toBe('a-c');
    expect(signed([[-1, 'a']])).toBe('-a');
    expect(signed([[0, 'a']])).toBe('0.0');
    expect(along([1, -1, 0], 's')).toBe('sxx+syy-2.0*sxy');
  });
});

describe('silencing the bang at the start', () => {
  it('fades to nothing after three periods and stays there', () => {
    expect(hush(400, 0)).toBeCloseTo(8 / 400);
    expect(hush(400, 600)).toBeLessThan(hush(400, 0));
    expect(hush(400, 600)).toBeGreaterThan(0);
    expect(hush(400, 1200)).toBeCloseTo(0);
    expect(hush(400, 1e6)).toBeCloseTo(0);
  });
});

describe('slices of a box laid out in a picture', () => {
  it('all have a place, and the picture is no larger than the card allows', () => {
    for (const [nx, ny, nz, largest] of [[104, 40, 57, 4096], [176, 64, 107, 4096], [300, 120, 90, 2048], [96, 32, 4, 4096]]) {
      const { cols, rows } = layout(nx, ny, nz, largest);
      expect(cols * rows).toBeGreaterThanOrEqual(nz);
      expect((cols * rows) / nz).toBeLessThan(1.2);
      expect(cols * nx).toBeLessThanOrEqual(largest);
      expect(rows * ny).toBeLessThanOrEqual(largest);
    }
  });
});
