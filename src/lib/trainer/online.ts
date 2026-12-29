/** The trainer's progress in the learner's account, and this browser's copy of it. */
import { leaveFarewell } from '../account/farewell';
import { AccountGone, leave, updateStored, type Account } from '../account/firebase';
import type { Saved } from './engine';
import { forget, isSame, load, mergeDevices, parseState, placeFor, rememberMicrophone } from './storage';

/** Merges `mine` with the account's copy, stores the result there and gives it back. */
export async function exchangeProgress(account: Account, mine: () => Saved): Promise<Saved> {
  let merged = mine();
  try {
    await updateStored('progress', account, (text) => {
      const online = parseState(text, true);
      merged = online ? mergeDevices(mine(), online) : mine();
      const nothingNew = online ? isSame(merged, online) : !Object.keys(merged.it).length && !merged.set.u;
      return nothingNew ? null : JSON.stringify(merged);
    });
  } catch (e) {
    if (e instanceof AccountGone) {
      forget(placeFor(account.uid));
      leaveFarewell('This account was deleted on another device.');
      await leave();
    }
    throw e;
  }
  return merged;
}

export const forgetProgress = (account: Account): void => forget(placeFor(account.uid));

/** For signing out on another page: whatever progress this browser holds goes into the account first. */
export async function tidyProgress(account: Account): Promise<void> {
  const place = placeFor(account.uid);
  rememberMicrophone(place, false);
  try {
    if (localStorage.getItem(place) != null) await exchangeProgress(account, () => load(place));
    forget(place);
  } catch {} // it stays here until they sign in again
}
