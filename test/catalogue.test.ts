import { describe, expect, it } from 'vitest';
import { drawnShape, FLATS, type Shape, shapeById, SOLIDS } from '../src/shapes/catalogue';
import { distanceAt, extentOf, rectangle } from '../src/shapes/outline';

const all: Shape[] = [...FLATS, ...SOLIDS, drawnShape([rectangle(1, 0.3)])];
/** as it first stands in the tunnel */
const state = (s: Shape) => ({ angle: s.angle?.start ?? 0, spin: 0, reynolds: (s.speed.start * s.length) / 1.48e-5, thick: false });

describe('the catalogue', () => {
  it('gives every shape a name of its own', () => {
    expect(new Set(all.map((s) => s.id)).size).toBe(all.length);
    expect(shapeById('golf')?.name).toBe('VW Golf 8');
    // a link from before the Golf took its place
    expect(shapeById('car')?.id).toBe('golf');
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

  it('tells a range from a value with some room either side', () => {
    const at = (id: string, more = {}) => {
      const s = shapeById(id)!;
      return s.known({ ...state(s), ...more });
    };
    // figures from all sorts of riders, and of struts
    expect(at('cyclist').drag!.range).toBe(true);
    expect(at('fairing').drag!.range).toBe(true);
    expect(at('golf').drag!.range).toBeUndefined();
    expect(at('post').drag!.range).toBeUndefined();
    expect(at('wing').lift!.range).toBeUndefined();
    // near the speed at which the drag of a post drops there is a reason of its own for being off
    expect(at('post').drag!.apart).toBeUndefined();
    expect(at('post', { reynolds: 250_000 }).drag!.apart).toBeTruthy();
  });

  it('gives the load of the rotors in the units that are asked for', () => {
    const s = shapeById('helicopter')!;
    const { engine } = s.kind === 'solid' ? s : { engine: undefined };
    expect(engine!.text(1, 'metric')).toBe('10.0 t');
    expect(engine!.text(1, 'us')).toBe('22,000 lb');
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
