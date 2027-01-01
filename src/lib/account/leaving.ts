/** Signing out and deleting an account, from any page. */
import { forgetProgress, tidyProgress } from '../trainer/online';
import { confirmAccount, deleteAccount, deleteStored, isApproved, leave, type Account } from './firebase';
import { forgetPreferences, tidyPreferences } from './preferences';

/** What an open page can be asked to do. */
export interface Inside {
  /** Saves everything to the account and removes this browser's copy. */
  leave?(): Promise<void>;
  /** Stops saving. Settles once nothing is on its way anymore. */
  stop?(): Promise<void>;
}
let page: Inside = {};
/** Registers the page that is open, if it saves anything itself. */
export const setInside = (inside: Inside): void => void (page = inside);

const LONGEST = 5000;

/** Moves whatever this browser holds for an account into the account, whichever page it came from. */
async function tidy(account: Account): Promise<void> {
  await page.leave?.();
  const [approved] = await Promise.all([isApproved(account).catch(() => true), tidyProgress(account), tidyPreferences(account)]);
  if (!approved) forgetAll(account); // what is left can't be saved anymore
}

/** Signs out, and leaves nothing behind on a shared computer unless it is the only copy. */
export async function logOut(account: Account): Promise<void> {
  await Promise.race([tidy(account), new Promise((done) => setTimeout(done, LONGEST))]);
  void page.stop?.();
  await leave();
}

/** Removes this browser's copies without saving them. */
export function forgetAll(account: Account): void {
  forgetProgress(account);
  forgetPreferences(account);
}

/** Thrown when what someone saved is gone, but their sign-in isn't. */
export class HalfDeleted extends Error {}

/**
 * Deletes everything saved for someone, this browser's copies, and then their
 * sign-in. May open Google's window first, so call it straight from a press.
 * `confirmed` is called once that is done. Only for a page that saves nothing itself, or that could bring some of it back.
 */
export async function deleteEverything(account: Account, confirmed: () => void): Promise<void> {
  await confirmAccount();
  confirmed();
  await deleteStored(account);
  forgetAll(account);
  try {
    await deleteAccount();
  } catch (e) {
    throw new HalfDeleted('The sign-in is still there', { cause: e });
  }
}
