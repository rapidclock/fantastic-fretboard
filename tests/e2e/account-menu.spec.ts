import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { accountButton, approve, DELETED, deleteAccount, googleWindow, inside, logOut, newEmail, onlineProgress, openTrainer, practiceFrom, saved, signInAs, startDeleting, unapprove } from './pretend';

const OPEN = 'tools/guitar-fretboard/';
const PICTURE = 'https://lh3.googleusercontent.com/a/sam=s96-c';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
/** Only shows while nobody is logged in. */
const logInButton = (page: Page) => accountButton(page).getByText('Log in', { exact: true });
const face = (page: Page) => accountButton(page).locator('.face');
const spot = { lv: 1, n: 3, k: 3, rt: 2000, born: '2026-01-04', d: '2026-01-04', need: 0, miss: 0, due: '2026-01-05', u: 1000 };
const progress = { v: 1, rs: 0, it: { '0-0': spot, '0-5': spot }, set: { per: 4, snd: 'off', hand: 'r', mode: 'mix', u: 1 }, x: null };
const everything = async (page: Page) => (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze()).violations.map((v) => `${v.id}: ${v.nodes[0].html.slice(0, 160)}`);
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test.use({ contextOptions: { reducedMotion: 'reduce' } });

/** Stands in for Google's picture server, and keeps what was asked of it. */
async function pictures(page: Page, works = true) {
  const asked: Record<string, string>[] = [];
  await page.context().route('https://lh3.googleusercontent.com/**', (r) => {
    asked.push(r.request().headers());
    return works ? r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" fill="#7a3b2e"/></svg>' }) : r.fulfill({ status: 403 });
  });
  return asked;
}
/** Logs someone in from the menu of an open page. */
async function logIn(page: Page, email: string, more = {}) {
  await page.goto(OPEN);
  await accountButton(page).click();
  return signInAs(page, email, more);
}

test('open pages fetch nothing from Google until the menu is opened', async ({ page }) => {
  const elsewhere: string[] = [];
  page.on('request', (r) => new URL(r.url()).hostname !== 'localhost' && elsewhere.push(r.url()));
  const drawings: string[] = [];
  page.on('request', (r) => /google/i.test(r.url()) && drawings.push(r.url()));
  await page.goto(OPEN);
  await expect(logInButton(page)).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(elsewhere).toEqual([]);
  expect(drawings).toEqual([]);
  expect(await page.evaluate(() => 'signInAs' in window)).toBe(false);
  await accountButton(page).click();
  await expect(button(page, 'Sign in with Google')).toBeVisible();
  await page.waitForFunction(() => 'signInAs' in window);
});

test("logs in from an open page through Google's window, and out again", async ({ page }) => {
  const email = newEmail();
  await approve(email);
  await page.goto(OPEN);
  await accountButton(page).click();
  await page.waitForFunction(() => 'signInAs' in window);
  const google = await googleWindow(page, () => button(page, 'Sign in with Google').click());
  await expect(async () => {
    await google.getByRole('button', { name: /add new account/i }).click();
    await expect(google.locator('#email-input')).toBeVisible({ timeout: 1000 });
  }).toPass();
  await google.locator('#email-input').fill(email);
  await google.locator('#sign-in').click();
  await expect(page.locator('html')).toHaveAttribute('data-inside'); // the padlocks are open
  await expect(page.locator('#account-menu .panel')).toBeHidden();
  await expect(accountButton(page)).toBeFocused();
  await expect(face(page)).toHaveText('P');
  await logOut(page);
  await expect(logInButton(page)).toBeVisible();
  await expect(page.locator('#account-menu .panel')).toBeHidden();
  await expect(accountButton(page)).toBeFocused();
  await expect(page.locator('html')).not.toHaveAttribute('data-inside');
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('fantastic-fretboard')))).toEqual([]);
});

