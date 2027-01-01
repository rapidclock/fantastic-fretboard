/** Scales, their formulas compared with the major scale, and the chords built on each of their steps. */
import { chord, chordType, SCALE_ONLY, typeOfFormula, type Chord, type ChordType } from './chords';
import { bestRoot, noteAt, notesOf, pitchOf, semitonesOf, type Degree, type NoteName } from './notes';

export interface Scale {
  id: string;
  name: string;
  /** Another name for the same scale. */
  also?: string;
  formula: readonly Degree[];
  group: ScaleGroup['id'];
}
export interface ScaleGroup {
  id: 'major' | 'pentatonic' | 'melodic-minor' | 'harmonic-minor' | 'harmonic-major' | 'hungarian-minor' | 'symmetrical';
  title: string;
}

/**
 * The groups that scales are listed in. All but two are a scale with its modes:
 * the same notes, started on each of its steps in turn. The scale that gives
 * the group its name comes first.
 */
export const SCALE_GROUPS: readonly ScaleGroup[] = [
  { id: 'major', title: 'Major scale and its modes' },
  { id: 'pentatonic', title: 'Pentatonic and blues' },
  { id: 'melodic-minor', title: 'Melodic minor and its modes' },
  { id: 'harmonic-minor', title: 'Harmonic minor and its modes' },
  { id: 'harmonic-major', title: 'Harmonic major and its modes' },
  { id: 'hungarian-minor', title: 'Hungarian minor and its modes' },
  { id: 'symmetrical', title: 'Symmetrical scales' },
];

const scale = (group: Scale['group'], id: string, name: string, formula: string, also?: string): Scale => ({ id, name, formula: formula.split(' '), group, also });

