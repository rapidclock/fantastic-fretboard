/**
 * Google sign-in and what is saved online, through Firebase. Locked pages and
 * the settings load this, and the menu in the top bar once it is opened. What
 * each person may read and write is decided by firestore.rules on Google's
 * side, not here.
 */
import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence, browserPopupRedirectResolver, browserSessionPersistence, connectAuthEmulator, deleteUser, getAuth, GoogleAuthProvider, indexedDBLocalPersistence, initializeAuth, onAuthStateChanged,
  reauthenticateWithPopup, reload, signInWithCredential, signInWithPopup, signOut,
} from 'firebase/auth';
import { connectFirestoreEmulator, doc, getDoc, getFirestore, runTransaction, serverTimestamp, writeBatch } from 'firebase/firestore/lite';
import { readNote } from './note';

/** True only in the build that the browser tests use, which talks to a pretend Firebase on the same computer. */
const PRETEND = !!import.meta.env.PUBLIC_EMULATORS;

/** These settings are public by design: they say which project to talk to, and give no access to it. */
const app = initializeApp(
  PRETEND
    ? { apiKey: 'demo', authDomain: 'demo-fretboard.firebaseapp.com', projectId: 'demo-fretboard' }
    : {
        apiKey: 'AIzaSyDzqqc248OSMr_AEmGOdMMImH3E-RmKN0E',
        authDomain: 'fantastic-fretboard.firebaseapp.com',
        projectId: 'fantastic-fretboard',
        storageBucket: 'fantastic-fretboard.firebasestorage.app',
        messagingSenderId: '322052160320',
        appId: '1:322052160320:web:64dbf6afa5d6407ac398a5',
      },
);
/**
 * In Safari and on phones, Firebase fetches what Google's window needs before it looks who is signed in. Someone whom a
 * locked page expects to come straight in doesn't need the window, and would wait for it each time. For everyone else it
 * has to be there before the press, or the browser blocks the window.
 */
export const isWindowReady = !(globalThis.document?.getElementById('gate') && readNote()?.approved);
const auth = isWindowReady ? getAuth(app) : initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence] });
const db = getFirestore(app);

if (PRETEND) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  Object.assign(window, {
    signInAs: (email: string, more = {}) => signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: email, email, email_verified: true, ...more }))),
  });
}

export interface Account {
  uid: string;
  email: string;
  /** From their Google account. */
  name: string | null;
  picture: string | null;
}

/** Calls back with who is signed in: once at the start, then whenever it changes, in any tab. */
export function watchAccount(fn: (account: Account | null) => void): void {
  onAuthStateChanged(auth, (user) => fn(user && { uid: user.uid, email: user.email ?? '', name: user.displayName, picture: user.photoURL }));
}

const google = (hint?: string) => {
  const provider = new GoogleAuthProvider();
  // always let people pick the account, instead of quietly taking the one they used last
  provider.setCustomParameters({ prompt: 'select_account', ...(hint ? { login_hint: hint } : {}) });
  return provider;
};

/** Opens Google's window. Has to be called straight from a press, or browsers block it. */
export const signIn = async (): Promise<void> => void (await signInWithPopup(auth, google(), browserPopupRedirectResolver));
export const leave = (): Promise<void> => signOut(auth);

/** A Firebase error's short code, such as "permission-denied" or "auth/popup-blocked". */
export const codeOf = (e: unknown): string => (e as { code?: string } | null)?.code ?? '';

export const USED_UP = 'The site has used up its free daily allowance. It starts fresh at midnight Pacific time.';
/** What to tell someone whose sign-in failed. Empty when they closed the window themselves. */
export function signInProblem(e: unknown): string {
  switch (codeOf(e)) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
    case 'auth/user-cancelled':
      return '';
    case 'auth/popup-blocked':
      return "Your browser blocked Google’s sign-in window. Allow pop-ups for this site, then try again.";
    case 'auth/network-request-failed':
      return "Google couldn’t be reached. Check your connection, then try again.";
    case 'auth/user-mismatch':
      return 'That was a different Google account. Choose the one you are signed in with here.';
    case 'auth/requires-recent-login':
      return 'Google wants a fresh sign-in first. Log out, log in again, then delete your account.';
    case 'auth/user-disabled':
      return 'This account has been turned off.';
    case 'auth/admin-restricted-operation': // the owner has turned sign-up off in the Firebase console
      return 'This site isn’t open to new people right now. If you were invited, tell the person who invited you.';
    case 'auth/unauthorized-domain':
    case 'auth/operation-not-allowed':
      return "Google sign-in isn’t set up correctly on this site. That is a problem with the site, not with your account.";
    case 'resource-exhausted':
      return USED_UP;
    default:
      return "That didn’t work. Check your connection, then try again.";
  }
}