test('says nothing when the window is closed', async ({ page }) => {
  await page.goto(OPEN);
  await accountButton(page).click();
  await page.waitForFunction(() => 'signInAs' in window);
  await (await googleWindow(page, () => button(page, 'Sign in with Google').click())).close();
  await expect(button(page, 'Sign in with Google')).not.toHaveAttribute('aria-busy', 'true', { timeout: 15_000 });
  await expect(page.locator('#account-say')).toBeEmpty();
});

test('without a connection, the menu says so, and it works once the page is loaded again', async ({ page }) => {
  await page.goto(OPEN);
  await page.waitForLoadState('networkidle');
  await page.route('**/_astro/*.js', (r) => r.abort());
  await accountButton(page).click();
  await button(page, 'Sign in with Google').click();
  await expect(page.locator('#account-say')).toContainText("That didn’t load.");
  await expect(button(page, 'Sign in with Google')).not.toHaveAttribute('aria-busy');
  await page.unroute('**/_astro/*.js');
  await logIn(page, newEmail());
  await page.reload();
  await page.waitForLoadState('networkidle');
  await page.route('**/_astro/*.js', (r) => r.abort());
  await logOut(page);
  await expect(page.locator('#account-say')).toContainText("You’re still logged in.");
  await expect(button(page, 'Log out')).toBeVisible();
  await page.unroute('**/_astro/*.js');
  await page.reload();
  await logOut(page);
  await expect(logInButton(page)).toBeVisible();
});

test('open pages fetch only the picture for someone who is logged in', async ({ page }) => {
  await pictures(page);
  await logIn(page, newEmail(), { picture: PICTURE });
  await expect(page.getByText("This account isn’t approved yet.")).toBeVisible();
  await page.goto('privacy/');
  await page.waitForLoadState('networkidle'); // the last page may still have been loading Google's part
  const elsewhere = new Set<string>();
  page.on('request', (r) => new URL(r.url()).hostname !== 'localhost' && elsewhere.add(r.url()));
  await page.reload();
  await expect(face(page).locator('img')).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect([...elsewhere]).toEqual([PICTURE]);
});

test('a page that the Back button brings back shows who is logged in now', async ({ page }) => {
  await logIn(page, newEmail(), { name: 'Sam Rivera' });
  await expect(face(page)).toHaveText('S');
  await page.goto('privacy/');
  await expect(face(page)).toHaveText('S');
  // what the browser does when it kept the page as it was
  await page.evaluate(() => {
    localStorage.removeItem('fantastic-fretboard.account');
    dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  });
  await expect(logInButton(page)).toBeVisible();
  await expect(page.locator('#account-menu')).not.toContainText('Sam Rivera');
});

