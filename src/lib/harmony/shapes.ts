/**
 * Where to put the fingers. A shape is written once, counted from the fret of
 * its root, and can then be moved to any root. The tests check every note of
 * every shape in every key against the chord's formula, and every fingering
 * against what a hand can do.
 */
import { OPEN_STRINGS, pitchClassAt, type PitchClass } from '../theory';
import { noteAt, pitchOf, semitonesOf, type Degree, type NoteName } from './notes';
import { chordType, degreeOf, type Chord, type ChordType } from './chords';
import { slashShapes } from './slash';

/** One entry for each string, low E first. A fret of null is a string that isn't played. */
export type Frets = readonly (number | null)[];
/** 1 is the index finger, 4 the little one, 0 an open string. */
export type Fingers = readonly (number | null)[];

export type ShapeGroup = 'open' | 'E' | 'A' | 'D' | 'inversion';
export interface Shape {
  /** The same in every key, so that a favorite can be kept for a kind of chord: "m7:E1". */
  id: string;
  group: ShapeGroup;
  frets: Frets;
  fingers: Fingers;
  /** The degree in the bass. */
  bass: Degree;
  /** Degrees of the formula that this shape leaves out. */
  missing: Degree[];
}

/** The last fret any shape reaches. */
export const SHAPE_FRETS = 15;

interface Pattern {
  frets: Frets;
  fingers: Fingers;
}
const cells = (s: string): (number | null)[] => s.trim().split(/ +/).map((c) => (c === 'x' ? null : Number(c)));
/** "0 2 2 1 0 0 / 1 3 4 2 1 1": frets counted from the root's, then fingers. */
const pattern = (line: string): Pattern => {
  const [frets, fingers] = line.split('/').map(cells);
  return { frets, fingers };
};