/** Names differ from book to book. Where a scale has a second name that is in use, it stands beside the first. */
export const SCALES: readonly Scale[] = [
  scale('major', 'major', 'Major', '1 2 3 4 5 6 7', 'Ionian'),
  scale('major', 'dorian', 'Dorian', '1 2 ♭3 4 5 6 ♭7'),
  scale('major', 'phrygian', 'Phrygian', '1 ♭2 ♭3 4 5 ♭6 ♭7'),
  scale('major', 'lydian', 'Lydian', '1 2 3 ♯4 5 6 7'),
  scale('major', 'mixolydian', 'Mixolydian', '1 2 3 4 5 6 ♭7'),
  scale('major', 'minor', 'Minor', '1 2 ♭3 4 5 ♭6 ♭7', 'Aeolian'),
  scale('major', 'locrian', 'Locrian', '1 ♭2 ♭3 4 ♭5 ♭6 ♭7'),

  scale('pentatonic', 'major-pentatonic', 'Major pentatonic', '1 2 3 5 6'),
  scale('pentatonic', 'minor-pentatonic', 'Minor pentatonic', '1 ♭3 4 5 ♭7'),
  scale('pentatonic', 'major-blues', 'Major blues', '1 2 ♭3 3 5 6'),
  scale('pentatonic', 'minor-blues', 'Minor blues', '1 ♭3 4 ♭5 5 ♭7'),

  scale('melodic-minor', 'melodic-minor', 'Melodic minor', '1 2 ♭3 4 5 6 7', 'Jazz minor'),
  scale('melodic-minor', 'dorian-b2', 'Dorian ♭2', '1 ♭2 ♭3 4 5 6 ♭7', 'Phrygian ♮6'),
  scale('melodic-minor', 'lydian-augmented', 'Lydian augmented', '1 2 3 ♯4 ♯5 6 7'),
  scale('melodic-minor', 'lydian-dominant', 'Lydian dominant', '1 2 3 ♯4 5 6 ♭7', 'Acoustic'),
  scale('melodic-minor', 'mixolydian-b6', 'Mixolydian ♭6', '1 2 3 4 5 ♭6 ♭7', 'Aeolian dominant'),
  scale('melodic-minor', 'locrian-n2', 'Locrian ♮2', '1 2 ♭3 4 ♭5 ♭6 ♭7', 'Aeolian ♭5'),
  scale('melodic-minor', 'super-locrian', 'Super Locrian', '1 ♭2 ♭3 ♭4 ♭5 ♭6 ♭7', 'Altered'),

  scale('harmonic-minor', 'harmonic-minor', 'Harmonic minor', '1 2 ♭3 4 5 ♭6 7'),
  scale('harmonic-minor', 'locrian-n6', 'Locrian ♮6', '1 ♭2 ♭3 4 ♭5 6 ♭7'),
  scale('harmonic-minor', 'ionian-s5', 'Ionian ♯5', '1 2 3 4 ♯5 6 7', 'Ionian augmented'),
  scale('harmonic-minor', 'dorian-s4', 'Dorian ♯4', '1 2 ♭3 ♯4 5 6 ♭7', 'Ukrainian Dorian'),
  scale('harmonic-minor', 'phrygian-dominant', 'Phrygian dominant', '1 ♭2 3 4 5 ♭6 ♭7', 'Spanish Phrygian'),
  scale('harmonic-minor', 'lydian-s2', 'Lydian ♯2', '1 ♯2 3 ♯4 5 6 7'),
  scale('harmonic-minor', 'super-locrian-bb7', 'Super Locrian ♭♭7', '1 ♭2 ♭3 ♭4 ♭5 ♭6 ♭♭7', 'Ultralocrian'),

  scale('harmonic-major', 'harmonic-major', 'Harmonic major', '1 2 3 4 5 ♭6 7', 'Ionian ♭6'),
  scale('harmonic-major', 'dorian-b5', 'Dorian ♭5', '1 2 ♭3 4 ♭5 6 ♭7'),
  scale('harmonic-major', 'phrygian-b4', 'Phrygian ♭4', '1 ♭2 ♭3 ♭4 5 ♭6 ♭7'),
  scale('harmonic-major', 'lydian-b3', 'Lydian ♭3', '1 2 ♭3 ♯4 5 6 7', 'Lydian diminished'),
  scale('harmonic-major', 'mixolydian-b2', 'Mixolydian ♭2', '1 ♭2 3 4 5 6 ♭7'),
  scale('harmonic-major', 'lydian-s2-s5', 'Lydian ♯2 ♯5', '1 ♯2 3 ♯4 ♯5 6 7', 'Lydian augmented ♯2'),
  scale('harmonic-major', 'locrian-bb7', 'Locrian ♭♭7', '1 ♭2 ♭3 4 ♭5 ♭6 ♭♭7'),

  scale('hungarian-minor', 'hungarian-minor', 'Hungarian minor', '1 2 ♭3 ♯4 5 ♭6 7', 'Double harmonic minor'),
  scale('hungarian-minor', 'mixolydian-b2-b5', 'Mixolydian ♭2 ♭5', '1 ♭2 3 4 ♭5 6 ♭7', 'Oriental'),
  scale('hungarian-minor', 'ionian-s2-s5', 'Ionian ♯2 ♯5', '1 ♯2 3 4 ♯5 6 7', 'Ionian augmented ♯2'),
  scale('hungarian-minor', 'locrian-bb3-bb7', 'Locrian ♭♭3 ♭♭7', '1 ♭2 ♭♭3 4 ♭5 ♭6 ♭♭7'),
  scale('hungarian-minor', 'double-harmonic-major', 'Double harmonic major', '1 ♭2 3 4 5 ♭6 7', 'Byzantine'),
  scale('hungarian-minor', 'lydian-s2-s6', 'Lydian ♯2 ♯6', '1 ♯2 3 ♯4 5 ♯6 7'),
  scale('hungarian-minor', 'ultraphrygian', 'Ultraphrygian', '1 ♭2 ♭3 ♭4 5 ♭6 ♭♭7', 'Phrygian ♭4 ♭♭7'),

  scale('symmetrical', 'whole-tone', 'Whole tone', '1 2 3 ♯4 ♯5 ♭7'),
  scale('symmetrical', 'half-whole-diminished', 'Half-whole diminished', '1 ♭2 ♭3 3 ♯4 5 6 ♭7', 'Dominant diminished'),
  scale('symmetrical', 'whole-half-diminished', 'Whole-half diminished', '1 2 ♭3 4 ♭5 ♭6 6 7'),
];
export function scaleOf(id: string): Scale {
  const found = SCALES.find((s) => s.id === id);
  if (!found) throw new Error(`No scale ${id}`);
  return found;
}

