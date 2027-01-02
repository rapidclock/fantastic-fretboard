import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { inside, onlineChoices, openLocked } from './pretend';
import { expectNotes, listen } from './sounds';

const PATH = 'theory/harmonizer/';
const open = (page: Page, hash = '') => openLocked(page, PATH + hash);
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });
/** What is there for the eyes. */
const text = (page: Page, id: string) => page.locator(`#${id}`).evaluate((el) => {
  const copy = el.cloneNode(true) as HTMLElement;
  for (const hidden of copy.querySelectorAll('.sr-only')) hidden.remove();
  return copy.textContent!.replace(/\s+/g, ' ').trim();
});
/** The song in a line: [F:C A] is the open place with an F and two notes of the tune, and + the button for one more. */
const song = (page: Page) => page.evaluate(() => {
  const eyes = (el: Element) => [...el.querySelectorAll('[aria-hidden]')].map((e) => e.textContent).join(' ').trim();
  const tunes = [...document.querySelectorAll('.place.is-tune[data-open]')].map(eyes);
  const chords = [...document.querySelectorAll('.chord')].map((c, i) => {
    const words = eyes(c.querySelector('b, i')!) + (tunes[i] && `:${tunes[i]}`);
    return c.getAttribute('aria-pressed') === 'true' ? `[${words}]` : words;
  });
  return [...chords, ...(document.querySelector('.next') ? ['+'] : [])].join(' ');
});
const expectSong = (page: Page, line: string) => expect.poll(() => song(page)).toBe(line);
/** The cards in each of the four columns, the chosen one in brackets. */
const cards = (page: Page) => page.evaluate(() => [...document.querySelectorAll('.column')].map((c) => [...c.querySelectorAll('.card')].map((b) => (b.getAttribute('aria-pressed') === 'true' ? `[${b.querySelector('b [aria-hidden]')!.textContent}]` : b.querySelector('b [aria-hidden]')!.textContent)).join(' ')));
const card = (page: Page, name: string) => page.locator('.card', { has: page.locator(`b [aria-hidden]:text-is("${name}")`) }).first();
const root = (page: Page, pitch: number) => page.locator(`#roots [data-root="${pitch}"]`);
const kind = (page: Page, id: string) => page.locator(`#kinds [data-kind="${id}"]`);
const bass = (page: Page, pitch: number) => page.locator(`#basses [data-bass="${pitch}"]`);
const chosen = (page: Page, id: string) => page.evaluate((q) => [...document.querySelectorAll(`#${q} [aria-pressed="true"] > [aria-hidden]`)].map((e) => e.textContent).join(' '), id);
const spot = (page: Page, string: number, fret: number) => page.locator(`.nk-press[data-s="${string}"][data-f="${fret}"]`);
/** Another size, once the page has settled in it. */
const resize = async (page: Page, width: number, height = 900) => {
  await page.setViewportSize({ width, height });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
};
/** MIDI numbers of a shape, from the low string up. */
const shape = (frets: string) => [...frets].flatMap((f, s) => (f === 'x' ? [] : [[40, 45, 50, 55, 59, 64][s] + Number(f)]));
const C = shape('x32010');
const GM = shape('355333');
const F = shape('133211');

test.use({ contextOptions: { reducedMotion: 'reduce' } });
let problems: string[];
test.beforeEach(({ page }) => {
  problems = [];
  page.on('pageerror', (e) => problems.push(String(e)));
});
test.afterEach(() => expect(problems).toEqual([]));

