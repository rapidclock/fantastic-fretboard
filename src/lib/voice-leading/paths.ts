/**
 * Voice leading: a progression on three or four neighboring strings, each chord
 * in the inversion whose notes are nearest to those of the chord before it.
 * Every string keeps one voice. Of all ways through the chords, the one with the
 * least movement is taken, and the way back to the first chord counts too.
 */
import type { Progression } from '../../data/progressions';
import type { Chord } from '../harmony/chords';
import { noteAt, pitchOf, semitonesOf, type Degree, type NoteName } from '../harmony/notes';
import { fingersOf, isReachable } from '../harmony/shapes';
import { wholeIn } from '../progressions/keys';
import type { Numeral } from '../progressions/roman';
import { spansOf } from '../progressions/strip';
import { LAST_FRET, midiAt, OPEN_STRINGS } from '../theory';

export interface Strings {
  /** The lowest of them: 0 is low E. */
  low: number;
  count: 3 | 4;
}
/** Every set of strings, the highest first. */
export const SETS: readonly Strings[] = [...[3, 2, 1, 0].map((low) => ({ low, count: 3 as const })), ...[2, 1, 0].map((low) => ({ low, count: 4 as const }))];
export const isSameSet = (a: Strings, b: Strings): boolean => a.low === b.low && a.count === b.count;

/** One way to hold a chord: a fret and a note for each string, from the lowest one up. */
export interface Grip {
  low: number;
  frets: readonly number[];
  tones: readonly { degree: Degree; note: NoteName }[];
}
export const midiOf = ({ low, frets }: Grip): number[] => frets.map((fret, i) => midiAt(low + i, fret));

/** A chord of the loop, with the cells of the page's strip that it takes. */
export interface Change {
  numeral: Numeral;
  spans: number[];
}
/** The chords one after the other. A loop that ends on the chord it begins with doesn't change there: those cells are in `end`. */
export function changesIn(progression: Progression): { changes: Change[]; end: number[] } {
  const changes: Change[] = [];
  spansOf(progression).forEach(({ chord }, i) => {
    const before = changes.at(-1);
    if (before?.numeral.text === chord.text) before.spans.push(i);
    else changes.push({ numeral: chord, spans: [i] });
  });
  const isClosed = changes.length > 1 && changes[0].numeral.text === changes.at(-1)!.numeral.text;
  return { changes, end: isClosed ? changes.pop()!.spans : [] };
}

/** A change in a key. A chord such as C/G keeps its bass as the lowest note. */
export interface Stop extends Change {
  chord: Chord;
}
export const stopsIn = (changes: readonly Change[], home: NoteName): Stop[] => changes.map((change) => ({ ...change, chord: wholeIn(home, change.numeral) }));

/* ---------- the ways to hold one chord ---------- */

/** The notes of a chord, with a bass from outside it. */
const notesOf = ({ type: { formula }, bass }: Chord): Degree[] => (bass && !formula.includes(bass.degree) ? [...formula, bass.degree] : [...formula]);

const turnsOf = <T>(list: readonly T[]): T[][] => list.map((_, i) => [...list.slice(i), ...list.slice(0, i)]);
/**
 * Which note each string can have, from the lowest one up. On three strings the
 * notes are as close together as they get, and a chord with four of them goes
 * without its 5. On four, a triad has its lowest note once more at the top, and
 * a seventh chord has the second note from the top an octave lower ("drop 2").
 */
function ordersOf(chord: Chord, count: number): Degree[][] {
  const { type: { formula }, bass } = chord;
  const all = notesOf(chord);
  const notes = all.length > count ? all.filter((degree) => degree !== '5') : all;
  const orders =
    count === 3 ? turnsOf(notes)
    : notes.length === 3 ? turnsOf(notes).map((order) => [...order, order[0]])
    : bass && notes.length > formula.length ? turnsOf(formula).map((order) => [bass.degree, ...order])
    : turnsOf(notes).map(([a, b, c, d]) => [c, a, b, d]);
  return bass ? orders.filter(([lowest]) => lowest === bass.degree) : orders;
}

