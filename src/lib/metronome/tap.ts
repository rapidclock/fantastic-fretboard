/** Works out a tempo from someone tapping along. */

/** A longer wait than this starts over, in milliseconds. Slower than 20 beats a minute can't be tapped. */
const PAUSE = 3000;
const MOST = 12;

export class Taps {
  private taps: number[] = [];

  /** Beats a minute, once there are two taps. */
  tap(at: number): number | null {
    const last = this.taps[this.taps.length - 1];
    const usual = this.beat();
    // a long gap, or a clearly different speed, is a new try
    if (last !== undefined && (at - last > PAUSE || (usual && Math.abs(at - last - usual) > usual * 0.45))) this.taps = at - last > PAUSE ? [] : [last];
    this.taps = [...this.taps, at].slice(-MOST);
    const beat = this.beat();
    return beat ? 60000 / beat : null;
  }

  /** The line that fits all taps best, so that one bad tap counts for little. */
  private beat(): number | null {
    const n = this.taps.length;
    if (n < 2) return null;
    const middle = (n - 1) / 2;
    const mean = this.taps.reduce((a, b) => a + b, 0) / n;
    const over = this.taps.reduce((sum, t, i) => sum + (i - middle) * (t - mean), 0);
    return over / ((n * (n * n - 1)) / 12);
  }
}
