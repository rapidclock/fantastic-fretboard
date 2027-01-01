import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { inside, onlineChoices, openLocked } from './pretend';

const PATH = 'theory/circle-of-fifths/';
const open = (page: Page, hash = '') => openLocked(page, PATH + hash);
const keyName = (page: Page) => page.locator('#key-name');
const cell = (page: Page, name: string) => page.locator('#circle').getByRole('radio', { name: new RegExp(`^${name},`) });
/** The notes on the rim, from the top clockwise: "1 C, 5 G". */
const rim = (page: Page) => page.locator('.cf-note.is-in').evaluateAll((all) => all.map((n) => `${n.querySelector('.cf-degree')!.textContent} ${n.querySelector('.cf-pitch')!.textContent}`).join(', '));
/** The chords that are lit on the circle, except for home. */
const lit = (page: Page) => page.locator('.cf-key.is-in .cf-name, .cf-dim.is-in .cf-name').allTextContents().then((t) => t.sort().join(' '));
const tile = (page: Page, chord: string) => page.locator('#chords').getByRole('button', { name: chord });
const shown = (page: Page) => page.locator('.cp-name [aria-hidden]');

test.use({ contextOptions: { reducedMotion: 'reduce' } });
let problems: string[];
test.beforeEach(({ page }) => {
  problems = [];
  page.on('pageerror', (e) => problems.push(String(e)));
});
test.afterEach(() => expect(problems).toEqual([]));