type RootString = 'E' | 'A' | 'D';
/** Moveable shapes, by the string that has the root in the bass. The first of each is the most common. */
const MOVEABLE: Record<string, Partial<Record<RootString, string[]>>> = {
  maj: {
    E: ['0 2 2 1 0 0 / 1 3 4 2 1 1', '0 -1 -3 -3 -3 0 / 3 2 1 1 1 4'],
    A: ['x 0 2 2 2 0 / x 1 2 3 4 1', 'x 0 -1 -3 -2 -3 / x 4 3 1 2 1'],
    D: ['x x 0 2 3 2 / x x 1 2 4 3', 'x x 0 -1 -2 -2 / x x 3 2 1 1'],
  },
  6: {
    E: ['0 x -1 1 0 x / 2 x 1 4 3 x', '0 2 2 1 2 0 / 1 3 3 2 4 1'],
    A: ['x 0 2 2 2 2 / x 1 3 3 3 3', 'x 0 -1 -1 -2 x / x 4 2 3 1 x'],
    D: ['x x 0 2 0 2 / x x 1 3 1 4'],
  },
  69: {
    E: ['0 -1 -1 -1 0 0 / 2 1 1 1 3 4'],
    A: ['x 0 -1 -1 0 0 / x 2 1 1 3 4'],
    D: ['x x 0 -1 0 0 / x x 2 1 3 4'],
  },
  maj7: {
    E: ['0 x 1 1 0 x / 1 x 3 4 2 x', '0 2 1 1 0 0 / 1 4 2 3 1 1'],
    A: ['x 0 2 1 2 0 / x 1 3 2 4 1'],
    D: ['x x 0 2 2 2 / x x 1 2 3 4'],
  },
  maj9: {
    E: ['0 -1 1 -1 0 x / 2 1 4 1 3 x'],
    A: ['x 0 -1 1 0 x / x 2 1 4 3 x'],
    D: ['x x 0 -1 2 0 / x x 2 1 4 3'],
  },
  maj13: {
    E: ['0 x 1 1 2 2 / 1 x 2 3 4 4', '0 x 1 1 2 x / 1 x 2 3 4 x'],
    A: ['x 0 2 1 2 2 / x 1 3 2 4 4'],
  },
  maj7s11: {
    E: ['0 x 1 1 -1 x / 2 x 3 4 1 x'],
    A: ['x 0 1 1 2 0 / x 1 2 3 4 1'],
    D: ['x x 0 1 2 2 / x x 1 2 3 4'],
  },
  add9: {
    E: ['0 x 2 1 0 2 / 1 x 3 2 1 4'],
    A: ['x 0 -1 -3 0 x / x 3 2 1 4 x', 'x 0 2 4 2 0 / x 1 2 4 3 1'],
    D: ['x x 0 -1 -2 0 / x x 3 2 1 4'],
  },
  add11: {
    E: ['0 0 2 1 0 0 / 1 1 3 2 1 1'],
    A: ['x 0 -1 -3 -2 -2 / x 4 3 1 2 2', 'x 0 0 2 2 0 / x 1 1 3 4 1'],
    D: ['x x 0 0 3 2 / x x 1 1 4 3'],
  },
  m: {
    E: ['0 2 2 0 0 0 / 1 3 4 1 1 1'],
    A: ['x 0 2 2 1 0 / x 1 3 4 2 1'],
    D: ['x x 0 2 3 1 / x x 1 3 4 2', 'x x 0 -2 -2 -2 / x x 3 1 1 1'],
  },
  m6: {
    E: ['0 x -1 0 0 x / 2 x 1 3 4 x', '0 2 2 0 2 0 / 1 2 3 1 4 1'],
    A: ['x 0 -2 -1 -2 0 / x 3 1 2 1 4', 'x 0 2 2 1 2 / x 1 3 3 2 4'],
    D: ['x x 0 2 0 1 / x x 1 3 1 2'],
  },
  m69: {
    E: ['0 x -1 0 0 2 / 2 x 1 3 3 4'],
    A: ['x 0 -2 -1 0 0 / x 3 1 2 4 4'],
    D: ['x x 0 -2 0 0 / x x 2 1 3 4'],
  },
  m7: {
    E: ['0 2 0 0 0 0 / 1 3 1 1 1 1', '0 x 0 0 0 x / 2 x 3 3 3 x'],
    A: ['x 0 2 0 1 0 / x 1 3 1 2 1'],
    D: ['x x 0 2 1 1 / x x 1 4 2 3'],
  },
  m9: {
    E: ['0 2 0 0 0 2 / 1 3 1 1 1 4', '0 -2 0 -1 x x / 3 1 4 2 x x'],
    A: ['x 0 -2 0 0 0 / x 2 1 3 3 3'],
    D: ['x x 0 -2 1 0 / x x 2 1 4 3'],
  },
  m11: {
    E: ['0 0 0 0 0 2 / 1 1 1 1 1 3', '0 x 0 0 -2 x / 2 x 3 4 1 x'],
    A: ['x 0 -2 0 0 -2 / x 2 1 3 4 1', 'x 0 0 0 1 0 / x 1 1 1 2 1'],
    D: ['x x 0 0 1 1 / x x 1 1 2 3'],
  },
  m13: {
    E: ['0 2 0 0 2 2 / 1 3 1 1 4 4', '0 x 0 0 2 x / 1 x 2 3 4 x'],
    A: ['x 0 2 0 1 2 / x 1 3 1 2 4'],
  },
  madd9: {
    E: ['0 x 2 0 0 2 / 1 x 3 1 1 4'],
    A: ['x 0 -2 -3 0 x / x 3 2 1 4 x', 'x 0 2 4 1 0 / x 1 3 4 2 1'],
    D: ['x x 0 -2 -2 0 / x x 3 1 1 4'],
  },
  mmaj7: {
    E: ['0 2 1 0 0 0 / 1 3 2 1 1 1'],
    A: ['x 0 2 1 1 0 / x 1 4 2 3 1'],
    D: ['x x 0 2 2 1 / x x 1 3 4 2'],
  },
  mmaj9: {
    E: ['0 2 1 0 0 2 / 1 3 2 1 1 4'],
    A: ['x 0 -2 1 0 x / x 2 1 4 3 x'],
    D: ['x x 0 -2 2 0 / x x 2 1 4 3'],
  },
  7: {
    E: ['0 2 0 1 0 0 / 1 3 1 2 1 1', '0 2 0 1 3 0 / 1 3 1 2 4 1'],
    A: ['x 0 2 0 2 0 / x 1 3 1 4 1', 'x 0 -1 0 -2 x / x 3 2 4 1 x'],
    D: ['x x 0 2 1 2 / x x 1 3 2 4'],
  },
  9: {
    E: ['0 2 0 1 0 2 / 1 3 1 2 1 4', '0 -1 0 -1 0 x / 2 1 3 1 4 x'],
    A: ['x 0 -1 0 0 0 / x 2 1 3 3 3'],
    D: ['x x 0 -1 1 0 / x x 2 1 4 3'],
  },
  11: {
    E: ['0 x 0 -1 -2 -2 / 3 x 4 2 1 1', '0 0 0 1 0 2 / 1 1 1 2 1 4'],
    A: ['x 0 0 0 0 0 / x 1 1 1 1 1', 'x 0 0 0 2 0 / x 1 1 1 3 1'],
    D: ['x x 0 0 1 0 / x x 1 1 2 1'],
  },
  13: {
    E: ['0 x 0 1 2 2 / 1 x 2 3 4 4', '0 2 0 1 2 0 / 1 3 1 2 4 1'],
    A: ['x 0 -1 0 0 2 / x 2 1 3 3 4', 'x 0 2 0 2 2 / x 1 3 1 4 4'],
  },
  '7b5': {
    E: ['0 x 0 1 -1 x / 2 x 3 4 1 x'],
    A: ['x 0 1 0 2 x / x 1 2 1 3 x'],
    D: ['x x 0 1 1 2 / x x 1 2 3 4'],
  },
  '7s5': {
    E: ['0 x 0 1 1 x / 1 x 2 3 4 x'],
    A: ['x 0 3 0 2 x / x 1 4 1 3 x', 'x 0 x 0 2 1 / x 1 x 2 4 3'],
    D: ['x x 0 3 1 2 / x x 1 4 2 3'],
  },
  '7b9': {
    E: ['0 -1 0 -2 x x / 3 2 4 1 x x', '0 2 0 1 0 1 / 1 3 1 2 1 4'],
    A: ['x 0 -1 0 -1 0 / x 2 1 3 1 4'],
    D: ['x x 0 -1 1 -1 / x x 2 1 3 1'],
  },
  '7s9': {
    E: ['0 -1 0 0 x x / 2 1 3 4 x x', '0 2 0 1 0 3 / 1 3 1 2 1 4'],
    A: ['x 0 -1 0 1 x / x 2 1 3 4 x'],
    D: ['x x 0 -1 1 1 / x x 2 1 3 4'],
  },
  '7s11': {
    E: ['0 1 0 1 0 0 / 1 2 1 3 1 1'],
    A: ['x 0 1 0 2 0 / x 1 2 1 4 1'],
    D: ['x x 0 1 1 2 / x x 1 2 3 4'],
  },
  '9s5': {
    E: ['0 x 0 1 1 2 / 1 x 1 2 3 4'],
    A: ['x 0 -1 0 0 1 / x 2 1 3 3 4'],
  },
  '9s11': {
    E: ['0 1 0 1 0 2 / 1 2 1 3 1 4'],
    A: ['x 0 -1 0 0 -1 / x 2 1 3 4 1'],
  },
  '7b5b9': {
    E: ['0 1 0 1 x 1 / 1 2 1 3 x 4'],
    A: ['x 0 -1 0 -1 -1 / x 2 1 3 1 1'],
  },
  '7b5s9': {
    E: ['0 1 0 1 x 3 / 1 2 1 3 x 4'],
    A: ['x 0 -1 0 1 -1 / x 2 1 3 4 1'],
  },
  '7s5b9': {
    E: ['0 x 0 1 1 1 / 1 x 2 3 3 3'],
    A: ['x 0 -1 0 -1 1 / x 2 1 3 1 4'],
  },
  '7s5s9': {
    E: ['0 x 0 1 1 3 / 1 x 1 2 3 4'],
    A: ['x 0 -1 0 1 1 / x 2 1 3 4 4'],
  },
  '13b9': {
    E: ['0 x 0 1 2 1 / 1 x 1 2 4 3'],
    A: ['x 0 -1 0 -1 2 / x 2 1 3 1 4'],
  },
  5: {
    E: ['0 2 2 x x x / 1 3 4 x x x', '0 2 x x x x / 1 3 x x x x'],
    A: ['x 0 2 2 x x / x 1 3 4 x x', 'x 0 2 x x x / x 1 3 x x x'],
    D: ['x x 0 2 3 x / x x 1 3 4 x', 'x x 0 2 x x / x x 1 3 x x'],
  },
  sus2: {
    E: ['0 2 4 x x x / 1 2 4 x x x'],
    A: ['x 0 2 2 0 0 / x 1 3 4 1 1', 'x 0 2 4 x x / x 1 2 4 x x'],
    D: ['x x 0 2 3 0 / x x 1 3 4 1'],
  },
  sus4: {
    E: ['0 2 2 2 0 0 / 1 2 3 4 1 1'],
    A: ['x 0 2 2 3 0 / x 1 2 3 4 1'],
    D: ['x x 0 2 3 3 / x x 1 2 3 4'],
  },
  '7sus4': {
    E: ['0 2 0 2 0 0 / 1 3 1 4 1 1'],
    A: ['x 0 2 0 3 0 / x 1 3 1 4 1'],
    D: ['x x 0 2 1 3 / x x 1 3 2 4'],
  },
  '9sus4': {
    E: ['0 2 0 2 0 2 / 1 2 1 3 1 4', '0 x 0 -1 -2 -2 / 3 x 4 2 1 1'],
    A: ['x 0 0 0 0 0 / x 1 1 1 1 1'],
    D: ['x x 0 0 1 0 / x x 1 1 2 1'],
  },
  '13sus4': {
    E: ['0 2 0 2 2 0 / 1 2 1 3 4 1', '0 x 0 2 2 2 / 1 x 1 3 3 3'],
    A: ['x 0 0 0 0 2 / x 1 1 1 1 3'],
  },
  dim: {
    E: ['0 1 2 0 x x / 1 2 3 1 x x', '0 x 2 0 -1 x / 2 x 4 3 1 x'],
    A: ['x 0 1 2 1 x / x 1 2 4 3 x'],
    D: ['x x 0 1 3 1 / x x 1 2 4 3'],
  },
  dim7: {
    E: ['0 x -1 0 -1 x / 2 x 1 3 1 x'],
    A: ['x 0 1 -1 1 x / x 2 3 1 4 x'],
    D: ['x x 0 1 0 1 / x x 1 3 2 4'],
  },
  m7b5: {
    E: ['0 x 0 0 -1 x / 2 x 3 4 1 x', '0 1 0 0 x x / 1 2 1 1 x x'],
    A: ['x 0 1 0 1 x / x 1 3 2 4 x'],
    D: ['x x 0 1 1 1 / x x 1 2 3 4'],
  },
  aug: {
    E: ['0 x 2 1 1 x / 1 x 4 2 3 x'],
    A: ['x 0 -1 -2 -2 x / x 3 2 1 1 x', 'x 0 3 2 2 1 / x 1 4 3 3 2'],
    D: ['x x 0 -1 -1 -2 / x x 4 2 3 1'],
  },
  maj7s5: {
    E: ['0 x 1 1 1 x / 1 x 2 3 4 x'],
    A: ['x 0 3 1 2 x / x 1 4 2 3 x'],
    D: ['x x 0 3 2 2 / x x 1 4 2 3'],
  },
  // only in the unusual scales
  majb5: {
    E: ['0 1 2 1 x x / 1 2 4 3 x x'],
    A: ['x 0 1 2 2 x / x 1 2 3 4 x'],
    D: ['x x 0 1 3 2 / x x 1 2 4 3'],
  },
  sus2b5: {
    E: ['0 1 2 -1 x x / 2 3 4 1 x x'],
    A: ['x 0 1 2 0 x / x 1 2 3 1 x'],
    D: ['x x 0 1 3 0 / x x 1 2 4 1'],
  },
  '6sus2b5': {
    E: ['0 1 -1 -1 x x / 2 3 1 1 x x'],
    A: ['x 0 1 -1 0 x / x 2 4 1 3 x'],
    D: ['x x 0 1 0 0 / x x 1 2 1 1'],
  },
};

