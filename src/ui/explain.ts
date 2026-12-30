import { AIR, areaIn, countText, dynamicPressure, speedIn, type Units } from '../physics';

/** What is known of the air and the shape at this moment, in SI units. */
export interface Moment {
  units: Units;
  /** whether it stands in the full tunnel; in the flat one forces are for each metre across */
  solid: boolean;
  speed: number;
  /** what the coefficients are based on: an area in m2, or in the flat tunnel a length in m */
  size: number;
  sizeName: string;
  /** the drag area is shown instead of the coefficient */
  dragArea: boolean;
  /** what the Reynolds number is based on */
  length: number;
  lengthName: string;
  /** coefficients; null as long as nothing has been measured */
  reading: { drag: number; lift: number; side: number; second: number; swirl?: number } | null;
  reynolds: number;
  reached: number;
  /** whether the air has been thickened */
  thick: boolean;
  /** whether the grid lets the air slide along the surface */
  slides: boolean;
  /** pairs of swirls a second, and the height of the shape across the wind, m */
  beat: number;
  height: number;
  /** real seconds to a second on the screen */
  rate: number;
  /** over how many lengths of the shape the numbers are averaged */
  window: number;
}

/** A rule in words, the same with the numbers of this moment, and what comes out. */
export interface Sum {
  name: string;
  rule: string;
  with: string;
  result: string;
}

export interface Told {
  text: string[];
  sums: Sum[];
  /** what to make of it */
  after: string[];
}

export type Topic = 'drag' | 'lift' | 'side' | 'first' | 'second' | 'compare' | 'chart' | 'slow' | 'reynolds' | 'reached' | 'beat' | 'power' | 'glide' | 'trail' | 'spread' | 'pressure';

/** Three figures and no fewer, however small the number: sums have to add up. */
function three(v: number): string {
  if (!Number.isFinite(v)) return '–';
  return Number(v.toPrecision(3)).toLocaleString('en-US', { maximumFractionDigits: 12 }).replace('-', '−');
}

const many = (v: number): string => (v >= 1e6 ? countText(v) : three(v));

const FOOT = 0.3048;
const POUND = 4.4482216;
const NOTHING = '–';

/** The units of the sums. They are never scaled to thousands, or the sums would not add up. */
function scales(m: Moment) {
  const us = m.units === 'us';
  const across = m.solid ? '' : us ? '/ft' : '/m';
  return {
    force: (n: number) => `${three(us ? (n / POUND) * (m.solid ? 1 : FOOT) : n)} ${us ? 'lbf' : 'N'}${across}`,
    pressure: (p: number) => `${three(us ? (p / POUND) * FOOT * FOOT : p)} ${us ? 'lbf/ft²' : 'Pa'}`,
    size: (a: number) => (m.solid ? `${three(a * areaIn(m.units).factor)} ${areaIn(m.units).unit}` : `${three(us ? a / FOOT : a)} ${us ? 'ft' : 'm'}`),
    length: (l: number) => `${three(us ? l / FOOT : l)} ${us ? 'ft' : 'm'}`,
    speed: (v: number) => `${three(us ? v / FOOT : v)} ${us ? 'ft/s' : 'm/s'}`,
    sticky: (n: number) => `${three(us ? n / FOOT / FOOT : n)} ${us ? 'ft²/s' : 'm²/s'}`,
    density: us ? `${three((AIR.density * FOOT ** 4) / POUND)} slug/ft³` : `${AIR.density} kg/m³`,
  };
}

