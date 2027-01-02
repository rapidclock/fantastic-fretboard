/**
 * The band's clock: which beat comes next, what everybody plays on it, and how
 * the music goes on when someone changes the chords while it plays. It counts
 * samples and makes no sound, so that the same code runs in the sound's own
 * thread and in the tests.
 *
 * What changes is heard from the next beat on, and the music never stops for it.
 */
import { newHand } from './bass';
import type { BarToPlay, Note } from './parts';
import { play } from './play';
import type { Song } from './song';
import type { Style } from './styles';

/** What to play from now on. */
export interface Plan {
  song: Song;
  bpm: number;
  /** Goes up when the loop is divided into bars in another way, so that nobody takes an old bar for a new one. */
  form: number;
}
export interface Beat {
  /** The sample that it begins on, and how many it lasts. */
  frame: number;
  length: number;
  /** The bar of the song. Below 0 while counting in. */
  bar: number;
  beat: number;
  form: number;
  style: Style;
  /** The numbers of the last change of the bars that it knows of, and of the last wish for another bar that came true. */
  moves: number;
  wishes: number;
}
export interface Hands {
  /** `beat` is the length of a beat in samples. */
  note(note: Note, style: Style, at: number, beat: number): void;
  /** Bass and guitar stop. */
  rest(at: number): void;
  /** A drum stick before the music. */
  count(at: number, weight: 'bar' | 'beat' | 'inside'): void;
  beat(beat: Beat): void;
}

/** A fill belongs to the last bar of a round that makes at least eight, and a crash to the first bar after it. */
export const ROUND = 8;
/** Rounding must not move a note to the beat before it. */
const ALMOST = 1e-6;

export class Clock {
  private plan: Plan | null = null;
  /** Comes in at the next bar, from its first one. */
  private coming: Plan | null = null;
  /** The bar to go to after this one. */
  private wish: number | null = null;
  /** The number of that wish, and of the last one that came true. */
  private asked = 0;
  private wishes = 0;
  private moves = 0;
  private next = { at: 0, bar: 0, beat: 0 };
  /** The bar after the count. */
  private first = 0;
  /** Bars played since the start, and since the round began. */
  private played = 0;
  private since = 0;
  /** The bar before ended with a fill. */
  private filled = false;
  private hand = newHand();

  constructor(/** Samples a second. */ private readonly rate: number, private readonly hands: Hands) {}

  /** Counts in from sample `at` on, and then begins with this bar. */
  start(plan: Plan, bar: number, at: number, moves = 0, wishes = 0): void {
    this.plan = plan;
    this.coming = this.wish = null;
    this.moves = moves;
    this.wishes = wishes;
    this.next = { at, bar: -plan.song.time.lead, beat: 0 };
    this.first = bar;
    this.played = this.since = 0;
    this.filled = false;
    this.hand = newHand();
  }
  stop(): void {
    this.plan = this.coming = null;
  }
  /** Another song, style or tempo. If its bars have other numbers, `to` says for each of the old ones where it is now. With `again` the next beat is the first of that bar. */
  change(plan: Plan, moves = this.moves, to?: readonly number[], again?: number): void {
    if (!this.plan) return;
    this.moves = moves;
    if (again !== undefined) {
      this.plan = plan;
      this.coming = this.wish = null;
      this.next.beat = 0;
      this.goTo(again);
      return;
    }
    if (this.coming?.form === plan.form) {
      this.coming = plan; // what is changed hasn't begun yet
      return;
    }
    this.plan = plan;
    if (!to) return;
    const moved = (bar: number) => (bar < 0 ? bar : to[bar] ?? bar);
    this.first = moved(this.first);
    this.next.bar = moved(this.next.bar);
    if (this.wish !== null) this.wish = moved(this.wish);
  }
  /** Something else from the next bar on. With null the one that plays stays. */
  follow(plan: Plan | null, moves = this.moves): void {
    this.coming = this.plan && plan;
    if (plan) this.moves = moves;
  }
  /** Goes to this bar once the one that plays is over. */
  jump(bar: number | null, wishes: number): void {
    this.wish = bar;
    this.asked = wishes;
  }

  /** Everything that begins before sample `until`. */
  run(until: number): void {
    while (this.plan && this.next.at < until) this.beat();
  }

  /** A new round begins with this bar, after the count if that isn't over yet. */
  private goTo(bar: number): void {
    if (this.next.bar < 0) {
      this.first = bar;
      this.next.bar = -this.plan!.song.time.lead;
    } else this.next.bar = bar;
    this.since = 0;
    this.filled = false;
  }
  private beat(): void {
    const { next } = this;
    if (this.coming && next.beat === 0) {
      this.plan = this.coming;
      this.coming = this.wish = null;
      this.goTo(0);
    }
    const { song, bpm, form } = this.plan!;
    const { at, bar, beat } = next;
    const length = (60 / bpm) * this.rate;
    this.hands.beat({ frame: at, length, bar, beat, form, style: song.style, moves: this.moves, wishes: this.wishes });
    if (bar < 0) for (let i = 0; i < song.time.inside; i++) this.hands.count(at + (i * length) / song.time.inside, i ? 'inside' : beat ? 'beat' : 'bar');
    else this.playBeat(song, Math.min(bar, song.bars.length - 1), beat, at, length);

    next.at = at + length;
    next.beat++;
    if (next.beat >= song.time.beats) this.nextBar(song.bars.length);
  }
  private nextBar(bars: number): void {
    const { next } = this;
    next.beat = 0;
    const { bar } = next;
    next.bar = bar === -1 ? this.first : bar + 1;
    if (bar >= 0) {
      this.played++;
      this.since++;
      this.filled = false;
    }
    if (this.wish !== null && bar >= -1) {
      next.bar = this.wish;
      this.wish = null;
      this.wishes = this.asked;
    }
    if (bar < 0 || next.bar < bars) return;
    next.bar = 0;
    if (this.since < ROUND) return;
    this.since = 0;
    this.filled = true;
  }
  private playBeat(song: Song, index: number, beat: number, at: number, length: number): void {
    const bar: BarToPlay = { parts: song.bars[index] ?? [], count: this.played, fill: index === song.bars.length - 1 && this.since >= ROUND - 1, crash: this.filled };
    // what was played before someone made the chord shorter stops here, too
    if (!bar.parts.some((p) => beat >= p.at && beat < p.at + p.beats)) this.hands.rest(at);
    for (const note of play(song.style, bar, this.hand)) if (note.at >= beat - ALMOST && note.at < beat + 1 - ALMOST) this.hands.note(note, song.style, at + (note.at - beat) * length, length);
  }
}
