/**
 * Turns a 3D model into a solid the air can flow round: a box of distances to its
 * surface, negative inside. The model may be made of any number of loose parts that
 * overlap or do not quite close, as models drawn for the eye are.
 */

export interface Solid {
  /** distances in metres, x fastest, then y, then z */
  data: Float32Array;
  size: [number, number, number];
  /** edge of one of the small cubes, m */
  step: number;
  /** corner of the box, m */
  origin: [number, number, number];
  /** area seen from the front, m2; what `skirt` put under the floor does not count */
  frontal: number;
  /** m3, counted in the same way */
  volume: number;
}

/** Small cubes to one cell of the tunnel. */
export const FINER = 3;
const PAD = 6;
/** Gaps up to twice this wide are closed, cells of the tunnel. */
const CLOSED = 0.8;
/** How thick a sheet has to be to hold the air wherever it lies between the cells, cells of the tunnel. */
const HOLDS = 1.2;
const FAR = 1e9;

/** Squared distance along one line of samples, exact (Felzenszwalb and Huttenlocher). */
function sweep(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array): void {
  let k = 0;
  v[0] = 0;
  z[0] = -FAR;
  z[1] = FAR;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = FAR;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const m = q - v[k];
    d[q] = m * m + f[v[k]];
  }
}

/** Distance from every cube to the nearest one for which `is` holds, in cubes. */
function distances(is: (i: number) => boolean, [nx, ny, nz]: [number, number, number]): Float32Array {
  const out = new Float32Array(nx * ny * nz);
  for (let i = 0; i < out.length; i++) out[i] = is(i) ? 0 : 1e6;
  const m = Math.max(nx, ny, nz);
  const f = new Float64Array(m);
  const d = new Float64Array(m);
  const v = new Int32Array(m);
  const z = new Float64Array(m + 1);
  const run = (start: number, stride: number, n: number) => {
    let busy = false;
    for (let q = 0; q < n; q++) {
      f[q] = out[start + q * stride];
      if (f[q] < 1e6) busy = true;
    }
    if (!busy) return;
    sweep(f, n, d, v, z);
    for (let q = 0; q < n; q++) out[start + q * stride] = d[q];
  };
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) run((k * ny + j) * nx, 1, nx);
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) run(k * ny * nx + i, nx, ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) run(j * nx + i, nx * ny, nz);
  for (let i = 0; i < out.length; i++) out[i] = Math.sqrt(out[i]);
  return out;
}

/**
 * Models are often open below, where nobody looks, and hollow. What has a wall above it, on
 * both sides, in front and behind is taken for the inside, and filled.
 */
export function fillHollows(full: Uint8Array, [nx, ny, nz]: readonly [number, number, number]): void {
  const count = nx * ny * nz;
  const walls = new Uint8Array(count);
  /** go along lines of `n` cubes and count the cubes that have something behind them on the line */
  const look = (starts: (visit: (start: number) => void) => void, stride: number, n: number) =>
    starts((start) => {
      let met = 0;
      for (let q = 0, i = start; q < n; q++, i += stride) {
        walls[i] += met;
        if (full[i]) met = 1;
      }
    });
  const rows = (visit: (s: number) => void, first: number) => {
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) visit((k * ny + j) * nx + first);
  };
  const across = (visit: (s: number) => void, first: number) => {
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) visit((first * ny + j) * nx + i);
  };
  look((v) => rows(v, 0), 1, nx);
  look((v) => rows(v, nx - 1), -1, nx);
  look((v) => across(v, 0), nx * ny, nz);
  look((v) => across(v, nz - 1), -nx * ny, nz);
  look(
    (v) => {
      for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) v((k * ny + ny - 1) * nx + i);
    },
    -nx,
    ny,
  );
  for (let i = 0; i < count; i++) if (walls[i] === 5) full[i] = 1;
}

/**
 * The space among the wheels of a locomotive or between the tracks of a tank is about one cell wide.
 * What such a grid makes of the air in there is not air, so everything below what hangs less than
 * `skirt` cubes over the floor is closed off.
 */
export function closeBelow(full: Uint8Array, [nx, ny, nz]: readonly [number, number, number], skirt: number): void {
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) {
      const foot = k * ny * nx + i;
      let j = 0;
      while (j < skirt && j < ny && !full[foot + j * nx]) j++;
      if (j < skirt && j < ny) for (let q = 0; q < j; q++) full[foot + q * nx] = 1;
    }
}

