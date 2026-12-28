/** Standard tuning, note names and the arithmetic that ties them to the neck. */

/** MIDI numbers of the open strings, low E to high E: E2 A2 D3 G3 B3 E4. */
export const OPEN_STRINGS = [40, 45, 50, 55, 59, 64] as const;
export const STRING_NAMES = ['low E', 'A', 'D', 'G', 'B', 'high E'] as const;
export const LAST_FRET = 12;

const SHARP_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'] as const;
const FLAT_NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'] as const;

/** Pitch class: 0 is C, 11 is B. */
export type PitchClass = number;

export const midiAt = (string: number, fret: number): number => OPEN_STRINGS[string] + fret;
export const pitchClassAt = (string: number, fret: number): PitchClass => midiAt(string, fret) % 12;
/** Equal temperament, A4 (MIDI 69) = 440 Hz. */
export const frequencyOf = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

export const isNatural = (pc: PitchClass): boolean => SHARP_NAMES[pc].length === 1;
export const sharpName = (pc: PitchClass): string => SHARP_NAMES[pc];
export const flatName = (pc: PitchClass): string => FLAT_NAMES[pc];
/** "C" for a natural, "C♯ / D♭" for a note with two names. */
export const fullName = (pc: PitchClass): string =>
  isNatural(pc) ? SHARP_NAMES[pc] : `${SHARP_NAMES[pc]} / ${FLAT_NAMES[pc]}`;

/** Note names as a screen reader should say them. */
export const spokenName = (pc: PitchClass): string =>
  isNatural(pc)
    ? SHARP_NAMES[pc]
    : `${SHARP_NAMES[pc][0]} sharp or ${FLAT_NAMES[pc][0]} flat`;
export const spokenSharp = (pc: PitchClass): string => SHARP_NAMES[pc].replace('♯', ' sharp');
export const spokenFlat = (pc: PitchClass): string => FLAT_NAMES[pc].replace('♭', ' flat');

/** "A string, fret 3" or "open A string". */
export const placeName = (string: number, fret: number): string =>
  fret ? `${STRING_NAMES[string]} string, fret ${fret}` : `open ${STRING_NAMES[string]} string`;
