import { begin, type GL, Pass } from '../flow/gl';
import type { Loop } from '../shapes/outline';
import type { FlatTunnel, Smoke } from '../tunnel/flat';
import { DRAG, glslColour, LIFT, type Picture, PRESSURE_SPAN, RAMPS, SMOKE, SPEED_SPAN } from './paint';

const SHOW = `#version 300 es
precision highp float;
uniform sampler2D air, smoke, geo;
uniform vec2 size;
/** the cell at the lower left corner of the picture, and cells to a pixel */
uniform vec3 view;
uniform int picture;
uniform bool halves, smoky;
uniform float wind, curl;
out vec4 o;
${RAMPS}
void main() {
  vec2 p = view.xy + gl_FragCoord.xy * view.z;
  if (p.x < 0.0 || p.y < 0.0 || p.x > size.x || p.y > size.y) { o = vec4(${glslColour('#0f1012')}, 1.0); return; }
  vec2 uv = p / size;
  vec4 a = texture(air, uv);
  vec3 c = mix(${glslColour('#15181c')}, ${glslColour('#1a1e23')}, uv.y);
  if (picture == 1) c = speedColour(length(a.zw) / wind / ${SPEED_SPAN.toFixed(1)});
  else if (picture == 2) c = sideColour(0.5 + a.y / 1.5 / (wind * wind) / ${(2 * PRESSURE_SPAN).toFixed(1)});
  else if (picture == 3) {
    vec2 e = 1.0 / size;
    float w = (texture(air, uv + vec2(e.x, 0.0)).w - texture(air, uv - vec2(e.x, 0.0)).w - texture(air, uv + vec2(0.0, e.y)).z + texture(air, uv - vec2(0.0, e.y)).z) * 0.5;
    c = sideColour(0.5 + 0.5 * w * curl / wind);
  }
  if (smoky) {
    vec4 s = texture(smoke, uv);
    float over = picture == 0 ? 1.0 : 0.62;
    vec3 first = halves ? ${glslColour(SMOKE.top)} : ${glslColour(SMOKE.plain)};
    c = mix(c, first, over * (1.0 - exp(-1.7 * s.r)));
    c = mix(c, ${glslColour(SMOKE.bottom)}, over * (1.0 - exp(-1.7 * s.g)));
    c = mix(c, ${glslColour(SMOKE.hand)}, 1.0 - exp(-1.9 * s.b));
  }
  o = vec4(c, 1.0);
}`;

export interface FlatLook {
  picture: Picture;
  smoke: Smoke;
  arrows: boolean;
}

/** Draws the flat tunnel: the air on the graphics card, and the shape and the marks on a sheet over it. */
export class FlatView {
  readonly sheet = document.createElement('canvas');
  /** how far in the picture is zoomed, and the cell in the middle of it, as shares of the tunnel */
  private zoom = 1;
  private middle: [number, number] = [0.5, 0.5];
  /** whether the picture was moved by hand; until then it follows the size of the window */
  private moved = false;
  private readonly show: Pass;
  private readonly ink: CanvasRenderingContext2D;
  private drawnShape: readonly Loop[] | null = null;
  private outline = new Path2D();
  private lift = 0;
  private drag = 0;

  constructor(private readonly gl: GL) {
    this.show = new Pass(gl, SHOW);
    this.sheet.className = 'sheet';
    this.ink = this.sheet.getContext('2d')!;
  }

  /** Cells to a CSS pixel, in a view of this many. */
  private perPixel(t: FlatTunnel, w: number, h: number): number {
    return Math.max(t.flow.nx / w, t.flow.ny / h) / this.zoom;
  }

  /** The cell under a point of the view, CSS pixels from its upper left corner. */
  cellAt(t: FlatTunnel, x: number, y: number, w: number, h: number): { x: number; y: number } {
    const k = this.perPixel(t, w, h);
    return { x: this.middle[0] * t.flow.nx + (x - w / 2) * k, y: this.middle[1] * t.flow.ny - (y - h / 2) * k };
  }

  private toView(t: FlatTunnel, cx: number, cy: number, w: number, h: number): [number, number] {
    const k = this.perPixel(t, w, h);
    return [w / 2 + (cx - this.middle[0] * t.flow.nx) / k, h / 2 - (cy - this.middle[1] * t.flow.ny) / k];
  }

