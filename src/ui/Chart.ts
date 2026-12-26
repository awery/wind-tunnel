import { figures } from '../physics';
import { DRAG, LIFT } from '../view/paint';
import { h, setText, svg } from './dom';

const W = 300;
const H = 116;
const PAD = { left: 30, right: 6, top: 8, bottom: 18 };

export interface Point {
  at: number;
  drag: number;
  lift: number;
}

function ticks(lo: number, hi: number): number[] {
  const raw = (hi - lo) / 3;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const n = raw / mag;
  const step = (n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10) * mag;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Math.abs(v) < step * 1e-6 ? 0 : v);
  return out;
}

/** Drag and lift over the last stretch of wind, as coefficients on one scale. */
export class Chart {
  readonly el: HTMLElement;
  private readonly root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': 'Drag and lift over time' });
  private readonly grid = svg('g', { class: 'chart-grid' });
  private readonly drag = svg('path', { class: 'chart-line', stroke: DRAG });
  private readonly lift = svg('path', { class: 'chart-line', stroke: LIFT });
  private readonly cross = svg('line', { class: 'chart-cross', y1: PAD.top, y2: H - PAD.bottom });
  private readonly dots = [svg('circle', { r: 3.5, fill: DRAG, class: 'chart-dot' }), svg('circle', { r: 3.5, fill: LIFT, class: 'chart-dot' })];
  private readonly tip = h('div', { class: 'chart-tip' });
  private points: Point[] = [];
  private lo = 0;
  private hi = 1;
  private pointer: number | null = null;
  private perLength = 1;
  private span = 20;

  constructor() {
    this.root.append(this.grid, this.cross, this.lift, this.drag, ...this.dots);
    this.el = h(
      'div',
      { class: 'chart-box' },
      h(
        'div',
        { class: 'chart-legend' },
        ...[
          ['Drag', DRAG],
          ['Lift', LIFT],
        ].map(([name, colour]) => h('span', {}, h('i', { style: { background: colour } }), name)),
        h('span', { class: 'quiet', text: 'coefficients' }),
      ),
      this.root as unknown as HTMLElement,
      this.tip,
    );
    this.root.addEventListener('pointermove', (e) => {
      const r = this.root.getBoundingClientRect();
      this.pointer = ((e.clientX - r.left) / r.width) * W;
      this.hover();
    });
    this.root.addEventListener('pointerleave', () => {
      this.pointer = null;
      this.hover();
    });
    this.hover();
  }

  private x(at: number, last: number): number {
    return W - PAD.right - ((last - at) / this.span) * (W - PAD.left - PAD.right);
  }
  private y(v: number): number {
    return H - PAD.bottom - ((v - this.lo) / (this.hi - this.lo)) * (H - PAD.top - PAD.bottom);
  }

  /** `span` lengths of wind are shown; one takes `seconds` of real time. */
  put(points: Point[], span: number, seconds: number): void {
    this.points = points;
    this.span = span;
    this.perLength = seconds;
    if (points.length < 2) {
      this.drag.setAttribute('d', '');
      this.lift.setAttribute('d', '');
      this.grid.replaceChildren();
      return;
    }
    // the very first moments, when the wind starts all at once, would flatten all that follows
    const seen = points.filter((p) => p.at > Math.min(1, points[points.length - 1].at * 0.3));
    let lo = 0;
    let hi = 0.1;
    for (const p of seen) {
      lo = Math.min(lo, p.drag, p.lift);
      hi = Math.max(hi, p.drag, p.lift);
    }
    const room = (hi - lo) * 0.08;
    const [wantLo, wantHi] = [lo < 0 ? lo - room : 0, hi + room];
    // the scale follows at its leisure
    const jump = wantHi > this.hi * 1.5 || wantLo < this.lo - (this.hi - this.lo) * 0.5 || this.hi > wantHi * 4;
    this.lo = jump ? wantLo : Math.min(wantLo, this.lo + (wantLo - this.lo) * 0.08);
    this.hi = jump ? wantHi : Math.max(wantHi, this.hi + (wantHi - this.hi) * 0.08);

    const last = points[points.length - 1].at;
    const every = Math.max(1, Math.floor(points.length / 400));
    const line = (k: 'drag' | 'lift') => {
      let d = '';
      for (let i = 0; i < points.length; i += every) {
        const v = Math.min(this.hi, Math.max(this.lo, points[i][k]));
        d += `${d ? 'L' : 'M'}${this.x(points[i].at, last).toFixed(1)} ${this.y(v).toFixed(1)}`;
      }
      return d;
    };
    this.drag.setAttribute('d', line('drag'));
    this.lift.setAttribute('d', line('lift'));

    const marks: SVGElement[] = [];
    for (const t of ticks(this.lo, this.hi)) {
      const y = this.y(t).toFixed(1);
      marks.push(svg('line', { x1: PAD.left, x2: W - PAD.right, y1: y, y2: y, class: t === 0 ? 'zero' : '' }));
      const label = svg('text', { x: PAD.left - 4, y: Number(y) + 3, 'text-anchor': 'end' });
      label.textContent = String(+t.toFixed(2)).replace('-', '−');
      marks.push(label);
    }
    const ago = svg('text', { x: PAD.left, y: H - 5 });
    ago.textContent = this.time(span);
    const nowMark = svg('text', { x: W - PAD.right, y: H - 5, 'text-anchor': 'end' });
    nowMark.textContent = 'now';
    this.grid.replaceChildren(...marks, ago, nowMark);
    this.hover();
  }

  private time(lengths: number): string {
    const s = lengths * this.perLength;
    return `${s >= 1 ? `${figures(s)} s` : `${figures(s * 1000)} ms`} ago`;
  }

  private hover(): void {
    const p = this.points;
    const on = this.pointer !== null && p.length > 2;
    this.cross.style.display = this.tip.style.display = on ? '' : 'none';
    for (const d of this.dots) d.style.display = on ? '' : 'none';
    if (!on) return;
    const last = p[p.length - 1].at;
    let best = p[0];
    for (const q of p) if (Math.abs(this.x(q.at, last) - this.pointer!) < Math.abs(this.x(best.at, last) - this.pointer!)) best = q;
    const x = this.x(best.at, last);
    this.cross.setAttribute('x1', String(x));
    this.cross.setAttribute('x2', String(x));
    [best.drag, best.lift].forEach((v, i) => {
      this.dots[i].setAttribute('cx', String(x));
      this.dots[i].setAttribute('cy', String(this.y(Math.min(this.hi, Math.max(this.lo, v)))));
    });
    setText(this.tip, `Drag ${figures(best.drag)} · Lift ${figures(best.lift)} · ${this.time(last - best.at)}`);
  }
}
