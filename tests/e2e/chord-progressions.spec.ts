import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { inside, newEmail, onlineChoices, openLocked, signInAs } from './pretend';

const PATH = 'theory/chord-progressions/';
const open = (page: Page, hash = '', email?: string) => openLocked(page, PATH + hash, email);
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const key = (page: Page, name: string) => page.locator('.keys').getByRole('radio', { name, exact: true }).click({ force: true });
const keyNow = (page: Page) => page.locator('.keys input:checked');
const row = (page: Page, id: string) => page.locator(`.list a[href="#${id}"]`);
/** What the cells of the chosen progression say: chords, or numerals when no key is chosen. */
const cells = (page: Page) => page.locator('.big .cell > b');
const sectionOf = (page: Page, title: string) => page.locator('.detail section').filter({ has: page.getByRole('heading', { name: title, exact: true }) });
const search = (page: Page) => page.getByRole('searchbox');
const back = (page: Page) => page.getByRole('link', { name: 'All progressions' });

test.use({ contextOptions: { reducedMotion: 'reduce' } });
let problems: string[];
test.beforeEach(({ page }) => {
  problems = [];
  page.on('pageerror', (e) => problems.push(String(e)));
});
test.afterEach(() => expect(problems).toEqual([]));

test('shows a progression in numerals and in any key', async ({ page }) => {
  const { uid } = await open(page, '#I-V-vi-IV');
  await expect(cells(page)).toHaveText(['I', 'V', 'vi', 'IV']);
  await expect(page.getByRole('img', { name: /^Roots seen from the home note/ })).toBeVisible();
  await key(page, 'G');
  await expect(cells(page)).toHaveText(['G', 'D', 'Em', 'C']);
  await expect(page.locator('.big .cell i')).toHaveText(['I', 'V', 'vi', 'IV']);
  await expect(page.locator('.shapes a > :first-child')).toHaveText(['G', 'D', 'Em', 'C']);
  await key(page, 'C sharp or D flat');
  await expect(cells(page)).toHaveText(['D♭', 'A♭', 'B♭m', 'G♭']);
  await expect.poll(() => onlineChoices(uid)).toMatchObject({ 'progressions.key': 1 });
  await page.evaluate(() => (location.hash = '#i-bVII-bVI-V'));
  await page.reload();
  await inside(page).waitFor();
  await expect(cells(page)).toHaveText(['C♯m', 'B', 'A', 'G♯']); // the key was kept, with the name it has in minor
  await key(page, 'Generic');
  await expect(cells(page)).toHaveText(['i', '♭VII', '♭VI', 'V']);
});

test('says which songs use it, and in which part', async ({ page }) => {
  await open(page, '#I-V-vi-IV');
  const songs = sectionOf(page, 'Songs').getByRole('listitem');
  await expect(songs.filter({ hasText: 'With or Without You' })).toContainText('U2');
  await expect(songs.filter({ hasText: 'With or Without You' })).toContainText('Whole song');
  await expect(songs.filter({ hasText: 'Someone Like You' })).toContainText('Chorus');
});

