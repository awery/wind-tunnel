import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** The nose points to -x, against the wind; y is up and z is across. */
export type V3 = [number, number, number];

/** A smooth curve through values given at increasing places (monotone cubic, so it never overshoots). */
export function through(points: readonly (readonly [number, number])[]): (x: number) => number {
  const n = points.length;
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) slope.push((points[i + 1][1] - points[i][1]) / (points[i + 1][0] - points[i][0]));
  const m = points.map((_, i) => {
    if (i === 0) return slope[0];
    if (i === n - 1) return slope[n - 2];
    const a = slope[i - 1];
    const b = slope[i];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  return (x) => {
    if (x <= points[0][0]) return points[0][1];
    if (x >= points[n - 1][0]) return points[n - 1][1];
    let i = 0;
    while (x > points[i + 1][0]) i++;
    const h = points[i + 1][0] - points[i][0];
    const t = (x - points[i][0]) / h;
    const a = points[i][1];
    const b = points[i + 1][1];
    return a * (1 + 2 * t) * (1 - t) ** 2 + m[i] * h * t * (1 - t) ** 2 + b * t * t * (3 - 2 * t) + m[i + 1] * h * t * t * (t - 1);
  };
}

/** A skin over rows of points; every row has as many. `closed` joins the last point of a row to its first. */
export function skin(rows: V3[][], closed: boolean, caps = false): THREE.BufferGeometry {
  const w = rows[0].length;
  const at: number[] = [];
  for (const r of rows) for (const p of r) at.push(...p);
  const index: number[] = [];
  for (let j = 0; j < rows.length - 1; j++)
    for (let i = 0; i < (closed ? w : w - 1); i++) {
      const a = j * w + i;
      const b = j * w + ((i + 1) % w);
      index.push(a, b, a + w, b, b + w, a + w);
    }
  const g = new THREE.BufferGeometry();
  if (caps)
    for (const j of [0, rows.length - 1]) {
      const mid = [0, 1, 2].map((k) => rows[j].reduce((s, p) => s + p[k], 0) / w);
      const c = at.length / 3;
      at.push(...mid);
      for (let i = 0; i < w; i++) {
        const a = j * w + i;
        const b = j * w + ((i + 1) % w);
        if (j === 0) index.push(c, b, a);
        else index.push(c, a, b);
      }
    }
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** A limb: a round bar from one point to another, with rounded ends, thinner or thicker at the far one. */
export function limb(a: V3, b: V3, ra: number, rb: number, sides = 14): THREE.BufferGeometry {
  const from = new THREE.Vector3(...a);
  const axis = new THREE.Vector3(...b).sub(from);
  const len = axis.length();
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.clone().normalize());
  const profile: THREE.Vector2[] = [];
  for (let i = 0; i <= 6; i++) {
    const t = (i / 6) * (Math.PI / 2);
    profile.push(new THREE.Vector2(ra * Math.sin(t), -ra * Math.cos(t)));
  }
  for (let i = 0; i <= 6; i++) {
    const t = (i / 6) * (Math.PI / 2);
    profile.push(new THREE.Vector2(rb * Math.cos(t), len + rb * Math.sin(t)));
  }
  return new THREE.LatheGeometry(profile, sides).applyQuaternion(turn).translate(...a);
}

export function blob(at: V3, r: V3, tilt = 0): THREE.BufferGeometry {
  return new THREE.SphereGeometry(1, 28, 18).scale(...r).rotateZ(tilt).translate(...at);
}

export function box(size: V3, at: V3, tilt = 0): THREE.BufferGeometry {
  return new THREE.BoxGeometry(...size).rotateZ(tilt).translate(...at);
}

/** A ring standing in the plane of the wind, such as a tyre. */
export function ring(at: V3, r: number, thick: number, sides = 48): THREE.BufferGeometry {
  return new THREE.TorusGeometry(r, thick, 10, sides).translate(...at);
}

/** A disc or drum with its axis across the wind. */
export function drum(at: V3, r: number, width: number, sides = 32): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(r, r, width, sides).rotateX(Math.PI / 2).translate(...at);
}

export function mesh(parts: THREE.BufferGeometry[], material: THREE.Material): THREE.Mesh {
  const plain = parts.map((g) => {
    const p = g.index ? g.toNonIndexed() : g;
    for (const name of Object.keys(p.attributes)) if (name !== 'position' && name !== 'normal') p.deleteAttribute(name);
    return p;
  });
  return new THREE.Mesh(mergeGeometries(plain), material);
}

export const paint = (color: number, roughness = 0.45, metalness = 0.05): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color, roughness, metalness });

/** From one value to another in `n` even steps, both ends included. */
export const steps = (a: number, b: number, n: number): number[] => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
