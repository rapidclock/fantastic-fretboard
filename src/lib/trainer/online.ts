/** The trainer's progress in the learner's account, and this browser's copy of it. */
import { leaveFarewell } from '../account/farewell';
import { AccountGone, leave, readStored, updateStored, type Account } from '../account/firebase';
import type { Saved } from './engine';
import { forget, isSame, isUntouched, load, mergeDevices, parseState, placeFor, placesOf, rememberMicrophone, toText } from './storage';

/** Merges `mine` with the account's copy, stores the result there and gives it back. `look`: see updateStored(). */
export async function exchangeProgress(account: Account, mine: () => Saved, look = false): Promise<Saved> {
  let merged = mine();
  try {
    await updateStored('progress', account, (text) => {
      const online = parseState(text, true);
      merged = online ? mergeDevices(mine(), online) : mine();
      const nothingNew = online ? isSame(merged, online) : isUntouched(merged);
      return nothingNew ? null : toText(merged);
    }, look);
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

/** The account's progress together with what only this browser has, or just that when the account doesn't answer. Saves nothing. */
export async function lookUpProgress(account: Account): Promise<Saved> {
  const mine = load(placeFor(account.uid));
  const online = parseState(await readStored('progress', account).catch(() => null), true);
  return online ? mergeDevices(mine, online) : mine;
}

export const forgetProgress = (account: Account): void => forget(placeFor(account.uid));

/** For signing out on another page: whatever progress this browser holds goes into the account first. */
export async function tidyProgress(account: Account): Promise<void> {
  const place = placeFor(account.uid);
  rememberMicrophone(place, false);
  try {
    if (placesOf(place).some((at) => localStorage.getItem(at) != null)) await exchangeProgress(account, () => load(place));
    forget(place);
  } catch {} // it stays here until they sign in again
}
