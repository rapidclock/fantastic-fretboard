/** Every kind of chord on the site, with the formula that defines it. */
import type { PitchClass } from '../theory';
import { bassBelow, bestRoot, noteAt, notesOf, pitchOf, plainly, rootNames, semitonesOf, spoken, type Degree, type NoteName } from './notes';

export type Family = 'major' | 'minor' | 'dominant' | 'altered' | 'suspended' | 'diminished' | 'augmented';

export interface ChordType {
  id: string;
  family: Family;
  /** What follows the root: "m7" in Am7. Empty for a major chord. */
  symbol: string;
  /** What follows the root in words: "minor 7". */
  name: string;
  formula: readonly Degree[];
  /** Notes that guitarists may leave out without changing the chord's name. */
  optional: readonly Degree[];
  /** Other symbols for the same chord, seen in songbooks. */
  also: readonly string[];
  /** How far it is from an everyday chord, 0 to 2. The reverse lookup puts common ones first. */
  rarity: number;
  /** The id of a kind that sounds the same and has the same shapes. */
  like?: string;
}

const type = (id: string, family: Family, symbol: string, name: string, formula: string, rarity: number, optional = '', also = ''): ChordType => {
  const list = (s: string) => (s ? s.split(' ') : []);
  return { id, family, symbol, name, formula: list(formula), optional: list(optional), also: list(also), rarity };
};

