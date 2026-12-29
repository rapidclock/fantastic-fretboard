/** Which chords of a key the circle of fifths shows, and where they are on it. */
import type { Chord } from '../harmony/chords';
import type { Key } from '../harmony/keys';
import { pitchOf } from '../harmony/notes';
import { entriesIn, type Entry } from '../harmony/palette';
import { kindOf } from '../harmony/songs';
import { placeOf } from './draw';

/** The chords that the circle shows for a key: the seven of its scale, and the dominant 7. A minor key also borrows its major dominant. */
export function chordsOn(key: Key): Entry[] {
  const main = entriesIn(key.mode, 'main');
  if (key.mode === 'major') return [...main, entriesIn('major', 'seventh').find((e) => e.degree === '5')!];
  return [...main, ...entriesIn('minor', 'raised').filter((e) => e.degree === '5' && e.type !== '7b9')];
}
export type Ring = 'major' | 'minor' | 'dim';
export const ringOf = (c: Chord): Ring => ({ major: 'major', dominant: 'major', minor: 'minor', diminished: 'dim' } as const)[kindOf(c)!];
/** The spoke that a chord is on. Each spoke starts at its major key, a minor chord sits with its relative major, and a diminished one with the key that it is the 7 of. */
export const spokeOf = (c: Chord) => placeOf((pitchOf(c.root) + { major: 0, minor: 3, dim: 1 }[ringOf(c)]) % 12);
