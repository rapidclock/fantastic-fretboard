/** Plays chords and notes one after the other, and says when each of them sounds. */
import { play, preload, silence, strum, wakeAudio, whenAudible } from '../audio';
import type { Spot } from '../intervals/hear';

export interface Beat {
  /** Milliseconds after the first one. */
  at: number;
  /** One note, or the strings of a chord from low to high. */
  spots: readonly Spot[];
  /** Seconds from one string of a chord to the next. */
  gap?: number;
  /** What rang before stops first. */
  cut?: boolean;
  /** As it sounds. */
  each?: () => void;
}

let before = (): void => {};
let after = (): void => {};
/** What to do before anything sounds, and once all of it has been heard: the microphone must not hear the page. */
export function aroundSound(first: () => void, then: () => void): void {
  before = first;
  after = then;
}

let turn = 0;
let waiting: ReturnType<typeof setTimeout>[] = [];
let over: ((whole: boolean) => void) | undefined;
function finish(whole: boolean): void {
  turn++;
  waiting.forEach(clearTimeout);
  waiting = [];
  const done = over;
  over = undefined;
  done?.(whole);
  if (whole) after();
}
/** Stops what sounds and what was still to come. */
export function hush(): void {
  finish(false);
  silence();
}
/** Whether something sounds or is still to come. */
export const isPlaying = (): boolean => !!over;
const later = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** Plays them. Resolves to true some time after the last one, or to false when something else takes over. Call it from a press. */
export function perform(beats: readonly Beat[], tail = 700): Promise<boolean> {
  before();
  wakeAudio();
  hush();
  const mine = turn;
  return new Promise((done) => {
    over = done;
    void (async () => {
      const spots = new Map(beats.flatMap(({ spots }) => spots.map((s) => [s.join(), s])));
      // all of them first, so that none comes late
      await Promise.race([Promise.all([...spots.values()].map(([s, f]) => preload(s, f))), later(8000)]);
      await whenAudible();
      if (mine !== turn) return;
      waiting = beats.map(({ at, spots, gap, cut, each }) =>
        setTimeout(() => {
          if (spots.length > 1) void strum(spots.map(([string, fret]) => ({ string, fret })), gap);
          else {
            if (cut) silence();
            void play(spots[0][0], spots[0][1]);
          }
          each?.();
        }, at),
      );
      waiting.push(setTimeout(finish, Math.max(...beats.map(({ at }) => at)) + tail, true));
    })();
  });
}
/** The strings of a shape that are played, low to high. */
export const spotsOfFrets = (frets: readonly (number | null)[]): Spot[] => frets.flatMap((fret, string) => (fret == null ? [] : [[string, fret] as const]));
