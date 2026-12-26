import { describe, expect, it } from 'vitest';
import { areaOf, distanceAt, distanceField, ellipse, extentOf, naca, radiusOf, rectangle, turned } from '../src/shapes/outline';

describe('outlines', () => {
  it('measures distance to a square, negative inside', () => {
    const box = [rectangle(2, 2)];
    expect(distanceAt(box, 0, 0)).toBeCloseTo(-1);
    expect(distanceAt(box, 3, 0)).toBeCloseTo(2);
    expect(distanceAt(box, 2, 2)).toBeCloseTo(Math.SQRT2);
    expect(distanceAt(box, 0.9, 0)).toBeCloseTo(-0.1);
  });

  it('does not care which way round an outline is drawn', () => {
    const back = [[...rectangle(2, 2)].reverse()];
    expect(distanceAt(back, 0, 0)).toBeCloseTo(-1);
  });

  it('is inside where any of several loops is', () => {
    const two = [ellipse(1, 1, -2, 0), ellipse(1, 1, 2, 0)];
    expect(distanceAt(two, -2, 0)).toBeLessThan(0);
    expect(distanceAt(two, 2, 0)).toBeLessThan(0);
    expect(distanceAt(two, 0, 0)).toBeCloseTo(1, 2);
  });

  it('writes the field from the bottom row up', () => {
    const size = 32;
    const f = distanceField([rectangle(0.4, 0.4, 0, 0.5)], 1, size);
    const at = (x: number, y: number) => f[Math.floor(((y + 1) / 2) * size) * size + Math.floor(((x + 1) / 2) * size)];
    expect(at(0, 0.5)).toBeLessThan(0);
    expect(at(0, -0.5)).toBeGreaterThan(0);
  });

  it('makes a wing section of the right thickness and camber', () => {
    const wing = naca(0.04, 0.4, 0.12);
    const e = extentOf([wing]);
    expect(e.x1 - e.x0).toBeCloseTo(1, 1);
    // the quarter point is the origin
    expect(e.x0).toBeCloseTo(-0.25, 1);
    expect(Math.abs(areaOf(wing))).toBeCloseTo(0.0822, 2);
    const even = extentOf([naca(0, 0.4, 0.12)]);
    expect(even.y1 - even.y0).toBeCloseTo(0.12, 2);
    expect(even.y1).toBeCloseTo(-even.y0);
  });

  it('keeps area and reach when it turns a shape', () => {
    const wing = naca(0.04, 0.4, 0.12);
    const t = turned(wing, 0.7);
    expect(areaOf(t)).toBeCloseTo(areaOf(wing));
    expect(radiusOf([t])).toBeCloseTo(radiusOf([wing]));
    const [a, b] = [extentOf([t]), extentOf([wing], 0.7)];
    expect(a.y1).toBeCloseTo(b.y1);
    expect(a.x0).toBeCloseTo(b.x0);
  });
});
