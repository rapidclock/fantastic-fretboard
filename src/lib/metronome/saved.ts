/**
 * The saved rhythms of an account. Each has an entry of its own among its
 * owner's choices, under its name, so that two open tabs or two devices can
 * both save one and neither loses the other's. What is deleted leaves an empty
 * entry, or an older copy on another device would bring it back.
 */
import type { Preferences } from '../account/preferences';
import { fromText } from './pattern';

const EACH = 'metronome.saved.';
/** Until January 2027 all of them were one list. Those that haven't changed since are still in it. */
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
  constructor(private readonly kept: Pick<Preferences, 'get' | 'set' | 'under'>) {}

  /** The newest first. */
  all(): Saved {
    const own = this.kept.under(EACH);
    return [...own.filter(([, text]) => typeof text === 'string' && !!fromText(text)), ...this.older()] as Saved;
  }
  /** One with this name makes way for it. False if there is no room. */
  add(name: string, text: string): boolean {
    if (JSON.stringify([[name, text], ...this.all().filter(([other]) => other !== name)]).length > MOST) return false;
    this.put(name, text);
    return true;
  }
  drop(name: string): void {
    this.put(name, '');
  }

  private older(): Saved {
    const own = new Set(this.kept.under(EACH).map(([name]) => name));
    return readSaved(this.kept.get(LIST, '[]')).filter(([name]) => !own.has(name));
  }
  private put(name: string, text: string): void {
    this.kept.set(EACH + name, text);
    if (this.kept.get(LIST, '[]') !== '[]') this.kept.set(LIST, JSON.stringify(this.older()));
  }
}
