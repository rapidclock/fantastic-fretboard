/** Opens the trainer for someone approved, with their progress, and keeps it saved. */
import { openGate, type Opener } from '../account/gate';
import { codeOf, type Account } from '../account/firebase';
import type { Saved } from './engine';
import { exchangeProgress } from './online';
import { forget, forgetBeforeAccounts, load, loadBeforeAccounts, mergeBackup, placeFor, rememberMicrophone } from './storage';
import { Sync } from './sync';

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
  const place = placeFor(account.uid);
  return () => {
    const sync = new Sync({
      exchange: () => exchangeProgress(account, trainer.state),
      adopt: (merged) => trainer.adopt(merged),
      report: (result) => trainer.report(result),
      isRefusal: (e) => codeOf(e) === 'permission-denied',
    });
    // the first screen counts as a pause, before there is anything to save
    let ready = false;
    const trainer = startTrainer({ state, place, onChange: () => sync.changed(), onPause: () => ready && void sync.flush() });
    ready = true;
    if (!reached) {
      trainer.report('unreachable');
      sync.changed();
    }
    if (took) forgetBeforeAccounts(); // all of it is in this account's copy now
    if (brought && reached) {
      trainer.say(`The progress that was already in this browser is now in your account: ${brought} ${brought === 1 ? 'spot' : 'spots'}.`);
    }

    document.addEventListener('visibilitychange', () => (document.hidden ? void sync.flush() : sync.refresh()));
    addEventListener('online', () => void sync.flush());

    return {
      async leave() {
        rememberMicrophone(place, false);
        const saved = await sync.flush();
        await sync.stop();
        if (saved) forget(place);
      },
      stop: () => sync.stop(),
      resume: () => sync.resume(),
    };
  };
}

export function openTrainer(): void {
  openGate({
    async load(account) {
      let state = await exchangeProgress(account, () => load(placeFor(account.uid)));
      const earlier = loadBeforeAccounts();
      if (!earlier) return opener(account, { state, reached: true });
      // after the account's own copy is in, so that starting over elsewhere doesn't erase it
      const { state: joined, restored } = mergeBackup(state, earlier);
      state = await exchangeProgress(account, () => joined);
      return opener(account, { state, brought: restored, took: true, reached: true });
    },
    // someone who has practiced in this browser can go on: it is saved once the account can be reached
    loadHere(account) {
      const state = load(placeFor(account.uid));
      return Object.keys(state.it).length ? opener(account, { state, reached: false }) : null;
    },
  });
}
