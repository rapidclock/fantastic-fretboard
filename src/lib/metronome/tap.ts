/** Works out a tempo from someone tapping along. */
import { TEMPO } from './meter';

/** A longer wait than this starts over, in milliseconds, once it is clear that the beat is faster. */
const PAUSE = 3000;
/** The slowest beat there is, with some room for a late tap. */
const SLOWEST = (60_000 / TEMPO.least) * 1.05;
const MOST = 12;
/** One tap so far off is a new speed, and so are two in a row that are both early or both late by this much. */
const FAR = 0.45;
const OFF = 0.12;

/** The line that fits all taps best, so that one bad tap counts for little. */
function beatOf(taps: readonly number[]): number | null {
  const n = taps.length;
  if (n < 2) return null;
  const middle = (n - 1) / 2;
  const mean = taps.reduce((a, b) => a + b, 0) / n;
  const over = taps.reduce((sum, t, i) => sum + (i - middle) * (t - mean), 0);
  return over / ((n * (n * n - 1)) / 12);
}

export class Taps {
  private taps: number[] = [];

  /** Beats a minute, once there are two taps. */
  tap(at: number): number | null {
    this.taps = [...this.sameSpeed(at), at].slice(-MOST);
    const beat = beatOf(this.taps);
    return beat ? 60_000 / beat : null;
  }

  /** The earlier taps that belong to the speed of this one. */
  private sameSpeed(at: number): number[] {
    const { taps } = this;
    if (!taps.length) return [];
    const gap = at - taps.at(-1)!;
    const usual = beatOf(taps);
    if (gap > (usual ? Math.max(PAUSE, usual * (1 + FAR)) : SLOWEST)) return [];
    if (!usual) return taps;
    if (Math.abs(gap - usual) > usual * FAR) return taps.slice(-1);
    const before = beatOf(taps.slice(0, -1));
    if (!before) return taps;
    const [last, now] = [taps.at(-1)! - taps.at(-2)!, gap].map((g) => (g - before) / before);
    return Math.min(Math.abs(last), Math.abs(now)) > OFF && last * now > 0 ? taps.slice(-2) : taps;
  }
}
