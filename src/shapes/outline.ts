/**
 * Flat shapes: closed outlines, in metres. The wind blows towards +x, +y is up,
 * and the shape turns about the origin.
 */
export type Point = readonly [number, number];
export type Loop = readonly Point[];

/** The farthest any point is from the origin. */
export function radiusOf(loops: readonly Loop[]): number {
  let r = 0;
  for (const l of loops) for (const [x, y] of l) r = Math.max(r, Math.hypot(x, y));
  return r;
}

export interface Extent {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** The box round the loops, once they are turned anticlockwise by `angle`. */
export function extentOf(loops: readonly Loop[], angle = 0): Extent {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const e = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
  for (const l of loops)
    for (const [px, py] of l) {
      const x = c * px - s * py;
      const y = s * px + c * py;
      e.x0 = Math.min(e.x0, x);
      e.x1 = Math.max(e.x1, x);
      e.y0 = Math.min(e.y0, y);
      e.y1 = Math.max(e.y1, y);
    }
  return e;
}

export function areaOf(loop: Loop): number {
  let a = 0;
  for (let i = 0; i < loop.length; i++) {
    const [x0, y0] = loop[i];
    const [x1, y1] = loop[(i + 1) % loop.length];
    a += x0 * y1 - x1 * y0;
  }
  return a / 2;
}

/** Whether a point is inside any of the loops. */
function insideAt(loops: readonly Loop[], x: number, y: number): boolean {
  for (const l of loops) {
    let turns = 0;
    for (let i = 0, j = l.length - 1; i < l.length; j = i++) {
      const [ax, ay] = l[j];
      const [bx, by] = l[i];
      if (ay <= y === by <= y) continue;
      const side = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
      if (ay <= y && side > 0) turns++;
      else if (ay > y && side < 0) turns--;
    }
    if (turns !== 0) return true;
  }
  return false;
}

type Edge = readonly [number, number, number, number];
const edgesOf = (loops: readonly Loop[]): Edge[] => loops.flatMap((l) => l.map(([x, y], i): Edge => [x, y, ...l[(i + 1) % l.length]]));

/** Square of the distance from a point to an edge. */
function apart([ax, ay, bx, by]: Edge, x: number, y: number): number {
  const ex = bx - ax;
  const ey = by - ay;
  const e2 = ex * ex + ey * ey;
  const t = e2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * ex + (y - ay) * ey) / e2)) : 0;
  const dx = x - ax - t * ex;
  const dy = y - ay - t * ey;
  return dx * dx + dy * dy;
}

/** Distance from a point to the nearest outline; negative inside any of the loops. */
export function distanceAt(loops: readonly Loop[], x: number, y: number): number {
  let best = Infinity;
  for (const e of edgesOf(loops)) best = Math.min(best, apart(e, x, y));
  return (insideAt(loops, x, y) ? -1 : 1) * Math.sqrt(best);
}

/**
 * The distance to the surface over a square of side `2 * reach` about the origin, as
 * `size` x `size` numbers from the bottom row up, each a share of `reach`.
 */
export function distanceField(loops: readonly Loop[], reach: number, size: number): Float32Array {
  const out = new Float32Array(size * size);
  const edges = edgesOf(loops);
  const at = (i: number) => (((i + 0.5) / size) * 2 - 1) * reach;
  // block by block: only edges about as near to its middle as the nearest one can be the nearest anywhere in it
  const block = 16;
  const half = (block / size) * reach * Math.SQRT2;
  for (let j0 = 0; j0 < size; j0 += block)
    for (let i0 = 0; i0 < size; i0 += block) {
      const [mx, my] = [at(i0 + (block - 1) / 2), at(j0 + (block - 1) / 2)];
      const far = edges.map((e) => Math.sqrt(apart(e, mx, my)));
      const least = far.reduce((a, b) => Math.min(a, b), Infinity);
      const near = edges.filter((_, k) => far[k] <= least + 2 * half);
      // with no edge in the block, all of it is on the same side
      const same = least > half ? insideAt(loops, mx, my) : null;
      for (let j = j0; j < Math.min(size, j0 + block); j++)
        for (let i = i0; i < Math.min(size, i0 + block); i++) {
          const [x, y] = [at(i), at(j)];
          let best = Infinity;
          for (const e of near) best = Math.min(best, apart(e, x, y));
          out[j * size + i] = ((same ?? insideAt(loops, x, y)) ? -Math.sqrt(best) : Math.sqrt(best)) / reach;
        }
    }
  return out;
}

/** Points at even steps of angle round an ellipse. */
export function ellipse(rx: number, ry: number, cx = 0, cy = 0, n = 96): Loop {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * 2 * Math.PI;
    return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)] as const;
  });
}

export function rectangle(w: number, h: number, cx = 0, cy = 0): Loop {
  return [
    [cx - w / 2, cy - h / 2],
    [cx + w / 2, cy - h / 2],
    [cx + w / 2, cy + h / 2],
    [cx - w / 2, cy + h / 2],
  ];
}

/**
 * A wing section of the NACA four-digit family, nose at the left, length 1, with the
 * point a quarter of the way back at the origin.
 * `camber` and `thickness` are shares of the length, `at` is where the camber is greatest.
 */
export function naca(camber: number, at: number, thickness: number, n = 80): Loop {
  const upper: Point[] = [];
  const lower: Point[] = [];
  for (let i = 0; i <= n; i++) {
    const x = (1 - Math.cos((i / n) * Math.PI)) / 2;
    // the last coefficient closes the tail
    const t = 5 * thickness * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4);
    let y = 0;
    let slope = 0;
    if (camber > 0) {
      const k = x < at ? camber / (at * at) : camber / ((1 - at) * (1 - at));
      y = x < at ? k * (2 * at * x - x * x) : k * (1 - 2 * at + 2 * at * x - x * x);
      slope = 2 * k * (at - x);
    }
    const a = Math.atan(slope);
    upper.push([x - t * Math.sin(a) - 0.25, y + t * Math.cos(a)]);
    lower.push([x + t * Math.sin(a) - 0.25, y - t * Math.cos(a)]);
  }
  // from the tail along the bottom to the nose, and back over the top
  return [...lower.reverse(), ...upper.slice(1, -1)];
}

/** How steeply the middle line of such a section leaves its tail. */
export const tailSlope = (camber: number, at: number): number => (-2 * camber) / (1 - at);

export function turned(loop: Loop, angle: number, about: Point = [0, 0]): Loop {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return loop.map(([x, y]) => [about[0] + c * (x - about[0]) - s * (y - about[1]), about[1] + s * (x - about[0]) + c * (y - about[1])] as const);
}

export function moved(loop: Loop, dx: number, dy: number): Loop {
  return loop.map(([x, y]) => [x + dx, y + dy] as const);
}

export function scaled(loop: Loop, k: number): Loop {
  return loop.map(([x, y]) => [x * k, y * k] as const);
}
