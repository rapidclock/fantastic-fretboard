/** A bar of the chart as the band reads it, and a note of what they play. */
import type { Chord } from '../harmony/chords';
import { semitonesOf } from '../harmony/notes';
import type { Member } from './styles';

export type Lane = 'kick' | 'snare' | 'rim' | 'hat' | 'foot' | 'open' | 'ride' | 'crash';
export interface Note {
  who: Member;
  /** Beats from the start of the bar. */
  at: number;
  /** How hard it is played, from 0 to 1. */
  vel: number;
  lane?: Lane;
  midi?: number;
  string?: number;
  fret?: number;
  /** How long it rings, in beats. */
  len?: number;
  /** Seconds after `at`: the strings of a strum follow each other. */
  late?: number;
}
/** A string that is held down. */
export interface Held {
  string: number;
  fret: number;
  midi: number;
}
export interface Part {
  at: number;
  beats: number;
  chord: Chord;
  /** The bar of the loop, from 0. */
  bar: number;
  /** Full bars that this chord has already lasted. */
  since: number;
  /** What goes with the chord: its own notes and the key's others, the same that the neck shows. */
  fits: ReadonlySet<number>;
  /** What the band's guitar holds, low to high. */
  grip: readonly Held[];
  /** The chord right after it. Null if everyone but the drums rests there. */
  then: Chord | null;
}
export interface BarToPlay {
  /** The chords of the bar. Between them bass and guitar rest. */
  parts: readonly Part[];
  /** Bars played since the start, for what alternates from bar to bar. */
  count: number;
  /** The last bar before a new round of eight or more: a small fill. */
  fill: boolean;
  /** The first bar of such a round, not counting the very first. */
  crash: boolean;
}

/** Half steps above the root of the chord's own 3 (or the 4 or 2 in its place), 5 and the note on top: 6, or ♭7 in a minor chord. */
export function steps({ type: { formula } }: Chord): { third: number; fifth: number; top: number } {
  const has = (degree: string) => formula.includes(degree);
  const third = ['3', '♭3', '4', '2'].find(has);
  const fifth = ['♭5', '♯5'].find(has) ?? '5';
  const top = has('♭3') && !has('♭♭7') ? (['7', '6'].find(has) ?? '♭7') : '6';
  return { third: semitonesOf(third ?? '5'), fifth: semitonesOf(fifth), top: semitonesOf(top) };
}

/** Fixed chance: the same bar always sounds the same, so it can be worked out again for each beat. */
export const seeded = (seed: number) => (): number => {
  seed = (seed * 16807 + 11) % 2147483647;
  return seed / 2147483647;
};
