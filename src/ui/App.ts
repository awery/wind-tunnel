import { Flow2D } from '../flow/flow2d';
import { abilities, type GL } from '../flow/gl';
import { AIR, figures, pressureIn, speedIn, type Units } from '../physics';
import { drawnShape, FLATS, type Shape, shapeById, SOLIDS } from '../shapes/catalogue';
import { extentOf, type Loop } from '../shapes/outline';
import { FlatTunnel, type Smoke } from '../tunnel/flat';
import type { Settings } from '../tunnel/settings';
import { boxFor, solidifyAside, SolidTunnel } from '../tunnel/solid';
import { FlatView } from '../view/FlatView';
import { gradient, type Picture, PRESSURE_SPAN, SPEED_SPAN } from '../view/paint';
import { type SolidLook, SolidView } from '../view/SolidView';
import { Stage, type ViewName } from '../view/Stage';
import { type Choice, choice, slider, type Slider, toggle, type Toggle } from './controls';
import { h, icon, ICONS, setText, SMALL_SCREEN, svg } from './dom';
import { EXPERIMENTS, type Experiment, type Setup } from './guide';
import { Instruments } from './Instruments';
import { lastDrawing, Pad } from './Pad';

/** How fine the grid is: cells from floor to ceiling in the flat tunnel, and cells in all in the other. */
const LEVELS = [
  { name: 'Coarse', ny: 270, cells: 120_000 },
  { name: 'Medium', ny: 360, cells: 240_000 },
  { name: 'Fine', ny: 540, cells: 520_000 },
  { name: 'Finest', ny: 720, cells: 1_200_000 },
] as const;

type Tab = 'shapes' | 'try' | 'show';
type Sheet = Tab | 'controls' | 'numbers';

const KEEP = 'wind-tunnel.settings';

interface Kept {
  units: Units;
  /** −1: found out at the start */
  level: number;
}

export class App {
  private readonly stage: Stage;
  private readonly gl: GL;
  private readonly able: ReturnType<typeof abilities>;
  private readonly flat: FlatView;
  private solid: SolidView | null = null;
  private tunnel: FlatTunnel | SolidTunnel | null = null;
  private shape: Shape = FLATS[0];

  private want: Settings = { speed: 10, angle: 0, spin: 0, thick: 0, ground: true, engine: 0 };
  private readonly smoke: Smoke = { style: 'lines', lines: 28, place: 0.5 };
  private readonly look: SolidLook = { picture: 'none', cut: 'along', cutAt: 0.5, painted: false, smoke: this.smoke, rake: 'upright', bySpeed: false, arrows: true };

  private running = true;
  private units: Units = 'metric';
  private level = -1;
  private found = 1;
  /** ms for a step of a small flat tunnel */
  private quick = 0;
  /** steps to a frame, as many as there is time for */
  private steps = 10;
  private frame = 17;
  private last = 0;
  private rate = 0;
  /** changes with every shape that is asked for, so that one that comes late is dropped */
  private asked = 0;
  private hand: { x: number; y: number } | null = null;
  private pointer: { x: number; y: number; id: number } | null = null;

  private readonly root: HTMLElement;
  private readonly view = h('main', { class: 'viewport' });
  private readonly wait = h('div', { class: 'wait' }, h('div', { class: 'spinner' }), h('span'));
  private readonly key = h('div', { class: 'key' }, h('div', { class: 'key-title' }), h('div', { class: 'key-bar' }), h('div', { class: 'key-ends' }, h('span'), h('span'), h('span')));
  private readonly probe = h('div', { class: 'probe' }, h('b'), h('span'));
  private readonly title = h('div', { class: 'shape-title' }, h('h2'), h('p'));
  private readonly tools = h('div', { class: 'tools' });
  private readonly side = h('nav', { class: 'side' });
  private readonly dock = h('footer', { class: 'dock' });
  private readonly numbers = new Instruments();
  private readonly pad: Pad;
  private readonly play = h('button', { class: 'button primary', on: { click: () => this.run(!this.running) } });
  private cards = new Map<string, HTMLElement>();
  private tab: Tab = 'shapes';
  private experiment: { of: Experiment; step: number } | null = null;

  private sliders: { speed?: Slider; angle?: Slider; spin?: Slider; thick?: Slider; engine?: Slider; place?: Slider; lines?: Slider; cutAt?: Slider } = {};
  private choices: { smoke?: Choice<Smoke['style']>; picture?: Choice<Picture>; cut?: Choice<SolidLook['cut']>; rake?: Choice<SolidLook['rake']>; units?: Choice<Units>; level?: Choice<string> } = {};
  private toggles: { ground?: Toggle; painted?: Toggle; bySpeed?: Toggle; arrows?: Toggle } = {};

