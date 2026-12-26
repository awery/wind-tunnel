import type { Settings, SmokeStyle } from '../tunnel/settings';
import type { Picture } from '../view/paint';
import type { Cut, RakeKind } from '../view/SolidView';
import type { ViewName } from '../view/Stage';

/** What a step sets; the rest stays as it is. Speeds in km/h. */
export interface Setup {
  shape?: string;
  kmh?: number;
  angle?: number;
  spin?: number;
  thick?: number;
  ground?: boolean;
  engine?: number;
  smoke?: SmokeStyle;
  picture?: Picture;
  cut?: Cut;
  cutAt?: number;
  painted?: boolean;
  rake?: RakeKind;
  view?: ViewName;
}

export interface Experiment {
  id: string;
  title: string;
  about: string;
  steps: { do: string; see: string; set: Setup }[];
}

export type { Settings };

/** Things to try. Each step puts the tunnel as it should be; what to look for stands beside it. */
export const EXPERIMENTS: Experiment[] = [
  {
    id: 'row',
    title: 'Swirls in a row',
    about: 'Why wires hum and flags flap.',
    steps: [
      { do: 'Put a round post in the wind', see: 'A swirl peels off the top, then one off the bottom, over and over. Under “The air” you can read how many pairs leave each second.', set: { shape: 'post', kmh: 50, smoke: 'halves', picture: 'none', thick: 0, spin: 0 } },
      { do: 'Double the wind', see: 'The swirls come nearly twice as often, but the distance between them stays about the same.', set: { shape: 'post', kmh: 100 } },
      { do: 'Show the swirls themselves', see: 'Red turns one way and blue the other. The lift line swings to and fro with them: that is the push that makes a wire hum.', set: { shape: 'post', kmh: 100, picture: 'swirl', smoke: 'off' } },
    ],
  },
  {
    id: 'thick',
    title: 'From honey to air',
    about: 'The same post in air that gets thinner and thinner.',
    steps: [
      { do: 'Make the air very thick', see: 'Below a Reynolds number of about 40 (read it under “The air”) the flow is calm. Two swirls sit behind the post and never leave.', set: { shape: 'post', kmh: 50, thick: 0.7, smoke: 'lines', picture: 'none', spin: 0 } },
      { do: 'Thin it a little', see: 'Past a Reynolds number of about 47 the wake begins to sway. Give it a moment: it starts small and grows.', set: { shape: 'post', kmh: 50, thick: 0.36 } },
      { do: 'Back to real air', see: 'Now the swirls break up into smaller ones as they go.', set: { shape: 'post', kmh: 50, thick: 0 } },
    ],
  },
  {
    id: 'crisis',
    title: 'More wind, less drag',
    about: 'A round post does something odd at high speed.',
    steps: [
      { do: 'Wind at 90 km/h', see: 'Wait for the numbers to settle, then note the drag and its coefficient, about 1.3.', set: { shape: 'post', kmh: 90, thick: 0, spin: 0, smoke: 'lines', picture: 'none' } },
      { do: 'Now 230 km/h', see: 'The air clings to the post for longer and the wake gets narrow. The coefficient falls to less than half of what it was. Dimples on a golf ball bring this about at a much lower speed.', set: { shape: 'post', kmh: 230 } },
    ],
  },
  {
    id: 'stall',
    title: 'Make a wing stall',
    about: 'More angle gives more lift, up to a point.',
    steps: [
      { do: 'Fly at a small angle', see: 'The smoke follows the wing all the way to the back. Note the lift.', set: { shape: 'wing', kmh: 120, angle: 4, thick: 0, smoke: 'lines', picture: 'none' } },
      { do: 'Raise the nose to 10°', see: 'More lift, and a little more drag.', set: { shape: 'wing', angle: 10 } },
      { do: 'Raise it to 20°', see: 'The air lets go of the top. Drag shoots up and the lift shakes: the wing has stalled.', set: { shape: 'wing', angle: 20 } },
      { do: 'See the pressure', see: 'Back at 8°. Blue is low pressure, red is high. The wing is pulled up from above more than it is pushed from below.', set: { shape: 'wing', angle: 8, picture: 'pressure' } },
    ],
  },
  {
    id: 'race',
    title: 'Do the two halves meet again?',
    about: 'A well-known story about wings, put to the test.',
    steps: [
      { do: 'Send puffs of smoke', see: 'People say that the air above has to hurry to meet the air below at the back. Follow one row of puffs: the upper ones arrive well before the lower ones. They never meet again.', set: { shape: 'wing', kmh: 120, angle: 8, thick: 0, smoke: 'puffs', picture: 'none' } },
      { do: 'Compare the speeds', see: 'Light is fast, dark is slow. The air above is fast because the pressure there is low, not because it is late.', set: { shape: 'wing', angle: 8, picture: 'speed' } },
    ],
  },
  {
    id: 'tail',
    title: 'What a tail is worth',
    about: 'Two posts of the same thickness.',
    steps: [
      { do: 'Measure the round post', see: 'Note the drag once the numbers have settled.', set: { shape: 'post', kmh: 80, thick: 0, spin: 0, smoke: 'lines', picture: 'none' } },
      { do: 'Give it a tail', see: 'Just as thick, but the air can close up behind it. The drag falls to a small part of what it was.', set: { shape: 'fairing', kmh: 80, angle: 0 } },
    ],
  },
  {
    id: 'kick',
    title: 'Bend it',
    about: 'Why a spinning ball does not fly straight.',
    steps: [
      { do: 'A ball without spin', see: 'The wake goes straight back, and there is hardly any lift.', set: { shape: 'ball', kmh: 36, spin: 0, thick: 0, smoke: 'lines', rake: 'upright', view: 'side', picture: 'none' } },
      { do: 'Give it backspin', see: 'The top moves along with the wind and takes the air with it. The wake is thrown down, and the ball is pushed up.', set: { shape: 'ball', spin: 1 } },
      { do: 'Spin it the other way', see: 'Topspin: now the ball is pushed down. Turn it on its side and you have a bending free kick.', set: { shape: 'ball', spin: -1 } },
    ],
  },
  {
    id: 'wheel',
    title: 'Ride in the slow air',
    about: 'What a cyclist saves behind another one.',
    steps: [
      { do: 'Two riders in line', see: 'Compare “First” and “Second” at the right once the numbers have settled.', set: { shape: 'cyclists', kmh: 40, angle: 0, ground: true, smoke: 'lines', rake: 'upright', picture: 'speed', cut: 'along', cutAt: 0.5, view: 'side' } },
      { do: 'Let the wind come from the side', see: 'The slow air slides off to one side, and the second rider loses the shelter. That is why riders spread out across the road in a side wind.', set: { shape: 'cyclists', angle: 15, picture: 'speed', cut: 'level', cutAt: 0.35, rake: 'level', view: 'top' } },
    ],
  },
  {
    id: 'car',
    title: 'Where a car’s drag comes from',
    about: 'It is not only the front.',
    steps: [
      { do: 'Paint the pressure on the car', see: 'Red pushes, blue pulls. The nose is pushed back, and the whole tail is pulled back.', set: { shape: 'car', kmh: 100, angle: 0, ground: true, painted: true, picture: 'none', smoke: 'lines', rake: 'upright', view: 'corner' } },
      { do: 'Cut through the wake', see: 'The dark patch is air that the car drags along with it. The larger it is, the more fuel it takes.', set: { shape: 'car', painted: false, picture: 'speed', cut: 'along', cutAt: 0.5, view: 'side' } },
      { do: 'Drive twice as fast', see: 'The coefficient changes little, but the force is about four times as large, and the power about eight times.', set: { shape: 'car', kmh: 200 } },
    ],
  },
  {
    id: 'down',
    title: 'The wind of a helicopter',
    about: 'It stays up by throwing air down.',
    steps: [
      { do: 'Hang low over the ground', see: 'The air rushes down through both rotors, hits the ground and spreads.', set: { shape: 'helicopter', kmh: 15, angle: 0, engine: 1, ground: true, picture: 'speed', cut: 'along', cutAt: 0.5, smoke: 'lines', rake: 'upright', view: 'side' } },
      { do: 'Fly forward', see: 'The stream bends back. It no longer reaches the ground under the aircraft but well behind it.', set: { shape: 'helicopter', kmh: 100 } },
    ],
  },
  {
    id: 'tips',
    title: 'Swirls at the wing tips',
    about: 'What every wing with ends leaves behind.',
    steps: [
      { do: 'A piece of wing in the wind', see: 'Smoke that passes near a tip is rolled up from below to above.', set: { shape: 'wing3', kmh: 120, angle: 12, smoke: 'lines', rake: 'level', picture: 'none', view: 'corner' } },
      { do: 'Cut across the wake', see: 'Two swirls, red and blue, one behind each tip, turning against each other. They cost the wing part of its lift.', set: { shape: 'wing3', angle: 12, smoke: 'off', picture: 'swirl', cut: 'across', cutAt: 0.55, view: 'corner' } },
    ],
  },
];
