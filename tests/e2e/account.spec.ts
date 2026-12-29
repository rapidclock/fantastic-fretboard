import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { approve, newEmail, onlineProgress, openTrainer, practiceFrom, saved, setOnlineProgress, signInAs, unapprove } from './pretend';

const TRAINER = 'tools/fretboard-trainer/';
const spot = (more = {}) => ({ lv: 1, n: 3, k: 3, rt: 2000, born: '2026-01-04', d: '2026-01-04', need: 0, miss: 0, due: '2026-01-05', u: 1000, ...more });
const progress = (it: Record<string, unknown>, more = {}) => ({ v: 1, rs: 0, it, set: { per: 4, snd: 'off', hand: 'r', mode: 'mix', u: 1 }, x: null, ...more });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const learnFirst = (page: Page) => button(page, 'Got it, test me').click();

test('signed out, the trainer is closed and the fretboard is open', async ({ page }) => {
  await page.goto(TRAINER);
  await expect(button(page, 'Sign in with Google')).toBeVisible();
  for (const id of ['#board', '#modes', '#map', '#answers']) await expect(page.locator(id)).toBeHidden();
  await page.goto('tools/guitar-fretboard/');
  await page.locator('#note-neck [role="button"]').first().click();
  await expect(page.locator('#say strong')).not.toBeEmpty();
});

test("signs in through Google's window", async ({ page }) => {
  const email = newEmail();
  await approve(email);
  await page.goto(TRAINER);
  const opened = page.waitForEvent('popup');
  await button(page, 'Sign in with Google').click();
  const google = await opened;
  await expect(async () => {
    // this pretend page can be pressed before it is ready
    await google.getByRole('button', { name: /add new account/i }).click();
    await expect(google.locator('#email-input')).toBeVisible({ timeout: 1000 });
  }).toPass();
  await google.locator('#email-input').fill(email);
  await google.locator('#sign-in').click();
  await expect(page.locator('#ask')).toHaveText('New spot: E');
  await expect(page.locator('#account-email')).toHaveText(email);
  expect(await page.evaluate(() => document.activeElement?.id)).toBe('trainer-title');
  await page.reload(); // stays signed in
  await expect(page.locator('#ask')).toHaveText('New spot: E');
});

test('says nothing when the window is closed, and what to do when it is blocked', async ({ page }) => {
  await page.goto(TRAINER);
  const opened = page.waitForEvent('popup');
  await button(page, 'Sign in with Google').click();
  await (await opened).close();
  await expect(button(page, 'Sign in with Google')).not.toHaveAttribute('aria-busy', 'true', { timeout: 15_000 });
  await expect(page.locator('#gate-note')).toBeEmpty();
  await page.evaluate(() => (window.open = () => null));
  await button(page, 'Sign in with Google').click();
  await expect(page.locator('#gate-note')).toContainText('Allow pop-ups');
});

test('someone who is not on the list sees a message, and gets in once they are added', async ({ page }) => {
  const email = newEmail();
  await page.goto(TRAINER);
  await signInAs(page, email);
  await expect(page.getByRole('heading', { name: "You're not on the list yet" })).toBeVisible();
  await expect(page.locator('.gate-email')).toHaveText(email);
  await expect(page.locator('#board')).toBeHidden();
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  await approve(email);
  await button(page, 'Check again').click();
  await expect(page.locator('#ask')).toHaveText('New spot: E');
});

test('progress follows the account to another device', async ({ page, browser }) => {
  const { uid, email } = await openTrainer(page);
  await learnFirst(page);
  await page.evaluate(() => dispatchEvent(new Event('pagehide')));
  await expect.poll(async () => Object.keys((await onlineProgress(uid))?.it ?? {})).toEqual(['0-0']);

  const phone = await (await browser.newContext()).newPage();
  await phone.goto(TRAINER);
  await signInAs(phone, email);
  await expect(phone.locator('#ask')).toHaveText('Ready for today?');
  await expect(phone.locator('#count-met')).toHaveText('1');
  await phone.context().close();
});

