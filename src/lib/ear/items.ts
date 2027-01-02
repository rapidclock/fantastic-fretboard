/** What there is to learn: five skills with ten or twelve sounds each. */
import type { SkillId } from './saved';
import { TUNES } from '../intervals/facts';
import { tint } from '../harmony/intervals';
import { chordType } from '../harmony/chords';
import { semitonesOf } from '../harmony/notes';
import { scaleOf } from '../harmony/scales';

export interface Item {
  id: string;
  /** What its key says. */
  label: string;
  /** A second, smaller line on the key. */
  small?: string;
  /** In a sentence: "It was a perfect 4th." */
  name: string;
  /** One line on what to listen for. */
  hint: string;
  /** Its color, as classes of intervals.css. */
  tint?: string;
  /** Short words on how it sounds, for a key with room for them. */
  feel?: string;
  /** More about a chord type. */
  facts?: { also: string; sounds: string; symbol: string };
}
export interface Skill {
  id: SkillId;
  name: string;
  /** On a first visit: what they will be able to do, and what happens or what it is good for. */
  promise: string;
  start: string;
  /** What its sounds are called: "5 intervals to bring back." */
  one: string;
  many: string;
  /** In the order that they are learned. */
  items: Item[];
  /** What is never asked for by itself, as it is always there: the home chords. */
  given?: Item[];
  /** How many are new on the first day. */
  first: number;
  /** The order of the keys. */
  order: string[];
}

/** The color of a note by its number, as everywhere on the site. */
export function tintOfDegree(degree: string): string {
  return tint(semitonesOf(degree), Number(degree.replace(/[♭♯]/g, '')));
}
export const SEMIS: Record<string, number> = { m2: 1, M2: 2, m3: 3, M3: 4, P4: 5, TT: 6, P5: 7, m6: 8, M6: 9, m7: 10, M7: 11, P8: 12 };
const steps = (n: number) => `${n} half step${n > 1 ? 's' : ''}`;
/** A tune that starts with it: the words, with the two syllables marked. Riffs have only a title. */
function tune(semis: number): string {
  const { title, words } = TUNES[semis];
  if (/\d/.test(words)) return `<b>${title}</b>`;
  const plain = words.replace(/[[\]]/g, '').toLowerCase();
  const known = title.toLowerCase().replace(/[^a-zè ]/g, '').split(' ').filter((word) => plain.includes(word)).length * 2 > title.split(' ').length;
  return words.replace(/\[(.+?)\]/g, '<mark>$1</mark>') + (known ? '' : ` (${title})`);
}
const gap = (id: string, label: string, small: string, name: string): Item => ({
  id, label, small, name, hint: `${steps(SEMIS[id])}, as in ${tune(SEMIS[id])}.`, tint: id === 'TT' ? 'half' : tint(SEMIS[id], Number(id.slice(1))),
});
const INTERVALS: Item[] = [
  gap('M2', '2', 'major 2nd', 'a major 2nd'),
  gap('P5', '5', 'perfect 5th', 'a perfect 5th'),
  gap('P8', '8', 'octave', 'an octave'),
  gap('M3', '3', 'major 3rd', 'a major 3rd'),
  gap('P4', '4', 'perfect 4th', 'a perfect 4th'),
  gap('m3', '♭3', 'minor 3rd', 'a minor 3rd'),
  gap('m2', '♭2', 'minor 2nd', 'a minor 2nd'),
  gap('M6', '6', 'major 6th', 'a major 6th'),
  gap('M7', '7', 'major 7th', 'a major 7th'),
  gap('TT', '♯4/♭5', 'tritone', 'a tritone'),
  gap('m7', '♭7', 'minor 7th', 'a minor 7th'),
  gap('m6', '♭6', 'minor 6th', 'a minor 6th'),
];

