import AxeBuilder from '@axe-core/playwright';
import { devices, expect, test, type Page } from '@playwright/test';
import { approve, deleteAccount, googleWindow, inside, logOut, newEmail, onlineProgress, openTrainer, practiceFrom, saved, setOnlineProgress, signInAs, startDeleting, unapprove } from './pretend';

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

/** In the pretend Google window. */
async function pickAccount(google: Page, email: string): Promise<void> {
  await expect(async () => {
    // this pretend page can be pressed before it is ready
    await google.getByRole('button', { name: /add new account/i }).click();
    await expect(google.locator('#email-input')).toBeVisible({ timeout: 1000 });
  }).toPass();
  await google.locator('#email-input').fill(email);
  await google.locator('#sign-in').click();
}

test("signs in through Google's window", async ({ page }) => {
  const email = newEmail();
  await approve(email);
  await page.goto(TRAINER);
  const google = await googleWindow(page, () => button(page, 'Sign in with Google').click());
  await pickAccount(google, email);
  await expect(page.locator('#ask')).toHaveText('New spot: E on the low E string');
  expect(await page.evaluate(() => document.activeElement?.id)).toBe('trainer-title');
  await page.reload(); // stays signed in
  await expect(page.locator('#ask')).toHaveText('New spot: E on the low E string');
});

test('someone new hears that the site takes nobody new, once sign-up is turned off', async ({ page }) => {
  // what Firebase answers then: the pretend one doesn't have that switch
  await page.route('**/accounts:signInWithIdp?**', (route) => route.fulfill({ status: 400, json: { error: { code: 400, message: 'ADMIN_ONLY_OPERATION', errors: [{ message: 'ADMIN_ONLY_OPERATION', reason: 'invalid', domain: 'global' }] } } }));
  await page.goto(TRAINER);
  await pickAccount(await googleWindow(page, () => button(page, 'Sign in with Google').click()), newEmail());
  await expect(page.locator('#gate-note')).toHaveText('This site isn’t open to new people right now. If you were invited, tell the person who invited you.');
  await expect(inside(page)).toHaveCount(0);
});

test('says nothing when the window is closed, and what to do when it is blocked', async ({ page }) => {
  await page.goto(TRAINER);
  await (await googleWindow(page, () => button(page, 'Sign in with Google').click())).close();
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
  await expect(page.getByRole('heading', { name: "You’re not on the list yet" })).toBeVisible();
  await expect(page.locator('.gate-email')).toHaveText(email);
  await expect(page.locator('#board')).toBeHidden();
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  await approve(email);
  await button(page, 'Check again').click();
  await expect(page.locator('#ask')).toHaveText('New spot: E on the low E string');
});

test('progress follows the account to another device', async ({ page, browser }) => {
  const { uid, email } = await openTrainer(page);
  await learnFirst(page);
  await button(page, 'Stop').click();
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
  await page.clock.runFor(600); // a second press at once would count as a double click
  await learnFirst(page);
  await page.locator('#answers button').first().click();
  expect(writes).toBe(0);
  await page.clock.runFor(16_000);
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
  await page.clock.runFor(16_000);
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
  await button(page, 'Yes, erase my note progress').click();
  await expect.poll(async () => (await onlineProgress(uid)).it).toEqual({});
  await page.reload();
  await expect(page.locator('#ask')).toHaveText('New spot: E on the low E string');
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
  await page.clock.runFor(16_000);
  await expect(page.locator('#save-note')).toContainText("can’t be reached right now", { timeout: 20_000 });
  expect(Object.keys((await saved(page)).it)).toEqual(['0-0']);
  await page.reload(); // still nothing: go on from the copy in this browser
  await expect(page.locator('#ask')).toHaveText('Ready for today?', { timeout: 20_000 });
  await page.unroute('http://127.0.0.1:8080/**');
  await page.evaluate(() => dispatchEvent(new Event('online')));
  await expect.poll(async () => Object.keys((await onlineProgress(uid))?.it ?? {})).toEqual(['0-0']);
  await expect(page.locator('#save-note')).toContainText('saved to your account');
});

