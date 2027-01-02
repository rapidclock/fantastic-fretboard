/** Where a chord can be played: in root position and in each inversion, low to high on the neck, and which one is nearest to the chord before it. */
import { over, type Chord } from '../harmony/chords';
import { pitchOf, semitonesOf } from '../harmony/notes';
import { shapesFor, type Frets, type Shape } from '../harmony/shapes';

export interface Way {
  chord: Chord;
  shape: Shape;
}
export interface Turn {
  chord: Chord;
  /** "root position", or "1st inversion, A at the bottom". */
  says: string;
  /** Over a note from outside the chord, or one that is no inversion. */
  isOther?: boolean;
  ways: Way[];
}
const ORDINAL = ['root position', '1st inversion', '2nd inversion', '3rd inversion'];
const sounding = (f: Frets) => f.filter((x) => x != null).length;
/** Where on the neck the hand is. */
const placeOf = (f: Frets): number => {
  const pressed = f.filter((x): x is number => !!x);
  return !pressed.length || (f.includes(0) && Math.min(...pressed) < 4) ? 0 : Math.min(...pressed);
};

/** How far the fingers go from one shape to the next, for each string: frets, and a little for a string that only one of them has. */
export function farFrom(a: Frets, b: Frets): number {
  let [sum, strings] = [0, 0];
  a.forEach((f, s) => {
    const g = b[s];
    if (f == null && g == null) return;
    strings++;
    sum += f == null || g == null ? 3 : Math.abs(f - g);
  });
  return sum / strings;
}

/** Lower is easier. The first shape of each group is the one that everyone learns, and a gap between the strings is a nuisance. */
function costOf(shapes: readonly Shape[], s: Shape): number {
  const inside = s.frets.slice(s.frets.findIndex((f) => f != null), s.frets.findLastIndex((f) => f != null) + 1);
  return (s.cost ?? 1.5 * shapes.filter((o) => o.group === s.group).indexOf(s)) + (inside.includes(null) ? 0.5 : 0) + placeOf(s.frets) * 0.08;
}
/** A few places on the neck, apart from each other, with the best shape in each. */
function spread(shapes: readonly Shape[], most: number, isRoot: boolean): Shape[] {
  const rated = shapes
    .map((s) => ({ s, at: placeOf(s.frets), cost: costOf(shapes, s), isFull: s.group !== 'inversion' && !s.missing.length && (sounding(s.frets) > 3 || s.frets.filter((f) => f != null).length === shapes[0].frets.filter((f) => f != null).length) }))
    .sort((a, b) => a.cost - b.cost || a.at - b.at);
  const taken: typeof rated = [];
  for (const isFull of [true, false])
    for (const apart of isRoot ? [3, 2] : [2])
      for (const way of rated) if (way.isFull === isFull && taken.length < most && taken.every((t) => Math.abs(t.at - way.at) >= apart)) taken.push(way);
  return taken.sort((a, b) => a.at - b.at).map(({ s }) => s);
}

/** The notes that can be at the bottom: the root, and then the 3, the 5 and the 7 as the chord has them. */
function bottoms(c: Chord): number[] {
  const own = c.type.formula.map((d) => semitonesOf(d)).filter((n) => n < 12);
  return own.slice(0, 4).map((n) => (pitchOf(c.root) + n) % 12);
}

export function waysOf(c: Chord, before: Frets | null): { turns: Turn[]; nearest: Way | null } {
  const { bass, ...plain } = c;
  const own = bottoms(plain);
  const isOther = !!bass && !own.includes(pitchOf(bass.note));
  const all = isOther ? [...own, pitchOf(bass.note)] : own;
  const turns = all.flatMap((pitch, i): Turn[] => {
    const chord = over(plain, pitch);
    const ways = spread(shapesOver(chord), all.length > 3 ? 2 : 3, !i).map((shape) => ({ chord, shape }));
    const says = !i ? ORDINAL[0] : `${i < own.length ? `${ORDINAL[i]}, ` : ''}${chord.bass!.note} at the bottom`;
    return ways.length ? [{ chord, says, ways, isOther: i >= own.length }] : [];
  });
  let nearest: Way | null = null;
  if (before)
    for (const way of turns.flatMap((t) => t.ways)) if (!nearest || farFrom(before, way.shape.frets) < farFrom(before, nearest.shape.frets) - 1e-9) nearest = way;
  return { turns, nearest };
}
const shapesOver = (c: Chord) => shapesFor(c).filter((s) => pitchAtBottom(s) === pitchOf(c.bass?.note ?? c.root));
/** A few very full chords have no shape over some notes. */
export const canPlay = (c: Chord) => shapesOver(c).length > 0;
const OPEN = [4, 9, 2, 7, 11, 4];
function pitchAtBottom(s: Shape): number {
  const string = s.frets.findIndex((f) => f != null);
  return (OPEN[string] + s.frets[string]!) % 12;
}

/** The shape that a chord gets when it goes into the song: in root position, where the hand is already. Without a chord before it, the easiest one. */
export function startingWay(c: Chord, before: Frets | null): Way {
  const { turns } = waysOf(c, before);
  const own = turns.find((t) => t.chord.bass === c.bass || (t.chord.bass && c.bass && pitchOf(t.chord.bass.note) === pitchOf(c.bass.note))) ?? turns[0];
  if (!before) {
    const on = (group: string) => own.ways.filter((w) => w.shape.group === group && w.shape.frets.filter((f) => f != null).length > 3);
    return on('open')[0] ?? [...on('E'), ...on('A')].sort((a, b) => placeOf(a.shape.frets) - placeOf(b.shape.frets))[0] ?? own.ways[0];
  }
  return own.ways.reduce((a, b) => (farFrom(before, b.shape.frets) < farFrom(before, a.shape.frets) - 1e-9 ? b : a));
}