test('two chords get options, and a press puts one in and plays only that', async ({ page }) => {
  await listen(page);
  await open(page);
  await expectSong(page, '[?]');
  await root(page, 0).click();
  await expectSong(page, '[?]'); // a root alone isn't a chord
  expect(await text(page, 'kinds').then((t) => t.includes('Cm7♭5'))).toBe(true);
  await expect(page.locator('#kinds button')).toHaveCount(47);
  await kind(page, 'maj').click();
  await expectNotes(page, C, true);
  await expect(page.locator('#home')).toContainText('Home sounds like C');
  await button(page, 'Add the next chord').click();
  await root(page, 7).click();
  await kind(page, 'm').click();
  await expectNotes(page, GM, true);
  await page.locator('.next').click();
  await expectSong(page, 'C Gm [?]');
  expect(await text(page, 'home')).toBe('Home could be F, Dm, C or Gm');
  expect(await text(page, 'where-title')).toBe('After Gm, where do you want to go?');
  expect(await text(page, 'where-says')).toBe('Press one to hear it.');
  await expect(page.locator('.column h3')).toHaveText(['Come home', 'Keep moving', 'Build tension', 'Surprise']);
  expect(await cards(page)).toEqual(['F Dm C', 'B♭ Am', 'C7 A7 G7', 'Cm B♭m D♭']);
  await expect(page.locator('#play-it')).toBeHidden();
  await card(page, 'F').click();
  await expectSong(page, 'C Gm [F] +');
  await expectNotes(page, F, true);
  expect((await cards(page))[0]).toBe('[F] Dm C');
  expect(await text(page, 'home')).toBe('Home could be F, Dm or C');
  expect(await text(page, 'where-says')).toBe('Press another to swap F, or + to go on.');
  expect(await text(page, 'ways-title')).toBe('Ways to play F');
  await expect(page).toHaveURL(/#chords=C-maj\.G-m\.F-maj$/);
  // another one takes its place, and one Undo brings it back, however often it was pressed
  for (let i = 0; i < 3; i++) await card(page, 'Dm').click();
  await expectSong(page, 'C Gm [Dm] +');
  await button(page, 'Undo').click();
  await expectSong(page, 'C Gm [F] +');
  await button(page, 'Undo').click();
  await expectSong(page, 'C Gm [?]');
});

test('any chord over any bass is one press each, and has its voicings and inversions', async ({ page }) => {
  await listen(page);
  await open(page, '#chords=C-maj.G-m');
  await page.locator('.next').click();
  await expect(page.locator('#basses button:disabled')).toHaveCount(12); // no chord, no bass
  await root(page, 9).click();
  await kind(page, '7').click();
  await expectSong(page, 'C Gm [A7] +');
  expect([await chosen(page, 'roots'), await chosen(page, 'kinds'), await chosen(page, 'basses')]).toEqual(['A', 'A7', 'A']);
  await expectNotes(page, shape('575655'), true); // next to the Gm
  await expect(page.locator('.ways h3')).toHaveText(['A7 root position', 'A7/C♯ 1st inversion, C♯ at the bottom', 'A7/E 2nd inversion, E at the bottom', 'A7/G 3rd inversion, G at the bottom']);
  await page.locator('.ways > div').nth(1).locator('.way').first().click();
  await expectSong(page, 'C Gm [A7/C♯] +');
  expect([await chosen(page, 'kinds'), await chosen(page, 'basses')]).toEqual(['A7', 'C♯']);
  await expect(page.locator('.way[aria-pressed="true"]')).toHaveCount(1);
  await bass(page, 2).click();
  await expectSong(page, 'C Gm [A7/D] +');
  expect(await text(page, 'ways-title')).toBe('Ways to play A7/D');
  await expect(page.locator('.ways h3').last()).toHaveText('A7/D D at the bottom');
  await expect(page).toHaveURL(/#chords=C-maj\.G-m\.A-7-D$/);
  // another root alone leaves the chord as it is
  await root(page, 2).click();
  await expectSong(page, 'C Gm [A7/D] +');
  expect([await chosen(page, 'roots'), await chosen(page, 'kinds')]).toEqual(['D', '']);
  await page.reload();
  await inside(page).waitFor();
  await expectSong(page, 'C Gm [A7/D] +');
});

test('a chord in the song can be swapped, and others can go before it or away', async ({ page, isMobile }) => {
  await open(page, '#chords=C-maj.G-m.F-maj');
  await page.locator('[data-id="chord-1"]').click();
  await expectSong(page, 'C [Gm] F +');
  expect([await text(page, 'where-title'), await text(page, 'where-says')]).toEqual(['Between C and F, where do you want to go?', 'Press another to swap Gm.']);
  expect((await cards(page)).join(' ')).toContain('[Gm]');
  await card(page, 'Dm').click();
  await expectSong(page, 'C [Dm] F +');
  expect((await cards(page)).join(' ')).toContain('Gm'); // the one that was there stays on show
  // one more in between. Without a mouse, the + is next to the open chord only
  if (isMobile) await page.locator('[data-id="chord-2"]').click();
  else await page.locator('[data-id="chord-2"]').hover();
  await page.locator('[data-id="gap-2"]').click();
  await expectSong(page, 'C Dm [?] F +');
  await page.locator('[data-id="chord-0"]').click();
  await expectSong(page, '[C] Dm F +'); // left empty, it goes away
  expect(await text(page, 'where-title')).toBe('Before Dm, where do you want to start?');
  await expect(page.locator('.column h3')).toHaveText(['At home', 'On the move', 'With tension', 'With a surprise']);
  await page.locator('[data-id="chord-1"]').click();
  await button(page, 'Remove D minor').click();
  await expectSong(page, 'C [F] +');
  const few = (await cards(page)).join(' ').split(' ').length;
  await page.locator('#more').click();
  await expect(page.locator('#more')).toHaveText('Fewer options');
  expect((await cards(page)).join(' ').split(' ').length).toBeGreaterThan(few);
  await button(page, 'Start over').click();
  await expectSong(page, '[?]');
  expect([await text(page, 'any-title'), await text(page, 'any-says'), await text(page, 'tune-title'), await text(page, 'home')]).toEqual(['Which chord do you start with?', 'Choose a root, then press a chord.', 'Or start from a tune', '']);
  await expect(page.locator('#options > :first-child')).toHaveId('any');
  for (const id of ['play', 'clear']) await expect(page.locator(`#${id}`)).toBeDisabled();
  await button(page, 'Undo').click();
  await expectSong(page, 'C [F] +');
});

test('a tune gets the chords that hold it, and only a press at the top takes a note out', async ({ page }) => {
  await listen(page);
  await open(page);
  await spot(page, 5, 8).click();
  await expectSong(page, '[?:C] +');
  await expectNotes(page, [72]);
  await spot(page, 5, 5).click();
  await expectNotes(page, [69]);
  expect(await text(page, 'where-title')).toBe('Which chord holds your C and A?');
  await expect(page.locator('.column h3')).toHaveText(['Bright', 'Dark', 'Tense', 'Soft']);
  expect((await cards(page)).slice(0, 2)).toEqual(['F C A', 'Am Cm F♯m']);
  await card(page, 'F').click();
  await expectSong(page, '[F:C A] +');
  await expectNotes(page, F, true); // without the tune
  // on the neck a note that is there just sounds again
  for (let i = 0; i < 3; i++) await spot(page, 5, 5).click();
  await expectNotes(page, [69, 69, 69]);
  await expectSong(page, '[F:C A] +');
  await button(page, 'Take A away').click();
  await expectSong(page, '[F:C] +');
  await page.locator('.next').click();
  await spot(page, 5, 10).click();
  expect([await text(page, 'where-says'), await text(page, 'tune-says')]).toEqual(['Chords that hold your D come first. Press one to hear it.', 'To take one out, press it at the top.']);
  for (const fret of [0, 1, 3, 5, 6, 8, 12]) await spot(page, 4, fret).click();
  await expect(page.locator('.is-open .note')).toHaveCount(8);
  await spot(page, 0, 0).click();
  await expect(page.locator('#tune-says')).toHaveText('Eight is the most for one chord.');
  await expect(page.locator('.is-open .note')).toHaveCount(8);
});

test('the fretboard folds away, and its button stays where it was', async ({ page }) => {
  const { uid } = await open(page, '#chords=C-maj.G-m');
  const off = page.locator('#neck-off');
  const at = () => off.evaluate((b) => Math.round(b.getBoundingClientRect().top + scrollY));
  const before = await at();
  await expect(off).toHaveText('Hide fretboard');
  await off.click();
  await expect(off).toHaveText('Show fretboard');
  for (const id of ['neck', 'tune-title']) await expect(page.locator(`#${id}`)).toBeHidden();
  expect(await at()).toBe(before);
  expect(await page.locator('#tune').evaluate((t) => t.clientHeight)).toBeLessThan(62);
  await expect.poll(() => onlineChoices(uid).then((c) => JSON.stringify(c))).toContain('harmonizer');
  await page.reload();
  await inside(page).waitFor();
  await expect(off).toHaveText('Show fretboard');
  await off.click();
  await expect(page.locator('#neck')).toBeVisible();
  expect(await at()).toBe(before);
});

test('Play plays the song from its start, and stops', async ({ page }) => {
  await listen(page);
  await open(page, '#chords=C-maj.G-m');
  const lit = page.locator('.is-playing .chord b > [aria-hidden]');
  await button(page, 'Play').click();
  await expect(button(page, 'Stop')).toBeVisible();
  await expect(lit).toHaveText('C');
  await expectNotes(page, C, true);
  await expect(lit).toHaveText('Gm');
  await expectNotes(page, GM, true);
  await expect(button(page, 'Play')).toBeVisible();
  await expect(lit).toHaveCount(0);
  await button(page, 'Play').click();
  await expect(lit).toHaveText('C');
  await button(page, 'Stop').click();
  await expect(lit).toHaveCount(0);
  await expect(button(page, 'Play')).toBeVisible();
});

test('opens what an address asks for, and the song of last time waits behind Undo', async ({ page }) => {
  await open(page, '#key=D-major');
  await expectSong(page, 'D [?]');
  expect(await text(page, 'home')).toBe('Home sounds like D');
  await expect(button(page, 'Undo')).toBeDisabled();
  await card(page, 'G').click();
  await expectSong(page, 'D [G] +');
  await page.evaluate(() => (location.hash = '#chords=A-m.E-7'));
  await expectSong(page, 'Am [E7] +');
  await button(page, 'Undo').click();
  await expectSong(page, 'D [G] +');
  await expect(page).toHaveURL(/#chords=D-maj\.G-maj$/);
  // nonsense changes nothing
  await page.evaluate(() => (location.hash = '#chords=H-maj'));
  await expect(page).toHaveURL(/#chords=D-maj\.G-maj$/);
  await expectSong(page, 'D [G] +');
});

test('a reload and the way back bring the tune along', async ({ page }) => {
  await open(page, '#chords=A-m.E-7');
  await page.locator('[data-id="chord-0"]').click();
  for (const fret of [4, 5]) await spot(page, 5, fret).click();
  await expectSong(page, '[Am:G♯ A] E7 +'); // not A♭, where home is Am
  await page.reload();
  await inside(page).waitFor();
  await expectSong(page, '[Am:G♯ A] E7 +');
  // also when another song was written since
  await page.goto('theory/circle-of-fifths/');
  await page.goto(`${PATH}#key=D-major`);
  await expectSong(page, 'D [?]');
  await card(page, 'G').click();
  await expectSong(page, 'D [G] +');
  await page.goBack();
  await page.goBack();
  await expectSong(page, '[Am:G♯ A] E7 +');
  await button(page, 'Undo').click();
  await expectSong(page, 'D [G] +');
});

test('Jam takes the chords to Jam Mode, as they are', async ({ page }) => {
  await open(page);
  const jam = page.getByRole('link', { name: 'Jam with a band', exact: true });
  await expect(jam).toBeDisabled(); // there is nothing to play yet
  await expect(jam).not.toHaveAttribute('href');
  await page.evaluate(() => (location.hash = '#chords=D-m7.G-7.C-maj7-E'));
  await expectSong(page, 'Dm7 G7 [Cmaj7/E] +');
  const [one, other] = await Promise.all([jam, page.locator('#play')].map((b) => b.boundingBox()));
  expect(one!.x, 'right of Play').toBeGreaterThan(other!.x + other!.width);
  expect(Math.abs(one!.y + one!.height / 2 - other!.y - other!.height / 2), 'on the same line').toBeLessThan(2);
  await jam.click();
  await expect(page).toHaveURL(/\/tools\/jam-mode\/$/);
  await expect(page.locator('#chart .cell b')).toHaveText(['Dm7', 'G7', 'Cmaj7/E']);
  await expect(page.locator('#save'), 'they are not saved yet').toHaveText('Save');
  await page.goBack();
  await expectSong(page, 'Dm7 G7 [Cmaj7/E] +');
});

test('works from the keyboard, and the focus stays where it can go on', async ({ page, isMobile }) => {
  test.skip(isMobile);
  await open(page, '#chords=C-maj.G-m');
  const at = () => page.evaluate(() => document.activeElement?.closest<HTMLElement>('[data-id]')?.dataset.id);
  await page.locator('.next').focus();
  await page.keyboard.press('Enter');
  await expectSong(page, 'C Gm [?]');
  expect(await at()).toBe('chord-2'); // the + is gone until there is a chord
  await card(page, 'B♭').focus();
  await page.keyboard.press('Enter');
  await expectSong(page, 'C Gm [B♭] +');
  expect(await at()).toBe('card-1-0');
  await expect(page.locator('#said')).toHaveText('B flat major, chord 3');
  await page.locator('[data-id="off"]').focus();
  await page.keyboard.press('Enter');
  await expectSong(page, 'C Gm [?]');
  expect(await at()).toBe('chord-2');
  await page.locator('#undo').focus();
  await page.keyboard.press('Enter');
  await expectSong(page, 'C Gm [B♭] +');
  expect(await at()).toBe('undo');
});

test('what is pressed stays under the pointer, ten times in a row', async ({ page, isMobile }) => {
  await open(page, '#chords=C-maj.G-m.F-maj');
  await page.locator('.next').click();
  for (const fret of [5, 8]) await spot(page, 5, fret).click();
  await card(page, 'B♭').click();
  const at = () => page.evaluate(() => [...document.querySelectorAll('.card, .keys button, #more, #neck-off, #play, #undo, #clear, .nk-press, .chord')].map((e) => {
    const { x, y, width, height } = e.getBoundingClientRect();
    return [x, y + scrollY, width, height];
  }));
  const all = await page.locator('.card').count();
  for (const width of isMobile ? [320, 360, 412] : [768, 1024, 1170]) {
    await resize(page, width);
    const before = await at();
    const expectStill = async (what: string) => {
      const now = await at();
      expect(now.length, what).toBe(before.length);
      expect(now.filter((box, i) => box.some((n, k) => Math.abs(n - before[i][k]) > 0.5)), `${what} at ${width}`).toEqual([]);
    };
    for (let i = 0; i < 6; i++) {
      await page.locator('.card').nth((i * 3 + 1) % all).click();
      await expectStill(`card ${i}`);
    }
    for (const id of ['m7', 'maj7s11', '7s5s9', 'dim7']) {
      await kind(page, id).click();
      await expectStill(id);
    }
  }
});

for (const colorScheme of ['light', 'dark'] as const)
  test(`is accessible and fits in ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await open(page);
    const check = async (what: string) => {
      await expect.poll(() => page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length)).toBe(0);
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
      expect(violations.map((v) => `${what}: ${v.id}: ${v.nodes.slice(0, 3).map((n) => n.html.slice(0, 160)).join(' | ')}`)).toEqual([]);
    };
    await check('empty');
    await page.evaluate(() => (location.hash = '#chords=C-maj.Cs-m7b5.Gs-maj7s11-B.Bb-7s5s9'));
    await expect(page.locator('.chord')).toHaveCount(4);
    for (const fret of [5, 6, 8]) await spot(page, 5, fret).click();
    await expect(page.locator('.is-open .note')).toHaveCount(3);
    await check('a song');
    const fits = async (width: number, height?: number) => {
      await resize(page, width, height);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `at ${width}`).toBeLessThanOrEqual(0);
      // every name and every sentence stays inside what can be pressed
      expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.chord b, .card b, .says, .dots, .keys > *, .way, .note')].flatMap((el) => {
        const [one, box] = [el, el.closest('.place, .card, .row')!].map((e) => e.getBoundingClientRect());
        return one.width && (one.left < box.left - 1 || one.right > box.right + 1 || one.top < box.top - 1 || one.bottom > box.bottom + 1 || (el.matches('.keys > *') && el.scrollWidth > el.clientWidth)) ? [`${el.className} ${el.textContent}`] : [];
      })), `at ${width}`).toEqual([]);
    };
    for (const [width, height] of [[320, 256], [320, 640], [480, 500], [667, 375], [820, 1180], [1024, 768], [1170, 800], [1440, 900], [2560, 1300]]) await fits(width, height);
    for (const fret of [1, 3, 5, 6, 8]) await spot(page, 4, fret).click();
    await expect(page.locator('.is-open .note')).toHaveCount(8);
    for (const width of [320, 360, 412, 768, 1081, 1100, 1170, 1280]) await fits(width);
  });