export const isApproved = async ({ email }: Account): Promise<boolean> => (await getDoc(doc(db, 'approved', email.toLowerCase()))).exists();

/** Thrown when the account was deleted on another device, which this one may not have noticed yet. */
export class AccountGone extends Error {}
const isGone = (e: unknown): boolean => ['auth/user-token-expired', 'auth/user-not-found'].includes(codeOf(e));
/** A sign-in outlives its account by up to an hour, so this asks Google. */
async function checkStillThere(): Promise<void> {
  try {
    if (auth.currentUser) await reload(auth.currentUser);
  } catch (e) {
    if (isGone(e)) throw new AccountGone();
    // as a plain error: the database's transactions never finish when they meet a code they don't know
    throw new Error('Could not check the account', { cause: e });
  }
}

/** What the database keeps for each person: a document in each of these, with everything in one field of text. */
const STORED = { progress: 'trainer', preferences: 'choices' } as const;
export type Stored = keyof typeof STORED;

/** What is saved for someone, or null. */
export const readStored = async (what: Stored, { uid }: Account): Promise<string | null> => ((await getDoc(doc(db, what, uid))).data()?.[STORED[what]] as string | undefined) ?? null;

/**
 * Reads something of someone's and replaces it in one step, so that two
 * devices saving at once can't undo each other. `change` gets what is online,
 * or null, and returns what should be there, or null to leave it alone.
 * `look` is for when there is most likely nothing to change: it looks first,
 * because a transaction takes one more trip to Google even then.
 */
export async function updateStored(what: Stored, account: Account, change: (online: string | null) => string | null, look = false): Promise<void> {
  if (look && change(await readStored(what, account)) == null) return;
  const { uid } = account;
  const place = doc(db, what, uid);
  const field = STORED[what];
  await runTransaction(db, async (t) => {
    const now = await t.get(place);
    const text = change((now.data()?.[field] as string | undefined) ?? null);
    // nothing online is normal for someone new, but it can also mean that they deleted their account
    if (text != null && !now.exists()) await checkStillThere();
    if (text != null) t.set(place, { [field]: text, savedAt: serverTimestamp() });
  });
}

/** Firebase deletes an account only within a few minutes of signing in. When that was longer ago, Google's window asks again. */
export const hasToConfirm = (): boolean => Date.now() - (Date.parse(auth.currentUser?.metadata.lastSignInTime ?? '') || 0) > 3 * 60_000;
export async function confirmAccount(): Promise<void> {
  const user = auth.currentUser;
  if (user && hasToConfirm()) await reauthenticateWithPopup(user, google(user.email ?? undefined), browserPopupRedirectResolver);
}
/** Deletes everything the database keeps for someone, or nothing when that fails. */
export async function deleteStored({ uid }: Account): Promise<void> {
  const remove = (...all: Stored[]) => all.reduce((batch, what) => batch.delete(doc(db, what, uid)), writeBatch(db)).commit();
  try {
    await remove('progress', 'preferences');
  } catch (e) {
    // refused only while the published rules don't know about preferences yet, and then there are none
    if (codeOf(e) !== 'permission-denied') throw e;
    await remove('progress');
  }
}
export async function deleteAccount(): Promise<void> {
  try {
    if (auth.currentUser) await deleteUser(auth.currentUser);
  } catch (e) {
    if (isGone(e)) await leave(); // deleted or shut out from elsewhere, and Google doesn't say which
    throw e;
  }
}
