/** What the address asks for, when another page of the site sends someone here to play something. */
import { chordsFromHash } from '../harmonizer/address';
import { guessKeys } from '../harmony/guess-key';
import { jamFromHash } from '../harmony/links';
import { pitchOf, type NoteName } from '../harmony/notes';
import { byId } from '../progressions/related';
import { fill, jamOf, keyFor, keyOf, slotOf, type Jam } from './jam';
import { TEMPO } from './text';

export interface Asked {
  jam: Jam;
  home: NoteName;
  /** The tempo that it had there. */
  bpm?: number;
}

/** A progression of the site, or the chords that someone has put together on the Harmonizer's page, a bar each. Null if the address is about something else. */
export function askedFor(hash: string): Asked | null {
  const one = jamFromHash(hash);
  if (one) {
    const progression = byId(one.progression);
    if (!progression) return null;
    const jam = jamOf(progression);
    return { jam, home: keyOf(jam, pitchOf(one.home)).tonic, bpm: Math.min(TEMPO.most, Math.max(TEMPO.least, one.bpm)) };
  }
  const asked = chordsFromHash(hash);
  if (!asked) return null;
  const { chords, key } = asked;
  const at = key ?? keyFor(guessKeys(chords)[0], chords);
  return { jam: { mode: at.mode, per: 4, bars: chords.map((c) => fill(slotOf(at, c), 4)) }, home: at.tonic };
}