/** Open chords that aren't one of the shapes above moved down to the nut. Frets as they are on the neck. */
const OPEN: Record<string, string[]> = {
  'G maj': ['3 2 0 0 0 3 / 2 1 0 0 0 3', '3 2 0 0 3 3 / 2 1 0 0 3 4'],
  'C maj': ['x 3 2 0 1 0 / x 3 2 0 1 0'],
  'C 6': ['x 3 2 2 1 0 / x 4 2 3 1 0'],
  'G 6': ['3 2 0 0 0 0 / 2 1 0 0 0 0'],
  'E 6': ['0 2 2 1 2 0 / 0 2 3 1 4 0'],
  'C maj7': ['x 3 2 0 0 0 / x 3 2 0 0 0'],
  'G maj7': ['3 2 0 0 0 2 / 3 1 0 0 0 2'],
  'F maj7': ['x x 3 2 1 0 / x x 3 2 1 0'],
  'C maj9': ['x 3 0 0 0 0 / x 3 0 0 0 0'],
  'G maj9': ['3 x 0 2 0 2 / 3 x 0 1 0 2'],
  'C add9': ['x 3 2 0 3 0 / x 2 1 0 3 0', 'x 3 2 0 3 3 / x 2 1 0 3 4'],
  'G add9': ['3 2 0 2 0 3 / 3 1 0 2 0 4', '3 x 0 2 0 3 / 2 x 0 1 0 3'],
  'E add9': ['0 2 2 1 0 2 / 0 2 3 1 0 4', '0 2 4 1 0 0 / 0 2 4 1 0 0'],
  'E madd9': ['0 2 2 0 0 2 / 0 1 2 0 0 3', '0 2 4 0 0 0 / 0 1 3 0 0 0'],
  'C add11': ['x 3 3 0 1 0 / x 3 4 0 1 0'],
  'G add11': ['3 2 0 0 1 3 / 3 2 0 0 1 4'],
  'A 7': ['x 0 2 2 2 3 / x 0 1 1 1 2'],
  'A m6': ['x 0 2 2 1 2 / x 0 2 3 1 4'],
  'E m7': ['0 2 2 0 3 0 / 0 1 2 0 3 0'],
  'B m7': ['x 2 0 2 0 2 / x 1 0 2 0 3'],
  'E 7': ['0 2 2 1 3 0 / 0 2 3 1 4 0'],
  'C 7': ['x 3 2 3 1 0 / x 3 2 4 1 0'],
  'G 7': ['3 2 0 0 0 1 / 3 2 0 0 0 1'],
  'B 7': ['x 2 1 2 0 2 / x 2 1 3 0 4'],
  'C 9': ['x 3 2 3 3 0 / x 2 1 3 4 0'],
  'G 9': ['3 x 0 2 0 1 / 3 x 0 2 0 1'],
  'E sus2': ['0 2 4 4 0 0 / 0 1 3 4 0 0'],
  'C sus2': ['x 3 0 0 1 x / x 3 0 0 1 x'],
  'G sus2': ['3 0 0 0 3 3 / 2 0 0 0 3 4'],
  'C sus4': ['x 3 3 0 1 1 / x 3 4 0 1 1'],
  'G sus4': ['3 3 0 0 1 3 / 2 3 0 0 1 4'],
  'G 7sus4': ['3 3 0 0 1 1 / 3 4 0 0 1 1'],
};

