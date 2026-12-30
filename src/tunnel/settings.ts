/** What the user has asked of the tunnel. */
export interface Settings {
  /** m/s */
  speed: number;
  /** degrees, nose up or wind from the side */
  angle: number;
  /** speed of the turning surface over that of the wind; more than 0 lifts */
  spin: number;
  /** 0 for real air, up to 1 for the thickest */
  thick: number;
  /** whether the floor runs with the wind and the wheels turn */
  ground: boolean;
  /** share of the power of propellers or rotors */
  engine: number;
}

/** One reading: coefficients on the shape's own reference length or area, as they would be in the open. */
export interface Reading {
  drag: number;
  lift: number;
  /** towards the viewer, 3D only */
  side: number;
  /** the part of the drag that a second body has */
  second: number;
  /** the part of the drag that goes into the swirls behind the tips of a wing, where that is measured */
  swirl?: number;
}

export type SmokeStyle = 'lines' | 'puffs' | 'halves' | 'off';

/** Move `now` towards `want`, most of the way in `time` seconds. */
export function follow(now: number, want: number, dt: number, time: number, close = 1e-4): number {
  const next = want + (now - want) * Math.exp((-3 * dt) / time);
  return Math.abs(next - want) < close * Math.max(1, Math.abs(want)) ? want : next;
}

/** Move `now` towards `want` by no more than `most`. */
export function creep(now: number, want: number, most: number): number {
  return Math.abs(want - now) <= most ? want : now + Math.sign(want - now) * most;
}
