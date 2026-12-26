import { describe, expect, it } from 'vitest';
import { KEPT, Meter } from '../src/tunnel/meter';
import { creep, follow } from '../src/tunnel/settings';

const fill = (m: Meter, from: number, to: number, f: (at: number) => number, by = 0.05) => {
  for (let at = from; at < to; at += by) m.add(at, [f(at)]);
};

describe('averaging', () => {
  it('has nothing to say before the first sample', () => {
    expect(new Meter({ window: 5, settle: 5, count: 1 }).mean()).toBeNull();
  });

  it('leaves out what was measured before a change', () => {
    const m = new Meter({ window: 5, settle: 5, count: 1 });
    fill(m, 0, 20, () => 1);
    expect(m.settled).toBe(1);
    m.change(20);
    fill(m, 20, 24, () => 3);
    expect(m.settled).toBeCloseTo(0.4, 1);
    fill(m, 24, 32, () => 2);
    expect(m.mean()![0]).toBeCloseTo(2);
    expect(m.settled).toBe(1);
  });

  it('evens out a force that swings', () => {
    const m = new Meter({ window: 15, settle: 14, count: 1 });
    fill(m, 0, 40, (at) => 1.2 + 0.4 * Math.sin(2 * Math.PI * 0.2 * at));
    expect(m.mean()![0]).toBeCloseTo(1.2, 1);
  });

  it('ignores a sample that is not a number', () => {
    const m = new Meter({ window: 1, settle: 1, count: 1 });
    m.add(0, [1]);
    m.add(1, [NaN]);
    expect(m.mean()).toEqual([1]);
  });

  it('forgets what is too old to show', () => {
    const m = new Meter({ window: 5, settle: 5, count: 1 });
    fill(m, 0, 400, () => 1);
    expect(m.samples[0].at).toBeGreaterThan(400 - KEPT - 15);
  });
});

describe('the beat of the swirls', () => {
  const meter = () => new Meter({ window: 15, settle: 14, count: 1 });

  it('counts how often a force swings', () => {
    const m = meter();
    fill(m, 0, 45, (at) => Math.sin(2 * Math.PI * 0.21 * at));
    expect(m.beat(0)).toBeCloseTo(0.21, 2);
  });

  it('finds none in a steady force or in one that wanders', () => {
    const still = meter();
    fill(still, 0, 45, () => 1);
    expect(still.beat(0)).toBe(0);
    const wander = meter();
    fill(wander, 0, 45, (at) => Math.sin(0.09 * at * at) + Math.sin(0.4 * at));
    expect(wander.beat(0)).toBe(0);
  });
});

describe('moving towards a setting', () => {
  it('gets there and stops', () => {
    let v = 0;
    for (let i = 0; i < 300; i++) v = follow(v, 10, 0.016, 0.8);
    expect(v).toBe(10);
    expect(creep(0, 10, 3)).toBe(3);
    expect(creep(9, 10, 3)).toBe(10);
    expect(creep(0, -10, 3)).toBe(-3);
  });
});
