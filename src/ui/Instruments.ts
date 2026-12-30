import { areaIn, countText, dynamicPressure, figures, forceText, powerText, pressureIn, type Units } from '../physics';
import type { Published, Shape } from '../shapes/catalogue';
import { FlatTunnel } from '../tunnel/flat';
import { SolidTunnel } from '../tunnel/solid';
import { DRAG, LIFT, SIDE } from '../view/paint';
import { Chart } from './Chart';
import { h, icon, ICONS, setText } from './dom';
import { explain, type Moment, type Told, type Topic } from './explain';

/** What a number means and how it is worked out, with the numbers of the moment. */
class About {
  readonly el: HTMLElement;
  private results: { with: HTMLElement; result: HTMLElement }[] = [];
  private shown = '';

  constructor(tag: 'div' | 'dd', id: string) {
    this.el = h(tag, { class: 'about', attrs: { id } });
    this.el.hidden = true;
  }

  put({ text, sums, after }: Told): void {
    // the words are only put together again when they change, so that they can be read and selected in peace
    const key = JSON.stringify([text, after, sums.map((s) => [s.name, s.rule])]);
    if (key !== this.shown) {
      this.shown = key;
      const paragraph = (t: string) => h('p', { text: t });
      this.results = sums.map(() => ({ with: h('div', { class: 'sum-line' }), result: h('div', { class: 'sum-line sum-result' }) }));
      this.el.replaceChildren(
        ...text.map(paragraph),
        ...sums.map((s, i) => h('div', { class: 'sum' }, h('div', { class: 'sum-name', text: s.name }), h('div', { class: 'sum-line', text: s.rule }), this.results[i].with, this.results[i].result)),
        ...after.map(paragraph),
      );
    }
    sums.forEach((s, i) => {
      setText(this.results[i].with, s.with);
      setText(this.results[i].result, s.result);
    });
  }

  /** Nothing is measured: the words stay, the numbers go. */
  wait(): void {
    for (const r of this.results) for (const el of [r.with, r.result]) setText(el, '–');
  }
}

/** The name of a number, as a button that opens what is to be said about it. */
function ask(name: string, about: string): HTMLButtonElement {
  const b = h('button', { class: 'ask', title: 'What this is, and how it is worked out', attrs: { 'aria-expanded': 'false', 'aria-controls': about } }, h('span', { text: name }));
  b.append(icon(ICONS.info, 13));
  return b;
}

/** Let a press anywhere on a row count, but not the end of selecting some of its text. */
function press(row: HTMLElement, act: () => void): void {
  row.addEventListener('click', (e) => {
    const over = getSelection();
    if ((e.target as Element).closest('button') || !over || over.isCollapsed) act();
  });
}

interface Force {
  el: HTMLElement;
  ask: HTMLButtonElement;
  put(force: { number: string; unit: string }, small: string): void;
  show(on: boolean): void;
}

