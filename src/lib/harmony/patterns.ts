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
 * A scale turns around on the highest root, because it sounds like itself only
 * from root to root. An arpeggio goes on to the highest note of its shape, the
 * way guitarists practice one. With both sides, up on the higher frets and down
 * on the lower ones.
 */
export function routeOf(formula: readonly Degree[], root: RootString, side: Side | 'both', arpeggio = false): { spot: Spot; side: Side }[] {
  const along = (way: Side) =>
    patternOf(formula, root, way, arpeggio)
      .sort((a, b) => a.above - b.above)
      .map((spot) => ({ spot, side: way }));
  const up = along(side === 'both' ? 'higher' : side);
  const lower = along(side === 'both' ? 'lower' : side);
  // what the lower frets don't reach stays on the higher ones on the way back too
  const down = [...lower, ...up.filter((n) => n.spot.above > lower[lower.length - 1].spot.above)];
  // two sides start and meet at a root that they share
  const roots = up.filter((a) => a.spot.degree === '1' && lower.some((b) => b.spot.above === a.spot.above)).map((n) => n.spot.above);
  const start = roots[0];
  const top = arpeggio ? up[up.length - 1].spot.above : roots[roots.length - 1];
  return [...up.filter((n) => n.spot.above >= start && n.spot.above <= top), ...down.filter((n) => n.spot.above >= start && n.spot.above < top).reverse()];
}
