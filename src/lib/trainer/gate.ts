/** The door to the trainer: Google sign-in, the list of approved people, and saving to their account. */
import { AccountGone, codeOf, confirmAccount, deleteAccount, deleteProgress, isApproved, leave, signIn, signInProblem, updateProgress, watchAccount, type Account } from '../account/firebase';
import type { Saved } from './engine';
import { forget, forgetBeforeAccounts, isSame, load, loadBeforeAccounts, mergeBackup, mergeDevices, parseState, placeFor, rememberMicrophone } from './storage';
import { Sync } from './sync';

type Door = 'checking' | 'out' | 'denied' | 'trouble';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const DELETED = 'Your account and everything saved in it are deleted.';
const LONG_WAIT = 5000;
/** A message to show once the page has loaded again. */
const farewell = {
  key: 'fantastic-fretboard.farewell',
  leave(words: string | null) {
    try {
      if (words) sessionStorage.setItem(this.key, words);
      else sessionStorage.removeItem(this.key);
    } catch {}
  },
  take(): string {
    try {
      const words = sessionStorage.getItem(this.key) ?? '';
      this.leave(null);
      return words;
    } catch {
      return '';
    }
  },
};

export function openTrainer(): void {
  let inside: Account | null = null;
  /** Counts sign-ins, so that an answer about an earlier one is ignored. */
  let visit = 0;
  let current: Account | null = null;

  const tell = (words: string) => {
    $('gate-note').textContent = words;
  };
  let slow: ReturnType<typeof setTimeout> | undefined;
  function show(door: Door) {
    clearTimeout(slow);
    tell('');
    if (door === 'checking') slow = setTimeout(() => tell("This is taking longer than usual. If it doesn't open, check your connection and load the page again."), LONG_WAIT);
    const had = $('gate').contains(document.activeElement);
    for (const panel of document.querySelectorAll<HTMLElement>('#gate [data-door]')) panel.hidden = panel.dataset.door !== door;
    // the button that had the focus is gone: go on from the new heading
    if (had) document.querySelector<HTMLElement>(`#gate [data-door="${door}"] h2`)?.focus();
  }

  /** Merges `mine` with the account's copy, stores the result there and gives it back. */
  async function exchange(account: Account, mine: () => Saved): Promise<Saved> {
    let merged = mine();
    try {
      await updateProgress(account, (text) => {
        const online = parseState(text, true);
        merged = online ? mergeDevices(mine(), online) : mine();
        const nothingNew = online ? isSame(merged, online) : !Object.keys(merged.it).length && !merged.set.u;
        return nothingNew ? null : JSON.stringify(merged);
      });
    } catch (e) {
      if (e instanceof AccountGone) {
        forget(placeFor(account.uid));
        farewell.leave('This account was deleted on another device.');
        await leave();
      }
      throw e;
    }
    return merged;
  }

  async function enter(account: Account) {
    const mine = ++visit;
    const place = placeFor(account.uid);
    show('checking');
    let state = load(place);
    let brought = 0;
    let took = false;
    let reached = true;
    try {
      const approved = await isApproved(account);
      if (mine !== visit) return;
      if (!approved) {
        for (const e of document.querySelectorAll('.gate-email')) e.textContent = account.email;
        return show('denied');
      }
      state = await exchange(account, () => state);
      const earlier = loadBeforeAccounts();
      if (earlier) {
        // after the account's own copy is in, so that starting over elsewhere doesn't erase it
        ({ state, restored: brought } = mergeBackup(state, earlier));
        took = true;
        state = await exchange(account, () => state);
      }
    } catch (e) {
      if (e instanceof AccountGone) return tell(farewell.take());
      if (mine !== visit) return;
      // someone who has practiced in this browser can go on: it is saved once the account can be reached
      if (codeOf(e) === 'permission-denied' || !Object.keys(state.it).length) {
        $('trouble-why').textContent =
          codeOf(e) === 'resource-exhausted'
            ? 'So many people practiced today that the site has used up its free daily allowance. It starts fresh at midnight Pacific time.'
            : codeOf(e) === 'permission-denied'
              ? "You are signed in, but the site's database turned the request away. That is a problem with the site, not with your account."
              : "Your account couldn't be reached. Check your connection, then try again.";
        return show('trouble');
      }
      reached = false;
    }
    const { startTrainer } = await import('./app');
    if (mine !== visit) return;

    inside = account;
    const hadFocus = $('gate').contains(document.activeElement);
    $('account-email').textContent = account.email;
    for (const part of document.querySelectorAll<HTMLElement>('.members')) part.hidden = false;
    $('gate').hidden = true;
    $('practice').classList.remove('locked');

    const sync = new Sync({
      exchange: () => exchange(account, trainer.state),
      adopt: (merged) => trainer.adopt(merged),
      report: (result) => trainer.report(result),
      isRefusal: (e) => codeOf(e) === 'permission-denied',
    });
    // the first screen counts as a pause, before there is anything to save
    let ready = false;
    const trainer = startTrainer({ state, place, onChange: () => sync.changed(), onPause: () => ready && void sync.flush() });
    ready = true;
    if (hadFocus) $('trainer-title').focus({ preventScroll: true });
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

    $('sign-out').addEventListener('click', async (e) => {
      const button = e.currentTarget as HTMLButtonElement;
      button.disabled = true;
      button.textContent = 'Signing out';
      // leave nothing behind on a shared computer, unless this is the only copy
      const saved = await Promise.race([sync.flush(), new Promise<boolean>((done) => setTimeout(done, LONG_WAIT, false))]);
      void sync.stop();
      rememberMicrophone(place, false);
      if (saved) forget(place);
      await leave();
    });
    beforeDelete = () => sync.stop();
    notDeleted = () => sync.resume();
  }

  /* ---------- buttons ---------- */
  /** Opens Google's window. Nothing may come before it, or the browser blocks it. */
  async function openGoogle(button: HTMLButtonElement) {
    const going = signIn();
    tell('');
    button.setAttribute('aria-busy', 'true');
    try {
      await going;
    } catch (e) {
      tell(signInProblem(e));
    }
    button.removeAttribute('aria-busy');
  }
  for (const b of document.querySelectorAll<HTMLButtonElement>('.open-google')) b.addEventListener('click', () => void openGoogle(b));
  for (const b of document.querySelectorAll<HTMLButtonElement>('.check-again')) b.addEventListener('click', () => current && void enter(current));
  $('trouble-out').addEventListener('click', () => void leave());
  $('denied-out').addEventListener('click', () => {
    if (current) forget(placeFor(current.uid)); // it can't be saved online any more
    void leave();
  });

  let beforeDelete = async () => {};
  let notDeleted = () => {};
  async function remove(account: Account) {
    await confirmAccount(); // first, because it may open a window
    await beforeDelete();
    try {
      await deleteProgress(account);
      forget(placeFor(account.uid));
      await deleteAccount();
    } catch (e) {
      notDeleted();
      throw e;
    }
  }
  for (const box of document.querySelectorAll<HTMLElement>('.delete-account')) {
    const [ask, sure] = box.querySelectorAll<HTMLButtonElement>('button:not([data-other])');
    const note = box.querySelector<HTMLElement>('[role="status"]')!;
    const first = ask.textContent;
    const open = (on: boolean) => {
      sure.hidden = !on;
      ask.textContent = on ? 'Keep it' : first;
    };
    ask.addEventListener('click', () => open(!!sure.hidden));
    sure.addEventListener('click', async () => {
      sure.disabled = ask.disabled = true;
      note.textContent = '';
      farewell.leave(DELETED);
      try {
        if (current) await remove(current);
      } catch (e) {
        note.textContent = signInProblem(e) || 'Nothing was deleted.';
        farewell.leave(null);
      }
      const had = document.activeElement === sure || document.activeElement === document.body;
      sure.disabled = ask.disabled = false;
      open(false);
      if (had) ask.focus();
    });
  }

  watchAccount((account) => {
    current = account;
    // a clean page for whoever comes next, so that one person's progress never shows for another
    if (inside) {
      if (account?.uid !== inside.uid) location.reload();
      return;
    }
    if (account) return void enter(account);
    visit++;
    show('out');
    tell(farewell.take());
  });
  show('checking');
}