test('shows the picture and the name from Google on every page at once', async ({ page }) => {
  const asked = await pictures(page);
  const email = newEmail();
  await approve(email);
  await logIn(page, email, { name: 'Sam Rivera', picture: PICTURE });
  await expect(face(page).locator('img')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-inside');
  expect(asked.length).toBeGreaterThan(0);
  for (const headers of asked) expect(headers.referer).toBeUndefined(); // Google isn't told which page it is

  await page.route('**/_astro/*.js', (r) => r.abort()); // nothing but the page itself
  for (const path of ['', 'tools/', 'privacy/', 'settings/', 'tools/fretboard-trainer/']) {
    await page.goto(path);
    await expect(face(page).locator('img')).toBeVisible();
    await expect(logInButton(page)).toBeHidden();
  }
  await page.goto(OPEN);
  await accountButton(page).click();
  await expect(page.locator('#account-menu .who')).toContainText('Sam Rivera');
  await expect(page.locator('#account-menu .who')).toContainText(email);
});

test('a long address breaks where it is easy to read, and fits a narrow phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const email = `a-player-with-a-long-name.${newEmail()}`;
  await logIn(page, email, { name: 'Sam Rivera' });
  const line = page.locator('#account-menu [data-account="email"]');
  await expect(line).toHaveText(email);
  expect(await line.evaluate((e) => [...e.querySelectorAll('wbr')].map((b) => [b.previousSibling!.textContent!.at(-1), b.nextSibling!.textContent![0]]))).toContainEqual(['@', 'e']);
  expect(await page.locator('#account-menu .panel').evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

test('shows the first letter when there is no picture or it does not load', async ({ page }) => {
  const asked = await pictures(page, false);
  const email = newEmail();
  await approve(email);
  await logIn(page, email, { name: 'émile Rivera', picture: PICTURE });
  await expect(face(page).locator('img')).toBeHidden();
  await expect(face(page)).toHaveText('É');
  asked.length = 0;
  await page.goto('tools/fretboard-trainer/');
  await inside(page).waitFor();
  await expect(face(page)).toHaveText('É');
  expect(asked.length).toBeLessThanOrEqual(3); // one for each place that shows it, and no second try
  await page.goto(OPEN);
  await logOut(page);
  await expect(logInButton(page)).toBeVisible();
  await logIn(page, newEmail(), { name: 'Zoe Hart' });
  await expect(face(page)).toHaveText('Z');
});

test('someone who is not approved is told so, and can still open the settings and log out', async ({ page }) => {
  const email = newEmail();
  await logIn(page, email);
  await expect(page.getByText("This account isn’t approved yet.")).toBeVisible();
  await expect(page.locator('html')).not.toHaveAttribute('data-inside');
  await page.getByRole('link', { name: 'Settings' }).click();
  await expect(page.getByRole('main').getByText(email)).toBeVisible();
  await approve(email);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-inside'); // asked again, since it was no
  await logOut(page);
  await expect(page.getByText('Log in to see your settings.')).toBeVisible();
});

test('logging out on an open page saves what the trainer left in the browser, and clears it', async ({ page }) => {
  const { uid } = await openTrainer(page);
  await practiceFrom(page, uid, progress);
  await expect(page.locator('#count-met')).toHaveText('2');
  await page.goto('privacy/');
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith('fantastic-fretboard.trainer.'))!;
    const it = JSON.parse(localStorage.getItem(key)!);
    it.it['0-7'] = { ...it.it['0-0'], u: 9000 }; // as if the last save had not arrived
    localStorage.setItem(key, JSON.stringify(it));
  });
  await logOut(page);
  await expect(logInButton(page)).toBeVisible();
  expect(Object.keys((await onlineProgress(uid)).it).sort()).toEqual(['0-0', '0-5', '0-7']);
  expect(await saved(page)).toBeNull();
});

test('every open tab shows who is logged in', async ({ page, context }) => {
  const other = await context.newPage();
  await other.goto('privacy/');
  await expect(logInButton(other)).toBeVisible();
  const email = newEmail();
  await approve(email);
  await logIn(page, email, { name: 'Sam Rivera' });
  await expect(face(other)).toHaveText('S');
  await expect(other.locator('html')).toHaveAttribute('data-inside');
  await logOut(page);
  await expect(logInButton(other)).toBeVisible();
});

