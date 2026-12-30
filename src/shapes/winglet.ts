import type { BufferGeometry } from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { skin, steps, type V3 } from './loft';
import { naca, tailSlope } from './outline';

/** The bend from the wing into the winglet: its radius in m, and how far it goes; upright would be 90°. */
const BEND = 0.2;
const LEAN = (75 * Math.PI) / 180;
/** m above the wing */
const HEIGHT = 0.45;
/** depth of the end, as a share of that of the wing */
const TAPER = 0.5;

/** camber of the section, and where along it that is greatest: the same as those of the wing */
const [CAMBER, AT] = [0.04, 0.4];

const curve = BEND * LEAN;
const straight = (HEIGHT - BEND * (1 - Math.cos(LEAN))) / Math.sin(LEAN);

/** Where the skin is `s` metres on from the end of the wing: how far out, how far up, and how steep. */
function bent(s: number): { out: number; up: number; a: number } {
  const a = Math.min(s, curve) / BEND;
  const on = Math.max(0, s - curve);
  return { out: BEND * Math.sin(a) + on * Math.cos(a), up: BEND * (1 - Math.cos(a)) + on * Math.sin(a), a };
}

/** The tail of the winglet on one side (-1 or 1), from the wing to its end. */
export const wingletTail = (chord: number, span: number, side: number): { at: V3; across: V3 }[] =>
  [...steps(0, curve, 4), curve + straight].map((s) => {
    const { out, up, a } = bent(s);
    return { at: [0.75 * chord, up, side * (span / 2 + out)], across: [-tailSlope(CAMBER, AT), Math.cos(a), -side * Math.sin(a)] };
  });

/**
 * The two ends of a wing `chord` deep and `span` long, bent up into winglets: the section of the wing goes on
 * round the bend and gets smaller on the way up, with the nose swept back and the tail straight.
 */
export function winglets(chord: number, span: number): BufferGeometry[] {
  const section = naca(CAMBER, AT, 0.12, 40);
  /** the section `s` metres on from the end of the wing, along its skin */
  const row = (s: number, side: number): V3[] => {
    const { out, up, a } = bent(s);
    const deep = chord * (1 - (1 - TAPER) * (s / (curve + straight)));
    const back = 0.75 * (chord - deep);
    return section.map(([x, y]) => [x * deep + back, up + y * deep * Math.cos(a), side * (span / 2 + out - y * deep * Math.sin(a))] as V3);
  };
  const ways = steps(0, curve + straight, 24);
  // both run from right to left, so that both are the right way out
  return [ways.map((s) => row(s, -1)), ways.map((s) => row(s, 1)).reverse()].map((rows) => toCreasedNormals(skin(rows, true, true), 0.6));
}
