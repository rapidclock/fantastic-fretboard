/**
 * The door to every locked page: Google sign-in and the list of approved
 * people. The page stays hidden until someone approved is in. This door only
 * hides things. What nobody else can get at, the saved data, is guarded by
 * firestore.rules on Google's side.
 */
import { takeFarewell } from './farewell';
import { AccountGone, codeOf, isApproved, isWindowReady, signIn, signInProblem, USED_UP, watchAccount, type Account } from './firebase';
import { forgetAll, setInside, type Inside } from './leaving';
import { readNote, writeNote } from './note';

type Door = 'checking' | 'out' | 'denied' | 'trouble';

/** Starts the page. It is visible by now. */
export type Opener = () => Inside | void;
export interface LockedPage {
  /** Fetches what the page needs, while it is still closed. If this fails, the page doesn't open. */
  load(account: Account): Promise<Opener>;
  /** The same from what this browser has, for when the account can't be reached. Null if that isn't enough. */
  loadHere?(account: Account): Promise<Opener> | null;
}

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const LONG_WAIT = 5000;
/** Someone was expected to come straight in, and now they have to sign in: the next time, the page gets Google's window ready first. */
const needsWindow = () => !isWindowReady && !readNote()?.approved;

export function openGate(page: LockedPage): void {
  let inside: Account | null = null;
  /** Counts sign-ins, so that an answer about an earlier one is ignored. */
  let visit = 0;
  let current: Account | null = null;
  /** Who isn't on the list. What they saved here goes once someone else signs in. */
  let refused: Account | null = null;

  const tell = (words: string) => {
    $('gate-note').textContent = words;
  };
  let slow: ReturnType<typeof setTimeout> | undefined;
  /** Says why someone was signed out. Before the page loads again, that waits for the next time. */
  const sayGoodbye = () => {
    const words = isWindowReady ? takeFarewell() : '';
    if (words) tell(words);
  };
  function show(door: Door) {
    clearTimeout(slow);
    tell('');
    if (door === 'checking') slow = setTimeout(() => tell("This is taking longer than usual. If it doesn’t open, check your connection and load the page again."), LONG_WAIT);
    else $('gate').dataset.seen = ''; // from now on, "Opening" shows at once
    const had = $('gate').contains(document.activeElement);
    for (const panel of document.querySelectorAll<HTMLElement>('#gate [data-door]')) panel.hidden = panel.dataset.door !== door;
    // the button that had the focus is gone: go on from the new heading
    if (had) document.querySelector<HTMLElement>(`#gate [data-door="${door}"] h2`)?.focus();
  }

  async function enter(account: Account) {
    const mine = ++visit;
    show('checking');
    let open: Opener;
    try {
      const approved = await isApproved(account);
      if (mine !== visit) return;
      if (!approved) {
        writeNote(account, false);
        if (needsWindow()) return location.reload(); // for "Use another account"
        refused = account;
        for (const e of document.querySelectorAll('.gate-email')) e.textContent = account.email;
        return show('denied');
      }
      refused = null;
      writeNote(account, true);
      open = await page.load(account);
    } catch (e) {
      if (e instanceof AccountGone) return sayGoodbye();
      if (mine !== visit) return;
      const anyway = codeOf(e) === 'permission-denied' ? null : page.loadHere?.(account);
      if (!anyway) {
        $('trouble-why').textContent =
          codeOf(e) === 'resource-exhausted'
            ? USED_UP
            : codeOf(e) === 'permission-denied'
              ? "You are signed in, but the site’s database turned the request away. That is a problem with the site, not with your account."
              : "Your account couldn’t be reached. Check your connection, then try again.";
        return show('trouble');
      }
      open = await anyway;
    }
    if (mine !== visit) return current ? undefined : sayGoodbye();

    clearTimeout(slow);
    inside = account;
    const hadFocus = $('gate').contains(document.activeElement);
    $('gate').hidden = true;
    $('inside').hidden = false;
    setInside(open() ?? {});
    if (hadFocus) document.querySelector<HTMLElement>('#inside > :not([hidden]) h1')?.focus({ preventScroll: true });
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

  watchAccount((account) => {
    current = account;
    // a clean page for whoever comes next, so that one person's things never show for another
    if (inside) {
      if (account?.uid !== inside.uid) {
        writeNote(account);
        location.reload();
      }
      return;
    }
    if (refused && account && account.uid !== refused.uid) forgetAll(refused);
    if (!account) refused = null; // logging out has dealt with it
    writeNote(account);
    if (account) return void enter(account);
    visit++;
    if (needsWindow()) return location.reload(); // it says goodbye then
    show('out');
    tell(takeFarewell());
  });
  show('checking');
  void import('./session').catch(() => {}); // for the menu, which then can log out without a connection too
}
