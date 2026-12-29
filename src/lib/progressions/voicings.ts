/**
 * One shape for each chord of a progression, chosen together so that the hand
 * moves as little as possible from chord to chord. The shapes themselves are
 * those of Chord Lookup.
 */
import type { Progression } from '../../data/progressions';
import { chord, degreeOf, symbolOf, type Chord } from '../harmony/chords';
import { noteAt, pitchOf } from '../harmony/notes';
import { shapesFor, type Shape } from '../harmony/shapes';
import { chordIn } from './keys';
import { changesOf } from './related';
import type { Numeral } from './roman';

export type Position = 'low' | 'middle' | 'high';
/** The fret where the first finger would rather be. */
const AROUND: Record<Position, number> = { low: 1, middle: 5, high: 9 };

export interface Voicing {
  numeral: Numeral;
  chord: Chord;
  shape: Shape;
  /** The chord that the shape belongs to: Am7 for Am/G, whose bass note is the seventh of Am7. */
  source: Chord;
}

/** Where the hand is: the lowest fret that is held down. */
export const handAt = (shape: Shape): number => Math.min(...shape.frets.filter((fret): fret is number => !!fret));

/** How far a shape is from what everybody plays first. */
const oddness = ({ id }: Shape) => (/:[EAD]1$/.test(id) ? 0 : id.endsWith(':open1') ? 0.1 : 6);

/** Every shape of a chord that has all of its notes and the right one in the bass. */
function shapesOf(home: string, numeral: Numeral): { source: Chord; shape: Shape }[] {
  const own = chordIn(home, numeral);
  if (!numeral.bass) return shapesFor(own).filter((s) => s.group !== 'inversion' && s.bass === '1' && !s.missing.length).map((shape) => ({ source: own, shape }));
  const low = pitchOf(noteAt(home, numeral.bass));
  // a bass note outside the chord makes it a seventh chord: Am over G has the notes of Am7
  const source = degreeOf(own, low) ? own : chord(own.root, own.type.id === 'm' ? 'm7' : '7');
  const bass = degreeOf(source, low);
  // low enough that the bass note sounds like one
  return shapesFor(source).filter((s) => s.bass === bass && !s.missing.length && (s.frets[0] != null || s.frets[1] != null)).map((shape) => ({ source, shape }));
}

/** Smaller is better: near the wanted fret, and a shape that everybody knows or that this person likes. */
function dislike(shape: Shape, around: number, slash: boolean, favorite: string): number {
  const at = handAt(shape);
  const known = shape.id === favorite ? -4 : slash ? 0 : oddness(shape);
  return Math.abs(at - around) * 0.6 + (at < around - 1 ? 2 : 0) + known + (shape.group === 'D' ? 1.5 : 0) + (Math.max(...shape.frets.map(Number)) > 14 ? 4 : 0);
}

/** What a change costs: the next fret is within reach, and beyond that every fret counts. */
const move = (a: number, b: number) => Math.max(0, Math.abs(a - b) - 1);

const KEEP = 5; // candidates for each chord

/** `favorite` gives the id of someone's favorite shape for a chord. It wins unless it is far away. */
export function voicingsFor(progression: Progression, home: string, position: Position = 'low', favorite: (chord: Chord) => string = () => ''): Voicing[] {
  const changes = changesOf(progression);
  const each = changes.filter((numeral, i) => changes.findIndex(({ text }) => text === numeral.text) === i);
  const around = AROUND[position];
  const choices = each.map((numeral) =>
    shapesOf(home, numeral)
      .map((choice) => ({ ...choice, at: handAt(choice.shape), dislike: dislike(choice.shape, around, !!numeral.bass, favorite(choice.source)) }))
      .sort((a, b) => a.dislike - b.dislike)
      .slice(0, KEEP));
  // the moves of the loop, the last chord back to the first included
  const order = changes.map(({ text }) => each.findIndex((numeral) => numeral.text === text));
  const moves = order.map((from, i) => [from, order[(i + 1) % order.length]]).filter(([from, to]) => from !== to);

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
      for (const [from, to] of moves) if (Math.max(from, to) === i) more += move(choices[from][picked[from]].at, choices[to][picked[to]].at);
      search(i + 1, sum + more);
    });
  };
  search(0, 0);
  return each.map((numeral, i) => {
    const { shape, source } = choices[i][best[i]];
    return { numeral, chord: chordIn(home, numeral), shape, source };
  });
}

/** "G/B": the chord, and the note in the bass when it isn't the root. */
export const writtenAs = (home: string, { numeral, chord }: Voicing): string => symbolOf(chord) + (numeral.bass ? `/${noteAt(home, numeral.bass)}` : '');
