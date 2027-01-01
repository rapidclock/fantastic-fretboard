/** What the interval pages know about each interval, apart from the arithmetic. */

/** Quick choices of what the Interval Map shows, by half steps. */
export const PRESETS: readonly (readonly [name: string, shown: readonly number[]])[] = [
  ['All', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]],
  ['Only the root', [0]],
  ['1 3 5', [0, 4, 7]],
  ['1 ♭3 5', [0, 3, 7]],
  ['3rds and 7ths', [0, 3, 4, 10, 11]],
];

/**
 * A tune for each interval, by half steps. The two syllables that make the
 * interval stand in brackets. A riff without words is written as degrees, and
 * shown as notes. Each is in at least two published lists of interval songs,
 * except Sweet Caroline, which was checked against a printed score.
 */
export interface Tune { title: string; part?: string; words: string }
export const TUNES: Readonly<Record<number, Tune>> = {
  1: { title: 'Jaws', part: 'the two notes of the theme', words: '[1] [♭2] 1 ♭2' },
  2: { title: 'Frère Jacques', words: '[Frè][re] Jacques' },
  3: { title: 'Smoke on the Water', part: 'Deep Purple, the riff', words: '[1] [♭3] 4 1 ♭3 ♭5 4' },
  4: { title: 'When the Saints Go Marching In', words: '[Oh] [when] the saints' },
  5: { title: 'Amazing Grace', words: '[A][ma]zing grace' },
  6: { title: 'The Simpsons', words: '[The] [Simp]sons' },
  7: { title: 'Twinkle, Twinkle, Little Star', words: 'Twin[kle] [twin]kle little star' },
  8: { title: 'Sweet Caroline', part: 'Neil Diamond, the chorus', words: '[Good] [times] never seemed so good' },
  9: { title: 'Jingle Bells', words: '[Dash][ing] through the snow' },
  10: { title: 'The Winner Takes It All', part: 'ABBA, the chorus', words: 'The [win][ner] takes it all' },
  11: { title: 'Over the Rainbow', words: '[Some]where [o]ver the rainbow' },
  12: { title: 'Over the Rainbow', words: '[Some][where] over the rainbow' },
};

/** Where a guitarist meets each of them, by its short name. tests/unit/intervals.test.ts works every example out again. */
export const MEET: Readonly<Record<string, string>> = {
  P1: 'Fret 5 of the low E string and the open A string.',
  d2: 'One note under two names, such as G♯ and A♭.',
  m2: 'From 3 to 4 and from 7 to 1 in a major scale.',
  A1: 'From ♭3 to 3 in the blues.',
  M2: 'From 1 to 2 in a major or minor scale.',
  d3: 'F♯ up to A♭. Rare.',
  m3: 'From the root to the ♭3 of a minor chord.',
  A2: 'From ♭6 to 7 in harmonic minor.',
  M3: 'From the root to the 3 of a major chord. From the open G string to the open B string.',
  d4: 'From 7 up to ♭3 in harmonic minor.',
  P4: 'Between neighboring open strings, except G and B. Above the lowest note it counts as dissonant.',
  A3: 'A♭ up to C♯. Rare.',
  A4: 'From 4 up to 7 in a major scale. From 1 to ♯4 in Lydian.',
  d5: 'From the root to the ♭5 of a diminished chord. From 3 up to ♭7 in a dominant 7 chord.',
  P5: 'From the root to the 5 of a power chord.',
  d6: 'C♯ up to A♭. Rare.',
  m6: 'From 3 up to the root of a major chord. From 1 to ♭6 in a minor scale.',
  A5: 'From the root to the ♯5 of an augmented chord.',
  M6: 'From the root to the 6 of a 6 chord.',
  d7: 'From the root to the ♭♭7 of a diminished 7 chord.',
  m7: 'From the root to the ♭7 of a 7 or m7 chord.',
  A6: 'From ♭6 up to ♯4, as in the augmented 6th chords of classical music.',
  M7: 'From the root to the 7 of a maj7 chord.',
  d8: 'C♯ up to C. Rare.',
  P8: 'From an open string to its fret 12.',
  A7: 'A♭ up to G♯. Rare.',
  m9: 'From the root to the ♭9 of a 7♭9 chord.',
  M9: 'From the root to the 9 of a 9 chord.',
  A9: 'From the root to the ♯9 of a 7♯9 chord.',
  P11: 'From the root to the 11 of an 11 chord. Above the lowest note it counts as dissonant.',
  A11: 'From the root to the ♯11 of a maj7♯11 chord.',
  m13: 'From the root to the ♭13 of a 7♭13 chord.',
  M13: 'From the root to the 13 of a 13 chord.',
  P15: 'From the open low E string to the open high E string.',
};

