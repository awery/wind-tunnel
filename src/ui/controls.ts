import { h, setText } from './dom';

export interface Slider {
  el: HTMLElement;
  /** show a value set from elsewhere */
  put(value: number): void;
  /** the value in words has to be made again: other units */
  refresh(): void;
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
    // an arrow key moves by a step worth having, not by a thousandth
    const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    const s = Math.max(o.step ?? 0, span / 50);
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
    refresh: show,
  };
}

export interface Choice<T extends string> {
  el: HTMLElement;
  put(value: T): void;
}

/** One of a few, side by side. */
export function choice<T extends string>(label: string, options: readonly (readonly [T, string, string?])[], change: (v: T) => void): Choice<T> {
  const buttons = options.map(([v, text, hint]) => h('button', { class: 'segment', text, title: hint ?? '', attrs: { type: 'button', role: 'radio' }, on: { click: () => change(v) } }));
  const row = h('div', { class: 'segmented', attrs: { role: 'radiogroup', 'aria-label': label } }, ...buttons);
  return {
    el: h('div', { class: 'choice' }, h('span', { class: 'choice-label', text: label }), row),
    put(v) {
      options.forEach(([k], i) => {
        buttons[i].classList.toggle('on', k === v);
        buttons[i].setAttribute('aria-checked', String(k === v));
      });
    },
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