const ROOT_STRING: Record<RootString, number> = { E: 0, A: 1, D: 2 };

/** Puts a moveable shape at a fret. When its lowest fret is the nut, the first finger isn't needed any more. */
function place({ frets, fingers }: Pattern, at: number): Pattern | null {
  const moved = frets.map((f) => (f == null ? null : f + at));
  const lowest = Math.min(...moved.filter((f) => f != null));
  if (lowest < 0) return null;
  if (lowest > 0) return { frets: moved, fingers };
  const held = fingers.filter((_, s) => moved[s]);
  // one finger across several strings is the index finger, as in an open A6
  if (held.length > 2 && new Set(held).size === 1) return { frets: moved, fingers: moved.map((f) => (f == null ? null : f && 1)) };
  const spare = fingers.every((g, s) => g !== 1 || moved[s] === 0);
  return { frets: moved, fingers: fingers.map((g, s) => (g == null ? null : moved[s] === 0 ? 0 : spare ? g - 1 : g)) };
}

/** Fingers for a small shape of up to four notes: one each, in the order of the frets, near the fret below them. */
function fingerSmall(frets: Frets): Fingers {
  const pressed = frets.flatMap((f, s) => (f ? [{ f, s }] : [])).sort((a, b) => a.f - b.f || a.s - b.s);
  const fingers: (number | null)[] = frets.map((f) => (f == null ? null : 0));
  if (!pressed.length) return fingers;
  const low = pressed[0].f;
  // three or more notes on the lowest fret are held down with one finger, if nothing between them has to ring open. So are the two of a small power chord
  const level = pressed.filter((p) => p.f === low);
  const enough = frets.filter((f) => f != null).length === 2 ? 2 : 3;
  const across = frets.slice(level[0].s, level[level.length - 1].s + 1);
  if (level.length >= enough && across.every((f) => f != null && f >= low)) {
    for (const p of level) fingers[p.s] = 1;
    pressed.splice(0, level.length);
  }
  let used = level.length >= enough && !pressed.includes(level[0]) ? 1 : 0;
  pressed.forEach((p, i) => {
    const room = 4 - (pressed.length - 1 - i);
    used = Math.min(room, Math.max(used + 1, 1 + p.f - low));
    fingers[p.s] = used;
  });
  return fingers;
}