function force(name: string, colour: string | null): Force {
  const number = h('span', { class: 'force-number' });
  const unit = h('span', { class: 'force-unit' });
  const small = h('div', { class: 'force-small' });
  const button = ask(name, 'about-force');
  const label = h('div', { class: 'force-label' }, colour !== null && h('i', { style: { background: colour } }), button);
  const el = h('div', { class: 'force' }, label, h('div', { class: 'force-value' }, number, unit), small);
  return {
    el,
    ask: button,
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
  /** everything there is something to say about; the forces share one place for it, below them */
  private readonly topics = new Map<Topic, { about: About; ask: HTMLButtonElement; row: HTMLElement }>();
  private readonly aboutForce = new About('div', 'about-force');
  private readonly open = new Set<Topic>();
  private moment: Moment | null = null;
  private next = 0;

  constructor() {
    this.el = h(
      'aside',
      { class: 'instruments', attrs: { 'aria-label': 'Instruments' } },
      h('section', {}, h('h3', { text: 'Forces' }), h('div', { class: 'forces' }, this.drag.el, this.lift.el, this.side.el, this.first.el, this.second.el, this.aboutForce.el), this.rough, this.settle),
      h('section', {}, ...this.heading('compare', 'Here and in the real world'), this.dragBeside.el, this.liftBeside.el, this.why, this.none),
      h('section', {}, ...this.heading('chart', 'Over time'), this.chart.el),
      h('section', {}, h('h3', { text: 'The air' }), this.table),
    );
    for (const [topic, f] of [['drag', this.drag], ['lift', this.lift], ['side', this.side], ['first', this.first], ['second', this.second]] as const) this.listen(topic, this.aboutForce, f.ask, f.el, f.el);
    const facts: [Topic, string][] = [
      ['slow', 'Shown slower by'],
      ['reynolds', 'Reynolds number'],
      ['reached', 'Reynolds number on the grid'],
      ['beat', 'Swirls'],
      ['power', 'Power against the drag'],
      ['glide', 'Lift for each part of drag'],
      ['trail', 'Drag from the tip swirls'],
      ['spread', 'Swirl drag for the lift'],
      ['pressure', 'Pressure of the wind'],
    ];
    for (const [key, name] of facts) {
      const about = new About('dd', `about-${key}`);
      const button = ask(name, about.el.id);
      const value = h('dd');
      const line = h('div', { class: 'fact' }, h('dt', {}, button), value);
      const row = h('div', {}, line, about.el);
      this.rows.set(key, { row, name: button.firstElementChild as HTMLElement, value });
      this.listen(key, about, button, line, row);
      this.table.append(row);
    }
    // not every shape has these: they wait for one that does
    for (const f of [this.side, this.first, this.second]) f.show(false);
    for (const key of ['beat', 'power', 'glide', 'trail', 'spread']) this.fact(key, null);
    this.rough.hidden = true;
  }

  /** The heading of a section, with something to say about all of it. */
  private heading(topic: Topic, name: string): HTMLElement[] {
    const about = new About('div', `about-${topic}`);
    const button = ask(name, about.el.id);
    const head = h('h3', {}, button);
    this.listen(topic, about, button, head, head);
    return [head, about.el];
  }

  private listen(topic: Topic, about: About, button: HTMLButtonElement, line: HTMLElement, row: HTMLElement): void {
    this.topics.set(topic, { about, ask: button, row });
    press(line, () => {
      const was = this.open.has(topic);
      // of those that share a place, only one can be open
      for (const [other, t] of this.topics) if (t.about === about) this.open.delete(other);
      if (!was) this.open.add(topic);
      this.tell();
    });
  }

  /** Show what is asked for, and keep its numbers up to date. */
  private tell(): void {
    const showing = new Set<About>();
    for (const [topic, { about, ask: button, row }] of this.topics) {
      const on = this.open.has(topic);
      button.setAttribute('aria-expanded', String(on));
      row.classList.toggle('open', on);
      if (!on || row.hidden || !this.moment) continue;
      showing.add(about);
      about.put(explain(topic, this.moment));
    }
    for (const { about } of this.topics.values()) about.el.hidden = !showing.has(about);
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
    for (const { about } of this.topics.values()) about.wait();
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
            ? 'the air on the grid is thicker than real air, so it lets go of a round shape too early and the wake comes out too wide.'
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
    const swirl = r && 'swirl' in r ? r.swirl : undefined;
    const trail = forceText((swirl ?? 0) * q * area, units);
    this.fact('trail', swirl === undefined ? null : `${trail.number} ${trail.unit}`);
    // near no lift there is nothing to divide by
    this.fact('spread', swirl === undefined || Math.abs(r!.lift) < 0.1 ? null : figures(swirl / r!.lift ** 2));
    this.fact('pressure', `${figures(q * pressureIn(units).factor)} ${pressureIn(units).unit}`);
    this.moment = {
      units, solid, speed: now.speed, size: area, dragArea: !!byArea, length: shape.length, lengthName: shape.lengthName, reading: r, rate,
      sizeName: solid ? (t.shape.areaName ?? 'area seen from the front') : shape.lengthName,
      reynolds: grid.reynolds, reached: grid.reached, thick: now.thick > 0.001, slides: solid ? shape.round > 0 && grid.real < grid.thickness : grid.slip > 0,
      beat: (beat * now.speed) / shape.length, height: solid ? 0 : t.seen, window: t.meter.o.window,
    };
    this.tell();
  }
}