/* Names, formulas and words for the sound: each in at least two published sources. */
const kind = (id: string, label: string, name: string, symbol: string, also: string, sounds: string, feel: string, hint: string): Item => ({
  id, label, small: chordType(id).formula.join(' '), name, hint, feel, facts: { also, sounds, symbol },
});
const CHORDS: Item[] = [
  kind('maj', 'Major', 'major', '', 'just the letter (C), maj, M', 'Bright and happy, at rest', 'Bright and happy', 'The 3 makes it major.'),
  kind('m', 'Minor', 'minor', 'm', 'm, min, −', 'Sadder, more serious', 'Sadder, more serious', 'The ♭3 makes it minor: a half step lower than the 3 in major.'),
  kind('5', 'Power chord', 'a power chord', '5', '5, fifth chord', 'Strong, but neither major nor minor', 'Neither major nor minor', 'It has no 3, the note that decides between major and minor.'),
  kind('7', 'Dominant 7', 'a dominant 7', '7', '7, dominant seventh, dom7', 'Restless: it wants to move on to another chord. Bluesy', 'Restless, bluesy', 'A ♭7 on top of a major chord. It clashes with the 3.'),
  kind('m7', 'Minor 7', 'a minor 7', 'm7', 'm7, min7, −7', 'Minor, but softer and jazzy', 'Softer, jazzy', 'A ♭7 on top of a minor chord.'),
  kind('maj7', 'Major 7', 'a major 7', 'maj7', 'maj7, M7, Δ7', 'Dreamy, a little nostalgic, jazzy', 'Dreamy, jazzy', 'A 7 on top of a major chord, a half step below the next 1.'),
  kind('sus4', 'Suspended 4', 'a suspended 4', 'sus4', 'sus4, sus', 'Hangs in the air and pulls back to a major or minor chord', 'Hangs in the air', 'A 4 where the 3 would be.'),
  kind('sus2', 'Suspended 2', 'a suspended 2', 'sus2', 'sus2', 'Open and airy, neither happy nor sad', 'Open and airy', 'A 2 where the 3 would be.'),
  kind('dim', 'Diminished', 'diminished', 'dim', 'dim, °, m(♭5)', 'Tense and dark', 'Tense and dark', 'A ♭5 in a minor chord.'),
  kind('aug', 'Augmented', 'augmented', 'aug', 'aug, +', 'Tense and strange, as if something is about to happen', 'Tense and strange', 'A ♯5 in a major chord.'),
  kind('m7b5', 'Minor 7 flat 5', 'a minor 7 flat 5', 'm7♭5', 'm7♭5, half-diminished, ø7, −7♭5', 'Dark and unstable: it wants to move on', 'Dark, unstable', 'A ♭5 in a minor 7 chord.'),
  kind('dim7', 'Diminished 7', 'a diminished 7', 'dim7', 'dim7, °7, fully diminished', 'Very tense and dramatic, like a scary moment in a film', 'Very tense, dramatic', 'A ♭♭7, which sounds the same as a 6.'),
];
/** The chord that each one is a small step away from. */
export const PARENT: Record<string, string> = { m: 'maj', 5: 'maj', 7: 'maj', m7: 'm', maj7: 'maj', sus4: 'maj', sus2: 'maj', dim: 'm', aug: 'maj', m7b5: 'm7', dim7: 'm7b5' };
/** What is different from that one. */
export const CHANGE: Record<string, string> = {
  m: 'the 3 is a half step lower', 5: 'the 3 is gone', 7: 'a ♭7 is added', m7: 'a ♭7 is added', maj7: 'a 7 is added', sus4: 'a 4 takes the place of the 3', sus2: 'a 2 takes the place of the 3',
  dim: 'the 5 is a half step lower', aug: 'the 5 is a half step higher', m7b5: 'the 5 is a half step lower', dim7: 'the ♭7 is a half step lower',
};

const NUMERALS = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii'];
/** The color of a chord's numeral is the one of its root. */
export const degreeOfNumeral = (id: string): string => (id[0] === 'b' ? '♭' : '') + (NUMERALS.indexOf(id.replace('b', '').toLowerCase()) + 1);
const numeral = (id: string, hint: string): Item => ({ id, label: id.replace('b', '♭'), name: id.replace('b', '♭'), hint, tint: tintOfDegree(degreeOfNumeral(id)) });
const PROGRESSIONS: Item[] = [
  numeral('IV', 'Its root is the 4 of the key.'),
  numeral('V', 'Its root is the 5 of the key, and it pulls back to I.'),
  numeral('vi', 'Minor. Its root is the 6 of the key, and it shares two notes with I.'),
  numeral('ii', 'Minor. Its root is the 2 of the key, and it shares two notes with IV.'),
  numeral('iii', 'Minor. Its root is the 3 of the key, and it shares two notes with I.'),
  numeral('bVII', 'Major. Its root is two half steps below home.'),
  numeral('bVI', 'Major. Its root is a half step above the 5.'),
  numeral('bIII', 'Major. Its root is the ♭3 of the key.'),
  numeral('iv', 'Minor. Its root is the 4 of the key.'),
  numeral('v', 'Minor. Its root is the 5 of the key.'),
];
const HOMES: Item[] = [numeral('I', 'Home in a major key.'), numeral('i', 'Home in a minor key.')];
/** The chords of a minor key. */
export const MINOR = ['i', 'iv', 'v', 'bIII', 'bVI', 'bVII'];