/**
 * `triangles` holds nine numbers for each; `cell` is the size of a cell of the tunnel, m. What hangs
 * less than `skirt` metres over the model's own zero gets no air under it.
 */
export function solidify(triangles: Float32Array, cell: number, skirt = 0): Solid {
  const step = cell / FINER;
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < triangles.length; i++) {
    const a = i % 3;
    if (triangles[i] < lo[a]) lo[a] = triangles[i];
    if (triangles[i] > hi[a]) hi[a] = triangles[i];
  }
  const size = lo.map((v, a) => Math.ceil((hi[a] - v) / step) + 2 * PAD) as [number, number, number];
  const origin = lo.map((v) => v - PAD * step) as [number, number, number];
  const [nx, ny, nz] = size;
  const count = nx * ny * nz;

  // 1 where the surface goes through
  const mark = new Uint8Array(count);
  const g = (v: number, a: number) => (v - origin[a]) / step;
  for (let t = 0; t < triangles.length; t += 9) {
    const ax = g(triangles[t], 0);
    const ay = g(triangles[t + 1], 1);
    const az = g(triangles[t + 2], 2);
    const ux = g(triangles[t + 3], 0) - ax;
    const uy = g(triangles[t + 4], 1) - ay;
    const uz = g(triangles[t + 5], 2) - az;
    const vx = g(triangles[t + 6], 0) - ax;
    const vy = g(triangles[t + 7], 1) - ay;
    const vz = g(triangles[t + 8], 2) - az;
    const longest = Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(ux - vx, uy - vy, uz - vz));
    const n = Math.max(1, Math.ceil(longest / 0.7));
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= n - i; j++) {
        const u = i / n;
        const v = j / n;
        const x = Math.floor(ax + u * ux + v * vx);
        const y = Math.floor(ay + u * uy + v * vy);
        const z = Math.floor(az + u * uz + v * vz);
        mark[(z * ny + y) * nx + x] = 1;
      }
  }

  // 2 where the air outside can get to
  const stack = new Int32Array(count);
  let top = 0;
  stack[top++] = 0;
  mark[0] = 2;
  const sx = 1;
  const sy = nx;
  const sz = nx * ny;
  while (top > 0) {
    const i = stack[--top];
    const x = i % nx;
    const y = Math.floor(i / nx) % ny;
    const z = Math.floor(i / sz);
    const visit = (j: number) => {
      if (mark[j] === 0) {
        mark[j] = 2;
        stack[top++] = j;
      }
    };
    if (x > 0) visit(i - sx);
    if (x < nx - 1) visit(i + sx);
    if (y > 0) visit(i - sy);
    if (y < ny - 1) visit(i + sy);
    if (z > 0) visit(i - sz);
    if (z < nz - 1) visit(i + sz);
  }
  const full = new Uint8Array(count);
  for (let i = 0; i < count; i++) full[i] = mark[i] === 2 ? 0 : 1;
  fillHollows(full, size);
  if (skirt > 0) closeBelow(full, size, Math.round((skirt - origin[1]) / step));

  // Wires and rods thinner than a cell are left out, for the grid would make them many times too thick.
  const depth = distances((i) => full[i] === 0, size);
  const core = distances((i) => depth[i] > FINER / 2, size);
  /** how many cubes are full up to `r` away on every side */
  const crowd = (i: number, r: number): number => {
    let n = 0;
    for (let z = -r; z <= r; z++) for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) n += full[i + z * sz + y * sy + x];
    return n;
  };
  // Looking farther, a rod goes on in one direction and a sheet in two, so there is much more to
  // see of a sheet. All are judged before any is taken away.
  const rods: number[] = [];
  for (let i = 0; i < count; i++) {
    if (!full[i] || core[i] <= FINER / 2 + 0.5) continue;
    const near = crowd(i, 1);
    if (near < 7 || crowd(i, 2) < 2 * near) rods.push(i);
  }
  for (const i of rods) full[i] = 0;

  // Gaps too narrow for the grid to let any air through, such as those between a wheel and its
  // arch, are filled: the shape is grown by CLOSED and shrunk by as much again.
  const grow = CLOSED * FINER;
  const beyond = distances((i) => full[i] === 1, size);
  const back = distances((i) => beyond[i] > grow, size);
  for (let i = 0; i < count; i++) if (back[i] > grow) full[i] = 1;

  const out = distances((i) => full[i] === 1, size);
  const inn = distances((i) => full[i] === 0, size);
  const data = new Float32Array(count);
  // the surface goes through the outermost of the marked cubes, on average through their middle
  for (let i = 0; i < count; i++) data[i] = (full[i] ? 1 - inn[i] : out[i]) * step;

  // A thin sheet, such as the tail of a wing, could lie between two cells, and neither would know of
  // it. So the middle of whatever is too thin is found, and a sheet is given its thickness from there.
  const least = (HOLDS * FINER) / 2;
  const middle = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    if (!full[i] || inn[i] - 1 >= least) continue;
    let deepest = true;
    for (let z = -sz; z <= sz && deepest; z += sz) for (let y = -sy; y <= sy; y += sy) for (let x = -1; x <= 1; x++) if (inn[i + z + y + x] > inn[i] + 0.01) deepest = false;
    if (deepest) middle[i] = 1;
  }
  /** whether the middle goes on in two directions from here, as that of a sheet does, and not in one like that of a rod */
  const spreads = (i: number): boolean => {
    const R = 3;
    let n = 0;
    const m = [0, 0, 0];
    const q = [0, 0, 0, 0, 0, 0];
    for (let z = -R; z <= R; z++)
      for (let y = -R; y <= R; y++)
        for (let x = -R; x <= R; x++) {
          if (!middle[i + z * sz + y * sy + x]) continue;
          n++;
          [x, y, z].forEach((v, a) => (m[a] += v));
          [x * x, y * y, z * z, x * y, y * z, x * z].forEach((v, a) => (q[a] += v));
        }
    const [mx, my, mz] = m.map((v) => v / n);
    const [xx, yy, zz, xy, yz, xz] = q.map((v, a) => v / n - [mx * mx, my * my, mz * mz, mx * my, my * mz, mx * mz][a]);
    // how evenly the spread is shared between directions: 0 for a line, 1/4 for a disc
    return xx * yy + yy * zz + zz * xx - xy * xy - yz * yz - xz * xz > 0.14 * (xx + yy + zz) ** 2;
  };
  const reach = Math.ceil(least + 1);
  for (let i = 0; i < count; i++) {
    // it does no harm that some air slips past a rod
    if (!middle[i] || !spreads(i)) continue;
    // where the middle lies between two layers of cubes, both are marked: their mean is the place
    let n = 0;
    let [mx, my, mz] = [0, 0, 0];
    for (let z = -1; z <= 1; z++)
      for (let y = -1; y <= 1; y++)
        for (let x = -1; x <= 1; x++)
          if (middle[i + z * sz + y * sy + x]) {
            n++;
            mx += x;
            my += y;
            mz += z;
          }
    for (let z = -reach; z <= reach; z++)
      for (let y = -reach; y <= reach; y++)
        for (let x = -reach; x <= reach; x++) {
          const k = i + z * sz + y * sy + x;
          data[k] = Math.min(data[k], (Math.hypot(x - mx / n, y - my / n, z - mz / n) - least) * step);
        }
  }

  // closed off below, the solid goes on under the floor, where there is no air to meet it
  const floor = skirt > 0 ? Math.max(0, Math.round(-origin[1] / step)) : 0;
  let volume = 0;
  let seen = 0;
  for (let k = 0; k < nz; k++)
    for (let j = floor; j < ny; j++) {
      const row = (k * ny + j) * nx;
      let nearest = FAR;
      for (let i = 0; i < nx; i++) {
        const d = data[row + i];
        nearest = Math.min(nearest, d);
        if (d < 0) volume += step ** 3;
      }
      seen += Math.min(1, Math.max(0, 0.5 - nearest / step));
    }
  return { data, size, step, origin, frontal: seen * step * step, volume };
}

/** The distance at a point in metres, between the samples. */
export function distanceIn(s: Solid, x: number, y: number, z: number): number {
  const p = [x, y, z].map((v, a) => Math.min(s.size[a] - 1.001, Math.max(0, (v - s.origin[a]) / s.step - 0.5)));
  const [i, j, k] = p.map(Math.floor);
  const [u, v, w] = [p[0] - i, p[1] - j, p[2] - k];
  const at = (a: number, b: number, c: number) => s.data[((k + c) * s.size[1] + j + b) * s.size[0] + i + a];
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  return mix(mix(mix(at(0, 0, 0), at(1, 0, 0), u), mix(at(0, 1, 0), at(1, 1, 0), u), v), mix(mix(at(0, 0, 1), at(1, 0, 1), u), mix(at(0, 1, 1), at(1, 1, 1), u), v), w);
}
