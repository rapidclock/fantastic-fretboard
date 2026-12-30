import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { deleteAccount, inside, logOut, newEmail, onlineChoices, onlineProgress, openLocked, openTrainer, saved, setOnlineProgress, signInAs } from './pretend';

const PATH = 'tools/chord-lookup/';
const open = (page: Page, hash = '', email?: string) => openLocked(page, PATH + hash, email);
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const name = (page: Page) => page.locator('#chord-name [aria-hidden]');
const formula = (page: Page, id = 'formula') => page.locator(`#${id} > div`).allInnerTexts().then((t) => t.map((c) => c.replace(/\s+/g, ' ')).join(', '));
const cards = (page: Page) => page.locator('#shapes .shape');
const place = (page: Page) => page.locator('.cc-place');
/** Presses a spot on the neck of the reverse lookup. */
const put = (page: Page, spot: string) => page.locator(`#lookup-neck .nk-press[data-s="${spot[0]}"][data-f="${spot.slice(2)}"]`).click();
/** The name as written, or the question while there are no notes. */
const guess = (page: Page) => page.locator('#guess [aria-hidden], #guess:not(:has(*))');
const others = (page: Page) => page.locator('#others .name');
/** On a phone the kinds of chord are folded away. */
async function pick(page: Page, kind: string) {
  const fold = page.locator('#kinds-fold summary');
  if (await fold.isVisible()) await fold.click();
  await page.locator('#kinds').getByRole('radio', { name: kind, exact: true }).click({ force: true });
}
/** So are the bass notes. */
async function pickBass(page: Page, note: string) {
  const fold = page.locator('#bass-fold summary');
  if (await fold.isVisible()) await fold.click();
  await page.locator('#bass label').filter({ has: page.getByText(note, { exact: true }) }).click();
}
const root = (page: Page, note: string) => page.locator('#roots').getByRole('radio', { name: note, exact: true }).click({ force: true });

test.use({ contextOptions: { reducedMotion: 'reduce' } });
let problems: string[];
test.beforeEach(({ page }) => {
  problems = [];
  page.on('pageerror', (e) => problems.push(String(e)));
});
test.afterEach(() => expect(problems).toEqual([]));

