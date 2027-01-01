/**
 * Which keys a few chords could be in, likeliest first. It asks how often songs
 * in each key have these chords, and adds weight for starting on the home chord
 * and for chords that are fully inside the key. Tried on the songs themselves,
 * with the first one to six different chords of each: the first guess was right
 * for 72 to 74 in 100, and the first four held the right key for 91 to 93.
 */
import type { Chord } from './chords';
import { keyNotes, keysOn, type Key, type Mode } from './keys';
import { pitchOf } from './notes';
import { chance, kindOf, partOf } from './songs';

const STARTS_HOME = 1.5;
/** A chord with a major 7 at the end is a place to rest, as in Dm7 D♭7 Cmaj7. The songs don't tell its weight, because their major 7ths aren't counted. */
const ENDS_HOME = 0.5;
/** It isn't the dominant, either: only 2 of 100 songs of the McGill Billboard collection in a major key have one on the 5. */
const MAJ7_ON_5 = 0.02;
const isMaj7 = (c: Chord) => kindOf(c) === 'major' && c.type.formula.includes('7');
/** Diminished chords and chords without a third are too rare in the songs, or not counted, so the scale says more. */
const inside = (c: Chord) => (['major', 'minor'].includes(kindOf(c) ?? '') ? 0.5 : 1);

function fits(key: Key, c: Chord): boolean {
  const scale = new Set(keyNotes(key).map(pitchOf));
  const raised = (pitchOf(key.tonic) + 11) % 12;
  const notes = c.notes.map(pitchOf);
  if (notes.every((n) => scale.has(n))) return true;
  // in a minor key the dominant and the chord on the raised 7 count as inside
  return key.mode === 'minor' && [7, 11].includes((pitchOf(c.root) - pitchOf(key.tonic) + 12) % 12) && notes.every((n) => scale.has(n) || n === raised);
}

export function guessKeys(chords: readonly Chord[]): Key[] {
  if (!chords.length) return [];
  const different = chords.filter((c, i) => chords.findIndex((o) => pitchOf(o.root) === pitchOf(c.root) && kindOf(o) === kindOf(c)) === i);
  const [first] = chords;
  const last = chords[chords.length - 1];
  const scored = (['major', 'minor'] as Mode[]).flatMap((mode) =>
    // up from the first chord, so that the same chords in another key keep their order when two keys fit as well
    Array.from({ length: 12 }, (_, up) => {
      const pitch = (pitchOf(first.root) + up) % 12;
      const key = keysOn(pitch, mode)[0];
      let score = Math.log(partOf(mode)) / 2;
      for (const c of different) score += Math.log(isMaj7(c) && (pitchOf(c.root) - pitch + 12) % 12 === 7 ? MAJ7_ON_5 : chance(key, c)) + (fits(key, c) ? inside(c) : 0);
      if (chords.length > 1 && mode === 'major' && isMaj7(last) && pitchOf(last.root) === pitch) score += ENDS_HOME;
      const kind = kindOf(first);
      // a dominant 7 is at home in the blues, but more often it leads home
      if (pitchOf(first.root) === pitch && (kind === null || kind === mode)) score += STARTS_HOME;
      else if (pitchOf(first.root) === pitch && kind === 'dominant' && mode === 'major') score += STARTS_HOME / 2;
      return { key, score: Math.round(score * 1e9) };
    }),
  );
  return scored.sort((a, b) => b.score - a.score).map((s) => s.key);
}
