/**
 * Scales and arpeggios as patterns on the neck, counted from a root on one of
 * the three lowest strings.
 *
 * A hand covers five frets without moving. Neighboring strings are five
 * semitones apart, or four from G to B, so five frets hold every note from the
 * lowest to the highest string without a gap. That gives two patterns for each
 * root: one that ends at the root's fret and one that starts there.
 */
import { OPEN_STRINGS } from '../theory';
import { semitonesOf, type Degree } from './notes';

/** The string that has the root: low E, A or D. */
export type RootString = 0 | 1 | 2;
export const ROOT_STRINGS: readonly RootString[] = [0, 1, 2];
/** The frets on the nut's side of the root, or on the other side. The root's own fret belongs to both. */
export type Side = 'lower' | 'higher';
export const SIDES: readonly Side[] = ['lower', 'higher'];
/** How many frets a pattern reaches from the root. */
export const REACH = 4;

export interface Spot {
  string: number;
  /** Frets above the root's fret. Negative toward the nut. */
  away: number;
  degree: Degree;
  /** Semitones above the root. Negative for a note below it. */
  above: number;
}

/** Every note of a formula within some frets of the root, low strings first. */
export function spotsAround(formula: readonly Degree[], root: RootString, from: number, to: number): Spot[] {
  const degrees = new Map(formula.map((d) => [semitonesOf(d) % 12, d]));
  return OPEN_STRINGS.flatMap((open, string) =>
    Array.from({ length: to - from + 1 }, (_, i) => from + i).flatMap((away) => {
      const above = open - OPEN_STRINGS[root] + away;
      const degree = degrees.get(((above % 12) + 12) % 12);
      return degree ? [{ string, away, degree, above }] : [];
    }),
  );
}

/**
 * One pattern. From the root, it leaves out what sounds lower than the root,
 * the way an arpeggio is practiced.
 */
export function patternOf(formula: readonly Degree[], root: RootString, side: Side, fromRoot = false): Spot[] {
  const inReach = spotsAround(formula, root, side === 'lower' ? -REACH : 0, side === 'lower' ? 0 : REACH);
  return inReach.filter(
    (a) =>
      (!fromRoot || a.above >= 0) &&
      // the G and B strings share one note in every five frets: it stays where it is at the root's fret
      !inReach.some((b) => b !== a && b.above === a.above && b.away === 0),
  );
}

/**
 * The notes in the order they are played: from the lowest root up and back.
 * With both sides, up on the higher frets and down on the lower ones.
 */
export function routeOf(formula: readonly Degree[], root: RootString, side: Side | 'both', fromRoot = false): { spot: Spot; side: Side }[] {
  const along = (way: Side) =>
    patternOf(formula, root, way, fromRoot)
      .sort((a, b) => a.above - b.above)
      .map((spot) => ({ spot, side: way }));
  const roots = (list: { spot: Spot }[]) => list.filter((n) => n.spot.degree === '1').map((n) => n.spot.above);
  const up = along(side === 'both' ? 'higher' : side);
  const down = along(side === 'both' ? 'lower' : side);
  const start = Math.max(roots(up)[0], roots(down)[0]);
  // both sides meet at the highest root that they share
  const top = side === 'both' ? Math.max(...roots(up).filter((r) => roots(down).includes(r))) : Infinity;
  const within = up.filter((n) => n.spot.above >= start && n.spot.above <= top);
  const turn = within[within.length - 1].spot.above;
  return [...within, ...down.filter((n) => n.spot.above >= start && n.spot.above < turn).reverse()];
}
