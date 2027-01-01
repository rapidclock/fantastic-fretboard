/**
 * The inversions of a chord: which of its notes is the lowest, and where each
 * can be held. Triads have their notes as close as they get, on three strings
 * next to each other. Chords with four notes have the second note from the top
 * an octave lower, on four. Bigger chords don't fit on neighboring strings in
 * every order, so they take the best shape of the chart for each lowest note.
 * A bass from outside the chord goes below the inversions.
 */
import { degreeOf, over, type Chord, type ChordType } from '../harmony/chords';
import { pitchOf, semitonesOf, type Degree } from '../harmony/notes';
import { isReachable, SHAPE_FRETS, shapesFor, type Frets, type Shape } from '../harmony/shapes';
import { fingering } from '../harmony/slash';
import { OPEN_STRINGS } from '../theory';

/** One way to hold an inversion. */
export interface Stop extends Shape {
  /** Its inversion, by its place in the list of them. */
  row: number;
  /** The string of the lowest note: 0 is low E. */
  column: number;
  /** 0 where it comes first on the neck, 1 for the same an octave up. */
  place: number;
}
export interface Row {
  /** The chord over this inversion's lowest note, or over the bass from outside. */
  chord: Chord;
  /** The lowest note of the chord itself. */
  degree: Degree;
  /** "1st inversion". */
  name: string;
  /** The same with a bass from outside: "1st inversion over D". */
  title: string;
  /** "1st", to go where there is little room. */
  short: string;
  /** One for each string that can have the lowest note, from low to high on the neck. Empty where no hand can hold it. */
  cells: Stop[][];
}
export interface Grid {
  /** The chord itself, with its bass only if that comes from outside. */
  chord: Chord;
  rows: Row[];
  /** How many strings next to each other an inversion takes, or 0 for a chord that is too big for that. */
  size: number;
  /** The bass isn't part of the chord. */
  isOutside: boolean;
  /** Every inversion lies on the same strings, so that they follow each other up the neck. */
  isLadder: boolean;
}

const NAMES = ['Root position', '1st inversion', '2nd inversion', '3rd inversion'];
const SHORT = ['root', '1st', '2nd', '3rd'];
/** What a chord is called with this note of its formula as the lowest. */
export function turnOf({ formula }: ChordType, degree: Degree): Pick<Row, 'name' | 'short'> {
  if (semitonesOf(degree) > 11) return { name: `${degree} in the bass`, short: '' };
  const turn = formula.indexOf(degree);
  return formula.length === 2 && turn ? { name: 'Inverted', short: 'inverted' } : { name: NAMES[turn], short: SHORT[turn] };
}

const mod = (n: number, m: number) => ((n % m) + m) % m;
export const isOutside = (c: Chord): boolean => !!c.bass && !degreeOf(c, pitchOf(c.bass.note));
const sizeOf = ({ formula }: ChordType): number => (formula.length < 5 && formula.every((d) => semitonesOf(d) < 12) ? formula.length : 0);
/** Which note of the formula each string plays, from the lowest up. */
const orderOf = (size: number, turn: number): number[] => (size === 4 ? [0, 2, 3, 1] : [0, 1, 2].slice(0, size)).map((i) => (i + turn) % size);

/** One inversion on the strings from `low` up, from its lowest place on the neck to the last fret. */
function stacked({ root, type }: Chord, turn: number, low: number): Frets[] {
  const base: number[] = [];
  let before = -Infinity;
  for (const at of orderOf(type.formula.length, turn)) {
    const pitch = pitchOf(root) + semitonesOf(type.formula[at]);
    const midi = base.length ? before + 1 + mod(pitch - before - 1, 12) : pitch;
    base.push(midi - OPEN_STRINGS[low + base.length]);
    before = midi;
  }
  const places: Frets[] = [];
  for (let up = -12 * Math.floor(Math.min(...base) / 12); Math.max(...base) + up <= SHAPE_FRETS; up += 12)
    places.push(OPEN_STRINGS.map((_, s) => (base[s - low] === undefined ? null : base[s - low] + up)));
  return places;
}

