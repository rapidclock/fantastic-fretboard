/**
 * The saved rhythms of an account. Each has an entry of its own among its
 * owner's choices, under its name, so that two open tabs or two devices can
 * both save one and neither loses the other's. What is deleted leaves an empty
 * entry, or an older copy on another device would bring it back.
 */
import type { Preferences } from '../account/preferences';
import { fromText } from './pattern';

const EACH = 'metronome.saved.';
/**
 * Until January 2027 all of them were one list. Those that haven't changed since are still in it. It is never written
 * again: a page from before that is still open somewhere may just have saved something there.
 */
const LIST = 'metronome.saved';
/** An account holds 9,000 characters for all pages together, so saved ones may take up this much. */
const MOST = 3000;

export type Saved = [name: string, text: string][];
export function readSaved(text: string): Saved {
  try {
    const all = JSON.parse(text) as unknown;
    return Array.isArray(all) ? (all as unknown[]).filter((one): one is [string, string] => Array.isArray(one) && one.length === 2 && one.every((x) => typeof x === 'string') && !!fromText(one[1])) : [];
  } catch {
    return [];
  }
}

export class SavedRhythms {
  constructor(private readonly kept: Pick<Preferences, 'get' | 'set' | 'under' | 'hasRoom'>) {}

  /** The newest first. */
  all(): Saved {
    const own = this.kept.under(EACH);
    return [...own.filter(([, text]) => typeof text === 'string' && !!fromText(text)), ...this.older()] as Saved;
  }
  /** One with this name makes way for it. False if there is no room. */
  add(name: string, text: string): boolean {
    if (JSON.stringify([[name, text], ...this.all().filter(([other]) => other !== name)]).length > MOST || !this.kept.hasRoom(EACH + name, text)) return false;
    this.kept.set(EACH + name, text);
    return true;
  }
  drop(name: string): void {
    // an empty one may make room for others one day, but not what hides one in the list
    this.kept.set(EACH + name, this.list().some(([other]) => other === name) ? '-' : '');
  }

  private older(): Saved {
    const own = new Set(this.kept.under(EACH).map(([name]) => name));
    return this.list().filter(([name]) => !own.has(name));
  }
  private list(): Saved {
    return readSaved(this.kept.get(LIST, '[]'));
  }
}