test('shows any chord with its formula, its notes and its shapes', async ({ page }) => {
  await open(page);
  await expect(name(page)).toHaveText('C');
  expect(await formula(page)).toBe('1 C, 3 E, 5 G');
  await expect(place(page)).toContainText('Open chord, frets 1 to 3');

  await root(page, 'G');
  await pick(page, 'minor 7');
  await expect(name(page)).toHaveText('Gm7');
  expect(await formula(page)).toBe('1 G, ♭3 B♭, 5 D, ♭7 F');
  await expect(page.locator('#shapes h3').filter({ hasText: 'Root on the' })).toHaveText(['Root on the low E string', 'Root on the A string', 'Root on the D string']);
  await expect(page).toHaveURL(/#chord=G-m7$/);
  if (await page.locator('#kinds-fold').isVisible()) await expect(page.locator('#kinds')).toBeHidden(); // folded away again

  // a chord with two names, and the way to switch
  await root(page, 'C sharp or D flat');
  await expect(name(page)).toHaveText('C♯m7');
  await button(page, 'Write it as D♭m7').click();
  await expect(name(page)).toHaveText('D♭m7');
  expect(await formula(page)).toBe('1 D♭, ♭3 F♭, 5 A♭, ♭7 C♭');
});

test('steps through the shapes, on the arrows and in the list', async ({ page }) => {
  await open(page, '#chord=F-maj');
  const count = await cards(page).count();
  await expect(place(page)).toContainText(`1 of ${count}`);
  await expect(place(page)).toContainText('Root on the low E string, frets 1 to 3');
  await button(page, 'Previous shape').click();
  await expect(place(page)).toContainText(`${count} of ${count}`);
  await button(page, 'Next shape').click();
  await button(page, 'Next shape').click();
  await expect(cards(page).nth(1)).toHaveAttribute('aria-pressed', 'true');
  await cards(page).nth(2).click();
  await expect(cards(page).nth(2)).toHaveAttribute('aria-pressed', 'true');
  await expect(place(page)).toContainText(`3 of ${count}`);
  await button(page, 'Strum').click();
});

test('puts any note in the bass, from the chord or not', async ({ page }) => {
  await open(page, '#chord=D-maj');
  await pickBass(page, 'F♯');
  await expect(name(page)).toHaveText('D/F♯');
  await expect(page.locator('#chord-words')).toHaveText('D major over F♯, first inversion');
  expect(await formula(page)).toBe('1 D, 3 F♯, 5 A'); // each note once, with the bass marked in its place
  await expect(page.locator('#formula .bass')).toHaveText(/^\s*3\s*F♯\s*$/);
  await expect(page.locator('#formula .bass dd')).toHaveAttribute('aria-label', 'F sharp, in the bass');
  await expect(place(page)).toContainText('Open chord, frets 2 to 3');
  await expect(cards(page).first()).toHaveAccessibleName(/^D major over F sharp\. Open\. Frets 2 to 3\./);
  await expect(page.locator('#shapes h3').filter({ hasText: / on the / })).toContainText(['Bass on the', 'Bass on the', 'Bass on the']);
  await expect(page.locator('#shapes .cap')).not.toContainText(['/']);
  await expect(page).toHaveURL(/#chord=D-maj-Fs$/);
  if (await page.locator('#bass-fold').isVisible()) {
    await expect(page.locator('#bass')).toBeHidden(); // folded away again
    await expect(page.locator('#bass-fold')).toHaveText('Bass F♯');
    await expect(page.locator('#bass-fold summary')).toBeFocused();
  }
  await button(page, 'Strum').click();

  // another kind of chord keeps the bass, and so does the address
  await pick(page, 'dominant 7');
  await expect(name(page)).toHaveText('D7/F♯');
  await page.reload();
  await inside(page).waitFor();
  await expect(name(page)).toHaveText('D7/F♯');
  await expect(page.locator('#bass').getByRole('radio', { name: 'F sharp, 3 of the chord', includeHidden: true })).toBeChecked();

  // a note from outside the chord, and one that makes it another chord
  await pick(page, 'major');
  await pickBass(page, 'E');
  await expect(page.locator('#chord-words')).toHaveText('D major over E');
  expect(await formula(page)).toBe('1 D, 3 F♯, 5 A, 2 E'); // not in the chord, so it comes after it
  await expect(page.locator('#formula .bass')).toHaveText(/^\s*2\s*E\s*$/);
  await pickBass(page, 'B');
  await expect(page.locator('#chord-words')).toHaveText('D major over B, also Bm7');

  // its own root makes it a plain chord again, and so does another root
  await pickBass(page, 'D');
  await expect(name(page)).toHaveText('D');
  await expect(page.locator('#formula .bass')).toHaveCount(0);
  await expect(page).toHaveURL(/#chord=D-maj$/);
  await pickBass(page, 'C');
  await root(page, 'C sharp or D flat');
  await expect(name(page)).toHaveText('D♭');
  await pickBass(page, 'F');
  await button(page, 'Write it as C♯/E♯').click();
  await expect(name(page)).toHaveText('C♯/E♯');
});

test('offers only bass notes that a hand can reach', async ({ page, isMobile }) => {
  await open(page, '#chord=C-maj9-Eb'); // there is no way to hold this one
  await expect(name(page)).toHaveText('Cmaj9');
  if (isMobile) await page.locator('#bass-fold summary').click();
  const bass = page.locator('#bass').getByRole('radio');
  await expect(bass).toHaveCount(12);
  await expect(bass.nth(3)).toBeDisabled();
  await expect(bass.nth(4)).toBeEnabled();
  await bass.nth(0).focus();
  await page.keyboard.press('ArrowRight');
  await expect(name(page)).toHaveText('Cmaj9/D♭');
  await expect(bass.nth(1)).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight'); // past the one that is off
  await expect(name(page)).toHaveText('Cmaj9/E');
  await expect(bass.nth(4)).toBeFocused();
});

test('shows the bass on the neck, and keeps a favorite for each slash chord', async ({ page, isMobile }) => {
  const { uid } = await open(page, '#chord=C-maj-D');
  if (!isMobile) {
    await page.locator('#labels').getByRole('radio', { name: 'Degrees' }).click({ force: true });
    await expect(page.locator('#chart-neck .nk-mark:not(.nk-ghost) text')).toHaveText(['3', '1', '5', '2']); // from the high E string down
    await page.locator('#labels').getByRole('radio', { name: 'Notes' }).click({ force: true });
    await expect(page.locator('#chart-neck .nk-mark:not(.nk-ghost) text')).toHaveText(['E', 'C', 'G', 'D']);
  }
  await cards(page).nth(1).click();
  await button(page, 'Favorite').click();
  await expect(button(page, 'Favorite for C/D')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await onlineChoices(uid))['shape.maj.0/2']).toBe('maj/2:x.5.5.5.5.x');
  await pickBass(page, 'E');
  await expect(button(page, 'Favorite')).toBeVisible();
  await pickBass(page, 'D');
  await expect(button(page, 'Favorite for C/D')).toBeVisible(); // it starts there now
  await expect(cards(page).nth(1)).toHaveAttribute('aria-pressed', 'true');
});

test('labels the dots with fingers, degrees or notes, and shows the whole neck', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a phone shows the box in place of the neck');
  await open(page, '#chord=F-maj');
  const dots = page.locator('#chart-neck .nk-mark:not(.nk-ghost, .nk-ghost-root) text');
  await expect(dots).toHaveText(['1', '1', '2', '4', '3', '1']); // from the high E string down
  await page.locator('#labels').getByRole('radio', { name: 'Degrees' }).click({ force: true });
  await expect(dots).toHaveText(['1', '5', '3', '1', '5', '1']);
  await page.locator('#labels').getByRole('radio', { name: 'Notes' }).click({ force: true });
  await expect(dots).toHaveText(['F', 'C', 'A', 'F', 'C', 'F']);
  const ghosts = page.locator('#chart-neck :is(.nk-ghost, .nk-ghost-root)');
  await expect(ghosts).toHaveCount(0);
  await page.getByRole('switch', { name: 'Every note of the chord' }).click({ force: true });
  expect(await ghosts.count()).toBeGreaterThan(15);
  expect(new Set(await ghosts.locator('text').allTextContents())).toEqual(new Set(['F', 'A', 'C']));
  await expect(dots).toHaveCount(6);
});

test('keeps a favorite shape in the account, for every root', async ({ page, browser }) => {
  const { uid, email } = await open(page, '#chord=F-m7');
  const barre = page.getByRole('button', { name: /^F minor 7\. Root on the low E string/ }).nth(1);
  await barre.click();
  await button(page, 'Favorite').click();
  await expect(button(page, 'Favorite for m7')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#shapes .star')).toHaveCount(1);
  await root(page, 'G');
  await expect(button(page, 'Favorite for m7')).toBeVisible(); // it starts there now
  await expect(cards(page).first()).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(async () => (await onlineChoices(uid))['shape.m7']).toMatch(/^m7:E/);

  const phone = await (await browser.newContext()).newPage();
  await phone.goto(PATH + '#chord=B-m7');
  await signInAs(phone, email);
  await expect(button(phone, 'Favorite for m7')).toBeVisible();
  await button(phone, 'Favorite for m7').click();
  await expect(phone.locator('#shapes .star')).toHaveCount(0);
  await expect.poll(async () => (await onlineChoices(uid))['shape.m7']).toBe('');
  await phone.context().close();
});

test('names the notes that are put on the neck, likeliest first', async ({ page }) => {
  await open(page);
  await page.getByRole('radio', { name: 'Reverse lookup' }).click({ force: true });
  await expect(guess(page)).toHaveText('What chord is this?');
  await expect(button(page, 'Strum')).toBeDisabled();
  await put(page, '1-0');
  await expect(guess(page)).toHaveText('A');
  await expect(page.locator('#guess-words')).toHaveText('Add another note.');
  await put(page, '2-2');
  await expect(guess(page)).toHaveText('A5');
  for (const spot of ['3-0', '4-1', '5-0']) await put(page, spot);
  await expect(guess(page)).toHaveText('Am7');
  await expect(others(page)).toHaveText(['C major 6 over AC6/A']); // in words for a screen reader, and as written
  expect(await formula(page, 'guess-formula')).toBe('1 A, ♭3 C, 5 E, ♭7 G');
  await expect(page).toHaveURL(/#notes=x-0-2-0-1-0$/);

  await others(page).click(); // another name for the same notes
  await expect(guess(page)).toHaveText('C6/A');
  await expect(page.locator('#lookup-neck .nk-root text')).toHaveText(['C']);

  await put(page, '3-2'); // one note for each string: this moves the G to an A
  await expect(guess(page)).toHaveText('Am');
  await put(page, '3-2'); // and pressing it again takes it off
  await expect(page).toHaveURL(/#notes=x-0-2-x-1-0$/);
  await page.locator('#lookup-labels').getByRole('radio', { name: 'Degrees' }).click({ force: true });
  await expect(page.locator('#lookup-neck .nk-mark text')).toHaveText(['1', '5', '♭3', '5']);

  await button(page, 'All its shapes').click();
  await expect(name(page)).toHaveText('Am');
  await expect(page.locator('#lookup-title')).toBeFocused();
  await page.getByRole('radio', { name: 'Reverse lookup' }).click({ force: true });
  await button(page, 'Clear').click();
  await expect(guess(page)).toHaveText('What chord is this?');
});

test('goes from the notes of a slash chord to its other shapes', async ({ page }) => {
  await open(page, '#notes=3-x-3-2-1-1');
  await expect(guess(page)).toHaveText('F/G');
  await expect(page.locator('#guess-words')).toHaveText('F major over G');
  expect(await formula(page, 'guess-formula')).toBe('1 F, 3 A, 5 C, 2 G');
  await page.locator('#lookup-labels').getByRole('radio', { name: 'Degrees' }).click({ force: true });
  await expect(page.locator('#lookup-neck .nk-mark text')).toHaveText(['2', '1', '3', '5', '1']);
  await button(page, 'All its shapes').click();
  await expect(name(page)).toHaveText('F/G');
  await expect(page).toHaveURL(/#chord=F-maj-G$/);
});

test('opens where an address points, and says when no chord fits', async ({ page }) => {
  await open(page, '#notes=x-3-x-6-3-11');
  await expect(page.locator('#guess-words')).toHaveText('No common chord has exactly these notes.');
  await expect(button(page, 'All its shapes')).toBeDisabled();
  await page.evaluate(() => (location.hash = '#chord=Bb-7'));
  await expect(name(page)).toHaveText('B♭7');
  await page.reload();
  await inside(page).waitFor();
  await expect(name(page)).toHaveText('B♭7');
});

test('the neck of the reverse lookup works from the keyboard', async ({ page, isMobile }) => {
  test.skip(isMobile);
  await open(page, '#notes');
  await page.locator('#lookup-neck .nk-press[tabindex="0"]').focus();
  for (const key of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'Enter']) await page.keyboard.press(key);
  await expect(page).toHaveURL(/#notes=3-x-x-x-x-x$/);
  await page.keyboard.press('ArrowUp'); // the focus is still there after the neck was drawn again
  await page.keyboard.press(' ');
  await expect(page).toHaveURL(/#notes=3-3-x-x-x-x$/);
  await expect(page.locator('#lookup-neck [aria-pressed="true"]')).toHaveCount(2);
});

test('signing out here also saves and clears what other pages left in the browser', async ({ page }) => {
  const { uid } = await openTrainer(page);
  await button(page, 'Got it, test me').click();
  await button(page, 'Stop').click(); // saves at once
  await expect.poll(() => onlineProgress(uid)).not.toBeNull();
  const learned = await saved(page);
  await page.goto('about:blank');
  await setOnlineProgress(uid, { ...learned, it: {} }); // as if the last save had not arrived
  await page.goto(PATH);
  await inside(page).waitFor();
  await page.locator('#labels').getByRole('radio', { name: 'Notes' }).click({ force: true });
  await logOut(page);
  await expect(button(page, 'Sign in with Google')).toBeVisible();
  expect(Object.keys((await onlineProgress(uid)).it)).toEqual(Object.keys(learned.it));
  expect((await onlineChoices(uid))['chords.labels']).toBe('notes');
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('fantastic-fretboard')))).toEqual([]);
});

test('deletes the preferences with the account', async ({ page }) => {
  const { uid } = await open(page);
  await page.locator('#labels').getByRole('radio', { name: 'Notes' }).click({ force: true });
  await expect.poll(async () => (await onlineChoices(uid))['chords.labels']).toBe('notes');
  await page.locator('#labels').getByRole('radio', { name: 'Degrees' }).click({ force: true }); // on its way when the account goes
  await deleteAccount(page);
  expect(await onlineChoices(uid)).toEqual({});
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('fantastic-fretboard')))).toEqual([]);
});

