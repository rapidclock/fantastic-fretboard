/** The trainer's progress as a file to keep. */
import type { Account } from '../account/firebase';
import { realWorld, type Saved } from './engine';
import { exchangeProgress } from './online';
import { load, placeFor } from './storage';

/** Hands the file to the browser, and says what it is called. */
export function downloadBackup(state: Saved, day = realWorld.day()): string {
  const file = new Blob([JSON.stringify(state)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = `fretboard-trainer-${day}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000); // an iPhone asks before it downloads
  return a.download;
}

/** The same from any page: the account's progress together with what only this browser has. */
export const downloadBackupOf = async (account: Account): Promise<string> => downloadBackup(await exchangeProgress(account, () => load(placeFor(account.uid))));
