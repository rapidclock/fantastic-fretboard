/**
 * One shape for each chord of a loop, picked together so that the hand moves as
 * little as possible. Chord Progressions picks its shapes the same way, for the
 * few kinds of chord that it has (lib/progressions/voicings.ts).
 */
import type { Chord } from '../harmony/chords';
import { shapesFor, type Shape } from '../harmony/shapes';

export type Place = 'low' | 'middle' | 'high';
/** The fret where the first finger would rather be. */
export const AROUND: Record<Place, number> = { low: 1, middle: 5, high: 9 };
const handAt = ({ frets }: Shape) => Math.min(...frets.filter((f): f is number => !!f), 99) % 99;
/** How far a shape is from what everybody plays first. */
const oddness = ({ id }: Shape) => (/:[EAD]1$/.test(id) ? 0 : id.endsWith(':open1') ? 0.1 : 6);
/** The next fret is within reach, and beyond that every fret counts. */
const move = (a: number, b: number) => Math.max(0, Math.abs(a - b) - 1);

/** With the right note in the bass and all the others, if there are such shapes. */
function choices(c: Chord): Shape[] {
  const all = shapesFor(c);
  if (!all.length && c.bass) return choices({ ...c, bass: undefined }); // no hand can reach it, and the band has a bass
  const right = all.filter((s) => (c.bass ? s.bass === c.bass.degree && (s.frets[0] != null || s.frets[1] != null) : s.bass === '1' && s.group !== 'inversion'));
  const whole = right.filter((s) => !s.missing.length);
  return whole.length ? whole : right.length ? right : all;
}
export const nameFor = (c: Chord): string => `${c.root} ${c.type.id} ${c.bass?.note ?? ''}`;

/** `loop` is every change in order. The answer has one shape for each name. */
export function shapesForLoop(loop: readonly Chord[], place: Place): Map<string, Shape> {
  const names = [...new Set(loop.map(nameFor))];
  const around = AROUND[place];
  const dislike = (s: Shape, slash: boolean) => {
    const at = handAt(s);
    const top = Math.max(...s.frets.map(Number));
    return Math.abs(at - around) * 0.6 + (at < around - 1 ? 2 : 0) + (slash ? 0 : oddness(s)) + (s.group === 'D' ? 1.5 : 0) + Math.max(0, top - 12) * 4;
  };
  const keep = names.length > 7 ? 3 : 5;
  const each = names.map((name) => {
    const c = loop.find((other) => nameFor(other) === name)!;
    return choices(c).map((shape) => ({ shape, at: handAt(shape), dislike: dislike(shape, !!c.bass) })).sort((a, b) => a.dislike - b.dislike).slice(0, keep);
  });
  // the moves of the loop, the last chord back to the first included
  const order = loop.map((c) => names.indexOf(nameFor(c)));
  const moves = order.map((from, i) => [from, order[(i + 1) % order.length]]).filter(([a, b]) => a !== b);

  let best = each.map(() => 0);
  let least = Infinity;
  const picked: number[] = [];
  const search = (i: number, sum: number) => {
    if (sum >= least) return;
    if (i === each.length) {
      [best, least] = [[...picked], sum];
      return;
    }
    each[i].forEach((choice, n) => {
      picked[i] = n;
      let more = choice.dislike;
      for (const [a, b] of moves) if (Math.max(a, b) === i) more += move(each[a][picked[a]].at, each[b][picked[b]].at);
      search(i + 1, sum + more);
    });
  };
  search(0, 0);
  return new Map(names.map((name, i) => [name, each[i][best[i]].shape]));
}
