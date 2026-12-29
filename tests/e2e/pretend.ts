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

/** Signs in without Google's window. Gives the account's id. */
export async function signInAs(page: Page, email: string): Promise<string> {
  await page.waitForFunction(() => 'signInAs' in window);
  return page.evaluate(async (e) => (await (window as unknown as { signInAs(e: string): Promise<{ user: { uid: string } }> }).signInAs(e)).user.uid, email);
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
  await page.evaluate(() => {
    const { open } = window;
    window.open = () => ((window.open = open), null);
  });
  await press();
  await expect(page.getByText('Allow pop-ups for this site')).toBeVisible({ timeout: 40_000 });
  const loaded = () => page.frames().find((f) => f.url().includes('/emulator/auth/iframe'))?.evaluate(() => 'parentContainer' in window && !!window.parentContainer);
  await expect.poll(loaded, { timeout: 40_000 }).toBe(true);
  const opened = page.waitForEvent('popup');
  await press();
  return opened;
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
  await inside(page).waitFor();
}
