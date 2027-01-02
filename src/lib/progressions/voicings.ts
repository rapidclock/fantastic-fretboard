/**
 * One shape for each chord of a progression, chosen together so that the hand
 * moves as little as possible from chord to chord, and so that a bass line goes
 * up or down by steps. The shapes themselves are those of Chord Lookup.
 */
import type { Progression } from '../../data/progressions';
import { symbolOf, type Chord } from '../harmony/chords';
import { shapesFor, type Shape } from '../harmony/shapes';
import { midiAt } from '../theory';
import { wholeIn } from './keys';
import { changesOf } from './related';
import type { Numeral } from './roman';

export type Position = 'low' | 'middle' | 'high';
/** The fret where the first finger would rather be. */
export const AROUND: Record<Position, number> = { low: 1, middle: 5, high: 9 };

export interface Voicing {
  numeral: Numeral;
  /** With its bass note, if that isn't the root: C/G. */
  chord: Chord;
  shape: Shape;
}

/** Where the hand is: the lowest fret that is held down, or 0 if all the strings are open. */
export const handAt = ({ frets }: Shape): number => Math.min(...(frets.some(Boolean) ? frets.filter((fret): fret is number => !!fret) : [0]));
/** The lowest note of a shape, in half steps. */
export const bassOf = ({ frets }: Shape): number => {
  const low = frets.findIndex((fret) => fret != null);
  return midiAt(low, frets[low]!);
};

/** How far a shape is from what everybody plays first. */
export const oddness = ({ id }: Shape) => (/:[EAD]1$/.test(id) ? 0 : id.endsWith(':open1') ? 0.1 : 6);

/** Every shape of a chord that has all of its notes and the right one in the bass, each with how unusual it is. */
function shapesOf(c: Chord): { shape: Shape; odd: number }[] {
  const whole = shapesFor(c).filter((s) => !s.missing.length && s.group !== 'inversion');
  if (c.bass) {
    const best = Math.min(...whole.map(({ cost }) => cost!));
    return whole.map((shape) => ({ shape, odd: (shape.cost! - best) * 1.1 }));
  }
  return whole.filter((s) => s.bass === '1').map((shape) => ({ shape, odd: oddness(shape) }));
}

/** Smaller is better: near the wanted fret, and a shape that everybody knows or that this person likes. */
function dislike(shape: Shape, around: number, odd: number): number {
  const at = handAt(shape);
  return Math.abs(at - around) * 0.6 + (at < around - 1 ? 2 : 0) + odd + (shape.group === 'D' ? 1.5 : 0) + (Math.max(...shape.frets.map(Number)) > 14 ? 4 : 0);
}

/** What a change costs: the next fret is within reach, and beyond that every fret counts. */
export const move = (a: number, b: number) => Math.max(0, Math.abs(a - b) - 1);
/** What it costs when a bass line goes on in another octave, instead of by the nearest step. Only the end of the lowest string is worth that. */
const jump = (a: number, b: number) => 10 * Math.round(Math.abs(b - a) / 12);

const KEEP = 5; // candidates for each chord
const KEEP_IN_LINE = 12; // a bass line has to find its way down

/** `favorite` gives the id of someone's favorite shape for a chord. It wins unless it is far away. */
export function voicingsFor(progression: Progression, home: string, position: Position = 'low', favorite: (chord: Chord) => string = () => ''): Voicing[] {
  const changes = changesOf(progression);
  const each = changes.filter((numeral, i) => changes.findIndex(({ text }) => text === numeral.text) === i);
  const around = AROUND[position];
  const keep = each.some(({ bass }) => bass) ? KEEP_IN_LINE : KEEP;
  const choices = each.map((numeral) => {
    const chord = wholeIn(home, numeral);
    const liked = favorite(chord);
    return shapesOf(chord)
      .map(({ shape, odd }) => ({ numeral, chord, shape, at: handAt(shape), low: bassOf(shape), dislike: dislike(shape, around, shape.id === liked ? -4 : odd) }))
      .sort((a, b) => a.dislike - b.dislike)
      .slice(0, keep);
  });
  // the moves of the loop, the last chord back to the first included
  const order = changes.map(({ text }) => each.findIndex((numeral) => numeral.text === text));
  const moves = order.map((from, i) => [from, order[(i + 1) % order.length]]).filter(([from, to]) => from !== to)
    .map(([from, to]) => ({ from, to, last: Math.max(from, to), line: !!(each[from].bass || each[to].bass) }));

  let best: number[] = [];
  let least = Infinity;
  const picked: number[] = [];
  const search = (i: number, sum: number) => {
    if (sum >= least) return;
    if (i === each.length) {
      [best, least] = [[...picked], sum];
      return;
    }
    choices[i].forEach((choice, n) => {
      picked[i] = n;
      let more = choice.dislike;
      for (const { from, to, last, line } of moves) {
        if (last !== i) continue;
        const [a, b] = [choices[from][picked[from]], choices[to][picked[to]]];
        more += move(a.at, b.at) + (line ? jump(a.low, b.low) : 0);
      }
      search(i + 1, sum + more);
    });
  };
  search(0, 0);
  return choices.map((all, i) => {
    const { numeral, chord, shape } = all[best[i]];
    return { numeral, chord, shape };
  });
}

/** "G/B": the chord, and the note in the bass when it isn't the root. */
export const writtenAs = ({ chord }: Voicing): string => symbolOf(chord);
