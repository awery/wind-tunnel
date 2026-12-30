import { ballDrag, figures, finiteWing, postDrag, type Units } from '../physics';
import { type Loop, ellipse, moved, naca, rectangle, scaled, turned } from './outline';
import type { Model } from './model';

/** What others have found for a shape: a value or a range, and where it comes from. */
export interface Published {
  /** worked out, not measured */
  theory?: boolean;
  /** others have found all sorts of values between the two; otherwise it is one value, with a little room on either side */
  range?: boolean;
  low: number;
  high: number;
  /** what kind of figure it is, in a few words */
  what: string;
  source: string;
  link?: string;
  /** what may set the simulation apart from it here, if it is not the usual reason */
  apart?: string;
}

export interface Known {
  drag?: Published;
  lift?: Published;
}

export interface State {
  /** degrees */
  angle: number;
  /** speed of the turning surface over that of the wind */
  spin: number;
  reynolds: number;
  /** whether the air has been made thicker than real air */
  thick: boolean;
}

export interface Range {
  min: number;
  max: number;
  start: number;
}

interface Common {
  id: string;
  name: string;
  /** what it is, in a line */
  blurb: string;
  /** what to look for */
  watch: string;
  /** m/s */
  speed: Range;
  angle?: Range & {
    label: string;
    /** pitch: the nose goes up. yaw: the wind comes from the side. */
    axis: 'pitch' | 'yaw';
  };
  /** the surface can turn: the most it does, as a share of the speed of the wind */
  spin?: number;
  /** length that the Reynolds number, and in the flat tunnel the coefficients, are based on, m */
  length: number;
  /** what that length is, in a few words */
  lengthName: string;
  /** size of the curves the air has to follow; 0 for a shape with sharp edges */
  round: number;
  /** lengths of wind to settle and to average over */
  settle: number;
  window: number;
  /** more than this many degrees either way the air no longer follows the shape: it takes this many lengths to average */
  stall?: { angle: number; window: number };
  known(s: State): Known;
  /** why there is no figure to compare with, where there is none */
  unknown?: string;
}

export interface Flat extends Common {
  kind: 'flat';
  loops: Loop[];
  /** height of the tunnel, m */
  tunnel: number;
  /** x that divides a first body from a second, m */
  split?: number;
}

export interface Solid extends Common {
  kind: 'solid';
  load(): Promise<Model>;
  /** clear air in front, behind, on each side and above (and below, without a floor), m */
  room: { front: number; back: number; side: number; above: number };
  /** the tunnel has a floor, this far below the model's own zero */
  floor?: number;
  /** what hangs lower than this over the floor gets no air under it, m: see solid.ts */
  skirt?: number;
  /** what the floor looks like */
  ground?: 'road' | 'rails' | 'sand' | 'sea' | 'field';
  /** area the coefficients are based on, m2; without it, what the shape shows from the front */
  area?: number;
  /** what that area is, where it is not what shows from the front */
  areaName?: string;
  /** shown as drag area in m2 rather than as a coefficient */
  dragArea?: boolean;
  /** x that divides a first body from a second, m */
  split?: number;
  /** x of a cut behind a wing, m: what goes round the tips is measured there */
  wake?: number;
  engine?: {
    label: string;
    kind: 'propeller' | 'rotor';
    /** share of the full power to begin with */
    start: number;
    /** propellers: W that reach the air, each. Rotors: N that each carries. */
    each: number;
    text(share: number, u: Units): string;
  };
}

export type Shape = Flat | Solid;

const KMH = 1 / 3.6;
const DEG = Math.PI / 180;

// ── sources ──

const WHITE = { source: 'Drag tables after White, Fluid Mechanics', link: 'https://volupe.com/support/c_d-and-c_l-calculation/' };
const TEXTBOOK = { source: 'The usual textbook curve, read off by eye' };
const MORRISON = { source: 'Fit by F. A. Morrison to wind tunnel measurements' };
const ABBOTT = { source: 'Abbott & von Doenhoff, Theory of Wing Sections; approximate values' };
const THEORY = { source: 'Lifting-line theory; worked out, not measured', theory: true };

