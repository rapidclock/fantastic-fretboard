/** What the address asks for, when another page of the site sends someone here to play something. */
import { stateOf } from '../harmonizer/state';
import { guessKeys } from '../harmony/guess-key';
import { jamFromHash } from '../harmony/links';
import { pitchOf } from '../harmony/notes';
import { byId } from '../progressions/related';
import { fill, jamOf, slotOf, type Jam } from './jam';
import { TEMPO } from './text';

export interface Asked {
  jam: Jam;
  home: number;
  /** The tempo that it had there. */
  bpm?: number;
}

/** A progression of the site, or the chords that someone has put together on the Harmonizer's page, a bar each. Null if the address is about something else. */
export function askedFor(hash: string): Asked | null {
  const one = jamFromHash(hash);
  if (one) {
    const progression = byId(one.progression);
    return progression ? { jam: jamOf(progression), home: pitchOf(one.home), bpm: Math.min(TEMPO.most, Math.max(TEMPO.least, one.bpm)) } : null;
  }
  const { chords = [], key = null } = stateOf(hash)?.picked ?? {};
  if (!chords.length) return null;
  const at = key ?? guessKeys(chords)[0];
  return { jam: { mode: at.mode, per: 4, bars: chords.map((c) => fill(slotOf(at, c), 4)) }, home: pitchOf(at.tonic) };
}
