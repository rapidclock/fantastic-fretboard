import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { inside, onlineChoices, openLocked } from './pretend';
import { expectNotes, expectStarted, listen } from './sounds';

const PATH = 'theory/chord-progressions/';
const open = (page: Page, hash: string) => openLocked(page, PATH + hash);
const openView = (page: Page, id: string) => open(page, `#voice-leading=${id}`);
const view = (page: Page) => page.locator('#voice-leading');
const list = (page: Page) => page.locator('#progressions');
const tile = (page: Page) => page.getByRole('button', { name: 'Voice leading', exact: true });
const leave = (page: Page) => page.getByRole('button', { name: 'Chord Progressions', exact: true });
const button = (page: Page, name: string) => view(page).getByRole('button', { name, exact: true });
const heads = (page: Page) => view(page).locator('.heads .cell');
const names = (page: Page) => heads(page).locator('span > b');
const toggle = (page: Page) => page.getByRole('switch', { name: 'Voice leading' });
const key = (page: Page) => view(page).getByRole('combobox', { name: 'Key' });
const count = (page: Page, strings: 3 | 4) => view(page).getByRole('radio', { name: String(strings), exact: true });
const place = (page: Page, name: string) => view(page).getByRole('radio', { name, exact: true });
const slider = (page: Page) => page.getByRole('slider', { name: 'Which strings' });
const choose = (radio: Locator) => radio.click({ force: true }); // it lies under its label
/** Goes to another progression while the view is open. */
async function show(page: Page, id: string): Promise<void> {
  const title = page.getByRole('heading', { level: 1 });
  const before = await title.textContent();
  const isOther = await page.evaluate((to) => {
    const hash = `#voice-leading=${to}`;
    return location.hash !== hash && !!(location.hash = hash);
  }, id);
  if (isOther) await expect(title).not.toHaveText(before!);
}
/** The notes of the chord on the neck, from the lowest string up. */
const onNeck = (page: Page) =>
  page.locator('#vl-neck .vl-note:not(.nk-ghost, .nk-ghost-root, .spare)').evaluateAll((all) =>
    all.map((note) => ({ name: note.textContent, y: Number(/ ([\d.]+)\)/.exec(note.getAttribute('transform')!)![1]) })).sort((a, b) => b.y - a.y).map(({ name }) => name).join(' '));
/** What a screen reader hears about a chord. */
const words = (page: Page, column: number) => heads(page).nth(column).locator('.sr-only');
/** Hears no new note for longer than the loop waits between two strums at 200 beats a minute. */
async function expectSilence(page: Page): Promise<void> {
  const count = () => page.evaluate(() => (window as unknown as { heard: number[] }).heard.length);
  const before = await count();
  await page.waitForTimeout(900);
  expect(await count()).toBe(before);
}
/** Where the letter of a string is. */
async function letter(page: Page, string: number): Promise<[x: number, y: number]> {
  const it = view(page).locator('.six b').nth(string);
  await it.scrollIntoViewIfNeeded();
  const { x, y, width, height } = (await it.boundingBox())!;
  return [x + width / 2, y + height / 2];
}
/** A page glides on after a swipe, and the next touch would only stop it. */
const standsStill = (page: Page) => page.evaluate(() => new Promise<void>((done) => {
  let [last, times] = [-1, 0];
  const look = () => {
    times = scrollY === last ? times + 1 : 0;
    last = scrollY;
    if (times > 5) done();
    else requestAnimationFrame(look);
  };
  look();
}));
/** For something that plays: three times what it takes, because a slow machine can miss a turn. */
const IN_TIME = { timeout: 15_000 };

test.use({ contextOptions: { reducedMotion: 'reduce' } });
let problems: string[];
test.beforeEach(({ page }) => {
  problems = [];
  page.on('pageerror', (e) => problems.push(String(e)));
});
test.afterEach(() => expect(problems).toEqual([]));