/** Kinds of chord whose notes fit on three neighboring strings, and those that spread over four. */
const TRIADS = ['maj', 'm', 'dim', 'aug', 'sus2', 'sus4'];
const DROP_2 = ['maj7', 'm7', '7', 'm7b5', 'dim7', 'mmaj7', 'maj7s5', '7s5', '7b5', '6', 'm6', '7sus4'];

/** Whether fingers next to each other stay within two frets, and any others within what the gap between them allows. */
export function isReachable({ frets, fingers }: Pattern): boolean {
  const pressed = frets.flatMap((f, s) => (f ? [{ f, g: fingers[s]! }] : []));
  return pressed.every((a) => pressed.every((b) => a.g >= b.g || b.f - a.f <= b.g - a.g + 1));
}

/** Triads with their notes as close as they get, and seventh chords with the second note from the top dropped an octave. */
function inversions(root: PitchClass, t: ChordType): { frets: Frets; set: number; turn: number }[] {
  const id = t.like ?? t.id;
  const size = id === '5' ? 2 : TRIADS.includes(id) ? 3 : DROP_2.includes(id) ? 4 : 0;
  const found: { frets: Frets; set: number; turn: number }[] = [];
  for (let low = 0; size && low + size <= 6; low++) {
    if (size === 2 && low > 2) break;
    for (let turn = 0; turn < size; turn++) {
      const tones = t.formula.map((d) => root + semitonesOf(d));
      let heard = tones.map((_, i) => tones[(i + turn) % size] + (i + turn >= size ? 12 : 0));
      if (size === 4) heard = [heard[2] - 12, heard[0], heard[1], heard[3]];
      const base = heard.map((m, i) => m - OPEN_STRINGS[low + i]);
      const lowest = Math.min(...base);
      const lift = -12 * Math.floor(lowest / 12);
      const frets = Array.from({ length: 6 }, (_, s) => (s < low || s >= low + size ? null : base[s - low] + lift));
      found.push({ frets, set: low, turn });
    }
  }
  return found;
}

