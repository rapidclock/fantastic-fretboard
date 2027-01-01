/** The twelve keys, and how a progression's chords are named in each of them. */
import type { Progression } from '../../data/progressions';
import { chord, over, type Chord } from '../harmony/chords';
import { noteAt, pitchOf } from '../harmony/notes';
import { changesOf } from './related';
import type { Numeral } from './roman';

/** The names of each home note, C first. The usual one comes first. */
const HOMES: { major: string[]; minor: string[] }[] = [
  { major: ['C'], minor: ['C'] },
  { major: ['D♭', 'C♯'], minor: ['C♯'] },
  { major: ['D'], minor: ['D'] },
  { major: ['E♭'], minor: ['D♯', 'E♭'] },
  { major: ['E'], minor: ['E'] },
  { major: ['F'], minor: ['F'] },
  { major: ['F♯', 'G♭'], minor: ['F♯'] },
  { major: ['G'], minor: ['G'] },
  { major: ['A♭'], minor: ['G♯', 'A♭'] },
  { major: ['A'], minor: ['A'] },
  { major: ['B♭'], minor: ['B♭'] },
  { major: ['B'], minor: ['B'] },
];

/** What the key buttons say. A black key has two names, because C♯ minor and D♭ major start on the same note. */
export const KEYS: { home: number; label: string[]; spoken: string }[] = [
  ['C'], ['C♯', 'D♭'], ['D'], ['D♯', 'E♭'], ['E'], ['F'], ['F♯', 'G♭'], ['G'], ['G♯', 'A♭'], ['A'], ['A♯', 'B♭'], ['B'],
].map((label, home) => ({
  home,
  label,
  spoken: label.map((name) => name.replace('♯', ' sharp').replace('♭', ' flat')).join(' or '),
}));

const DOUBLE = 9;
/** Letters that need a second look: C♭ and E♯ cost more than F♯, and a double sign costs most. */
const cost = (name: string): number =>
  name.length === 1 ? 0 : name.length > 2 || /𝄫|𝄪/.test(name) ? DOUBLE : /^(C♭|F♭|E♯|B♯)$/.test(name) ? 2 : 1;

const notesIn = (progression: Progression, home: string) =>
  changesOf(progression).flatMap(({ degree, bass }) => [degree, ...(bass ? [bass] : [])]).map((degree) => noteAt(home, degree));

/**
 * The home note's name for this progression. D♭ major is the usual name, but
 * its ♭VI would be B double flat, so there the easier C♯ is used. A minor key
 * is named like its relative major, D♯ minor like F♯ major, unless that needs a
 * double sign.
 */
export function homeName(progression: Progression, home: number): string {
  const names = HOMES[((home % 12) + 12) % 12][progression.mode];
  const costs = (name: string) => notesIn(progression, name).map(cost);
  if (progression.mode === 'minor') return names.find((name) => Math.max(...costs(name)) < DOUBLE) ?? names[0];
  const total = (name: string) => costs(name).reduce((sum, one) => sum + one, 0);
  return names.reduce((best, name) => (total(name) < total(best) ? name : best));
}

export const chordIn = (home: string, numeral: Numeral): Chord => chord(noteAt(home, numeral.degree), numeral.quality);
export const bassIn = (home: string, numeral: Numeral): string | undefined => (numeral.bass ? noteAt(home, numeral.bass) : undefined);
/** The chord over its own bass note, if it has one. */
export const wholeIn = (home: string, numeral: Numeral): Chord => {
  const bass = bassIn(home, numeral);
  return bass ? over(chordIn(home, numeral), pitchOf(bass)) : chordIn(home, numeral);
};
