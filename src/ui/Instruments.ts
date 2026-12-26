import { areaIn, countText, dynamicPressure, figures, forceText, powerText, pressureIn, type Units } from '../physics';
import type { Published, Shape } from '../shapes/catalogue';
import { FlatTunnel } from '../tunnel/flat';
import { SolidTunnel } from '../tunnel/solid';
import { DRAG, LIFT, SIDE } from '../view/paint';
import { Chart } from './Chart';
import { h, setText } from './dom';

interface Force {
  el: HTMLElement;
  put(force: { number: string; unit: string }, small: string): void;
  show(on: boolean): void;
}

function force(name: string, colour: string | null): Force {
  const number = h('span', { class: 'force-number' });
  const unit = h('span', { class: 'force-unit' });
  const small = h('div', { class: 'force-small' });
  const label = h('div', { class: 'force-label' }, colour !== null && h('i', { style: { background: colour } }), name);
  const el = h('div', { class: 'force' }, label, h('div', { class: 'force-value' }, number, unit), small);
  return {
    el,
    put(f, s) {
      setText(number, f.number);
      setText(unit, f.unit);
      setText(small, s);
    },
    show: (on) => (el.hidden = !on),
  };
}

/** What is found here beside what others have measured: a bar, and the published range as a band behind it. */
class Compare {
  readonly el: HTMLElement;
  private readonly here = h('span', { class: 'compare-here' });
  private readonly there = h('span', { class: 'compare-there' });
  private readonly band = h('div', { class: 'compare-band' });
  private readonly bar = h('div', { class: 'compare-bar' });
  private readonly zero = h('div', { class: 'compare-zero' });
  private readonly source = h('div', { class: 'compare-source' });
  private readonly origin = h('span', { class: 'quiet', text: 'Published' });
  private shown = '';

  constructor(name: string, colour: string) {
    this.bar.style.background = colour;
    this.el = h(
      'div',
      { class: 'compare' },
      h('div', { class: 'compare-head' }, h('span', { text: name }), this.here),
      h('div', { class: 'compare-track' }, this.band, this.bar, this.zero),
      h('div', { class: 'compare-head' }, this.origin, this.there),
      this.source,
    );
  }

  /** `value` is null as long as nothing has been measured. */
  put(value: number | null, p: Published | undefined, by: number, unit: string): void {
    this.el.hidden = !p;
    if (!p) return;
    const [low, high, v] = [p.low * by, p.high * by, (value ?? 0) * by];
    const lo = Math.min(0, low, v) * 1.1;
    const hi = Math.max(0.001, high, v) * 1.15;
    const at = (x: number) => ((x - lo) / (hi - lo)) * 100;
    this.band.style.left = `${at(low)}%`;
    this.band.style.width = `${Math.max(1, at(high) - at(low))}%`;
    this.bar.style.left = `${Math.min(at(0), at(v))}%`;
    this.bar.style.width = `${Math.abs(at(v) - at(0))}%`;
    this.zero.style.left = `${at(0)}%`;
    const u = unit && ` ${unit}`;
    setText(this.here, value === null ? '' : `here ${figures(v)}${u}`);
    setText(this.there, p.range ? `${figures(low)} to ${figures(high)}${u}` : `about ${figures((low + high) / 2)}${u}`);
    const key = `${p.what}|${p.source}|${p.link ?? ''}`;
    if (key !== this.shown) {
      this.shown = key;
      setText(this.origin, p.theory ? 'By theory' : 'Published');
      const what = `${p.what[0].toUpperCase()}${p.what.slice(1)}. `;
      this.source.replaceChildren(what, p.link ? h('a', { text: p.source, attrs: { href: p.link, target: '_blank', rel: 'noopener' } }) : p.source);
    }
  }
}

