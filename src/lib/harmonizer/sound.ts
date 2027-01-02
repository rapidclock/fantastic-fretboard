/** A press plays what was pressed: one chord, or one note. Chords in a row are only for Play. */
import { play, silence, wakeAudio } from '../audio';
import { strumFrets } from '../chord-card';
import type { Frets } from '../harmony/shapes';

export interface Step {
  /** Which place of the song it is. */
  at: number;
  frets: Frets;
}
let turn = 0;
/** Stops everything, also what was still to come. */
export function hush(): void {
  turn++;
  silence();
}
/** One note, as it is pressed. */
export function pluck(string: number, fret: number): void {
  hush();
  wakeAudio();
  void play(string, fret);
}
/** Plays chords one after another, each for so long. Says whether it got to the end, and wasn't stopped or followed by something else. */
export async function hear(steps: readonly Step[], ms: number, onStep: (at: number) => void): Promise<boolean> {
  hush();
  const mine = turn;
  for (const { at, frets } of steps) {
    onStep(at);
    await strumFrets(frets); // the first one may have to wait for its sound
    if (mine !== turn) return false;
    await new Promise((done) => setTimeout(done, ms));
    if (mine !== turn) return false;
  }
  return true;
}