test('a first save that cannot check the account is tried again', async ({ page }) => {
  const { uid } = await openTrainer(page);
  await page.route('http://127.0.0.1:9099/**', (r) => r.abort());
  await learnFirst(page);
  await button(page, 'Stop').click();
  await expect(page.locator('#save-note')).toContainText("can’t be reached right now");
  expect(await onlineProgress(uid)).toBeNull();
  await page.unroute('http://127.0.0.1:9099/**');
  await page.evaluate(() => dispatchEvent(new Event('online')));
  await expect.poll(async () => Object.keys((await onlineProgress(uid))?.it ?? {})).toEqual(['0-0']);
});

test('progress from before there were accounts is taken only once', async ({ page }) => {
  const { uid } = await openTrainer(page);
  await practiceFrom(page, uid, progress({ '0-0': spot({ u: 5000 }) }));
  await page.evaluate((s) => localStorage.setItem('fantastic-fretboard.trainer', s), JSON.stringify(progress({ '0-0': spot() }))); // older, so it adds nothing
  await page.reload();
  await expect(page.locator('#count-met')).toHaveText('1');
  await button(page, 'Start over').click();
  await button(page, 'Yes, erase my note progress').click();
  await expect.poll(async () => (await onlineProgress(uid)).it).toEqual({});
  await page.reload();
  await expect(page.locator('#ask')).toHaveText('New spot: E on the low E string');
  await expect(page.locator('#count-met')).toHaveText('0');
});

test('someone new without a connection is told so, and can try again', async ({ page }) => {
  const email = newEmail();
  await approve(email);
  await page.goto(TRAINER);
  await page.route('http://127.0.0.1:8080/**', (r) => r.abort());
  await signInAs(page, email);
  await expect(page.locator('#trouble-why')).toContainText("couldn’t be reached", { timeout: 20_000 });
  await page.unroute('http://127.0.0.1:8080/**');
  await button(page, 'Try again').click();
  await expect(page.locator('#ask')).toHaveText('New spot: E on the low E string');
});

test('someone taken off the list keeps what they have here, but it is not saved online', async ({ page }) => {
  await page.clock.install({ time: new Date('2027-01-04T10:00:00') });
  const { uid, email } = await openTrainer(page);
  await unapprove(email);
  await learnFirst(page);
  await page.clock.runFor(16_000);
  await expect(page.locator('#save-note')).toContainText("can’t save online anymore");
  expect(await onlineProgress(uid)).toBeNull();
  await page.reload();
  await expect(page.getByRole('heading', { name: "You’re not on the list yet" })).toBeVisible();
});

test('progress from before there were accounts is kept even if the account was started over since', async ({ page }) => {
  const email = newEmail();
  const { uid } = await openTrainer(page, email);
  await button(page, 'Start over').click();
  await button(page, 'Yes, erase my note progress').click();
  await learnFirst(page);
  await logOut(page);
  await expect(button(page, 'Sign in with Google')).toBeVisible();
  await page.evaluate((s) => localStorage.setItem('fantastic-fretboard.trainer', s), JSON.stringify(progress({ '0-5': spot(), '0-7': spot() })));
  await openTrainer(page, email);
  await expect(page.locator('#count-met')).toHaveText('3');
  expect(Object.keys((await onlineProgress(uid)).it).sort()).toEqual(['0-0', '0-5', '0-7']);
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
  await logOut(page);
  await expect(button(page, 'Sign in with Google')).toBeVisible();
  expect(Object.keys((await onlineProgress(uid)).it)).toEqual(['0-0']); // saved on the way out
  expect(await saved(page)).toBeNull();
  await openTrainer(page); // someone else
  await expect(page.locator('#ask')).toHaveText('New spot: E on the low E string');
  await expect(page.locator('#count-met')).toHaveText('0');
});

