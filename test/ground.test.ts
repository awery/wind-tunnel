import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { turnOf } from '../src/tunnel/solid';
import { onRoad } from '../src/view/ground';

describe('the road under a vehicle', () => {
  const [x0, x1, width] = [-4, 8, 6];
  const piece = { length: 9, width: 12 };
  /** where a place in the tunnel falls on the painted stretch, m: along the road, and to the side of its middle */
  const painted = (x: number, z: number, road: number, degrees: number) => {
    const at = new Vector3((x - x0) / (x1 - x0), 0.5 - z / width, 1).applyMatrix3(onRoad(x0, x1, width, piece, road, (degrees * Math.PI) / 180));
    return { along: at.x * piece.length + x0, aside: (0.5 - at.y) * piece.width };
  };
  /** a place on the vehicle, in the tunnel */
  const from = (x: number, z: number, degrees: number): [number, number] => {
    const m = turnOf('yaw', degrees);
    return [m[0] * x + m[6] * z, m[2] * x + m[8] * z];
  };

  it.each([0, 20, -20])('points the way the vehicle does, turned by %s°', (degrees) => {
    for (const [x, z] of [[-2, 0.8], [2, 0.8], [0, -1.75], [3, 0]]) {
      const p = painted(...from(x, z, degrees), 0, degrees);
      expect(p.along).toBeCloseTo(x, 6);
      expect(p.aside).toBeCloseTo(z, 6);
    }
  });

  it('runs back along the vehicle, not along the wind', () => {
    // a mark on the road is a metre further back once the vehicle has gone a metre
    const [before, after] = [painted(...from(1, 0.5, 15), 3, 15), painted(...from(2, 0.5, 15), 4, 15)];
    expect(after.along).toBeCloseTo(before.along, 6);
    expect(after.aside).toBeCloseTo(before.aside, 6);
  });
});
