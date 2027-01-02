/** Opens Ear Training for someone approved, with their progress, and keeps it saved. */
import type { Account } from '../account/firebase';
import { openGate, type Opener } from '../account/gate';
import type { Saved } from '../trainer/engine';
import { keepSaved } from '../trainer/keep';
import { exchangeProgress } from '../trainer/online';
import { isPracticed, load, placeFor } from '../trainer/storage';

async function opener(account: Account, state: Saved, reached: boolean): Promise<Opener> {
  const { startEarTraining } = await import('./app');
  return () => keepSaved(account, { state, reached }, startEarTraining).inside;
}

export function openEarTraining(): void {
  openGate({
    load: async (account) => opener(account, await exchangeProgress(account, () => load(placeFor(account.uid)), true), true),
    // someone who has practiced in this browser can go on: it is saved once the account can be reached
    loadHere(account) {
      const state = load(placeFor(account.uid));
      return isPracticed(state) ? opener(account, state, false) : null;
    },
  });
}
