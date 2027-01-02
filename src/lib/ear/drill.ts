/** What every skill can do: teach a sound, ask about one, and explain the answer. */
import type { Heard } from '../trainer/pitch';
import type { Strip } from './strip';

/** A piece of the big line. */
export interface Part {
  text: string;
  /** key: the key or what else stands out. name: what it is about. Or the color of a number. */
  look?: 'key' | 'name' | { tint: string };
  /** No space before it. */
  tight?: boolean;
}
export type Verdict = 'right' | 'wrong' | 'part-right' | 'part-wrong';
/** Where things stand: listen to an example, listen to a question, answer it, and how it went. */
export type Stand = 'listen' | 'turn' | 'right' | 'wrong' | 'shown';
/** What the page says: where things stand, the big line, and one more sentence. */
export interface Words {
  stand?: Stand;
  tag?: string;
  line?: Part[];
  more?: string;
  /** The button to go on. */
  go?: string;
}
/** What a drill can ask of the page around it. */
export interface Page {
  /** A press on the stage that answers, or plays something at any other time. */
  press(id: string, at?: number): void;
  /** What can be asked: all that was learned, or in Practice only what was picked. */
  known(): readonly string[];
  /** All right answers so far. */
  right(): number;
  /** Chords in a row, where they picked that themselves. */
  row(): number | null;
  strip: Strip;
  /** The sound in question has been heard: answers count from now on. */
  heard(): void;
  /** An answer on the stage is complete. */
  done(right: boolean): void;
  say(text: string): void;
  /** The neck is drawn for a left-handed guitar, as set in the Trainer. */
  isLefty(): boolean;
}
export interface Drill {
  /** The picture stands beside the keys, where there is room. Without keys the answer is given on the stage. */
  keys: 'beside' | 'below' | null;
  /** Draws its stage, empty. */
  open(stage: HTMLElement, page: Page): void;
  /** A new sound: plays it and shows what it is. Resolves to false if something else took over. */
  teach(id: string): Promise<boolean>;
  /** What a lesson says, where the page's own words are not enough. */
  lesson?(id: string): Words;
  /** Before a question: when they are different from now on, shows an example and says how. */
  step?(): Words | null;
  /** Goes on where someone with so many right answers is. */
  resume?(right: number): void;
  /** An example for the list of all sounds. */
  sample(id: string): Promise<boolean>;
  ask(id: string): Promise<boolean>;
  /** Plays every box on the screen again, from the first one. */
  again(): Promise<boolean>;
  /** The big line while it asks. */
  question(): Part[];
  /** What is heard, and what to do with it. `onGuitar`: they answer with their own. */
  how(onGuitar?: boolean): string;
  /** Where the answer can be played on a guitar, the note that may still ring on it. Null while none is waited for. */
  rings?(): number | null;
  /** A note from their guitar. True once it has been dealt with. */
  hear?(note: Heard, early: boolean): boolean;
  /** The keys to choose from, where it isn't all that are known. */
  answers?(): string[];
  /** The second line of a key, where it depends on what is being heard. */
  small?(id: string): string;
  /** An answer, or null for "I don't know". Some questions have several parts. `wanted` is the key that has to light up. */
  judge(id: string | null): { verdict: Verdict; wanted: string };
  /** Shows and plays the answer. */
  right(): Promise<boolean>;
  wrong(chosen: string | null, at?: number): Promise<boolean>;
  /** How it went, where the page's own words are not enough. */
  told?(): Words;
  /** After a wrong answer: plays another one next to the right one. */
  compare(id: string, at?: number): Promise<boolean>;
  /** A hint that depends on the key. */
  hint?(id: string): string;
  askable?(id: string, met: readonly string[]): boolean;
  /** How each sound of the question went, where there are several. */
  slips?(): { right: string[]; wrong: { asked: string; chosen: string | null }[] };
  /** Waits for Next even after a right answer. */
  readonly byHand?: boolean;
}
export const pick = <T>(all: readonly T[]): T => all[Math.floor(Math.random() * all.length)];
/** Another one than last time. */
export function other<T>(all: readonly T[], last: T | undefined): T {
  const rest = all.filter((one) => one !== last);
  return pick(rest.length ? rest : all);
}