test('opens from a tile after the shapes, and leads back to the same place', async ({ page }) => {
  await open(page, '#I-vi-IV-V');
  await page.locator('.keys').getByRole('radio', { name: 'C', exact: true }).click({ force: true });
  await expect(list(page).locator('.shapes > li')).toHaveCount(5); // four chords and the tile
  await expect(list(page).locator('.shapes > li').last()).toContainText('Voice leading');
  // only a part of it is in sight
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: size.width, height: 480 });
  await tile(page).evaluate((el) => {
    el.scrollIntoView({ block: 'end' });
    const pane = document.querySelector('.detail')!;
    (pane.scrollTop ? pane : document.scrollingElement!).scrollTop -= el.getBoundingClientRect().height / 2;
  });
  const at = () => page.evaluate(() => [scrollY, document.querySelector('.detail')!.scrollTop]);
  const before = await at();
  expect(Math.max(...before)).toBeGreaterThan(0);
  const { x, y } = (await tile(page).boundingBox())!;

  await page.mouse.click(x + 20, y + 10);
  await expect(page).toHaveURL(/#voice-leading=I-vi-IV-V$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Voice leading: Fifties progression');
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(list(page)).toBeHidden();
  await expect(names(page)).toHaveText(['C', 'Am', 'F', 'G', 'C']);
  expect(await page.evaluate(() => scrollY)).toBe(0);

  await leave(page).click();
  await expect(view(page)).toBeHidden();
  await expect(page).toHaveURL(/#I-vi-IV-V$/);
  await expect(tile(page)).toBeFocused();
  expect(await at()).toEqual(before);

  await page.goForward();
  await expect(heads(page).first()).toBeVisible();
  await page.goBack();
  await expect(tile(page)).toBeFocused();
  expect(await at()).toEqual(before);
  await page.setViewportSize(size);

  // also after the page was loaded anew
  await tile(page).click();
  await page.reload();
  await inside(page).waitFor();
  await expect(names(page)).toHaveText(['C', 'Am', 'F', 'G', 'C']);
  await leave(page).click();
  await expect(tile(page)).toBeFocused();
  await expect(tile(page)).toBeInViewport({ ratio: 1 });
  await expect(page).toHaveURL(/#I-vi-IV-V$/);

  // two quick presses of Escape go back once
  await tile(page).click();
  await expect(heads(page).first()).toBeVisible();
  await page.evaluate(() => {
    for (let i = 0; i < 2; i++) dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  });
  await expect(tile(page)).toBeFocused();
  await expect(page).toHaveURL(/#I-vi-IV-V$/);
  await expect(list(page)).toBeVisible();
});

test('has an address of its own', async ({ page }) => {
  await openView(page, '12-bar');
  await expect(names(page)).toHaveText(['C7', 'F7', 'C7', 'G7', 'F7', 'C7']);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Voice leading: 12-bar blues/);
  await leave(page).click();
  await expect(page).toHaveURL(/#12-bar$/);
  await expect(tile(page)).toBeFocused();
  await expect(tile(page)).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.detail h2')).toHaveText(/^12-bar blues/);
  await page.goBack();
  await expect(names(page)).toHaveText(['C7', 'F7', 'C7', 'G7', 'F7', 'C7']);

  // a link to a part of the page changes nothing, and one to another progression shows that one
  await page.evaluate(() => (location.hash = '#main'));
  await expect(heads(page)).toHaveCount(6);
  await page.evaluate(() => (location.hash = '#voice-leading=I-IV'));
  await expect(names(page)).toHaveText(['C', 'F', 'C']);
  await page.evaluate(() => (location.hash = '#I-IV-V'));
  await expect(list(page).locator('.big .cell > b')).toHaveText(['I', 'IV', 'V']);
  await expect(view(page)).toBeHidden();
});

test('an address that names no progression shows the page', async ({ page }) => {
  await open(page, '#voice-leading=nothing');
  await expect(page.locator('.list li').first()).toBeVisible();
  await expect(view(page)).toBeHidden();
});

test('says which notes stay and which move, and draws them', async ({ page }) => {
  await openView(page, 'I-vi-IV-V');
  await expect(words(page, 0)).toHaveText('C major. G string, fret 5: C. B string, fret 5: E. High E string, fret 3: G. Then C stays, E stays, G moves up 2 to A');
  await expect(words(page, 1)).toHaveText('A minor. G string, fret 5: C. B string, fret 5: E. High E string, fret 5: A. Then C stays, E moves up 1 to F, A stays');
  await expect(words(page, 2)).toHaveText('F major. G string, fret 5: C. B string, fret 6: F. High E string, fret 5: A. Then C moves down 1 to B, F moves down 3 to D, A moves down 2 to G');
  await expect(words(page, 3)).toHaveText('G major. G string, fret 4: B. B string, fret 3: D. High E string, fret 3: G. Then B moves up 1 to C, D moves up 2 to E, G stays');
  await expect(words(page, 4)).toHaveText('C major. Back to the start');
  const links = (which: string) => view(page).locator(`.board .vl-link.${which}:not(.spare)`);
  await expect(links('stays')).toHaveCount(5);
  await expect(links('moves')).toHaveCount(7);
  await expect(view(page).locator('.board .nk-root:not(.spare, .gone)')).toHaveText(['C', 'A', 'F', 'G']);
  expect(await onNeck(page)).toBe('C E G');
  // where the fingers go next
  await expect(page.locator('#vl-neck .nk-ghost-root:not(.gone)')).toHaveText(['A']);
  await expect(page.locator('#vl-neck .nk-ghost:not(.gone)')).toHaveCount(0);
});

test('one chord sounds by itself, from its name or from its notes', async ({ page }) => {
  await listen(page);
  await openView(page, 'I-vi-IV-V');
  await heads(page).nth(2).click();
  await expect(heads(page).nth(2)).toHaveClass(/is-here is-on/);
  await expectNotes(page, [60, 65, 69], true);
  expect(await onNeck(page)).toBe('C F A');
  await expect(heads(page).nth(2)).not.toHaveClass(/is-on/); // it has faded
  await expect(view(page).locator('.heads [aria-current="true"]')).toHaveText(/^F major/);
  const board = (await view(page).locator('.board').boundingBox())!;
  await page.mouse.click(board.x + board.width * 0.3, board.y + board.height / 2);
  await expectNotes(page, [60, 64, 69], true);
  await expect(heads(page).nth(1)).toHaveClass(/is-here/);
  await heads(page).nth(4).click(); // the first chord again
  await expectNotes(page, [60, 64, 67], true);
});

for (const [voice, usual] of [['recordings', 0.7], ['generated notes', 0.45]] as const)
  test(`plays the loop from ${voice}, with the notes that move above those that stay`, async ({ page }) => {
    if (voice === 'generated notes') await page.route('**/audio/notes/*.mp3', (route) => route.abort());
    await page.addInitScript(() => {
      const gains = new WeakMap<AudioNode, GainNode>();
      const levels: number[] = [];
      Object.assign(window, { levels });
      const { connect } = AudioNode.prototype;
      AudioNode.prototype.connect = function (this: AudioNode, to: AudioNode & AudioParam, ...more: number[]) {
        if (to instanceof GainNode) gains.set(this, to);
        return connect.call(this, to, ...more);
      } as typeof connect;
      const { start } = AudioBufferSourceNode.prototype;
      AudioBufferSourceNode.prototype.start = function (...when) {
        if (this.buffer && this.buffer.length > 5000) levels.push(gains.get(this)!.gain.value);
        return start.apply(this, when);
      };
    });
    await listen(page);
    await openView(page, 'I-vi-IV-V');
    for (let column = 0; column < 4; column++) { // after that their clips are here
      await heads(page).nth(column).click();
      await expectStarted(page, 3 * (column + 1));
    }
    await page.evaluate(() => {
      const { heard, levels } = window as unknown as Record<'heard' | 'levels', number[]>;
      heard.length = levels.length = 0;
    });
    await view(page).getByRole('slider', { name: 'Tempo' }).fill('200');
    await button(page, 'Play').click();
    await expect(button(page, 'Stop')).toBeVisible();
    const sounds = () => page.evaluate((level) => {
      const { heard, levels } = window as unknown as Record<'heard' | 'levels', number[]>;
      return heard.map((note, i) => [note, Math.round((levels[i] / level) * 100) / 100]);
    }, usual);
    await expect.poll(async () => (await sounds()).length, IN_TIME).toBeGreaterThanOrEqual(27);
    await button(page, 'Stop').click();
    // twice each, and the second time nothing stands out
    expect((await sounds()).slice(0, 27)).toEqual([
      [60, 1], [64, 1], [67, 1], [60, 1], [64, 1], [67, 1],
      [60, 0.63], [64, 0.63], [69, 1.36], [60, 1], [64, 1], [69, 1],
      [60, 0.63], [65, 1.36], [69, 0.63], [60, 1], [65, 1], [69, 1],
      [59, 1], [62, 1], [67, 1], [59, 1], [62, 1], [67, 1],
      [60, 1.14], [64, 1.14], [67, 0.63],
    ]);
    await expect(view(page).locator('.is-on')).toHaveCount(0);

    // the chords of the page itself are as loud as they were
    await leave(page).click();
    const before = (await sounds()).length;
    await list(page).locator('.big .cell').first().click();
    await expect.poll(async () => (await sounds()).slice(before).map(([, level]) => level)).toEqual([1, 1, 1, 1, 1]);
  });

test('goes on in another key, on other strings and without voice leading while it plays', async ({ page }) => {
  await openView(page, 'I-vi-IV-V');
  await view(page).getByRole('slider', { name: 'Tempo' }).fill('200');
  await button(page, 'Play').click();
  const lit = view(page).locator('.heads .is-on span > b');
  await expect(lit).toHaveText('Am', IN_TIME);
  await key(page).selectOption('7');
  await expect(lit).toHaveText('C', IN_TIME);
  await choose(count(page, 4));
  await toggle(page).click({ force: true });
  await expect(lit).toHaveText('D', IN_TIME);
  await expect(lit).toHaveText('G', IN_TIME);
  await expect(button(page, 'Stop')).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(button(page, 'Play')).toBeVisible();
  await expect(lit).toHaveCount(0);
});

test('the sound stops on the way out', async ({ page }) => {
  await listen(page);
  await open(page, '#I-IV');
  await page.getByRole('slider', { name: 'Tempo' }).fill('200');
  await tile(page).click();
  await button(page, 'Play').click();
  await expect(heads(page).nth(1)).toHaveClass(/is-on/);
  await page.goBack();
  await expect(tile(page)).toBeVisible();
  await expectSilence(page);
  await page.goForward();
  await expect(button(page, 'Play')).toBeVisible();
  await expect(view(page).locator('.is-on')).toHaveCount(0);
});

test('the sound stops on the way to another progression, which waits for Play', async ({ page }) => {
  await listen(page);
  await openView(page, 'I-IV');
  await show(page, '12-bar-quick');
  await view(page).getByRole('slider', { name: 'Tempo' }).fill('200');
  await button(page, 'Play').click();
  await expect(heads(page).nth(3)).toHaveClass(/is-on/, IN_TIME); // the next one has only three
  await page.goBack();
  await expect(names(page)).toHaveText(['C', 'F', 'C']);
  await expectSilence(page);
  await expect(button(page, 'Play')).toBeVisible();
  await expect(view(page).locator('.is-on')).toHaveCount(0);
  await expect(heads(page).first()).toHaveClass(/is-here/);
  await button(page, 'Play').click();
  await expect(heads(page).nth(1)).toHaveClass(/is-on/);
});

test('a switch shows the same chords without voice leading', async ({ page }) => {
  await openView(page, 'I-vi-IV-V');
  await toggle(page).click({ force: true });
  await expect(toggle(page)).not.toBeChecked();
  // every root is on one string
  for (const [column, root] of ['High E string, fret 8: C', 'High E string, fret 5: A', 'High E string, fret 1: F', 'High E string, fret 3: G'].entries()) await expect(words(page, column)).toContainText(root);
  await expect(view(page).locator('.board .vl-link.stays:not(.spare)')).toHaveCount(0);
  await expect(place(page, 'Middle')).toBeDisabled();
  await toggle(page).click({ force: true });
  await expect(words(page, 1)).toHaveText(/High E string, fret 5: A/);
  await expect(place(page, 'Middle')).toBeEnabled();
});

test('the places on the neck work where there is nothing to compare', async ({ page }) => {
  await openView(page, 'vi-V-IV-V');
  await choose(count(page, 4));
  await toggle(page).click({ force: true });
  await expect(view(page).locator('.places input').first()).toBeDisabled();
  await choose(count(page, 3));
  await expect(toggle(page)).toBeHidden(); // on three strings the same shapes move the fingers no more
  const before = await words(page, 0).textContent();
  await choose(place(page, 'High'));
  await expect(place(page, 'High')).toBeChecked();
  await expect(words(page, 0)).not.toHaveText(before!);
  await choose(count(page, 4));
  await expect(toggle(page)).not.toBeChecked();
});

test('three or four strings, and which ones', async ({ page }) => {
  await openView(page, 'I-vi-IV-V');
  await expect(count(page, 3)).toBeChecked();
  await expect(slider(page)).toHaveAttribute('aria-valuetext', 'G, B and high E');
  await choose(count(page, 4));
  await expect(slider(page)).toHaveAttribute('aria-valuetext', 'D, G, B and high E');
  expect((await onNeck(page)).split(' ')).toHaveLength(4);
  await choose(count(page, 3));
  await expect(slider(page)).toHaveAttribute('aria-valuetext', 'G, B and high E');

  // the arrow keys
  await slider(page).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(slider(page)).toHaveAttribute('aria-valuetext', 'D, G and B');
  await expect(words(page, 0)).toHaveText(/^C major\. D string/);
  await page.keyboard.press('Home');
  await expect(slider(page)).toHaveAttribute('aria-valuetext', 'low E, A and D');

  // a press on a string, and a drag
  await page.mouse.click(...(await letter(page, 4)));
  await expect(slider(page)).toHaveAttribute('aria-valuetext', 'D, G and B');
  await page.mouse.move(...(await letter(page, 3)));
  await page.mouse.down();
  await page.mouse.move(...(await letter(page, 2)), { steps: 4 });
  await expect(slider(page)).toHaveAttribute('aria-valuetext', 'A, D and G');
  await page.mouse.move(...(await letter(page, 1)), { steps: 4 });
  await page.mouse.up();
  await expect(slider(page)).toHaveAttribute('aria-valuetext', 'low E, A and D');

  // the strings stay for the next progression
  await show(page, 'I-IV');
  await expect(names(page)).toHaveText(['C', 'F', 'C']);
  await expect(slider(page)).toHaveAttribute('aria-valuetext', 'low E, A and D');
});

test('takes the nearest strings where these chords cannot be held, and comes back to those that were picked', async ({ page }) => {
  await openView(page, 'descending-bass');
  await choose(count(page, 4));
  await page.mouse.click(...(await letter(page, 1)));
  await expect(slider(page)).toHaveAttribute('aria-valuetext', 'A, D, G and B');
  await key(page).selectOption('3'); // E flat
  await expect(slider(page)).toHaveAttribute('aria-valuetext', 'D, G, B and high E');
  await key(page).selectOption('0');
  await expect(slider(page)).toHaveAttribute('aria-valuetext', 'A, D, G and B');

  // in E it is G B E or A D G, and a press on D leads there
  await choose(count(page, 3));
  await key(page).selectOption('4');
  await page.mouse.click(...(await letter(page, 5)));
  await expect(slider(page)).toHaveAttribute('aria-valuetext', 'G, B and high E');
  await page.mouse.click(...(await letter(page, 2)));
  await expect(slider(page)).toHaveAttribute('aria-valuetext', 'A, D and G');

  // in F sharp not on low E, and Home goes as far as it can
  await key(page).selectOption('6');
  await slider(page).focus();
  await page.keyboard.press('End');
  await expect(slider(page)).toHaveAttribute('aria-valuetext', 'G, B and high E');
  await page.keyboard.press('Home');
  await expect(slider(page)).toHaveAttribute('aria-valuetext', 'A, D and G');
});

test('a finger picks the strings with a tap or sideways, and scrolls the page up and down', async ({ page, isMobile }) => {
  test.skip(!isMobile);
  await page.setViewportSize({ width: 393, height: 600 });
  await openView(page, 'I-vi-IV-V');
  const toStrings = () => slider(page).evaluate((el) => el.parentElement!.scrollIntoView({ block: 'center' }));
  await toStrings();
  const finger = await page.context().newCDPSession(page);
  const swipe = async ([x, y]: [number, number], ...to: [number, number][]) => {
    await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (const [toX, toY] of to) await finger.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: toX, y: toY }] });
    await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  /** Eight steps on a straight line. */
  const line = ([x, y]: [number, number], [toX, toY]: [number, number]) =>
    Array.from({ length: 8 }, (_, i): [number, number] => [x + ((toX - x) * (i + 1)) / 8, y + ((toY - y) * (i + 1)) / 8]);
  await page.touchscreen.tap(...(await letter(page, 0)));
  await expect(slider(page)).toHaveAttribute('aria-valuetext', 'low E, A and D');
  const drag = async (from: number, to: number) => swipe(await letter(page, from), ...line(await letter(page, from), await letter(page, to)));
  await drag(1, 2);
  await expect(slider(page)).toHaveAttribute('aria-valuetext', 'A, D and G');
  await drag(5, 4); // from beside the pill, which comes along
  await expect(slider(page)).toHaveAttribute('aria-valuetext', 'D, G and B');

  // up the page, also when that begins a little sideways, as with a thumb
  for (const [sideways, up] of [[1, 15], [5, 3], [12, 8]]) {
    await standsStill(page);
    await toStrings();
    const before = await page.evaluate(() => scrollY);
    const [x, y] = await letter(page, 0);
    await swipe([x, y], [x + sideways, y - up], ...line([x + sideways, y - up], [x + sideways + 2, y - 120]));
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(before + 40);
    await expect(slider(page)).toHaveAttribute('aria-valuetext', 'D, G and B');
  }
});

