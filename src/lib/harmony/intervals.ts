/**
 * Intervals. The number is how many letters an interval spans, both ends
 * counted. The word in front says how many half steps that is, compared with
 * the major scale. So one sound has several names: C up to D♯ is an augmented
 * 2nd, and C up to E♭ a minor 3rd.
 */
import { noteAt, pitchOf, semitonesOf, type Degree, type NoteName } from './notes';

const mod = (n: number, m: number) => ((n % m) + m) % m;
export const LETTERS = 'CDEFGAB';
const MAJOR = [0, 2, 4, 5, 7, 9, 11];

/** The notes within an octave of a root, by half steps. The tritone has two everyday names. */
export const TWELVE: readonly (readonly Degree[])[] = [['1'], ['♭2'], ['2'], ['♭3'], ['3'], ['4'], ['♯4', '♭5'], ['5'], ['♭6'], ['6'], ['♭7'], ['7']];
/** The half steps of the tritone. */
export const TRITONE = 6;

export interface Interval {
  /** Letters from one note to the other, both counted. */
  number: number;
  /** Half steps. */
  semis: number;
  quality: string;
  /** "minor 3rd", "octave". */
  name: string;
  /** "m3", "P8". */
  short: string;
}

const NUMBERS = ['', 'unison', '2nd', '3rd', '4th', '5th', '6th', '7th', 'octave', '9th', '10th', '11th', '12th', '13th', '14th', '15th'];
export const ordinal = (number: number): string => NUMBERS[number];
/** Unisons, 4ths, 5ths and octaves are perfect. The others are major or minor. */
export const isPerfect = (number: number): boolean => [0, 3, 4].includes(mod(number - 1, 7));

/** Each quality, how far it is from the note of the major scale, and what stands for it in "d5". */
const PERFECT: Record<number, [string, string]> = { '-3': ['triply diminished', 'ddd'], '-2': ['doubly diminished', 'dd'], '-1': ['diminished', 'd'], 0: ['perfect', 'P'], 1: ['augmented', 'A'], 2: ['doubly augmented', 'AA'], 3: ['triply augmented', 'AAA'] };
const OTHER: Record<number, [string, string]> = { '-4': PERFECT[-3], '-3': PERFECT[-2], '-2': PERFECT[-1], '-1': ['minor', 'm'], 0: ['major', 'M'], 1: PERFECT[1], 2: PERFECT[2], 3: PERFECT[3] };
/** Half steps from the note of the major scale: -1 for a minor 3rd, 1 for an augmented 4th. */
export const offMajor = (number: number, semis: number): number => semis - MAJOR[mod(number - 1, 7)] - 12 * Math.floor((number - 1) / 7);

/** An interval by its letters and its half steps. Null if those two never go together. */
export function interval(number: number, semis: number): Interval | null {
  const [quality, sign] = (isPerfect(number) ? PERFECT : OTHER)[offMajor(number, semis)] ?? [];
  if (!quality || semis < 0) return null;
  const perfect = quality === 'perfect';
  const alone = perfect && mod(number, 7) === 1; // nobody says "perfect octave" where it is the only one
  return { number, semis, quality, name: alone ? (number === 15 ? 'double octave' : ordinal(number)) : `${quality} ${ordinal(number)}`, short: sign + number };
}

export const numberOf = (degree: Degree): number => Number(degree.replace(/[♭♯]/g, ''));
export const ofDegree = (degree: Degree): Interval => interval(numberOf(degree), semitonesOf(degree))!;
/** "♭3" for a minor 3rd. */
export function degreeOf({ number, semis }: Interval): string {
  const off = offMajor(number, semis);
  return (off < 0 ? '♭' : '♯').repeat(Math.abs(off)) + number;
}
/** The same two notes with the lower one an octave up. */
export const turned = ({ number, semis }: Interval): Interval => interval(9 - number, 12 - semis)!;

