/** Plays the notes of an interval, and finds two strings for them. */
import { play, preload, silence, wakeAudio, whenAudible } from '../audio';
import { pitchOf, type NoteName } from '../harmony/notes';
import { LAST_FRET, OPEN_STRINGS } from '../theory';

export type Spot = readonly [string: number, fret: number];
export type Pair = readonly [Spot, Spot];

export interface Note {
  spot: Spot;
  /** Milliseconds after the first one. */
  at: number;
}
let waiting: ReturnType<typeof setTimeout>[] = [];
let turn = 0;
/** What the notes that play now want to do once they are over. */
let over: (() => void) | undefined;
/** Leaves out the notes that were still to come. */
export function drop(): void {
  turn++;
  waiting.forEach(clearTimeout);
  waiting = [];
  const done = over;
  over = undefined;
  done?.();
}
/** Stops what plays, and what was still to come. */
export function hush(): void {
  drop();
  silence();
}
/** How long the first note waits for the recordings of all of them, in milliseconds. */
const PATIENCE = 700;
/**
 * Waits for the recordings of notes that belong together. On a slow connection
 * each would arrive in its own time, and the first could sound together with the
 * second. Gives the voice for all of them, or they would sound like two instruments.
 */
export async function voiceFor(spots: readonly Spot[]): Promise<'acoustic' | 'clean'> {
  const late = new Promise<false>((done) => setTimeout(done, PATIENCE, false));
  const got = await Promise.all(spots.map((spot) => Promise.race([preload(...spot), late])));
  await whenAudible();
  return got.every(Boolean) ? 'acoustic' : 'clean';
}
/**
 * Plays a few notes. Call it from a press, or browsers keep it silent. `each`
 * hears of every note as it sounds. `end` is called once, a little after the
 * last note or when something else takes over. With `alone` each note stops the
 * one before it, also on another string.
 */
export async function playNotes(notes: readonly Note[], each?: (index: number) => void, end?: () => void, alone = false): Promise<void> {
  wakeAudio();
  hush();
  const mine = turn;
  over = end;
  const voice = await voiceFor(notes.map(({ spot }) => spot));
  if (mine !== turn) return;
  waiting = notes.map(({ spot, at }, i) => setTimeout(() => {
    if (alone) silence();
    void play(...spot, voice);
    each?.(i);
  }, at));
  waiting.push(setTimeout(drop, Math.max(...notes.map(({ at }) => at)) + 1700));
}
/** Plays spots of the neck one after the other, or together with a gap of 0 seconds. */
export const hear = (spots: readonly Spot[], gap: number, each?: (spot: Spot) => void): void =>
  void playNotes(spots.map((spot, i) => ({ spot, at: i * gap * 1000 })), (i) => each?.(spots[i]));

const [LOW_E, LOW_A] = OPEN_STRINGS;
const HIGHEST = OPEN_STRINGS[5] + LAST_FRET;
const above = (open: number, from: NoteName): number => open + ((pitchOf(from) - open) % 12 + 12) % 12;
/** The pitch that a root is played at: on the A string, up to its fret 11. */
export const lowOf = (from: NoteName): number => above(LOW_A, from);
/** Every place of a pitch on the neck. */
export const spotsOf = (midi: number, last = LAST_FRET): Spot[] => OPEN_STRINGS.map((open, s): Spot => [s, midi - open]).filter(([, fret]) => fret >= 0 && fret <= last);

/** Two pitches on two different strings, so that both can ring, and as close together as they come. */
export function pairOn(low: number, semis: number): Pair {
  const all = spotsOf(low).flatMap((a) => spotsOf(low + semis).filter((b) => b[0] !== a[0]).map((b): Pair => [a, b]));
  const reach = ([a, b]: Pair) => Math.abs(a[1] - b[1]) + (a[1] + b[1]) / 50;
  return all.sort((x, y) => reach(x) - reach(y))[0];
}
/** Where a root and the note above it are played. Past the octave, roots from E up start on the low E string, all of them alike. */
export function pairFrom(from: NoteName, semis: number, wide = false): Pair {
  const low = lowOf(from);
  return pairOn(low + semis > HIGHEST || (wide && low >= LOW_E + 12) ? low - 12 : low, semis);
}
/** A string of its own for each pitch, from low to high, with the frets as close together as they come. */
export function stringsFor(pitches: readonly number[]): Spot[] {
  let best: Spot[] = [];
  let least = Infinity;
  const go = (chosen: Spot[]) => {
    if (chosen.length < pitches.length) {
      const last = chosen.length ? chosen[chosen.length - 1][0] : -1;
      for (const spot of spotsOf(pitches[chosen.length])) if (spot[0] > last) go([...chosen, spot]);
      return;
    }
    const frets = chosen.map(([, fret]) => fret);
    const reach = Math.max(...frets) - Math.min(...frets) + Math.max(...frets) / 50;
    if (reach < least) [best, least] = [chosen, reach];
  };
  go([]);
  return best;
}
