/** The door to the trainer: Google sign-in, the list of approved people, and saving to their account. */
import { codeOf, confirmAccount, deleteAccount, deleteProgress, isApproved, leave, signIn, signInProblem, updateProgress, watchAccount, type Account } from '../account/firebase';
import type { Saved } from './engine';
import { forget, forgetBeforeAccounts, isSame, load, loadBeforeAccounts, mergeBackup, mergeDevices, parseState, placeFor } from './storage';
import { Sync } from './sync';

type Door = 'checking' | 'out' | 'denied' | 'trouble';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const FAREWELL = 'fantastic-fretboard.farewell';

export function openTrainer(): void {
  let inside: Account | null = null;
  /** Counts sign-ins, so that an answer about an earlier one is ignored. */
  let visit = 0;
  let current: Account | null = null;

  const tell = (words: string) => {
    $('gate-note').textContent = words;
  };
  function show(door: Door) {
    const had = $('gate').contains(document.activeElement);
    for (const panel of document.querySelectorAll<HTMLElement>('#gate [data-door]')) panel.hidden = panel.dataset.door !== door;
    // the button that had the focus is gone: go on from the new heading
    if (had) document.querySelector<HTMLElement>(`#gate [data-door="${door}"] h2`)?.focus();
  }

  /** Merges `mine` with the account's copy, stores the result there and gives it back. */
  async function exchange(account: Account, mine: () => Saved): Promise<Saved> {
    let merged = mine();
    await updateProgress(account, (text) => {
      const online = parseState(text);
      merged = online ? mergeDevices(mine(), online) : mine();
      const nothingNew = online ? isSame(merged, online) : !Object.keys(merged.it).length && !merged.set.u;
      return nothingNew ? null : JSON.stringify(merged);
    });
    return merged;
  }

  async function enter(account: Account) {
    const mine = ++visit;
    const place = placeFor(account.uid);
    tell('');
    show('checking');
    let state = load(place);
    let brought = 0;
    let reached = true;
    try {
      const approved = await isApproved(account);
      if (mine !== visit) return;
      if (!approved) {
        for (const e of document.querySelectorAll('.gate-email')) e.textContent = account.email;
        return show('denied');
      }
      const earlier = loadBeforeAccounts();
      if (earlier) ({ state, restored: brought } = mergeBackup(state, earlier));
      state = await exchange(account, () => state);
    } catch (e) {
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
    if (brought) {
      forgetBeforeAccounts(); // it is in this account's copy now
      trainer.say(`The progress that was already in this browser is now in your account: ${brought} ${brought === 1 ? 'spot' : 'spots'}.`);
    }

    document.addEventListener('visibilitychange', () => (document.hidden ? void sync.flush() : sync.refresh()));
    addEventListener('pagehide', () => void sync.flush());
    addEventListener('online', () => void sync.flush());

    $('sign-out').addEventListener('click', async (e) => {
      (e.currentTarget as HTMLButtonElement).disabled = true;
      // leave nothing behind on a shared computer, unless this is the only copy
      if (await sync.flush()) forget(place);
      await sync.stop();
      await leave();
    });
    beforeDelete = async () => {
      await sync.stop();
      forget(place);
    };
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

  let beforeDelete = async () => {};
  let notDeleted = () => {};
  async function remove(account: Account) {
    await confirmAccount(); // first, because it may open a window
    await beforeDelete();
    try {
      await deleteProgress(account);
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
      try {
        sessionStorage.setItem(FAREWELL, '1');
      } catch {}
      try {
        if (current) await remove(current);
      } catch (e) {
        note.textContent = signInProblem(e) || 'Nothing was deleted.';
        try {
          sessionStorage.removeItem(FAREWELL);
        } catch {}
      }
      sure.disabled = ask.disabled = false;
      open(false);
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
    try {
      if (sessionStorage.getItem(FAREWELL)) tell('Your account and everything saved in it are deleted.');
      sessionStorage.removeItem(FAREWELL);
    } catch {}
  });
}