/** What each interval past the octave is in a chord, by the half steps above that octave. Only the 9, 11 and 13 and their altered forms are extensions. */
const again = (what: string) => `In a chord it is just ${what} again, so it is not an extension.`;
const extension = (what: string) => `In a chord it is the <b>${what}</b>, an extension.`;
export const IN_CHORD: readonly string[] = [
  '',
  extension('♭9'),
  extension('9'),
  'As an augmented 9th it is the <b>♯9</b> of a chord, an extension. As a minor 10th it is just the ♭3 again.',
  again('the 3rd'),
  extension('11'),
  'As an augmented 11th it is the <b>♯11</b> of a chord, an extension. As a diminished 12th it is just the ♭5 again.',
  again('the 5th'),
  'As a minor 13th it is the <b>♭13</b> of a chord, an extension. As an augmented 12th it is just the ♯5 again.',
  extension('13'),
  again('the ♭7'),
  again('the 7th'),
  again('the root'),
];

/** A few notes that sound after each other or together, as degrees with their half steps above the root. */
export interface Row {
  notes: readonly (readonly [degree: string, semis: number])[];
  /** The two notes that the card is about, and what to call them. */
  from: number;
  to: number;
  name: string;
}
export interface Case {
  title: string;
  /** {5} is the note that is the 5 of the chosen root. */
  words: string;
  rows: readonly Row[];
  /** Whether the notes of the first row come one by one. Those of the others always come together. */
  apart: boolean;
}
export interface Level {
  name: string;
  /** Its intervals by half steps, from the smoothest to the roughest. */
  steps: readonly number[];
  /** What it feels like, in a few words. {low} is the lower note. */
  feel: string;
  /** What a press on its name explains. */
  title: string;
  words: string;
  cases: readonly Case[];
}
const row = (notes: string, from: number, to: number, name: string): Row => ({ notes: notes.split(' ').map((n) => n.split(':')).map(([d, semis]) => [d, Number(semis)] as const), from, to, name });

/**
 * From consonant to dissonant. The order of the thirteen is the average of
 * listening tests (Schwartz, Howe and Purves 2003, figure 6, as listed in
 * Stolzenburg 2015, table 3). The levels are Persichetti's, Twentieth-Century
 * Harmony (1961), who leaves out the unison. For him the perfect 4th depends
 * on what is around it. That it depends on the bass is the older rule of
 * counterpoint.
 */
