/** Scales, their formulas compared with the major scale, and the chords built on each of their steps. */
import { chordType, SCALE_ONLY, typeOfFormula, type ChordType } from './chords';
import { noteAt, notesOf, semitonesOf, type Degree, type NoteName } from './notes';

export interface Scale {
  id: string;
  name: string;
  /** Another name for the same notes. */
  also?: string;
  formula: readonly Degree[];
  group: 'modes' | 'pentatonic' | 'minor' | 'other';
  /** For a mode of the major scale: which step of that scale it starts on. */
  mode?: number;
}

const scale = (id: string, name: string, formula: string, group: Scale['group'], more: Partial<Scale> = {}): Scale => ({ id, name, formula: formula.split(' '), group, ...more });

export const SCALES: readonly Scale[] = [
  scale('major', 'Major', '1 2 3 4 5 6 7', 'modes', { also: 'Ionian', mode: 1 }),
  scale('dorian', 'Dorian', '1 2 ♭3 4 5 6 ♭7', 'modes', { mode: 2 }),
  scale('phrygian', 'Phrygian', '1 ♭2 ♭3 4 5 ♭6 ♭7', 'modes', { mode: 3 }),
  scale('lydian', 'Lydian', '1 2 3 ♯4 5 6 7', 'modes', { mode: 4 }),
  scale('mixolydian', 'Mixolydian', '1 2 3 4 5 6 ♭7', 'modes', { mode: 5 }),
  scale('minor', 'Minor', '1 2 ♭3 4 5 ♭6 ♭7', 'modes', { also: 'Aeolian', mode: 6 }),
  scale('locrian', 'Locrian', '1 ♭2 ♭3 4 ♭5 ♭6 ♭7', 'modes', { mode: 7 }),
  scale('major-pentatonic', 'Major pentatonic', '1 2 3 5 6', 'pentatonic'),
  scale('minor-pentatonic', 'Minor pentatonic', '1 ♭3 4 5 ♭7', 'pentatonic'),
  scale('major-blues', 'Major blues', '1 2 ♭3 3 5 6', 'pentatonic'),
  scale('minor-blues', 'Minor blues', '1 ♭3 4 ♭5 5 ♭7', 'pentatonic'),
  scale('harmonic-minor', 'Harmonic minor', '1 2 ♭3 4 5 ♭6 7', 'minor'),
  scale('melodic-minor', 'Melodic minor', '1 2 ♭3 4 5 6 7', 'minor'),
  scale('hungarian-minor', 'Hungarian minor', '1 2 ♭3 ♯4 5 ♭6 7', 'minor'),
  scale('double-harmonic-major', 'Double harmonic major', '1 ♭2 3 4 5 ♭6 7', 'other'),
];
export function scaleOf(id: string): Scale {
  const found = SCALES.find((s) => s.id === id);
  if (!found) throw new Error(`No scale ${id}`);
  return found;
}

export const scaleNotes = (root: NoteName, s: Scale | string): NoteName[] => notesOf(root, (typeof s === 'string' ? scaleOf(s) : s).formula);