const mod12 = (n: number) => ((n % 12) + 12) % 12;
/** Whether a hand can hold these frets. When it spreads over five of them, no finger can lie across two strings as well. */
function canHold(frets: readonly number[], low: number): boolean {
  const all = OPEN_STRINGS.map((_, string) => frets[string - low] ?? null);
  const fingers = fingersOf(all);
  if (!fingers || !isReachable({ frets: all, fingers })) return false;
  const pressed = frets.filter((fret) => fret);
  const isWide = Math.max(...pressed) - Math.min(...pressed) > 3;
  return !isWide || new Set(fingers.filter((finger) => finger)).size === pressed.length;
}
const known = new Map<string, boolean>();
function isHeld(frets: readonly number[], low: number): boolean {
  const key = `${low} ${frets.join(' ')}`;
  if (!known.has(key)) known.set(key, canHold(frets, low));
  return known.get(key)!;
}
/** Every way to hold a chord on these strings, from the nut up. */
export function gripsOf(chord: Chord, { low, count }: Strings): Grip[] {
  const { root } = chord;
  return ordersOf(chord, count)
    .flatMap((order) => {
      const heights: number[] = [];
      for (const degree of order) {
        const pitch = pitchOf(root) + semitonesOf(degree);
        const below = heights.at(-1);
        heights.push(below === undefined ? pitch : below + 1 + mod12(pitch - below - 1));
      }
      const base = heights.map((midi, i) => midi - OPEN_STRINGS[low + i]);
      const first = -12 * Math.floor(Math.min(...base) / 12);
      return [first, first + 12]
        .map((up) => base.map((fret) => fret + up))
        .filter((frets) => Math.max(...frets) <= LAST_FRET && isHeld(frets, low))
        .map((frets): Grip => ({ low, frets, tones: order.map((degree) => ({ degree, note: noteAt(root, degree) })) }));
    })
    .sort((a, b) => a.frets[0] - b.frets[0]);
}

/* ---------- the way through all of them ---------- */

/** How many frets the fingers move from one chord to the next, all of them together. */
const travel = (a: Grip, b: Grip): number => a.frets.reduce((sum, fret, i) => sum + Math.abs(fret - b.frets[i]), 0);
/** The same for a whole loop, with the way back to its first chord. */
export const movement = (loop: readonly Grip[]): number => loop.reduce((sum, grip, i) => sum + travel(grip, loop[(i + 1) % loop.length]), 0);
/** Of two ways with as much movement in all, the one without a long move is easier. */
const effort = (a: Grip, b: Grip): number => travel(a, b) + a.frets.reduce((sum, fret, i) => sum + (fret - b.frets[i]) ** 2, 0) / 1000;

interface Way {
  loop: Grip[];
  sum: number;
}
const less = (a: Way, b: Way): Way => (b.sum < a.sum ? b : a);
/** The loop with the least movement from each grip of the first chord. */
function loopsFrom([firsts, ...others]: readonly Grip[][]): Way[] {
  return firsts.map((first) => {
    let ways: Way[] = [{ loop: [first], sum: 0 }];
    const on = (way: Way, to: Grip) => way.sum + effort(way.loop.at(-1)!, to);
    for (const grips of others)
      ways = grips.map((to) => {
        const { loop, sum } = ways.map((way) => ({ loop: way.loop, sum: on(way, to) })).reduce(less);
        return { loop: [...loop, to], sum };
      });
    return ways.map((way) => ({ loop: way.loop, sum: on(way, first) })).reduce(less);
  });
}

