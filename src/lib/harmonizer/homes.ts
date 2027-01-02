/**
 * Where a song could come to rest, from its chords and its tune. This is music theory alone, and nothing here counts
 * songs. A key gains by every chord that is made of its notes, and loses by every one that isn't: a little where theory
 * can say what that chord does there, more where it can't. A dominant 7 on the 5 counts twice, because no other key has
 * it there. The first chord is often home.
 */
import type { Chord } from '../harmony/chords';
import { keyNotes, keysOn, parallelOf, type Key, type Mode } from '../harmony/keys';
import { pitchOf } from '../harmony/notes';
import { kindOf } from '../harmony/songs';
import { readIn } from '../harmony/why';

const IN_KEY = 1;
const ITS_DOMINANT = 1;
const EXPLAINED = -0.5;
const STRANGE = -2;
const STARTS_HOME = 1.5;
const ENDS_HOME = 0.5;
const COMES_HOME = 0.5;
/** Two chords say little: either one could be home. */
const SECOND = 0.5;
const STRAY_NOTE = -0.5;
/** A key that is no further behind than this could be home as well. */
const CLOSE = 1;
/** More than this many would help nobody. */
const MOST = 4;

const MODES: readonly Mode[] = ['major', 'minor'];
const above = (key: Key, c: Chord) => (pitchOf(c.root) - pitchOf(key.tonic) + 12) % 12;
const isMadeOf = (notes: readonly string[], c: Chord, more: readonly number[] = []): boolean => {
  const has = new Set([...notes.map(pitchOf), ...more]);
  return c.notes.every((n) => has.has(pitchOf(n)));
};
/** Made of the key's own notes. In a minor key the dominant and the chord on the raised 7 are too. */
function fits(key: Key, c: Chord): boolean {
  if (isMadeOf(keyNotes(key), c)) return true;
  return key.mode === 'minor' && [7, 11].includes(above(key, c)) && isMadeOf(keyNotes(key), c, [(pitchOf(key.tonic) + 11) % 12]);
}
/** From the scale with the same home note, or on its way to one of the key's chords. */
function isExplained(key: Key, c: Chord): boolean {
  if (isMadeOf(keyNotes(parallelOf(key)), c)) return true;
  const { entry } = readIn(key, c);
  return entry?.group === 'leads' || (entry?.group === 'further' && entry.target === '1');
}
/** On the home note, and nothing about it speaks against being home. */
const isHome = (key: Key, c: Chord): boolean => above(key, c) === 0 && [null, key.mode, ...(key.mode === 'major' ? ['dominant'] : [])].includes(kindOf(c));

/** In the blues the home chord and the one on the 4 both have a dominant 7, and neither has to lead anywhere. */
export function isBlues(key: Key, chords: readonly Chord[]): boolean {
  const has = (up: number) => chords.some((c) => above(key, c) === up && kindOf(c) === 'dominant');
  return key.mode === 'major' && has(0) && has(5);
}

function scored(chords: readonly Chord[]): { key: Key; score: number }[] {
  const different = chords.filter((c, i) => chords.findIndex((o) => pitchOf(o.root) === pitchOf(c.root) && o.type.id === c.type.id) === i);
  const first = chords[0];
  const last = chords[chords.length - 1];
  return (
    MODES.flatMap((mode) =>
      // up from the first chord, so that the same chords in another key keep their order when two keys fit as well
      Array.from({ length: 12 }, (_, up) => {
        const key = keysOn((pitchOf(first.root) + up) % 12, mode)[0];
        const blues = isBlues(key, chords);
        let score = 0;
        for (const c of different) {
          const isDominant = kindOf(c) === 'dominant';
          if (blues && isDominant && [0, 5].includes(above(key, c))) score += IN_KEY;
          else if (fits(key, c)) score += IN_KEY + (isDominant && above(key, c) === 7 ? ITS_DOMINANT : 0);
          else score += isExplained(key, c) ? EXPLAINED : STRANGE;
        }
        if (isHome(key, first)) score += STARTS_HOME;
        if (chords.length > 2 && isHome(key, last)) score += ENDS_HOME;
        if (chords.some((c, i) => above(key, c) === 7 && ['major', 'dominant'].includes(kindOf(c) ?? '') && chords[i + 1] && isHome(key, chords[i + 1]))) score += COMES_HOME;
        return { key, score, isFirst: isHome(key, first) };
      }),
    )
      // where two keys fit as well, the first chord decides
      .sort((a, b) => b.score - a.score || Number(b.isFirst) - Number(a.isFirst))
  );
}
/** How many of the chords the key can hold: all of them in a blues. */
function held(key: Key, chords: readonly Chord[]): number {
  const blues = isBlues(key, chords);
  return chords.filter((c) => fits(key, c) || (blues && kindOf(c) === 'dominant' && [0, 5].includes(above(key, c)))).length;
}

/** A piece of the song: a chord, or none yet, and the notes of the tune over it. */
export interface Piece {
  chord: Chord | null;
  tune: readonly number[];
}
/** Notes of the tune that a key doesn't have. A minor key can raise its 6 and 7. */
function strays(key: Key, tune: readonly number[]): number {
  const own = new Set(keyNotes(key).map(pitchOf));
  const home = pitchOf(key.tonic);
  if (key.mode === 'minor') own.add((home + 9) % 12).add((home + 11) % 12);
  return tune.filter((p) => !own.has(p)).length;
}

/** The keys whose home chord the song could come to rest on, best first. Only one where that is clear, and none where the song says too little. */
export function homesOf(pieces: readonly Piece[]): Key[] {
  const chords = pieces.flatMap(({ chord }) => chord ?? []);
  // what a chord holds itself has been counted with the chord
  const tune = [...new Set(pieces.flatMap(({ chord, tune }) => tune.filter((p) => !chord?.notes.some((n) => pitchOf(n) === p))))];
  if (!chords.length) {
    const fit = MODES.flatMap((mode) => Array.from({ length: 12 }, (_, p) => keysOn(p, mode)[0])).filter((key) => !strays(key, tune));
    return tune.length && fit.length <= MOST ? fit : [];
  }
  const second = chords.length === 2 ? chords[1] : null;
  const all = scored(chords)
    .map(({ key, score }) => ({ key, score: score + strays(key, tune) * STRAY_NOTE + (second && isHome(key, second) ? SECOND : 0), held: held(key, chords) }))
    .sort((a, b) => b.score - a.score);
  return all
    .filter((k) => k.score >= all[0].score - CLOSE)
    .slice(0, MOST)
    .sort((a, b) => b.held - a.held || b.score - a.score)
    .map((k) => k.key);
}