test('a mouse drags the strings at any angle', async ({ page }) => {
  await openView(page, 'I-vi-IV-V');
  const [x, y] = await letter(page, 4);
  const [toX] = await letter(page, 2);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(toX, y + 90, { steps: 8 });
  await expect(slider(page)).toHaveAttribute('aria-valuetext', 'A, D and G');
  await page.mouse.up();
});

test('fills the width after a turn of the device, on a second visit as well', async ({ page }) => {
  const upright = { width: 393, height: 852 };
  await page.setViewportSize(upright);
  await open(page, '#I-vi-IV-V');
  for (const visit of ['first', 'second']) {
    await tile(page).click();
    await expect(heads(page).first()).toBeVisible();
    await page.setViewportSize({ width: 852, height: 393 });
    await expect.poll(() => view(page).locator('.vl-box').evaluate((box) => box.clientWidth - box.querySelector<HTMLElement>('.heads')!.offsetWidth), visit).toBeLessThan(20);
    await leave(page).click();
    await page.setViewportSize(upright);
  }
});

test('opens on four strings where a chord has four notes', async ({ page }) => {
  await openView(page, 'I-VI7-II7-V7');
  await expect(count(page, 4)).toBeChecked();
  await expect(names(page)).toHaveText(['C', 'A7', 'D7', 'G7', 'C']);
  await heads(page).nth(1).click();
  const notes = async () => (await onNeck(page)).split(' ').sort();
  expect(await notes()).toEqual(['A', 'C♯', 'E', 'G']);
  await choose(count(page, 3)); // without the 5
  expect(await notes()).toEqual(['A', 'C♯', 'G']);
});