/**
 * After how many notes a scale's steps start over inside the octave: 1 for the
 * whole tone scale, 2 for the diminished ones. Null for a scale that starts
 * over only at the octave, which is nearly all of them.
 */
export function unitOf({ formula }: Scale): number | null {
  const at = formula.map(semitonesOf);
  const steps = at.map((from, i) => (at[i + 1] ?? 12) - from);
  const unit = steps.findIndex((_, i) => i > 0 && steps.every((step, k) => step === steps[(k + i) % steps.length]));
  return unit > 0 ? unit : null;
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
const SIGN: Record<string, string> = { maj: '', m: '', dim: '°', aug: '+', maj7: 'maj7', m7: '7', 7: '7', m7b5: 'ø7', dim7: '°7', mmaj7: '(maj7)', maj7s5: '+maj7', '7s5': '+7', '7b5': '7♭5', 6: '(add6)', m6: '(add6)', 'm6-stacked': '(add6)', m9: '9', m11: '11', m13: '13', add9: '(add9)', add11: '(add11)', madd9: '(add9)', madd11: '(add11)', m69: '6/9', mmaj9: '(maj9)' };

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
const SEVENTHS = ['maj7', 'm7', '7', '7s5', '7b5', 'm7b5', 'dim7', 'mmaj7'].map(chordType);

export interface BasicChord {
  degree: Degree;
  type: ChordType;
  roman: string;
}
/**
 * The basic chords of any scale: stacked thirds where it has seven notes, or
 * else the triads and seventh chords that fit inside it. A symmetrical scale
 * has each of them on several steps: those stand together.
 */
export function basicChords(s: Scale | string): { triads: BasicChord[]; sevenths: BasicChord[] } {
  const scale = typeof s === 'string' ? scaleOf(s) : s;
  const named = ({ degree, type }: { degree: Degree; type: ChordType }): BasicChord => ({ degree, type, roman: romanOf(degree, type) });
  if (scale.formula.length !== 7) {
    const unit = unitOf(scale) ?? 0;
    const inside = (types: readonly ChordType[]) => {
      const all = chordsInside(scale, types);
      if (!unit) return all.map(named);
      const place = ({ degree, type }: (typeof all)[number]) => (scale.formula.indexOf(degree) % unit) * 100 + types.indexOf(type);
      return all.sort((a, b) => place(a) - place(b)).map(named); // those alike stay in the order of the scale
    };
    return { triads: inside(TRIADS), sevenths: inside(SEVENTHS) };
  }
  const stacked = (size: 3 | 4) => chordsOf(scale, size).map(({ degree, formula, type }) => named({ degree, type: type ?? SCALE_ONLY.find((t) => t.formula.join() === formula.join())! }));
  return { triads: stacked(3), sevenths: stacked(4) };
}

/**
 * A basic chord in a key. Its root is the scale's own note. A symmetrical scale
 * has more or fewer notes than there are letters, so many a chord would be hard
 * to read from there: E♯ augmented, or D♯7 with an F𝄪. Its chords have the root
 * that the plain major or minor chord has: Faug, E♭7, C♯dim7.
 */
export function chordIn(key: NoteName, s: Scale, { degree, type }: BasicChord): Chord {
  const own = noteAt(key, degree);
  return chord(unitOf(s) ? bestRoot(pitchOf(own), ['1', type.formula.includes('♭3') ? '♭3' : '3', '5']) : own, type);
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
  'melodic-minor': ['minor', 'raised', '6', '7'], 'dorian-b2': ['dorian', 'lowered', '♭2'], 'lydian-augmented': ['lydian', 'raised', '♯5'], 'lydian-dominant': ['lydian', 'lowered', '♭7'],
  'mixolydian-b6': ['mixolydian', 'lowered', '♭6'], 'locrian-n2': ['locrian', 'raised', '2'], 'super-locrian': ['locrian', 'lowered', '♭4'],
  'harmonic-minor': ['minor', 'raised', '7'], 'locrian-n6': ['locrian', 'raised', '6'], 'ionian-s5': ['major', 'raised', '♯5'], 'dorian-s4': ['dorian', 'raised', '♯4'],
  'phrygian-dominant': ['phrygian', 'raised', '3'], 'lydian-s2': ['lydian', 'raised', '♯2'], 'super-locrian-bb7': ['super-locrian', 'lowered', '♭♭7'],
  'harmonic-major': ['major', 'lowered', '♭6'], 'dorian-b5': ['dorian', 'lowered', '♭5'], 'phrygian-b4': ['phrygian', 'lowered', '♭4'], 'lydian-b3': ['lydian', 'lowered', '♭3'],
  'mixolydian-b2': ['mixolydian', 'lowered', '♭2'], 'lydian-s2-s5': ['lydian', 'raised', '♯2', '♯5'], 'locrian-bb7': ['locrian', 'lowered', '♭♭7'],
  'hungarian-minor': ['harmonic-minor', 'raised', '♯4'], 'mixolydian-b2-b5': ['mixolydian', 'lowered', '♭2', '♭5'], 'ionian-s2-s5': ['major', 'raised', '♯2', '♯5'], 'locrian-bb3-bb7': ['locrian', 'lowered', '♭♭3', '♭♭7'],
  'double-harmonic-major': ['major', 'lowered', '♭2', '♭6'], 'lydian-s2-s6': ['lydian', 'raised', '♯2', '♯6'], ultraphrygian: ['phrygian', 'lowered', '♭4', '♭♭7'],
};
export function changesOf(s: Scale | string): { from: Scale; how: How; degrees: Degree[] } | null {
  const [from, how, ...degrees] = CHANGES[typeof s === 'string' ? s : s.id] ?? [];
  return from ? { from: scaleOf(from), how, degrees } : null;
}
/** The note that a blues scale adds to its pentatonic. */
export const blueNoteOf = (s: Scale): Degree | undefined => (s.id.endsWith('-blues') ? changesOf(s)!.degrees[0] : undefined);

/** Scales with the same notes, started on another step: C major and A minor. Each points to the one that people compare it with, and a mode to the scale that it is a mode of. */
const RELATIVES: Record<string, string | null> = {
  major: 'minor', 'melodic-minor': null, 'harmonic-minor': null, 'harmonic-major': null, 'hungarian-minor': 'double-harmonic-major',
  'major-pentatonic': 'minor-pentatonic', 'minor-pentatonic': 'major-pentatonic', 'major-blues': 'minor-blues', 'minor-blues': 'major-blues',
  'whole-tone': null, 'half-whole-diminished': 'whole-half-diminished', 'whole-half-diminished': 'half-whole-diminished',
};
/** The relative of a scale and the step that it starts on, or null for one without. */
export function relativeOf(s: Scale | string): { scale: Scale; degree: Degree } | null {
  const { id, formula, group } = typeof s === 'string' ? scaleOf(s) : s;
  const other = id in RELATIVES ? RELATIVES[id] : group;
  if (!other) return null;
  const relative = scaleOf(other);
  const from = (degree: Degree) => relative.formula.map((d) => (semitonesOf(degree) + semitonesOf(d)) % 12).sort((a, b) => a - b).join();
  const mine = formula.map(semitonesOf).sort((a, b) => a - b).join();
  const degree = formula.find((d) => from(d) === mine);
  if (!degree) throw new Error(`${id} and ${relative.id} have different notes`);
  return { scale: relative, degree };
}

/** A scale's name inside a sentence or after a key: "D Dorian", but "A minor pentatonic". */
export const inText = (name: string): string => (/^(Major|Minor|Melodic|Harmonic|Double|Whole|Half|Jazz|Dominant)/.test(name) ? name[0].toLowerCase() + name.slice(1) : name);
export const nameInText = (s: Scale): string => inText(s.name);

/** The root of the chord on a step of a scale in a key. */
export const stepRoot = (key: NoteName, degree: Degree): NoteName => noteAt(key, degree);

/** The keys that people write music in: 7 flats to 7 sharps, in the order of the circle of fifths. */
export const MAJOR_KEYS: readonly NoteName[] = ['C♭', 'G♭', 'D♭', 'A♭', 'E♭', 'B♭', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F♯', 'C♯'];
export const MINOR_KEYS: readonly NoteName[] = MAJOR_KEYS.map((k) => noteAt(k, '6'));
/** Sharps in a major key's signature. A negative number counts flats. */
export const signatureOf = (key: NoteName): number => MAJOR_KEYS.indexOf(key) - 7;
