/** Time signatures: how a bar falls into beats, and which note the tempo counts. */

export type Bottom = 2 | 4 | 8 | 16;
export const BOTTOMS: readonly Bottom[] = [2, 4, 8, 16];
export const MOST_BEATS = 16;
export interface Meter {
  top: number;
  bottom: Bottom;
  /** What the bar is felt in, such as 2, 2 and 3 for a bar of 7. */
  groups: readonly number[];
}

/** Beats a minute. */
export const TEMPO = { least: 10, most: 500, usual: 120 };
export const clampTempo = (bpm: number): number => Math.min(TEMPO.most, Math.max(TEMPO.least, Math.round(bpm)));

/**
 * The names printed on a Wittner metronome, by the tempo each one starts at. Its
 * scale runs from 40 to 208, so anything slower has no name here.
 * https://wittner-gmbh.de/mobil/wittner-metronome-maelzel-instruction-manual.html
 */
const NAMES: readonly [from: number, name: string][] = [
  [200, 'Prestissimo'],
  [168, 'Presto'],
  [120, 'Allegro'],
  [108, 'Moderato'],
  [76, 'Andante'],
  [66, 'Adagio'],
  [60, 'Larghetto'],
  [40, 'Largo'],
];
export const tempoName = (bpm: number): string => NAMES.find(([from]) => bpm >= from)?.[1] ?? '';

/** Every way to make n out of twos and threes, the usual one first. */
function twosAndThrees(n: number): number[][] {
  const all: number[][] = [];
  const add = (left: number, so: number[]) => {
    if (left === 0) all.push(so);
    if (left >= 2) add(left - 2, [...so, 2]);
    if (left >= 3) add(left - 3, [...so, 3]);
  };
  add(n, []);
  const usual = USUAL[n] ?? (n % 3 === 0 ? 'x'.repeat(n / 3).replace(/x/g, '3') : '');
  return all.sort((a, b) => Number(b.join('') === usual) - Number(a.join('') === usual));
}
const USUAL: Record<number, string> = { 5: '32', 7: '223', 8: '332', 10: '3322', 11: '3332', 13: '33322', 14: '33332', 16: '333322' };

/** Quarters are simply counted, unless someone wants a long bar in groups. Eighths always fall into groups. */
export function groupings(top: number, bottom: Bottom): number[][] {
  if (bottom >= 8) return top === 1 ? [[1]] : twosAndThrees(top);
  return top <= 4 ? [[top]] : [[top], ...twosAndThrees(top)];
}
export const meterOf = (top: number, bottom: Bottom, groups?: readonly number[]): Meter => {
  const all = groupings(top, bottom);
  return { top, bottom, groups: all.find((g) => g.join() === groups?.join()) ?? all[0] };
};

/** Bars of 2, 3 or 4 eighths or sixteenths are simple ones, like those of quarters: each of these notes is a beat. */
export const isShort = ({ top, bottom }: Meter): boolean => bottom >= 8 && top <= 4;

/** The beats of one bar. Lengths count the bottom number's note. Longer bars of eighths go by their groups: 6/8 has two beats of three eighths. */
export interface Count {
  length: number;
  /** 0 for the first beat of the bar, 1 for the others, and 2 for those inside a group. */
  weight: 0 | 1 | 2;
}
export function beatsOf(meter: Meter): Count[] {
  const { top, bottom, groups } = meter;
  if (isShort(meter)) return Array.from({ length: top }, (_, i) => ({ length: 1, weight: i ? 1 : 0 }));
  if (bottom >= 8) return groups.map((length, i) => ({ length, weight: i ? 1 : 0 }));
  const starts = new Set<number>();
  groups.reduce((at, g) => (starts.add(at), at + g), 0);
  return Array.from({ length: top }, (_, i) => ({ length: 1, weight: i === 0 ? 0 : groups.length === 1 || starts.has(i) ? 1 : 2 }));
}

/** The notes that the tempo can count, in the bottom number's note. The usual one first. */
export function countedNotes(meter: Meter): number[] {
  const { top, bottom, groups } = meter;
  if (bottom < 8 || top === 1) return [1];
  const beat = groups.every((g) => g === 3) ? 3 : 2;
  // fast short ones are felt in one or two
  return isShort(meter) ? [1, beat] : [beat, 1];
}
/** Such a note's value as a fraction of a whole note, and whether it has a dot. */
export const noteOf = (length: number, bottom: Bottom): { value: number; dotted: boolean } =>
  length === 3 ? { value: bottom / 2, dotted: true } : { value: bottom / length, dotted: false };

export const NOTE_NAMES: Record<number, string> = { 1: 'whole note', 2: 'half note', 4: 'quarter note', 8: 'eighth note', 16: 'sixteenth note', 32: 'thirty-second note' };
export const spokenNote = (length: number, bottom: Bottom): string => {
  const { value, dotted } = noteOf(length, bottom);
  return `${dotted ? 'dotted ' : ''}${NOTE_NAMES[value]}`;
};
