/** What the menu in the top bar and the settings need from the account, on any page. */
import { isApproved, type Account } from './firebase';
import { readNote, writeNote } from './note';

export { codeOf, signIn, signInProblem, watchAccount } from './firebase';
export { logOut } from './leaving';

let latest: string | undefined;
/**
 * Notes who is signed in, and asks the list of approved people when that isn't
 * known, or was no. Gives the answer, or null without one. Locked pages don't
 * need this: their gate does the same.
 */
export async function greet(account: Account | null): Promise<boolean | null> {
  latest = account?.uid;
  writeNote(account);
  if (!account) return null;
  if (readNote()?.approved) return true;
  try {
    const approved = await isApproved(account);
    if (latest === account.uid) writeNote(account, approved);
    return approved;
  } catch {
    return null; // the next page that needs to know asks again
  }
}
