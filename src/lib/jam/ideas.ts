/** What could go there: see ../harmony/suggest.ts */
import { symbolOf, type Chord } from '../harmony/chords';
import type { Key } from '../harmony/keys';
import { companionsOf, swapsFor, type Idea } from '../harmony/suggest';
import { chordOf, slotOf } from './jam';

/** The chord as it is called in the chart. */
export const named = (key: Key, c: Chord): Chord => chordOf(key, slotOf(key, c));
/**
 * In place of the chosen chord, or beside all the others. A few of them have other names there than in the chart,
 * such as F♯m in D♭ major, which is G♭m here. The reason would speak of notes that G♭m doesn't have, so those are left out.
 */
export function ideasFor(key: Key, chosen: Chord | null, chords: readonly Chord[]): Idea[] {
  const ideas = chosen ? swapsFor(key, chosen).filter(({ closeness }) => closeness !== 'color') : chords.length ? companionsOf(key, chords).ideas : [];
  return ideas.filter(({ chord }) => symbolOf(named(key, chord)) === symbolOf(chord));
}
