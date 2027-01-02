/** Keeps somebody's progress saved while they are on a page that works with it: the Trainer, or Ear Training. */
import { codeOf, type Account } from '../account/firebase';
import type { Inside } from '../account/leaving';
import type { Saved } from './engine';
import { exchangeProgress } from './online';
import { placeFor, rememberMicrophone } from './storage';
import { Sync, type SyncResult } from './sync';

export interface KeptOptions {
  state: Saved;
  /** Name of this account's copy in the browser. */
  place: string;
  /** Something changed, to be saved to the account soon. */
  onChange(): void;
  /** A round ended or something big changed: a good moment to save at once. */
  onPause(): void;
}
export interface Kept {
  state(): Saved;
  /** Takes over progress from another device. */
  adopt(state: Saved): void;
  /** Shows how saving to the account went. */
  report(result: SyncResult): void;
}

/** Starts the page. `reached` is false when the account doesn't answer, and the progress is only what this browser has. */
export function keepSaved<K extends Kept>(account: Account, { state, reached }: { state: Saved; reached: boolean }, start: (options: KeptOptions) => K): { page: K; inside: Inside } {
  const place = placeFor(account.uid);
  const sync = new Sync({
    exchange: () => exchangeProgress(account, page.state),
    adopt: (merged) => page.adopt(merged),
    report: (result) => page.report(result),
    isRefusal: (e) => codeOf(e) === 'permission-denied',
  });
  // the first screen counts as a pause, before there is anything to save
  let ready = false;
  const page = start({ state, place, onChange: () => sync.changed(), onPause: () => ready && void sync.flush() });
  ready = true;
  if (!reached) {
    page.report('unreachable');
    sync.changed();
  }

  document.addEventListener('visibilitychange', () => (document.hidden ? void sync.flush() : sync.refresh()));
  addEventListener('online', () => void sync.flush());

  return {
    page,
    inside: {
      async leave() {
        rememberMicrophone(place, false);
        await sync.flush();
        // what this browser has stays until tidyProgress() has compared it with the account: a page from before
        // something new was saved may have left that out there since
        await sync.stop();
      },
      stop: () => sync.stop(),
    },
  };
}