test('a chord with another bass note keeps it on the lowest string', async ({ page }) => {
  await openView(page, 'descending-bass');
  await expect(names(page)).toHaveText(['C', 'G/B', 'Am', 'C/G', 'F', 'G', 'C']);
  for (const [column, bass] of [[1, 'B'], [3, 'G']] as const) {
    await heads(page).nth(column).click();
    expect((await onNeck(page)).split(' ')[0]).toBe(bass);
  }
  // the highest three strings have too little neck for the best way in A, and the next three have enough
  await expect(slider(page)).toHaveAttribute('aria-valuetext', 'G, B and high E');
  await key(page).selectOption('9');
  await expect(slider(page)).toHaveAttribute('aria-valuetext', 'D, G and B');
});

test('shows a place on the neck for every choice', async ({ page }) => {
  await openView(page, 'I-vi-IV-V');
  await expect(place(page, 'Middle')).toBeChecked();
  const frets = async () => [...(await words(page, 0).textContent())!.matchAll(/fret (\d+)/g)].map(([, fret]) => Number(fret));
  const middle = Math.max(...(await frets()));
  await choose(place(page, 'High'));
  await expect(place(page, 'High')).toBeChecked();
  expect(Math.min(...(await frets()))).toBeGreaterThan(middle);
  await choose(place(page, 'Low'));
  expect(Math.max(...(await frets()))).toBeLessThan(middle);
  // in another key the hand stays near its fret
  await key(page).selectOption('2');
  expect(Math.max(...(await frets()))).toBeLessThanOrEqual(5);
});

