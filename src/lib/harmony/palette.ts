/**
 * Every chord that a key offers, from the everyday ones to the adventurous.
 *
 * The main chords and the ones with a seventh are stacked thirds of the scale.
 * Most of the others are in Open Music Theory (https://viva.pressbooks.pub/openmusictheory):
 * applied dominants in its chapter on tonicization, borrowed chords in the one
 * on modal mixture, sevenths on any step in the one on blues harmony, tritone
 * substitutes in the one on substitutions, and the Neapolitan in the one on
 * ♭II6. The backdoor dominant and a substitute for any dominant are jazz usage.
 */
import { chordOn, chordType, type Chord } from './chords';
import { chordAt, keyNotes, parallelOf, type Key, type Mode } from './keys';
import { pitchOf, semitonesOf, type Degree } from './notes';
import { chordsOf, romanOf } from './scales';

/**
 * main: the triad on each step. seventh: the same with a 7. color: more notes of the key added.
 * raised: chords with the raised 7 of harmonic minor. blues: a dominant 7 that needs to lead nowhere.
 * leads: dominants of the other chords.
 * borrowed: from other scales on the same home note. further: the rest.
 */
export type Group = 'main' | 'seventh' | 'color' | 'raised' | 'blues' | 'leads' | 'borrowed' | 'further';
export interface Entry {
  group: Group;
  /** The root, counted from the home note. */
  degree: Degree;
  /** The kind of chord. */
  type: string;
  /** "ii", "V7/ii", "subV7". */
  roman: string;
  /** The step of the key that it belongs with, 1 to 7: its own, or that of the chord it leads to. */
  step: number;
  /** For a chord that leads to another: the root of that one. */
  target?: Degree;
}

/** Kinds that add notes of the key to each step of the major scale, in the order in which songs use them most. */
const COLORS = ['add9 sus4 6 maj9 sus2', 'm9 sus4 sus2 m6 m11', '7sus4 sus4', 'add9 6 maj9 sus2 maj7s11', 'sus4 9sus4 9 13 6', 'm9 sus4 sus2 m11 madd9', ''].map((s) => s.split(' ').filter(Boolean));

const STEPS: Record<Mode, readonly Degree[]> = { major: ['1', '2', '3', '4', '5', '6', '7'], minor: ['1', '2', '♭3', '4', '5', '♭6', '♭7'] };
const RAISED = '1:mmaj7 5:maj 5:7 5:7b9 7:dim 7:dim7 ♭3:aug';
const BORROWED: Record<Mode, string> = {
  major: '1:m 2:m7b5 2:dim ♭3:maj ♭3:maj7 4:m 4:m6 5:m 5:7b9 ♭6:maj ♭6:maj7 ♭7:maj ♭7:7',
  minor: '1:maj ♭2:maj 2:m 4:maj 4:7 6:m7b5',
};

/** Whether the key's own triad on this step is a minor one. */
export const isMinorStep = (mode: Mode, degree: Degree): boolean => (mode === 'major' ? ['2', '3', '6'] : ['1', '4', '5']).includes(degree);

/** The degree that lies `up` above another one. */
export function above(degree: Degree, up: Degree): Degree {
  const step = ((Number(degree.slice(-1)) + Number(up.slice(-1)) - 2) % 7) + 1;
  const alter = ((semitonesOf(degree) + semitonesOf(up) - semitonesOf(String(step)) + 18) % 12) - 6;
  return `${{ '-2': '♭♭', '-1': '♭', 0: '', 1: '♯', 2: '𝄪' }[alter]}${step}`;
}

function list(mode: Mode): Entry[] {
  const steps = STEPS[mode];
  const stepOf = (degree: Degree) => Number(degree.slice(-1));
  const own = (group: Group, degree: Degree, type: string): Entry => ({ group, degree, type, roman: romanOf(degree, chordType(type), isMinorStep(mode, degree) && !(mode === 'minor' && degree === '5')), step: stepOf(degree) });
  const read = (group: Group, text: string) => text.split(' ').map((pair) => own(group, ...(pair.split(':') as [string, string])));

  const triads = chordsOf(mode, 3);
  const all = [
    ...triads.map((c) => own('main', c.degree, c.type!.id)),
    ...chordsOf(mode, 4).map((c) => own('seventh', c.degree, c.type!.id)),
    ...steps.flatMap((degree, i) => COLORS[mode === 'major' ? i : (i + 5) % 7].map((type) => own('color', degree, type))),
    ...(mode === 'minor' ? read('raised', RAISED) : read('blues', '1:7 4:7')),
    ...read('borrowed', BORROWED[mode]),
  ];
  // only major and minor chords can be led to: nothing comes to rest on a diminished one
  for (const { degree, type } of triads.filter((c) => c.type!.id !== 'dim')) {
    // in a minor key the dominant is the major chord on 5, so that is where V7/V leads
    const to = degree === '5' ? 'V' : romanOf(degree, type!);
    const home = degree === '1';
    const toward = (group: Group, up: Degree, type: string, roman: string): Entry => ({ group, degree: above(degree, up), type, roman: home ? roman : `${roman}/${to}`, step: stepOf(degree), target: degree });
    all.push(toward('leads', '5', '7', 'V7'), toward('leads', '7', 'dim7', 'vii°7'), toward('further', '♭2', '7', 'subV7'));
  }
  if (mode === 'major') all.push(own('further', '♭2', 'maj'), own('further', '5', 'aug'));
  return all;
}

const LISTS: Record<Mode, readonly Entry[]> = { major: list('major'), minor: list('minor') };
export const paletteOf = (mode: Mode): readonly Entry[] => LISTS[mode];
export const entriesIn = (mode: Mode, group: Group): Entry[] => LISTS[mode].filter((e) => e.group === group);
/**
 * An entry as a chord. What a major key borrows is written like in the minor key
 * that it comes from: D♭ major takes E and A from C♯ minor. A substitute isn't
 * written as C♭7 or F♭7, unless that note is in the key.
 */
export function entryChord(key: Key, e: Pick<Entry, 'degree' | 'type' | 'group'>): Chord {
  if (e.group === 'borrowed' && key.mode === 'major' && e.type !== '7b9') return chordAt(parallelOf(key), e.degree, e.type);
  const c = chordAt(key, e.degree, e.type);
  return e.group === 'further' && e.type === '7' && /^[CF]♭$/.test(c.root) && !keyNotes(key).includes(c.root) ? chordOn(pitchOf(c.root), e.type) : c;
}

/** How many semitones above the home note a degree is, 0 to 11. */
export const awayOf = (degree: Degree): number => (semitonesOf(degree) + 12) % 12;
/** Where a chord of any kind stands in a key: the first entry on the same root with the same kind, or else null. */
export function findEntry(key: Key, c: Chord): Entry | null {
  const away = (pitchOf(c.root) - pitchOf(key.tonic) + 12) % 12;
  return LISTS[key.mode].find((e) => awayOf(e.degree) === away && e.type === c.type.id) ?? null;
}
