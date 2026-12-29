/**
 * Keeps the progress on this page and the copy in the learner's account the
 * same. Answers come seconds apart, so saves are grouped to stay well inside
 * Firebase's free daily limits.
 */
import type { Saved } from './engine';

export const SAVE_EVERY = 15_000;
const LONGEST_WAIT = 5 * 60_000;
const STALE_AFTER = 60_000;
/** A connection can hang without failing. Giving up on it lets the next save try again. */
export const GIVE_UP_AFTER = 30_000;

/** "refused" means the account may not save any more. */
export type SyncResult = 'saved' | 'unreachable' | 'refused';

export interface SyncWorld {
  /** Merges what is here with what is online, stores that online, and gives it back. */
  exchange(): Promise<Saved>;
  /** Takes over the merged progress. */
  adopt(merged: Saved): void;
  report(result: SyncResult): void;
  isRefusal(e: unknown): boolean;
}

export class Sync {
  private unsaved = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private going: Promise<boolean> | null = null;
  private failures = 0;
  private last = Date.now();
  private stopped = false;

  constructor(private readonly world: SyncWorld) {}

  /** Something changed: save it soon. */
  changed(): void {
    this.unsaved = true;
    this.wait(SAVE_EVERY);
  }

  /** Save now if there is anything to save. Gives false if it is still only here. */
  async flush(): Promise<boolean> {
    // one at a time: an answer given while a save is on its way needs another one after it
    while (this.going) await this.going;
    return this.unsaved && !this.stopped ? this.run() : !this.unsaved;
  }

  /** Coming back to the page after a while: fetch what another device may have saved. */
  refresh(): void {
    if (!this.stopped && !this.going && Date.now() - this.last > STALE_AFTER) void this.run();
  }

  /** Settles once nothing is on its way any more. */
  async stop(): Promise<void> {
    this.stopped = true;
    clearTimeout(this.timer);
    this.timer = undefined;
    await this.going;
  }
  resume(): void {
    this.stopped = false;
    this.changed();
  }

  private wait(ms: number): void {
    if (this.timer != null || this.stopped) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.flush();
    }, ms);
  }

  private run(): Promise<boolean> {
    clearTimeout(this.timer);
    this.timer = undefined;
    const had = this.unsaved;
    this.unsaved = false;
    let late: ReturnType<typeof setTimeout> | undefined;
    const tooLate = new Promise<never>((_, fail) => {
      late = setTimeout(() => fail(new Error('No answer')), GIVE_UP_AFTER);
    });
    this.going = Promise.race([this.world.exchange(), tooLate]).finally(() => clearTimeout(late)).then(
      (merged) => {
        this.going = null;
        if (this.stopped) return true;
        this.failures = 0;
        this.last = Date.now();
        this.world.adopt(merged);
        this.world.report('saved');
        return true;
      },
      (e: unknown) => {
        this.going = null;
        this.unsaved ||= had;
        if (this.stopped) return false;
        if (this.world.isRefusal(e)) {
          void this.stop();
          this.world.report('refused');
          return false;
        }
        if (this.unsaved) {
          this.wait(Math.min(LONGEST_WAIT, SAVE_EVERY * 2 ** this.failures));
          this.failures++;
          this.world.report('unreachable');
        }
        return false;
      },
    );
    return this.going;
  }
}