export interface StepChord {
  /** The step of the scale it is built on. */
  degree: Degree;
  /** Its own formula, counted from its own root. */
  formula: Degree[];
  /** Null when stacked thirds make a chord without a common name, as on some steps of the Hungarian minor. */
  type: ChordType | null;
  /** "ii", "V", "vii°", "♭III+". Null when the chord has no common name. */
  roman: string | null;
  /** The steps of the scale that it takes its notes from. */
  steps: Degree[];
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
const SIGN: Record<string, string> = { maj: '', m: '', dim: '°', aug: '+', maj7: 'maj7', m7: '7', 7: '7', m7b5: 'ø7', dim7: '°7', mmaj7: '(maj7)', maj7s5: '+maj7', '7s5': '+7', '7b5': '7♭5', 6: '(add6)', m6: '(add6)', 'm6-stacked': '(add6)', m9: '9', m11: '11', m13: '13', madd9: 'add9', m69: '6/9', mmaj9: '(maj9)' };

/**
 * "V7" for a dominant 7 on 5, "♭iii°" for a diminished chord on ♭3. A chord
 * without a third is written like the step's own chord: small if that is minor.
 */
export function romanOf(degree: Degree, type: ChordType, onMinor = false): string {
  const [, sign, number] = /^([♭♯]*)(\d)$/.exec(degree)!;
  const numeral = ROMAN[Number(number) - 1];
  const small = type.formula.includes('♭3') || (onMinor && !type.formula.includes('3'));
  return sign + (small ? numeral.toLowerCase() : numeral) + (SIGN[type.id] ?? type.symbol);
}

/**
 * The chord on every step of a seven-note scale, made by taking every other
 * note: three of them for a triad, four for a seventh chord.
 */
export function chordsOf(s: Scale | string, size: 3 | 4 = 3): StepChord[] {
  const { formula, name } = typeof s === 'string' ? scaleOf(s) : s;
  if (formula.length !== 7) throw new Error(`${name} has no chords in thirds`);
  return formula.map((degree, i) => {
    const steps = Array.from({ length: size }, (_, k) => formula[(i + 2 * k) % 7]);
    const own = steps.map((step, k) => {
      const letters = 2 * k; // a third up is two letters up
      const natural = semitonesOf(String(letters + 1));
      const alter = ((((semitonesOf(step) - semitonesOf(degree) - natural) % 12) + 18) % 12) - 6;
      return `${{ '-2': '♭♭', '-1': '♭', 0: '', 1: '♯', 2: '𝄪' }[alter] ?? '?'}${letters + 1}`;
    });
    const type = typeOfFormula(own);
    return { degree, formula: own, type, roman: type && romanOf(degree, type), steps };
  });
}

/** Kinds of chord, on any step of a scale, whose notes are all in it. This is how to find chords for pentatonic and blues scales. */
export function chordsInside(s: Scale | string, types: readonly ChordType[]): { degree: Degree; type: ChordType }[] {
  const { formula } = typeof s === 'string' ? scaleOf(s) : s;
  const inside = new Set(formula.map(semitonesOf));
  return formula.flatMap((degree) => types.filter((t) => t.formula.every((d) => inside.has((semitonesOf(degree) + semitonesOf(d)) % 12))).map((type) => ({ degree, type })));
}

/** Triads and seventh chords that make up the everyday chords of a scale. */
const TRIADS = ['maj', 'm', 'dim', 'aug'].map(chordType);
const SEVENTHS = ['maj7', 'm7', '7', 'm7b5', 'dim7', 'mmaj7'].map(chordType);

export interface BasicChord {
  degree: Degree;
  type: ChordType;
  roman: string;
}
/**
 * The basic chords of any scale: stacked thirds where it has seven notes, or
 * else the triads and seventh chords that fit inside it.
 */
export function basicChords(s: Scale | string): { triads: BasicChord[]; sevenths: BasicChord[] } {
  const scale = typeof s === 'string' ? scaleOf(s) : s;
  const named = ({ degree, type }: { degree: Degree; type: ChordType }): BasicChord => ({ degree, type, roman: romanOf(degree, type) });
  if (scale.formula.length !== 7) return { triads: chordsInside(scale, TRIADS).map(named), sevenths: chordsInside(scale, SEVENTHS).map(named) };
  const stacked = (size: 3 | 4) => chordsOf(scale, size).map(({ degree, formula, type }) => named({ degree, type: type ?? SCALE_ONLY.find((t) => t.formula.join() === formula.join())! }));
  return { triads: stacked(3), sevenths: stacked(4) };
}

/**
 * How each scale differs from one that people learn before it: the notes that
 * are raised, lowered, added or left out. The major scale is where it all starts.
 */
type How = 'raised' | 'lowered' | 'added' | 'left out';
const CHANGES: Record<string, [from: string, how: How, ...degrees: Degree[]]> = {
  dorian: ['minor', 'raised', '6'], phrygian: ['minor', 'lowered', '♭2'], lydian: ['major', 'raised', '♯4'], mixolydian: ['major', 'lowered', '♭7'], minor: ['major', 'lowered', '♭3', '♭6', '♭7'], locrian: ['minor', 'lowered', '♭2', '♭5'],
  'major-pentatonic': ['major', 'left out', '4', '7'], 'minor-pentatonic': ['minor', 'left out', '2', '♭6'],
  'major-blues': ['major-pentatonic', 'added', '♭3'], 'minor-blues': ['minor-pentatonic', 'added', '♭5'],
  'harmonic-minor': ['minor', 'raised', '7'], 'melodic-minor': ['minor', 'raised', '6', '7'], 'hungarian-minor': ['harmonic-minor', 'raised', '♯4'], 'double-harmonic-major': ['major', 'lowered', '♭2', '♭6'],
};
export function changesOf(s: Scale | string): { from: Scale; how: How; degrees: Degree[] } | null {
  const [from, how, ...degrees] = CHANGES[typeof s === 'string' ? s : s.id] ?? [];
  return from ? { from: scaleOf(from), how, degrees } : null;
}
/** The note that a blues scale adds to its pentatonic. */
export const blueNoteOf = (s: Scale): Degree | undefined => (s.id.endsWith('-blues') ? changesOf(s)!.degrees[0] : undefined);

/** Scales with the same notes, started on another step: C major and A minor. Each points to the one that people compare it with. */
const RELATIVES: Record<string, string> = {
  major: 'minor', dorian: 'major', phrygian: 'major', lydian: 'major', mixolydian: 'major', minor: 'major', locrian: 'major',
  'major-pentatonic': 'minor-pentatonic', 'minor-pentatonic': 'major-pentatonic', 'major-blues': 'minor-blues', 'minor-blues': 'major-blues',
  'hungarian-minor': 'double-harmonic-major', 'double-harmonic-major': 'hungarian-minor',
};
/** The relative of a scale and the step that it starts on, or null for one without. */
export function relativeOf(s: Scale | string): { scale: Scale; degree: Degree } | null {
  const { id, formula } = typeof s === 'string' ? scaleOf(s) : s;
  if (!RELATIVES[id]) return null;
  const relative = scaleOf(RELATIVES[id]);
  const from = (degree: Degree) => relative.formula.map((d) => (semitonesOf(degree) + semitonesOf(d)) % 12).sort((a, b) => a - b).join();
  const mine = formula.map(semitonesOf).sort((a, b) => a - b).join();
  const degree = formula.find((d) => from(d) === mine);
  if (!degree) throw new Error(`${id} and ${relative.id} have different notes`);
  return { scale: relative, degree };
}

/** The scale's name inside a sentence or after a key: "D Dorian", but "A minor pentatonic". */
export const nameInText = (s: Scale): string => (/^(Dorian|Phrygian|Lydian|Mixolydian|Locrian|Hungarian)/.test(s.name) ? s.name : s.name[0].toLowerCase() + s.name.slice(1));

/** The root of the chord on a step of a scale in a key. */
export const stepRoot = (key: NoteName, degree: Degree): NoteName => noteAt(key, degree);

/** The keys that people write music in: 7 flats to 7 sharps, in the order of the circle of fifths. */
export const MAJOR_KEYS: readonly NoteName[] = ['C♭', 'G♭', 'D♭', 'A♭', 'E♭', 'B♭', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F♯', 'C♯'];
export const MINOR_KEYS: readonly NoteName[] = MAJOR_KEYS.map((k) => noteAt(k, '6'));
/** Sharps in a major key's signature. A negative number counts flats. */
export const signatureOf = (key: NoteName): number => MAJOR_KEYS.indexOf(key) - 7;