/** Of round posts, near the speed at which the drag drops. */
const LATE = 'near this speed the drag drops, and here it does so later than on a real post.';

const near = (v: number, share: number, what: string, from: { source: string; link?: string; theory?: boolean }): Published => ({ low: v - Math.abs(v) * share, high: v + Math.abs(v) * share, what, ...from });
const between = (low: number, high: number, what: string, from: { source: string; link?: string; theory?: boolean }): Published => ({ low, high, range: true, what, ...from });

// ── wing sections: lift for each angle, at a Reynolds number of a few million ──

const cambered: [number, number][] = [
  [-8, -0.42],
  [-4, 0.0],
  [0, 0.4],
  [4, 0.83],
  [8, 1.2],
  [12, 1.47],
  [14, 1.52],
  [16, 1.45],
];
const level = (table: [number, number][], x: number): number | null => {
  if (x < table[0][0] || x > table[table.length - 1][0]) return null;
  let i = 1;
  while (x > table[i][0]) i++;
  const [a, ya] = table[i - 1];
  const [b, yb] = table[i];
  return ya + ((yb - ya) * (x - a)) / (b - a);
};

const wingLift = (table: [number, number][], s: State): Known => {
  const v = s.thick ? null : level(table, s.angle);
  return v === null ? {} : { lift: { low: v - 0.06, high: v + 0.06, what: 'measured on a wing without ends', ...ABBOTT } };
};

const symmetric: [number, number][] = [-16, -14, -8, 0, 8, 14, 16].map((a) => [a, Math.abs(a) === 16 ? Math.sign(a) * 1.5 : a * 0.107]);

const plate = (long: number, thick: number): Loop => rectangle(thick, long);

/** A wing with a flap let down behind it, with a slot between the two. */
const flapped = (): Loop[] => {
  const main = scaled(naca(0.04, 0.4, 0.12), 0.78).map(([x, y]) => [x - 0.055, y] as const);
  const flap = turned(moved(scaled(naca(0.04, 0.4, 0.13), 0.29), 0.0725, 0), -32 * DEG);
  return [main, moved(flap, 0.515, -0.052)];
};

/** The deck of the first Tacoma Narrows bridge: a plate between two girders as tall as a man and a half. */
const deck = (): Loop[] => [rectangle(11.9, 0.35), rectangle(0.35, 2.44, -5.775), rectangle(0.35, 2.44, 5.775)];

