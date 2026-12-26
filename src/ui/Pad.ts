import { ellipse, type Loop, naca, type Point } from '../shapes/outline';
import { areaOf, moved, scaled } from '../shapes/outline';
import { h } from './dom';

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

/** Bring what was drawn to a length of 1 m, with its middle at the origin. The page counts downwards, the tunnel up. */
export function fitted(loops: readonly Loop[]): Loop[] {
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const l of loops)
    for (const [x, y] of l) {
      [x0, x1] = [Math.min(x0, x), Math.max(x1, x)];
      [y0, y1] = [Math.min(y0, y), Math.max(y1, y)];
    }
  // something tall is brought to a height that leaves the air a way past
  const k = 1 / Math.max(x1 - x0, (y1 - y0) / 0.7);
  return loops.map((l) => l.map(([x, y]) => [(x - (x0 + x1) / 2) * k, -(y - (y0 + y1) / 2) * k] as const));
}

export function lastDrawing(): Loop[] | null {
  try {
    const l = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Loop[] | null;
    return Array.isArray(l) && l.length && l.every((p) => Array.isArray(p) && p.length > 2) ? l : null;
  } catch {
    return null;
  }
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
  private readonly canvas = h('canvas', { class: 'pad-paper', attrs: { width: String(W * 2), height: String(H * 2), 'aria-label': 'Drawing area' } });
  private readonly g = this.canvas.getContext('2d')!;
  private readonly use: HTMLButtonElement;
  private readonly note = h('p', { class: 'pad-note' });
  private loops: Loop[] = [];
  private line: Point[] | null = null;
  private mirror = false;

  constructor(done: (loops: Loop[]) => void) {
    this.use = h('button', {
      class: 'button primary',
      text: 'Put it in the tunnel',
      on: {
        click: () => {
          const out = fitted(this.loops.map((l) => steady(even(l, 180))));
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
    const box = h('input', { attrs: { type: 'checkbox' }, on: { change: () => ((this.mirror = box.checked), this.draw()) } });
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
        ...STARTS.map(([name, make]) => h('button', { class: 'button', text: name, on: { click: () => ((this.loops = make()), this.draw()) } })),
        h('label', { class: 'check' }, box, 'Same above and below'),
        h('span', { class: 'spacer' }),
        h('button', { class: 'button', text: 'Undo', on: { click: () => (this.loops.pop(), this.draw()) } }),
        h('button', { class: 'button', text: 'Clear', on: { click: () => ((this.loops = []), this.draw()) } }),
        this.use,
      ),
    );
    const at = (e: PointerEvent): Point => {
      const r = this.canvas.getBoundingClientRect();
      return [Math.min(W - 4, Math.max(4, ((e.clientX - r.left) / r.width) * W)), Math.min(H - 4, Math.max(4, ((e.clientY - r.top) / r.height) * H))];
    };
    this.canvas.addEventListener('pointerdown', (e) => {
      this.canvas.setPointerCapture(e.pointerId);
      this.line = [at(e)];
      this.draw();
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.line) return;
      const p = at(e);
      const q = this.line[this.line.length - 1];
      if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 2) this.line.push(p);
      this.draw();
    });
    const end = () => {
      const l = this.line;
      this.line = null;
      if (l && l.length > 5) {
        const loop = this.mirror ? this.mirrored(l) : l;
        if (Math.abs(areaOf(loop)) > 500) this.loops.push(loop);
        else this.say('That one was too small or too thin to hold any air back. Try a larger outline.');
      }
      this.draw();
    };
    this.canvas.addEventListener('pointerup', end);
    this.canvas.addEventListener('pointercancel', end);
  }

  private mirrored(l: Point[]): Loop {
    // the upper half of what was drawn, and the same below the middle line
    const up = l.map(([x, y]) => [x, Math.min(H / 2, y > H / 2 ? H - y : y)] as Point);
    return [...up, ...up.map(([x, y]) => [x, H - y] as Point).reverse()];
  }

  private say(text: string): void {
    this.note.textContent = text;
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
    for (const l of this.loops) {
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
      if (this.mirror) {
        path(this.mirrored(this.line), true);
        g.setLineDash([4, 5]);
        g.stroke();
        g.setLineDash([]);
      }
    }
    this.use.disabled = this.loops.length === 0;
  }
}
