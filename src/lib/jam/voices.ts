/**
 * One shape for each chord of a loop, picked together so that the hand moves as
 * little as possible. Chord Progressions picks its shapes the same way, for the
 * few chords of a progression (lib/progressions/voicings.ts). A jam can have
 * many more, so here only the best beginnings are followed up.
 */
import type { Chord } from '../harmony/chords';
import { shapesFor, type Shape } from '../harmony/shapes';
import { AROUND, handAt, move, oddness, type Position } from '../progressions/voicings';

/** With the right note in the bass and all the others, if there are such shapes. */
function choices(c: Chord): Shape[] {
  const all = shapesFor(c);
  if (!all.length && c.bass) return choices({ ...c, bass: undefined }); // no hand can reach it, and the band has a bass
  const right = all.filter((s) => (c.bass ? s.bass === c.bass.degree && (s.frets[0] != null || s.frets[1] != null) : s.bass === '1' && s.group !== 'inversion'));
  const whole = right.filter((s) => !s.missing.length);
  return whole.length ? whole : right.length ? right : all;
}
export const nameFor = (c: Chord): string => `${c.root} ${c.type.id} ${c.bass?.note ?? ''}`;

/** So many shapes of each chord, and so many ways to begin. For up to 12 chords that always found the best answer. */
const KEEP = 5;
const WAYS = 250;

/** `loop` is every change in order. The answer has one shape for each name. */
export function shapesForLoop(loop: readonly Chord[], place: Position): Map<string, Shape> {
  const chords = new Map(loop.map((c) => [nameFor(c), c]));
  const names = [...chords.keys()];
  const around = AROUND[place];
  const dislike = (s: Shape, slash: boolean) => {
    const at = handAt(s);
    const top = Math.max(...s.frets.map(Number));
    return Math.abs(at - around) * 0.6 + (at < around - 1 ? 2 : 0) + (slash ? 0 : oddness(s)) + (s.group === 'D' ? 1.5 : 0) + Math.max(0, top - 12) * 4;
  };
  const each = [...chords.values()].map((c) => choices(c).map((shape) => ({ shape, at: handAt(shape), dislike: dislike(shape, !!c.bass) })).sort((a, b) => a.dislike - b.dislike).slice(0, KEEP));

  // the changes between a chord and those before it, the last one back to the first included
  const order = loop.map((c) => names.indexOf(nameFor(c)));
  const changes: number[][] = names.map(() => []);
  order.forEach((from, i) => {
    const to = order[(i + 1) % order.length];
    if (from !== to) changes[Math.max(from, to)].push(Math.min(from, to));
  });
  let ways: { picked: readonly number[]; sum: number }[] = [{ picked: [], sum: 0 }];
  each.forEach((shapes, i) => {
    const next = ways.flatMap(({ picked, sum }) =>
      shapes.map(({ at, dislike }, n) => ({ picked, n, sum: changes[i].reduce((all, j) => all + move(at, each[j][picked[j]].at), sum + dislike) })));
    ways = next.sort((a, b) => a.sum - b.sum).slice(0, WAYS).map(({ picked, n, sum }) => ({ picked: [...picked, n], sum }));
  });
  return new Map(names.map((name, i) => [name, each[i][ways[0].picked[i]].shape]));
}