function describe(c: Chord, id: string, group: ShapeGroup, p: Pattern): Shape {
  const pitches = p.frets.map((f, s) => (f == null ? null : pitchClassAt(s, f)));
  const played = p.frets.flatMap((f, s) => (f == null ? [] : [{ midi: OPEN_STRINGS[s] + f, pitch: pitches[s]! }]));
  const lowest = played.reduce((a, b) => (b.midi < a.midi ? b : a));
  const root = pitchOf(c.root);
  return {
    id,
    group,
    ...p,
    bass: degreeOf(c, lowest.pitch) ?? c.bass!.degree,
    missing: c.type.formula.filter((d) => !pitches.includes((root + semitonesOf(d)) % 12)),
  };
}

const cache = new Map<string, Shape[]>();
/**
 * Every shape for a chord: open ones first, then roots on low E, A and D, then
 * inversions, each from the nut up. Over another bass, the best shape comes
 * first with those of its group, and few of the busiest chords have none.
 */
export function shapesFor(c: Chord): Shape[] {
  const key = `${c.root} ${c.type.id} ${c.bass?.note ?? ''}`;
  const known = cache.get(key);
  if (known) return known;
  if (c.bass) {
    const { bass, ...plain } = c;
    const own = shapesFor(plain);
    const kind = `${c.type.like ?? c.type.id}/${(pitchOf(bass.note) - pitchOf(c.root) + 12) % 12}`;
    const shapes = slashShapes(c, pitchOf(bass.note), own.filter((s) => s.group !== 'inversion').map((s) => s.frets)).map(({ group, frets, fingers }) => describe(c, `${kind}:${frets.map((f) => f ?? 'x').join('.')}`, group, { frets, fingers }));
    // the small shapes on neighboring strings that have this bass
    if (shapes.length) shapes.push(...own.filter((s) => s.group === 'inversion' && s.bass === bass.degree && !shapes.some((o) => s.frets.every((f, i) => f == null || f === o.frets[i]))));
    cache.set(key, shapes);
    return shapes;
  }
  const root = pitchOf(c.root);
  const kind = c.type.like ?? c.type.id;
  const shapes: Shape[] = [];
  const seen = new Set<string>();
  const add = (id: string, group: ShapeGroup, p: Pattern) => {
    const where = p.frets.join();
    if (seen.has(where)) return;
    seen.add(where);
    shapes.push(describe(c, id, group, p));
  };
  for (const [name, lines] of Object.entries(OPEN)) {
    const [note, id] = name.split(' ');
    if (id === kind && pitchOf(note) === root) lines.forEach((line, i) => add(`${id}:open${i + 1}`, 'open', pattern(line)));
  }
  for (const group of ['E', 'A', 'D'] as const)
    (MOVEABLE[kind]?.[group] ?? []).forEach((line, i) => {
      const fret = (root - pitchClassAt(ROOT_STRING[group], 0) + 12) % 12;
      const p = place(pattern(line), fret) ?? place(pattern(line), fret + 12)!;
      add(`${kind}:${group}${i + 1}`, group, p);
    });
  // a moveable shape that has reached the nut is an open chord
  for (const s of shapes) if (s.frets.includes(0)) s.group = 'open';
  for (const { frets, set, turn } of inversions(root, c.type)) {
    const p = { frets, fingers: fingerSmall(frets) };
    if (isReachable(p)) add(`${kind}:i${set}${turn}`, 'inversion', p);
  }
  const order: ShapeGroup[] = ['open', 'E', 'A', 'D', 'inversion'];
  shapes.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));
  cache.set(key, shapes);
  return shapes;
}