test('has the key and the tempo of the page, and gives them back', async ({ page }) => {
  const { uid } = await open(page, '#i-bVII-bVI-V');
  await page.locator('.keys').getByRole('radio', { name: 'C sharp or D flat' }).click({ force: true });
  await page.getByRole('slider', { name: 'Tempo' }).fill('145');
  await tile(page).click();
  await expect(names(page)).toHaveText(['C♯m', 'B', 'A', 'G♯', 'C♯m']);
  await expect(key(page)).toHaveValue('1');
  await expect(view(page).getByText('145 bpm')).toBeVisible();

  await key(page).selectOption('4');
  await expect(names(page)).toHaveText(['Em', 'D', 'C', 'B', 'Em']);
  await view(page).getByRole('slider', { name: 'Tempo' }).fill('80');
  await expect.poll(() => onlineChoices(uid)).toMatchObject({ 'progressions.key': 4, 'progressions.tempo': 80 });
  await leave(page).click();
  await expect(list(page).locator('.big .cell > b')).toHaveText(['Em', 'D', 'C', 'B']);
  await expect(page.locator('.keys input:checked')).toHaveValue('4');
  await expect(list(page).getByText('80 bpm')).toBeVisible();
  await expect(tile(page)).toBeFocused();

  // a phone loads a page again that was away for long
  await tile(page).click();
  await key(page).selectOption('7');
  await page.reload();
  await inside(page).waitFor();
  await expect(names(page)).toHaveText(['Gm', 'F', 'E♭', 'D', 'Gm']);
  await leave(page).click();
  await expect(list(page).locator('.big .cell > b')).toHaveText(['Gm', 'F', 'E♭', 'D']);
  await expect(page.locator('.keys input:checked')).toHaveValue('7');
  await page.goForward(); // the button went back, also after a new key and a reload
  await expect(heads(page).first()).toBeVisible();
});

