import * as THREE from 'three';
import { mesh, paint, steps } from './loft';

/** The openings that a car body has in its sides for the wheels, m. */
export interface Arches {
  /** where the wheels stand along the car */
  at: readonly number[];
  /** height of the middle of a wheel */
  up: number;
  /** radius of the opening */
  radius: number;
  /** how far from the middle of the car the wells begin */
  well: number;
}

/** How high the opening over a wheel reaches here; 0 where there is none. */
export function openingAt({ at, up, radius }: Arches, x: number): number {
  for (const a of at) if (Math.abs(x - a) < radius) return up + Math.sqrt(radius * radius - (x - a) ** 2);
  return 0;
}

/** Places along a body to put sections through, `n` steps from one end to the other and closer together where the openings curve. */
export function sectionsAlong({ at, radius }: Arches, from: number, to: number, n: number): number[] {
  const along = new Set(steps(from, to, n));
  for (const a of at) {
    for (const x of along) if (Math.abs(x - a) < radius + 0.02) along.delete(x);
    for (let i = 0; i <= 26; i++) along.add(a - (radius - 1e-5) * Math.cos((i / 26) * Math.PI));
    along.add(a - radius - 1e-5).add(a + radius + 1e-5);
  }
  return [...along].sort((a, b) => a - b);
}

/** The wells, black inside, down to the sill and out to just short of the side of the body. */
export function linings({ at, up, radius, well }: Arches, side: (x: number) => number, sill: (x: number) => number): THREE.Mesh {
  const black = paint(0x0c0d0f, 1);
  black.side = THREE.DoubleSide;
  const out: THREE.BufferGeometry[] = [];
  const r = radius - 0.004;
  for (const x of at)
    for (const s of [1, -1]) {
      const depth = side(x) - well - 0.03;
      const from = Math.acos((up - sill(x)) / r);
      const arc = 2 * (Math.PI - from);
      out.push(new THREE.CylinderGeometry(r, r, depth, 40, 1, true, from, arc).rotateX(Math.PI / 2).translate(x, up, s * (well + depth / 2)));
      const wall = new THREE.Shape().absarc(0, 0, r, from - Math.PI / 2, from - Math.PI / 2 + arc, false);
      out.push(new THREE.ExtrudeGeometry(wall, { depth: 0.01, bevelEnabled: false, curveSegments: 40 }).translate(x, up, s * (well + 0.006) - 0.005));
    }
  return mesh(out, black);
}
