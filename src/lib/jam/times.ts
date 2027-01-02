/** The time signatures of Jam Mode, and how long a chord lasts in them. */
import { beatsOf, meterOf, type Bottom } from '../metronome/meter';

export type Time = '4/4' | '3/4' | '6/8' | '12/8';
export interface Signature {
  id: Time;
  /** Beats in a bar as the tempo counts them: quarters, or dotted quarters in 6/8 and 12/8. */
  beats: number;
  /** What a beat falls into: a dotted quarter is three eighths. */
  inside: number;
  /** Bars that are counted before the music. A bar of 6/8 is over so soon that it gets two. */
  lead: number;
  /** The tempo it opens with, as long as nobody has chosen another. */
  bpm: number;
}

const signature = (id: Time, bpm: number, lead = 1): Signature => {
  const [top, bottom] = id.split('/').map(Number);
  const beats = beatsOf(meterOf(top, bottom as Bottom));
  return { id, beats: beats.length, inside: beats[0].length, lead, bpm };
};
export const TIMES: readonly Signature[] = [signature('4/4', 80), signature('3/4', 80), signature('6/8', 60, 2), signature('12/8', 60)];
export const timeOf = (id: Time): Signature => TIMES.find((t) => t.id === id) ?? TIMES[0];

const QUARTERS = ['', '¼', '½', '¾'];
/** "2 bars", "¾ bar", "1½ bars". Nobody says a third of a bar, so a beat of 3/4 is "1 beat". */
export function lasting(beats: number, perBar: number): string {
  const quarters = (beats * 4) / perBar;
  if (!Number.isInteger(quarters)) return `${beats} ${beats === 1 ? 'beat' : 'beats'}`;
  return `${Math.floor(quarters / 4) || ''}${QUARTERS[quarters % 4]} ${quarters > 4 ? 'bars' : 'bar'}`;
}
