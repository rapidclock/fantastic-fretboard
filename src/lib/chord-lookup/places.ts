/**
 * Where each note of a chord is heard when its intervals are played. In one
 * shape every note has one place and all of them are counted from one root, so
 * two intervals from the same note start at the same pitch. A note that the
 * shape doesn't have there goes to a place nearby.
 */
import { SHAPE_FRETS, type Frets } from '../harmony/shapes';
import { spotsOf, type Pair, type Spot } from '../intervals/hear';
import { midiAt, OPEN_STRINGS } from '../theory';

/** How many frets a note may be from the root. */
const NEAR = 6;
/** A few 13th chords over a bass from outside need more frets than the neck on the page has at first. */
const LAST = 19;

const played = (frets: Frets, [string, fret]: Spot): boolean => frets[string] === fret;
const least = <T>(all: readonly T[], costs: (one: T) => number): T => all.reduce((best, one) => (costs(one) < costs(best) ? one : best));

/**
 * The place of a pitch: in the shape if it is played there, or else as few
 * frets from another note as it gets. It has a string of its own if there is
 * one near, because two notes on the same string can't ring together.
 */
export function placeNear(midi: number, [string, fret]: Spot, frets: Frets, taken: readonly number[] = []): Spot {
  return least(spotsOf(midi, LAST), (spot) => {
    const [s, f] = spot;
    if (played(frets, spot)) return -1;
    return Math.abs(f - fret) + (s === string ? 4 : taken.includes(s) ? 2 : 0) + (f > SHAPE_FRETS ? 100 : f / 50);
  });
}

/** The same two pitches for the ear. If they are on one string, one of them is played on another, so that both ring. The one that `stays` only moves if the other can't. */
export function soundOf(pair: Pair, stays: 0 | 1): Pair {
  const [low, high] = pair;
  if (low[0] !== high[0]) return pair;
  const others = (spot: Spot) => spotsOf(midiAt(...spot), LAST).filter(([string]) => string !== spot[0]);
  const near = (spots: Spot[], fret: number) => (spots.length ? least(spots, ([, f]) => Math.abs(f - fret)) : undefined);
  const [first, second] = [near(others(low), high[1]), near(others(high), low[1])];
  if (second && (!stays || !first)) return [low, second];
  return first ? [first, high] : pair;
}

/**
 * A place for every note, from how many half steps each is above the root, or
 * below it. The root comes first. It is one that the shape plays, unless a note
 * would then be off the neck or far away. If there are several, it is the one
 * that finds the most notes in the shape, or else the lowest.
 */
export function placesOf(steps: readonly number[], root: number, frets: Frets): Spot[] {
  const pressed = frets.filter((f): f is number => !!f);
  const middle = pressed.length ? (Math.min(...pressed) + Math.max(...pressed)) / 2 : 0;
  const inShape = (midi: number) => spotsOf(midi, LAST).find((spot) => played(frets, spot));

  let best: { grade: number[]; places: Spot[] } | undefined;
  for (let low = OPEN_STRINGS[0] + ((root - OPEN_STRINGS[0]) % 12 + 12) % 12; low <= midiAt(5, SHAPE_FRETS); low += 12) {
    if (steps.some((step) => !spotsOf(low + step, LAST).length)) continue;
    const known = steps.map((step) => inShape(low + step));
    const taken = known.flatMap((spot) => (spot ? [spot[0]] : []));
    const start = known[0] ?? least(spotsOf(low, LAST), ([s, f]) => Math.abs(f - middle) + (taken.includes(s) ? 2 : 0) + (f > SHAPE_FRETS ? 100 : f / 50));
    const places = steps.map((step, i) => {
      if (!i) return start;
      const spot = known[i] ?? placeNear(low + step, start, frets, taken);
      if (!known[i]) taken.push(spot[0]);
      return spot;
    });
    // from a root in the shape only hollow notes can be far away, from a hollow root every note can
    const far = places.map((spot, i) => (known[i] && known[0] ? 0 : Math.abs(spot[1] - start[1])));
    const count = (which: (i: number) => boolean) => steps.filter((_, i) => which(i)).length;
    const grade = [
      count((i) => places[i][1] > SHAPE_FRETS),
      count((i) => far[i] > NEAR),
      known[0] ? 0 : 1,
      count((i) => !known[i]),
      known[0] ? low : 0,
      far.reduce((a, b) => a + b),
    ];
    if (!best || compare(grade, best.grade) < 0) best = { grade, places };
  }
  return best!.places;
}
/** By the first number that differs. */
function compare(a: readonly number[], b: readonly number[]): number {
  const i = a.findIndex((x, at) => x !== b[at]);
  return i < 0 ? 0 : a[i] - b[i];
}
