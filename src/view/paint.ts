/**
 * The colours of the pictures. Speed runs through one hue, from dark for still air to light for
 * fast; what has two sides, pressure and swirl, goes from blue through grey to red.
 */
export type Picture = 'none' | 'speed' | 'pressure' | 'swirl';

type Rgb = [number, number, number];
const hex = (h: string): Rgb => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as Rgb;

const SPEED = ['#0c1520', '#143a63', '#2a78c8', '#86bdf5', '#eef6ff'];
const SIDES = ['#8fc3fb', '#338ced', '#383838', '#d9493f', '#ffa99b'];

const vec = (h: string) => `vec3(${hex(h).map((v) => v.toFixed(4)).join(', ')})`;
const ramp = (name: string, stops: string[]) => `
vec3 ${name}(float t) {
  t = clamp(t, 0.0, 1.0) * ${(stops.length - 1).toFixed(1)};
  ${stops
    .slice(0, -1)
    .map((s, i) => `${i ? 'else ' : ''}${i < stops.length - 2 ? `if (t < ${(i + 1).toFixed(1)}) ` : ''}return mix(${vec(s)}, ${vec(stops[i + 1])}, t - ${i.toFixed(1)});`)
    .join('\n  ')}
}`;

/** GLSL: colours for values from 0 to 1. */
export const RAMPS = ramp('speedColour', SPEED) + ramp('sideColour', SIDES);

/** The same colours as a CSS gradient, for the key. */
export const gradient = (p: Picture): string => `linear-gradient(90deg, ${(p === 'speed' ? SPEED : SIDES).join(', ')})`;

/** Speeds are shown from still to this many times the wind. */
export const SPEED_SPAN = 2;
/** Pressures are shown to either side of that of the undisturbed air, in units of the pressure of the wind brought to a stop. */
export const PRESSURE_SPAN = 1.2;

export const SMOKE = { top: '#a9cffb', bottom: '#f3a05c', plain: '#dfe6ee', hand: '#ffd98a' };
export const LIFT = '#338ced';
export const DRAG = '#e76624';
export const SIDE = '#9085e9';
export const glslColour = vec;