test('the menu works from the keyboard, and only one menu is open', async ({ page }) => {
  await logIn(page, newEmail());
  await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible();
  await accountButton(page).focus();
  await page.keyboard.press('Escape');
  await expect(page.locator('#account-menu .panel')).toBeHidden();
  await expect(accountButton(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Settings' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(button(page, 'Log out')).toBeFocused();
  // on a phone the open menu covers the others, all but the left edge of the first
  await page.locator('#theory-menu summary').click({ position: { x: 8, y: 20 } });
  await expect(page.locator('#account-menu .panel')).toBeHidden();
});

test('an account is only deleted after the exact words, and the safe way out is always first', async ({ page }) => {
  const { uid, email } = await openTrainer(page);
  await practiceFrom(page, uid, progress);
  await page.goto('settings/');
  await button(page, 'Delete account').click();
  const box = page.getByRole('dialog');
  await expect(box).toHaveAccessibleName('Delete your account?');
  await expect(button(page, 'Keep my account')).toBeFocused();
  await expect(box).toContainText('Your training progress, on 2 spots');
  const download = page.waitForEvent('download');
  await button(page, 'Save a backup first').click();
  const file = await (await download).path();
  await expect(box).toContainText('Saving it as');
  await page.keyboard.press('Escape');
  await button(page, 'Delete account').click();
  await expect(box).toContainText('A file with your training progress, which you can restore later.');
  await expect(box).not.toContainText('Saving it as');

  await button(page, 'Continue').click();
  await expect(box).toHaveAccessibleName('Last step');
  await expect(box).toContainText(email);
  const words = page.getByLabel('I confirm Deletion');
  await expect(words).toBeFocused();
  for (const wrong of ['', 'delete', 'I confirm', 'I confirm Deletion!']) {
    await words.fill(wrong);
    await expect(button(page, 'Delete forever')).toBeDisabled();
    await words.press('Enter');
    await expect(box).toBeVisible();
  }
  await words.fill(' i Confirm  deletion ');
  await expect(button(page, 'Delete forever')).toBeEnabled();
  await words.press('Enter'); // not a way to delete
  await page.keyboard.press('Escape');
  await expect(box).toHaveCount(0);
  await expect(button(page, 'Delete account')).toBeFocused();
  expect(Object.keys((await onlineProgress(uid)).it)).toHaveLength(2);

  await button(page, 'Delete account').click(); // from the start again
  await expect(button(page, 'Continue')).toBeVisible();
  await button(page, 'Continue').click();
  await expect(words).toHaveValue('');
  await button(page, 'Keep my account').click();
  await expect(box).toHaveCount(0);

  await deleteAccount(page);
  expect(await onlineProgress(uid)).toBeNull();
  await expect(logInButton(page)).toBeVisible();
  await expect(button(page, 'Delete account')).toBeHidden();
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('fantastic-fretboard')))).toEqual([]);

  // the backup brings it back into a new account
  await openTrainer(page, email);
  await page.locator('#restore-file').setInputFiles(file);
  await expect(page.locator('#count-met')).toHaveText('2');
});

test('someone without progress is not offered a backup', async ({ page }) => {
  const email = newEmail();
  await approve(email);
  await logIn(page, email);
  await expect(page.locator('html')).toHaveAttribute('data-inside');
  const answer = page.waitForResponse((r) => (r.request().postData() ?? '').includes('/progress/'));
  await page.goto('settings/');
  await (await answer).finished();
  await button(page, 'Delete account').click();
  await expect(button(page, 'Continue')).toBeVisible();
  await expect(button(page, 'Save a backup first')).toBeHidden();
});

test('someone taken off the list can take a backup of what this browser still has', async ({ page }) => {
  const { uid, email } = await openTrainer(page);
  await practiceFrom(page, uid, progress);
  await expect(page.locator('#count-met')).toHaveText('2');
  await unapprove(email);
  await page.goto('settings/');
  await button(page, 'Delete account').click();
  await expect(button(page, 'Save a backup first')).toBeVisible();
  await expect(page.getByRole('dialog')).toContainText('on 2 spots');
});

