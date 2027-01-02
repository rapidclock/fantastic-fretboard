/** Opens the trainer for someone approved, with their progress, and keeps it saved. */
import { openGate, type Opener } from '../account/gate';
import type { Account } from '../account/firebase';
import type { Saved } from './engine';
import { keepSaved } from './keep';
import { exchangeProgress } from './online';
import { forgetBeforeAccounts, inWords, isPracticed, load, loadBeforeAccounts, mergeBackup, placeFor } from './storage';

interface Found {
  state: Saved;
  /** Spots that came from before there were accounts. */
  brought?: number;
  /** Whether there was anything from before there were accounts. */
  took?: boolean;
  /** False when the account couldn't be reached. */
  reached: boolean;
}

async function opener(account: Account, { state, brought = 0, took = false, reached }: Found): Promise<Opener> {
  const { startTrainer } = await import('./app');
  return () => {
    const { page: trainer, inside } = keepSaved(account, { state, reached }, startTrainer);
    if (took) forgetBeforeAccounts(); // all of it is in this account's copy now
    if (brought && reached) {
      trainer.say(`The progress that was already in this browser is now in your account: ${inWords({ spots: brought })}.`);
    }
    return inside;
  };
}

export function openTrainer(): void {
  openGate({
    async load(account) {
      let state = await exchangeProgress(account, () => load(placeFor(account.uid)), true);
      const earlier = loadBeforeAccounts();
      if (!earlier) return opener(account, { state, reached: true });
      // after the account's own copy is in, so that starting over elsewhere doesn't erase it
      const { state: joined, spots } = mergeBackup(state, earlier);
      state = await exchangeProgress(account, () => joined);
      return opener(account, { state, brought: spots, took: true, reached: true });
    },
    // someone who has practiced in this browser can go on: it is saved once the account can be reached
    loadHere(account) {
      const state = load(placeFor(account.uid));
      return isPracticed(state) ? opener(account, { state, reached: false }) : null;
    },
  });
}
