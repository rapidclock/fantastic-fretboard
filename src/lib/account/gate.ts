/**
 * The door to every locked page: Google sign-in and the list of approved
 * people. The page stays hidden until someone approved is in. This door only
 * hides things. What nobody else can get at, the saved data, is guarded by
 * firestore.rules on Google's side.
 */
import { leaveFarewell, takeFarewell } from './farewell';
import { AccountGone, codeOf, isApproved, leave, signIn, signInProblem, watchAccount, type Account } from './firebase';
import { deleteEverything, forgetAll, HalfDeleted, logOut, setInside, type Inside } from './leaving';
import { writeNote } from './note';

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
const DELETED = 'Your account and everything saved in it are deleted.';
const LONG_WAIT = 5000;

export function openGate(page: LockedPage): void {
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

  async function enter(account: Account) {
    const mine = ++visit;
    show('checking');
    let open: Opener;
    try {
      const approved = await isApproved(account);
      if (mine !== visit) return;
      if (!approved) {
        writeNote(account, false);
        for (const e of document.querySelectorAll('.gate-email')) e.textContent = account.email;
        return show('denied');
      }
      writeNote(account, true);
      open = await page.load(account);
    } catch (e) {
      if (e instanceof AccountGone) return tell(takeFarewell());
      if (mine !== visit) return;
      const anyway = codeOf(e) === 'permission-denied' ? null : page.loadHere?.(account);
      if (!anyway) {
        $('trouble-why').textContent =
          codeOf(e) === 'resource-exhausted'
            ? 'So many people were here today that the site has used up its free daily allowance. It starts fresh at midnight Pacific time.'
            : codeOf(e) === 'permission-denied'
              ? "You are signed in, but the site's database turned the request away. That is a problem with the site, not with your account."
              : "Your account couldn't be reached. Check your connection, then try again.";
        return show('trouble');
      }
      open = await anyway;
    }
    if (mine !== visit) return;

    clearTimeout(slow);
    inside = account;
    const hadFocus = $('gate').contains(document.activeElement);
    $('account-email').textContent = account.email;
    $('gate').hidden = true;
    $('inside').hidden = false;
    setInside(open() ?? {});
    if (hadFocus) document.querySelector<HTMLElement>('#inside h1')?.focus({ preventScroll: true });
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
  $('trouble-out').addEventListener('click', () => void (current ? logOut(current) : leave()));
  $('denied-out').addEventListener('click', () => {
    if (current) forgetAll(current); // it can't be saved online any more
    void leave();
  });
  $('sign-out').addEventListener('click', async (e) => {
    const button = e.currentTarget as HTMLButtonElement;
    button.disabled = true;
    button.textContent = 'Signing out';
    if (inside) await logOut(inside);
  });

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
      leaveFarewell(DELETED);
      try {
        if (current) await deleteEverything(current);
      } catch (e) {
        note.textContent = e instanceof HalfDeleted ? 'What you saved is deleted, but your sign-in is still there. Try again in a moment.' : signInProblem(e) || 'Nothing was deleted.';
        leaveFarewell(null);
      }
      const had = document.activeElement === sure || document.activeElement === document.body;
      sure.disabled = ask.disabled = false;
      open(false);
      if (had) ask.focus();
    });
  }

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
    writeNote(account);
    if (account) return void enter(account);
    visit++;
    show('out');
    tell(takeFarewell());
  });
  show('checking');
}
