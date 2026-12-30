/** Which note a pitch is meant to be: the nearest of all twelve, or the nearest string of a tuning. */

export interface Tuning {
  id: string;
  name: string;
  /** Low to high, with the names that the tuning is usually written with. */
  strings: readonly { midi: number; name: string }[];
}

const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const STEPS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

const tuning = (id: string, name: string, notes: string): Tuning => ({
  id,
  name,
  strings: notes.split(' ').map((note) => {
    const [, letter, sign, octave] = note.match(/^([A-G])([♯♭]?)(\d)$/)!;
    return { name: letter + sign, midi: 12 * (Number(octave) + 1) + STEPS[letter] + (sign === '♯' ? 1 : sign === '♭' ? -1 : 0) };
  }),
});

export const TUNINGS: readonly Tuning[] = [
  tuning('standard', 'Standard', 'E2 A2 D3 G3 B3 E4'),
  tuning('half-down', 'Half step down', 'E♭2 A♭2 D♭3 G♭3 B♭3 E♭4'),
  tuning('whole-down', 'Whole step down', 'D2 G2 C3 F3 A3 D4'),
  tuning('drop-d', 'Drop D', 'D2 A2 D3 G3 B3 E4'),
  tuning('drop-c', 'Drop C', 'C2 G2 C3 F3 A3 D4'),
  tuning('double-drop-d', 'Double drop D', 'D2 A2 D3 G3 B3 D4'),
  tuning('dadgad', 'DADGAD', 'D2 A2 D3 G3 A3 D4'),
  tuning('open-d', 'Open D', 'D2 A2 D3 F♯3 A3 D4'),
  tuning('open-e', 'Open E', 'E2 B2 E3 G♯3 B3 E4'),
  tuning('open-g', 'Open G', 'D2 G2 D3 G3 B3 D4'),
  tuning('open-c', 'Open C', 'C2 G2 C3 G3 C4 E4'),
];

export const A4 = 440;
export const LOWEST_A4 = 415;
export const HIGHEST_A4 = 466;

/** Equal temperament from the A above middle C, MIDI 69. */
export const hzOf = (midi: number, a4: number): number => a4 * 2 ** ((midi - 69) / 12);
export const centsBetween = (hz: number, target: number): number => 1200 * Math.log2(hz / target);
export const nameOf = (midi: number): string => NAMES[((midi % 12) + 12) % 12];
export const octaveOf = (midi: number): number => Math.floor(midi / 12) - 1;

/** Cents past halfway that a note has to go before the next one takes over, so that it doesn't flicker between the two. */
const STICKY = 12;

/** Any of the twelve notes. `now` is the one it was a moment ago, while the same string still rings. */
export function nearestNote(hz: number, a4: number, now: number | null): number {
  const exact = 69 + centsBetween(hz, a4) / 100;
  return now !== null && Math.abs(exact - now) < 0.5 + STICKY / 100 ? now : Math.round(exact);
}

/** The string of a tuning, by its place, low to high. */
export function nearestString(hz: number, a4: number, { strings }: Tuning, now: number | null): number {
  const off = strings.map(({ midi }) => Math.abs(centsBetween(hz, hzOf(midi, a4))));
  const best = off.indexOf(Math.min(...off));
  return now !== null && off[now] < off[best] + 2 * STICKY ? now : best;
}
