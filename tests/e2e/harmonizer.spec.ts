import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { inside, onlineChoices, openLocked } from './pretend';

const PATH = 'theory/harmonizer/';
const open = (page: Page, hash = '') => openLocked(page, PATH + hash);
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const root = (page: Page, note: string) => page.locator('#roots').getByRole('radio', { name: note, exact: true }).click({ force: true });
const row = (page: Page, title: string) => page.getByRole('toolbar', { name: title, exact: true });
const names = (page: Page, title: string) => row(page, title).locator('.tile b').allTextContents().then((t) => t.join(' '));
const shown = (page: Page) => page.locator('.cp-name [aria-hidden]');
const mine = (page: Page) => page.locator('#mine .chip .eyes').allTextContents().then((t) => t.join(' '));
const view = (page: Page, name: string) => page.locator('#view').getByRole('radio', { name: new RegExp(`^${name}`) }).click({ force: true });
/** On a narrow screen the two lists take turns. */
async function list(page: Page, which: 'goes' | 'swaps') {
  const tabs = page.locator('#list');
  if (await tabs.isVisible()) await tabs.locator(`input[value="${which}"]`).click({ force: true });
  return page.locator(`#${which}`);
}

test.use({ contextOptions: { reducedMotion: 'reduce' } });
let problems: string[];
test.beforeEach(({ page }) => {
  problems = [];
  page.on('pageerror', (e) => problems.push(String(e)));
});
test.afterEach(() => expect(problems).toEqual([]));

