/**
 * Averages the forces. The air behind most shapes never comes to rest, so a force is only worth
 * reading as a mean over a stretch of wind, and only once the air that was there
 * before the last change has blown away. All of it is counted in body lengths of wind.
 */
export interface Sample {
  /** body lengths of wind since the start */
  at: number;
  values: number[];
}

export interface MeterOptions {
  /** lengths of wind to average over */
  window: number;
  /** lengths of wind for the air to forget a change */
  settle: number;
  /** how many values each sample holds */
  count: number;
}

/** Lengths of wind that are kept for the chart. */
export const KEPT = 60;

export class Meter {
  readonly samples: Sample[] = [];
  private changed = 0;
  private last = 0;

  /** the window can change along with the shape's angle */
  constructor(readonly o: MeterOptions) {}

  add(at: number, values: number[]): void {
    if (!values.every(Number.isFinite)) return;
    this.last = at;
    this.samples.push({ at, values });
    let old = 0;
    while (old < this.samples.length && this.samples[old].at < at - KEPT) old++;
    // now and then, not one at a time
    if (old > 200) this.samples.splice(0, old);
  }

  /** Something was changed: what was measured before it no longer counts. */
  change(at: number): void {
    this.changed = Math.max(this.changed, at);
  }

  reset(): void {
    this.samples.length = 0;
    this.changed = this.last = 0;
  }

  /** From 0, just changed, to 1, when the average is made of settled air alone. */
  get settled(): number {
    return Math.min(1, Math.max(0, (this.last - this.changed) / (this.o.settle + this.o.window)));
  }

  /** The means, over the last `window` lengths or what there is of them since the air has settled. */
  mean(): number[] | null {
    if (!this.samples.length) return null;
    const since = this.last - this.changed;
    // while the air is still settling, a short average that follows it
    const window = since < this.o.settle ? Math.min(this.o.window, Math.max(0.4, since * 0.3)) : Math.min(this.o.window, Math.max(0.3 * this.o.settle, since - this.o.settle));
    const sum = new Array<number>(this.o.count).fill(0);
    let n = 0;
    for (let i = this.samples.length - 1; i >= 0; i--) {
      const s = this.samples[i];
      if (n > 0 && s.at < this.last - window) break;
      for (let k = 0; k < sum.length; k++) sum[k] += s.values[k];
      n++;
    }
    return sum.map((v) => v / n);
  }

  /**
   * How often value `k` swings to and fro, per body length of wind (the Strouhal number);
   * 0 when it does not, or not regularly.
   */
  beat(k: number, least = 0.02): number {
    const from = Math.max(this.changed + 0.6 * this.o.settle, this.last - 3 * this.o.window);
    const s = this.samples.filter((v) => v.at >= from);
    if (s.length < 40) return 0;
    const mean = s.reduce((a, v) => a + v.values[k], 0) / s.length;
    const spread = Math.sqrt(s.reduce((a, v) => a + (v.values[k] - mean) ** 2, 0) / s.length);
    if (spread < least) return 0;
    // times at which it rises through the mean, having been well below it before
    const ups: number[] = [];
    let armed = false;
    for (let i = 1; i < s.length; i++) {
      const a = s[i - 1].values[k] - mean;
      const b = s[i].values[k] - mean;
      if (b < -0.4 * spread) armed = true;
      if (armed && a < 0 && b >= 0) {
        ups.push(s[i - 1].at + ((s[i].at - s[i - 1].at) * -a) / (b - a));
        armed = false;
      }
    }
    if (ups.length < 3) return 0;
    const gaps = ups.slice(1).map((v, i) => v - ups[i]);
    const gap = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    const uneven = Math.sqrt(gaps.reduce((a, b) => a + (b - gap) ** 2, 0) / gaps.length) / gap;
    return uneven < 0.35 ? 1 / gap : 0;
  }
}