export const CHORD_TYPES: readonly ChordType[] = [
  type('maj', 'major', '', 'major', '1 3 5', 0, '5', 'maj M'),
  type('6', 'major', '6', 'major 6', '1 3 5 6', 1, '5', 'maj6 M6'),
  type('69', 'major', '6/9', 'major 6/9', '1 3 5 6 9', 1.4, '5', '6add9'),
  type('maj7', 'major', 'maj7', 'major 7', '1 3 5 7', 0.4, '5', 'M7 Δ'),
  type('maj9', 'major', 'maj9', 'major 9', '1 3 5 7 9', 0.9, '5', 'M9 Δ9'),
  type('maj13', 'major', 'maj13', 'major 13', '1 3 5 7 9 13', 1.4, '5 9', 'M13 Δ13'),
  type('maj7s11', 'major', 'maj7♯11', 'major 7 sharp 11', '1 3 5 7 ♯11', 1.5, '5', 'M7♯11 Δ♯11'),
  type('add9', 'major', 'add9', 'add 9', '1 3 5 9', 0.8, '5', 'add2'),
  type('add11', 'major', 'add11', 'add 11', '1 3 5 11', 1.1, '5', 'add4'),

  type('m', 'minor', 'm', 'minor', '1 ♭3 5', 0.1, '5', 'min -'),
  type('m6', 'minor', 'm6', 'minor 6', '1 ♭3 5 6', 1.1, '5', 'min6 -6'),
  type('m69', 'minor', 'm6/9', 'minor 6/9', '1 ♭3 5 6 9', 1.6, '5', 'min6/9'),
  type('m7', 'minor', 'm7', 'minor 7', '1 ♭3 5 ♭7', 0.4, '5', 'min7 -7'),
  type('m9', 'minor', 'm9', 'minor 9', '1 ♭3 5 ♭7 9', 0.9, '5', 'min9 -9'),
  type('m11', 'minor', 'm11', 'minor 11', '1 ♭3 5 ♭7 9 11', 1.2, '5 9', 'min11 -11'),
  type('m13', 'minor', 'm13', 'minor 13', '1 ♭3 5 ♭7 9 11 13', 1.6, '5 9 11', 'min13 -13'),
  type('madd9', 'minor', 'm(add9)', 'minor add 9', '1 ♭3 5 9', 1, '5', 'min(add9)'),
  type('madd11', 'minor', 'm(add11)', 'minor add 11', '1 ♭3 5 11', 2, '', 'min(add11) m(add4)'),
  type('mmaj7', 'minor', 'm(maj7)', 'minor major 7', '1 ♭3 5 7', 1.3, '5', 'mM7 -Δ7'),
  type('mmaj9', 'minor', 'm(maj9)', 'minor major 9', '1 ♭3 5 7 9', 1.6, '5', 'mM9 -Δ9'),

  type('7', 'dominant', '7', 'dominant 7', '1 3 5 ♭7', 0.3, '5', 'dom7'),
  type('9', 'dominant', '9', 'dominant 9', '1 3 5 ♭7 9', 0.8, '5', 'dom9'),
  type('11', 'dominant', '11', 'dominant 11', '1 3 5 ♭7 9 11', 1.7, '3 5 9', 'dom11'),
  type('13', 'dominant', '13', 'dominant 13', '1 3 5 ♭7 9 13', 1.2, '5 9', 'dom13'),

  type('7b5', 'altered', '7♭5', 'dominant 7 flat 5', '1 3 ♭5 ♭7', 1.6, '', '7(♭5)'),
  type('7s5', 'altered', '7♯5', 'augmented 7', '1 3 ♯5 ♭7', 1.4, '', '+7 aug7'),
  type('7b9', 'altered', '7♭9', 'dominant 7 flat 9', '1 3 5 ♭7 ♭9', 1.4, '5', '7(♭9)'),
  type('7s9', 'altered', '7♯9', 'dominant 7 sharp 9', '1 3 5 ♭7 ♯9', 1.4, '5', '7(♯9)'),
  type('7s11', 'altered', '7♯11', 'dominant 7 sharp 11', '1 3 5 ♭7 ♯11', 1.5, '5', '7(♯11)'),
  type('9s5', 'altered', '9♯5', 'augmented 9', '1 3 ♯5 ♭7 9', 1.7, '', '+9 aug9'),
  type('9s11', 'altered', '9♯11', 'dominant 9 sharp 11', '1 3 5 ♭7 9 ♯11', 1.7, '5', '9(♯11)'),
  type('7b5b9', 'altered', '7♭5♭9', 'dominant 7 flat 5 flat 9', '1 3 ♭5 ♭7 ♭9', 1.8, '', '7(♭5♭9)'),
  type('7b5s9', 'altered', '7♭5♯9', 'dominant 7 flat 5 sharp 9', '1 3 ♭5 ♭7 ♯9', 1.8, '', '7(♭5♯9)'),
  type('7s5b9', 'altered', '7♯5♭9', 'dominant 7 sharp 5 flat 9', '1 3 ♯5 ♭7 ♭9', 1.8, '', '7(♯5♭9)'),
  type('7s5s9', 'altered', '7♯5♯9', 'dominant 7 sharp 5 sharp 9', '1 3 ♯5 ♭7 ♯9', 1.8, '', '7(♯5♯9)'),
  type('13b9', 'altered', '13♭9', 'dominant 13 flat 9', '1 3 5 ♭7 ♭9 13', 1.8, '5', '13(♭9)'),

  type('5', 'suspended', '5', 'power chord', '1 5', 0.2),
  type('sus2', 'suspended', 'sus2', 'suspended 2', '1 2 5', 0.8),
  type('sus4', 'suspended', 'sus4', 'suspended 4', '1 4 5', 0.7, '', 'sus'),
  type('7sus4', 'suspended', '7sus4', 'dominant 7 suspended 4', '1 4 5 ♭7', 1, '5', '7sus'),
  type('9sus4', 'suspended', '9sus4', 'dominant 9 suspended 4', '1 4 5 ♭7 9', 1.3, '5', '9sus'),
  type('13sus4', 'suspended', '13sus4', 'dominant 13 suspended 4', '1 4 5 ♭7 9 13', 1.5, '5 9', '13sus'),

  type('dim', 'diminished', 'dim', 'diminished', '1 ♭3 ♭5', 0.8, '', '°'),
  type('dim7', 'diminished', 'dim7', 'diminished 7', '1 ♭3 ♭5 ♭♭7', 1, '', '°7'),
  type('m7b5', 'diminished', 'm7♭5', 'minor 7 flat 5', '1 ♭3 ♭5 ♭7', 0.8, '', 'ø ø7'),

  type('aug', 'augmented', 'aug', 'augmented', '1 3 ♯5', 0.9, '', '+'),
  type('maj7s5', 'augmented', 'maj7♯5', 'major 7 sharp 5', '1 3 ♯5 7', 1.7, '', '+maj7'),
];