/** The numbers at the right. */
export class Instruments {
  readonly el: HTMLElement;
  private readonly drag = force('Drag', DRAG);
  private readonly lift = force('Lift', LIFT);
  private readonly side = force('Side force', SIDE);
  private readonly first = force('First', null);
  private readonly second = force('Second', null);
  private readonly dragBeside = new Compare('Drag', DRAG);
  private readonly liftBeside = new Compare('Lift', LIFT);
  private readonly none = h('p', { class: 'quiet note' });
  /** why a number is off, when it is */
  private readonly why = h('p', { class: 'quiet note' });
  private readonly rough = h('p', { class: 'force-small rough', text: 'Lift is rough so close to the ground: the gap below is only a cell or two high.' });
  private readonly settle = h('div', { class: 'settle' }, h('span'), h('div', { class: 'settle-track' }, h('i')));
  private readonly chart = new Chart();
  private readonly rows = new Map<string, { row: HTMLElement; name: HTMLElement; value: HTMLElement }>();
  private readonly table = h('dl', { class: 'facts' });
  private next = 0;

  constructor() {
    this.el = h(
      'aside',
      { class: 'instruments', attrs: { 'aria-label': 'Instruments' } },
      h('section', {}, h('h3', { text: 'Forces' }), h('div', { class: 'forces' }, this.drag.el, this.lift.el, this.side.el, this.first.el, this.second.el), this.rough, this.settle),
      h('section', {}, h('h3', { text: 'Here and in the real world' }), this.dragBeside.el, this.liftBeside.el, this.why, this.none),
      h('section', {}, h('h3', { text: 'Over time' }), this.chart.el),
      h('section', {}, h('h3', { text: 'The air' }), this.table),
    );
    const facts: [string, string, string][] = [
      ['slow', 'Shown slower by', 'Most air moves too fast to follow. This is how many times the picture is slowed down, or speeded up.'],
      ['reynolds', 'Reynolds number', 'How much the push of the air outweighs its stickiness. Flows with the same number look the same, whatever their size.'],
      ['reached', 'Reynolds number on the grid', 'The simulation cannot make its air as thin as real air. The finest swirls are missing, and round shapes read somewhat too much drag.'],
      ['beat', 'Swirls', 'How often a pair of swirls leaves the shape.'],
      ['power', 'Power against the drag', 'What it takes to push the shape through the air at this speed.'],
      ['glide', 'Lift for each part of drag', 'The higher, the better the wing.'],
      ['pressure', 'Pressure of the wind', 'The push of the wind on each square metre when it is brought to a stop.'],
    ];
    for (const [key, name, hint] of facts) {
      const value = h('dd');
      const term = h('dt', { text: name });
      const row = h('div', { title: hint }, term, value);
      this.rows.set(key, { row, name: term, value });
      this.table.append(row);
    }
  }

  private fact(key: string, text: string | null): void {
    const f = this.rows.get(key)!;
    f.row.hidden = text === null;
    if (text !== null) setText(f.value, text);
  }

  /** Nothing stands in the tunnel: no numbers either. */
  clear(): void {
    this.el.classList.add('empty');
    this.next = 0;
    for (const f of [this.drag, this.lift, this.side, this.first, this.second]) f.put({ number: '–', unit: '' }, '');
    for (const { value } of this.rows.values()) setText(value, '–');
    this.chart.put([], 1, 1);
  }

