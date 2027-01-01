/**
 * Log in and log out in the top bar. Firebase is only fetched once someone
 * opens the menu, so the open pages stay fast and don't contact it.
 */
import { takeFarewell } from './farewell';
import type { Account } from './firebase';
import { writeNote } from './note';

type Session = typeof import('./session');

const menu = document.getElementById('account-menu') as HTMLDetailsElement;
const summary = menu.querySelector('summary')!;
const google = menu.querySelector<HTMLButtonElement>('.google')!;
const out = document.getElementById('log-out') as HTMLButtonElement;
/** A locked page keeps the note about who is signed in itself. */
const isLocked = !!document.getElementById('gate');

const say = (words: string) => {
  document.getElementById('account-say')!.textContent = words;
};

let session: Session | null = null;
let current: Account | null = null;
/** Someone pressed Google's button here, and isn't in yet. */
let entering = false;

let loading: Promise<Session> | null = null;
/** Settles once it is known who is signed in. */
function load(): Promise<Session> {
  loading ??= import('./session').then(
    (m) => {
      session = m;
      return new Promise((known) =>
        m.watchAccount((account) => {
          current = account;
          const approved = isLocked ? null : m.greet(account);
          if (account && entering) void Promise.resolve(approved).then(entered);
          known(m);
        }),
      );
    },
    (e) => {
      loading = null; // try again the next time
      throw e;
    },
  );
  return loading;
}

function entered(approved: boolean | null): void {
  entering = false;
  google.removeAttribute('aria-busy');
  if (approved !== false) menu.open = false; // otherwise the menu says that they aren't approved yet
  summary.focus();
}

menu.addEventListener('toggle', () => {
  if (menu.open) load().catch(() => {}); // pressing a button says so
  else say('');
});

let presses = 0;
google.addEventListener('click', async () => {
  // at once if possible: browsers can block a window that opens later
  const early = !session;
  const going = session ? session.signIn() : load().then((m) => m.signIn());
  const press = ++presses;
  entering = true;
  say('');
  google.setAttribute('aria-busy', 'true');
  try {
    await going;
  } catch (e) {
    if (press !== presses) return; // they pressed again, which gives up the first window
    entering = false;
    google.removeAttribute('aria-busy');
    if (!session) say("That didn’t load. Check your connection, then load the page again.");
    else if (early && session.codeOf(e) === 'auth/popup-blocked') say('It is ready now. Press the button once more.');
    else say(session.signInProblem(e));
  }
});

out.addEventListener('click', async () => {
  if (out.hasAttribute('aria-busy')) return;
  out.setAttribute('aria-busy', 'true');
  out.textContent = 'Logging out';
  say('');
  try {
    const { logOut } = await load();
    if (current) await logOut(current);
    if (!isLocked) {
      writeNote(null);
      say(takeFarewell());
    }
    if (!document.getElementById('account-say')!.textContent) menu.open = false;
    summary.focus();
  } catch {
    say("You’re still logged in. Check your connection, then load the page again.");
  }
  out.removeAttribute('aria-busy');
  out.textContent = 'Log out';
});