export const FLATS: Flat[] = [
  {
    kind: 'flat',
    id: 'post',
    name: 'Round post',
    blurb: 'A smooth post, 15 cm thick, seen from the end.',
    watch: 'Swirls peel off one side, then the other, in a steady row. Past about 130 km/h the air holds on for longer, and more wind hardly adds any drag.',
    speed: { min: 10 * KMH, max: 250 * KMH, start: 50 * KMH },
    spin: 3,
    loops: [ellipse(0.075, 0.075, 0, 0, 160)],
    tunnel: 1.2,
    length: 0.15,
    lengthName: 'thickness of the post',
    round: 0.15,
    settle: 14,
    window: 15,
    known: (s) => (s.spin === 0 ? { drag: { ...near(postDrag(s.reynolds), 0.08, 'measured', TEXTBOOK), apart: s.reynolds > 1.5e5 && s.reynolds < 7e5 ? LATE : undefined } } : {}),
    unknown: 'The published figures are for a post that does not spin.',
  },
  {
    kind: 'flat',
    id: 'wing',
    name: 'Wing',
    blurb: 'The section of a wing with a curved back, 1 m deep (NACA 4412).',
    watch: 'Air speeds up over the top and slows below. Raise the angle past 15° and the air lets go of the top: the wing stalls.',
    speed: { min: 40 * KMH, max: 300 * KMH, start: 120 * KMH },
    angle: { min: -10, max: 25, start: 4, label: 'Angle of attack', axis: 'pitch' },
    loops: [naca(0.04, 0.4, 0.12)],
    tunnel: 2.05,
    length: 1,
    lengthName: 'depth of the wing',
    round: 1,
    settle: 5,
    window: 3,
    stall: { angle: 13, window: 12 },
    known: (s) => wingLift(cambered, s),
    unknown: 'No figure at this angle, or in air this thick.',
  },
  {
    kind: 'flat',
    id: 'even-wing',
    name: 'Even wing',
    blurb: 'A wing section with the same curve above and below (NACA 0012).',
    watch: 'Level with the wind it gives no lift at all. It takes an angle to push the air down.',
    speed: { min: 40 * KMH, max: 300 * KMH, start: 120 * KMH },
    angle: { min: -20, max: 25, start: 6, label: 'Angle of attack', axis: 'pitch' },
    loops: [naca(0, 0.4, 0.12)],
    tunnel: 2.05,
    length: 1,
    lengthName: 'depth of the wing',
    round: 1,
    settle: 5,
    window: 3,
    stall: { angle: 13, window: 12 },
    known: (s) => wingLift(symmetric, s),
    unknown: 'No figure at this angle, or in air this thick.',
  },
  {
    kind: 'flat',
    id: 'flap',
    name: 'Wing with its flap down',
    blurb: 'The same wing set for landing, with a slotted flap at 32°.',
    watch: 'Air shoots through the slot and keeps the flow on the flap. There is far more lift at the same speed, and more drag.',
    speed: { min: 40 * KMH, max: 250 * KMH, start: 100 * KMH },
    angle: { min: -10, max: 20, start: 2, label: 'Angle of attack', axis: 'pitch' },
    loops: flapped(),
    tunnel: 2.2,
    length: 1,
    lengthName: 'depth of the wing',
    round: 1,
    settle: 5,
    window: 4,
    known: () => ({}),
    unknown: 'I know of no published figure for this very flap.',
  },
  {
    kind: 'flat',
    id: 'fairing',
    name: 'Streamlined post',
    blurb: 'As thick as the round post, with a long tail behind it.',
    watch: 'The air closes up behind it. The wake is thin and the drag is a small part of that of the round post.',
    speed: { min: 10 * KMH, max: 250 * KMH, start: 50 * KMH },
    angle: { min: -20, max: 20, start: 0, label: 'Tilt', axis: 'pitch' },
    loops: [moved(scaled(naca(0, 0.4, 0.25), 0.6), -0.06, 0)],
    tunnel: 1.4,
    length: 0.15,
    lengthName: 'thickness of the post',
    round: 0.6,
    settle: 24,
    window: 12,
    known: (s) => (Math.abs(s.angle) < 1 && !s.thick ? { drag: between(0.04, 0.08, 'measured on streamlined struts', { source: 'NASA Glenn gives 0.045; older tables go up to 0.08', link: 'https://volupe.com/support/c_d-and-c_l-calculation/' }) } : {}),
    unknown: 'The published figure is for a post in line with the wind, in real air.',
  },
  {
    kind: 'flat',
    id: 'square',
    name: 'Square bar',
    blurb: 'A bar 15 cm on a side.',
    watch: 'The air cannot follow a sharp corner. It breaks away there at any speed, so the drag hardly changes with the wind.',
    speed: { min: 10 * KMH, max: 200 * KMH, start: 50 * KMH },
    angle: { min: -45, max: 45, start: 0, label: 'Tilt', axis: 'pitch' },
    spin: 1.5,
    loops: [rectangle(0.15, 0.15)],
    tunnel: 1.3,
    length: 0.15,
    lengthName: 'side of the bar',
    round: 0,
    settle: 14,
    window: 15,
    known(s) {
      if (s.spin !== 0 || s.reynolds < 5000) return {};
      if (Math.abs(s.angle) < 1) return { drag: near(2.1, 0.05, 'measured, face on', WHITE) };
      // the table gives it for the width seen, which is the diagonal
      if (Math.abs(s.angle) > 44) return { drag: near(1.6 * Math.SQRT2, 0.05, 'measured, on the corner', WHITE) };
      return {};
    },
    unknown: 'Published figures are for the bar face on or on its corner, in real air.',
  },
  {
    kind: 'flat',
    id: 'plate',
    name: 'Flat plate',
    blurb: 'A board 20 cm wide, facing the wind.',
    watch: 'About the worst shape there is. Tilt it to 80° or so and it turns into a simple wing.',
    speed: { min: 10 * KMH, max: 150 * KMH, start: 40 * KMH },
    angle: { min: 0, max: 90, start: 0, label: 'Tilt', axis: 'pitch' },
    spin: 1.5,
    loops: [plate(0.2, 0.012)],
    tunnel: 1.8,
    length: 0.2,
    lengthName: 'width of the plate',
    round: 0,
    settle: 14,
    window: 15,
    known: (s) => (s.spin === 0 && Math.abs(s.angle) < 1 && s.reynolds > 5000 ? { drag: between(1.95, 2.05, 'measured, face on', WHITE) } : {}),
    unknown: 'Published figures are for the plate face on, in real air.',
  },
  {
    kind: 'flat',
    id: 'posts',
    name: 'Two posts in a row',
    blurb: 'A second post stands in the wake of the first.',
    watch: 'The second post is sheltered, so it feels much less drag, but the swirls of the first one shake it hard.',
    speed: { min: 10 * KMH, max: 120 * KMH, start: 50 * KMH },
    angle: { min: -30, max: 30, start: 0, label: 'Out of line', axis: 'pitch' },
    loops: [ellipse(0.06, 0.06, -0.24, 0, 120), ellipse(0.06, 0.06, 0.24, 0, 120)],
    split: 0,
    tunnel: 1.2,
    length: 0.12,
    lengthName: 'thickness of a post',
    round: 0,
    settle: 30,
    window: 24,
    known: () => ({}),
    unknown: 'It depends too much on the gap for one figure to stand for it.',
  },
  {
    kind: 'flat',
    id: 'deck',
    name: 'Bridge deck',
    blurb: 'The deck of the first Tacoma Narrows bridge, 11.9 m wide.',
    watch: 'Big swirls roll along it and push it up and down in turn. The real one twisted itself apart in a wind of 67 km/h in 1940.',
    speed: { min: 20 * KMH, max: 120 * KMH, start: 67 * KMH },
    angle: { min: -20, max: 20, start: 0, label: 'Tilt', axis: 'pitch' },
    loops: deck(),
    tunnel: 20,
    length: 11.9,
    lengthName: 'width of the deck',
    round: 0,
    settle: 8,
    window: 8,
    known: () => ({}),
    unknown: 'No published figure was found for this deck.',
  },
];