test('an answer in one tab is saved when signing out in another', async ({ page, context }) => {
  const { uid } = await openTrainer(page);
  const other = await context.newPage();
  await other.goto(TRAINER);
  await expect(other.locator('#ask')).toHaveText('New spot: E on the low E string');
  await learnFirst(page);
  await expect(other.locator('#count-met')).toHaveText('1');
  await logOut(other);
  await expect(button(other, 'Sign in with Google')).toBeVisible();
  expect(Object.keys((await onlineProgress(uid)).it)).toEqual(['0-0']);
});

test('signs out even when the connection hangs, and keeps what was not saved', async ({ page }) => {
  await openTrainer(page);
  await learnFirst(page);
  await page.route('http://127.0.0.1:8080/**', () => {}); // never answers
  await logOut(page);
  await expect(button(page, 'Sign in with Google')).toBeVisible({ timeout: 15_000 });
  expect(Object.keys((await saved(page)).it)).toEqual(['0-0']);
});

test('signs out without a connection, also where the account menu was never opened', async ({ page, context }) => {
  await openTrainer(page);
  await page.reload();
  await inside(page).waitFor();
  await page.waitForLoadState('networkidle');
  await context.setOffline(true);
  const again = page.waitForEvent('requestfailed', (r) => r.isNavigationRequest()); // a clean page for whoever comes next
  await logOut(page);
  await again;
  await context.setOffline(false);
  await page.goto(TRAINER);
  await expect(button(page, 'Sign in with Google')).toBeVisible();
});

test('"Use another account" leaves nothing of the first person behind', async ({ page }) => {
  const { email } = await openTrainer(page);
  await unapprove(email);
  await page.reload();
  await expect(page.locator('.gate-email')).toHaveText(email);
  await expect(button(page, 'Use another account')).toBeVisible();
  const next = newEmail();
  await approve(next);
  await signInAs(page, next);
  await inside(page).waitFor();
  await logOut(page);
  await expect(button(page, 'Sign in with Google')).toBeVisible();
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('fantastic-fretboard')))).toEqual([]);
});

test('a tab that turned someone away forgets them once they are on the list', async ({ page, context }) => {
  const email = newEmail();
  await page.goto(TRAINER);
  await signInAs(page, email);
  await expect(page.locator('.gate-email')).toHaveText(email);
  await approve(email);
  const other = await context.newPage();
  await other.goto(TRAINER);
  await inside(other).waitFor();
  await learnFirst(other);
  await other.route('http://127.0.0.1:8080/**', (r) => r.abort());
  await logOut(other);
  await expect(button(other, 'Sign in with Google')).toBeVisible({ timeout: 15_000 });
  expect(await saved(page)).not.toBeNull(); // the only copy
  await expect(button(page, 'Sign in with Google')).toBeVisible();
  const next = newEmail();
  await approve(next);
  await signInAs(page, next);
  await inside(page).waitFor();
  expect(await page.evaluate(() => Object.entries(localStorage).some(([k, v]) => k.startsWith('fantastic-fretboard.trainer.') && v.includes('"0-0"')))).toBe(true);
});

test("on an iPhone, a page opens for someone who was in before without waiting for Google's window, and saves nothing", async ({ browser }) => {
  const phone = await (await browser.newContext(devices['iPhone 15'])).newPage();
  await openTrainer(phone);
  const asked: string[] = [];
  phone.on('request', (r) => asked.push(r.url()));
  await phone.goto('theory/scales/');
  await inside(phone).waitFor();
  await phone.waitForLoadState('networkidle');
  expect(asked.filter((url) => /apis\.google\.com|auth\/iframe|:commit/.test(url))).toEqual([]);
  await phone.context().close();
});

test('signing out in one tab closes the trainer in the other', async ({ page, context }) => {
  await openTrainer(page);
  const other = await context.newPage();
  await other.goto(TRAINER);
  await expect(other.locator('#ask')).toHaveText('New spot: E on the low E string');
  await logOut(other);
  await expect(button(page, 'Sign in with Google')).toBeVisible();
});

test('deletes the account and everything in it', async ({ page }) => {
  const { uid, email } = await openTrainer(page);
  await learnFirst(page);
  await deleteAccount(page);
  expect(await onlineProgress(uid)).toBeNull();
  expect(await saved(page)).toBeNull();
  expect(await signInAs(page, email)).not.toBe(uid); // a new account, since the old one is gone
});

