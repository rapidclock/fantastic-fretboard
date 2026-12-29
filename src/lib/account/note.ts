/**
 * A note in this browser about who is signed in, so that open pages can draw
 * the padlocks at once without loading Firebase. It only decides how things
 * look. What opens is decided by the gate, and what can be read by Google.
 */
import type { Account } from './firebase';

/** Base.astro reads this too, before the page is drawn. */
const KEY = 'fantastic-fretboard.account';

export interface AccountNote {
  name: string | null;
  email: string;
  /** Address of the person's Google picture. */
  picture: string | null;
  /** False until the list of approved people has been asked. */
  approved: boolean;
}

export function readNote(): AccountNote | null {
  try {
    const note = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<AccountNote> | null;
    return note && typeof note.email === 'string' ? { name: note.name ?? null, email: note.email, picture: note.picture ?? null, approved: note.approved === true } : null;
  } catch {
    return null;
  }
}

/** `approved` is left out when it isn't known yet, and then keeps what was known about the same person. */
export function writeNote(account: Account | null, approved?: boolean): void {
  const before = readNote();
  const known = approved ?? (before?.email === account?.email && !!before?.approved);
  document.documentElement.toggleAttribute('data-inside', !!account && known);
  try {
    if (account) localStorage.setItem(KEY, JSON.stringify({ name: account.name, email: account.email, picture: account.picture, approved: known } satisfies AccountNote));
    else localStorage.removeItem(KEY);
  } catch {}
}