/** Of the cars: from those who wrote about them when they were new. */
const vanDrag = near(0.3, 0.03, 'as Volkswagen gives it', { source: 'auto motor und sport, 2021', link: 'https://www.auto-motor-und-sport.de/neuheiten/vw-bus-t7-multivan-2021-marktstart-fotos-daten-design-motoren-hybrid/' });
const golfDrag = near(0.275, 0.03, 'as Volkswagen gives it', { source: 'auto motor und sport, 2019', link: 'https://www.auto-motor-und-sport.de/neuheiten/vw-golf-8-cockpit-motor-preis-bilder-marktstart/' });
const racerFrom = { source: 'Paul Frère, The Racing Porsches, as quoted by Mulsanne’s Corner', link: 'https://www.mulsannescorner.com/aerodatabaseporsche917k.html' };
const ex30Drag = near(0.28, 0.03, 'as given for this car', { source: 'Goodwood Road & Racing, 2024', link: 'https://www.goodwood.com/grr/car-reviews/volvo/volvo-ex30-twin-motor-performance-ultra/' });

export const SOLIDS: Solid[] = [
  {
    kind: 'solid',
    id: 'golf',
    name: 'VW Golf 8',
    blurb: 'Volkswagen’s hatchback from 2019, 4.28 m long, after the maker’s own drawings.',
    watch: 'The air follows the roof, then lets go at the back edge. Most of the drag comes from the low pressure behind the tailgate.',
    speed: { min: 20 * KMH, max: 200 * KMH, start: 110 * KMH },
    angle: { min: -20, max: 20, start: 0, label: 'Side wind', axis: 'yaw' },
    load: async () => (await import('./model')).golf(),
    room: { front: 2.4, back: 6, side: 2.1, above: 2.3 },
    floor: 0,
    ground: 'road',
    length: 4.28,
    lengthName: 'length of the car',
    round: 4.28,
    settle: 3,
    window: 3,
    known: (s) => (s.angle === 0 && !s.thick ? { drag: golfDrag } : {}),
    unknown: 'The published figure is for a car heading straight into the wind.',
  },
  {
    kind: 'solid',
    id: 'ex30',
    name: 'Volvo EX30',
    blurb: 'Volvo’s small electric car from 2023, 4.23 m long, after the maker’s own drawings.',
    watch: 'It is as long as the Golf but stands 10 cm taller. The spoiler carries the air on past the rear window before it lets go.',
    speed: { min: 20 * KMH, max: 200 * KMH, start: 110 * KMH },
    angle: { min: -20, max: 20, start: 0, label: 'Side wind', axis: 'yaw' },
    load: async () => (await import('./model')).ex30(),
    room: { front: 2.4, back: 6, side: 2.1, above: 2.4 },
    floor: 0,
    ground: 'road',
    length: 4.23,
    lengthName: 'length of the car',
    round: 4.23,
    settle: 3,
    window: 3,
    known: (s) => (s.angle === 0 && !s.thick ? { drag: ex30Drag } : {}),
    unknown: 'The published figure is for a car heading straight into the wind.',
  },
  {
    kind: 'solid',
    id: 'multivan',
    name: 'VW Multivan T7',
    blurb: 'Volkswagen’s van from 2021, 4.97 m long, after the maker’s own drawings.',
    watch: 'The sloping bonnet and windscreen lead the air up over the roof. Behind the tall, steep tail it leaves a wake as high as the van.',
    speed: { min: 20 * KMH, max: 200 * KMH, start: 110 * KMH },
    angle: { min: -20, max: 20, start: 0, label: 'Side wind', axis: 'yaw' },
    load: async () => (await import('./model')).multivan(),
    room: { front: 2.8, back: 7, side: 2.4, above: 2.9 },
    floor: 0,
    ground: 'road',
    length: 4.97,
    lengthName: 'length of the van',
    round: 4.97,
    settle: 3,
    window: 3,
    known: (s) => (s.angle === 0 && !s.thick ? { drag: vanDrag } : {}),
    unknown: 'The published figure is for a van heading straight into the wind.',
  },
  {
    kind: 'solid',
    id: 'porsche917',
    name: 'Porsche 917 K',
    blurb: 'The closed race car that won at Le Mans in 1970, 4.12 m long and only 94 cm high.',
    watch: 'The two halves of the tail turn the air up. That held the real car on the road; here the gap below it is too low for the grid, so the lift comes out wrong.',
    speed: { min: 50 * KMH, max: 360 * KMH, start: 240 * KMH },
    angle: { min: -20, max: 20, start: 0, label: 'Side wind', axis: 'yaw' },
    load: async () => (await import('./model')).porsche917(),
    room: { front: 2.4, back: 6, side: 2.1, above: 2.1 },
    floor: 0,
    ground: 'road',
    length: 4.12,
    lengthName: 'length of the car',
    round: 4.12,
    settle: 3,
    window: 3,
    known: (s) => (s.angle === 0 && !s.thick ? { drag: near(0.417, 0.03, 'measured on the car of 1971', racerFrom), lift: near(-0.306, 0.05, 'measured on the car of 1971', racerFrom) } : {}),
    unknown: 'The published figures are for a car heading straight into the wind.',
  },
  {
    kind: 'solid',
    id: 'cyclist',
    name: 'Cyclist',
    blurb: 'A racing cyclist down on the drops.',
    watch: 'Nearly all the drag is the rider’s, not the bicycle’s. The wake is wider than the shoulders.',
    speed: { min: 10 * KMH, max: 80 * KMH, start: 40 * KMH },
    angle: { min: -20, max: 20, start: 0, label: 'Side wind', axis: 'yaw' },
    load: async () => (await import('./model')).cyclists([{ x: 0, shirt: 0xf2b705 }]),
    room: { front: 1.1, back: 2.6, side: 0.9, above: 1.0 },
    floor: 0,
    ground: 'road',
    length: 1.7,
    lengthName: 'length of the bicycle',
    // the trunk, where most of the drag is
    round: 0.45,
    settle: 4,
    window: 4,
    dragArea: true,
    known: (s) => (s.angle === 0 && !s.thick ? { drag: between(0.24, 0.33, 'riders on the drops', { source: 'Crouch and others, Riding against the wind, 2017', link: 'https://link.springer.com/article/10.1007/s12283-017-0234-1' }) } : {}),
    unknown: 'The published range is for a rider heading straight into the wind.',
  },
  {
    kind: 'solid',
    id: 'cyclists',
    name: 'Two cyclists',
    blurb: 'The second rider sits on the wheel of the first.',
    watch: 'The second rider sits in the slow air behind the first. Compare the two drags on the right.',
    speed: { min: 10 * KMH, max: 80 * KMH, start: 40 * KMH },
    angle: { min: -20, max: 20, start: 0, label: 'Side wind', axis: 'yaw' },
    load: async () =>
      (await import('./model')).cyclists([
        { x: -0.92, shirt: 0xf2b705 },
        { x: 0.92, shirt: 0xd23b3b },
      ]),
    split: 0,
    room: { front: 1.0, back: 2.6, side: 0.9, above: 0.95 },
    floor: 0,
    ground: 'road',
    length: 1.7,
    lengthName: 'length of a bicycle',
    // the trunk, where most of the drag is
    round: 0.45,
    settle: 5,
    window: 5,
    dragArea: true,
    known: () => ({}),
    unknown: 'Published studies find that the second rider saves about 30 to 50% (23% in one computer study).',
  },
  {
    kind: 'solid',
    id: 'truck',
    name: 'Trophy truck',
    blurb: 'The desert racer from Baja Racer.',
    watch: 'Open wheels, an open bed and a spare tyre each leave a wake of their own.',
    speed: { min: 20 * KMH, max: 220 * KMH, start: 130 * KMH },
    angle: { min: -20, max: 20, start: 0, label: 'Side wind', axis: 'yaw' },
    load: async () => (await import('./model')).fromFile('truck'),
    room: { front: 2.6, back: 7, side: 2.4, above: 2.4 },
    floor: 0,
    ground: 'sand',
    length: 5.4,
    lengthName: 'length of the truck',
    round: 0,
    settle: 3,
    window: 3,
    known: () => ({}),
    unknown: 'No published figure was found for a trophy truck.',
  },
  {
    kind: 'solid',
    id: 'tank',
    name: 'Blocky tank',
    blurb: 'The tank from Block Breaker, built of cubes.',
    watch: 'Nothing but sharp corners. The air breaks away at the first one and never comes back.',
    speed: { min: 10 * KMH, max: 120 * KMH, start: 60 * KMH },
    angle: { min: -30, max: 30, start: 0, label: 'Side wind', axis: 'yaw' },
    load: async () => (await import('./model')).fromFile('tank'),
    room: { front: 3.4, back: 9, side: 3.2, above: 3.2 },
    floor: 0,
    skirt: 1.1,
    ground: 'field',
    length: 7.4,
    lengthName: 'length of the tank',
    round: 0,
    settle: 3,
    window: 3,
    known: () => ({}),
    unknown: 'Nobody has measured a tank made of cubes.',
  },
  {
    kind: 'solid',
    id: 'steam',
    name: 'Steam locomotive',
    blurb: 'The express engine from Engine Workbench, without its tender.',
    watch: 'The round front pushes the air aside in all directions, and the driving wheels stir it up below.',
    speed: { min: 20 * KMH, max: 200 * KMH, start: 120 * KMH },
    angle: { min: -20, max: 20, start: 0, label: 'Side wind', axis: 'yaw' },
    load: async () => (await import('./model')).fromFile('steam'),
    room: { front: 6, back: 16, side: 5, above: 4.6 },
    floor: 0,
    skirt: 1.5,
    ground: 'rails',
    length: 15.2,
    lengthName: 'length of the engine',
    round: 0,
    settle: 2.5,
    window: 2.5,
    known: () => ({}),
    unknown: 'No published figure was found for an engine without its train.',
  },
  {
    kind: 'solid',
    id: 'tgv',
    name: 'TGV',
    blurb: 'Two power cars from Engine Workbench, back to back, as a train of 45 m.',
    watch: 'The front nose parts the air gently. The air slides along the whole train, and the sloping tail leaves a smaller wake than a flat back would.',
    speed: { min: 50 * KMH, max: 320 * KMH, start: 300 * KMH },
    // turned any farther, so long a train would come too near the walls
    angle: { min: -10, max: 10, start: 0, label: 'Side wind', axis: 'yaw' },
    load: async () => (await import('./model')).trainOf('tgv', { gap: 0.5, width: 2.4, bottom: 0.8, top: 3.3 }),
    room: { front: 7, back: 18, side: 5, above: 4.6 },
    floor: 0,
    skirt: 1.2,
    ground: 'rails',
    length: 44.8,
    lengthName: 'length of the train',
    round: 3,
    settle: 1.5,
    // in a side wind the drag sways slowly
    window: 3,
    known: () => ({}),
    unknown: 'Published figures are for whole trains, which are more than four times as long.',
  },
  {
    kind: 'solid',
    id: 'canadair',
    name: 'Canadair',
    blurb: 'The water bomber from Fire Fighter, 26 m from tip to tip.',
    watch: 'The propellers send faster air over the wing. A swirl trails from each tip.',
    speed: { min: 100 * KMH, max: 360 * KMH, start: 200 * KMH },
    angle: { min: -8, max: 20, start: 5, label: 'Angle of attack', axis: 'pitch' },
    load: async () => (await import('./model')).fromFile('canadair'),
    room: { front: 9, back: 22, side: 6, above: 7.5 },
    length: 19.8,
    lengthName: 'length of the aircraft',
    round: 3,
    area: 100,
    areaName: 'area of the wing',
    settle: 2.5,
    window: 2.5,
    engine: { label: 'Engines', kind: 'propeller', start: 0.5, each: 1.5e6, text: (s) => `${Math.round(s * 100)}%` },
    known: () => ({}),
    unknown: 'No published figure was found for this aircraft.',
  },
  {
    kind: 'solid',
    id: 'helicopter',
    name: 'Helicopter',
    blurb: 'The tandem helicopter from Fire Fighter, low over the ground.',
    watch: 'The two rotors push the air down until it hits the ground and spreads. Raise the wind and the whole stream bends back.',
    speed: { min: 15 * KMH, max: 250 * KMH, start: 60 * KMH },
    angle: { min: -15, max: 10, start: 0, label: 'Nose up', axis: 'pitch' },
    load: async () => (await import('./model')).fromFile('helicopter'),
    room: { front: 9, back: 20, side: 8, above: 6 },
    floor: 9,
    ground: 'field',
    length: 16.4,
    lengthName: 'length of the helicopter',
    round: 0,
    settle: 2.5,
    window: 2.5,
    engine: { label: 'Rotors', kind: 'rotor', start: 1, each: 49000, text: (s, u) => (u === 'us' ? `${figures(s * 22000)} lb` : `${figures(s * 10)} t`) },
    known: () => ({}),
    unknown: 'No published figure was found for this aircraft. Lift is that of the body alone, which stands in the stream of its own rotors: it is they that carry it.',
  },
  {
    kind: 'solid',
    id: 'wing3',
    name: 'Wing with tips',
    blurb: 'A piece of wing 3 m long and 1 m deep, open at both ends.',
    watch: 'Air slips round the tips from the high pressure below to the low pressure above, and trails off in two swirls.',
    speed: { min: 40 * KMH, max: 300 * KMH, start: 120 * KMH },
    angle: { min: -10, max: 25, start: 10, label: 'Angle of attack', axis: 'pitch' },
    load: async () => (await import('./model')).wing(1, 3),
    room: { front: 0.9, back: 2.8, side: 0.9, above: 1.05 },
    length: 1,
    lengthName: 'depth of the wing',
    round: 1,
    area: 3,
    areaName: 'area of the wing',
    wake: 1.75,
    settle: 5,
    window: 3,
    known(s) {
      if (s.thick || s.angle < -6 || s.angle > 14) return {};
      const v = finiteWing(2 * Math.PI, 3) * (s.angle + 4) * DEG;
      return { lift: near(v, 0.06, 'a wing of this shape', THEORY) };
    },
    unknown: 'The theory holds only while the air follows the wing, in real air.',
  },
  {
    kind: 'solid',
    id: 'winglet',
    name: 'Wing with winglets',
    blurb: 'The same wing with its ends bent up by 45 cm, as on many airliners. Airbus calls them sharklets.',
    watch: 'The swirls behind the tips take less out of the wing for the lift it gives. Under “The air”, compare “Swirl drag for the lift” with that of the wing with tips.',
    speed: { min: 40 * KMH, max: 300 * KMH, start: 120 * KMH },
    angle: { min: -10, max: 25, start: 10, label: 'Angle of attack', axis: 'pitch' },
    load: async () => (await import('./model')).wingWithWinglets(1, 3),
    // a tunnel as large as that of the wing with tips, and so the same grid: they are there to be compared
    room: { front: 0.9, back: 2.8, side: 0.62, above: 0.87 },
    length: 1,
    lengthName: 'depth of the wing',
    round: 1,
    area: 3,
    areaName: 'area of the wing without winglets',
    wake: 1.75,
    settle: 5,
    window: 3,
    known: () => ({}),
    unknown: 'No published figure was found for a wing of this shape.',
  },
  {
    kind: 'solid',
    id: 'ball',
    name: 'Ball',
    blurb: 'A smooth ball the size of a football.',
    watch: 'Spin it and the wake is thrown to one side: that is how a free kick bends. Past 80 km/h or so its drag coefficient falls.',
    speed: { min: 5 * KMH, max: 160 * KMH, start: 36 * KMH },
    spin: 2,
    load: async () => (await import('./model')).ball(0.11),
    room: { front: 0.3, back: 0.75, side: 0.27, above: 0.27 },
    length: 0.22,
    lengthName: 'width of the ball',
    round: 0.22,
    area: Math.PI * 0.11 ** 2,
    settle: 8,
    window: 8,
    known: (s) => (s.spin === 0 ? { drag: near(ballDrag(s.reynolds), 0.08, 'measured on smooth balls', MORRISON) } : {}),
    unknown: 'The published figures are for a ball that does not spin.',
  },
  {
    kind: 'solid',
    id: 'cube',
    name: 'Crate',
    blurb: 'A cube, 1 m on a side.',
    watch: 'A pillow of still air sits on the front, and the flow breaks away at every edge.',
    speed: { min: 10 * KMH, max: 150 * KMH, start: 50 * KMH },
    angle: { min: -45, max: 45, start: 0, label: 'Turned', axis: 'yaw' },
    load: async () => (await import('./model')).cube(1),
    room: { front: 1.3, back: 3.2, side: 1.2, above: 1.2 },
    length: 1,
    lengthName: 'side of the crate',
    round: 0,
    area: 1,
    settle: 7,
    window: 7,
    known(s) {
      if (s.reynolds < 5000) return {};
      if (s.angle === 0) return { drag: between(1.05, 1.07, 'measured, face on', WHITE) };
      if (Math.abs(s.angle) > 44) return { drag: near(0.81 * Math.SQRT2, 0.04, 'measured, edge on', WHITE) };
      return {};
    },
    unknown: 'Published figures are for a cube face on or edge on, in real air.',
  },
];

/** A shape the user has drawn. */
export function drawnShape(loops: Loop[]): Flat {
  return {
    kind: 'flat',
    id: 'drawn',
    name: 'Your drawing',
    blurb: 'The shape you drew, 1 m from end to end.',
    watch: 'Look for where the air lets go of the shape. The earlier it does, the wider the wake and the higher the drag.',
    speed: { min: 10 * KMH, max: 250 * KMH, start: 80 * KMH },
    angle: { min: -45, max: 45, start: 0, label: 'Tilt', axis: 'pitch' },
    spin: 1,
    loops,
    tunnel: 2.4,
    length: 1,
    lengthName: 'length of the shape',
    round: 1,
    settle: 6,
    window: 6,
    known: () => ({}),
    unknown: 'Nobody has measured your shape before.',
  };
}

/** The Golf took the place of a car of no make, and links to that one still go round. */
const ONCE: Record<string, string> = { car: 'golf' };

export const shapeById = (id: string): Shape | undefined => [...FLATS, ...SOLIDS].find((s) => s.id === (ONCE[id] ?? id));
