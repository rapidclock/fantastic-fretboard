/** The distance between two spots of the neck, and what it is called. */
import type { Spot } from './hear';
import { distance, interval, noteOr, soundsLike, TRITONE, TWELVE, upFrom, type Interval } from '../harmony/intervals';
import { noteAt, type Degree, type NoteName } from '../harmony/notes';
import { midiAt } from '../theory';

export const distanceUp = (from: Spot, to: Spot): number => midiAt(...to) - midiAt(...from);

/**
 * The interval from one spot to another, whichever is lower. `as` is the name
 * that each note has in it: from B, the tritone of A is a D♯, a major 3rd. So
 * the tritone takes whichever of its two names gives the plainer interval.
 */
export function measure(key: NoteName | null, rootPitch: number, one: Spot, two: Spot) {
  const step = (s: Spot) => (midiAt(...s) - rootPitch + 120) % 12;
  const names = (s: Spot): readonly Degree[] => TWELVE[step(s)];
  const say = (s: Spot) => names(s).map((d) => (key ? noteOr(key, d) : d)).filter(Boolean).join(' or ');
  const [low, high] = distanceUp(one, two) >= 0 ? [one, two] : [two, one];
  const up = distanceUp(low, high);
  const as = new Map<Spot, string>([[one, say(one)], [two, say(two)]]);
  let simple: Interval | null = null;
  if (up % 12 === 0) simple = interval(1, 0);
  else if (!(up % 12 === TRITONE && [low, high].some((s) => step(s) === TRITONE))) {
    const ways = names(low).flatMap((a) => names(high).map((b) => ({ a, b, n: upFrom(a, b) }))).filter(({ a, b, n }) => n && (!key || (noteOr(key, a) && noteOr(key, b))));
    const best = ways.find(({ n }) => !soundsLike(n!)) ?? ways[0];
    simple = best.n;
    for (const [s, d] of [[low, best.a], [high, best.b]] as const) as.set(s, key ? noteAt(key, d) : d);
  }
  return { up, simple, as, say, ...distance(simple, Math.floor(up / 12)) };
}
