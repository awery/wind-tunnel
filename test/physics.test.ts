import { describe, expect, it } from 'vitest';
import { AIR, areaIn, ballDrag, countText, discPush, dynamicPressure, figures, finiteWing, forceText, inOpenAir, onGrid, postDrag, powerText, propellerThrust, rulerOf, type Conditions } from '../src/physics';

const post: Conditions = { speed: 10, fastest: 40, cell: 0.005, top: 0.1, thinnest: 0.0012, thick: 0, length: 0.15, round: 0.15 };

describe('from real air to the grid', () => {
  it('keeps the real Reynolds number for the reading', () => {
    expect(onGrid(post).reynolds).toBeCloseTo((10 * 0.15) / AIR.viscosity);
  });

  it('gives a step the time the wind needs to cross what it crosses on the grid', () => {
    const g = onGrid(post);
    expect((g.wind * post.cell) / g.step).toBeCloseTo(10);
  });

  it('goes with the square root of the wind, up to the top speed', () => {
    expect(onGrid({ ...post, speed: 40 }).wind).toBeCloseTo(0.1);
    expect(onGrid({ ...post, speed: 10 }).wind).toBeCloseTo(0.05);
  });

  it('never goes thinner than the grid can carry, nor thicker than it copes with', () => {
    for (const speed of [0.1, 1, 10, 40])
      for (const thick of [0, 0.1, 0.5, 1]) {
        const g = onGrid({ ...post, speed, thick });
        expect(g.thickness).toBeGreaterThanOrEqual(post.thinnest);
        expect(g.thickness).toBeLessThanOrEqual(0.4);
      }
  });

  it('reads the Reynolds number off the grid once the air is made thicker', () => {
    const g = onGrid({ ...post, thick: 0.7 });
    expect(g.reynolds).toBe(g.reached);
    expect(g.reynolds).toBeLessThan(100);
  });

  it('lets air slide along a round wall in fast wind only, and never along one with sharp edges', () => {
    expect(onGrid(post).slip).toBe(0);
    expect(onGrid({ ...post, speed: 70, fastest: 70 }).slip).toBeGreaterThan(0.6);
    expect(onGrid({ ...post, speed: 70, fastest: 70, round: 0 }).slip).toBe(0);
    expect(onGrid({ ...post, speed: 70, fastest: 70, thick: 0.5 }).slip).toBe(0);
  });

  it('lets the slow layer on a wall bear more once the wind is fast enough to stir it up', () => {
    expect(onGrid({ ...post, speed: 10 }).bears).toBeCloseTo(0.2);
    expect(onGrid({ ...post, speed: 100, fastest: 100 }).bears).toBeCloseTo(3.8);
    const between = onGrid({ ...post, speed: 35 }).bears;
    expect(between).toBeGreaterThan(0.2);
    expect(between).toBeLessThan(3.8);
  });

  it('knows how thick real air would be on the grid, unless the air is made thicker', () => {
    const g = onGrid(post);
    expect((g.wind * post.length) / post.cell / g.real).toBeCloseTo(g.reynolds);
    expect(g.real).toBeLessThan(g.thickness);
    const syrup = onGrid({ ...post, thick: 0.5 });
    expect(syrup.real).toBe(syrup.thickness);
  });
});

