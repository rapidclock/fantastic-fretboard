/** Major and minor keys, how they are spelled, and what they have to do with each other. */
import { chord, chordOn, type Chord, type ChordType } from './chords';
import { noteAt, pitchOf, semitonesOf, type Degree, type NoteName } from './notes';
import { MAJOR_KEYS, MINOR_KEYS, scaleNotes, signatureOf } from './scales';
import type { PitchClass } from '../theory';

export type Mode = 'major' | 'minor';
export interface Key {
  tonic: NoteName;
  mode: Mode;
}
export const keyName = (k: Key): string => `${k.tonic} ${k.mode}`;
export const sameKey = (a: Key, b: Key): boolean => a.tonic === b.tonic && a.mode === b.mode;

/** Sharps in the key's signature. A negative number counts flats. */
export const sharpsOf = (k: Key): number => signatureOf(k.mode === 'major' ? k.tonic : noteAt(k.tonic, '♭3'));

/** The ways to write the key on a pitch: the one with the fewest signs first, and F♯ before G♭. */
export const keysOn = (pitch: PitchClass, mode: Mode): Key[] =>
  (mode === 'major' ? MAJOR_KEYS : MINOR_KEYS)
    .filter((tonic) => pitchOf(tonic) === pitch)
    .map((tonic) => ({ tonic, mode }))
    .sort((a, b) => Math.abs(sharpsOf(a)) - Math.abs(sharpsOf(b)) || sharpsOf(b) - sharpsOf(a));

/** The key with the same notes: A minor for C major. */
export const relativeOf = (k: Key): Key => (k.mode === 'major' ? { tonic: noteAt(k.tonic, '6'), mode: 'minor' } : { tonic: noteAt(k.tonic, '♭3'), mode: 'major' });
/** The key with the same home note: C minor for C major. For D♭ major that is written C♯ minor. */
export function parallelOf(k: Key): Key {
  const keys = keysOn(pitchOf(k.tonic), k.mode === 'major' ? 'minor' : 'major');
  return keys.find((other) => other.tonic === k.tonic) ?? keys[0];
}
export const keyNotes = (k: Key): NoteName[] => scaleNotes(k.tonic, k.mode);

/**
 * A chord on a step of the key, spelled in the key: A♭ and not G♯ for the ♭6 of
 * C, and F𝄪 for the raised 7 of G♯ minor. Where that would need a root with a
 * double flat, or a note with three signs, the chord gets its everyday name, as
 * a songbook would write it.
 */
export function chordAt(k: Pick<Key, 'tonic'>, degree: Degree, type: ChordType | string): Chord {
  try {
    const root = noteAt(k.tonic, degree);
    if (!root.endsWith('♭♭')) return chord(root, type);
  } catch {} // three signs
  return chordOn((pitchOf(k.tonic) + semitonesOf(degree)) % 12, type);
}

const PLAIN: Record<string, string> = { '♭': 'b', '♯': 's' };
/** "#key=Fs-minor", for addresses that open a page in a key. */
export const keyHash = (k: Key): string => `#key=${k.tonic.replace(/[♭♯]/g, (s) => PLAIN[s])}-${k.mode}`;
export function keyFromHash(hash: string): Key | null {
  const [, letter, sign, mode] = /^#key=([A-G])([bs]?)-(major|minor)$/.exec(hash) ?? [];
  if (!letter) return null;
  const key: Key = { tonic: letter + ({ b: '♭', s: '♯' }[sign] ?? ''), mode: mode as Mode };
  return (mode === 'major' ? MAJOR_KEYS : MINOR_KEYS).includes(key.tonic) ? key : null;
}
