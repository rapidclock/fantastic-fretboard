/**
 * The shapes of the intervals on the neck. A shape is a root and another note
 * within an octave of it, higher or lower: how many strings away, and how many
 * frets up or back. It looks the same wherever the root is, except where it
 * crosses between the G and the B string. Those two are tuned a half step closer
 * than the others, so a higher note sits one fret higher there and a lower one
 * one fret lower, and that is a shape of its own.
 *
 * A number always counts up from the root. So a lower note has the number of the
 * same note above the root: a 4th down from A there is an E, and that is its 5.
 */
import { ofDegree, tintAt, TRITONE, TWELVE } from '../harmony/intervals';
import type { Pair, Spot } from '../intervals/hear';
import type { Mark } from '../neck';
import { OPEN_STRINGS, STRING_NAMES } from '../theory';
import type { Syllabus } from './engine';

export type ShapeId = string;
export interface Shape {
  id: ShapeId;
  /** Half steps from the root up to its number, 1 to 12. */
  semis: number;
  /** The note is lower than the root. */
  lower: boolean;
  /** Strings from the root to the note. Below zero is toward the low E string. */
  over: number;
  /** Frets from the root to the note. Below zero is toward the nut. */
  frets: number;
  /** It crosses between the G and the B string. */
  crosses: boolean;
  /** The strings its root can be on. */
  from: number[];
}

/** How many frets the hand reaches from the root, toward the nut and away from it. */
export const BACK = 3;
export const UP = 4;
const crosses = (from: number, over: number) => Math.min(from, from + over) <= 3 && Math.max(from, from + over) >= 4;
/** Half steps from the root to the note itself: below zero for a lower one. */
export const awayOf = ({ semis, lower }: Pick<Shape, 'semis' | 'lower'>): number => (!lower ? semis : semis === 12 ? -12 : semis - 12);

export const SHAPES: ReadonlyMap<ShapeId, Shape> = (() => {
  const all = new Map<ShapeId, Shape>();
  for (const lower of [false, true])
    for (const over of lower ? [0, -1, -2] : [0, 1, 2])
      for (let from = Math.max(0, -over); from < 6 && from + over < 6; from++)
        for (let semis = 1; semis <= 12; semis++) {
          const frets = OPEN_STRINGS[from] + awayOf({ semis, lower }) - OPEN_STRINGS[from + over];
          if (frets < -BACK || frets > UP) continue;
          const across = crosses(from, over);
          const id = `${semis}/${over}${across ? 'b' : ''}`;
          const known = all.get(id);
          if (known) known.from.push(from);
          else all.set(id, { id, semis, lower, over, frets, crosses: across, from: [from] });
        }
  return all;
})();

/**
 * The order to meet them in. All the higher notes come before the lower ones. In
 * each half, what looks the same on all other strings comes before the shapes
 * that cross between G and B.
 */
export const SHAPE_STEPS: readonly { name: string; ids: readonly ShapeId[]; lower?: boolean }[] = [
  { name: '5th, octave and 4th', ids: ['7/1', '12/2', '5/1'] },
  { name: '3rds and 7ths', ids: ['4/1', '3/1', '10/2', '11/2'] },
  { name: '2nds and 3rds along one string', ids: ['2/0', '1/0', '3/0', '4/0'] },
  { name: 'Tritone and 6ths', ids: ['6/1', '9/2', '8/2', '9/1', '8/1'] },
  { name: '2nd and 5th, three frets back', ids: ['2/1', '7/2'] },
  { name: 'G to B: 5th, octave, 4th and 3rds', ids: ['7/1b', '12/2b', '5/1b', '4/1b', '3/1b'] },
  { name: 'G to B: 7ths, tritone and 6ths', ids: ['10/2b', '11/2b', '6/1b', '9/2b', '8/2b', '8/1b'] },
  { name: 'G to B: 2nds, 5th and tritone', ids: ['2/1b', '7/2b', '1/1b', '6/2b'] },
  { lower: true, name: 'The 5, 8 and 4', ids: ['7/-1', '12/-2', '5/-1'] },
  { lower: true, name: 'The ♭7, 7 and 6 along one string', ids: ['10/0', '11/0', '9/0'] },
  { lower: true, name: 'The 3 and ♭3', ids: ['4/-2', '3/-2', '4/-1'] },
  { lower: true, name: 'The 6, ♭6, ♭7 and 7', ids: ['9/-1', '8/-1', '10/-1', '11/-1'] },
  { lower: true, name: 'The 2, ♭2, ♯4/♭5 and 4', ids: ['2/-2', '1/-2', '6/-1', '5/-2', '6/-2'] },
  { lower: true, name: 'B to G: the 5, 8, 4, 3 and ♭3', ids: ['7/-1b', '12/-2b', '5/-1b', '4/-2b', '3/-2b'] },
  { lower: true, name: 'B to G: the 6, ♭6, ♭7, 7 and ♯4/♭5', ids: ['9/-1b', '8/-1b', '10/-1b', '11/-1b', '6/-1b'] },
  { lower: true, name: 'B to G: the 2, ♭2, 4, ♯4/♭5 and 5', ids: ['2/-2b', '1/-2b', '5/-2b', '6/-2b', '7/-2b'] },
];
export const SHAPE_ORDER: readonly ShapeId[] = SHAPE_STEPS.flatMap(({ ids }) => ids);
/** The same interval in two shapes isn't asked twice in a row. */
export const INTERVALS: Syllabus = { order: SHAPE_ORDER, group: (id) => id.split('/')[0] };