  constructor(host: HTMLElement) {
    try {
      const k = JSON.parse(localStorage.getItem(KEEP) ?? '{}') as Partial<Kept>;
      if (k.units === 'us') this.units = 'us';
      if (typeof k.level === 'number' && k.level >= 0 && k.level < LEVELS.length) this.level = k.level;
    } catch {
      // nothing kept, or nothing that can be read
    }
    this.pad = new Pad((loops) => {
      void this.open(drawnShape(loops));
      this.buildSide();
    });
    this.root = h('div', { class: 'app' }, this.topBar(), this.side, this.view, this.numbers.el, this.dock, this.sheets(), this.pad.el);
    host.replaceChildren(this.root);
    if (matchMedia(SMALL_SCREEN).matches) this.root.dataset.sheet = 'controls';

    this.stage = new Stage(this.view);
    this.gl = this.stage.renderer.getContext() as GL;
    this.able = abilities(this.gl);
    if (!this.able.full || this.able.buffers < 3) throw new Error('This graphics card or browser cannot draw into the kind of picture the simulation needs (32-bit float textures).');
    this.found = this.measure();
    this.flat = new FlatView(this.gl);
    this.view.append(this.flat.sheet, this.title, this.tools, this.key, this.probe, this.wait);
    this.wait.hidden = true;
    this.listen();
    this.buildSide();
    this.run(true);

    const name = location.hash.slice(1);
    const drawing = lastDrawing();
    void this.open(name === 'drawn' && drawing ? drawnShape(drawing) : (shapeById(name) ?? FLATS.find((s) => s.id === 'wing')!));
    addEventListener('hashchange', () => {
      const s = shapeById(location.hash.slice(1));
      if (s && s.id !== this.shape.id) void this.open(s);
    });
    requestAnimationFrame((t) => this.tick(t));
  }

  /** The finest level this graphics card has time for. */
  private measure(): number {
    const { gl } = this;
    const flow = new Flow2D(gl, 512, 288);
    const air = { wind: 0.1, thickness: 0.002, slip: 0 };
    const px = new Float32Array(4);
    const time = (n: number) => {
      const t = performance.now();
      flow.advance(n, air);
      px.set(flow.read(0, 0, 1, 1));
      return performance.now() - t;
    };
    // the first steps are slow: shaders are made ready, and the card has to wake up
    const t0 = performance.now();
    time(30);
    let ms = Infinity;
    for (let i = 0; i < 6 && performance.now() - t0 < 500; i++) ms = Math.min(ms, time(50) / 50);
    this.quick = ms;
    flow.dispose();
    this.stage.renderer.resetState();
    // a step of the other tunnel takes about three times as long for each cell, and there are 8 to a frame
    const cells = (15 / 8 / 3.1 / ms) * 512 * 288;
    let level = 0;
    LEVELS.forEach((l, i) => {
      if (l.cells <= cells) level = i;
    });
    return level;
  }

  private get grade(): (typeof LEVELS)[number] {
    return LEVELS[this.level < 0 ? this.found : this.level];
  }

  private keep(): void {
    try {
      localStorage.setItem(KEEP, JSON.stringify({ units: this.units, level: this.level } satisfies Kept));
    } catch {
      // not allowed: the settings last as long as the page
    }
  }

  // ── shapes ──

  private async open(shape: Shape, set: Setup = {}): Promise<void> {
    const asked = ++this.asked;
    const same = shape.id === this.shape.id && this.tunnel;
    this.shape = shape;
    history.replaceState(null, '', `#${shape.id}`);
    if (!same) {
      this.want = { speed: shape.speed.start, angle: shape.angle?.start ?? 0, spin: 0, thick: 0, ground: true, engine: shape.kind === 'solid' ? (shape.engine?.start ?? 0) : 0 };
      this.look.cutAt = 0.5;
      this.look.cut = 'along';
      this.look.painted = false;
      this.smoke.place = 0.5;
    }
    this.apply(set);
    for (const [id, el] of this.cards) el.classList.toggle('on', id === shape.id);
    setText(this.title.children[0], shape.name);
    setText(this.title.children[1], shape.watch);
    this.title.classList.remove('away');
    this.buildDock();

    this.clear();
    if (shape.kind === 'flat') {
      this.flat.fit();
      this.tunnel = new FlatTunnel(this.gl, shape, this.grade.ny, this.want);
      this.steps = this.most;
    } else {
      if (this.able.buffers < 5) {
        this.say('This device can only run the flat tunnel. Pick one of the flat shapes.');
        return;
      }
      this.say(`Bringing in the ${shape.name.toLowerCase()}…`);
      try {
        const model = await shape.load();
        if (asked !== this.asked) return;
        const box = boxFor(shape, model, this.grade.cells);
        const body = await solidifyAside(model.triangles, box.cell, shape.skirt);
        if (asked !== this.asked) return;
        const tunnel = new SolidTunnel(this.gl, shape, model, box, body, this.want);
        this.stage.renderer.resetState();
        this.tunnel = tunnel;
        this.solid = new SolidView(this.gl, this.stage, tunnel);
        if (set.view) this.solid.view(set.view);
        this.steps = this.most;
      } catch (e) {
        if (asked !== this.asked) return;
        console.error(e);
        this.say('This shape could not be loaded. Check the connection and pick it again.');
        return;
      }
    }
    this.wait.hidden = true;
    this.root.classList.toggle('is-solid', shape.kind === 'solid');
    this.buildTools();
    this.showKey();
    this.frame = 17;
  }

