/**
 * The jams that someone saved. Each has an entry of its own among its owner's
 * choices, like the saved rhythms of the Metronome, so that two open tabs or two
 * devices can both save one and neither loses the other's. What is deleted
 * leaves an empty entry, or an older copy on another device would bring it back.
 */
import type { Preferences } from '../account/preferences';
import { tuneFrom, tuneText, type Tune } from './text';

const EACH = 'jam.saved.';
/** An account holds 9,000 characters for all pages together, so saved ones may take up this much: about 50 with four chords each. */
const MOST = 4000;
/** What they take there, with the time of each. */
const sizeOf = (texts: [id: string, text: string][]): number => JSON.stringify(Object.fromEntries(texts.map(([id, text]) => [EACH + id, [text, Date.now()]]))).length;

export interface SavedJam extends Tune {
  id: string;
  name: string;
}

export class SavedJams {
  constructor(private readonly kept: Pick<Preferences, 'set' | 'under' | 'hasRoom'>) {}

  /** The one that was made last comes first. */
  all(): SavedJam[] {
    return this.texts().flatMap(([id, text]) => {
      const tune = tuneFrom(text);
      return tune?.jam.name ? [{ ...tune, jam: { ...tune.jam, own: id }, id, name: tune.jam.name }] : [];
    });
  }
  find(id: string | undefined): SavedJam | undefined {
    return this.all().find((one) => one.id === id);
  }
  /** In the place of the one with this id, or as a new one. Gives back the id, or null if there is no room. */
  save(tune: Tune, name: string, id = this.freeId()): string | null {
    const text = tuneText({ ...tune, jam: { ...tune.jam, name } });
    if (sizeOf([...this.texts(), [id, text]]) > MOST || !this.kept.hasRoom(EACH + id, text)) return null;
    this.kept.set(EACH + id, text);
    return id;
  }
  drop(id: string): void {
    this.kept.set(EACH + id, '');
  }

  /** Two of one name would be hard to tell apart. */
  isTaken(name: string, but?: string): boolean {
    return this.all().some((one) => one.id !== but && one.name.toLowerCase() === name.toLowerCase());
  }
  /** A name for a new one: the one it has in the list, or "Jam 1", "Jam 2" and so on. */
  freeName(name = ''): string {
    if (name && !this.isTaken(name)) return name;
    const numbered = (n: number) => `${name || 'Jam'} ${n}`;
    let n = name ? 2 : 1;
    while (this.isTaken(numbered(n))) n++;
    return numbered(n);
  }

  private texts(): [id: string, text: string][] {
    const all = this.kept.under(EACH).filter((one): one is [string, string] => typeof one[1] === 'string' && one[1] !== '');
    return all.sort(([a], [b]) => (a < b ? 1 : -1));
  }
  /** The moment in which it was made, so that ids are in order. */
  private freeId(): string {
    const taken = new Set(this.kept.under(EACH).map(([id]) => id));
    let now = Date.now();
    while (taken.has(now.toString(36))) now++;
    return now.toString(36);
  }
}