test('gives every chord of a key, the main ones first', async ({ page }) => {
  await open(page);
  await expect(page.locator('#palette h2')).toHaveText(['Main chords', 'With a 7th', 'More color', 'Blues', 'Dominants that lead to the main chords', 'Borrowed from C minor', 'Further out']);
  expect(await names(page, 'Main chords')).toBe('C Dm Em F G Am Bdim');
  await root(page, 'A');
  await page.locator('#mode').getByRole('radio', { name: 'Minor' }).click({ force: true });
  await expect(page).toHaveURL(/#key=A-minor$/);
  expect(await names(page, 'Main chords')).toBe('Am Bdim C Dm Em F G');
  expect(await names(page, 'With the raised 7, G♯')).toBe('Am(maj7) Caug E E7 E7♭9 G♯dim G♯dim7');
  await root(page, 'D sharp or E flat');
  expect(await names(page, 'Main chords')).toBe('D♯m E♯dim F♯ G♯m A♯m B C♯');
  await button(page, 'Write it as E♭ minor').click();
  expect(await names(page, 'Main chords')).toBe('E♭m Fdim G♭ A♭m B♭m C♭ D♭');
});

test('shows what a chord is, why it fits, and how to play it', async ({ page, isMobile }) => {
  await open(page, '#key=C-major');
  await expect(shown(page)).toHaveText('C');
  await expect(page.locator('.cc-place')).toContainText('Root on the A string, frets 3 to 5'); // a shape that moves, not the open one
  const a7 = row(page, 'Dominants that lead to the main chords').getByRole('button', { name: 'A dominant 7' });
  if (isMobile) await a7.tap();
  else await a7.hover();
  await expect(shown(page)).toHaveText('A7');
  await expect(page.locator('.cp-words')).toHaveText('A dominant 7 · V7/ii');
  await expect(page.locator('.cp-why')).toHaveText('The dominant of Dm. Its C♯ rises to D and its G falls to F.');
  await expect(page.locator('.cp-more')).toHaveText('Moved to C, 9 of 100 songs in a major key have it.');
  await expect(row(page, 'Main chords').getByRole('button', { name: 'C major' })).toHaveAttribute('aria-pressed', isMobile ? 'false' : 'true');
  // pressing keeps it: other chords on the way to the arrows don't take its place
  if (!isMobile) {
    await page.locator('#inside h1').hover();
    await expect(shown(page)).toHaveText('C'); // it was only pointed at
    await a7.click();
    await row(page, 'Main chords').getByRole('button', { name: 'E minor' }).hover();
    await expect(shown(page)).toHaveText('Em');
  }
  const count = page.locator('.cc-count');
  await button(page, 'Next shape').hover();
  await expect(shown(page)).toHaveText('A7');
  const first = await count.textContent();
  await button(page, 'Next shape').click();
  await expect(count).not.toHaveText(first!);
  await expect(shown(page)).toHaveText('A7');
  // and looking at another chord doesn't lose the shape
  if (!isMobile) {
    const second = await count.textContent();
    await row(page, 'Main chords').getByRole('button', { name: 'E minor' }).hover();
    await expect(shown(page)).toHaveText('Em');
    await page.locator('#inside h1').hover();
    await expect(shown(page)).toHaveText('A7');
    await expect(count).toHaveText(second!);
  }
  // the same step in another key
  await root(page, 'G');
  await expect(shown(page)).toHaveText('E7');
});

test('a preferred shape is kept for every page', async ({ page }) => {
  const { uid } = await open(page, '#key=C-major');
  await row(page, 'Main chords').getByRole('button', { name: 'D minor' }).click();
  await button(page, 'Next shape').click();
  const place = await page.locator('.cc-count').textContent();
  await button(page, 'Mark preferred shape').click();
  await expect(button(page, 'Preferred shape for minor')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => Object.keys(await onlineChoices(uid)).filter((k) => k.includes('favorite') || k.includes('shape')).length).toBeGreaterThan(0);
  await page.reload();
  await inside(page).waitFor();
  await row(page, 'Main chords').getByRole('button', { name: 'D minor' }).click();
  await expect(page.locator('.cc-count')).toHaveText(place!);
  await expect(button(page, 'Preferred shape for minor')).toHaveAttribute('aria-pressed', 'true');
});

test('chords from a key go on to the chords that were picked', async ({ page }) => {
  await open(page, '#key=G-major');
  await row(page, 'Main chords').getByRole('button', { name: 'E minor' }).click();
  await button(page, 'Add E minor to my chords').click();
  await button(page, 'Remove E minor from my chords').click();
  await expect(page.locator('#count')).toBeHidden();
  await button(page, 'Add E minor to my chords').click();
  await expect(button(page, 'Remove E minor from my chords')).toBeFocused();
  await row(page, 'Main chords').getByRole('button', { name: 'C major' }).click();
  await button(page, 'Add C major to my chords').click();
  await expect(page.locator('#count')).toHaveText('2');
  await view(page, 'Pick chords');
  expect(await mine(page)).toBe('Em C');
  await expect(page.locator('#likely input:checked')).toHaveValue('G major'); // the key that they came from
  await expect(page).toHaveURL(/#chords=E-m\.C-maj&key=G-major$/);
  // and they are still there after a visit that ends on the other half
  await view(page, 'Pick a key');
  await expect(page).toHaveURL(/#key=G-major$/);
  await root(page, 'D');
  await page.reload();
  await inside(page).waitFor();
  await expect(page.locator('#count')).toHaveText('2');
  await view(page, 'Pick chords');
  expect(await mine(page)).toBe('Em C');
});

test('the key half opens in the key of my chords', async ({ page }) => {
  await open(page, '#chords=G-m.C-7.F-maj');
  await view(page, 'Pick a key');
  await expect(page).toHaveURL(/#key=F-major$/);
  expect(await names(page, 'Main chords')).toBe('F Gm Am B♭ C Dm Edim');
});

test('stops at eight chords, and says so', async ({ page }) => {
  await open(page, '#chords=C-maj.F-maj.G-7.A-m.D-m.E-m.Bb-maj');
  const goes = await list(page, 'goes');
  await goes.getByRole('button', { name: /^Add / }).first().click();
  await expect(page.locator('#count')).toHaveText('8');
  await expect(page.locator('#mine .chip').last()).toBeFocused();
  await expect(page.locator('#said')).toHaveText(/ added$/);
  await expect(page.locator('#add-one')).toHaveText('8 chords at most');
  await expect(goes.getByRole('button', { name: /^Add / }).first()).toBeDisabled();
  await view(page, 'Pick a key');
  await row(page, 'More color').getByRole('button').first().click();
  await expect(page.locator('#add')).toBeDisabled();
  await view(page, 'Pick chords');
  await button(page, 'Undo').click();
  await expect(page.locator('#count')).toHaveText('7');
  await expect(page.locator('#add-one')).toHaveText('Add a chord');
});

test('picks chords, guesses the key and finds what fits', async ({ page }) => {
  await open(page, '#chords=');
  await expect(page.getByRole('heading', { name: 'Which chords do you have?' })).toBeVisible();
  await button(page, 'Add A').click();
  await button(page, 'A minor').click();
  // once there is a key, each note offers the chord that the key has on it
  await expect(page.locator('#more-roots .own .eyes')).toHaveText(['C', 'C♯', 'Dm', 'E♭', 'E', 'F', 'F♯', 'G', 'G♯dim', 'Am', 'B♭', 'Bdim']);
  const add = page.locator('#more-roots');
  for (const name of ['Add F major', 'Add C major']) await add.getByRole('button', { name }).click();
  expect(await mine(page)).toBe('Am F C');
  await expect(page.locator('#likely input:checked')).toHaveValue('A minor');

  const goes = await list(page, 'goes');
  await expect(goes.locator('h3').first()).toHaveText('Most common');
  await expect(page.locator('#counted')).toHaveText('The % says how many songs in a minor key that have Am, F and C also have the chord, with every song moved to A.');
  await expect(goes.locator('li').first()).toContainText('81% A whole step below home. Also the dominant of C, the relative major.');
  await goes.getByRole('button', { name: 'Add G major' }).click();
  expect(await mine(page)).toBe('Am F C G');
  await expect(goes.getByRole('button', { name: 'Add G major' })).toHaveCount(0);

  // the other reading of the same chords
  await page.locator('#likely').getByRole('radio', { name: 'C major' }).click({ force: true });
  await expect(page).toHaveURL(/&key=C-major$/);
  await button(page, 'Guess it').click();
  await expect(page.locator('#likely input:checked')).toHaveValue('A minor');
  await page.locator('#likely').getByRole('radio', { name: 'C major' }).click({ force: true });
  await page.locator('#mine').getByRole('button', { name: 'G major', exact: true }).click();
  const swaps = await list(page, 'swaps');
  await expect(swaps.locator('h3')).toHaveText(['Same chord, other colors', 'Shares most of its notes', 'Darker or brighter', 'Bolder']);
  await swaps.getByRole('button', { name: 'Swap in D flat dominant 7' }).click();
  expect(await mine(page)).toBe('Am F C D♭7');
  await button(page, 'Undo').click();
  expect(await mine(page)).toBe('Am F C G');
  await button(page, 'Remove F major').click();
  expect(await mine(page)).toBe('Am C G');
});

test('keeps the chords, and brings them back from Clear', async ({ page }) => {
  const { uid } = await open(page, '#chords=D-m7.G-7.C-maj7');
  await page.locator('#kind-rest').selectOption({ label: 'Cmaj9' });
  expect(await mine(page)).toBe('Dm7 G7 Cmaj9');
  await expect.poll(async () => (await onlineChoices(uid))['harmonizer.last']).toBe('#chords=D-m7.G-7.C-maj9');
  await page.goto('about:blank');
  await page.goto(PATH); // without an address the last chords are there
  await inside(page).waitFor();
  expect(await mine(page)).toBe('Dm7 G7 Cmaj9');
  await button(page, 'Clear').click();
  await expect(page.locator('#ideas')).toBeHidden();
  await expect(button(page, 'Undo')).toBeFocused();
  await button(page, 'Undo').click();
  expect(await mine(page)).toBe('Dm7 G7 Cmaj9');
  await expect(page.locator('#mine .chip').first()).toBeVisible();
  await expect(page.locator('#by-chords :focus')).toHaveCount(1);
});

test('says what the % counts when few songs have the chords', async ({ page }) => {
  await open(page, '#chords=A-m.G-maj.F-maj.E-7');
  await expect(page.locator('#counted')).toHaveText('Too few songs have all of these. The % says how many of all songs in a minor key have the chord, with every song moved to A.');
  await page.goto(`${PATH}#chords=E-5.A-5&key=E-minor`); // the songs say nothing about power chords
  await expect(page.locator('#counted')).toHaveText('The % says how many songs in a minor key have the chord, with every song moved to E.');
});

test('an address that says nothing gives way to what the page shows', async ({ page }) => {
  await open(page, '#key=H-major');
  await expect(page).toHaveURL(/#key=C-major$/);
  await page.goto(`${PATH}#key=D-minor`);
  await expect(row(page, 'Main chords').locator('.tile b').first()).toHaveText('Dm');
  await page.goto(`${PATH}#key=Dx-minor`);
  await expect(page).toHaveURL(/#key=D-minor$/);
});

test('the chords of a key stay where they are, and every row in its column', async ({ page, isMobile }) => {
  await open(page, '#key=C-major');
  const top = () => page.locator('#palette .tile').first().evaluate((t) => t.getBoundingClientRect().top + scrollY);
  const before = await top();
  await root(page, 'F sharp or G flat'); // has a button for its other name
  await expect(button(page, 'Write it as G♭ major')).toBeVisible();
  expect(await top()).toBe(before);
  // the button stands beside the heading, not over it
  const [title, flip] = await page.evaluate(() => ['#palette h2', '#respell'].map((s) => { const range = document.createRange(); range.selectNodeContents(document.querySelector(s)!); return range.getBoundingClientRect().toJSON(); }));
  expect(flip.left).toBeGreaterThan(title.right + 8);
  if (isMobile) return;
  await page.goto(`${PATH}#chords=Ab-mmaj7.Db-maj`);
  for (const width of [861, 1024, 1110, 1290]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.kinds, .kinds button, .kinds select, #likely span')].filter((k) => k.scrollWidth > k.clientWidth + 1 || k.getBoundingClientRect().right > document.querySelector('#by-chords')!.getBoundingClientRect().right + 1).map((k) => k.textContent)), `at ${width}`).toEqual([]);
  }
});

test('the eighth chord leaves the keyboard where it is', async ({ page, isMobile }) => {
  test.skip(isMobile);
  await open(page, '#chords=C-maj.F-maj.G-7.A-m.D-m.E-m.Bb-maj');
  const g = page.locator('#more-roots button').nth(7);
  await g.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#count')).toHaveText('8');
  await expect(g).toBeFocused();
  await expect(g).toBeDisabled();
  await page.keyboard.press('Enter');
  await expect(page.locator('#count')).toHaveText('8');
});

test('Alt and Command with an arrow are left to the browser', async ({ page, isMobile }) => {
  test.skip(isMobile);
  await open(page, '#key=C-major');
  await row(page, 'Main chords').locator('.tile').first().focus();
  for (const keys of ['Alt+ArrowRight', 'Control+ArrowRight', 'Meta+ArrowDown']) await page.keyboard.press(keys);
  await expect(shown(page)).toHaveText('C');
  await page.keyboard.press('ArrowRight');
  await expect(shown(page)).toHaveText('Dm');
});

test('plays the chords one after another, and stops', async ({ page }) => {
  await open(page, '#chords=C-maj.F-maj.G-maj.C-maj.F-maj.G-maj.C-maj');
  await button(page, 'Play').click();
  await expect(page.locator('#mine li').first()).not.toHaveClass(/is-playing/); // it went on to another one
  await expect(page.locator('#mine .is-playing')).toHaveCount(1);
  await button(page, 'Stop').click();
  await expect(page.locator('#mine .is-playing')).toHaveCount(0);
  // a change stops it too
  await button(page, 'Play').click();
  await expect(button(page, 'Stop')).toBeVisible();
  await button(page, 'Remove F major').first().click();
  await expect(button(page, 'Play')).toBeVisible();
  // so do a suggestion and a strum, but another key only reads the chords differently
  await button(page, 'Play').click();
  await expect(page.locator('#mine .is-playing')).toHaveCount(1);
  await page.locator('#likely').getByRole('radio', { name: 'G major' }).click({ force: true });
  await expect(page.locator('#mine .is-playing')).toHaveCount(1);
  await expect(button(page, 'Stop')).toBeVisible();
  await (await list(page, 'goes')).locator('.tile').first().click();
  await expect(button(page, 'Play')).toBeVisible();
  await button(page, 'Play').click();
  await expect(button(page, 'Stop')).toBeVisible();
  await button(page, 'Strum').click();
  await expect(button(page, 'Play')).toBeVisible();
});

test('Jam opens the chords with a band, in the key that is on show', async ({ page }) => {
  await open(page, '#chords=D-m7.G-7.C-maj7');
  const jam = page.getByRole('link', { name: 'Jam with a band' });
  const [play, link] = await Promise.all([button(page, 'Play'), jam].map(async (e) => (await e.boundingBox())!));
  expect(link.x, 'right of Play').toBeGreaterThan(play.x + play.width);
  expect(Math.abs(link.y - play.y)).toBeLessThan(1);
  const numerals = page.locator('#chart .cell em');
  await jam.click();
  await expect(page).toHaveURL(/\/tools\/jam-mode\/$/);
  await expect(page.locator('#chart .cell b')).toHaveText(['Dm7', 'G7', 'Cmaj7']);
  await expect(numerals, 'in the key that it guesses').toHaveText(['ii7', 'V7', 'Imaj7']);
  await page.goBack();
  await expect.poll(() => mine(page)).toBe('Dm7 G7 Cmaj7');
  await page.locator('#likely').getByRole('radio', { name: 'G major' }).click({ force: true });
  await jam.click();
  await expect(numerals, 'or that was picked').toHaveText(['v7', 'I7', 'IVmaj7']);
  await expect(page.locator('#save'), 'they are not saved yet').toHaveText('Save');
});

test('works from the keyboard', async ({ page, isMobile }) => {
  test.skip(isMobile);
  await open(page, '#key=C-major');
  await row(page, 'Main chords').locator('.tile').first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(shown(page)).toHaveText('Dm');
  await page.keyboard.press('Tab'); // each row is one stop
  await expect(shown(page)).toHaveText('Cmaj7');
  // passing a row only shows it: past the last one the panel is back at the chord that the arrows went to
  for (let i = 0; i < 5; i++) await page.keyboard.press('Tab');
  await expect(row(page, 'Further out').locator('.tile').first()).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(button(page, 'Previous shape')).toBeFocused();
  await expect(shown(page)).toHaveText('Dm');
  await expect(page.locator('#add')).toHaveText(/Add D minor to my chords/);
  await row(page, 'With a 7th').locator('.tile').first().focus();
  await page.keyboard.press('ArrowLeft'); // around the end
  await expect(shown(page)).toHaveText('Bm7♭5');
  await page.keyboard.press('Home');
  await page.keyboard.press('Tab');
  await expect(shown(page)).toHaveText('Cadd9');
  await page.keyboard.press('ArrowDown'); // the same step
  await expect(shown(page)).toHaveText('Csus4');
  await page.keyboard.press('ArrowRight');
  await expect(shown(page)).toHaveText('Dsus4');
  await page.keyboard.press('End');
  await expect(shown(page)).toHaveText('Am9');
  // Enter keeps a suggestion, Tab only shows it
  await page.goto(`${PATH}#chords=C-maj.G-maj&key=C-major`);
  await view(page, 'Pick chords');
  const tiles = page.locator('#goes .tile');
  await tiles.nth(1).focus();
  const kept = await tiles.nth(1).locator('.eyes b').textContent();
  await page.keyboard.press('Enter');
  await expect(tiles.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(tiles.nth(2)).toBeFocused();
  await expect(shown(page)).not.toHaveText(kept!);
  await button(page, 'Next shape').focus();
  await expect(shown(page)).toHaveText(kept!);
});

test('the keyboard never hides behind the chord at the bottom, and its buttons keep the page still', async ({ page, isMobile }) => {
  test.skip(isMobile);
  await page.setViewportSize({ width: 700, height: 800 });
  await open(page, '#key=C-major');
  const top = () => page.locator('.side').evaluate((s) => s.getBoundingClientRect().top);
  await row(page, 'Main chords').locator('.tile').first().focus();
  for (const title of ['With a 7th', 'More color', 'Blues', 'Dominants that lead to the main chords', 'Borrowed from C minor', 'Further out']) {
    await page.keyboard.press('Tab');
    const tile = row(page, title).locator('.tile').first();
    await expect(tile).toBeFocused();
    expect(await tile.evaluate((t) => t.getBoundingClientRect().bottom), title).toBeLessThan((await top()) - 5);
  }
  await row(page, 'Main chords').locator('.tile').first().focus();
  const at = await page.evaluate(() => scrollY);
  for (const name of ['Previous shape', 'Next shape', 'Mark preferred shape']) {
    await button(page, name).focus();
    expect(await page.evaluate(() => scrollY), name).toBe(at);
  }
});

test('the lists of more kinds and keys have their arrow, also when a kind from the list is chosen', async ({ page }) => {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await (colorScheme === 'light' ? open(page, '#chords=C-maj9') : page.reload());
    await expect(page.locator('#kind-rest')).toHaveClass('is-on');
    const look = (id: string) => page.locator(id).evaluate((s) => ({ image: getComputedStyle(s).backgroundImage, room: getComputedStyle(s).paddingRight, width: s.clientWidth }));
    const [on, off] = [await look('#kind-rest'), await look('#key-rest')];
    // dark on light and light on dark
    const [ink, page_] = ['0e2722', 'e8f3ec'];
    expect(off.image).toContain(colorScheme === 'light' ? ink : page_);
    expect(on.image).toContain(colorScheme === 'light' ? page_ : ink);
    expect([on.room, off.room]).toEqual(['38px', '38px']);
    for (const { width } of [on, off]) expect(width).toBeGreaterThan(80); // the words fit next to it
  }
});

test('choosing the kind that a chord already is changes nothing', async ({ page }) => {
  await open(page, '#chords=Db-maj&key=C-major');
  // each button is named after the chord that it gives
  const minor = page.locator('#kind-buttons button').nth(1);
  const name = await minor.locator('.eyes').textContent();
  await minor.click();
  expect(await mine(page)).toBe(name);
  await minor.click();
  await button(page, 'Undo').click();
  expect(await mine(page)).toBe('D♭');
  await expect(button(page, 'Undo')).toBeDisabled();
});

for (const colorScheme of ['light', 'dark'] as const)
  for (const hash of ['#key=A-minor', '#chords=C-maj.E-7.A-m'])
    test(`${hash.slice(1, 4) === 'key' ? 'a key' : 'the chords'} is accessible and fits in ${colorScheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await open(page, hash);
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.html.slice(0, 160)).join(' | ')}`)).toEqual([]);
      for (const [width, height] of [[320, 256], [320, 640], [480, 500], [667, 375], [820, 1180], [1024, 768], [2560, 1300]]) {
        await page.setViewportSize({ width, height });
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `at ${width}`).toBeLessThanOrEqual(0);
        // every chord has room, and its name stays inside
        expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.tile, #more-roots button')].filter((t) => t.offsetParent && (t.clientWidth < 40 || t.scrollWidth > t.clientWidth)).map((t) => `${t.textContent} ${t.clientWidth}`)), `at ${width}x${height}`).toEqual([]);
      }
    });