export const LEVELS: readonly Level[] = [
  {
    name: 'Open consonance',
    steps: [0, 12, 7],
    feel: 'Smooth and hollow.',
    title: 'Unison, octave, perfect 5th',
    words: 'Smooth and hollow. They leave open whether a chord is major or minor.',
    cases: [
      { title: 'Open', words: '{1}5, the power chord, is only a 5th and an octave.', rows: [row('1:0 5:7 1:12', 0, 1, '5th')], apart: true },
      { title: 'Filled in', words: '{3} goes in between, and it is {1} major.', rows: [row('1:0 3:4 5:7 1:12', 0, 1, '3rd')], apart: true },
    ],
  },
  {
    name: 'Depends on the bass',
    steps: [5],
    feel: 'Tense when {low} is the bass, stable when the bass is a lower note.',
    title: 'Perfect 4th',
    words: 'The bass is the lowest note you hear.',
    cases: [
      { title: 'Tense', words: 'The bass is part of the 4th. In {1}sus4, {4} wants to move down to {3}.', rows: [row('1:0 4:5 5:7', 0, 1, '4th'), row('1:0 3:4 5:7', 0, 1, '3rd')], apart: true },
      { title: 'Stable', words: 'The bass is a lower note, as in this {1} major chord.', rows: [row('1:0 3:4 5:7 1:12', 2, 3, '4th')], apart: true },
    ],
  },
  {
    name: 'Soft consonance',
    steps: [4, 9, 8, 3],
    feel: 'Smooth and full.',
    title: '3rds and 6ths',
    words: 'Smooth and full. The 3rd makes a chord major or minor. A 6th is a 3rd with its notes swapped.',
    cases: [
      { title: 'Major 3rd', words: '{1} to {3} makes {1} major.', rows: [row('1:0 3:4 5:7', 0, 1, 'major 3rd')], apart: true },
      { title: 'Minor 3rd', words: '{1} to {♭3} makes {1} minor.', rows: [row('1:0 ♭3:3 5:7', 0, 1, 'minor 3rd')], apart: true },
    ],
  },
  {
    name: 'Neutral or restless',
    steps: [6],
    feel: 'In a key it wants to move on.',
    title: 'Tritone',
    words: 'It cuts the octave in half.',
    cases: [
      { title: 'Restless', words: 'In a key it wants to move on. In {5}7, {4} goes down to {3} and {7} up to {1}.', rows: [row('5:-5 4:5 7:11', 1, 2, 'tritone'), row('1:0 3:4 1:12', 1, 2, '6th')], apart: false },
      { title: 'Neutral', words: 'When it slides down by half steps, it points nowhere.', rows: [row('4:5 7:11', 0, 1, ''), row('3:4 ♭7:10', 0, 1, ''), row('♭3:3 6:9', 0, 1, '')], apart: false },
    ],
  },
  {
    name: 'Mild dissonance',
    steps: [10, 2],
    feel: 'A gentle rub.',
    title: 'Minor 7th, major 2nd',
    words: 'A gentle rub, often used as a color that stays.',
    cases: [
      { title: 'Minor 7th', words: '{1}7 is {1} major with {♭7} on top.', rows: [row('1:0 3:4 5:7 ♭7:10', 0, 3, 'minor 7th')], apart: true },
      { title: 'Major 2nd', words: '{1}sus2 has {2} in place of the 3rd.', rows: [row('1:0 2:2 5:7', 0, 1, 'major 2nd')], apart: true },
    ],
  },
  {
    name: 'Sharp dissonance',
    steps: [11, 1],
    feel: 'The strongest clash.',
    title: 'Major 7th, minor 2nd',
    words: 'The strongest clash.',
    cases: [
      { title: 'Minor 2nd', words: '{1} and {♭2} are only a half step apart.', rows: [row('1:0 ♭2:1', 0, 1, 'minor 2nd')], apart: true },
      { title: 'Major 7th', words: '{1}maj7 has {7} at the top, far above {1}.', rows: [row('1:0 3:4 5:7 7:11', 0, 3, 'major 7th')], apart: true },
    ],
  },
];
/** An interval past the octave is taken as the one an octave smaller. */
const within = (semis: number): number => (semis > 12 ? semis - 12 : semis);
export const levelOf = (semis: number): Level => LEVELS.find(({ steps }) => steps.includes(within(semis)))!;
const ORDER = LEVELS.flatMap(({ steps }) => steps);
/** Where it is in that order: 0 for the smoothest, 1 for the roughest. */
export const roughnessOf = (semis: number): number => ORDER.indexOf(within(semis)) / (ORDER.length - 1);