  /** Take what stands in the tunnel out of it. */
  private clear(): void {
    this.solid?.dispose();
    this.solid = null;
    this.tunnel?.dispose();
    this.tunnel = null;
    this.hand = null;
    this.probe.classList.remove('on');
    this.stage.renderer.resetState();
  }

  private say(text: string): void {
    this.wait.hidden = false;
    this.wait.classList.toggle('stuck', !text.endsWith('…'));
    setText(this.wait.lastElementChild!, text);
  }

  private apply(s: Setup): void {
    const { shape, want, look, smoke } = this;
    const inside = (v: number, r: { min: number; max: number }) => Math.min(r.max, Math.max(r.min, v));
    if (s.kmh !== undefined) want.speed = inside(s.kmh / 3.6, shape.speed);
    if (s.angle !== undefined && shape.angle) want.angle = inside(s.angle, shape.angle);
    if (s.spin !== undefined) want.spin = shape.spin ? inside(s.spin, { min: -shape.spin, max: shape.spin }) : 0;
    if (s.thick !== undefined) want.thick = s.thick;
    if (s.ground !== undefined) want.ground = s.ground;
    if (s.engine !== undefined) want.engine = s.engine;
    if (s.smoke !== undefined) smoke.style = s.smoke;
    if (s.picture !== undefined) look.picture = s.picture;
    if (s.cut !== undefined) look.cut = s.cut;
    if (s.cutAt !== undefined) look.cutAt = s.cutAt;
    if (s.painted !== undefined) look.painted = s.painted;
    if (s.rake !== undefined) look.rake = s.rake;
    // two colours only make sense in the flat tunnel
    if (shape.kind === 'solid' && smoke.style === 'halves') smoke.style = 'lines';
  }

  // ── every frame ──

  /** Steps to a frame when there is time enough: the wind then crosses the tunnel in a few seconds. */
  private get most(): number {
    if (this.tunnel instanceof SolidTunnel) return Math.round(8 * Math.cbrt(this.grade.cells / 240_000));
    const { nx, ny } = this.tunnel?.flow ?? { nx: 500, ny: 360 };
    // what fits in some 10 ms, but not so many that the eye cannot follow
    return Math.round(Math.max(6, Math.min((28 * ny) / 360, 10 / ((this.quick * nx * ny) / (512 * 288)))));
  }

  private tick(time: number): void {
    requestAnimationFrame((t) => this.tick(t));
    const ms = time - this.last;
    this.last = time;
    const dt = Math.min(0.05, ms / 1000);
    const { tunnel } = this;
    if (!tunnel) {
      if (this.shape.kind === 'solid') this.stage.render(dt);
      return;
    }
    if (ms < 250) this.pace(ms);
    const steps = this.running ? Math.max(1, Math.round(this.steps)) : 0;
    const [w, h] = this.stage.size;
    if (tunnel instanceof FlatTunnel) {
      if (steps) tunnel.advance(steps, dt, this.want, this.smoke, this.hand);
      this.flat.draw(tunnel, { picture: this.look.picture, smoke: this.smoke, arrows: this.look.arrows }, w, h);
    } else {
      if (steps) tunnel.advance(steps, dt, this.want);
      this.stage.renderer.resetState();
      this.solid!.draw(dt, steps, this.look);
    }
    this.readProbe(tunnel, w, h);
    this.stage.renderer.resetState();
    const rate = ms > 0 ? (steps * tunnel.grid.step * 1000) / Math.max(ms, 1) : 0;
    this.rate += (rate - this.rate) * (steps ? 0.05 : 1);
    this.numbers.update(tunnel, this.units, this.running ? this.rate : 0, time / 1000);
    this.scaleKey();
  }

  /** Keep the picture moving: fewer steps when the frames come too slowly, then fewer pixels. */
  private pace(ms: number): void {
    this.frame += (ms - this.frame) * 0.06;
    const { most, stage } = this;
    if (this.frame > 38) {
      if (this.steps > most * 0.45) this.steps *= 0.985;
      else if (stage.resolution > 0.6 && this.tunnel instanceof SolidTunnel) {
        stage.setResolution(Math.max(0.6, stage.resolution - 0.1));
        this.frame = 30;
      }
    } else if (this.frame < 24 && this.steps < most) this.steps = Math.min(most, this.steps * 1.01 + 0.01);
  }

