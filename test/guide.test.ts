import { describe, expect, it } from 'vitest';
import { drawnShape, type Shape, shapeById } from '../src/shapes/catalogue';
import { rectangle } from '../src/shapes/outline';
import { atFirst, changed, EXPERIMENTS, setAt } from '../src/ui/guide';
import { keptIn } from '../src/ui/kept';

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

  it.each(EXPERIMENTS.map((e) => [e.id, e] as const))('%s comes out the same whether its steps are taken in turn or skipped', (_, e) => {
    let shape: Shape | undefined;
    let now = atFirst(shapeById('wing')!);
    e.steps.forEach((step, i) => {
      // in turn: each step on top of what the one before has left
      const next = shapeById(step.set.shape!)!;
      if (next !== shape) now = atFirst(next);
      shape = next;
      now = changed(now, shape, setAt(e, i));
      // straight there, from settings that have been played with
      const upset = { ...atFirst(shape), speed: shape.speed.max, thick: 0.9, spin: 0.7, ground: false };
      const straight = changed(atFirst(shape), shape, setAt(e, i));
      expect(straight).toEqual(now);
      expect(straight.thick).toBe(setAt(e, i).thick ?? 0);
      expect(changed(upset, shape, setAt(e, i)).speed).toBeCloseTo(setAt(e, i).kmh! / 3.6);
    });
  });
});

describe('settings', () => {
  const post = shapeById('post')!;
  const wing = shapeById('wing')!;

  it('start as the catalogue says', () => {
    expect(atFirst(shapeById('canadair')!)).toEqual({ speed: 200 / 3.6, angle: 5, spin: 0, thick: 0, ground: true, engine: 0.5 });
    expect(atFirst(drawnShape([rectangle(1, 0.3)]))).toMatchObject({ angle: 0, engine: 0 });
  });

  it('stay within what the shape can do', () => {
    expect(changed(atFirst(post), post, { kmh: 900, spin: 9, angle: 30 })).toMatchObject({ speed: post.speed.max, spin: post.spin, angle: 0 });
    expect(changed(atFirst(wing), wing, { kmh: 1, spin: 2, angle: -50 })).toMatchObject({ speed: wing.speed.min, spin: 0, angle: wing.angle!.min });
  });

  it('leave alone what is not asked for', () => {
    const now = { speed: 20, angle: 3, spin: 0, thick: 0.4, ground: false, engine: 0 };
    expect(changed(now, wing, {})).toEqual(now);
    expect(changed(now, wing, { thick: 0 })).toEqual({ ...now, thick: 0 });
  });
});

describe('what is kept from one visit to the next', () => {
  it('is read back', () => {
    expect(keptIn('{"units":"us","level":2}', 4)).toEqual({ units: 'us', level: 2 });
    expect(keptIn(null, 4)).toEqual({ units: 'metric', level: -1 });
  });

  it('is left out where it makes no sense', () => {
    for (const level of ['1.5', '4', '-3', '"2"', 'null']) expect(keptIn(`{"units":"us","level":${level}}`, 4)).toEqual({ units: 'us', level: -1 });
    for (const text of ['', 'null', '7', '[]', '{"units":', '{"units":"furlongs"}']) expect(keptIn(text, 4)).toEqual({ units: 'metric', level: -1 });
  });
});