  /** Zoom by a factor, keeping what is under the point where it is. */
  zoomBy(t: FlatTunnel, factor: number, x: number, y: number, w: number, h: number): void {
    this.moved = true;
    const before = this.cellAt(t, x, y, w, h);
    this.zoom = Math.min(12, Math.max(1, this.zoom * factor));
    const after = this.cellAt(t, x, y, w, h);
    this.pan(t, before.x - after.x, before.y - after.y, w, h);
  }

  /** Move the picture by so many cells, without leaving the tunnel. */
  pan(t: FlatTunnel, dx: number, dy: number, w: number, h: number): void {
    this.moved = true;
    this.shift(t, dx, dy, w, h);
  }

  private shift(t: FlatTunnel, dx: number, dy: number, w: number, h: number): void {
    const k = this.perPixel(t, w, h);
    const hold = (m: number, d: number, seen: number, n: number) => {
      const half = Math.min(0.5, (seen * k) / 2 / n);
      return Math.min(1 - half, Math.max(half, m + d / n));
    };
    this.middle = [hold(this.middle[0], dx, w, t.flow.nx), hold(this.middle[1], dy, h, t.flow.ny)];
  }

  /** Back to the view it starts with. */
  fit(): void {
    this.moved = false;
  }

  /** From floor to ceiling, with the shape a third of the way along. The tunnel itself is longer than what is seen. */
  private home(t: FlatTunnel, w: number, h: number): void {
    this.zoom = Math.max(1, (t.flow.nx * h) / (t.flow.ny * w));
    this.middle = [t.pivot[0] / t.flow.nx + (0.17 * w * this.perPixel(t, w, h)) / t.flow.nx, 0.5];
    this.shift(t, 0, 0, w, h);
  }

  draw(t: FlatTunnel, look: FlatLook, w: number, h: number): void {
    if (!this.moved) this.home(t, w, h);
    const { gl } = this;
    const { flow, grid } = t;
    begin(gl);
    const [pw, ph] = [gl.drawingBufferWidth, gl.drawingBufferHeight];
    const k = this.perPixel(t, w, h) * (w / pw);
    this.show
      .use()
      .set({
        size: [flow.nx, flow.ny],
        view: [this.middle[0] * flow.nx - (pw / 2) * k, this.middle[1] * flow.ny - (ph / 2) * k, k],
        picture: ['none', 'speed', 'pressure', 'swirl'].indexOf(look.picture),
        halves: look.smoke.style === 'halves' ? 1 : 0,
        smoky: look.smoke.style === 'off' ? 0 : 1,
        wind: grid.wind,
        curl: t.scale * Math.min(t.shape.length, t.shape.tunnel / 6) * 0.22,
      })
      .textures({ air: flow.state, smoke: t.dye.texture, geo: flow.geometry })
      .draw({ fbo: null, width: pw, height: ph });
    this.mark(t, look, w, h);
  }

  /** The shape, how it turns, a ruler and the two forces. */
  private mark(t: FlatTunnel, look: FlatLook, w: number, h: number): void {
    const { sheet, ink } = this;
    const dpr = Math.min(window.devicePixelRatio, 2);
    if (sheet.width !== Math.round(w * dpr) || sheet.height !== Math.round(h * dpr)) {
      sheet.width = Math.round(w * dpr);
      sheet.height = Math.round(h * dpr);
    }
    ink.setTransform(dpr, 0, 0, dpr, 0, 0);
    ink.clearRect(0, 0, w, h);
    if (this.drawnShape !== t.shape.loops) {
      this.drawnShape = t.shape.loops;
      this.outline = new Path2D();
      for (const l of t.shape.loops) {
        l.forEach(([x, y], i) => (i ? this.outline.lineTo(x, y) : this.outline.moveTo(x, y)));
        this.outline.closePath();
      }
    }
    const [px, py] = this.toView(t, t.pivot[0], t.pivot[1], w, h);
    const m = t.scale / this.perPixel(t, w, h);
    ink.save();
    ink.translate(px, py);
    ink.scale(m, -m);
    ink.rotate(t.angle);
    ink.fillStyle = '#cfd5dc';
    ink.strokeStyle = '#0f1012';
    ink.lineWidth = 1.5 / m;
    ink.lineJoin = 'round';
    ink.fill(this.outline);
    ink.stroke(this.outline);
    if (t.now.spin !== 0) {
      // a mark that shows it turning
      const r = t.shape.length * 0.5;
      ink.strokeStyle = '#4a4d54';
      ink.lineWidth = r * 0.09;
      ink.beginPath();
      ink.moveTo(-r * 0.7, 0);
      ink.lineTo(r * 0.7, 0);
      ink.moveTo(0, -r * 0.25);
      ink.lineTo(0, r * 0.25);
      ink.stroke();
    }
    ink.restore();

    this.ruler(t, m, w, h);
    const r = t.reading();
    if (!r || !look.arrows) return;
    // they follow slowly, for a force that swings to and fro is hard to read
    this.drag += (r.drag - this.drag) * 0.08;
    this.lift += (r.lift - this.lift) * 0.08;
    const long = (v: number) => Math.sign(v) * Math.min(h * 0.3, h * 0.24 * (1 - Math.exp(-Math.abs(v) * 0.9)) + Math.abs(v) * 2);
    if (Math.abs(this.lift) > 0.03) this.arrow(px, py, 0, -long(this.lift), LIFT, 'Lift');
    if (Math.abs(this.drag) > 0.01) this.arrow(px, py, Math.max(14, long(this.drag)), 0, DRAG, 'Drag');
  }

