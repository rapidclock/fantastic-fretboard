/**
 * What the trainer teaches: the notes and the intervals. Both go by the same
 * rules and share one page. A course only says what to ask, what to show and
 * what an answer means, so that it can be tested without a page.
 */
import type { Kind, SpotId, Syllabus } from './engine';
import type { Heard } from './pitch';
import type { Pair, Spot } from '../intervals/hear';
import type { Mark, NeckOptions } from '../neck';

export type Side = 'notes' | 'intervals';

/** What sounds, one after the other. The last spot is the one that is asked for. */
export type Place = readonly Spot[];
export interface Question {
  id: SpotId;
  kind: Kind;
  place: Place;
}

/** The line on top, in parts that each have a look of their own: "Play F on the A string". */
export interface Headline {
  text: string;
  /** What is asked for. */
  what?: string;
  /** How that looks: the classes of an interval, or else it is a note. */
  look?: string;
  before?: string;
  strings?: string;
}
/** What the neck shows. */
export type Board = Pick<NeckOptions, 'marks' | 'litString' | 'press'> & {
  /** Two notes with an arrow from the first to the second. */
  pair?: Pair;
};
/** The words that come with something new, or with a question. */
export interface Words {
  ask: Headline;
  sub: string;
  /** What the neck shows, for people who can't see it. */
  aside?: string;
}

/** One of the buttons to name something with. */
export interface Choice {
  key: number;
  html: string;
  spoken: string;
  look?: string;
  /** The key on the keyboard for it. */
  shortcut?: string;
}
/** What a wrong or unusual answer was, to show it beside the right one. */
export interface Said {
  fret?: number;
  name?: string;
  twelfth?: boolean;
  self?: boolean;
  /** Played on their own guitar, and heard by the microphone. */
  heard?: boolean;
}
export type Judged = readonly [ok: boolean, said: Said];

export interface Course extends Syllabus {
  /** What one of them is called: "spot". */
  one: string;
  /** All of them, in groups that are learned one after the other. */
  steps: readonly (readonly SpotId[])[];
  /** "F on the A string" */
  titleOf(id: SpotId): string;
  /** What belongs together, to pick it for Practice with one press: each string, or each part of the map and each interval. Their names are in the page. */
  groups: Readonly<Record<string, readonly SpotId[]>>;

  /** What to say about a new one, and some ideas that help to remember it. */
  introduce(id: SpotId, met: readonly SpotId[]): Words & { tips: string[] };
  /** Where to show it, one place after the other. */
  tour(id: SpotId): readonly Place[];
  /** How it looks there. */
  present(id: SpotId, place: Place): Board;
  /** Where a press moves it, if it can be moved. */
  moveTo(id: SpotId, spot: Spot): Place | null;

  /** Where to ask for it. `asked` is how often that was done, and `before` where the last one was. */
  placeFor(id: SpotId, asked: number, before: Place): Place;
  /** `byHand` is what to do while no microphone listens. */
  ask(question: Question, byHand: string): Words & { board: Board };
  choices(met: readonly SpotId[]): Choice[];
  /** The choice that a key on the keyboard stands for. */
  keyOf(e: Pick<KeyboardEvent, 'key' | 'code' | 'shiftKey'>): number | null;
  judge(question: Question, key: number): Judged;
  /** The same for a fret that was pressed. */
  tap(question: Question, fret: number): Judged;
  /** The same for a note that the microphone heard. Playing an interval starts with its root, so that is no mistake. */
  hear(question: Question, heard: Heard): 'right' | 'wrong' | 'root' | 'unsure';
  /** What to say about a note that wasn't the right one. */
  reply(question: Question, heard: Heard): string;
  /** The answer, before they say whether they had it. */
  uncover(question: Question): { sub: string; board: Board };

  answered(question: Question, ok: boolean, said: Said | null): Board;
  /** What it was, in the words that follow "Right," or a miss. */
  verdict(question: Question, ok: boolean, said: Said | null): string;
  /** Ideas that help to remember it, after a miss. */
  tips(id: SpotId): string[];
  /** A spot that was pressed on the map: what to sound, and what it is, if it is something to learn. `part` counts the necks of the map. */
  onMap(spot: Spot, part: number): { place: Place; item?: MapItem };
}
/** Something to learn on the map, and what to call it. */
export interface MapItem {
  id: SpotId;
  words: string;
}

/** How well something on the map is known: how that looks, and in words. */
export type Known = (id: SpotId) => { kind: Mark['kind']; how: string };

/** Steps from a note up to its overtones, the second to the sixth. */
const UNDERTONES = [12, 19, 24, 28, 31];
/** Compares a note from the microphone with the one that is asked for. */
export function compare(wanted: number, { midi, sure, alone }: Heard): 'right' | 'wrong' | 'unsure' {
  const above = wanted - midi;
  if (!above) return 'right';
  // the right note over a string that still rings can sound like one much lower note
  return !sure || (!alone && UNDERTONES.includes(above)) ? 'unsure' : 'wrong';
}
/** "C on the A string, D on the A string and E on the D string". Some names have a comma of their own, and then a semicolon stands between them. */
export const listOf = (names: readonly string[]): string =>
  names.length > 1 ? `${names.slice(0, -1).join(names.some((name) => name.includes(',')) ? '; ' : ', ')} and ${names.at(-1)}` : names.join();
/** "an octave too low", for the right note in the wrong octave. */
export function octavesOff(wanted: number, { midi }: Pick<Heard, 'midi'>): string {
  const above = wanted - midi;
  const octaves = ['', 'an octave', 'two octaves', 'three octaves'][Math.abs(above) / 12];
  return octaves && `${octaves} too ${above > 0 ? 'low' : 'high'}`;
}
/** "Fret 3. Did you play that one?" */
export const didYou = (fret: number): string => `${fret ? `Fret ${fret}` : 'The open string'}. Did you play that one?`;
