/** Under which name a song has each of its chords: the one that its key gives it, or that the chord after it asks for. */
import { chord, chordOn, over, type Chord } from '../harmony/chords';
import { keyNotes, keysOn, type Key } from '../harmony/keys';
import { noteAt, pitchOf } from '../harmony/notes';
import { kindOf } from '../harmony/songs';
import { isOdd, spelledIn } from '../harmony/suggest';

/** F♯7 before Bm, also in F major, where it would be G♭7 by itself. And no root like E♯ or F𝄪, unless the key has that note. */
export function nameIn(key: Key, c: Chord, next: Chord | null = null): Chord {
  const isOut = (root: string) => isOdd(root) && !keyNotes(key).includes(root);
  const up = next ? (pitchOf(next.root) - pitchOf(c.root) + 12) % 12 : 0;
  const kind = kindOf(c) ?? '';
  if (next && ((up === 5 && ['major', 'dominant'].includes(kind)) || (up === 1 && kind === 'diminished'))) {
    const root = noteAt(next.root, up === 5 ? '5' : '7');
    if (!isOut(root)) return chord(root, c.type);
  }
  const usual = spelledIn(key, c);
  return isOut(usual.root) ? chordOn(pitchOf(c.root), c.type) : usual;
}
/** All chords of a song, from the last one to the first. */
export function namesIn(key: Key, chords: readonly (Chord | null)[]): (Chord | null)[] {
  const out = [...chords];
  for (let i = out.length - 1; i >= 0; i--) {
    const c = out[i];
    if (!c) continue;
    const { bass, ...plain } = c;
    const named = nameIn(key, plain, out[i + 1]);
    out[i] = bass ? over(named, pitchOf(bass.note)) : named;
  }
  return out;
}
/** E♭ minor or D♯ minor: the one that has more of the chords under the name that they came with. */
export function keyLike(key: Key, chords: readonly Chord[]): Key {
  const agree = (k: Key) => namesIn(k, chords).filter((c, i) => c!.root === chords[i].root).length;
  return keysOn(pitchOf(key.tonic), key.mode).reduce((a, b) => (agree(b) > agree(a) ? b : a));
}