/** A moveable shape without a key: frets counted from the root's fret, for pages that show patterns. */
export interface MoveableShape {
  id: string;
  group: RootString;
  frets: Frets;
  fingers: Fingers;
  /** The degree that each string plays. */
  degrees: (Degree | null)[];
}
export function moveableShapes(type: ChordType | string): MoveableShape[] {
  const t = typeof type === 'string' ? chordType(type) : type;
  const kind = t.like ?? t.id;
  return (['E', 'A', 'D'] as const).flatMap((group) =>
    (MOVEABLE[kind]?.[group] ?? []).map((line, i) => {
      const p = pattern(line);
      const from = OPEN_STRINGS[ROOT_STRING[group]];
      const any = { root: 'C', type: t };
      return { id: `${kind}:${group}${i + 1}`, group, ...p, degrees: p.frets.map((f, s) => (f == null ? null : degreeOf(any, (((OPEN_STRINGS[s] + f - from) % 12) + 12) % 12))) };
    }),
  );
}

/** Whether these are the same shape at two places on the neck. */
export const isMoved = (a: Frets, b: Frets): boolean => {
  const away = a.map((f, s) => (f == null || b[s] == null ? null : f - b[s]!));
  const by = away.find((d) => d != null);
  return a.every((f, s) => (f == null) === (b[s] == null) && (f == null || away[s] === by));
};

/** What each string of a shape plays. A note outside the chord is its bass. */
export function voicesOf(c: Chord, frets: Frets): ({ degree: Degree; note: NoteName } | null)[] {
  return frets.map((f, s) => {
    if (f == null) return null;
    const pitch = pitchClassAt(s, f);
    const degree = degreeOf(c, pitch);
    if (degree) return { degree, note: noteAt(c.root, degree) };
    return c.bass && pitchOf(c.bass.note) === pitch ? c.bass : null;
  });
}

/** Strings held down by one finger lying flat, as [finger, fret, first string, last string]. */
export function barresOf({ frets, fingers }: Pick<Shape, 'frets' | 'fingers'>): [finger: number, fret: number, from: number, to: number][] {
  return [1, 2, 3, 4].flatMap((finger) => {
    const held = fingers.flatMap((g, s) => (g === finger ? [s] : []));
    return held.length > 1 ? [[finger, frets[held[0]]!, held[0], held[held.length - 1]] as [number, number, number, number]] : [];
  });
}