/**
 * What stacked thirds make on some steps of the Hungarian minor and double
 * harmonic major scales. Each goes by the name of what it sounds like, and
 * keeps the formula that its place in the scale gives it. They aren't in
 * Chord Lookup.
 */
export const SCALE_ONLY: readonly ChordType[] = [
  type('majb5', 'altered', '(♭5)', 'major flat 5', '1 3 ♭5', 2),
  { ...type('m6-stacked', 'minor', 'm6', 'minor 6', '1 ♭3 5 ♭♭7', 2), like: 'm6' },
  type('sus2b5', 'suspended', 'sus2♭5', 'suspended 2 flat 5', '1 ♭♭3 ♭5', 2),
  type('6sus2b5', 'suspended', '6sus2♭5', '6 suspended 2 flat 5', '1 ♭♭3 ♭5 ♭♭7', 2),
];
/** "♭♭7 sounds like 6", for a chord whose name is by ear. */
export function soundsLike({ id, formula }: ChordType): string {
  if (!SCALE_ONLY.some((t) => t.id === id)) return '';
  const pairs = [['♭♭3', '2'], ['♭♭7', '6']].filter(([written]) => formula.includes(written));
  return pairs.map(([written, heard], i) => `${written} ${i ? '' : 'sounds '}like ${heard}`).join(', ');
}

const byId = new Map(CHORD_TYPES.map((t) => [t.id, t]));
export function chordType(id: string): ChordType {
  const found = byId.get(id);
  if (!found) throw new Error(`No chord type ${id}`);
  return found;
}
/** The kind of chord with exactly this formula, if it has a name here. */
export const typeOfFormula = (formula: readonly Degree[]): ChordType | null => CHORD_TYPES.find((t) => t.formula.join() === formula.join()) ?? null;

export interface Chord {
  root: NoteName;
  type: ChordType;
  notes: NoteName[];
  /** The lowest note, when it isn't the root: the G of C/G. It doesn't have to be part of the chord. */
  bass?: { degree: Degree; note: NoteName };
}
export const chord = (root: NoteName, type: ChordType | string): Chord => {
  const t = typeof type === 'string' ? chordType(type) : type;
  return { root, type: t, notes: notesOf(root, t.formula) };
};
/** The chord on a pitch, with the root written the way that is easiest to read. */
export const chordOn = (pitch: PitchClass, type: ChordType | string): Chord => {
  const t = typeof type === 'string' ? chordType(type) : type;
  return chord(bestRoot(pitch, t.formula), t);
};

/** The chord with another note in the bass. Over its own root it is the plain chord. */
export function over(c: Chord, pitch: PitchClass): Chord {
  const { bass, ...plain } = c;
  if (pitch === pitchOf(c.root)) return plain;
  const degree = degreeOf(c, pitch);
  return { ...plain, bass: degree ? { degree, note: plainly(noteAt(c.root, degree)) } : bassBelow(c.root, pitch) };
}

type Named = Pick<Chord, 'root' | 'type' | 'bass'>;
/** "Am7", "C/E". A 6/9 chord loses its own slash over another bass: "C69/D". */
export const symbolOf = (c: Named): string => c.root + (c.bass ? `${c.type.symbol.replace('6/9', '69')}/${c.bass.note}` : c.type.symbol);
export const nameOf = (c: Named): string => `${c.root} ${c.type.name}${c.bass ? ` over ${c.bass.note}` : ''}`;
export const spokenChord = (c: Named): string => spoken(nameOf(c));

/** The same chord under the root's other name: D♭ minor for C♯ minor. */
export function otherSpelling(c: Chord): Chord | null {
  const root = rootNames(pitchOf(c.root)).find((r) => r !== c.root);
  try {
    return root ? over(chord(root, c.type), pitchOf(c.bass?.note ?? root)) : null;
  } catch {
    return null; // it would need a triple flat
  }
}

/** Which degree of the chord a pitch is, or null when it isn't part of it. */
export function degreeOf(c: Pick<Chord, 'root' | 'type'>, pitch: PitchClass): Degree | null {
  const away = (pitch - pitchOf(c.root) + 12) % 12;
  return c.type.formula.find((d) => semitonesOf(d) % 12 === away) ?? null;
}
