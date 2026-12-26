/** Tiny helpers for building the page without a framework, after those of Engine Workbench. */

type Child = Node | string | null | undefined | false;

interface Props {
  class?: string;
  text?: string;
  title?: string;
  attrs?: Record<string, string>;
  style?: Partial<CSSStyleDeclaration>;
  on?: { [K in keyof HTMLElementEventMap]?: (e: HTMLElementEventMap[K]) => void };
}

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (props.class) el.className = props.class;
  if (props.text !== undefined) el.textContent = props.text;
  if (props.title) el.title = props.title;
  for (const [k, v] of Object.entries(props.attrs ?? {})) el.setAttribute(k, v);
  if (props.style) Object.assign(el.style, props.style);
  for (const [k, fn] of Object.entries(props.on ?? {})) el.addEventListener(k, fn as EventListener);
  for (const c of children) if (c) el.append(c);
  return el;
}

const SVG = 'http://www.w3.org/2000/svg';
export function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}, ...children: Node[]): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  el.append(...children);
  return el;
}

/** Set text only when it changed, to keep the page quiet in the frame loop. */
export function setText(el: Element, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}

export function icon(path: string, size = 16): SVGSVGElement {
  const p = svg('path', { d: path, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  return svg('svg', { viewBox: '0 0 24 24', width: size, height: size, 'aria-hidden': 'true', class: 'icon' }, p);
}

export const ICONS = {
  play: 'M7 5l12 7-12 7z',
  pause: 'M8 5v14M16 5v14',
  reset: 'M4 12a8 8 0 108-8H7M7 4L4 7l3 3',
  close: 'M6 6l12 12M18 6L6 18',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  panel: 'M4 5h16v14H4zM9 5v14',
  panelBottom: 'M4 5h16v14H4zM4 14h16',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  pen: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
  shapes: 'M3 13c4-7 11-7 18-1-7 2-13 3-18 1z',
  flask: 'M9 4h6M10 4v6l-5 9h14l-5-9V4',
  sliders: 'M5 7h9M18 7h1M5 17h1M10 17h9M14 5v4M8 15v4',
  gauge: 'M4 16a8 8 0 1116 0M12 16l4-5',
  eye: 'M3 12c5-8 13-8 18 0-5 8-13 8-18 0zM12 9.5a2.5 2.5 0 100 5 2.5 2.5 0 000-5z',
};

/** A phone, held either way. */
export const SMALL_SCREEN = '(max-width: 760px), (max-height: 520px)';