test('leads to similar progressions, and to the ones that songs put beside it', async ({ page }) => {
  await open(page, '#V-IV-I');
  await key(page, 'A');
  await sectionOf(page, 'Goes well with').getByRole('link').filter({ hasText: 'Chorus, with this as the verse: “Go Your Own Way”' }).click();
  await expect(page).toHaveURL(/#vi-IV-V$/);
  await expect(cells(page)).toHaveText(['F♯m', 'D', 'E']);
  await expect(page.locator('.detail h2')).toBeFocused(); // the page's right side is about something else now

  // the relative minor key: the same chords, so the key moves along
  await sectionOf(page, 'Try instead').getByRole('link').filter({ hasText: 'Same chords, with vi as home' }).click();
  await expect(page).toHaveURL(/#i-bVI-bVII$/);
  await expect(cells(page)).toHaveText(['F♯m', 'D', 'E', 'F♯m']);
  await expect(keyNow(page)).toHaveValue('6');
  await page.goBack();
  await expect(cells(page)).toHaveText(['F♯m', 'D', 'E']);
  await expect(keyNow(page)).toHaveValue('9');
  await page.goBack();
  await expect(page).toHaveURL(/#V-IV-I$/);
  await expect(cells(page)).toHaveText(['E', 'D', 'A']);
});

test('Back and Forward keep a key that was chosen by hand', async ({ page }) => {
  const { uid } = await open(page, '#vi-IV-V');
  await key(page, 'C');
  await sectionOf(page, 'Try instead').getByRole('link').filter({ hasText: 'with vi as home' }).click();
  await expect(cells(page)).toHaveText(['Am', 'F', 'G', 'Am']);
  await key(page, 'E'); // the relative minor of G
  await page.goBack();
  await expect(cells(page)).toHaveText(['Em', 'C', 'D']);
  await expect(keyNow(page)).toHaveValue('7');
  await page.goForward();
  await expect(cells(page)).toHaveText(['Em', 'C', 'D', 'Em']);
  await expect.poll(() => onlineChoices(uid)).toMatchObject({ 'progressions.key': 4 });
  await key(page, 'Generic');
  await page.goBack();
  await expect(cells(page)).toHaveText(['vi', 'IV', 'V']);
});

test('a key that was chosen by hand stays through several steps back, and after a reload', async ({ page }) => {
  const { uid } = await open(page, '#vi-IV-V');
  await expect(cells(page)).toHaveText(['vi', 'IV', 'V']);
  const other = sectionOf(page, 'Try instead').getByRole('link').first();
  await other.click();
  await key(page, 'G');
  await expect.poll(() => onlineChoices(uid)).toMatchObject({ 'progressions.key': 7 });
  await other.click();
  await page.goBack();
  await expect(keyNow(page)).toHaveValue('7');
  await page.goBack();
  await expect(cells(page)).toHaveText(['Em', 'C', 'D']);
  await expect(keyNow(page)).toHaveValue('7');
  await page.goForward();
  await page.reload();
  await expect(keyNow(page)).toHaveValue('7');
  await page.goBack();
  await expect(cells(page)).toHaveText(['Em', 'C', 'D']);
  expect(await onlineChoices(uid)).toMatchObject({ 'progressions.key': 7 });
});

test('takes a held arrow key on the keys', async ({ page }) => {
  await open(page, '#I-vi-IV-V');
  await page.evaluate(() => {
    const real = history.replaceState.bind(history);
    Object.assign(window, { writes: 0 });
    history.replaceState = (...args) => { (window as unknown as { writes: number }).writes++; real(...args); };
    const [c, e] = ['0', '4'].map((value) => document.querySelector<HTMLInputElement>(`.keys input[value="${value}"]`)!);
    for (let i = 0; i < 60; i++) { c.click(); e.click(); }
  });
  await expect(cells(page)).toHaveText(['E', 'C♯m', 'A', 'B']);
  await expect.poll(() => page.evaluate(() => history.state.home)).toBe(4);
  expect(await page.evaluate(() => (window as unknown as { writes: number }).writes)).toBeLessThan(40); // Safari takes 100 in ten seconds
});

test('an address that names no progression does no harm', async ({ page, isMobile }) => {
  await open(page, '#%');
  await expect(page.locator('.list li').first()).toBeVisible();
  await page.evaluate(() => (location.hash = '#I-IV'));
  await expect(cells(page)).toHaveText(['I', 'IV']);
  await page.evaluate(() => (location.hash = '#main')); // what "Skip to content" does
  await expect(page).toHaveURL(/#main$/);
  await expect(cells(page)).toHaveText(['I', 'IV']);
  await expect(page.locator('.detail')).toBeVisible();
  if (isMobile) await expect(page.locator('.list')).toBeHidden();
});

test('finds a progression from chords, a song or an artist', async ({ page }) => {
  await open(page);
  const rows = page.locator('.list a');
  await search(page).fill('Am F C G');
  await expect(rows.nth(0)).toContainText('In C major');
  await expect(rows.nth(1)).toContainText('In A minor');
  await rows.nth(1).click();
  await expect(page).toHaveURL(/#i-bVI-bIII-bVII$/);
  await expect(cells(page)).toHaveText(['Am', 'F', 'C', 'G']);
  await expect(keyNow(page)).toHaveValue('9'); // the key they are in
  if (await back(page).isVisible()) await back(page).click();

  await search(page).fill('purple rain');
  await expect(rows).toHaveCount(1);
  await expect(rows).toHaveAttribute('href', '#I-vi-V-IV');
  await search(page).fill('no such song');
  await expect(rows).toHaveCount(0);
  await button(page, 'Show all').click();
  await expect(search(page)).toHaveValue('');
  await expect(page.getByRole('status').filter({ hasText: /^\d+ progressions$/ })).toBeVisible();
});

test('keeps a long list of songs short, and puts the ones that were searched for first', async ({ page, isMobile }) => {
  await open(page);
  await search(page).fill('blink-182');
  await expect(row(page, 'I-V-vi-IV').locator('.songs')).toContainText("What’s My Age Again?");
  await row(page, 'I-V-vi-IV').click();
  const songs = sectionOf(page, 'Songs').getByRole('listitem');
  await expect(songs).toHaveCount(8);
  await expect(songs.first()).toContainText('Blink-182');
  const more = page.getByRole('button', { name: /^Show \d+ more songs$/ });
  const hidden = Number(/\d+/.exec((await more.textContent())!)![0]);
  await more.click();
  await expect(songs).toHaveCount(8 + hidden);
  await expect(songs.nth(8)).toBeFocused();
  await expect(more).toHaveCount(0);
  await key(page, 'G'); // the list stays open in another key
  await expect(songs).toHaveCount(8 + hidden);
  if (isMobile) return; // the list is on another page there
  await search(page).fill('adele');
  await expect(songs.first()).toContainText('Someone Like You');
  await row(page, 'I-V-vi-IV').click();
  await expect(songs).toHaveCount(8);
});

test('says in which decades a progression was unusually common', async ({ page }) => {
  await open(page);
  await search(page).fill('1980s');
  await expect(page.locator('.list a')).toHaveCount(2);
  for (const one of await page.locator('.list li').all()) await expect(one.locator('.decade')).toHaveText('1980s');
  await row(page, 'i-bVII').click();
  await expect(page.locator('.popular')).toHaveText('Especially common in US hits of the 1980s');
  await page.evaluate(() => (location.hash = '#I-IV'));
  await expect(cells(page)).toHaveText(['I', 'IV']);
  await expect(page.locator('.popular')).toHaveCount(0);
});

test('filters by sound, genre and part of the song', async ({ page }) => {
  await open(page);
  await page.locator('.sounds').getByRole('radio', { name: 'Minor' }).click({ force: true });
  await expect(page.locator('.list h2')).toHaveText(['Minor']);
  await page.getByRole('combobox', { name: 'Genre' }).selectOption('Metal');
  await page.getByRole('combobox', { name: 'Part of the song' }).selectOption('Chorus');
  const rows = page.locator('.list li');
  expect(await rows.count()).toBeGreaterThan(1);
  await expect(rows.first().locator('.badge')).toContainText(['Chorus', 'Metal']); // the ones that are known for it come first
  await page.locator('.sounds').getByRole('radio', { name: 'All' }).click({ force: true });
  await page.getByRole('combobox', { name: 'Part of the song' }).selectOption('');
  await page.getByRole('combobox', { name: 'Genre' }).selectOption('Rock');
  await search(page).fill('eagles hotel california'); // one song is enough
  await expect(rows).toHaveCount(1);
  await expect(rows.locator('.songs')).toHaveText('Hotel California');
});

test('no choice in a filter leaves the list empty', async ({ page }) => {
  await open(page);
  const rows = page.locator('.list li');
  for (const name of ['Genre', 'Part of the song']) {
    const filter = page.getByRole('combobox', { name });
    const [all, ...choices] = await filter.locator('option').allTextContents();
    expect(choices.length).toBeGreaterThan(1);
    for (const choice of choices) {
      await filter.selectOption({ label: choice });
      await expect(rows.first().locator('.badge').filter({ hasText: choice })).toBeVisible();
    }
    await filter.selectOption({ label: all });
  }
});

test('plays the loop and shows where it is', async ({ page }) => {
  await page.addInitScript(() => {
    const { start, stop } = AudioBufferSourceNode.prototype;
    Object.assign(window, { started: 0, stopped: 0 });
    const count = window as unknown as { started: number; stopped: number };
    AudioBufferSourceNode.prototype.start = function (...when) { count.started++; start.apply(this, when); };
    AudioBufferSourceNode.prototype.stop = function (...when) { count.stopped++; stop.apply(this, when); };
  });
  const sound = (which: 'started' | 'stopped') => page.evaluate((name) => (window as unknown as Record<string, number>)[name], which);
  await open(page, '#I-IV');
  await key(page, 'E');
  await page.getByRole('slider', { name: 'Tempo' }).fill('200');
  await expect(page.locator('.detail .tempo output')).toHaveText('200 bpm');
  await button(page, 'Play').click();
  await expect(button(page, 'Stop')).not.toHaveAttribute('aria-pressed'); // the word says it
  await expect(button(page, 'Stop').locator('.stop')).toBeVisible();
  await expect(button(page, 'Stop').locator('.play')).toBeHidden();
  const lit = page.locator('.big .is-on > b');
  await expect(lit).toHaveText('A');
  await expect(page.locator('.shapes .is-on a > :first-child')).toHaveText('A');
  await expect(lit).toHaveText('E'); // and round again
  await key(page, 'D'); // goes on in the new key
  await expect(lit).toHaveText('G');
  expect(await sound('started')).toBeGreaterThan(6); // six strings of E, and more
  const stopped = await sound('stopped');
  await button(page, 'Stop').click();
  await expect(lit).toHaveCount(0);
  expect(await sound('stopped')).toBeGreaterThan(stopped);
  await button(page, 'G major').click(); // one chord by itself
  await expect(lit).toHaveText('G');
  await expect(button(page, 'Play')).toBeVisible();
  const before = await sound('started');
  await page.locator('.shapes .shape').first().click(); // or from its shape
  await expect(lit).toHaveText('D');
  await expect.poll(() => sound('started')).toBeGreaterThan(before);

  await button(page, 'Play').click();
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(button(page, 'Play').locator('.play')).toBeVisible();
  await expect(lit).toHaveCount(0);
});

test('every chord of a line inside one chord has a shape, and sounds', async ({ page }) => {
  await page.addInitScript(() => {
    const { start } = AudioBufferSourceNode.prototype;
    Object.assign(window, { started: 0 });
    AudioBufferSourceNode.prototype.start = function (...when) { (window as unknown as { started: number }).started++; start.apply(this, when); };
  });
  const started = () => page.evaluate(() => (window as unknown as { started: number }).started);
  await open(page, '#I-Imaj7-I7-IV');
  await key(page, 'C');
  await expect(page.locator('.shapes a > :first-child')).toHaveText(['C', 'Cmaj7', 'C7', 'F']);
  for (const [i, name] of ['C', 'Cmaj7', 'C7', 'F'].entries()) {
    const before = await started();
    await page.locator('.big .cell').nth(i).click();
    await expect.poll(started).toBeGreaterThan(before);
    await expect(page.locator('.shapes .is-on a > :first-child')).toHaveText(name);
  }
});

test('says which chords come from outside the key, and draws them with another edge', async ({ page }) => {
  await open(page, '#I-II-IV-I');
  await key(page, 'G');
  await expect(button(page, 'A major, from outside the key')).toBeVisible();
  await expect(button(page, 'C major')).toBeVisible();
  const edge = (name: string) => button(page, name).evaluate((el) => getComputedStyle(el, '::before').borderTopStyle);
  expect([await edge('A major, from outside the key'), await edge('C major')]).toEqual(['dashed', 'none']);
});

test('on a computer, Back leads to what was there before, and to its key', async ({ page, isMobile }) => {
  test.skip(isMobile, 'there, Back leads to the list');
  await open(page);
  await expect(cells(page)).toHaveText(['I', 'V', 'vi', 'IV']); // the first of the list
  await row(page, 'I-IV-V').click();
  await expect(cells(page)).toHaveText(['I', 'IV', 'V']);
  await page.goBack();
  await expect(page).toHaveURL(/chord-progressions\/$/);
  await expect(cells(page)).toHaveText(['I', 'V', 'vi', 'IV']);
  await expect(row(page, 'I-V-vi-IV')).toHaveAttribute('aria-current', 'true');

  // typed chords are in a key of their own
  await search(page).fill('Em C G D');
  await page.locator('.list a').first().click();
  await expect(cells(page)).toHaveText(['Em', 'C', 'G', 'D']);
  await expect(keyNow(page)).toHaveValue('7');
  await page.goBack();
  await expect(cells(page)).toHaveText(['I', 'V', 'vi', 'IV']);
  await expect(keyNow(page)).toHaveValue('-1');
  await page.goForward();
  await expect(cells(page)).toHaveText(['Em', 'C', 'G', 'D']);
  await key(page, 'A'); // chosen by hand, so Back keeps it
  await page.goBack();
  await expect(cells(page)).toHaveText(['A', 'E', 'F♯m', 'D']);
});

test('on a computer, Enter in the list leads to the progression, and Shift and Tab back to its row', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a phone shows one at a time');
  await open(page);
  await row(page, 'I-IV-V').focus();
  await page.keyboard.press('Enter');
  await expect(cells(page)).toHaveText(['I', 'IV', 'V']);
  await expect(page.locator('.detail h2')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(row(page, 'I-IV-V')).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(page.locator('.big .cell').first()).toBeFocused();
});

test('keeps the tempo', async ({ page }) => {
  const { uid } = await open(page, '#I-IV');
  await page.getByRole('slider', { name: 'Tempo' }).fill('145');
  await expect.poll(() => onlineChoices(uid)).toMatchObject({ 'progressions.tempo': 145 });
  await page.reload();
  await expect(page.locator('.detail .tempo output')).toHaveText('145 bpm');
  await expect(page.getByRole('slider', { name: 'Tempo' })).toHaveValue('145');
});

test('Jam opens the progression with a band, in the key and at the tempo that are chosen here', async ({ page }) => {
  await open(page, '#I-vi-IV-V');
  const jam = page.getByRole('link', { name: 'Jam with a band' });
  const [play, link] = await Promise.all([button(page, 'Play'), jam].map(async (e) => (await e.boundingBox())!));
  expect(link.x, 'right of Play').toBeGreaterThan(play.x + play.width);
  expect(Math.abs(link.y - play.y)).toBeLessThan(1);
  await key(page, 'A sharp or B flat');
  await page.getByRole('slider', { name: 'Tempo' }).fill('145');
  await jam.click();
  await expect(page).toHaveURL(/\/tools\/jam-mode\/$/);
  await expect(page.locator('#chart .cell b')).toHaveText(['B♭', 'Gm', 'E♭', 'F']);
  await expect(page.locator('#chart .cell em')).toHaveText(['I', 'vi', 'IV', 'V']);
  await expect(page.locator('#bpm')).toHaveValue('145');
  await page.goBack();
  await expect(cells(page)).toHaveText(['B♭', 'Gm', 'E♭', 'F']);
});

test('on a computer, the keys stay in reach and the keyboard goes on from the row', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a phone shows one at a time');
  await open(page, '#12-bar');
  await expect(row(page, '12-bar')).toBeInViewport(); // far down the list
  await expect(page.locator('.keys')).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.strip.big')).toBeInViewport({ ratio: 1 });
  await row(page, '8-bar').click();
  await expect(row(page, '8-bar')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(row(page, '8-bar-one')).toBeFocused();

  // the wheel over the right side moves the page too, once that side has reached its end
  const at = () => page.evaluate(() => scrollY);
  const before = await at();
  await page.locator('.strip.big').hover();
  await page.mouse.wheel(0, -300);
  await expect.poll(at).toBeLessThan(before);
});

test('shows the shapes in other places on the neck, and keeps the choice in the account', async ({ page, browser }) => {
  const { uid, email } = await open(page, '#I-V-vi-IV');
  await key(page, 'C');
  await expect(button(page, 'Play C major. Strings from low E: not played, fret 3, fret 2, open, fret 1, open.')).toBeVisible();
  await page.getByRole('radio', { name: 'Middle' }).click({ force: true });
  await expect(button(page, 'Play A minor. Strings from low E: fret 5, fret 7, fret 7, fret 5, fret 5, fret 5.')).toBeVisible();
  await expect.poll(() => onlineChoices(uid)).toMatchObject({ 'progressions.key': 0, 'progressions.position': 'middle' });

  const elsewhere = await (await browser.newContext()).newPage();
  await elsewhere.goto(`${PATH}#I-V-vi-IV`);
  await signInAs(elsewhere, email);
  await expect(cells(elsewhere)).toHaveText(['C', 'G', 'Am', 'F']);
  await expect(elsewhere.getByRole('radio', { name: 'Middle' })).toBeChecked();
  await elsewhere.locator('.shapes a').nth(2).click();
  await expect(elsewhere).toHaveURL(/tools\/chord-lookup\/#chord=A-m$/);
  await elsewhere.context().close();
});

test('a chord with another bass note opens as such in Chord Lookup', async ({ page }) => {
  await open(page, '#descending-bass');
  await key(page, 'C');
  await expect(page.locator('.shapes a > :first-child')).toHaveText(['C', 'G/B', 'Am', 'C/G', 'F', 'G']);
  const links = await page.locator('.shapes a').evaluateAll((all) => all.map((a) => (a as HTMLAnchorElement).hash));
  expect(links).toEqual(['#chord=C-maj', '#chord=G-maj-B', '#chord=A-m', '#chord=C-maj-G', '#chord=F-maj', '#chord=G-maj']);
  await page.locator('.shapes a').nth(1).click();
  await expect(page).toHaveURL(/tools\/chord-lookup\/#chord=G-maj-B$/);
  await expect(page.getByRole('heading', { name: 'G/B' }).or(page.getByText('G/B', { exact: true })).first()).toBeVisible();
});

test('on a phone, a progression opens by itself and goes back to the same place in the list', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'a computer shows both side by side');
  await open(page);
  await expect(page.locator('.detail')).toBeHidden();
  await row(page, 'i-bVII').scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => scrollY);
  expect(before).toBeGreaterThan(500);
  await row(page, 'i-bVII').click();
  await expect(cells(page)).toHaveText(['i', '♭VII']);
  await expect(page.locator('.list')).toBeHidden();
  await expect(page.locator('.keys')).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.strip.big')).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.detail h2')).toBeFocused();
  await back(page).click();
  await expect(row(page, 'i-bVII')).toBeInViewport();
  await expect(row(page, 'i-bVII')).toBeFocused();
  await expect(row(page, 'i-bVII')).toHaveAttribute('aria-current', 'true');
  await page.goBack();
  await expect(cells(page)).toHaveText(['i', '♭VII']);
  await page.goBack(); // the browser's own way back
  await expect(row(page, 'i-bVII')).toBeInViewport();
  expect(Math.abs((await page.evaluate(() => scrollY)) - before)).toBeLessThan(5);
});

for (const colorScheme of ['light', 'dark'] as const)
  test(`is accessible and fits in ${colorScheme}`, async ({ page }) => {
    test.slow(); // six looks at a long page
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await open(page, '', `${'long'.repeat(12)}-${newEmail()}`);
    for (const [view, name] of [['', 'Generic'], ['#IV-iv-I', 'Generic'], ['#descending-bass', 'C sharp or D flat'], ['#bVI-bIII-bVII-IV-I', 'D sharp or E flat'], ['#I-III7-vi-I7-IV-V', 'F sharp or G flat'], ['#12-bar', 'G']]) {
      if (view) await page.evaluate((h) => (location.hash = h), view);
      await key(page, name);
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.html.slice(0, 160)).join(' | ')}`), view).toEqual([]);
      const size = page.viewportSize()!;
      for (const width of [320, 390, 667, 820, 1000, 1280, 2560]) {
        await page.setViewportSize({ width, height: 800 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${view} at ${width}`).toBeLessThanOrEqual(0);
        // nothing sticks out of its cell
        const out = await page.evaluate(() => [...document.querySelectorAll('.cell > b, .cell > i, .root')].filter((e) => {
          const [mine, cell] = [e.getBoundingClientRect(), e.parentElement!.getBoundingClientRect()];
          return mine.width > cell.width + 1 || mine.top < cell.top - 1 || mine.bottom > cell.bottom + 1;
        }).map((e) => e.textContent));
        expect(out, `${view} at ${width}`).toEqual([]);
      }
      await page.setViewportSize(size);
    }
  });

test('nothing cuts off or covers the outline of what has the focus', async ({ page, isMobile }) => {
  await open(page, isMobile ? '' : '#I-V-vi-IV');
  const shown = isMobile ? ['.words', 'select[name="place"]', '.list li:nth-child(9) a'] : ['.words', '.list li:nth-child(9) a', '.big .cell', '.cards li:first-child a', '.cards li:last-child a'];
  for (const which of shown) {
    const room = await page.locator(which).last().evaluate((el) => {
      (el as HTMLElement).focus();
      const { left, top, right, bottom } = el.getBoundingClientRect();
      const bar = document.querySelector('.page .top')!;
      const around = [new DOMRect(0, 0, innerWidth, innerHeight)];
      if (getComputedStyle(bar).position === 'sticky') around.push(new DOMRect(0, bar.getBoundingClientRect().bottom, innerWidth, innerHeight));
      for (let box = el.parentElement!; box !== document.body; box = box.parentElement!) if (getComputedStyle(box).overflowY !== 'visible') around.push(box.getBoundingClientRect());
      return Math.min(...around.flatMap((box) => [left - box.left, top - box.top, box.right - right, box.bottom - bottom]));
    });
    expect(room, which).toBeGreaterThanOrEqual(6);
  }
});
