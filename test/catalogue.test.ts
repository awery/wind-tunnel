import { describe, expect, it } from 'vitest';
import { drawnShape, FLATS, type Shape, shapeById, SOLIDS } from '../src/shapes/catalogue';
import { distanceAt, extentOf, rectangle } from '../src/shapes/outline';
import { EXPERIMENTS } from '../src/ui/guide';
import { even, fitted, steady } from '../src/ui/Pad';

const all: Shape[] = [...FLATS, ...SOLIDS, drawnShape([rectangle(1, 0.3)])];
const state = (s: Shape) => ({ angle: s.angle?.start ?? 0, spin: 0, reynolds: (s.speed.start * s.length) / 1.48e-5, thick: false });

describe('the catalogue', () => {
  it('gives every shape a name of its own', () => {
    expect(new Set(all.map((s) => s.id)).size).toBe(all.length);
    expect(shapeById('car')?.name).toBe('Car');
    expect(shapeById('nothing')).toBeUndefined();
  });

  it.each(all.map((s) => [s.id, s] as const))('%s starts within its ranges, and either has a figure or says why not', (_, s) => {
    for (const r of [s.speed, s.angle, s.kind === 'solid' && s.engine ? { min: 0, max: 1, start: s.engine.start } : undefined])
      if (r) {
        expect(r.start).toBeGreaterThanOrEqual(r.min);
        expect(r.start).toBeLessThanOrEqual(r.max);
      }
    const known = s.known(state(s));
    if (!known.drag && !known.lift) expect(s.unknown).toBeTruthy();
    for (const k of [known.drag, known.lift])
      if (k) {
        expect(k.low).toBeLessThanOrEqual(k.high);
        expect(k.source).toBeTruthy();
        if (k.link) expect(k.link).toMatch(/^https:/);
      }
  });

  it.each(FLATS.map((s) => [s.id, s] as const))('%s leaves the air room at every angle', (_, s) => {
    for (const a of [s.angle?.min ?? 0, 0, s.angle?.max ?? 0]) {
      const e = extentOf(s.loops, (-a * Math.PI) / 180);
      expect((e.y1 - e.y0) / s.tunnel).toBeLessThan(0.4);
    }
  });

  it.each(SOLIDS.filter((s) => s.angle?.axis === 'yaw').map((s) => [s.id, s] as const))('%s stays clear of the walls when it is turned', (_, s) => {
    const { min, max } = s.angle!;
    const out = (s.length / 2) * Math.sin((Math.max(-min, max) * Math.PI) / 180);
    expect(out).toBeLessThan(0.85 * s.room.side);
  });

  it('keeps a slot open between wing and flap', () => {
    const [main, flap] = shapeById('flap')!.kind === 'flat' ? (shapeById('flap') as (typeof FLATS)[0]).loops : [];
    const gap = Math.min(...flap.map(([x, y]) => distanceAt([main], x, y)));
    expect(gap).toBeGreaterThan(0.005);
    expect(gap).toBeLessThan(0.05);
  });

  it('has a picture for every solid shape', () => {
    const there = Object.keys(import.meta.glob('../public/thumbs/*.webp'));
    for (const s of SOLIDS) expect(there).toContain(`../public/thumbs/${s.id}.webp`);
  });
});

describe('the experiments', () => {
  it.each(EXPERIMENTS.map((e) => [e.id, e] as const))('%s asks only for what its shape can do', (_, e) => {
    for (const { set } of e.steps) {
      const s = shapeById(set.shape!)!;
      expect(s).toBeDefined();
      if (set.kmh !== undefined) {
        expect(set.kmh / 3.6).toBeGreaterThanOrEqual(s.speed.min - 1e-9);
        expect(set.kmh / 3.6).toBeLessThanOrEqual(s.speed.max + 1e-9);
      }
      if (set.angle) {
        expect(set.angle).toBeGreaterThanOrEqual(s.angle!.min);
        expect(set.angle).toBeLessThanOrEqual(s.angle!.max);
      }
      if (set.spin) expect(Math.abs(set.spin)).toBeLessThanOrEqual(s.spin!);
      if (set.engine !== undefined) expect(s.kind === 'solid' && s.engine).toBeTruthy();
    }
  });
});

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
