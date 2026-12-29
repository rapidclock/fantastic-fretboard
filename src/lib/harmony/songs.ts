/**
 * How usual a chord is in a key, counted in real songs. See
 * scripts/build-song-chords.py for where the songs come from and what the
 * letters in the data mean.
 */
import { MAJOR_SONGS, MINOR_SONGS } from '../../data/song-chords';
import { chord, type Chord } from './chords';
import type { Key, Mode } from './keys';
import { pitchOf } from './notes';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuv';
const SONGS: Record<Mode, readonly string[]> = { major: MAJOR_SONGS.split(' '), minor: MINOR_SONGS.split(' ') };
export const SONG_COUNT = SONGS.major.length + SONGS.minor.length;

type Kind = 'major' | 'dominant' | 'minor' | 'diminished';
const KINDS: readonly Kind[] = ['major', 'dominant', 'minor', 'diminished'];

/** The kinds that the songs were sorted into. Chords without a third say nothing about their kind. */
export function kindOf(c: Chord): Kind | null {
  const has = (d: string) => c.type.formula.includes(d);
  if (has('♭3')) return has('♭5') ? 'diminished' : 'minor';
  if (!has('3')) return null;
  return has('♭7') ? 'dominant' : 'major';
}
const letter = (away: number, kind: Kind) => LETTERS[away * 4 + KINDS.indexOf(kind)];
/**
 * The letters that count as this chord. A song that has G7 also has G in it, so
 * either counts for G. Only G7 and its richer forms count for G7.
 */
export function lettersOf(key: Key, c: Chord): string {
  const kind = kindOf(c);
  const away = (pitchOf(c.root) - pitchOf(key.tonic) + 12) % 12;
  if (!kind) return '';
  return kind === 'major' ? letter(away, 'major') + letter(away, 'dominant') : letter(away, kind);
}
/** The plainest chord that counts the same: G for Gmaj7, and G7 for G13. */
export function countedAs(c: Chord): Chord {
  const kind = kindOf(c);
  return kind ? chord(c.root, { major: 'maj', dominant: '7', minor: 'm', diminished: 'dim' }[kind]) : c;
}
const uses = (song: string, letters: string) => [...letters].some((l) => song.includes(l));

/** Fewer songs than this say too little about a combination. */
const ENOUGH = 30;
export interface Company {
  /** Out of 100 songs, how many have this chord. */
  share(c: Chord): number;
  /** The given chords that the counted songs all have. Empty if all songs in this kind of key are counted. */
  having: Chord[];
}
/** Looks at the songs in this kind of key that have all of these chords, or at all of them when those are too few. */
export function songsWith(key: Key, chords: readonly Chord[] = []): Company {
  const counted = chords.filter(kindOf);
  const wanted = counted.map((c) => lettersOf(key, c));
  const those = SONGS[key.mode].filter((song) => wanted.every((w) => uses(song, w)));
  const having = those.length >= ENOUGH ? counted : [];
  const songs = having.length ? those : SONGS[key.mode];
  return {
    having,
    share(c) {
      const letters = lettersOf(key, c);
      return (100 * songs.filter((song) => uses(song, letters)).length) / songs.length;
    },
  };
}

/** Chances for guessing a key: how likely a song in it has this very kind of chord. Never zero. */
export function chance(key: Key, c: Chord): number {
  const kind = kindOf(c);
  if (!kind) return 1;
  const own = letter((pitchOf(c.root) - pitchOf(key.tonic) + 12) % 12, kind);
  const songs = SONGS[key.mode];
  return (songs.filter((song) => song.includes(own)).length + 0.5) / (songs.length + 1);
}
/** What part of all songs is in this kind of key. */
export const partOf = (mode: Mode): number => SONGS[mode].length / SONG_COUNT;
