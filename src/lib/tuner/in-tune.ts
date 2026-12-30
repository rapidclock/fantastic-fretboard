/** Cents within which a string counts as in tune, and past which it no longer does. A plucked string drops by about 2 cents by itself while it dies away. */
export const IN = 2;
export const OUT = 3;
/** Milliseconds that it has to stay there first, and that it may slip out without losing its green. */
export const STAYS = 400;
export const SLIPS = 400;

/** Whether a string counts as in tune, from one reading to the next. */
export class InTune {
  now = false;
  /** When it last didn't count, and when it last was close enough. */
  private since = 0;
  private insideAt = 0;

  /** Takes in how many cents off it is at this many milliseconds. `fresh` is for a new pick or another note, which has to show itself first. */
  hear(off: number, at: number, fresh: boolean): boolean {
    const inside = Math.abs(off) <= (this.now && !fresh ? OUT : IN);
    if (inside) this.insideAt = at;
    const slips = this.now && at - this.insideAt < SLIPS;
    if (fresh || !(inside || slips)) {
      this.since = at;
      this.now = false;
    } else if (at - this.since > STAYS) this.now = true;
    return this.now;
  }

  clear(): void {
    this.now = false;
  }
}