/** The fret that a loop is around. */
export function middleOf(loop: readonly Grip[]): number {
  const frets = loop.flatMap((grip) => grip.frets);
  return frets.reduce((a, b) => a + b) / frets.length;
}
/** The loops with voice leading on these strings, one for each place on the neck, from the nut up. None if a chord can't be held there. */
export function loopsOn(stops: readonly Stop[], strings: Strings): Grip[][] {
  const choices = stops.map(({ chord }) => gripsOf(chord, strings));
  if (choices.some((grips) => !grips.length)) return [];
  const all = loopsFrom(choices).sort((a, b) => a.sum - b.sum).map(({ loop }) => loop);
  // one that runs out of neck and goes on where a better one is isn't a place of its own
  const shared = (a: Grip[], b: Grip[]) => a.filter((grip, i) => grip.frets.join() === b[i].frets.join()).length;
  return all
    .filter((loop, i) => !all.slice(0, i).some((better) => shared(loop, better) * 2 >= loop.length))
    .sort((a, b) => middleOf(a) - middleOf(b));
}

export type Place = 'low' | 'middle' | 'high';
/**
 * Three of the loops at most, by where they are on the neck. Those that move the
 * fingers no less than `barred`, the way without voice leading, are left out if
 * there are others.
 */
export function placesOf(stops: readonly Stop[], strings: Strings, barred = barreLoop(stops, strings)): Map<Place, Grip[]> {
  const all = loopsOn(stops, strings);
  const shorter = all.filter((loop) => movement(loop) < movement(barred));
  const loops = shorter.length ? shorter : all;
  while (loops.length > 3) loops.splice(loops.indexOf(loops.reduce((a, b) => (movement(b) >= movement(a) ? b : a))), 1);
  const names: Place[] = loops.length === 3 ? ['low', 'middle', 'high'] : loops.length === 2 ? ['low', 'high'] : ['middle'];
  return new Map(loops.map((loop, i) => [names[i], loop]));
}
/** The place with the least movement, and of several the one in the middle. */
export const easiest = (places: ReadonlyMap<Place, Grip[]>): Place =>
  [...places].reduce((a, b) => {
    const more = movement(b[1]) - movement(a[1]);
    return more < 0 || (!more && b[0] === 'middle') ? b : a;
  })[0];

/**
 * The same chords without voice leading: each has its root on the same string, the
 * way barre chords move along the neck. Where a chord has no such grip, it takes
 * the nearest other one.
 */
export function barreLoop(stops: readonly Stop[], strings: Strings): Grip[] {
  // for each string that can have the root. The order only counts when two ways are as good
  const ways = (strings.count === 3 ? [0, 2, 1] : [3, 2, 1, 0]).map((at) => {
    let odd = 0;
    const choices = stops.map(({ chord }) => {
      const grips = gripsOf(chord, strings);
      const alike = chord.bass ? grips : grips.filter(({ tones }) => tones[at].degree === '1');
      if (!alike.length) odd++;
      return alike.length ? alike : grips;
    });
    return { odd, ...loopsFrom(choices).reduce(less) };
  });
  return ways.reduce((a, b) => ((b.odd - a.odd || b.sum - a.sum) < 0 ? b : a)).loop;
}

/** The half steps between the lowest and the highest note of a loop. */
export function rangeOf(loop: readonly Grip[]): number {
  const heights = loop.flatMap(midiOf);
  return Math.max(...heights) - Math.min(...heights);
}

/** Of the strings that can be played, those nearest to the ones asked for. As many of them, if there are any. */
export function nearest(free: readonly Strings[], low: number, count: number): Strings {
  const asMany = free.filter((set) => set.count === count);
  return (asMany.length ? asMany : free).reduce((a, b) => (Math.abs(b.low - low) < Math.abs(a.low - low) ? b : a));
}
/**
 * The strings to open with: three for triads and four when a chord has four notes.
 * They are the ones with the least movement, because some have too little neck for
 * the best way, and the highest of those.
 */
export function stringsFor(stops: readonly Stop[]): Strings {
  const count = Math.max(...stops.map(({ chord }) => notesOf(chord).length));
  const least = (set: Strings) => Math.min(...loopsOn(stops, set).map(movement)); // without any loop that is Infinity
  return SETS.filter((set) => set.count === count).reduce((a, b) => (least(b) < least(a) ? b : a));
}
