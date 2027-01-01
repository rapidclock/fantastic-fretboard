/** The settings page: who is signed in, and deleting the account in steps that nobody takes by accident. */
import { downloadBackup } from '../trainer/backup';
import type { Saved } from '../trainer/engine';
import { lookUpProgress } from '../trainer/online';
import { takeFarewell } from './farewell';
import { codeOf, hasToConfirm, signIn, signInProblem, watchAccount, type Account } from './firebase';
import { deleteEverything, HalfDeleted } from './leaving';
import { greet } from './session';

const WORDS = 'i confirm deletion';
const LONG_WAIT = 5000;
/** Allows for signing in again in Google's window. */
const LONG_DELETE = 20_000;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const title = document.querySelector('h1')!;
const box = $<HTMLDialogElement>('delete-box');
const [first, last] = box.querySelectorAll('form');
const words = $<HTMLInputElement>('delete-words');
const now = $<HTMLButtonElement>('delete-now');
/** Says what the backup is, and then what it is called. */
const saving = $('delete-backup').nextElementSibling!;
const offer = saving.textContent;

let current: Account | null = null;
/** The trainer's progress, for the backup. Null while it isn't known, or when there is none. */
let progress: Saved | null = null;
let deleting = false;
let slow: ReturnType<typeof setTimeout> | undefined;

const say = (text: string) => void ($('settings-say').textContent = text);
function show(state: 'out' | 'in') {
  clearTimeout(slow);
  for (const part of document.querySelectorAll<HTMLElement>('[data-state]')) part.hidden = part.dataset.state !== state;
}
slow = setTimeout(() => say('This is taking longer than usual. Check your connection and load the page again.'), LONG_WAIT);

/* ---------- who is here ---------- */
watchAccount((account) => {
  current = account;
  void greet(account);
  if (deleting) return; // it says how that went itself
  say(account ? '' : takeFarewell());
  box.close();
  show(account ? 'in' : 'out');
  if (account) void findProgress(account);
});

const enter = document.querySelector<HTMLButtonElement>('.enter')!;
enter.addEventListener('click', async () => {
  const going = signIn(); // first, or the browser blocks the window
  say('');
  enter.setAttribute('aria-busy', 'true');
  try {
    await going;
    title.focus();
  } catch (e) {
    say(signInProblem(e));
  }
  enter.removeAttribute('aria-busy');
});

/** For the backup. Someone who was taken off the list only has what is left in this browser. */
async function findProgress(account: Account) {
  progress = null;
  offerBackup();
  const found = await lookUpProgress(account);
  if (current?.uid !== account.uid) return;
  progress = Object.keys(found.it).length ? found : null;
  offerBackup();
}
function offerBackup() {
  const spots = Object.keys(progress?.it ?? {}).length;
  $('delete-spots').textContent = spots ? `, on ${spots} ${spots === 1 ? 'spot' : 'spots'}` : '';
  $('delete-keep').hidden = !spots;
}

/* ---------- deleting ---------- */
function step(form: HTMLFormElement) {
  first.hidden = form !== first;
  last.hidden = form !== last;
  box.setAttribute('aria-labelledby', form.querySelector('h2')!.id);
  words.value = '';
  $('delete-say').textContent = '';
  saving.textContent = offer;
  now.disabled = true;
}
const isTyped = () => words.value.trim().replace(/\s+/g, ' ').toLowerCase() === WORDS;

$('delete-start').addEventListener('click', () => {
  $('delete-email').textContent = current?.email ?? '';
  step(first);
  box.showModal();
});
$('delete-backup').addEventListener('click', () => {
  if (progress) saving.textContent = `Saving it as ${downloadBackup(progress)}.`;
});
$('delete-next').addEventListener('click', () => {
  step(last);
  words.focus();
});
words.addEventListener('input', () => (now.disabled = !isTyped()));
// Enter would press the first button and close the box
words.addEventListener('keydown', (e) => e.key === 'Enter' && e.preventDefault());
box.addEventListener('cancel', (e) => deleting && e.preventDefault());

function problem(e: unknown): string {
  if (!(e instanceof HalfDeleted)) return signInProblem(e) || 'Nothing was deleted.';
  if (!current) return 'What you saved is deleted, and you are logged out.';
  return `What you saved is deleted, but your sign-in is still there. ${codeOf(e.cause) === 'auth/requires-recent-login' ? 'Log out, log in again, then delete your account.' : 'Try again in a moment.'}`;
}
now.addEventListener('click', async () => {
  if (!current || !isTyped()) return;
  const { uid } = current;
  const asks = hasToConfirm();
  const going = deleteEverything(current, () => tell('Deleting your account.')); // first, because it may open a window
  deleting = true;
  const parts = [...last.querySelectorAll<HTMLButtonElement | HTMLInputElement>('button, input')];
  for (const part of parts) part.disabled = true;
  const tell = (text: string) => (box.open ? void ($('delete-say').textContent = text) : say(text));
  tell(asks ? "Confirm in Google’s window that it’s you." : 'Deleting your account.');
  const late = setTimeout(() => tell("Still waiting. Finish in Google’s window if it is open, or check your connection."), LONG_DELETE);
  let trouble = '';
  try {
    await going;
  } catch (e) {
    trouble = problem(e);
  }
  clearTimeout(late);
  deleting = false;
  for (const part of parts) part.disabled = false;
  now.disabled = !isTyped();
  if (trouble && current?.uid === uid) {
    tell(trouble);
    if (box.open) now.focus();
    return;
  }
  // it worked, or another tab logged out or changed the account in the middle
  box.close();
  show(current ? 'in' : 'out');
  if (current) void findProgress(current);
  say(trouble || 'Your account and everything saved in it are deleted.');
  title.focus();
});
