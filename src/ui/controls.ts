import { h, setText } from './dom';

export interface Slider {
  el: HTMLElement;
  /** show a value set from elsewhere */
  put(value: number): void;
}

export interface SliderOptions {
  label: string;
  hint?: string;
  min: number;
  max: number;
  step?: number;
  /** a place the slider catches on */
  catches?: number;
  /** what the ends mean, for what has no unit */
  ends?: [string, string];
  text(value: number): string;
  change(value: number): void;
}

export function slider(o: SliderOptions): Slider {
  const steps = 1000;
  const span = o.max - o.min;
  const input = h('input', { attrs: { type: 'range', min: '0', max: String(steps), step: '1', 'aria-label': o.label } });
  const value = h('output', { class: 'slider-value' });
  let now = NaN;
  const show = () => {
    input.style.setProperty('--at', `${(Number(input.value) / steps) * 100}%`);
    const t = o.text(now);
    setText(value, t);
    input.setAttribute('aria-valuetext', t);
  };
  input.addEventListener('input', () => {
    let v = o.min + (Number(input.value) / steps) * span;
    if (o.step) v = Math.round(v / o.step) * o.step;
    if (o.catches !== undefined && Math.abs(v - o.catches) < span * 0.02) v = o.catches;
    now = Math.min(o.max, Math.max(o.min, v));
    show();
    o.change(now);
  });
  input.addEventListener('keydown', (e) => {
    // an arrow key moves by a step worth having, not by a thousandth: some fiftieth of the way, in whole steps
    const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    const s = o.step ? Math.max(1, Math.round(span / 50 / o.step)) * o.step : span / 50;
    now = Math.min(o.max, Math.max(o.min, Math.round((now + by * s) / s) * s));
    input.value = String(Math.round(((now - o.min) / span) * steps));
    show();
    o.change(now);
  });
  const el = h(
    'label',
    { class: 'slider', title: o.hint ?? '' },
    h('span', { class: 'slider-head' }, h('span', { class: 'slider-label', text: o.label }), value),
    input,
    o.ends && h('span', { class: 'slider-ends' }, h('span', { text: o.ends[0] }), h('span', { text: o.ends[1] })),
  );
  return {
    el,
    put(v) {
      if (v === now) return;
      now = v;
      input.value = String(Math.round(((v - o.min) / span) * steps));
      show();
    },
  };
}

/**
 * Buttons of which one is chosen, as one stop on the way through the page: the arrow keys go from one to the next
 * and choose it. Call what comes back with the number of the one that is chosen.
 */
export function roving(buttons: readonly HTMLElement[], state: 'aria-checked' | 'aria-selected'): (chosen: number) => void {
  buttons.forEach((b, i) =>
    b.addEventListener('keydown', (e) => {
      const n = buttons.length;
      const to = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: n - 1 }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      const next = buttons[(to + n) % n];
      next.focus();
      next.click();
    }),
  );
  return (chosen) =>
    buttons.forEach((b, i) => {
      b.classList.toggle('on', i === chosen);
      b.setAttribute(state, String(i === chosen));
      b.tabIndex = i === chosen ? 0 : -1;
    });
}

export interface Choice<T extends string> {
  el: HTMLElement;
  put(value: T): void;
}

/** One of a few, side by side. */
export function choice<T extends string>(label: string, options: readonly (readonly [T, string, string?])[], change: (v: T) => void): Choice<T> {
  const buttons = options.map(([v, text, hint]) => h('button', { class: 'segment', text, title: hint ?? '', attrs: { type: 'button', role: 'radio' }, on: { click: () => change(v) } }));
  const row = h('div', { class: 'segmented', attrs: { role: 'radiogroup', 'aria-label': label } }, ...buttons);
  const mark = roving(buttons, 'aria-checked');
  return {
    el: h('div', { class: 'choice' }, h('span', { class: 'choice-label', text: label }), row),
    put: (v) => mark(options.findIndex(([k]) => k === v)),
  };
}

export interface Toggle {
  el: HTMLElement;
  put(on: boolean): void;
}

export function toggle(label: string, hint: string, change: (on: boolean) => void): Toggle {
  let now = false;
  const button = h('button', { class: 'switch', title: hint, attrs: { type: 'button', role: 'switch', 'aria-checked': 'false' }, on: { click: () => change(!now) } }, h('span', { class: 'switch-track' }, h('span', { class: 'switch-thumb' })), h('span', { text: label }));
  return {
    el: button,
    put(on) {
      now = on;
      button.classList.toggle('on', on);
      button.setAttribute('aria-checked', String(on));
    },
  };
}
