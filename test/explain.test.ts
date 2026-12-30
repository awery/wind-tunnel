import { describe, expect, it } from 'vitest';
import { onGrid } from '../src/physics';
import { FLATS, SOLIDS, type Shape } from '../src/shapes/catalogue';
import { explain, type Moment, type Topic } from '../src/ui/explain';

const TOPICS: Topic[] = ['drag', 'lift', 'side', 'first', 'second', 'compare', 'chart', 'slow', 'reynolds', 'reached', 'beat', 'power', 'glide', 'trail', 'spread', 'pressure'];

/** A moment such as the panel would hand over, with made-up readings. */
function moment(s: Shape, units: Moment['units'], more: Partial<Moment> = {}): Moment {
  const speed = s.speed.start;
  const solid = s.kind === 'solid';
  const grid = onGrid({ speed, fastest: s.speed.max, cell: s.length / 40, top: 0.1, thinnest: 0.002, thick: 0, length: s.length, round: s.round });
  return {
    units, solid, speed, size: solid ? (s.area ?? 2.337) : s.length, sizeName: solid ? (s.areaName ?? 'area seen from the front') : s.lengthName, dragArea: solid && !!s.dragArea,
    length: s.length, lengthName: s.lengthName, reading: { drag: 0.6213, lift: -0.0417, side: 0.0123, second: 0.2219, swirl: 0.0137 },
    reynolds: grid.reynolds, reached: grid.reached, thick: false, slides: grid.slip > 0, beat: 17.23, height: 0.1512, rate: 0.0931, window: s.window, ...more,
  };
}

/** Work out what is written there, as somebody with a pocket calculator would. */
function worth(text: string): number {
  const sum = text
    .replace(/½/g, '0.5')
    .replace(/(kg\/m³|slug\/ft³|lbf\/ft²|lbf\/ft|lbf|N\/m|m²\/s|ft²\/s|m\/s|ft\/s|mph|km\/h|m²|ft²|Pa|N|W|hp|ft|m)(?![a-z])/g, '')
    .replace(/%/g, '/100')
    .replace(/ million/g, 'e6')
    .replace(/[,\s]/g, '')
    .replace(/−/g, '-')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/²/g, '**2');
  expect(sum).toMatch(/^[-+*/().\de]+$/);
  return new Function(`return ${sum.replace(/--/g, '+')}`)() as number;
}

describe('what is said about the numbers', () => {
  for (const units of ['metric', 'us'] as const)
    it.each([...FLATS, ...SOLIDS].map((s) => [s.id, s] as const))(`%s: every sum adds up (${units})`, (_, s) => {
      // the power is only shown in the full tunnel
      for (const topic of TOPICS.filter((t) => t !== 'power' || s.kind === 'solid'))
        for (const { name, with: how, result } of explain(topic, moment(s, units)).sums) {
          const [a, b] = [worth(how), worth(result)];
          expect(Math.abs(a - b), `${topic}, ${name}: ${how} = ${result}`).toBeLessThan(0.017 * Math.abs(b) + 1e-9);
        }
    });

  it('works out the drag coefficient from the force, the wind and the area', () => {
    const van = SOLIDS.find((s) => s.id === 'multivan')!;
    const { sums } = explain('drag', moment(van, 'metric', { speed: 110 / 3.6, size: 3.291 }));
    expect(sums[0]).toEqual({ name: 'Drag coefficient', rule: 'drag ÷ (pressure of the wind × area seen from the front)', with: '1,170 N ÷ (572 Pa × 3.29 m²)', result: '0.621' });
    expect(sums[1].with).toBe('½ × 1.225 kg/m³ × (30.6 m/s)²');
  });

  it('names what the coefficient is based on', () => {
    const rule = (id: string) => explain('drag', moment([...FLATS, ...SOLIDS].find((s) => s.id === id)!, 'metric')).sums[0].rule;
    expect(rule('post')).toContain('thickness of the post');
    expect(rule('wing3')).toContain('area of the wing');
    expect(rule('cyclist')).toBe('drag ÷ pressure of the wind');
  });

  it('shows no numbers before there are any, but says what they are', () => {
    for (const topic of ['drag', 'lift', 'side', 'first', 'second', 'power', 'glide', 'trail', 'spread'] as const) {
      const told = explain(topic, moment(SOLIDS[0], 'metric', { reading: null }));
      expect(told.text[0].length).toBeGreaterThan(20);
      expect([told.sums[0].with, told.sums[0].result]).toEqual(['–', '–']);
    }
  });

  it('says so when the second one is worse off than the first', () => {
    const [sum] = explain('second', moment(SOLIDS[0], 'metric', { reading: { drag: 1, lift: 0, side: 0, second: 0.6 } })).sums;
    expect([sum.name, sum.result]).toEqual(['What it costs', '50%']);
  });
});
