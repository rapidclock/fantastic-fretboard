/** What is on the Harmonizer page, and the address that brings it back. */
import type { Chord } from '../harmony/chords';
import { keyFromHash, keyHash, type Key } from '../harmony/keys';
import { chordFromHash, chordHash } from '../harmony/links';

export const MOST_CHORDS = 8;
export interface Picked {
  chords: Chord[];
  /** The key that was picked for the chords by hand. Without one the page guesses. */
  key: Key | null;
}
export interface State {
  view: 'key' | 'chords';
  /** The key whose chords are on show, if the address names one. */
  key: Key | null;
  /** The chords that were picked. Null if the address says nothing about them. */
  picked: Picked | null;
}

const PREFIX = '#chord=';
/** "#chords=A-m.F-maj", or "#chords=A-m.F-maj&key=A-minor" with a key picked by hand. */
export const chordsHash = ({ chords, key }: Picked): string => `#chords=${chords.map((c) => chordHash(c).slice(PREFIX.length)).join('.')}${key ? `&${keyHash(key).slice(1)}` : ''}`;
/** What is kept for the next visit: "#key=C-major" and, although they aren't on show, the chords. */
export const keptHash = (key: Key, picked: Picked): string => keyHash(key) + (picked.chords.length ? `&${chordsHash(picked).slice(1)}` : '');

function pickedFrom(text: string): Picked | null {
  const [whole, list, rest] = /^chords=([\w.-]*)(?:&(key=[\w-]+))?$/.exec(text) ?? [];
  if (whole === undefined) return null;
  const chords = list.split('.').filter(Boolean).slice(0, MOST_CHORDS).map((one) => chordFromHash(PREFIX + one));
  if (!chords.every((c): c is Chord => !!c && !c.bass)) return null;
  return { chords, key: rest ? keyFromHash(`#${rest}`) : null };
}
export function stateOf(hash: string): State | null {
  const [, first, rest] = /^(#key=[\w-]+)(?:&(.+))?$/.exec(hash) ?? [];
  if (first) {
    const key = keyFromHash(first);
    const picked = rest ? pickedFrom(rest) : null;
    return key && (picked || !rest) ? { view: 'key', key, picked } : null;
  }
  const picked = hash.startsWith('#') ? pickedFrom(hash.slice(1)) : null;
  return picked && { view: 'chords', key: null, picked };
}