  private readProbe(tunnel: FlatTunnel | SolidTunnel, w: number, h: number): void {
    const p = this.pointer;
    const on = !!p && this.look.picture !== 'none';
    if (!on) {
      this.probe.classList.remove('on');
      return;
    }
    const { grid, now } = tunnel;
    const put = (pressure: number, speed: number) => {
      const u = speedIn(this.units);
      const v = (speed / grid.wind) * now.speed;
      const pa = (pressure / 3 / (grid.wind * grid.wind)) * AIR.density * now.speed * now.speed;
      setText(this.probe.children[0], `${figures(v * u.factor)} ${u.unit}`);
      const p = pressureIn(this.units);
      setText(this.probe.children[1], `${pa >= 0 ? '+' : ''}${figures(pa * p.factor)} ${p.unit}`);
      this.probe.classList.toggle('on', speed > 1e-6);
    };
    this.probe.style.transform = `translate(${Math.min(w - 110, p.x + 14)}px, ${Math.max(4, p.y - 40)}px)`;
    if (tunnel instanceof FlatTunnel) {
      const c = this.flat.cellAt(tunnel, p.x, p.y, w, h);
      if (c.x < 0 || c.y < 0 || c.x >= tunnel.flow.nx || c.y >= tunnel.flow.ny) return void this.probe.classList.remove('on');
      tunnel.flow.probed((q, x, y) => put(q, Math.hypot(x, y)));
      tunnel.flow.askAt(c.x, c.y);
    } else {
      const c = this.solid!.cellUnder((p.x / w) * 2 - 1, 1 - (p.y / h) * 2, this.look);
      if (!c) return void this.probe.classList.remove('on');
      tunnel.flow.probed((q, x, y, z) => put(q, Math.hypot(x, y, z)));
      tunnel.flow.askAt(...c);
    }
  }

  private run(on: boolean): void {
    this.running = on;
    this.play.replaceChildren(icon(on ? ICONS.pause : ICONS.play), h('span', { text: on ? 'Pause' : 'Run' }));
    this.play.title = on ? 'Stop the air (space)' : 'Let the air run (space)';
  }

  private restart(): void {
    this.tunnel?.reset();
    this.solid?.smoke.clear();
    this.stage.renderer.resetState();
  }

  // ── pointer and keys ──