test('another device cannot bring a deleted account back', async ({ page, browser }) => {
  const { uid, email } = await openTrainer(page);
  await learnFirst(page);
  await button(page, 'Stop').click();
  await expect.poll(async () => Object.keys((await onlineProgress(uid))?.it ?? {})).toEqual(['0-0']);
  const phone = await (await browser.newContext()).newPage();
  await phone.goto(TRAINER);
  await signInAs(phone, email);
  await expect(phone.locator('#count-met')).toHaveText('1');

  await deleteAccount(page);

  await phone.getByLabel('New spots a day').selectOption('10'); // saves at once between rounds, and then the page loads again
  await expect(phone.locator('#gate-note')).toHaveText('This account was deleted on another device.');
  expect(await onlineProgress(uid)).toBeNull();
  expect(await saved(phone)).toBeNull();
  await phone.context().close();
});

test('asks for the sign-in again before deleting, and deletes nothing if it is refused', async ({ page }) => {
  const { uid } = await openTrainer(page);
  await learnFirst(page);
  await button(page, 'Stop').click();
  await expect.poll(async () => Object.keys((await onlineProgress(uid))?.it ?? {})).toEqual(['0-0']);
  await startDeleting(page);
  await page.evaluate(() => (Date.now = ((now) => () => now() + 10 * 60_000)(Date.now)));
  const google = await googleWindow(page, () => button(page, 'Delete forever').click());
  await expect(page.locator('#delete-say')).toHaveText('Confirm in Google’s window that it’s you.');
  await google.close();
  await expect(page.locator('#delete-say')).toHaveText('Nothing was deleted.', { timeout: 15_000 });
  await expect(button(page, 'Delete forever')).toBeEnabled();
  await button(page, 'Keep my account').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(Object.keys((await onlineProgress(uid)).it)).toEqual(['0-0']);
  await page.goto(TRAINER);
  await expect(page.locator('#count-met')).toHaveText('1');
});

test('someone who is not on the list can delete their sign-in', async ({ page }) => {
  const email = newEmail();
  await page.goto(TRAINER);
  const uid = await signInAs(page, email);
  await expect(page.locator('.gate-email')).toHaveText(email);
  await deleteAccount(page);
  expect(await signInAs(page, email)).not.toBe(uid);
});

test('someone taken off the list can delete everything, or just log out', async ({ page }) => {
  for (const way of ['delete', 'log out']) {
    const { uid, email } = await openTrainer(page);
    await learnFirst(page);
    await button(page, 'Stop').click();
    await expect.poll(() => onlineProgress(uid)).not.toBeNull();
    await unapprove(email);
    await page.reload();
    await expect(page.locator('.gate-email')).toHaveText(email);
    if (way === 'delete') await deleteAccount(page);
    else await logOut(page);
    await expect(button(page, 'Sign in with Google')).toBeVisible();
    expect(await saved(page)).toBeNull();
    if (way === 'delete') expect(await onlineProgress(uid)).toBeNull();
  }
});

test('says so when Google is slow to answer', async ({ page }) => {
  await page.clock.install();
  await openTrainer(page);
  // holds only the question about the account: a held hidden frame can keep the page from ever finishing loading
  const accounts = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/**';
  await page.route(accounts, () => {});
  const asked = page.waitForRequest(accounts);
  await page.reload();
  await asked; // until then, moving the clock also runs out the time Firebase allows for reading the saved sign-in
  await page.clock.runFor(6000);
  await expect(page.locator('#gate-note')).toContainText('longer than usual');
});

for (const colorScheme of ['light', 'dark'] as const)
  test(`the open trainer is accessible and fits in ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await openTrainer(page, `${'long'.repeat(12)}-${newEmail()}`);
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes[0].html.slice(0, 160)}`)).toEqual([]);
    for (const width of [320, 390, 820, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `at ${width}`).toBeLessThanOrEqual(0);
    }
  });
