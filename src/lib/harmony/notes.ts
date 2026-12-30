/**
 * Notes with their spelling. C♯ and D♭ sound the same and are different notes
 * here, because a chord or scale is only written correctly when each of its
 * steps keeps a letter of its own.
 */
import type { PitchClass } from '../theory';

/** "C", "F♯", "B♭", "B♭♭" or "F𝄪". */
export type NoteName = string;
/** A step counted from the root and compared with the major scale: "1", "♭3", "♯5", "♭♭7", "9". */
export type Degree = string;

const LETTERS = 'CDEFGAB';
const NATURALS = [0, 2, 4, 5, 7, 9, 11];
const SIGNS: Record<string, number> = { '♭♭': -2, '♭': -1, '': 0, '♯': 1, '𝄪': 2 };
const signOf = (alter: number): string => Object.keys(SIGNS).find((s) => SIGNS[s] === alter) ?? '';
const mod = (n: number, m: number) => ((n % m) + m) % m;

function read(note: NoteName): { letter: number; alter: number } {
  const letter = LETTERS.indexOf(note[0]);
  const alter = SIGNS[note.slice(1)];
  if (letter < 0 || alter === undefined) throw new Error(`Not a note: ${note}`);
  return { letter, alter };
}

export const pitchOf = (note: NoteName): PitchClass => {
  const { letter, alter } = read(note);
  return mod(NATURALS[letter] + alter, 12);
};

function readDegree(degree: Degree): { step: number; alter: number } {
  const [, sign, number] = /^(♭♭|♭|♯|)(\d+)$/.exec(degree) ?? [];
  if (!number || number === '0') throw new Error(`Not a degree: ${degree}`);
  return { step: Number(number) - 1, alter: SIGNS[sign] };
}

/** Semitones above the root. A 9 is an octave above a 2. */
export function semitonesOf(degree: Degree): number {
  const { step, alter } = readDegree(degree);
  return NATURALS[step % 7] + 12 * Math.floor(step / 7) + alter;
}

/** The note that is this degree above a root, spelled with the letter it should have. */
export function noteAt(root: NoteName, degree: Degree): NoteName {
  const from = read(root);
  const letter = (from.letter + readDegree(degree).step) % 7;
  const alter = mod(NATURALS[from.letter] + from.alter + semitonesOf(degree) - NATURALS[letter] + 6, 12) - 6;
  if (Math.abs(alter) > 2) throw new Error(`${degree} of ${root} would need three signs`);
  return LETTERS[letter] + signOf(alter);
}
export const notesOf = (root: NoteName, degrees: readonly Degree[]): NoteName[] => degrees.map((d) => noteAt(root, d));

/** The degree that leads from one note to another, between 1 and 7. */
export function degreeBetween(root: NoteName, note: NoteName): Degree {
  const [a, b] = [read(root), read(note)];
  const step = mod(b.letter - a.letter, 7);
  const alter = mod(pitchOf(note) - pitchOf(root) - NATURALS[step] + 6, 12) - 6;
  return `${signOf(alter)}${step + 1}`;
}

/** Both ways to write each pitch as the root of something, the more usual one for a major chord first. */
const ROOTS: readonly (readonly NoteName[])[] = [['C'], ['D♭', 'C♯'], ['D'], ['E♭', 'D♯'], ['E'], ['F'], ['F♯', 'G♭'], ['G'], ['A♭', 'G♯'], ['A'], ['B♭', 'A♯'], ['B']];
export const rootNames = (pitch: PitchClass): readonly NoteName[] => ROOTS[pitch];

/** How a bass note is written after a slash: Fdim7/D, although D is E♭♭ in that chord. */
export const plainly = (note: NoteName): NoteName => (Math.abs(read(note).alter) > 1 ? ROOTS[pitchOf(note)][0] : note);

/** What a note below a chord is counted as from the root. Where there are two ways, the easier one to read is taken, or else the first. */
const BELOW: readonly (readonly Degree[])[] = [['1'], ['♭2', '♯1'], ['2'], ['♭3', '♯2'], ['3', '♭4'], ['4'], ['♯4', '♭5'], ['5'], ['♭6', '♯5'], ['6'], ['♭7'], ['7']];
/** The degree and name of a bass note that isn't part of the chord: the 2 of C is D, so C/D. */
export function bassBelow(root: NoteName, pitch: PitchClass): { degree: Degree; note: NoteName } {
  const ways = BELOW[mod(pitch - pitchOf(root), 12)].flatMap((degree) => {
    try {
      return [{ degree, note: noteAt(root, degree) }];
    } catch {
      return []; // it would need three signs
    }
  });
  const { degree, note } = ways.reduce((a, b) => (effort(b.note) < effort(a.note) ? b : a));
  return { degree, note: plainly(note) };
}

/** How much there is to read: each sign counts, and C♭, B♯, E♯ and F♭ a little more. */
const effort = (note: NoteName): number => Math.abs(read(note).alter) + (/^(C♭|F♭|E♯|B♯)$/.test(note) ? 0.5 : 0);

/**
 * The root's name that makes these degrees easiest to read: C♯ minor, but D♭
 * major. Where both take as much reading, it is the name that the plain minor
 * or major triad has.
 */
export function bestRoot(pitch: PitchClass, degrees: readonly Degree[]): NoteName {
  let best = ROOTS[pitch][0];
  let least = Infinity;
  const triad = ['1', degrees.includes('♭3') && !degrees.includes('3') ? '♭3' : '3', '5'];
  for (const root of ROOTS[pitch]) {
    let sum = 0;
    try {
      for (const note of notesOf(root, degrees)) sum += effort(note);
      for (const note of notesOf(root, triad)) sum += effort(note) / 100;
    } catch {
      continue;
    }
    if (sum < least) [best, least] = [root, sum];
  }
  return best;
}

const SPOKEN: Record<string, string> = { '♭♭': ' double flat', '♭': ' flat', '♮': ' natural', '♯': ' sharp', '𝄪': ' double sharp' };
/** A note, a degree or a chord's symbol as a screen reader should say it. */
export const spoken = (text: string): string => text.replace(/♭♭|♭|♮|♯|𝄪/g, (s) => `${SPOKEN[s]} `).replace(/ +/g, ' ').trim();

const QUALITY = ['minor', 'major'];
const NUMBERS = ['unison', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh'];
/** "minor third" for ♭3, "perfect fifth" for 5, "augmented fourth" for ♯4. For degrees 1 to 7. */
export function intervalName(degree: Degree): string {
  const { step, alter } = readDegree(degree);
  const perfect = [0, 3, 4].includes(step);
  if (!step && !alter) return NUMBERS[0];
  const quality = perfect ? { '-1': 'diminished', 0: 'perfect', 1: 'augmented' }[alter] : { '-2': 'diminished', '-1': QUALITY[0], 0: QUALITY[1], 1: 'augmented' }[alter];
  if (!quality || step > 6) throw new Error(`No name for ${degree}`);
  return `${quality} ${NUMBERS[step]}`;
}
