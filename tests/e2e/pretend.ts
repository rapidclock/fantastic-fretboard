/** Works the pretend Firebase that the tests run against. */
import { expect, test, type Page } from '@playwright/test';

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

export async function onlineChoices(uid: string): Promise<Record<string, unknown>> {
  const d = await request(`preferences/${uid}`);
  const kept = d ? (JSON.parse(d.fields.choices.stringValue).p as Record<string, [unknown, number]>) : {};
  return Object.fromEntries(Object.entries(kept).map(([key, [value]]) => [key, value]));
}

/** Signs in without Google's window, on a page that has loaded Firebase. `more` can hold a name and a picture. Gives the account's id. */
export async function signInAs(page: Page, email: string, more: { name?: string; picture?: string } = {}): Promise<string> {
  await page.waitForFunction(() => 'signInAs' in window);
  type Pretend = { signInAs(email: string, more: object): Promise<{ user: { uid: string } }> };
  return page.evaluate(async ([e, m]) => (await (window as unknown as Pretend).signInAs(e, m)).user.uid, [email, more] as const);
}

/** The button at the top right of every page: "Log in", or someone's picture. */
export const accountButton = (page: Page) => page.locator('#account-menu > summary');
export async function logOut(page: Page): Promise<void> {
  // phones hide the top bar during a round
  if (!(await accountButton(page).isVisible())) await page.getByRole('button', { name: 'Stop', exact: true }).click();
  if (!(await page.locator('#account-menu[open]').count())) await accountButton(page).click();
  await page.getByRole('button', { name: 'Log out' }).click();
}

export const DELETED = 'Your account and everything saved in it are deleted.';
/** Opens the settings and goes through the steps up to the last press. */
export async function startDeleting(page: Page): Promise<void> {
  await page.goto('settings/');
  await page.getByRole('button', { name: 'Delete account' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('I confirm Deletion').fill('I confirm Deletion');
}
export async function deleteAccount(page: Page): Promise<void> {
  await startDeleting(page);
  await page.getByRole('button', { name: 'Delete forever' }).click();
  await expect(page.locator('#settings-say')).toHaveText(DELETED);
  // first that it is done, then the way back in
  const [said, button] = await Promise.all([page.locator('#settings-say'), page.locator('main').getByRole('button', { name: 'Sign in with Google' })].map((e) => e.boundingBox()));
  expect(said!.y).toBeLessThan(button!.y);
}

/**
 * Opens the pretend Google window. `press` does what a person would to open it.
 *
 * The first press is blocked, and only loads the hidden frame that the window answers through. Playwright holds every
 * new window for a moment, and when that happens while the frame is loading, the frame can stop there for good.
 * The frame needs scripts from apis.google.com, the one thing here that comes from the internet, so allow for a slow answer.
 */
export async function googleWindow(page: Page, press: () => Promise<void>): Promise<Page> {
  test.slow();
  const stopped: string[] = [];
  page.on('console', (m) => m.text().includes('Content Security Policy') && stopped.push(m.text()));
  await page.evaluate(() => {
    const { open } = window;
    window.open = () => ((window.open = open), null);
  });
  await press();
  await expect(page.getByText('Allow pop-ups for this site')).toBeVisible({ timeout: 40_000 });
  const loaded = () => page.frames().find((f) => f.url().includes('/emulator/auth/iframe'))?.evaluate(() => 'parentContainer' in window && !!window.parentContainer);
  await expect.poll(loaded, { timeout: 40_000 }).toBe(true);
  expect(stopped, 'the policy from scripts/policy.mjs lets in all that signing in needs').toEqual([]);
  const opened = page.waitForEvent('popup');
  await press();
  const google = await opened;
  await google.waitForLoadState(); // closing it any earlier once hung until the test's time was up
  return google;
}

/** What a locked page keeps hidden until someone approved is in. */
export const inside = (page: Page) => page.locator('#inside:not([hidden])');

/** Opens a locked page as someone new who is on the list. */
export async function openLocked(page: Page, path: string, email = newEmail()): Promise<{ uid: string; email: string }> {
  await approve(email);
  await page.goto(path);
  const uid = await signInAs(page, email);
  await inside(page).waitFor();
  return { uid, email };
}
export const openTrainer = (page: Page, email?: string) => openLocked(page, 'tools/fretboard-trainer/', email);

/** Where the browser keeps the notes, the intervals, and Ear Training. */
const PLACES = ['fantastic-fretboard.trainer.', 'fantastic-fretboard.intervals.', 'fantastic-fretboard.ear.'];
/** The copy in the browser. */
export const saved = (page: Page) =>
  page.evaluate((places) => {
    const [notes, intervals, sounds] = places.map((p) => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith(p)) ?? '') ?? 'null'));
    return notes && { ...notes, iv: intervals?.iv, ear: sounds?.ear };
  }, PLACES);

/** Puts this progress in the account, in place of what was there, and opens the trainer with it, or another page. */
export async function practiceFrom(page: Page, uid: string, state: unknown, path = 'tools/fretboard-trainer/'): Promise<void> {
  await page.goto('about:blank'); // the page may still be saving
  await setOnlineProgress(uid, state);
  await page.goto('tools/');
  await page.evaluate((places) => Object.keys(localStorage).filter((k) => places.some((p) => k.startsWith(p))).forEach((k) => localStorage.removeItem(k)), PLACES);
  await page.goto(path);
  await inside(page).waitFor();
}

/**
 * Stops the page's clock, which goes on by itself after `clock.install`. From then on only the test
 * moves it. It jumps ahead by no more than it has to, so that what is under way doesn't run out of time.
 */
export const holdClock = async (page: Page) => page.clock.pauseAt((await page.evaluate(() => Date.now())) + 3000);