const MODES = /^(Dorian|Mixolydian|Lydian|Phrygian|Locrian)/;
const scale = (id: string, label: string, hint: string): Item => ({ id, label, small: scaleOf(id).formula.join(' '), name: MODES.test(label) ? label : label[0].toLowerCase() + label.slice(1), hint });
const SCALES: Item[] = [
  scale('major', 'Major', 'Half steps from 3 to 4 and from 7 to 1.'),
  scale('minor', 'Minor', 'Major with the 3, 6 and 7 a half step lower.'),
  scale('minor-pentatonic', 'Minor pentatonic', 'Minor without its 2 and ♭6.'),
  scale('major-pentatonic', 'Major pentatonic', 'Major without its 4 and 7.'),
  scale('minor-blues', 'Minor blues', 'Minor pentatonic with a ♭5 added.'),
  scale('mixolydian', 'Mixolydian', 'Major with the 7 a half step lower.'),
  scale('dorian', 'Dorian', 'Minor with the 6 a half step higher.'),
  scale('harmonic-minor', 'Harmonic minor', 'Minor with the 7 a half step higher.'),
  scale('lydian', 'Lydian', 'Major with the 4 a half step higher.'),
  scale('phrygian', 'Phrygian', 'Minor with the 2 a half step lower.'),
  scale('melodic-minor', 'Melodic minor', 'Minor with the 6 and 7 a half step higher.'),
  scale('locrian', 'Locrian', 'Minor with the 2 and 5 a half step lower.'),
];

const line = (count: number, reach: 'near' | 'far'): Item => {
  const notes = `${count} note${count > 1 ? 's' : ''}`;
  const small = reach === 'near' ? 'close by' : 'farther away';
  return { id: `${reach}-${count}`, label: notes, small, name: `${notes} ${small}`, hint: reach === 'near' ? `${count > 1 ? 'Each step' : 'The step'} is 1 to 4 half steps wide.` : `${count > 1 ? 'At least one step' : 'The step'} is 5 to 12 half steps wide.` };
};
const LINES: Item[] = [1, 2, 3, 4, 5, 6].flatMap((count) => [line(count, 'near'), line(count, 'far')]);

const byPitch = (items: Item[], semis: (id: string) => number) => items.map(({ id }) => id).sort((a, b) => semis(a) - semis(b));
export const SKILLS: Skill[] = [
  {
    id: 'intervals', name: 'Intervals', promise: 'Hear two notes, know how far apart', start: 'You’ll hear one note, then a higher one. Start with three intervals.', one: 'interval', many: 'intervals',
    items: INTERVALS, first: 3, order: byPitch(INTERVALS, (id) => SEMIS[id]),
  },
  {
    id: 'chords', name: 'Chord types', promise: 'Hear a chord, know its type', start: 'Not its letter, its type: major, minor, dominant 7 and so on. You start with major and minor.', one: 'chord type', many: 'chord types',
    items: CHORDS, first: 2, order: CHORDS.map(({ id }) => id),
  },
  {
    id: 'progressions', name: 'Progressions', promise: 'Hear a song, know its chords', start: 'You’ll hear two chords. The first one is given, and you name the second. Later it’s three, then four.', one: 'chord', many: 'chords',
    items: PROGRESSIONS, given: HOMES, first: 2, order: ['ii', 'iii', 'IV', 'V', 'vi', 'bIII', 'iv', 'v', 'bVI', 'bVII'],
  },
  {
    id: 'scales', name: 'Scales', promise: 'Hear a scale, know its name', start: 'You’ll hear one scale, from low to high. You start with major and minor.', one: 'scale', many: 'scales',
    items: SCALES, first: 2, order: SCALES.map(({ id }) => id),
  },
  {
    id: 'play', name: 'Play by ear', promise: 'Hear a note, find it on the neck', start: 'You’ll hear one note and see where it is. Then you’ll hear another one, and you find it from there, on the screen or on your guitar.', one: 'level', many: 'levels',
    items: LINES, first: 1, order: [...LINES.filter(({ id }) => id.startsWith('near')), ...LINES.filter(({ id }) => id.startsWith('far'))].map(({ id }) => id),
  },
];
export const skillOf = (id: SkillId): Skill => SKILLS.find((s) => s.id === id)!;
export const itemOf = (skill: Skill, id: string): Item => [...skill.items, ...(skill.given ?? [])].find((i) => i.id === id)!;
