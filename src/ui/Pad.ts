import { areaOf, distanceAt, ellipse, extentOf, type Loop, moved, naca, type Point, scaled } from '../shapes/outline';
import { h, setText } from './dom';

const W = 640;
const H = 380;
const KEY = 'wind-tunnel.drawing';

/** Points at even steps along a closed line. */
export function even(points: readonly Point[], n: number): Point[] {
  const p = [...points, points[0]];
  const at = [0];
  for (let i = 1; i < p.length; i++) at.push(at[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  const all = at[at.length - 1];
  const out: Point[] = [];
  let k = 0;
  for (let i = 0; i < n; i++) {
    const s = (i / n) * all;
    while (k < at.length - 2 && at[k + 1] < s) k++;
    const t = (s - at[k]) / Math.max(1e-9, at[k + 1] - at[k]);
    out.push([p[k][0] + (p[k + 1][0] - p[k][0]) * t, p[k][1] + (p[k + 1][1] - p[k][1]) * t]);
  }
  return out;
}

/** Take the tremble out of a line drawn by hand, but leave its corners. */
export function steady(points: readonly Point[], times = 3): Point[] {
  let p = points.map((q) => [...q] as Point);
  const n = p.length;
  for (let k = 0; k < times; k++)
    p = p.map((q, i) => {
      const [a, b] = [p[(i + n - 2) % n], p[(i + 2) % n]];
      const u = [q[0] - a[0], q[1] - a[1]];
      const v = [b[0] - q[0], b[1] - q[1]];
      const turn = (u[0] * v[0] + u[1] * v[1]) / Math.max(1e-9, Math.hypot(u[0], u[1]) * Math.hypot(v[0], v[1]));
      if (turn < 0.55) return q;
      const [c, d] = [p[(i + n - 1) % n], p[(i + 1) % n]];
      return [(c[0] + 2 * q[0] + d[0]) / 4, (c[1] + 2 * q[1] + d[1]) / 4] as Point;
    });
  return p;
}

/**
 * Bring what was drawn to a length of 1 m, with its middle at the origin. The page counts downwards, the tunnel up.
 * All loops come out anticlockwise, whichever way they were drawn.
 */
export function fitted(loops: readonly Loop[]): Loop[] {
  const { x0, x1, y0, y1 } = extentOf(loops);
  // something tall is brought to a height that leaves the air a way past
  const k = 1 / Math.max(x1 - x0, (y1 - y0) / 0.7);
  return loops.map((l) => {
    const out = l.map(([x, y]) => [(x - (x0 + x1) / 2) * k, -(y - (y0 + y1) / 2) * k] as const);
    return areaOf(out) < 0 ? out.reverse() : out;
  });
}

/** How much of the page an outline covers, square pixels. Where a line crosses itself, what is on either side counts. */
export function covered(loop: Loop): number {
  const step = 6;
  const { x0, x1, y0, y1 } = extentOf([loop]);
  let n = 0;
  for (let y = y0 + step / 2; y < y1; y += step) for (let x = x0 + step / 2; x < x1; x += step) if (distanceAt([loop], x, y) < 0) n++;
  return n * step * step;
}

/**
 * What was drawn on one side of the line `y = middle`, and its mirror image on the other. The side on which more
 * was drawn is kept. A part that touches the line becomes one with its image; one that does not makes a pair.
 */
export function mirrored(line: readonly Point[], middle: number): Loop[] {
  const l = [...line];
  const [first, last] = [l[0], l[l.length - 1]];
  // a line that was meant to run from the middle to the middle, and just missed it
  if (Math.abs(first[0] - last[0]) > 40) {
    if (Math.abs(first[1] - middle) < 16) l.unshift([first[0], middle]);
    if (Math.abs(last[1] - middle) < 16) l.push([last[0], middle]);
  }
  const flip = ([x, y]: Point): Point => [x, 2 * middle - y];
  const half = (over: readonly Point[]): Loop[] => {
    const start = over.findIndex(([, y]) => y >= middle);
    if (start < 0) return [over, over.map(flip)];
    const loops: Loop[] = [];
    let arc: Point[] = [];
    for (let i = 0; i < over.length; i++) {
      const p = over[(start + i) % over.length];
      const q = over[(start + i + 1) % over.length];
      const [a, b] = [middle - p[1], middle - q[1]];
      if (a > 0) arc.push(p);
      if (a > 0 !== b > 0) arc.push([p[0] + ((q[0] - p[0]) * a) / (a - b), middle]);
      if (a > 0 && b <= 0) {
        if (arc.length > 2) loops.push([...arc, ...arc.slice(1, -1).map(flip).reverse()]);
        arc = [];
      }
    }
    // a hollow that has closed all round is as good as solid: no air gets in
    return loops.filter((l) => !loops.some((o) => o !== l && distanceAt([o], ...l[1]) < 0));
  };
  const sizes = (loops: Loop[]) => loops.reduce((sum, v) => sum + Math.abs(areaOf(v)), 0);
  const [up, down] = [half(l), half(l.map(flip))];
  return sizes(up) >= sizes(down) ? up : down;
}

/** The drawing in this text, if it holds one that can stand in the tunnel. */
export function drawingIn(text: string | null): Loop[] | null {
  try {
    const all = JSON.parse(text ?? 'null') as unknown;
    const isPoint = (p: unknown) => Array.isArray(p) && p.length === 2 && p.every((v) => typeof v === 'number' && Number.isFinite(v));
    if (!Array.isArray(all) || !all.length || !all.every((l) => Array.isArray(l) && l.length > 2 && l.every(isPoint))) return null;
    const { x0, x1, y0, y1 } = extentOf(all as Loop[]);
    const [long, tall] = [x1 - x0, y1 - y0];
    // a drawing is always 1 m long, or 0.7 m high: anything else was not made by the pad
    const fits = Math.abs(Math.max(long, tall / 0.7) - 1) < 0.01 && Math.max(-x0, x1, -y0, y1) < 0.51;
    return fits && long > 0.005 && tall > 0.005 ? (all as Loop[]) : null;
  } catch {
    return null;
  }
}

/** the drawing made last, also where nothing can be stored */
let latest: Loop[] | null = null;

export function lastDrawing(): Loop[] | null {
  if (latest) return latest;
  try {
    const text = localStorage.getItem(KEY);
    latest = drawingIn(text);
    if (text !== null && !latest) localStorage.removeItem(KEY);
  } catch {
    // not allowed
  }
  return latest;
}

const onPage = (loop: Loop, size: number): Loop => moved(scaled(loop, size), W / 2, H / 2).map(([x, y]) => [x, H - y] as const);
const STARTS: [string, () => Loop[]][] = [
  ['Wing', () => [onPage(moved(naca(0.05, 0.4, 0.14), -0.25, 0), 420)]],
  ['Drop', () => [onPage(moved(naca(0, 0.4, 0.4), -0.25, 0), 360)]],
  ['Van', () => [([[120, 280], [120, 215], [150, 190], [205, 175], [250, 110], [500, 105], [515, 120], [515, 280]] as Point[])]],
  ['Egg', () => [onPage(ellipse(0.5, 0.34), 300)]],
];

/** A sheet of paper to draw a shape on. Calls back with the loops, in metres. */
export class Pad {
  readonly el: HTMLDialogElement;
  private readonly canvas = h('canvas', { class: 'pad-paper', attrs: { width: String(W * 2), height: String(H * 2), role: 'img', 'aria-label': 'Drawing area' } });
  private readonly g = this.canvas.getContext('2d')!;
  private readonly use: HTMLButtonElement;
  private readonly note = h('p', { class: 'pad-note', attrs: { role: 'status' } });
  /** what each stroke has added */
  private parts: Loop[][] = [];
  private line: Point[] | null = null;
  /** the finger or pen that is drawing */
  private by: number | null = null;
  private mirror = false;

  constructor(done: (loops: Loop[]) => void) {
    this.use = h('button', {
      class: 'button primary',
      text: 'Put it in the tunnel',
      on: {
        click: () => {
          const out = fitted(this.parts.flat().map((l) => steady(even(l, 180))));
          latest = out;
          try {
            localStorage.setItem(KEY, JSON.stringify(out.map((l) => l.map((p) => p.map((v) => +v.toFixed(4))))));
          } catch {
            // no room or not allowed: the drawing still goes into the tunnel
          }
          this.el.close();
          done(out);
        },
      },
    });
    const box = h('input', { attrs: { type: 'checkbox' }, on: { change: () => (this.mirror = box.checked) } });
    this.el = h(
      'dialog',
      { class: 'pad', attrs: { 'aria-label': 'Draw your own shape' } },
      h('div', { class: 'pad-head' }, h('h2', { text: 'Draw your own shape' }), h('button', { class: 'button', text: 'Close', on: { click: () => this.el.close() } })),
      h('p', { class: 'quiet', text: 'Draw an outline in one go. It closes by itself when you let go. Draw another for a second part. The wind comes from the left.' }),
      this.canvas,
      this.note,
      h(
        'div',
        { class: 'pad-foot' },
        h('span', { class: 'quiet', text: 'Start from' }),
        ...STARTS.map(([name, make]) => h('button', { class: 'button', text: name, on: { click: () => this.put([make()]) } })),
        h('label', { class: 'check' }, box, 'Same above and below'),
        h('span', { class: 'spacer' }),
        h('button', { class: 'button', text: 'Undo', on: { click: () => this.put(this.parts.slice(0, -1)) } }),
        h('button', { class: 'button', text: 'Clear', on: { click: () => this.put([]) } }),
        this.use,
      ),
    );
    const at = (e: PointerEvent): Point => {
      const r = this.canvas.getBoundingClientRect();
      return [Math.min(W - 4, Math.max(4, ((e.clientX - r.left) / r.width) * W)), Math.min(H - 4, Math.max(4, ((e.clientY - r.top) / r.height) * H))];
    };
    this.canvas.addEventListener('pointerdown', (e) => {
      // one line at a time: a second finger or the ball of the hand is not a pen
      if (this.line) return;
      this.canvas.setPointerCapture(e.pointerId);
      this.by = e.pointerId;
      this.line = [at(e)];
      this.say('');
      this.draw();
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.line || e.pointerId !== this.by) return;
      const p = at(e);
      const q = this.line[this.line.length - 1];
      if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 2) this.line.push(p);
      this.draw();
    });
    this.canvas.addEventListener('pointerup', (e) => e.pointerId === this.by && this.end(true));
    this.canvas.addEventListener('pointercancel', (e) => e.pointerId === this.by && this.end(false));
  }

  /** The line is finished, or was broken off by the browser. */
  private end(whole: boolean): void {
    const l = this.line;
    this.line = this.by = null;
    if (l && whole) {
      const loops = (l.length < 3 ? [] : this.mirror ? mirrored(l, H / 2) : [l]).filter((v) => covered(v) > 400);
      if (loops.length) return this.put([...this.parts, loops]);
      this.say(l.length < 6 ? 'That was only a dot. Keep the button or your finger down while you draw round the shape.' : 'That one is too small or too thin to hold any air back. Try a larger outline.');
    }
    this.draw();
  }

  private put(parts: Loop[][]): void {
    this.parts = parts;
    this.say('');
    this.draw();
  }

  private say(text: string): void {
    setText(this.note, text);
  }

  open(): void {
    this.say('');
    this.el.showModal();
    this.draw();
  }

  private draw(): void {
    const { g } = this;
    g.setTransform(2, 0, 0, 2, 0, 0);
    g.fillStyle = '#121418';
    g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(255,255,255,0.06)';
    g.lineWidth = 1;
    g.beginPath();
    for (let x = 20; x < W; x += 20) {
      g.moveTo(x, 0);
      g.lineTo(x, H);
    }
    for (let y = 10; y < H; y += 20) {
      g.moveTo(0, y);
      g.lineTo(W, y);
    }
    g.stroke();
    g.strokeStyle = 'rgba(51,140,237,0.55)';
    g.setLineDash([6, 6]);
    g.beginPath();
    g.moveTo(0, H / 2);
    g.lineTo(W, H / 2);
    g.stroke();
    g.setLineDash([]);
    // the wind
    g.fillStyle = g.strokeStyle = 'rgba(169,207,251,0.7)';
    g.lineWidth = 2;
    for (const y of [H * 0.25, H * 0.5, H * 0.75]) {
      g.beginPath();
      g.moveTo(10, y);
      g.lineTo(34, y);
      g.moveTo(28, y - 5);
      g.lineTo(34, y);
      g.lineTo(28, y + 5);
      g.stroke();
    }
    const path = (l: Loop, close: boolean) => {
      g.beginPath();
      l.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      if (close) g.closePath();
    };
    g.lineWidth = 2;
    g.lineJoin = 'round';
    for (const l of this.parts.flat()) {
      path(l, true);
      g.fillStyle = '#cfd5dc';
      g.fill();
      g.strokeStyle = '#eef6ff';
      g.stroke();
    }
    if (this.line) {
      g.strokeStyle = '#5aa6f5';
      path(this.line, false);
      g.stroke();
      if (this.mirror && this.line.length > 2) {
        g.setLineDash([4, 5]);
        for (const l of mirrored(this.line, H / 2)) {
          path(l, true);
          g.stroke();
        }
        g.setLineDash([]);
      }
    }
    this.use.disabled = this.parts.length === 0;
  }
}
