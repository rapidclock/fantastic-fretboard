/** Chords in an address: "#chords=A-m.F-maj", with "D-maj-Fs" for D/F♯. What they are in can follow, as in "&key=A-minor". */
import type { Chord } from '../harmony/chords';
import { keyFromHash, keyHash, type Key } from '../harmony/keys';
import { chordFromHash, chordHash } from '../harmony/links';

/** As many as a jam has bars, because each chord gets a bar there. */
export const MOST_CHORDS = 64;
export interface Chords {
  chords: Chord[];
  key?: Key | null;
}

const PREFIX = '#chord=';
/** "A-m", "D-maj-Fs" */
export const shortFor = (c: Chord): string => chordHash(c).slice(PREFIX.length);
export const chordFor = (short: string): Chord | null => chordFromHash(PREFIX + short);

export const chordsHash = ({ chords, key }: Chords): string => `#chords=${chords.map(shortFor).join('.')}${key ? `&${keyHash(key).slice(1)}` : ''}`;
/** Null unless there is at least one, and each of them exists. */
export function chordsFromHash(hash: string): Chords | null {
  const [, list = '', key] = /^#chords=([\w.-]+)(?:&(key=[\w-]+))?$/.exec(hash) ?? [];
  const chords = list.split('.').filter(Boolean).slice(0, MOST_CHORDS).map(chordFor);
  return chords.length && chords.every((c): c is Chord => !!c) ? { chords, key: key ? keyFromHash(`#${key}`) : null } : null;
}