test('saves in groups while practicing, and at once at the end of a round', async ({ page }) => {
  await page.clock.install({ time: new Date('2027-01-04T10:00:00') });
  const { uid } = await openTrainer(page);
  let writes = 0;
  page.on('request', (r) => r.url().includes(':commit') && writes++);
  await learnFirst(page);
  await learnFirst(page);
  await page.locator('#answers button').first().click();
  expect(writes).toBe(0);
  await page.clock.runFor(31_000);
  await expect.poll(async () => Object.keys((await onlineProgress(uid))?.it ?? {}).length).toBeGreaterThan(1);
  expect(writes).toBe(1);
  await button(page, 'Next').click();
  if (await button(page, 'Got it, test me').isVisible()) await learnFirst(page);
  else await page.locator('#answers button').first().click();
  await button(page, 'Stop').click();
  await expect.poll(() => writes).toBe(2);
});

test('two devices never undo each other', async ({ page }) => {
  await page.clock.install({ time: new Date('2027-01-04T10:00:00') });
  const { uid } = await openTrainer(page);
  await learnFirst(page); // 0-0, only here so far
  await setOnlineProgress(uid, progress({ '2-2': spot() })); // meanwhile, on another device
  await page.clock.runFor(31_000);
  await expect.poll(async () => Object.keys((await onlineProgress(uid)).it).sort()).toEqual(['0-0', '2-2']);
  await expect(page.locator('#count-met')).toHaveText('2'); // and it shows here
  expect(Object.keys((await saved(page)).it).sort()).toEqual(['0-0', '2-2']);
});

test('starting over clears the account too, and a backup still brings it back', async ({ page }) => {
  const { uid } = await openTrainer(page);
  await practiceFrom(page, uid, progress({ '0-0': spot(), '0-5': spot() }));
  const download = page.waitForEvent('download');
  await button(page, 'Save a backup').click();
  const file = await (await download).path();
  await button(page, 'Start over').click();
  await button(page, 'Yes, erase my progress').click();
  await expect.poll(async () => (await onlineProgress(uid)).it).toEqual({});
  await page.reload();
  await expect(page.locator('#ask')).toHaveText('New spot: E');
  await page.locator('#restore-file').setInputFiles(file);
  await expect.poll(async () => Object.keys((await onlineProgress(uid)).it).sort()).toEqual(['0-0', '0-5']);
  await page.reload();
  await expect(page.locator('#count-met')).toHaveText('2');
});

test('keeps going without a connection and saves when it is back', async ({ page }) => {
  await page.clock.install({ time: new Date('2027-01-04T10:00:00') });
  const { uid } = await openTrainer(page);
  await page.route('http://127.0.0.1:8080/**', (r) => r.abort());
  await learnFirst(page);
  await page.clock.runFor(31_000);
  await expect(page.locator('#save-note')).toContainText("can't be reached right now", { timeout: 20_000 });
  expect(Object.keys((await saved(page)).it)).toEqual(['0-0']);
  await page.reload(); // still nothing: go on from the copy in this browser
  await expect(page.locator('#ask')).toHaveText('Ready for today?', { timeout: 20_000 });
  await page.unroute('http://127.0.0.1:8080/**');
  await page.evaluate(() => dispatchEvent(new Event('online')));
  await expect.poll(async () => Object.keys((await onlineProgress(uid))?.it ?? {})).toEqual(['0-0']);
  await expect(page.locator('#save-note')).toContainText('saved to your account');
});

test('someone new without a connection is told so, and can try again', async ({ page }) => {
  const email = newEmail();
  await approve(email);
  await page.goto(TRAINER);
  await page.route('http://127.0.0.1:8080/**', (r) => r.abort());
  await signInAs(page, email);
  await expect(page.locator('#trouble-why')).toContainText("couldn't be reached", { timeout: 20_000 });
  await page.unroute('http://127.0.0.1:8080/**');
  await button(page, 'Try again').click();
  await expect(page.locator('#ask')).toHaveText('New spot: E');
});