/** From one step of a scale or chord up to another, within an octave: from ♭3 up to 5 it is a major 3rd. */
export function upFrom(low: Degree, high: Degree): Interval | null {
  const semis = mod(semitonesOf(high) - semitonesOf(low), 12);
  const number = mod(numberOf(high) - numberOf(low), 7) + 1;
  // from a 2 up to a ♭2 it is 8 letters, not 1
  return interval(number === 1 && semis > 6 ? 8 : number, semis);
}

/** The way up from one note to another. One below the first is taken an octave higher. */
export function betweenNotes(from: NoteName, to: NoteName): Interval {
  let number = mod(LETTERS.indexOf(to[0]) - LETTERS.indexOf(from[0]), 7) + 1;
  const plain = MAJOR[number - 1];
  let semis = plain + mod(pitchOf(to) - pitchOf(from) - plain + 6, 12) - 6;
  if (semis < 0) [number, semis] = [number + 7, semis + 12];
  return interval(number, semis)!;
}

const signed = (off: number) => (off < 0 ? '♭'.repeat(-off) : ['', '♯', '𝄪', '♯𝄪'][off]);
/** The note an interval above another one, with the letter that the interval asks for. Null if it takes more signs than `most`. */
export function noteAbove(from: NoteName, { number, semis }: Interval, most = 2): string | null {
  const letter = LETTERS[mod(LETTERS.indexOf(from[0]) + number - 1, 7)];
  const off = mod(pitchOf(from) + semis - pitchOf(letter) + 6, 12) - 6;
  return Math.abs(off) > most ? null : letter + signed(off);
}
/** A degree of a root, or null where it can't be written with two signs. */
export function noteOr(root: NoteName, degree: Degree): NoteName | null {
  try {
    return noteAt(root, degree);
  } catch {
    return null;
  }
}

export const isEveryday = ({ quality, semis }: Interval): boolean => /^(major|minor|perfect)$/.test(quality) || semis % 12 === TRITONE;
/** The everyday interval with the same sound: a minor 7th for an augmented 6th, a minor 10th for an augmented 9th. */
export function soundsLike(n: Interval): Interval | null {
  if (isEveryday(n)) return null;
  const { number, semis } = ofDegree(TWELVE[n.semis % 12][0]);
  const octaves = Math.floor(n.semis / 12);
  return interval(number + 7 * octaves, semis + 12 * octaves);
}

export const withArticle = (words: string): string => `${/^([aeio]|11|8)/.test(words) ? 'an' : 'a'} ${words}`;
export const halfSteps = (count: number): string => `${count} half step${count === 1 ? '' : 's'}`;

/**
 * What a distance is called, also past an octave: a minor 3rd, a minor 10th,
 * 2 octaves and a minor 3rd. Null is a tritone, which stays without another name.
 */
export function distance(simple: Interval | null, octaves: number): { name: string; parts: string } {
  if (simple?.number === 1 && !simple.semis) return { name: ['same note', 'octave'][octaves] ?? `${octaves} octaves`, parts: '' };
  const plain = simple?.name ?? 'tritone';
  if (!octaves) return { name: plain, parts: '' };
  const parts = `${octaves === 1 ? 'an octave' : `${octaves} octaves`} and ${withArticle(plain)}`;
  const wide = octaves === 1 && simple && interval(simple.number + 7, simple.semis + 12);
  return wide ? { name: wide.name, parts } : { name: parts.replace('an octave', 'octave'), parts: '' };
}

/**
 * The color of an interval, as classes of src/styles/intervals.css. It goes by
 * the sound, so a ♯5 has the color of a ♭6. Only the tritone goes by its name.
 */
export function tint(semis: number, number: number): string {
  const k = mod(semis, 12);
  const degree = k === TRITONE ? (mod(number - 1, 7) === 3 ? '♯4' : '♭5') : TWELVE[k][0];
  return `i${numberOf(degree)}${/\d/.test(degree[0]) ? '' : ' alt'}`;
}
export const tintOf = (n: Interval): string => tint(n.semis, n.number);
export const tintAt = (degree: Degree): string => tint(semitonesOf(degree), numberOf(degree));