/* ---------- names ---------- */
/** "♭3", "♯4/♭5", "8". */
export const degreeOf = (semis: number): string => (semis === 12 ? '8' : TWELVE[semis].join('/'));
/** "minor 3rd", "tritone", "octave". */
export const nameOf = (semis: number): string => (semis === 12 ? 'octave' : semis === TRITONE ? 'tritone' : ofDegree(TWELVE[semis][0]).name);
export const shortName = (semis: number): string => nameOf(semis).replace('major', 'maj').replace('minor', 'min');
export const tintFor = (semis: number): string => (semis === TRITONE ? 'half' : semis === 12 ? 'i1' : tintAt(TWELVE[semis][0]));
export const capital = (text: string): string => text[0].toUpperCase() + text.slice(1);

const COUNT = ['', 'one fret', 'two frets', 'three frets', 'four frets'];
const along = (frets: number) => (frets ? `${COUNT[Math.abs(frets)]} ${frets > 0 ? 'up' : 'back'}` : 'same fret');

/** Where its note is, in the words that stand after the interval: "on the | next higher string". */
export function whereWords({ over, lower, crosses, from }: Shape): { before: string; strings: string } {
  if (!over) return { before: 'on the', strings: 'same string' };
  const way = lower ? 'lower' : 'higher';
  if (Math.abs(over) === 1) return crosses ? { before: 'from the', strings: lower ? 'B to the G string' : 'G to the B string' } : { before: 'on the', strings: `next ${way} string` };
  return crosses ? { before: 'from the', strings: `${from.map((s) => STRING_NAMES[s]).join(' or ')} string` } : { before: '', strings: `two strings ${way}` };
}
/** "minor 3rd on the next higher string", "the 5 on the next lower string". */
export function titleOf(shape: Shape): string {
  const { semis, over, lower, crosses, frets } = shape;
  const { before, strings } = whereWords(shape);
  const two = Math.abs(over) === 2;
  // without the comma, "the 2 two strings lower" could be a count
  const what = lower ? `the ${degreeOf(semis)}${two ? ',' : ''}` : nameOf(semis);
  const far = crosses && two ? `two strings ${lower ? 'lower' : 'higher'}` : '';
  return [what, far, before, strings].filter(Boolean).join(' ') + (lower && !over ? `, ${along(frets)}` : '');
}
/** "Perfect 5th, two frets up." A lower note isn't a 5th away from the root when it is its 5, so there it has no name, only the number. */
export function shapeLine({ semis, over, lower, frets, crosses }: Shape): string {
  const far = Math.abs(over) === 2 && crosses; // its title says which strings its root is on, and not where the note is
  const what = !lower ? `${capital(nameOf(semis))}${far ? ', two strings higher' : ''}` : far ? 'Two strings lower' : 'Lower than the root';
  return `${what}, ${along(frets)}.`;
}
/** "Next higher string, two frets up." */
export function moveLine({ over, lower, frets, crosses }: Shape): string {
  const way = lower ? 'lower' : 'higher';
  return `${['Same string', crosses ? (lower ? 'B to G' : 'G to B') : `Next ${way} string`, `Two strings ${way}`][Math.abs(over)]}, ${along(frets)}.`;
}
const HOOKS: Record<ShapeId, string> = {
  '7/1': 'Root and 5 together are a power chord.',
  '12/2': 'The same note, an octave higher.',
  '5/1': 'These strings are tuned in 4ths.',
  '4/1': 'One fret below the 4.',
  '3/1': 'One fret below the 3.',
  '10/2': 'Two frets below the octave.',
  '11/2': 'One fret below the octave.',
  '6/1': 'Right between the 4 and the 5.',
  '9/2': 'One fret below the ♭7.',
  '8/2': 'Two frets below the ♭7.',
  '9/1': 'Two frets above the 5.',
  '8/1': 'One fret above the 5.',
  '2/1': 'One fret below the ♭3.',
  '7/2': 'One fret below the ♭6.',
  '7/-1': 'A power chord with the 5 at the bottom.',
  '12/-2': 'The same note, an octave lower.',
  '5/-1': 'From the 4 up to the root is the power chord shape.',
  '9/0': 'In a major key, this is the root of the relative minor.',
  '4/-2': 'With the 5 on the string between them, a major chord.',
  '3/-2': 'With the 5 on the string between them, a minor chord.',
  '4/-1': 'One fret below the 4.',
  '9/-1': 'Two frets above the 5.',
  '8/-1': 'One fret above the 5.',
  '10/-1': 'One fret above the 6.',
  '11/-1': 'One fret above the ♭7.',
  '2/-2': 'Two frets above the 8.',
  '1/-2': 'One fret above the 8.',
  '6/-1': 'Right between the 4 and the 5.',
  '5/-2': 'One fret above the 3.',
  '6/-2': 'One fret above the 4.',
};
/** One thing that helps to remember it. */
export function hook({ id, over, lower, crosses }: Shape): string {
  if (crosses) return `One fret ${lower ? 'lower' : 'higher'} than on the other strings.`;
  return HOOKS[id] ?? (over ? '' : 'On one string, every fret is a half step.');
}
/** Why a shape that crosses between G and B is a fret off, for when it is new. It has two lines on a small phone, and there is no room for more. */
export const whyLine = ({ lower }: Shape): string => `G and B are tuned one fret closer than the other strings, so everything moves ${lower ? 'back' : 'up'} one fret.`;

