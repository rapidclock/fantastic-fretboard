/** Plays a progression round and round: a strum on the first and third beat of every bar, and wherever the chord changes. */
import { BAR, type Span } from './strip';

/** Beats a minute. */
export const TEMPO = { least: 60, most: 200, step: 5, usual: 100 };

/** A tempo that the slider can show, whatever was saved. */
export const tempoFrom = (saved: unknown): number =>
  Math.min(TEMPO.most, Math.max(TEMPO.least, Math.round((Number(saved) || TEMPO.usual) / TEMPO.step) * TEMPO.step));

export interface Strum {
  /** Units from the start of the loop: twelve to a bar. */
  at: number;
  span: number;
}

export function strumsOf(spans: Span[]): Strum[] {
  return spans.flatMap(({ start, units }, span) => {
    const strums: Strum[] = [{ at: start, span }];
    const half = BAR / 2;
    for (let at = (Math.floor(start / half) + 1) * half; at < start + units; at += half) strums.push({ at, span });
    return strums;
  });
}

export const lengthOf = (spans: Span[]) => spans.reduce((sum, { units }) => sum + units, 0);

export class Player {
  private run: { timer?: ReturnType<typeof setTimeout> } | undefined;
  private next = 0;
  private due = 0;
  private strums: Strum[] = [];
  private length = 0;

  constructor(
    /** Its promise, if any, resolves once the chord sounds. The first may have to wait for that, and the beat is counted from there. */
    private readonly strum: (span: number) => Promise<void> | void,
    private readonly changed: (span: number | null) => void,
    public bpm = 100,
  ) {}

  get playing(): boolean {
    return this.run !== undefined;
  }

  start(spans: Span[]): void {
    this.stop();
    this.strums = strumsOf(spans);
    this.length = lengthOf(spans);
    this.next = 0;
    this.run = {};
    this.beat();
  }

  stop(): void {
    if (!this.run) return;
    clearTimeout(this.run.timer);
    this.run = undefined;
    this.changed(null);
  }

  private beat = () => {
    const run = this.run!;
    const first = !run.timer;
    const now = this.strums[this.next];
    const sounds = this.strum(now.span);
    this.changed(now.span);
    this.next = (this.next + 1) % this.strums.length;
    const units = this.next ? this.strums[this.next].at - now.at : this.length - now.at;
    const wait = () => {
      if (this.run !== run) return;
      if (first) this.due = performance.now();
      this.due = Math.max(this.due + (units / BAR) * 4 * (60000 / this.bpm), performance.now());
      run.timer = setTimeout(this.beat, this.due - performance.now());
    };
    if (sounds) void sounds.then(wait);
    else wait();
  };
}