test('a step over several pages of the history shows the key of that one', async ({ page, isMobile }) => {
  test.skip(isMobile, 'the list is out of sight there');
  await open(page, '#I-vi-IV-V');
  await tile(page).click();
  await expect(names(page)).toHaveText(['C', 'Am', 'F', 'G', 'C']);
  await page.evaluate(() => { location.hash = '#I-IV'; });
  await page.getByRole('searchbox').fill('G Em C D');
  await page.locator('.list a[href="#I-vi-IV-V"]').click();
  await tile(page).click();
  await expect(names(page)).toHaveText(['G', 'Em', 'C', 'D', 'G']);
  await page.evaluate(() => history.go(-3));
  await expect(names(page)).toHaveText(['C', 'Am', 'F', 'G', 'C']);
  await expect(key(page)).toHaveValue('0');
});

test('without a key it is in C major or A minor, and the page stays without one', async ({ page }) => {
  await open(page, '#i-bVII-bVI-V');
  await expect(list(page).locator('.shapes > li')).toHaveCount(1); // the tile alone
  await tile(page).click();
  await expect(names(page)).toHaveText(['Am', 'G', 'F', 'E', 'Am']);
  await leave(page).click();
  await expect(page.locator('.keys input:checked')).toHaveValue('-1');
  await expect(list(page).locator('.big .cell > b')).toHaveText(['i', '♭VII', '♭VI', 'V']);
});

