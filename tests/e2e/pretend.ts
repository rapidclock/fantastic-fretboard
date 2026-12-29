/** Works the pretend Firebase that the tests run against. */
import { test as base, type Page, type Route } from '@playwright/test';

/**
 * Google's sign-in window needs scripts from apis.google.com: the one thing the tests fetch from the internet.
 * Now and then a request there seems to hang for half a minute, so give each a few seconds and ask again.
 */
async function fromGoogle(route: Route) {
  for (let i = 0; i < 3; i++) {
    const response = await route.fetch({ timeout: 4000 }).catch(() => null);
    if (response?.ok()) return route.fulfill({ response }).catch(() => {}); // the page may be gone by now
  }
  await route.continue().catch(() => {});
}
export const test = base.extend({
  context: async ({ context }, use) => {
    await context.route('https://apis.google.com/**', fromGoogle);
    await use(context);
  },
});

const DOCS = 'http://127.0.0.1:8080/v1/projects/demo-fretboard/databases/(default)/documents';
/** The pretend database lets this name past the rules, as the console does for the owner. */
const OWNER = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };

let made = 0;
/** An address nobody has used yet, so that tests can run side by side. */
export const newEmail = (): string => `player-${process.pid}-${Date.now()}-${made++}@example.com`;

async function request(path: string, init: RequestInit = {}) {
  const r = await fetch(`${DOCS}/${path}`, { headers: OWNER, ...init });
  if (!r.ok && r.status !== 404) throw new Error(`${r.status} ${await r.text()}`);
  return r.status === 404 ? null : r.json();
}

/** What the owner does in the console. */
export const approve = (email: string) => request(`approved/${email}`, { method: 'PATCH', body: JSON.stringify({ fields: { ok: { booleanValue: true } } }) });
export const unapprove = (email: string) => request(`approved/${email}`, { method: 'DELETE' });

export async function onlineProgress(uid: string) {
  const d = await request(`progress/${uid}`);
  return d && JSON.parse(d.fields.trainer.stringValue);
}
export const setOnlineProgress = (uid: string, state: unknown) =>
  request(`progress/${uid}`, { method: 'PATCH', body: JSON.stringify({ fields: { trainer: { stringValue: JSON.stringify(state) }, savedAt: { timestampValue: new Date().toISOString() } } }) });

/** Signs in without Google's window. Gives the account's id. */
export async function signInAs(page: Page, email: string): Promise<string> {
  await page.waitForFunction(() => 'signInAs' in window);
  return page.evaluate(async (e) => (await (window as unknown as { signInAs(e: string): Promise<{ user: { uid: string } }> }).signInAs(e)).user.uid, email);
}

/** Opens the trainer as someone new who is on the list. */
export async function openTrainer(page: Page, email = newEmail()): Promise<{ uid: string; email: string }> {
  await approve(email);
  await page.goto('tools/fretboard-trainer/');
  const uid = await signInAs(page, email);
  await page.locator('#practice:not(.locked)').waitFor();
  return { uid, email };
}

const PLACE = 'fantastic-fretboard.trainer.';
/** The copy in the browser. */
export const saved = (page: Page) => page.evaluate((p) => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith(p)) ?? '') ?? 'null'), PLACE);

/** Puts this progress in the account, in place of what was there, and opens the trainer with it. */
export async function practiceFrom(page: Page, uid: string, state: unknown): Promise<void> {
  await page.goto('about:blank'); // the page may still be saving
  await setOnlineProgress(uid, state);
  await page.goto('tools/');
  await page.evaluate((p) => Object.keys(localStorage).filter((k) => k.startsWith(p)).forEach((k) => localStorage.removeItem(k)), PLACE);
  await page.goto('tools/fretboard-trainer/');
  await page.locator('#practice:not(.locked)').waitFor();
}