describe('forces', () => {
  it('knows the pressure of a 100 km/h wind', () => {
    expect(dynamicPressure(100 / 3.6)).toBeCloseTo(472.6, 0);
  });

  it('takes the effect of the walls off, more so for a larger shape', () => {
    const small = inOpenAir(1.2, 0.5, { blocked: 0.05, chord: 0, filled: 0 });
    const large = inOpenAir(1.2, 0.5, { blocked: 0.2, chord: 0, filled: 0 });
    expect(small.cd).toBeLessThan(1.2);
    expect(large.cd).toBeLessThan(small.cd);
    expect(small.cl / 0.5).toBeCloseTo(small.cd / 1.2);
  });

  it('follows the known drag of posts and balls, with the drop at high speed', () => {
    expect(postDrag(20)).toBeCloseTo(2.05);
    expect(postDrag(1e5)).toBeCloseTo(1.2);
    expect(postDrag(6e5)).toBeLessThan(0.4);
    expect(ballDrag(1e5)).toBeGreaterThan(0.4);
    expect(ballDrag(1e5)).toBeLessThan(0.55);
    expect(ballDrag(5e5)).toBeLessThan(0.25);
  });

  it('gives a short wing less lift than a long one', () => {
    const slope = 2 * Math.PI;
    expect(finiteWing(slope, 3)).toBeLessThan(finiteWing(slope, 10));
    expect(finiteWing(slope, 1e6)).toBeCloseTo(slope, 3);
  });

  it('finds the thrust whose power is the one put in', () => {
    const [power, radius, speed] = [1.5e6, 2, 60];
    const t = propellerThrust(power, radius, speed);
    const v = t / (2 * AIR.density * Math.PI * radius ** 2);
    // T = 2 rho A (V + v) v
    const slow = (-speed + Math.sqrt(speed ** 2 + 4 * v)) / 2;
    expect(t * (speed + slow)).toBeCloseTo(power, -2);
    expect(propellerThrust(power, radius, 100)).toBeLessThan(t);
  });

  it('takes off more lift for a wing that is long for its tunnel', () => {
    const walls = { blocked: 0.1, filled: 0 };
    const short = inOpenAir(0.02, 1, { ...walls, chord: 0.1 });
    const long = inOpenAir(0.02, 1, { ...walls, chord: 0.5 });
    expect(long.cl / short.cl).toBeCloseTo((1 - 0.2056 * 0.25) / (1 - 0.2056 * 0.01), 6);
    expect(long.cd).toBeCloseTo(short.cd);
  });

  it('counts what a shape takes up, but a long one for no more than it narrows the way', () => {
    const at = (filled: number) => inOpenAir(0.5, 0, { blocked: 0.1, chord: 0, filled }).cd;
    expect(at(0.05)).toBeLessThan(at(0));
    expect(at(0.05)).toBeCloseTo(0.5 / (1 + 0.05 + 0.25 * 0.5 * 0.1) ** 2);
    // a train: far more volume than the air has to make way for
    expect(at(0.6)).toBeCloseTo(at(0.1 / 0.9));
  });

  it('shares a thrust out among the cells of a disc', () => {
    const [thrust, speed, wind, cell, shares] = [5000, 30, 0.08, 0.1, 700];
    const push = discPush(thrust, speed, wind, cell, shares);
    // in units of the pressure of the wind on one square metre
    expect((push * shares * cell * cell) / (0.5 * wind * wind)).toBeCloseTo(thrust / dynamicPressure(speed));
    expect(discPush(thrust, speed, wind, cell, 0)).toBe(0);
  });
});

describe('text', () => {
  it('writes three figures', () => {
    expect(figures(0.12345)).toBe('0.123');
    expect(figures(12.345)).toBe('12.3');
    expect(figures(123456)).toBe('123,000');
    expect(figures(-1.5)).toBe('−1.50');
    expect(figures(0.99996)).toBe('1.00');
    expect(figures(99.97)).toBe('100');
    expect(figures(-0.0001)).toBe('0.000');
    expect(figures(NaN)).toBe('–');
  });

  it('chooses a unit that suits the size', () => {
    expect(forceText(25000, 'metric')).toEqual({ number: '25.0', unit: 'kN' });
    expect(forceText(12, 'metric', true)).toEqual({ number: '12.0', unit: 'N/m' });
    expect(forceText(4.448, 'us')).toEqual({ number: '1.00', unit: 'lbf' });
    expect(powerText(1500, 'metric')).toEqual({ number: '1.50', unit: 'kW' });
    expect(powerText(745.7, 'us').unit).toBe('hp');
    expect(countText(2.3e6)).toBe('2.3 million');
    expect(countText(141000)).toBe('140,000');
    expect(countText(2.5e8)).toBe('250 million');
    expect(countText(1.2e9)).toBe('1,200 million');
    expect(countText(0.42)).toBe('0.42');
  });

  it('finds a round length for the ruler', () => {
    expect(rulerOf(0.7, 'metric')).toEqual({ length: 0.5, text: '50 cm' });
    expect(rulerOf(3, 'metric')).toEqual({ length: 2, text: '2 m' });
    expect(rulerOf(0.0071, 'metric').text).toBe('5 mm');
    expect(rulerOf(3, 'us').text).toBe('5 ft');
    expect(rulerOf(3, 'us').length).toBeCloseTo(1.524);
    expect(rulerOf(0.2, 'us')).toEqual({ length: 0.127, text: '5 in' });
    for (const most of [0.004, 0.03, 0.31, 0.9, 4.4, 70]) for (const u of ['metric', 'us'] as const) expect(rulerOf(most, u).length).toBeLessThanOrEqual(most);
  });

  it('knows areas in both units', () => {
    expect(areaIn('metric')).toEqual({ unit: 'm²', factor: 1 });
    expect(areaIn('us').factor).toBeCloseTo(1 / 0.3048 ** 2, 3);
  });
});
