import type { BufferGeometry } from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { skin, steps, type V3 } from './loft';
import { naca } from './outline';

/** The bend from the wing into the winglet: its radius in m, and how far it goes; upright would be 90°. */
const BEND = 0.2;
const LEAN = (75 * Math.PI) / 180;
/** m above the wing */
const HEIGHT = 0.45;
/** depth of the end, as a share of that of the wing */
const TAPER = 0.5;

const curve = BEND * LEAN;
const straight = (HEIGHT - BEND * (1 - Math.cos(LEAN))) / Math.sin(LEAN);

/**
 * The two ends of a wing `chord` deep and `span` long, bent up into winglets: the section of the wing goes on
 * round the bend and gets smaller on the way up, with the nose swept back and the tail straight.
 */
export function winglets(chord: number, span: number): BufferGeometry[] {
  const section = naca(0.04, 0.4, 0.12, 40);
  /** the section `s` metres on from the end of the wing, along its skin */
  const row = (s: number, side: number): V3[] => {
    const a = Math.min(s, curve) / BEND;
    const on = Math.max(0, s - curve);
    const out = BEND * Math.sin(a) + on * Math.cos(a);
    const up = BEND * (1 - Math.cos(a)) + on * Math.sin(a);
    const deep = chord * (1 - (1 - TAPER) * (s / (curve + straight)));
    const back = 0.75 * (chord - deep);
    return section.map(([x, y]) => [x * deep + back, up + y * deep * Math.cos(a), side * (span / 2 + out - y * deep * Math.sin(a))] as V3);
  };
  const ways = steps(0, curve + straight, 24);
  // both run from right to left, so that both are the right way out
  return [ways.map((s) => row(s, -1)), ways.map((s) => row(s, 1)).reverse()].map((rows) => toCreasedNormals(skin(rows, true, true), 0.6));
}