test('someone taken off the list keeps what they have here, but it is not saved online', async ({ page }) => {
  await page.clock.install({ time: new Date('2027-01-04T10:00:00') });
  const { uid, email } = await openTrainer(page);
  await unapprove(email);
  await learnFirst(page);
  await page.clock.runFor(31_000);
  await expect(page.locator('#save-note')).toContainText("can't save online any more");
  expect(await onlineProgress(uid)).toBeNull();
  await page.reload();
  await expect(page.getByRole('heading', { name: "You're not on the list yet" })).toBeVisible();
});

test('progress from before there were accounts moves into the first one', async ({ page }) => {
  await page.goto('tools/');
  await page.evaluate((s) => localStorage.setItem('fantastic-fretboard.trainer', s), JSON.stringify(progress({ '0-0': spot(), '0-5': spot() })));
  const { uid } = await openTrainer(page);
  await expect(page.locator('#count-met')).toHaveText('2');
  await expect(page.locator('#save-note')).toContainText('now in your account: 2 spots');
  expect(Object.keys((await onlineProgress(uid)).it).sort()).toEqual(['0-0', '0-5']);
  expect(await page.evaluate(() => localStorage.getItem('fantastic-fretboard.trainer'))).toBeNull();
});

test('signing out leaves nothing for the next person on the same computer', async ({ page }) => {
  const { uid } = await openTrainer(page);
  await learnFirst(page);
  await button(page, 'Sign out').click();
  await expect(button(page, 'Sign in with Google')).toBeVisible();
  expect(Object.keys((await onlineProgress(uid)).it)).toEqual(['0-0']); // saved on the way out
  expect(await saved(page)).toBeNull();
  await openTrainer(page); // someone else
  await expect(page.locator('#ask')).toHaveText('New spot: E');
  await expect(page.locator('#count-met')).toHaveText('0');
});

test('signing out in one tab closes the trainer in the other', async ({ page, context }) => {
  await openTrainer(page);
  const other = await context.newPage();
  await other.goto(TRAINER);
  await expect(other.locator('#ask')).toHaveText('New spot: E');
  await button(other, 'Sign out').click();
  await expect(button(page, 'Sign in with Google')).toBeVisible();
});

test('deletes the account and everything in it', async ({ page }) => {
  const { uid, email } = await openTrainer(page);
  await learnFirst(page);
  await button(page, 'Delete my account').click();
  await button(page, 'Keep it').click();
  await expect(button(page, 'Yes, delete everything')).toBeHidden();
  await button(page, 'Delete my account').click();
  await button(page, 'Yes, delete everything').click();
  await expect(page.locator('#gate-note')).toHaveText('Your account and everything saved in it are deleted.');
  expect(await onlineProgress(uid)).toBeNull();
  expect(await saved(page)).toBeNull();
  expect(await signInAs(page, email)).not.toBe(uid); // a new account, since the old one is gone
});

test('asks for the sign-in again before deleting, and deletes nothing if it is refused', async ({ page }) => {
  const { uid } = await openTrainer(page);
  await learnFirst(page);
  await page.evaluate(() => (Date.now = ((now) => () => now() + 10 * 60_000)(Date.now)));
  await button(page, 'Delete my account').click();
  const opened = page.waitForEvent('popup');
  await button(page, 'Yes, delete everything').click();
  await (await opened).close();
  await expect(page.locator('#practice ~ section .delete-account [role="status"]')).toHaveText('Nothing was deleted.', { timeout: 15_000 });
  await page.evaluate(() => dispatchEvent(new Event('pagehide')));
  await expect.poll(async () => Object.keys((await onlineProgress(uid))?.it ?? {})).toEqual(['0-0']); // still saving
});

test('someone who is not on the list can delete their sign-in', async ({ page }) => {
  const email = newEmail();
  await page.goto(TRAINER);
  const uid = await signInAs(page, email);
  await button(page, 'Delete my sign-in details').click();
  await button(page, 'Yes, delete them').click();
  await expect(page.locator('#gate-note')).toHaveText('Your account and everything saved in it are deleted.');
  expect(await signInAs(page, email)).not.toBe(uid);
});