test('shows a key: its notes, chords, signature and relatives', async ({ page }) => {
  await open(page);
  await expect(keyName(page)).toHaveText('C major');
  expect(await rim(page)).toBe('1 C, 5 G, 2 D, 6 A, 3 E, 7 B, 4 F');
  await expect(page.locator('.cf-note.is-in:has(rect:visible) .cf-degree')).toHaveText(['1']); // the root is a box among round notes
  expect(await lit(page)).toBe('Am B° Dm Em F G');
  await expect(page.locator('.cc-place')).toContainText('Root on the A string, frets 3 to 5'); // a shape that moves, not the open one

  await cell(page, 'E flat major').click();
  await expect(keyName(page)).toHaveText('E♭ major');
  await expect(page).toHaveURL(/#key=Eb-major$/);
  await expect(page.locator('#signs')).toHaveText('3 flats: B♭, E♭ and A♭');
  await expect(page.locator('#relative')).toHaveText('C minor');
  await expect(page.locator('#parallel')).toHaveText('E♭ minor');
  expect(await rim(page)).toBe('6 C, 3 G, 7 D, 4 A♭, 1 E♭, 5 B♭, 2 F');
  await expect(page.locator('#chords-major .tile b')).toHaveText(['E♭', 'A♭', 'B♭', 'B♭7']);
  await expect(page.locator('#chords-minor .tile b')).toHaveText(['Fm', 'Gm', 'Cm']);
  await expect(page.locator('#chords-dim .tile b')).toHaveText(['Ddim']);

  await page.locator('#relative-go').click();
  await expect(keyName(page)).toHaveText('C minor');
  await expect(page.locator('#chords-major .tile b')).toHaveText(['E♭', 'A♭', 'B♭', 'G', 'G7']);
  await expect(page.locator('#harmonize')).toHaveAttribute('href', /theory\/harmonizer\/#key=C-minor$/);
});

test('pointing at a key previews it, and leaving goes back', async ({ page, isMobile }) => {
  test.skip(isMobile);
  await open(page, '#key=G-major');
  await cell(page, 'B minor').hover();
  await expect(keyName(page)).toHaveText('B minor');
  await expect(cell(page, 'G major')).toBeChecked(); // still the one that is kept
  await page.locator('#inside h1').hover();
  await expect(keyName(page)).toHaveText('G major');
});

test('a chord opens the key that it names, if there is one', async ({ page }) => {
  await open(page, '#key=Db-major');
  const names = () => page.locator('#circle .cf-key').evaluateAll((all) => all.map((k) => `${k.getAttribute('aria-label')!.split(',')[0]} | ${k.querySelector('.cf-name')!.textContent}`));
  /** "G flat major | G♭": what it says aloud is what stands on it. */
  const wrong = async () => (await names()).filter((n) => { const [aloud, written] = n.split(' | '); return aloud !== `${written.replace('m', '').replace('♭', ' flat').replace('♯', ' sharp')} ${written.endsWith('m') ? 'minor' : 'major'}`; });
  await expect(keyName(page)).toHaveText('D♭ major');
  expect(await wrong()).toEqual([]);
  await cell(page, 'G flat major').click();
  await expect(keyName(page)).toHaveText('G♭ major');
  await page.goto(`${PATH}#key=Fs-major`);
  await expect(keyName(page)).toHaveText('F♯ major');
  expect(await wrong()).toEqual([]);
  await cell(page, 'C sharp major').click();
  await expect(keyName(page)).toHaveText('C♯ major');
  await expect(page).toHaveURL(/#key=Cs-major$/);
});

test('a chord stays chosen while other keys are shown', async ({ page, isMobile }) => {
  test.skip(isMobile);
  await open(page, '#key=A-minor');
  await expect(page.locator('#raised')).toHaveText('Raised 7: G♯');
  await tile(page, 'E dominant 7').click();
  await cell(page, 'G major').hover();
  await expect(keyName(page)).toHaveText('G major');
  await expect(shown(page)).toHaveText('D7'); // its dominant 7
  await expect(page.locator('#raised')).toHaveText('');
  await page.locator('#inside h1').hover();
  await expect(keyName(page)).toHaveText('A minor');
  await expect(shown(page)).toHaveText('E7');
  await expect(tile(page, 'E dominant 7')).toHaveAttribute('aria-pressed', 'true');
});

test('takes a held arrow key, and an address that says nothing', async ({ page, isMobile }) => {
  test.skip(isMobile);
  await open(page, '#key=Es-minor'); // has no key signature
  await expect(page).toHaveURL(/#key=C-major$/);
  await page.evaluate(() => {
    const real = history.replaceState.bind(history);
    Object.assign(window, { writes: 0 });
    history.replaceState = (...args) => { (window as unknown as { writes: number }).writes++; real(...args); };
  });
  await cell(page, 'C major').focus();
  await page.evaluate(() => { for (let i = 0; i < 130; i++) document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })); });
  await expect(keyName(page)).toHaveText('B♭ major'); // 130 fifths up
  await expect(cell(page, 'B flat major')).toBeFocused();
  await expect(page).toHaveURL(/#key=Bb-major$/);
  expect(await page.evaluate(() => (window as unknown as { writes: number }).writes)).toBeLessThan(40); // Safari takes 100 in ten seconds
  await page.keyboard.press('Alt+ArrowRight');
  await expect(keyName(page)).toHaveText('B♭ major');
});

test('a chord lights its notes on the circle and shows how to play it', async ({ page, isMobile }) => {
  await open(page);
  if (isMobile) await tile(page, 'G dominant 7').tap();
  else await tile(page, 'G dominant 7').hover();
  await expect(shown(page)).toHaveText('G7');
  if (!isMobile) {
    await page.locator('#inside h1').hover();
    await expect(shown(page)).toHaveText('C'); // it was only pointed at
    await tile(page, 'G dominant 7').click();
  }
  await expect(page.locator('.cp-why')).toHaveText('G with F added: the dominant of C. Its B rises to C and its F falls to E.');
  if (!isMobile) await tile(page, 'G dominant 7').hover();
  await expect(page.locator('.cf-note.is-lit-now .cf-pitch')).toHaveText(['G', 'D', 'B', 'F']);
  await expect(page.locator('.cc-count')).toContainText(' of ');
  if (!isMobile) await tile(page, 'E minor').hover();
  await page.getByRole('button', { name: 'Next shape' }).click();
  await expect(shown(page)).toHaveText('G7');
  // the same step in another key
  await cell(page, 'D major').click();
  await expect(shown(page)).toHaveText('A7');
});

test('turns around for fourths, and remembers it', async ({ page }) => {
  const { uid } = await open(page);
  const left = (name: string) => cell(page, name).evaluate((e) => e.getBoundingClientRect().left);
  expect(await left('G major')).toBeGreaterThan(await left('F major'));
  await page.locator('#direction').getByRole('radio', { name: 'Fourths' }).click({ force: true });
  await expect(page.locator('#inside h1')).toHaveText('Circle of Fourths');
  await expect.poll(async () => (await left('F major')) > (await left('G major'))).toBe(true);
  await expect(page.locator('#way-right')).toHaveText('a fourth up');
  await expect.poll(async () => (await onlineChoices(uid))['circle.direction']).toBe('fourths');
  await page.reload();
  await inside(page).waitFor();
  await expect(page.locator('#inside h1')).toHaveText('Circle of Fourths');
});

test('works from the keyboard', async ({ page, isMobile }) => {
  test.skip(isMobile);
  await open(page);
  await cell(page, 'C major').focus();
  await page.keyboard.press('ArrowRight');
  await expect(keyName(page)).toHaveText('G major');
  await page.keyboard.press('ArrowDown');
  await expect(keyName(page)).toHaveText('E minor');
  await expect(cell(page, 'E minor')).toBeFocused();
  for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowLeft');
  await expect(keyName(page)).toHaveText('D minor');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(shown(page)).toHaveText('F'); // the first of its major chords
  // passing a chord only shows it, Enter keeps it
  await page.keyboard.press('Tab');
  await expect(shown(page)).toHaveText('B♭');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(shown(page)).toHaveText('C');
  await page.getByRole('button', { name: 'Next shape' }).focus();
  await expect(shown(page)).toHaveText('B♭');
});

test('the diminished chords get their own names back', async ({ page }) => {
  const names = () => page.locator('.cf-dim .cf-name').allTextContents();
  await open(page, '#key=C-major');
  const before = await names();
  await page.goto(`${PATH}#key=Gb-major`);
  await expect(keyName(page)).toHaveText('G♭ major');
  expect(await names()).toContain('F°');
  await cell(page, 'C major').click();
  await expect(keyName(page)).toHaveText('C major');
  expect(await names()).toEqual(before);
});

test('writes a key in either way', async ({ page }) => {
  await open(page, '#key=Fs-major');
  await expect(page.locator('#signs')).toHaveText('6 sharps: F♯, C♯, G♯, D♯, A♯ and E♯');
  await page.getByRole('button', { name: 'Write it as G♭ major' }).click();
  await expect(keyName(page)).toHaveText('G♭ major');
  await expect(page.locator('#signs')).toHaveText('6 flats: B♭, E♭, A♭, D♭, G♭ and C♭');
  expect(await rim(page)).toBe('4 C♭, 1 G♭, 5 D♭, 2 A♭, 6 E♭, 3 B♭, 7 F');
  await expect(page).toHaveURL(/#key=Gb-major$/);
});

for (const colorScheme of ['light', 'dark'] as const)
  test(`is accessible and fits in ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await open(page, '#key=A-minor');
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.html.slice(0, 160)).join(' | ')}`)).toEqual([]);
    for (const [width, height] of [[320, 256], [320, 640], [480, 500], [667, 375], [820, 1180], [1024, 768], [2560, 1300]]) {
      await page.setViewportSize({ width, height });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `at ${width}`).toBeLessThanOrEqual(0);
      expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.tile')].filter((t) => t.clientWidth < 40 || t.scrollWidth > t.clientWidth).map((t) => t.textContent)), `at ${width}x${height}`).toEqual([]);
    }
  });