  private listen(): void {
    const { sheet } = this.flat;
    const flat = () => (this.tunnel instanceof FlatTunnel ? this.tunnel : null);
    const at = (e: PointerEvent | WheelEvent) => {
      const r = this.view.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const down = new Map<number, { x: number; y: number }>();
    let panning = false;
    sheet.addEventListener('pointerdown', (e) => {
      sheet.setPointerCapture(e.pointerId);
      down.set(e.pointerId, at(e));
      panning = e.button !== 0 || e.shiftKey || down.size > 1;
      const t = flat();
      this.hand = t && !panning ? this.flat.cellAt(t, at(e).x, at(e).y, ...this.stage.size) : null;
      this.title.classList.add('away');
    });
    sheet.addEventListener('pointermove', (e) => {
      const t = flat();
      const was = down.get(e.pointerId);
      const p = at(e);
      if (!t || !was) return;
      const [w, h] = this.stage.size;
      if (down.size === 2) {
        const other = [...down].find(([id]) => id !== e.pointerId)![1];
        const [a, b] = [Math.hypot(was.x - other.x, was.y - other.y), Math.hypot(p.x - other.x, p.y - other.y)];
        this.flat.zoomBy(t, b / Math.max(a, 1), (p.x + other.x) / 2, (p.y + other.y) / 2, w, h);
      }
      if (panning) {
        const [a, b] = [this.flat.cellAt(t, was.x, was.y, w, h), this.flat.cellAt(t, p.x, p.y, w, h)];
        const share = down.size === 2 ? 0.5 : 1;
        this.flat.pan(t, (a.x - b.x) * share, (a.y - b.y) * share, w, h);
      } else this.hand = this.flat.cellAt(t, p.x, p.y, w, h);
      down.set(e.pointerId, p);
    });
    const up = (e: PointerEvent) => {
      down.delete(e.pointerId);
      this.hand = null;
      if (!down.size) panning = false;
    };
    sheet.addEventListener('pointerup', up);
    sheet.addEventListener('pointercancel', up);
    sheet.addEventListener('contextmenu', (e) => e.preventDefault());
    sheet.addEventListener(
      'wheel',
      (e) => {
        const t = flat();
        if (!t) return;
        e.preventDefault();
        this.flat.zoomBy(t, Math.exp(-e.deltaY * 0.0015), at(e).x, at(e).y, ...this.stage.size);
      },
      { passive: false },
    );
    this.view.addEventListener('pointermove', (e) => (this.pointer = { ...at(e), id: e.pointerId }));
    this.view.addEventListener('pointerleave', () => (this.pointer = null));
    this.view.addEventListener('pointerup', (e) => e.pointerType !== 'mouse' && (this.pointer = null));
    this.stage.controls.addEventListener('start', () => this.title.classList.add('away'));

    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || this.pad.el.open) return;
      const on = (e.target as HTMLElement).tagName;
      if (e.key === ' ' && on !== 'BUTTON' && on !== 'A') {
        e.preventDefault();
        this.run(!this.running);
      } else if (e.key === 'r' || e.key === 'R') this.restart();
    });
    this.stage.renderer.domElement.addEventListener('webglcontextlost', () => this.say('The graphics card has stopped the simulation. Reload the page to start again.'));
  }

  // ── the page round the view ──

  private topBar(): HTMLElement {
    const hide = (name: string, path: string, what: string) => {
      const b = h('button', {
        class: 'icon-button on panel-button',
        title: `Show or hide the ${what}`,
        attrs: { 'aria-label': `Show or hide the ${what}`, 'aria-pressed': 'true' },
        on: {
          click: () => {
            const away = this.root.classList.toggle(`${name}-hidden`);
            b.classList.toggle('on', !away);
            b.setAttribute('aria-pressed', String(!away));
          },
        },
      });
      b.append(icon(path));
      return b;
    };
    const right = hide('inst', ICONS.panel, 'numbers');
    right.classList.add('flip');
    const again = h('button', { class: 'button', title: 'Start again with undisturbed air (R)', on: { click: () => this.restart() } });
    again.append(icon(ICONS.reset), h('span', { text: 'Clear the air' }));
    return h('header', { class: 'topbar' }, h('div', { class: 'brand' }, h('i', { class: 'brand-mark' }), 'Wind Tunnel'), h('div', { class: 'topbar-group' }, this.play, again), h('span', { class: 'spacer' }), hide('side', ICONS.panel, 'shapes'), hide('dock', ICONS.panelBottom, 'controls'), right);
  }

  /** On a phone the panels open one at a time under the view. */
  private sheets(): HTMLElement {
    const all: [Sheet, string, string][] = [
      ['shapes', 'Shapes', ICONS.shapes],
      ['try', 'Try this', ICONS.flask],
      ['controls', 'Controls', ICONS.sliders],
      ['numbers', 'Numbers', ICONS.gauge],
      ['show', 'Display', ICONS.eye],
    ];
    const bar = h('div', { class: 'sheets', attrs: { role: 'tablist' } });
    for (const [id, name, path] of all) {
      const b = h('button', {
        attrs: { role: 'tab', 'data-sheet': id },
        on: {
          click: () => {
            this.root.dataset.sheet = id;
            if (id === 'shapes' || id === 'try' || id === 'show') this.setTab(id);
          },
        },
      });
      b.append(icon(path, 18), h('span', { text: name }));
      bar.append(b);
    }
    return bar;
  }

  private setTab(tab: Tab): void {
    this.tab = tab;
    this.buildSide();
  }

  private buildSide(): void {
    const tabs = h('div', { class: 'tabs', attrs: { role: 'tablist' } });
    for (const [id, name] of [
      ['shapes', 'Shapes'],
      ['try', 'Try this'],
      ['show', 'Display'],
    ] as const)
      tabs.append(h('button', { class: `tab${id === this.tab ? ' on' : ''}`, text: name, attrs: { role: 'tab', 'aria-selected': String(id === this.tab) }, on: { click: () => this.setTab(id) } }));
    const page = this.tab === 'shapes' ? this.shapesPage() : this.tab === 'try' ? this.tryPage() : this.showPage();
    this.side.replaceChildren(tabs, page);
  }

  private card(s: Shape, art: Element): HTMLElement {
    const el = h('button', { class: `card${s.id === this.shape.id ? ' on' : ''}`, title: s.blurb, on: { click: () => void this.open(s) } }, h('span', { class: 'card-art' }, art), h('span', { class: 'card-name', text: s.name }));
    this.cards.set(s.id, el);
    return el;
  }

  private outline(loops: readonly Loop[]): SVGElement {
    const e = extentOf(loops);
    const k = Math.min(84 / (e.x1 - e.x0), 40 / (e.y1 - e.y0));
    const d = loops.map((l) => `M${l.map(([x, y]) => `${((x - (e.x0 + e.x1) / 2) * k + 48).toFixed(1)} ${(26 - (y - (e.y0 + e.y1) / 2) * k).toFixed(1)}`).join('L')}Z`).join('');
    return svg('svg', { viewBox: '0 0 96 52', 'aria-hidden': 'true' }, svg('path', { d, fill: '#cfd5dc' }));
  }

  private shapesPage(): HTMLElement {
    this.cards.clear();
    const flats = h('div', { class: 'cards' }, ...FLATS.map((s) => this.card(s, this.outline(s.loops))));
    const drawing = lastDrawing();
    if (drawing) flats.prepend(this.card(drawnShape(drawing), this.outline(drawing)));
    const draw = h('button', { class: 'draw', on: { click: () => this.pad.open() } });
    draw.append(icon(ICONS.pen, 18), h('span', { text: drawing ? 'Draw another shape' : 'Draw your own shape' }));
    const photo = (id: string) => h('img', { attrs: { src: `${import.meta.env.BASE_URL}thumbs/${id}.webp`, alt: '', loading: 'lazy', width: '120', height: '66' } });
    return h(
      'div',
      { class: 'page' },
      draw,
      h('h3', { text: 'In three dimensions' }),
      h('div', { class: 'cards' }, ...SOLIDS.map((s) => this.card(s, photo(s.id)))),
      h('h3', { text: 'Flat, in fine detail' }),
      h('p', { class: 'quiet', text: 'A thin slice of air, seen from the side. Forces are for each metre across.' }),
      flats,
    );
  }

  private tryPage(): HTMLElement {
    const open = this.experiment;
    if (!open) {
      return h('div', { class: 'page' }, h('p', { class: 'quiet', text: 'Small experiments. Each step sets up the tunnel and tells you what to look for.' }), ...EXPERIMENTS.map((x) => h('button', { class: 'try', on: { click: () => this.step(x, 0) } }, h('b', { text: x.title }), h('span', { text: x.about }))));
    }
    const { of, step } = open;
    const list = h('ol', { class: 'steps' });
    of.steps.forEach((s, i) => {
      const li = h('li', { class: i === step ? 'on' : i < step ? 'done' : '' }, h('button', { class: 'step', text: s.do, on: { click: () => this.step(of, i) } }), i === step && h('p', { text: s.see }));
      list.append(li);
    });
    const leave = () => {
      this.experiment = null;
      this.buildSide();
    };
    return h(
      'div',
      { class: 'page' },
      h('button', { class: 'link', text: '← All experiments', on: { click: leave } }),
      h('h2', { text: of.title }),
      h('p', { class: 'quiet', text: of.about }),
      list,
      step < of.steps.length - 1 ? h('button', { class: 'button primary', text: 'Next step', on: { click: () => this.step(of, step + 1) } }) : h('button', { class: 'button', text: 'Done', on: { click: leave } }),
    );
  }

  private step(of: Experiment, step: number): void {
    this.experiment = { of, step };
    const { set } = of.steps[step];
    const shape = shapeById(set.shape ?? this.shape.id) ?? this.shape;
    if (shape.id !== this.shape.id || !this.tunnel) void this.open(shape, set);
    else {
      this.apply(set);
      this.buildDock();
      this.showKey();
      if (set.view) this.solid?.view(set.view);
    }
    this.buildSide();
  }

  private showPage(): HTMLElement {
    const { look, smoke } = this;
    this.choices.units = choice<Units>('Units', [['metric', 'Metric'], ['us', 'US']], (v) => {
      this.units = v;
      this.choices.units!.put(v);
      this.keep();
      this.buildDock();
      this.showKey();
    });
    this.choices.units.put(this.units);
    const auto = `Automatic (${LEVELS[this.found].name.toLowerCase()})`;
    this.choices.level = choice<string>('Grid', [['-1', 'Auto', auto], ...LEVELS.map((l, i) => [String(i), l.name, `${l.ny} cells high when flat, ${l.cells.toLocaleString('en-US')} cells in three dimensions`] as [string, string, string])], (v) => {
      this.level = Number(v);
      this.choices.level!.put(v);
      this.keep();
      void this.open(this.shape);
    });
    this.choices.level.put(String(this.level));
    this.sliders.lines = slider({ label: 'Lines of smoke', min: 8, max: 72, step: 1, text: (v) => String(v), change: (v) => (smoke.lines = v) });
    this.sliders.lines.put(smoke.lines);
    this.toggles.arrows = toggle('Arrows for lift and drag', 'Drawn on the shape', (on) => {
      look.arrows = on;
      this.toggles.arrows!.put(on);
    });
    this.toggles.arrows.put(look.arrows);
    this.toggles.bySpeed = toggle('Colour the smoke by speed', 'Blue where the air is faster than the wind, red where it is slower. In three dimensions only.', (on) => {
      look.bySpeed = on;
      this.toggles.bySpeed!.put(on);
    });
    this.toggles.bySpeed.put(look.bySpeed);
    return h(
      'div',
      { class: 'page show' },
      this.choices.units.el,
      this.choices.level.el,
      h('p', { class: 'quiet', text: `A finer grid shows smaller swirls and runs slower. Automatic picks ${LEVELS[this.found].name.toLowerCase()} on this computer.` }),
      this.sliders.lines.el,
      this.toggles.arrows.el,
      this.toggles.bySpeed.el,
      h('h3', { text: 'How far to trust it' }),
      h('p', { class: 'quiet', text: 'The air is worked out live on your graphics card, cell by cell. Nothing is looked up. The grid is too coarse for the thinnest layers of air along a surface, so these are replaced by a simple rule. In the flat tunnel, wings come within some 10% of the lift that others have measured until they stall, and posts within some 15% of the drag. A flat plate reads far too high, because its swirls cannot break up sideways as real ones do. The small drag of a wing or a streamlined post reads several times too high. In three dimensions, sharp-edged shapes come close, but round ones read about twice too much drag, and a fast ball more than that.' }),
    );
  }

  private buildDock(): void {
    const { shape, want, look, smoke } = this;
    const solid = shape.kind === 'solid';
    const group = (name: string, ...of: (Element | null | undefined | false)[]) => h('section', { class: 'group' }, h('h3', { text: name }), h('div', { class: 'group-body' }, ...(of.filter(Boolean) as Node[])));
    const u = speedIn(this.units);
    this.sliders.speed = slider({ label: 'Speed', min: shape.speed.min, max: shape.speed.max, step: 1 / u.factor, text: (v) => `${Math.round(v * u.factor)} ${u.unit}`, change: (v) => (want.speed = v) });
    const { angle, spin } = shape;
    this.sliders.angle = angle && slider({ label: angle.label, min: angle.min, max: angle.max, step: 0.5, catches: angle.min < 0 ? 0 : undefined, hint: angle.axis === 'yaw' ? 'Turns the shape to the wind, as a wind from the side would' : 'Raises the front of the shape', text: (v) => `${v.toFixed(1).replace('.0', '').replace('-', '−')}°`, change: (v) => (want.angle = v) });
    this.sliders.spin = spin ? slider({ label: 'Spin', min: -spin, max: spin, step: 0.05, catches: 0, hint: 'Speed of the surface as it turns, compared with the wind', text: (v) => (v === 0 ? 'none' : `${Math.abs(v).toFixed(1)}× ${v > 0 ? 'back' : 'forward'}`), change: (v) => (want.spin = v) }) : undefined;
    this.sliders.thick = slider({ label: 'Air', min: 0, max: 1, catches: 0, ends: ['real', 'like honey'], hint: 'Makes the air thicker, to see how much its stickiness matters', text: (v) => (v === 0 ? 'real air' : 'thickened'), change: (v) => (want.thick = v) });
    const engine = solid ? shape.engine : undefined;
    this.sliders.engine = engine && slider({ label: engine.label, min: 0, max: 1, step: 0.05, text: (v) => (v === 0 ? 'off' : engine.text(v)), change: (v) => (want.engine = v) });
    this.toggles.ground =
      solid && shape.floor !== undefined
        ? toggle('Floor runs', 'The floor moves with the wind and the wheels turn, as on a real road', (on) => {
            want.ground = on;
            this.toggles.ground!.put(on);
          })
        : undefined;

    const styles: [Smoke['style'], string, string][] = [
      ['lines', 'Lines', 'Threads of smoke'],
      ['puffs', 'Puffs', 'Smoke in short bursts, to see which air gets there first'],
      ...(solid ? [] : ([['halves', 'Two colours', 'One colour above the shape and one below']] as [Smoke['style'], string, string][])),
      ['off', 'Off', 'No smoke'],
    ];
    this.choices.smoke = choice('Smoke', styles, (v) => {
      smoke.style = v;
      this.choices.smoke!.put(v);
    });
    this.sliders.place = slider({ label: solid ? 'Position' : 'Height', min: 0, max: 1, catches: 0.5, text: (v) => `${Math.round(v * 100)}%`, change: (v) => (smoke.place = v) });
    this.choices.rake = solid
      ? choice('Nozzles', [['upright', 'Upright', 'One above the other'], ['level', 'Level', 'Side by side'], ['grid', 'Grid', 'All over']], (v) => {
          look.rake = v;
          this.choices.rake!.put(v);
        })
      : undefined;
    this.choices.picture = choice<Picture>('Show', [['none', 'None', 'Only the smoke'], ['speed', 'Speed'], ['pressure', 'Pressure'], ['swirl', 'Swirl']], (v) => {
      look.picture = v;
      this.choices.picture!.put(v);
      this.showKey();
      this.dim();
    });
    this.choices.cut = solid
      ? choice('Cut', [['along', 'Along'], ['level', 'Level'], ['across', 'Across']], (v) => {
          look.cut = v;
          // a level cut is wanted near the ground or through the wing, one across behind the body
          look.cutAt = v === 'along' ? 0.5 : v === 'level' ? 0.3 : 0.62;
          this.sliders.cutAt!.put(look.cutAt);
          this.choices.cut!.put(v);
        })
      : undefined;
    this.sliders.cutAt = solid ? slider({ label: 'Cut at', min: 0.01, max: 0.99, catches: 0.5, text: (v) => `${Math.round(v * 100)}%`, change: (v) => (look.cutAt = v) }) : undefined;
    this.toggles.painted = solid
      ? toggle('Pressure on the shape', 'Paints the pressure on its surface', (on) => {
          look.painted = on;
          this.toggles.painted!.put(on);
          this.showKey();
        })
      : undefined;

    this.dock.replaceChildren(
      group('Wind', this.sliders.speed.el, this.sliders.angle?.el, this.sliders.spin?.el, this.sliders.engine?.el, this.sliders.thick.el, this.toggles.ground?.el),
      group('Smoke', this.choices.smoke.el, this.choices.rake?.el, this.sliders.place.el),
      group('Picture', this.choices.picture.el, this.choices.cut?.el, this.sliders.cutAt?.el, this.toggles.painted?.el),
    );
    this.sync();
  }

  /** Show on the controls how things have been set. */
  private sync(): void {
    const { want, look, smoke, sliders, choices, toggles } = this;
    sliders.speed?.put(want.speed);
    sliders.angle?.put(want.angle);
    sliders.spin?.put(want.spin);
    sliders.thick?.put(want.thick);
    sliders.engine?.put(want.engine);
    sliders.place?.put(smoke.place);
    sliders.cutAt?.put(look.cutAt);
    choices.smoke?.put(smoke.style);
    choices.picture?.put(look.picture);
    choices.cut?.put(look.cut);
    choices.rake?.put(look.rake);
    toggles.ground?.put(want.ground);
    toggles.painted?.put(look.painted);
    this.dim();
  }

  /** Where to cut only matters when something is shown on the cut. */
  private dim(): void {
    const off = this.look.picture === 'none';
    this.choices.cut?.el.classList.toggle('dim', off);
    this.sliders.cutAt?.el.classList.toggle('dim', off);
  }

  /** Buttons over the view: zoom for the flat tunnel, places to look from for the other. */
  private buildTools(): void {
    const b = (path: string, name: string, click: () => void) => {
      const el = h('button', { class: 'icon-button', title: name, attrs: { 'aria-label': name }, on: { click } });
      el.append(icon(path));
      return el;
    };
    if (this.tunnel instanceof FlatTunnel) {
      const zoom = (k: number) => () => {
        const [w, h] = this.stage.size;
        if (this.tunnel instanceof FlatTunnel) this.flat.zoomBy(this.tunnel, k, w / 2, h / 2, w, h);
      };
      this.tools.replaceChildren(h('span', { class: 'hint', text: 'Drag to blow smoke, scroll to zoom' }), b(ICONS.minus, 'Zoom out', zoom(1 / 1.4)), b(ICONS.plus, 'Zoom in', zoom(1.4)), b(ICONS.fit, 'Back to the first view', () => this.flat.fit()));
    } else {
      const views: [ViewName, string][] = [
        ['corner', 'Corner'],
        ['side', 'Side'],
        ['front', 'Front'],
        ['top', 'Top'],
      ];
      this.tools.replaceChildren(h('span', { class: 'hint', text: 'Drag to look round' }), h('div', { class: 'segmented' }, ...views.map(([v, name]) => h('button', { class: 'segment', text: name, on: { click: () => this.solid?.view(v) } }))));
    }
  }

  /** The key to the colours. */
  private showKey(): void {
    const { look } = this;
    const p = look.picture !== 'none' ? look.picture : look.painted && this.shape.kind === 'solid' ? 'pressure' : 'none';
    this.key.hidden = p === 'none';
    if (p === 'none') return;
    const [title, bar, ends] = this.key.children;
    setText(title, { speed: 'Speed of the air', pressure: 'Pressure', swirl: 'Swirl' }[p]);
    (bar as HTMLElement).style.background = gradient(p);
    const words = {
      speed: ['still', '', ''],
      pressure: ['low', 'undisturbed', 'high'],
      swirl: ['clockwise', 'none', 'anticlockwise'],
    }[p];
    [...ends.children].forEach((e, i) => setText(e, words[i]));
    this.scaleKey();
    this.key.title = p === 'pressure' ? `From ${PRESSURE_SPAN} times the pressure of the wind below the undisturbed air to as much above it` : '';
  }

  /** The speeds the colours stand for, which go with the wind. */
  private scaleKey(): void {
    const t = this.tunnel;
    if (!t || this.look.picture !== 'speed') return;
    const u = speedIn(this.units);
    const top = SPEED_SPAN * t.now.speed * (t instanceof SolidTunnel ? t.gust : 1) * u.factor;
    const ends = this.key.children[2].children;
    setText(ends[1], String(Math.round(top / 2)));
    setText(ends[2], `${Math.round(top)} ${u.unit}`);
  }

  // ── for the tools in tools/ ──

  /** Set everything at once and wait until it stands. */
  async show(set: Setup): Promise<void> {
    const shape = shapeById(set.shape ?? this.shape.id)!;
    await this.open(shape, set);
  }

  get state(): object {
    const t = this.tunnel;
    return { shape: this.shape.id, steps: this.steps, most: this.most, frame: this.frame, level: this.grade.name, settled: t?.meter.settled, reading: t?.reading(), travelled: t?.travelled, resolution: this.stage.resolution, quick: this.quick };
  }
}