type Way = Pick<Shape, 'frets' | 'fingers'> & Partial<Shape>;
function held(frets: Frets): Way[] {
  const found = fingering(frets);
  return found && found.cost < Infinity && isReachable({ frets, fingers: found.fingers }) ? [{ frets, fingers: found.fingers }] : [];
}
/** An inversion over a bass from outside the chord, one or two strings below it. The easiest one to hold, and low on the neck. */
function withBass(c: Chord, turn: number, string: number): Way[] {
  const size = c.type.formula.length;
  let best: Way[] = [];
  let least = Infinity;
  for (const low of [string + 1, string + 2]) {
    if (low + size > 6) continue;
    for (const above of stacked(c, turn, low))
      for (let fret = mod(pitchOf(c.bass!.note) - OPEN_STRINGS[string], 12); fret <= SHAPE_FRETS; fret += 12) {
        if (OPEN_STRINGS[string] + fret >= OPEN_STRINGS[low] + above[low]!) continue;
        const frets = above.map((f, s) => (s === string ? fret : f));
        const pressed = frets.filter((f): f is number => !!f);
        const lowest = pressed.length ? Math.min(...pressed) : 0;
        if (Math.max(...pressed) - lowest > 3) continue;
        // an open bass leaves the hand free for the notes above it
        const found = fingering(fret ? frets : above);
        if (!found) continue;
        const cost = found.cost + (low - string === 2 ? 0.6 : 0) + 0.06 * lowest;
        if (cost < least) [best, least] = [[{ frets, fingers: found.fingers.map((g, s) => (s === string && !fret ? 0 : g)) }], cost];
      }
  }
  return best;
}
/** The best shape of the chart with its lowest note on this string. */
const fromChart = (c: Chord, string: number): Way[] => shapesFor(c).filter((s) => s.group !== 'inversion' && s.frets.findIndex((f) => f != null) === string).slice(0, 1);

interface Plan extends Omit<Row, 'cells'> {
  /** The ways to hold it with the lowest note on this string. */
  ways(string: number): Way[];
}
const cache = new Map<string, Grid>();
export function gridOf(c: Chord): Grid {
  const { bass, ...own } = c;
  const outside = isOutside(c) ? bass : undefined;
  const key = `${c.root} ${c.type.id} ${outside?.note ?? ''}`;
  const known = cache.get(key);
  if (known) return known;

  const size = sizeOf(c.type);
  const columns = size === 3 && !outside ? 4 : size === 4 && outside ? 2 : 3;
  const plans = c.type.formula.map((degree, turn): Plan => {
    const called = turnOf(c.type, degree);
    if (size && outside) return { ...called, title: `${called.name} over ${outside.note}`, degree, chord: c, ways: (string) => withBass(c, turn, string) };
    const chord = over(own, mod(pitchOf(c.root) + semitonesOf(degree), 12));
    return { ...called, title: called.name, degree, chord, ways: (string) => (size ? stacked(c, turn, string).flatMap(held) : fromChart(chord, string)) };
  });
  // a big chord has a line of its own for a bass from outside. That was asked for, so it comes first
  if (!size && outside) plans.unshift({ name: `Over ${outside.note}`, title: `Over ${outside.note}`, short: '', degree: outside.degree, chord: c, ways: (string) => fromChart(c, string) });
  const rows = plans.map(({ ways, ...about }, row): Row => ({
    ...about,
    cells: Array.from({ length: columns }, (_, column) =>
      ways(column).map((way, place): Stop => ({ id: `${row}-${column}-${place}`, group: 'inversion', bass: about.chord.bass?.degree ?? '1', missing: [], ...way, row, column, place }))),
  }));

  const grid: Grid = { chord: outside ? c : own, rows, size, isOutside: !!outside, isLadder: !!size && !outside };
  cache.set(key, grid);
  return grid;
}
/** The row with the chord's bass. A bass from outside can go below every inversion: then it is -1. */
export const rowFor = ({ rows }: Grid, c: Chord): number => rows.findIndex((r) => r.degree === (c.bass?.degree ?? '1'));
export const canHold = (row: Row | undefined): boolean => !!row?.cells.some((cell) => cell.length);
/** Whether any of the ways shown here plays the chord over its bass. */
export function isPlayable(c: Chord): boolean {
  const grid = gridOf(c);
  const row = rowFor(grid, c);
  return row < 0 ? grid.rows.some(canHold) : canHold(grid.rows[row]);
}

/** What the arrows step through: up the neck on the same strings, or else all of them in the order of the list. */
export function stopsOf({ rows, isLadder }: Grid, column: number): Stop[] {
  const all = rows.flatMap((r) => r.cells.flat());
  if (!isLadder) return all;
  const sum = ({ frets }: Stop) => frets.reduce<number>((a, f) => a + (f ?? 0), 0);
  return all.filter((s) => s.column === column).sort((a, b) => sum(a) - sum(b));
}