  private arrow(x: number, y: number, dx: number, dy: number, colour: string, name: string): void {
    const { ink } = this;
    const len = Math.hypot(dx, dy);
    if (len < 4) return;
    const [ux, uy] = [dx / len, dy / len];
    const head = Math.min(12, len * 0.6);
    const [ex, ey] = [x + dx, y + dy];
    const shaft = () => {
      ink.beginPath();
      ink.moveTo(x, y);
      ink.lineTo(ex - ux * head * 0.8, ey - uy * head * 0.8);
      ink.stroke();
      ink.beginPath();
      ink.moveTo(ex, ey);
      ink.lineTo(ex - ux * head - uy * head * 0.5, ey - uy * head + ux * head * 0.5);
      ink.lineTo(ex - ux * head + uy * head * 0.5, ey - uy * head - ux * head * 0.5);
      ink.closePath();
      ink.fill();
    };
    ink.lineCap = 'round';
    ink.strokeStyle = ink.fillStyle = 'rgba(15,16,18,0.75)';
    ink.lineWidth = 7;
    shaft();
    ink.strokeStyle = ink.fillStyle = colour;
    ink.lineWidth = 3.5;
    shaft();
    ink.font = '600 12px system-ui, sans-serif';
    ink.textAlign = dx ? 'left' : 'center';
    ink.textBaseline = dx ? 'middle' : dy < 0 ? 'bottom' : 'top';
    const [tx, ty] = dx ? [ex + 6, ey] : [ex, ey + (dy < 0 ? -5 : 5)];
    ink.lineWidth = 4;
    ink.strokeStyle = 'rgba(15,16,18,0.85)';
    ink.lineJoin = 'round';
    ink.strokeText(name, tx, ty);
    ink.fillStyle = '#efefef';
    ink.fillText(name, tx, ty);
  }

  /** A length to compare with, at the lower right. */
  private ruler(t: FlatTunnel, perMetre: number, w: number, h: number): void {
    const { ink } = this;
    const most = Math.min(150, w * 0.25) / perMetre;
    const ten = 10 ** Math.floor(Math.log10(most));
    const len = [5, 2, 1].map((k) => k * ten).find((v) => v <= most) ?? ten;
    const px = len * perMetre;
    // clear of the buttons on a small screen
    const y = h - (w < 600 ? 62 : 16);
    const x = w - 16;
    ink.strokeStyle = 'rgba(239,239,239,0.8)';
    ink.lineWidth = 1.5;
    ink.beginPath();
    ink.moveTo(x - px, y - 4);
    ink.lineTo(x - px, y);
    ink.lineTo(x, y);
    ink.lineTo(x, y - 4);
    ink.stroke();
    ink.font = '11px system-ui, sans-serif';
    ink.textAlign = 'center';
    ink.textBaseline = 'bottom';
    ink.fillStyle = '#efefef';
    ink.fillText(len < 0.01 ? `${+(len * 1000).toPrecision(2)} mm` : len < 1 ? `${+(len * 100).toPrecision(2)} cm` : `${+len.toPrecision(2)} m`, x - px / 2, y - 5);
  }

  dispose(): void {
    this.show.dispose();
    this.sheet.remove();
  }
}
