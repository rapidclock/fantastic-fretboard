/**
 * Small choices that follow someone from page to page and device to device,
 * such as their favorite shape for a kind of chord. Each has the time it was
 * made, and when two devices disagree, the later choice counts.
 *
 * Nothing here ever stops a page. While the account can't take them, choices
 * are kept in this browser, and saved the next time.
 */
import { leaveFarewell } from './farewell';
import { AccountGone, codeOf, leave, updateStored, type Account } from './firebase';

export type Choice = string | number | boolean;
type Choices = Record<string, [value: Choice, at: number]>;

const placeFor = (uid: string) => `fantastic-fretboard.preferences.${uid}`;
const SAVE_AFTER = 1500;
/** How long a page waits for choices made elsewhere before it opens without them. */
const LONGEST = 4000;
/** The database takes 10,000 characters: about 180 favorite shapes. */
const MOST = 9000;
/** So much of it stays free for small choices that someone hasn't made yet. */
const LATER = 1000;

export function readChoices(text: string | null): Choices {
  const choices: Choices = {};
  try {
    const raw = JSON.parse(text ?? 'null') as { v?: unknown; p?: Record<string, unknown> } | null;
    if (raw?.v !== 1 || typeof raw.p !== 'object') return choices;
    for (const [key, entry] of Object.entries(raw.p ?? {})) {
      if (!Array.isArray(entry)) continue;
      const [value, at] = entry as unknown[];
      if (['string', 'number', 'boolean'].includes(typeof value) && typeof at === 'number' && at >= 0) choices[key] = [value as Choice, at];
    }
  } catch {}
  return choices;
}
export const writeChoices = (choices: Choices): string => JSON.stringify({ v: 1, p: choices });

export function mergeChoices(a: Choices, b: Choices): Choices {
  const merged = { ...a };
  for (const [key, entry] of Object.entries(b)) if (!merged[key] || entry[1] > merged[key][1]) merged[key] = entry;
  return merged;
}
/**
 * What an account misses least if there is too much: first how a jam was written before it got another time signature,
 * and the marks of rhythms, jams and favorite shapes that are gone. Then favorite shapes, then small choices, and last
 * what someone saved.
 */
function rank([key, [value]]: [string, Choices[string]]): number {
  const isSaved = /^(metronome|jam)\.saved/.test(key);
  const isShape = key.startsWith('shape.');
  return key === 'jam.written' || ((isSaved || isShape) && value === '') ? 3 : isShape ? 2 : isSaved ? 0 : 1;
}
/** If there are too many for the database: without those that are missed least, the oldest first. */
export function fitting(choices: Choices, most = MOST): Choices {
  const kept = Object.entries(choices).sort((a, b) => rank(a) - rank(b) || b[1][1] - a[1][1]);
  while (writeChoices(Object.fromEntries(kept)).length > most) kept.pop();
  return Object.fromEntries(kept);
}
/** Whether this can be saved, and nothing that anyone would miss has to make room for it. */
export function hasRoom(choices: Choices, key: string, value: Choice): boolean {
  const all = Object.entries({ ...choices, [key]: [value, Date.now()] as Choices[string] });
  return writeChoices(Object.fromEntries(all.filter((one) => rank(one) < 3))).length <= MOST - LATER;
}
const isSame = (a: Choices, b: Choices): boolean => {
  const mark = (c: Choices) => JSON.stringify(Object.keys(c).sort().map((k) => [k, c[k][1]]));
  return mark(a) === mark(b);
};

function here(account: Account): Choices {
  try {
    return readChoices(localStorage.getItem(placeFor(account.uid)));
  } catch {
    return {};
  }
}
function keepHere(account: Account, choices: Choices): void {
  try {
    // another tab may have added some since
    localStorage.setItem(placeFor(account.uid), writeChoices(mergeChoices(here(account), choices)));
  } catch {}
}
export function forgetPreferences(account: Account): void {
  try {
    localStorage.removeItem(placeFor(account.uid));
  } catch {}
}

/** Puts these choices together with the account's own, stores the result there and gives it back. */
async function exchange(account: Account, mine: () => Choices, look = false): Promise<Choices> {
  let merged = mine();
  await updateStored('preferences', account, (text) => {
    const online = readChoices(text);
    merged = fitting(mergeChoices(online, mine()));
    return isSame(merged, online) ? null : writeChoices(merged);
  }, look);
  return merged;
}

/** The ones that the open page works with. */
let current: Preferences | null = null;

/** For signing out: whatever this browser holds goes into the account first. */
export async function tidyPreferences(account: Account): Promise<void> {
  await current?.stop();
  try {
    if (Object.keys(here(account)).length) await exchange(account, () => here(account));
    forgetPreferences(account);
  } catch {} // they stay here until they sign in again
}

export class Preferences {
  private choices: Choices;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private refused = false;
  private stopped = false;
  private saving: Promise<void> = Promise.resolve();

  private constructor(private readonly account: Account) {
    this.choices = here(account);
  }

  /** Reads someone's choices from their account, or from this browser if that doesn't work. */
  static async of(account: Account): Promise<Preferences> {
    const p = (current = new Preferences(account));
    await Promise.race([p.save(true), new Promise((done) => setTimeout(done, LONGEST))]);
    document.addEventListener('visibilitychange', () => document.hidden && p.timer && void p.save());
    return p;
  }

  get<T extends Choice>(key: string, otherwise: T, allowed?: readonly T[]): T {
    const value = this.choices[key]?.[0] as T | undefined;
    return value !== undefined && typeof value === typeof otherwise && (!allowed || allowed.includes(value)) ? value : otherwise;
  }

  /** Every choice whose key begins like this, by the rest of its key. The newest first. */
  under(prefix: string): [rest: string, value: Choice][] {
    return Object.entries(this.choices).filter(([key]) => key.startsWith(prefix)).sort(([, [, a]], [, [, b]]) => b - a).map(([key, [value]]) => [key.slice(prefix.length), value]);
  }

  hasRoom(key: string, value: Choice): boolean {
    return hasRoom(this.choices, key, value);
  }

  set(key: string, value: Choice): void {
    if (this.choices[key]?.[0] === value) return;
    // never earlier than the choice it replaces, even if a device's clock is wrong
    this.choices[key] = [value, Math.max(Date.now(), (this.choices[key]?.[1] ?? 0) + 1)];
    if (this.stopped) return; // leaving: this browser's copy may be gone already
    keepHere(this.account, this.choices);
    if (this.timer || this.refused) return;
    this.timer = setTimeout(() => void this.save(), SAVE_AFTER);
  }

  async stop(): Promise<void> {
    this.stopped = true;
    clearTimeout(this.timer);
    this.timer = undefined;
    await this.saving;
  }

  private save(look = false): Promise<void> {
    clearTimeout(this.timer);
    this.timer = undefined;
    return (this.saving = this.send(look));
  }
  private async send(look: boolean): Promise<void> {
    try {
      const merged = await exchange(this.account, () => this.choices, look);
      this.choices = mergeChoices(merged, this.choices);
      keepHere(this.account, this.choices);
    } catch (e) {
      if (codeOf(e) === 'permission-denied') this.refused = true; // the page still works, with this browser's copy
      if (!(e instanceof AccountGone)) return;
      forgetPreferences(this.account);
      leaveFarewell('This account was deleted on another device.');
      await leave();
    }
  }
}
