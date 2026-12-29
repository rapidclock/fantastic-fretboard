/** Roman numerals counted from the major scale: ♭VI is the sixth lowered a half step, in major and minor alike. */

export type Quality = 'maj' | 'm' | '7' | 'm7' | 'maj7';

export interface Numeral {
  /** As written in the data: bVII, V/7, iv7. */
  text: string;
  /** Scale degree with its sign: '1', '♭7'. */
  degree: string;
  /** Half steps above the key's first note. */
  semitones: number;
  quality: Quality;
  /** Scale degree in the bass, when it isn't the root. */
  bass?: string;
  bassSemitones?: number;
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
const STEPS = [0, 2, 4, 5, 7, 9, 11];
const SHIFT: Record<string, number> = { '': 0, b: -1, '#': 1 };
const SIGN: Record<string, string> = { '': '', b: '♭', '#': '♯' };

const PATTERN = /^([b#]?)([IV]+|[iv]+)(maj7|7)?(?:\/([b#]?)([1-7]))?$/;

export function readNumeral(text: string): Numeral {
  const [, sign, roman, seventh = '', bassSign = '', bassStep] = PATTERN.exec(text) ?? [];
  const step = ROMAN.indexOf((roman ?? '').toUpperCase());
  if (step < 0) throw new Error(`Not a chord numeral: ${text}`);
  const minor = roman === roman.toLowerCase();
  if (minor && seventh === 'maj7') throw new Error(`Not a chord this page can name: ${text}`);
  const at = (mark: string, index: number) => (STEPS[index] + SHIFT[mark] + 12) % 12;
  return {
    text,
    degree: SIGN[sign] + (step + 1),
    semitones: at(sign, step),
    quality: (minor ? `m${seventh}` : seventh || 'maj') as Quality,
    ...(bassStep ? { bass: SIGN[bassSign] + bassStep, bassSemitones: at(bassSign, Number(bassStep) - 1) } : {}),
  };
}

const isMinor = (quality: Quality) => quality === 'm' || quality === 'm7';

/** ♭VII, iv, V: without the seventh or the bass, which the page sets smaller. */
export function romanName(numeral: Numeral): string {
  const roman = ROMAN[Number(numeral.degree.at(-1)) - 1];
  return numeral.degree.slice(0, -1) + (isMinor(numeral.quality) ? roman.toLowerCase() : roman);
}

export const seventhName = (numeral: Numeral) => ({ maj: '', m: '', '7': '7', m7: '7', maj7: 'maj7' })[numeral.quality];

/** Everything about a numeral as one line of text. */
export const plainName = (numeral: Numeral) => romanName(numeral) + seventhName(numeral) + (numeral.bass ? ` over ${numeral.bass}` : '');

/** Root and third only: what decides whether two chords do the same job in a loop. */
export const chordKey = (numeral: Numeral) => `${numeral.semitones}${isMinor(numeral.quality) ? 'm' : ''}`;

const IN_KEY = {
  major: ['0', '2m', '4m', '5', '7', '9m'],
  // V is in the harmonic minor scale, so a minor key owns both v and V.
  minor: ['0m', '3', '5m', '7m', '7', '8', '10'],
};

export const isHome = (numeral: Numeral) => numeral.semitones === 0;
export const isInKey = (numeral: Numeral, mode: 'major' | 'minor') => IN_KEY[mode].includes(chordKey(numeral));