test('the list of keys opens in the look of the site, and Escape only closes that', async ({ page, isMobile }) => {
  await openView(page, 'I-vi-IV-V');
  const options = view(page).locator('option');
  await (isMobile ? key(page).tap() : key(page).click());
  await expect(options.last()).toBeVisible();
  const boxes = await options.evaluateAll((all) => all.map((el) => el.getBoundingClientRect()).map(({ left, top, width }) => ({ left, top, width })));
  expect(new Set(boxes.map(({ top }) => top)).size).toBe(3); // four in a row
  expect(new Set(boxes.map(({ left }) => left)).size).toBe(4);
  await page.keyboard.press('Escape');
  await expect(options.first()).toBeHidden();
  await expect(heads(page).first()).toBeVisible();
  await page.keyboard.press('Space'); // the box still has the focus
  await expect(options.nth(9)).toBeVisible();
  for (const [arrow, name] of [['ArrowRight', 'D♭'], ['ArrowDown', 'F'], ['ArrowLeft', 'E'], ['ArrowUp', 'C'], ['ArrowUp', 'C'], ['ArrowDown', 'E']] as const) {
    await page.keyboard.press(arrow);
    await expect(view(page).locator('option:focus')).toHaveText(new RegExp(`^${name} `));
  }
  await page.keyboard.press('Enter');
  await expect(names(page)).toHaveText(['E', 'C♯m', 'A', 'B', 'E']);
  await (isMobile ? key(page).tap() : key(page).click());
  await (isMobile ? options.nth(9).tap() : options.nth(9).click());
  await expect(names(page)).toHaveText(['A', 'F♯m', 'D', 'E', 'A']);
  await expect(options.first()).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(view(page)).toBeHidden();
});

test('the keyboard goes from line to line, and only the keyboard gets an outline', async ({ page, isMobile }) => {
  await openView(page, 'I-vi-IV-V');
  // a press on the strings, as the first thing that someone does here
  const at = await letter(page, 0);
  await (isMobile ? page.touchscreen.tap(...at) : page.mouse.click(...at));
  await expect(slider(page)).toBeFocused();
  const six = view(page).locator('.six');
  await expect(six).toHaveCSS('outline-style', 'none');
  await page.keyboard.press('ArrowRight');
  await expect(slider(page)).toHaveAttribute('aria-valuetext', 'A, D and G');
  await expect(six).toHaveCSS('outline-style', 'solid');

  await button(page, 'Play').focus();
  const order: string[] = [];
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    order.push(await page.evaluate(() => document.activeElement!.closest<HTMLElement>('[data-part]')!.dataset.part!));
  }
  expect(order).toEqual(isMobile ? ['on', 'count', 'six', 'key', 'places', 'tempo'] : ['on', 'tempo', 'key', 'count', 'six', 'places']);

  // zooming in and turning a phone make the page narrower
  await heads(page).nth(1).focus();
  await page.keyboard.press('Enter');
  await page.setViewportSize({ width: isMobile ? 380 : 900, height: 800 });
  await expect.poll(() => heads(page).nth(1).evaluate((el) => el.parentElement!.getBoundingClientRect().right <= innerWidth)).toBe(true);
  await expect(heads(page).nth(1)).toBeFocused();
  await expect(heads(page).nth(1)).toHaveClass(/is-here/);
  await expect(heads(page).nth(1)).toHaveCSS('z-index', '1'); // or the next chord would cover its outline
});

test('has room for larger text', async ({ page }) => {
  await openView(page, 'descending-bass');
  await key(page).selectOption('8'); // A flat, with the longest names
  for (const width of [360, 393, 1280])
    for (const size of ['125%', '150%', '200%']) {
      await page.setViewportSize({ width, height: 800 });
      await page.evaluate((to) => (document.documentElement.style.fontSize = to), size);
      const { over, low } = await view(page).evaluate((root) => ({
        over: document.documentElement.scrollWidth - innerWidth,
        low: [...root.querySelectorAll('.heads .cell')].filter((cell) => cell.scrollHeight > cell.clientHeight).length,
      }));
      expect({ over, low }, `${size} at ${width}`).toEqual({ over: 0, low: 0 });
    }
});

test('the notes glide to where they stand without motion', async ({ page }) => {
  const picture = () => view(page).evaluate((root) =>
    [...root.querySelectorAll('.vl-note:not(.spare), .board .vl-link:not(.spare) path')].map((el) => el.getAttribute('transform') ?? el.getAttribute('d')));
  const steps = [
    () => key(page).selectOption('0'), () => choose(count(page, 4)), () => heads(page).nth(1).click(), () => choose(place(page, 'High')),
    () => heads(page).nth(2).click(), () => choose(count(page, 3)), () => key(page).selectOption('7'), () => toggle(page).click({ force: true }),
  ];
  await openView(page, 'I-vi-IV-V');
  const still: (string | null)[][] = [];
  for (const step of steps) {
    await step();
    still.push(await picture());
  }
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.reload();
  await inside(page).waitFor();
  for (const [i, step] of steps.entries()) {
    await step();
    await expect.poll(picture, { message: `step ${i + 1}`, intervals: [100] }).toEqual(still[i]);
  }
});