  /** Bring the numbers up to date, some five times a second. `rate` is real seconds to a second on the screen. */
  update(t: FlatTunnel | SolidTunnel, units: Units, rate: number, time: number): void {
    if (time < this.next) return;
    this.next = time + 0.2;
    this.el.classList.remove('empty');
    const shape: Shape = t.shape;
    const { grid, now } = t;
    const r = t.reading();
    const solid = t instanceof SolidTunnel;
    const area = solid ? t.area : shape.length;
    const q = dynamicPressure(now.speed);
    const span = !solid;
    const m2 = areaIn(units);
    const none = { number: '–', unit: '' };
    const put = (f: Force, c: number, name: string) => {
      const dragArea = solid && t.shape.dragArea;
      f.put(r ? forceText(c * q * area, units, span) : none, r ? (dragArea ? `${figures(c * area * m2.factor)} ${m2.unit} of ${name} area` : `coefficient ${figures(c)}`) : '');
    };
    const yaw = shape.angle?.axis === 'yaw';
    const two = shape.split !== undefined;
    put(this.drag, r?.drag ?? 0, 'drag');
    put(this.lift, r?.lift ?? 0, 'lift');
    put(this.side, r?.side ?? 0, 'side');
    this.side.show(yaw && Math.abs(now.angle) > 0.5);
    this.first.show(two);
    this.second.show(two);
    if (two && !r) for (const f of [this.first, this.second]) f.put(none, '');
    if (two && r) {
      const front = r.drag - r.second;
      this.first.put(forceText(front * q * area, units, span), 'drag of the one in front');
      const saves = front > 0.02 ? Math.round((1 - r.second / front) * 100) : 0;
      this.second.put(forceText(r.second * q * area, units, span), saves > 0 ? `${saves}% less than the first` : saves < 0 ? `${-saves}% more than the first` : 'the same as the first');
    }

    const settled = t.meter.settled;
    this.settle.classList.toggle('done', settled >= 1);
    setText(this.settle.firstElementChild!, settled >= 1 ? 'Averaged over settled air' : 'The air is still settling: these numbers will change');
    (this.settle.querySelector('i') as HTMLElement).style.width = `${settled * 100}%`;

    const known = shape.known({ angle: now.angle, spin: now.spin, thick: now.thick > 0.001, reynolds: grid.reynolds });
    // lengths and areas come as coefficients, but for a cyclist the drag area is what is quoted
    const byArea = solid && t.shape.dragArea;
    this.dragBeside.put(r && r.drag * (byArea ? area : 1), known.drag, byArea ? m2.factor : 1, byArea ? m2.unit : '');
    this.liftBeside.put(r && r.lift, known.lift, 1, '');
    const here = (r?.drag ?? 0) * (byArea ? area : 1);
    this.why.hidden = !(settled >= 1 && known.drag && here > known.drag.high * 1.08);
    if (known.drag)
      setText(
        this.why,
        `Reads high, as expected: ${
          known.drag.apart ??
          (solid
            ? 'the grid is too coarse for the thin layer of air that clings to a round shape, so the wake comes out too wide.'
            : known.drag.high < 0.3
              ? 'the air on the grid is thicker than real air, so it rubs more.'
              : 'in a slice this thin the swirls cannot break up sideways, as they do in a real tunnel, and so they pull harder.')
        }`,
      );
    this.rough.hidden = !(solid && t.shape.floor === 0);
    this.none.hidden = !!(known.drag || known.lift);
    setText(this.none, shape.unknown ?? '');

    const length = Math.min(60, (shape.settle + shape.window) * 1.6);
    this.chart.put(t.history(length), length, shape.length / Math.max(now.speed, 0.01));

    setText(this.rows.get('slow')!.name, rate > 1 ? 'Shown faster by' : 'Shown slower by');
    this.fact('slow', rate > 0 ? `${countText(rate > 1 ? rate : 1 / rate)}×` : '–');
    this.fact('reynolds', countText(grid.reynolds));
    this.fact('reached', grid.reached < grid.reynolds * 0.98 ? countText(grid.reached) : null);
    // swirls leave at some fifth of the wind's speed over the height of the shape; anything far off that is not them
    const beat = solid ? 0 : t.meter.beat(1);
    const strouhal = solid ? 0 : (beat * t.seen) / shape.length;
    this.fact('beat', strouhal > 0.05 && strouhal < 0.6 && now.spin === 0 ? `${figures((beat * now.speed) / shape.length)} pairs a second` : null);
    const p = powerText((r?.drag ?? 0) * q * area * now.speed, units);
    this.fact('power', !solid ? null : r ? `${p.number} ${p.unit}` : '–');
    this.fact('glide', r && shape.angle?.axis === 'pitch' && Math.abs(r.lift) > 0.1 && r.drag > 0.001 && shape.round >= shape.length ? figures(r.lift / r.drag) : null);
    this.fact('pressure', `${figures(q * pressureIn(units).factor)} ${pressureIn(units).unit}`);
  }
}
