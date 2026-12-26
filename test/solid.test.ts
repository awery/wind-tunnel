import { BoxGeometry, type BufferGeometry, SphereGeometry } from 'three';
import { describe, expect, it } from 'vitest';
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

  it.each([0, 20, 45, 70, 90])('keeps a thin sheet at %s°, just thick enough to hold the air wherever it lies', (degrees) => {
    const cell = 0.1;
    const a = (degrees * Math.PI) / 180;
    for (const off of [0, 0.017, 0.031, 0.049]) {
      const s = solidify(triangles(new BoxGeometry(2, 0.01, 2).rotateZ(a).translate(off, off * 1.7, 0)), cell);
      // along the line across the sheet: how far it reaches
      const at = (d: number, along: number) => distanceIn(s, off - d * Math.sin(a) + along * Math.cos(a), off * 1.7 + d * Math.cos(a) + along * Math.sin(a), 0.13);
      for (const along of [-0.5, 0, 0.37]) {
        let thick = 0;
        for (let d = -0.2; d < 0.2; d += 0.002) if (at(d, along) < 0) thick += 0.002;
        // about one cell, so that hardly any way from one cell to the next gets past it
        expect(thick / cell).toBeGreaterThan(0.9);
        expect(thick / cell).toBeLessThan(1.35);
        expect(at(0.13, along)).toBeGreaterThan(0);
        expect(at(-0.13, along)).toBeGreaterThan(0);
      }
    }
  });

  it('closes gaps that are too narrow for the air, and leaves wider ones', () => {
    const cell = 0.1;
    const two = (gap: number) => solidify(triangles(new BoxGeometry(1, 1, 1).translate(-0.5 - gap / 2, 0, 0), new BoxGeometry(1, 1, 1).translate(0.5 + gap / 2, 0, 0)), cell);
    expect(distanceIn(two(0.08), 0, 0, 0)).toBeLessThan(0);
    expect(distanceIn(two(0.35), 0, 0, 0)).toBeGreaterThan(0.1);
  });

  it('fills a body that is hollow and open below', () => {
    const wall = (w: number, h: number, d: number, x: number, y: number, z: number) => new BoxGeometry(w, h, d).translate(x, y, z);
    const s = solidify(triangles(wall(2, 0.05, 2, 0, 1, 0), wall(0.05, 1, 2, -1, 0.5, 0), wall(0.05, 1, 2, 1, 0.5, 0), wall(2, 1, 0.05, 0, 0.5, -1), wall(2, 1, 0.05, 0, 0.5, 1)), 0.1);
    expect(distanceIn(s, 0, 0.5, 0)).toBeLessThan(-0.3);
    expect(s.volume).toBeGreaterThan(3.8);
  });

  it('closes the air off under what hangs low, and does not count what goes on below the floor', () => {
    const cell = 0.4;
    // a body of 4 x 1.5 x 2 m on the floor
    const s = solidify(triangles(new BoxGeometry(4, 1.5, 2).translate(0, 0.75, 0)), cell, 0.6);
    expect(s.frontal / 3).toBeGreaterThan(0.93);
    expect(s.frontal / 3).toBeLessThan(1.07);
    expect(s.volume / 12).toBeGreaterThan(0.9);
    expect(s.volume / 12).toBeLessThan(1.12);
    // the same half a metre up: with a skirt lower than that there is air under it, with a higher one there is not
    const up = triangles(new BoxGeometry(4, 1.5, 2).translate(0, 1.25, 0));
    expect(distanceIn(solidify(up, 0.2, 0.3), 0, 0.2, 0)).toBeGreaterThan(0);
    expect(distanceIn(solidify(up, 0.2, 0.8), 0, 0.2, 0)).toBeLessThan(0);
    expect(solidify(up, 0.2, 0.8).frontal / 4).toBeGreaterThan(0.95);
    expect(solidify(up, 0.2, 0.8).frontal / 4).toBeLessThan(1.05);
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