test('nothing moves, whatever is chosen', async ({ page }) => {
  test.slow();
  const rects = () => view(page).locator('.vl-back, .vl-legend, .heads, .board, .btn.go, .toggle, .tempo, .neck, .pick, .pick select, .strings .modes, .six, .places')
    .evaluateAll((all) => all.map((el) => { const { x, y, width, height } = el.getBoundingClientRect(); return [x, y, width, height].join(' '); }));
  const set = (name: string, value: string) => view(page).locator(`input[name="${name}"][value="${value}"]`).evaluateAll((all) => (all[0] as HTMLInputElement | undefined)?.click());
  await openView(page, 'I-vi-IV-V');
  for (const id of ['I-vi-IV-V', 'I-VI7-II7-V7', 'descending-bass']) {
    await show(page, id);
    const before = await rects();
    for (let at = 0; at < 12; at++) {
      await key(page).selectOption(String(at));
      expect(await rects(), `${id} in key ${at}`).toEqual(before);
      for (const strings of ['3', '4']) {
        await set('vl-count', strings);
        for (const where of ['low', 'middle', 'high']) {
          await set('vl-place', where);
          expect(await rects(), `${id} in key ${at} on ${strings} strings, ${where}`).toEqual(before);
        }
        if (await toggle(page).isVisible()) {
          await toggle(page).evaluate((el) => (el as HTMLInputElement).click());
          expect(await rects(), `${id} in key ${at} on ${strings} strings, off`).toEqual(before);
          await toggle(page).evaluate((el) => (el as HTMLInputElement).click());
        }
      }
    }
  }
});

test('on a phone, a long loop scrolls along', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'a computer has room for all of it');
  await openView(page, 'I-V-vi-iii-IV-I-IV-V');
  const box = view(page).locator('.vl-box');
  await expect(heads(page)).toHaveCount(9);
  expect(await box.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeGreaterThan(50);
  await expect(heads(page).last()).not.toBeInViewport({ ratio: 1 });
  for (const column of [3, 5, 7]) {
    await heads(page).nth(column).tap();
    await expect(heads(page).nth(column + 1)).toBeInViewport({ ratio: 0.9 });
  }
  // a choice leaves it where it is
  await heads(page).first().evaluate((el) => (el as HTMLElement).click());
  await expect(heads(page).first()).toBeInViewport({ ratio: 1 });
  const end = await box.evaluate((el) => ((el.scrollLeft = 9999), el.scrollLeft));
  expect(end).toBeGreaterThan(50);
  for (const pick of [() => choose(count(page, 4)), () => choose(place(page, 'High')), () => toggle(page).click({ force: true }), () => key(page).selectOption('5')]) {
    await pick();
    expect(await box.evaluate((el) => el.scrollLeft)).toBe(end);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
});

for (const colorScheme of ['light', 'dark'] as const)
  test(`is accessible and fits in ${colorScheme}`, async ({ page }) => {
    test.slow();
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await openView(page, 'I-vi-IV-V');
    for (const [id, at] of [['I-vi-IV-V', '0'], ['descending-bass', '1'], ['I-V-vi-iii-IV-I-IV-V', '6'], ['I-VI7-II7-V7', '3'], ['12-bar', '8']]) {
      await show(page, id);
      await key(page).selectOption(at);
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.html.slice(0, 160)).join(' | ')}`), id).toEqual([]);
      const size = page.viewportSize()!;
      for (const width of [320, 359, 360, 390, 571, 572, 667, 817, 818, 1000, 1280, 2560]) {
        await page.setViewportSize({ width, height: 800 });
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${id} at ${width}`).toBeLessThanOrEqual(0);
        // nothing sticks out of its cell, and nothing touches what is beside it
        const out = await view(page).evaluate((root) => {
          const wide = [...root.querySelectorAll('.cell b, .cell i, .modes span, .six b')].filter((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline' || el.getBoundingClientRect().width > el.closest('.cell, label, .six')!.getBoundingClientRect().width + 1);
          const row = [...root.querySelectorAll('.vl-row > *, .strings > :is(fieldset, .six)')].filter((el) => getComputedStyle(el).visibility !== 'hidden').map((el) => ({ el, box: el.getBoundingClientRect() }));
          const close = row.flatMap((a, i) => row.slice(i + 1).filter((b) => !a.el.contains(b.el) && a.box.right > b.box.left - 4 && b.box.right > a.box.left - 4 && a.box.bottom > b.box.top + 1 && b.box.bottom > a.box.top + 1).map((b) => `${a.el.className} and ${b.el.className}`));
          return [...wide.map((el) => el.textContent), ...close];
        });
        expect(out, `${id} at ${width}`).toEqual([]);
      }
      await page.setViewportSize(size);
    }
  });
