/**
 * A note in this browser about who is signed in, so that open pages can draw
 * the top bar and the padlocks at once without loading Firebase. The script in
 * AccountMenu.astro does the drawing. It only decides how things look. What
 * opens is decided by the gate, and what can be read by Google.
 */
import type { Account } from './firebase';

/** Base.astro and AccountMenu.astro read this too, before the page is drawn. */
export const KEY = 'fantastic-fretboard.account';

export interface AccountNote {
  name: string | null;
  email: string;
  /** Address of the person's Google picture. */
  picture: string | null;
  /** What the list of approved people said. Null until it has been asked. */
  approved: boolean | null;
}

export function readNote(): AccountNote | null {
  try {
    const note = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<AccountNote> | null;
    return note && typeof note.email === 'string' ? { name: note.name ?? null, email: note.email, picture: note.picture ?? null, approved: typeof note.approved === 'boolean' ? note.approved : null } : null;
  } catch {
    return null;
  }
}

/** `approved` is left out when it isn't known yet, and then keeps what was known about the same person. */
export function writeNote(account: Account | null, approved?: boolean): void {
  const before = readNote();
  const known = approved ?? (before?.email === account?.email ? (before?.approved ?? null) : null);
  const note: AccountNote | null = account && { name: account.name, email: account.email, picture: account.picture, approved: known };
  document.dispatchEvent(new CustomEvent('account-note', { detail: note }));
  try {
    if (note) localStorage.setItem(KEY, JSON.stringify(note));
    else localStorage.removeItem(KEY);
  } catch {}
}