/** What a number means and how it is worked out. */
export function explain(topic: Topic, m: Moment): Told {
  const s = scales(m);
  const us = m.units === 'us';
  const q = dynamicPressure(m.speed);
  const r = m.reading;
  /** a force, from its coefficient */
  const push = (c: number) => c * q * m.size;
  const wind = `${three(m.speed * speedIn(m.units).factor)} ${speedIn(m.units).unit}`;
  const speeds = `${wind} is ${s.speed(m.speed)}.`;
  const pressure: Sum = { name: 'Pressure of the wind', rule: '½ × density of the air × speed²', with: `½ × ${s.density} × (${s.speed(m.speed)})²`, result: s.pressure(q) };
  const sum = (name: string, rule: string, how: (v: NonNullable<Moment['reading']>) => [string, string]): Sum => {
    const [w, result] = r ? how(r) : [NOTHING, NOTHING];
    return { name, rule, with: w, result };
  };
  /** the coefficient of a force, or for a rider the area */
  const coefficient = (name: string, of: 'drag' | 'lift' | 'side'): Sum[] => {
    const lower = name.toLowerCase();
    const plain = (c: number) => `${s.force(push(c))} ÷ (${s.pressure(q)} × ${s.size(m.size)})`;
    if (!m.dragArea) return [sum(`${name} coefficient`, `${lower} ÷ (pressure of the wind × ${m.sizeName})`, (v) => [plain(v[of]), three(v[of])])];
    return [
      sum(`${name} area`, `${lower} ÷ pressure of the wind`, (v) => [`${s.force(push(v[of]))} ÷ ${s.pressure(q)}`, s.size(v[of] * m.size)]),
      sum(`${name} coefficient`, `${lower} area ÷ ${m.sizeName}`, (v) => [`${s.size(v[of] * m.size)} ÷ ${s.size(m.size)}`, three(v[of])]),
    ];
  };

  switch (topic) {
    case 'drag':
      return {
        text: [
          `The push of the air on the shape, straight back along the wind${m.solid ? '' : `, for each ${us ? 'foot' : 'metre'} across`}.`,
          'Every cell of air that touches the shape gives it a small push. The simulation adds them all up, averages them, and takes off what the walls of the tunnel add.',
        ],
        sums: [...coefficient('Drag', 'drag'), pressure],
        after: [
          'The coefficient leaves out how hard the wind blows and how large the shape is. What is left is how well the shape slips through the air.',
          m.dragArea
            ? 'For riders the drag area is what is usually given: the area they show to the wind changes with every posture.'
            : m.solid
              ? 'A crate has about 1, a modern car about 0.3.'
              : 'A round post has about 1.2, a streamlined one less than 0.1.',
        ],
      };
    case 'lift':
      return {
        text: ['The push of the air straight up, across the wind. Below zero, it pushes down.'],
        sums: coefficient('Lift', 'lift'),
        after: ['It is measured in the same way as the drag, and divided by the same things.'],
      };
    case 'side':
      return {
        text: ['The push of the air to one side, level and across the wind. It comes with a wind from the side.'],
        sums: coefficient('Side', 'side').map((v) => ({ ...v, rule: v.rule.replace(/^side ÷/, 'side force ÷') })),
        after: [],
      };
    case 'first':
      return {
        text: ['The drag of the one in front. A line is drawn between the two: the push on what stands before it counts for the first, the rest for the second.'],
        sums: [sum('First', 'all the drag − drag of the second', (v) => [`${s.force(push(v.drag))} − ${s.force(push(v.second))}`, s.force(push(v.drag - v.second))])],
        after: [],
      };
    case 'second': {
      const front = r ? r.drag - r.second : 0;
      const more = r !== null && r.second > front;
      const share = r && front > 0.02 ? Math.abs(1 - r.second / front) : NaN;
      return {
        text: ['The drag of the one behind, which goes in the slow air that the first one leaves.'],
        sums: [
          sum(more ? 'What it costs' : 'What it saves', more ? 'second ÷ first − 1' : '1 − second ÷ first', (v) => {
            const [a, b] = [s.force(push(v.second)), s.force(push(front))];
            return Number.isNaN(share) ? [NOTHING, NOTHING] : [more ? `${a} ÷ ${b} − 1` : `1 − ${a} ÷ ${b}`, `${Math.round(share * 100)}%`];
          }),
        ],
        after: [],
      };
    }
    case 'compare':
      return {
        text: [
          'The coloured bar is what comes out here. The grey band is what others have measured on the real thing, or worked out from theory.',
          'They are compared by coefficient, because it hardly depends on the size of what was tested or on how hard the wind blew.',
        ],
        sums: [],
        after: ['“How far to trust it”, under “Display”, says where the simulation comes close and where it does not.'],
      };
    case 'chart':
      return {
        text: [
          'The coefficients from moment to moment. Where they swing, the air behind the shape does too.',
          `The numbers at the top are averages over the last stretch of wind, ${countText(m.window)} times as long as the shape. After every change the air first needs time to settle.`,
        ],
        sums: [],
        after: [],
      };
    case 'slow': {
      const n = m.rate > 0 ? countText(m.rate > 1 ? m.rate : 1 / m.rate) : '';
      return {
        text: [
          'Most air moves too fast to follow, so the picture is slowed down. The faster the wind, the more it is.',
          ...(n ? [m.rate > 1 ? `Just now, ${n} seconds of wind go by in one second.` : `Just now, one second of wind takes ${n} seconds to watch.`] : []),
        ],
        sums: [],
        after: [],
      };
    }
    case 'reynolds': {
      const sticky = (m.speed * m.length) / m.reynolds;
      return {
        text: ['How much the push of the air outweighs its stickiness. When it is low the air flows calmly, like honey; when it is high it breaks up into swirls.', speeds],
        sums: [{ name: 'Reynolds number', rule: `speed × ${m.lengthName} ÷ stickiness of the air`, with: `${s.speed(m.speed)} × ${s.length(m.length)} ÷ ${s.sticky(sticky)}`, result: many(m.reynolds) }],
        after: [
          ...(m.thick ? ['You have made the air thicker, so it is stickier than real air.'] : []),
          'Where this number is the same, the air flows in the same way, whatever the size. That is how a real tunnel can test a small model. The stickiness is called “kinematic viscosity” in books.',
        ],
      };
    }
    case 'reached': {
      const sticky = (m.speed * m.length) / m.reached;
      return {
        text: [`The grid cannot carry air as thin as real air. The thinnest it can carry here is about ${countText(m.reynolds / m.reached)} times as sticky.`],
        sums: [{ name: 'Reynolds number on the grid', rule: `speed × ${m.lengthName} ÷ stickiness on the grid`, with: `${s.speed(m.speed)} × ${s.length(m.length)} ÷ ${s.sticky(sticky)}`, result: many(m.reached) }],
        after: [`So the finest swirls are missing, and round shapes read too much drag.${m.slides ? ' To make up for part of it, the air may slide along the surface.' : ''} A finer grid, under “Display”, brings this number up.`],
      };
    }
    case 'beat':
      return {
        text: ['How often a pair of swirls leaves the shape, one from each side. It is read from the lift, which swings to and fro with them.'],
        sums: [{ name: 'Strouhal number', rule: 'pairs a second × height of the shape ÷ speed', with: `${three(m.beat)} × ${s.length(m.height)} ÷ ${s.speed(m.speed)}`, result: three((m.beat * m.height) / m.speed) }],
        after: ['For a round post this stays near 0.2 over a wide range of speeds. So twice the wind brings about twice as many swirls.'],
      };
    case 'power':
      return {
        text: ['What it takes to push the shape through the air at this speed. Tyres, gears and hills come on top.', ...(us ? [] : [speeds])],
        sums: [
          sum('Power', us ? 'drag × speed ÷ 375' : 'drag × speed', (v) => {
            const watts = push(v.drag) * m.speed;
            return us ? [`${s.force(push(v.drag))} × ${wind} ÷ 375`, `${three(watts / 745.7)} hp`] : [`${s.force(push(v.drag))} × ${s.speed(m.speed)}`, `${three(watts)} W`];
          }),
        ],
        after: [us ? 'The 375 turns pounds times miles an hour into horsepower.' : '1,000 W is 1 kW.', 'Drag grows with the square of the speed, and power with its cube: going twice as fast takes about eight times the power.'],
      };
    case 'glide':
      return {
        text: ['How much lift there is for each part of drag. The higher, the better the wing.'],
        sums: [sum('Lift for each part of drag', 'lift ÷ drag', (v) => [`${s.force(push(v.lift))} ÷ ${s.force(push(v.drag))}`, three(v.lift / v.drag)])],
        after: [`A glider goes this many ${us ? 'feet' : 'metres'} forward for each one it sinks. Wings read too much drag here, so this comes out too low.`],
      };
    case 'trail':
      return {
        text: [
          'Air slips round the tips from the high pressure below to the low pressure above, and goes on turning far behind the wing. What it took to set it turning, the wing pays for as drag.',
          'It is added up in a cut across the tunnel, one depth of the wing behind it, from how fast the air there goes up, down and to the sides.',
        ],
        sums: [sum('Its coefficient', `drag from the swirls ÷ (pressure of the wind × ${m.sizeName})`, (v) => [`${s.force(push(v.swirl ?? 0))} ÷ (${s.pressure(q)} × ${s.size(m.size)})`, three(v.swirl ?? 0)])],
        after: ['On a real wing as short as this one it is most of the drag. Here the grid adds far too much friction, so its share comes out too small.'],
      };
    case 'spread':
      return {
        text: ['The drag from the tip swirls grows with the square of the lift. Divided by that, what is left is how well the wing spreads its lift: the lower, the better. Longer wings and winglets bring it down.'],
        sums: [sum('Swirl drag for the lift', 'coefficient of the drag from the swirls ÷ (lift coefficient)²', (v) => [`${three(v.swirl ?? 0)} ÷ (${three(v.lift)})²`, three((v.swirl ?? 0) / v.lift ** 2)])],
        after: ['Compare two wings by this number rather than by their drag, most of which is friction that the grid adds.'],
      };
    case 'pressure':
      return {
        text: [`The push of the wind on each square ${us ? 'foot' : 'metre'} where it is brought to a stop.`, speeds],
        sums: [pressure],
        after: ['Twice the speed gives four times the pressure. All forces grow along with it.'],
      };
  }
}