test('deletes everything in one step, or nothing', async ({ page }) => {
  const { uid } = await openTrainer(page);
  await practiceFrom(page, uid, progress);
  await startDeleting(page);
  const commits = /:8080\/.*:commit/;
  const asked: string[] = [];
  await page.route(commits, (r) => (asked.push(r.request().postData() ?? ''), r.abort()));
  await button(page, 'Delete forever').click();
  await expect(page.locator('#delete-say')).toHaveText('That didn’t work. Check your connection, then try again.');
  expect(asked[0]).toContain(`/progress/${uid}`);
  expect(asked[0]).toContain(`/preferences/${uid}`);
  expect(Object.keys((await onlineProgress(uid)).it)).toHaveLength(2);
  await page.unroute(commits);
  await page.route(/:8080\//, (r) => r.fulfill({ status: 429, headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'application/json', body: JSON.stringify({ error: { code: 429, message: 'Quota exceeded.', status: 'RESOURCE_EXHAUSTED' } }) }));
  await button(page, 'Delete forever').click();
  await expect(page.locator('#delete-say')).toContainText('It starts fresh at midnight Pacific time.');
});

test('says so when only the sign-in is left, and a second try finishes it', async ({ page }) => {
  const { uid } = await openTrainer(page);
  await practiceFrom(page, uid, progress);
  await startDeleting(page);
  const remove = '**/identitytoolkit.googleapis.com/v1/accounts:delete**';
  await page.route(remove, (r) => r.abort());
  await button(page, 'Delete forever').click();
  await expect(page.locator('#delete-say')).toHaveText('What you saved is deleted, but your sign-in is still there. Try again in a moment.');
  expect(await onlineProgress(uid)).toBeNull();
  await expect(button(page, 'Delete forever')).toBeFocused();
  await page.unroute(remove);
  await button(page, 'Delete forever').click();
  await expect(page.locator('#settings-say')).toHaveText(DELETED);
});

test('a sign-in that ended elsewhere during the delete is not called deleted', async ({ page }) => {
  await openTrainer(page);
  await startDeleting(page);
  await page.route('**/identitytoolkit.googleapis.com/v1/accounts:delete**', (r) =>
    r.fulfill({ status: 400, headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'application/json', body: JSON.stringify({ error: { code: 400, message: 'TOKEN_EXPIRED' } }) }),
  );
  await button(page, 'Delete forever').click();
  await expect(page.locator('#settings-say')).toHaveText('What you saved is deleted, and you are logged out.');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(logInButton(page)).toBeVisible();
});

for (const colorScheme of ['light', 'dark'] as const)
  test(`the menu, the settings and the delete steps are accessible and fit in ${colorScheme}`, async ({ page }) => {
    await pictures(page);
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    const check = async (what: string) => {
      expect(await everything(page), what).toEqual([]);
      const size = page.viewportSize()!;
      for (const width of [320, 360, 390, 480, 640, 641, 820, 1280]) {
        await page.setViewportSize({ width, height: 700 });
        expect(await overflow(page), `${what} at ${width}`).toBeLessThanOrEqual(0);
        for (const part of await page.locator('#account-menu .panel:visible, dialog[open]').all()) {
          const at = (await part.boundingBox())!;
          expect(at.x, `${what} at ${width}`).toBeGreaterThanOrEqual(0);
          expect(at.x + at.width, `${what} at ${width}`).toBeLessThanOrEqual(width);
        }
      }
      await page.setViewportSize(size);
    };
    const email = `${'long'.repeat(12)}-${newEmail()}`;
    await page.goto(OPEN);
    await accountButton(page).click();
    await expect(button(page, 'Sign in with Google')).toBeVisible();
    await check('logged out');
    await signInAs(page, email, { name: 'Maximiliana '.repeat(5).trim(), picture: PICTURE });
    await expect(page.getByText("This account isn’t approved yet.")).toBeVisible();
    await check('logged in');
    await page.goto('settings/');
    await button(page, 'Delete account').waitFor();
    await check('settings');
    await button(page, 'Delete account').click();
    await check('first step');
    await button(page, 'Continue').click();
    await check('last step');
    await page.getByLabel('I confirm Deletion').fill('I confirm Deletion');
    await check('last step, ready');
  });

test('phones have the theme switch at the bottom, wider screens at the top', async ({ page }) => {
  const one = page.getByRole('group', { name: 'Color theme' });
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('tools/');
  await expect(one).toHaveCount(1);
  await page.locator('footer').getByRole('radio', { name: 'Dark' }).check({ force: true });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(one).toHaveCount(1);
  await expect(page.locator('header').getByRole('radio', { name: 'Dark' })).toBeChecked(); // each follows the other
  await page.locator('header').getByRole('radio', { name: 'Light' }).check({ force: true });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(page.locator('footer').getByRole('radio', { name: 'Light' })).toBeChecked();
});