test('works before the database knows about preferences, and an account can still be deleted', async ({ page }) => {
  // the published rules may be older than the page: Google then refuses these
  await page.route('http://127.0.0.1:8080/**', (route) => {
    const about = route.request().url() + (route.request().postData() ?? '');
    if (!about.includes('/preferences/')) return route.continue();
    return route.fulfill({ status: 403, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(refusal(route.request().url())) });
  });
  const refusal = (url: string) => {
    const error = { error: { code: 403, message: 'Missing or insufficient permissions.', status: 'PERMISSION_DENIED' } };
    return url.includes(':batchGet') ? [error] : error;
  };
  const { email } = await open(page, '#chord=E-7');
  await expect(name(page)).toHaveText('E7');
  await page.locator('#labels').getByRole('radio', { name: 'Notes' }).click({ force: true });
  await logOut(page);
  await expect(button(page, 'Sign in with Google')).toBeVisible();
  await signInAs(page, email);
  await inside(page).waitFor();
  await expect(page.locator('#labels').getByRole('radio', { name: 'Notes' })).toBeChecked(); // this browser remembers
  await deleteAccount(page);
});

for (const colorScheme of ['light', 'dark'] as const)
  test(`is accessible and fits in ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await open(page, '#chord=Cs-m7b5', `${'long'.repeat(12)}-${newEmail()}`);
    for (const view of ['#chord=Cs-m7b5', '#chord=F-maj13', '#chord=Cs-mmaj9-Gs', '#notes=3-x-0-0-1-0', '#notes=x-3-x-6-3-11']) {
      await page.evaluate((h) => (location.hash = h), view);
      await expect(page.locator(view.startsWith('#chord') ? '#chart' : '#reverse')).toBeVisible();
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.html.slice(0, 160)).join(' | ')}`), view).toEqual([]);
      const size = page.viewportSize()!;
      for (const width of [320, 390, 667, 820, 1000, 1280, 2560]) {
        await page.setViewportSize({ width, height: 800 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${view} at ${width}`).toBeLessThanOrEqual(0);
      }
      await page.setViewportSize(size);
    }
  });