/* ---------- places on the neck ---------- */
/** The root and the note, with the root on this spot. */
export const placeAt = ({ over, frets }: Shape, root: Spot): Pair => [root, [root[0] + over, root[1] + frets]];
/** The frets its root can be on. From fret 12 up, everything repeats. */
export function rootFrets({ frets }: Shape): number[] {
  return Array.from({ length: 12 }, (_, f) => f).filter((f) => f + frets >= 0 && f + frets <= 11);
}
const divisor = (a: number, b: number): number => (b ? divisor(b, a % b) : a);
/**
 * A new place each time that a shape is asked for. Its strings and its frets
 * take turns, so that it gets everywhere. Naming and finding can take turns too,
 * and then each of them gets everywhere before a place comes again.
 */
export function placeFor(shape: Shape, asked: number, before?: Spot): Pair {
  const { id, from } = shape;
  const frets = rootFrets(shape);
  const string = from[((asked >> 1) + (asked % 2) * (from.length >> 1)) % from.length];
  // five frets further each time, or seven where five would only ever reach two of them
  const step = frets.length % 5 ? 5 : 7;
  // after so many questions the strings would meet the same frets again, so from there on it is one fret more
  const round = (2 * from.length * frets.length) / divisor(2 * from.length, frets.length);
  const start = SHAPE_ORDER.indexOf(id) * 17; // another fret than the shape that was new before it
  const at = start + asked * step + Math.floor(asked / round);
  const fret = frets[at % frets.length];
  return placeAt(shape, [string, fret === before?.[1] ? frets[(at + 1) % frets.length] : fret]);
}
const nearest = (list: readonly number[], to: number): number => list.reduce((a, b) => (Math.abs(b - to) < Math.abs(a - to) ? b : a));
/** Where a press moves it: the root goes as close to there as it can. */
export const placeNear = (shape: Shape, [string, fret]: Spot): Pair => placeAt(shape, [nearest(shape.from, string), nearest(rootFrets(shape), fret)]);
/** The three places that an introduction shows one after the other, none of them with an open string. */
export function tour(shape: Shape): Pair[] {
  const frets = rootFrets(shape).filter((f) => f && f + shape.frets);
  const roots: Spot[] = [];
  for (const want of [5, 8, 3]) {
    const string = shape.from[roots.length % shape.from.length];
    roots.push([string, nearest(frets.filter((f) => !roots.some(([s, taken]) => s === string && taken === f)), want)]);
  }
  return roots.map((root) => placeAt(shape, root));
}

/* ---------- drawing ---------- */
export const rootMark = ([string, fret]: Spot): Mark => ({ string, fret, kind: 'interval', tint: 'i1', label: '1' });
export const labelFor = (semis: number): Mark['label'] => (semis === TRITONE ? (TWELVE[TRITONE] as [string, string]) : degreeOf(semis));
export const noteMark = (semis: number, [string, fret]: Spot): Mark => ({ string, fret, kind: 'interval', tint: tintFor(semis), label: labelFor(semis) });
