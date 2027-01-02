import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { openTrainer, practiceFrom, saved, setOnlineProgress } from './pretend';

const TODAY = '2027-01-04';
const OPEN: Record<string, number> = { 'low E': 4, A: 9, D: 2, G: 7, B: 11, 'high E': 4 };
const PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** Done for today, and back on this day. */
const spot = (due = '2027-01-20', level = 3) => ({ lv: level, n: 9, k: 8, rt: 2000, born: '2026-12-20', d: '2027-01-03', need: 0, miss: 0, due, u: 1 });
const metToday = { ...spot('2027-01-05', 1), born: TODAY, d: TODAY };
const shape = (due = '2027-01-20', level = 3) => [level, 9, 8, 2000, '2026-12-20', '2027-01-03', 0, 0, due, 1];
/** All naturals of these strings. */
const naturals = (...strings: number[]) => strings.flatMap((s) => Array.from({ length: 12 }, (_, f) => f).filter((f) => Object.values(PC).includes((Object.values(OPEN)[s] + f) % 12)).map((f) => `${s}-${f}`));
const SHAPES = ['7/1', '12/2', '5/1', '4/1', '3/1', '10/2', '3/0', '4/0', '7/1b', '3/1b'];
const progress = (ids = naturals(0, 1, 2), { mode = 'find', hand = 'r', snd = 'off', per = 4, more = {} } = {}) => ({
  v: 1, rs: 0, it: { ...Object.fromEntries(ids.map((id) => [id, spot()])), ...more }, set: { per, snd, hand, mode, u: 1 }, x: null,
  iv: { rs: 0, it: Object.fromEntries(SHAPES.map((id) => [id, shape()])), set: { per: 2, mode: 'name', u: 1 }, x: null },
});

const ask = (page: Page) => page.locator('#ask');
const sub = (page: Page) => page.locator('#sub');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const choose = (page: Page, name: string) => page.getByRole('radio', { name, exact: true }).check({ force: true });
const box = (page: Page, name: string) => page.getByRole('checkbox', { name, exact: true });
const onMap = (page: Page, at: string) => page.locator(`#map .nk-press[data-s="${at[0]}"][data-f="${at.slice(2)}"]`);
/** What is picked on the neck, without the 12th fret. */
const picked = (page: Page, svg = '#map') => page.locator(`${svg} .nk-hit`).evaluateAll((all) => all.map((m) => (m as SVGElement).dataset.at!).filter((at) => !at.endsWith('-12')).sort());
async function open(page: Page, state: object = progress()) {
  const { uid } = await openTrainer(page);
  await practiceFrom(page, uid, state);
  return uid;
}
/** The spot that "Find C on the A string" asks for, and answers it. */
async function find(page: Page, isRight: (id: string) => boolean = () => true): Promise<string> {
  const [, note, string] = /^Find (.+) on the (.+) string$/.exec((await ask(page).textContent())!)!;
  const fret = (PC[note] - OPEN[string] + 12) % 12;
  const id = `${Object.keys(OPEN).indexOf(string)}-${fret}`;
  const right = isRight(id);
  await page.locator(`#board .nk-press[data-f="${right ? fret : (fret + 1) % 12}"]`).click();
  await page.clock.runFor(2000);
  if (!right) await button(page, 'Next').click();
  await page.clock.runFor(600);
  return id;
}

test.beforeEach(async ({ page }) => void (await page.clock.install({ time: new Date(`${TODAY}T10:00:00`) })));

test('opens with Learn, which has one button for the day', async ({ page }) => {
  await open(page, progress(naturals(0, 1), { more: { '2-0': spot(TODAY), '2-2': spot(TODAY) } }));
  await expect(page.getByRole('radio', { name: 'Learn', exact: true })).toBeChecked();
  await expect(ask(page)).toHaveText('Ready for today?');
  await expect(sub(page)).toHaveText('2 spots to bring back and 4 new.');
  await expect(page.locator('#actions button')).toHaveText(['Start']);
  await expect(page.getByRole('heading', { name: 'Your neck so far' })).toBeVisible();
  await button(page, 'Start').click();
  await expect(page.locator('#ways')).toBeHidden(); // it is for between rounds
  await button(page, 'Stop').click();
  await expect(ask(page)).toHaveText('Stopped for now');
  await expect(page.locator('#actions button')).toHaveText(['Continue']);
  await expect(page.locator('#ways')).toBeVisible();
});

test('asks only what was picked, and says what was missed', async ({ page }) => {
  await open(page);
  await choose(page, 'Practice');
  await expect(ask(page)).toHaveText('Practice 21 spots');
  await expect(sub(page)).toHaveText('All you’ve learned so far, nothing new.');
  await button(page, 'None').click();
  await box(page, 'A string').check({ force: true });
  await onMap(page, '0-3').click();
  await expect(ask(page)).toHaveText('Practice 8 spots');
  await expect(sub(page)).toHaveText('Only what you picked comes up.');
  await button(page, 'Start').click();
  await expect(page.locator('#left')).toHaveText('Question 1 of 10');
  const asked = [];
  for (let i = 0; i < 10; i++) asked.push(await find(page, (id) => id !== '1-3'));
  const times = asked.filter((id) => id === '1-3').length;
  expect(new Set(asked)).toEqual(new Set([...naturals(1), '0-3'])); // all of them, where they fit
  await expect(ask(page)).toHaveText(`${10 - times} of 10 right`);
  await expect(sub(page)).toHaveText('Missed: C on the A string. It comes back in Learn tomorrow.');
  // it waits for tomorrow, and the rest stays as it was
  const { it } = await saved(page);
  expect(it['1-3']).toMatchObject({ lv: 3, need: 1, miss: 1, late: 1, d: TODAY });
  expect(it['1-5']).toMatchObject({ lv: 3, need: 0, miss: 0, due: '2027-01-20' });
  expect(Object.keys(it)).toHaveLength(21);

  // what was picked stays picked
  await expect(page.locator('#actions button')).toHaveText(['Go again']);
  expect(await picked(page)).toEqual([...naturals(1), '0-3'].sort());
  await choose(page, 'Learn');
  await expect(sub(page)).toHaveText('4 new.'); // the day is as far as it was
  await onMap(page, '1-3').click();
  await expect(page.locator('#map-say')).toHaveText(/ It comes back on .*5.*\.$/);
  await page.clock.setFixedTime(new Date('2027-01-05T10:00:00'));
  await page.reload();
  await expect(sub(page)).toHaveText('1 spot to bring back and 4 new.');
});

test('a right answer in Practice counts for what was due today', async ({ page }) => {
  await open(page, progress(naturals(0), { more: { '1-3': spot(TODAY), '1-5': spot(TODAY) } }));
  await expect(sub(page)).toHaveText('2 spots to bring back and 4 new.');
  await choose(page, 'Practice');
  await button(page, 'None').click();
  await onMap(page, '1-3').click();
  await button(page, 'Start').click();
  await find(page);
  await button(page, 'Stop').click();
  await expect(ask(page)).toHaveText('1 of 1 right');
  await expect(sub(page)).toHaveText('Nothing missed.');
  await page.clock.runFor(600);
  await choose(page, 'Learn');
  await expect(sub(page)).toHaveText('1 spot to bring back and 4 new.');
});

test('a box takes a whole string, and shows when only a part of it is picked', async ({ page }) => {
  await open(page);
  await choose(page, 'Practice');
  const state = (name: string) => box(page, name).evaluate((e: HTMLInputElement) => (e.disabled ? 'later' : e.indeterminate ? 'some' : e.checked ? 'all' : 'none'));
  const states = () => Promise.all(['Low E', 'A', 'D', 'G', 'B', 'High E'].map((name) => state(`${name} string`)));
  expect(await states()).toEqual(['all', 'all', 'all', 'later', 'later', 'later']);
  await onMap(page, '1-12').click(); // the open string again
  expect(await states()).toEqual(['all', 'some', 'all', 'later', 'later', 'later']);
  expect(await picked(page)).not.toContain('1-0');
  await box(page, 'A string').click({ force: true });
  expect(await states()).toEqual(['all', 'all', 'all', 'later', 'later', 'later']);
  await box(page, 'A string').click({ force: true });
  expect(await picked(page)).toEqual(naturals(0, 2).sort());
  await button(page, 'None').click();
  await expect(ask(page)).toHaveText('Pick at least one spot');
  await expect(button(page, 'Start')).toBeDisabled();
  // one that isn't learned yet can't be picked, and says why
  await onMap(page, '3-5').click();
  await expect(page.locator('#pick-say')).toHaveText('C on the G string comes later, in Learn.');
  await expect(ask(page)).toHaveText('Pick at least one spot');
  await button(page, 'All').click();
  await expect(ask(page)).toHaveText('Practice 21 spots');
  await expect(page.locator('#pick-say')).toHaveText('Press a box for a whole string, or pick single spots. The dashed ones come in Learn.', { useInnerText: true });
});

test('with everything learned, nothing is said about dashed ones', async ({ page }) => {
  await open(page, progress(Array.from({ length: 72 }, (_, i) => `${Math.floor(i / 12)}-${i % 12}`)));
  await expect(ask(page)).toHaveText('Done for today');
  await expect(page.locator('#actions button')).toHaveText(['Practice']);
  await button(page, 'Practice').click();
  await expect(ask(page)).toHaveText('Practice 72 spots');
  await expect(page.locator('#pick-say')).toHaveText(/^Press a box for a whole string, or pick single spots\.\s*$/, { useInnerText: true });
});

test('picks with the keyboard, and stays where it was', async ({ page, isMobile }) => {
  test.skip(isMobile, 'phones have no keyboard');
  await open(page);
  await choose(page, 'Practice');
  await box(page, 'D string').focus();
  await page.keyboard.press('Space');
  await expect(ask(page)).toHaveText('Practice 14 spots');
  await expect(box(page, 'D string')).toBeFocused();
  await onMap(page, '0-0').focus();
  const label = () => page.evaluate(() => document.activeElement!.getAttribute('aria-label'));
  await page.keyboard.press('ArrowRight');
  expect(await label()).toBe('F, low E string, fret 1, picked');
  await page.keyboard.press('Enter');
  expect(await label()).toBe('F, low E string, fret 1, left out');
  await expect(ask(page)).toHaveText('Practice 13 spots');
  await page.keyboard.press('ArrowRight');
  expect(await label()).toMatch(/fret 2, not learned yet$/);
  await expect(page.locator('#map [tabindex="0"]')).toHaveCount(1);

  // the switch goes away with the round that Enter starts, and the neck takes over
  await page.getByRole('radio', { name: 'Practice', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#board .nk-press[data-f="0"]')).toBeFocused();
  await page.getByRole('radio', { name: 'Find it', exact: true }).focus();
  await page.evaluate(() => document.querySelector<HTMLElement>('#stop')!.click());
  await expect(button(page, 'Start')).toBeFocused();
});

test('is silent while picking', async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(window, { started: 0 });
    for (const kind of [AudioBufferSourceNode, OscillatorNode]) {
      const { start } = kind.prototype;
      kind.prototype.start = function (...args: [number?]) {
        (window as unknown as { started: number }).started++;
        return start.apply(this, args);
      };
    }
  });
  await open(page, progress(undefined, { snd: 'clean' }));
  const started = () => page.evaluate(() => (window as unknown as { started: number }).started);
  await onMap(page, '0-3').click();
  await expect.poll(started).toBeGreaterThan(0);
  await page.clock.runFor(600);
  await choose(page, 'Practice');
  const before = await started();
  for (const at of ['0-3', '1-3', '1-0', '4-4']) await onMap(page, at).click();
  await box(page, 'D string').click({ force: true });
  await page.clock.runFor(1000);
  expect(await started()).toBe(before);
});

test('has nothing to practice before the first spot is learned, and shows the way', async ({ page }) => {
  await openTrainer(page);
  await expect(page.locator('#ways')).toBeHidden();
  await button(page, 'Stop').click();
  await page.clock.runFor(600);
  await choose(page, 'Practice');
  await expect(ask(page)).toHaveText('Nothing to practice yet');
  await expect(page.locator('#so-far')).toBeHidden();
  await expect(page.locator('#modes')).toBeHidden();
  await button(page, 'Go to Learn').click();
  await expect(ask(page)).toHaveText('New spot: E on the low E string');
  await expect(page.locator('#so-far')).toBeVisible();
});

test('after a day is done, practice comes first, and what is learned then joins in', async ({ page }) => {
  await open(page, progress(['0-0'], { per: 2, more: { '0-5': metToday, '0-7': metToday } }));
  await expect(ask(page)).toHaveText('Done for today');
  await expect(page.locator('#actions button')).toHaveText(['Practice', 'Learn 2 more']);
  await expect(page.locator('#modes')).toBeHidden();
  await button(page, 'Practice').click();
  await expect(page.getByRole('radio', { name: 'Practice', exact: true })).toBeChecked();
  await expect(ask(page)).toHaveText('Practice 3 spots');
  await choose(page, 'Learn');
  await button(page, 'Learn 2 more').click();
  await expect(ask(page)).toHaveText('New spot: G on the low E string');
  await button(page, 'Got it, test me').click();
  await page.clock.runFor(600);
  await button(page, 'Stop').click();
  await page.clock.runFor(600);
  await choose(page, 'Practice');
  await expect(ask(page)).toHaveText('Practice 4 spots');
});

test('a new start takes back what was picked, and ends a round that is going on another device', async ({ page }) => {
  const uid = await open(page);
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(String(e)));
  await choose(page, 'Practice');
  await button(page, 'None').click();
  await box(page, 'A string').check({ force: true });
  await button(page, 'Start').click();
  const id = await find(page);
  // elsewhere they started over, and have learned one of these and another one since
  await expect(ask(page)).toContainText('Find');
  const now = (await ask(page).textContent())!;
  const [, note] = /^Find (.+) on the/.exec(now)!;
  const current = `1-${(PC[note] - OPEN.A + 12) % 12}`;
  expect(current).not.toBe(id);
  const u = new Date('2027-01-05T00:00:00').getTime();
  await setOnlineProgress(uid, { ...progress([]), rs: u, it: { [current]: { ...metToday, u: u + 1 }, '0-0': { ...metToday, u: u + 2 } } });
  await page.clock.runFor(61_000);
  await page.evaluate(() => dispatchEvent(new Event('focus')));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(ask(page)).toHaveText('Practice 2 spots', { timeout: 15_000 });
  await expect(sub(page)).toHaveText('All you’ve learned so far, nothing new.');

  await button(page, 'None').click();
  await button(page, 'Start over').click();
  await button(page, 'Yes, erase my note progress').click();
  await expect(ask(page)).toHaveText('New spot: E on the low E string');
  await button(page, 'Got it, test me').click();
  await page.clock.runFor(600);
  await button(page, 'Stop').click();
  await page.clock.runFor(600);
  await choose(page, 'Practice');
  await expect(ask(page)).toHaveText('Practice 1 spot');
  expect(problems).toEqual([]);
});

test('a result that was left open overnight gives way to the new day', async ({ page }) => {
  await open(page);
  await choose(page, 'Practice');
  await button(page, 'Start').click();
  await find(page, () => false);
  await button(page, 'Stop').click();
  await expect(sub(page)).toHaveText(/ It comes back in Learn tomorrow\.$/);
  await page.clock.setSystemTime(new Date('2027-01-05T08:00:00'));
  await page.clock.runFor(31_000);
  await expect(ask(page)).toHaveText('Practice 21 spots');
});

test('a box takes one interval everywhere, or a whole part of the map', async ({ page }) => {
  await open(page);
  await choose(page, 'Practice');
  await choose(page, 'Intervals');
  await expect(ask(page)).toHaveText('Practice 10 shapes');
  await expect(page.locator('#planks .nk-mark.i1[role]')).toHaveCount(0); // the root is nothing to pick
  await button(page, 'None').click();
  await box(page, 'minor 3rd').check({ force: true });
  await expect(ask(page)).toHaveText('Practice 3 shapes');
  expect(await Promise.all([0, 1, 2, 3].map(async (i) => (await picked(page, `#plank-${i}`)).length))).toEqual([2, 1, 0, 0]);
  await expect(box(page, 'minor 2nd')).toBeDisabled();
  await expect(box(page, 'Lower than the root')).toBeDisabled();
  await button(page, 'Start').click();
  for (let i = 0; i < 4; i++) {
    await expect(ask(page)).toHaveText('Name this interval');
    await page.locator('#answers [data-key="3"]').click();
    await expect(sub(page)).toHaveText(/^Right, minor 3rd/);
    await page.clock.runFor(2000);
  }
  await button(page, 'Stop').click();
  await expect(ask(page)).toHaveText('4 of 4 right');
  await page.clock.runFor(600);
  await box(page, 'Higher, from G to B: one fret up').click({ force: true });
  await expect(ask(page)).toHaveText('Practice 4 shapes');
  await page.locator('#plank-0 .nk-mark[data-at="1-10"]').click();
  await expect(ask(page)).toHaveText('Practice 5 shapes');
  await expect(page.locator('#plank-0 .nk-mark[data-at="1-10"]')).toHaveAttribute('aria-label', 'perfect 5th on the next higher string, picked');

  // each side keeps its own
  await choose(page, 'Notes');
  await expect(ask(page)).toHaveText('Practice 21 spots');
  await choose(page, 'Intervals');
  await expect(ask(page)).toHaveText('Practice 5 shapes');
});

test('the boxes stand before the open strings on every neck', async ({ page }) => {
  const uid = await open(page);
  for (const hand of ['r', 'l']) {
    await practiceFrom(page, uid, progress(undefined, { hand }));
    await choose(page, 'Practice');
    for (const [width, height] of [[320, 568], [390, 844], [568, 320], [780, 1000], [844, 390], [1024, 768], [1200, 800], [1440, 900], [2400, 1200]]) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      const what = `${hand}, ${width} by ${height}`;
      const all = await page.evaluate(() => {
        const at = (e: Element) => e.getBoundingClientRect();
        const neck = at(document.querySelector('#map')!);
        return [0, 1, 2, 3, 4, 5].map((s) => {
          const [box, label] = [document.querySelector(`[data-group="string-${s}"]`)!, document.querySelector(`[data-group="string-${s}"]`)!.parentElement!].map(at);
          const open = at(document.querySelector(`#map [data-at="${s}-0"] .nk-dot`)!);
          const apart = Math.max(open.left - box.right, box.left - open.right, open.top - box.bottom, box.top - open.bottom);
          const aside = Math.min(Math.abs(box.x + box.width / 2 - open.x - open.width / 2), Math.abs(box.y + box.height / 2 - open.y - open.height / 2));
          return { apart, aside, room: Math.min(box.left - neck.left, neck.right - box.right, box.top - neck.top), size: Math.min(label.width, label.height) };
        });
      });
      for (const { apart, aside, room, size } of all) {
        expect(apart, what).toBeGreaterThan(3);
        expect(aside, what).toBeLessThan(1);
        expect(room, what).toBeGreaterThan(3);
        expect(size, what).toBeGreaterThanOrEqual(24);
      }
    }
  }
});

test('on a phone, Start stays at the bottom edge while what belongs to it is on the screen', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phones only');
  await open(page);
  const below = () => page.evaluate(() => innerHeight - document.querySelector('#actions')!.getBoundingClientRect().bottom);
  for (const way of ['Learn', 'Practice']) {
    await choose(page, way);
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    expect(Math.abs(await below()), way).toBeLessThan(1);
    await page.evaluate(() => scrollTo({ top: 300, behavior: 'instant' }));
    expect(Math.abs(await below()), way).toBeLessThan(1);
    await page.getByRole('heading', { name: 'The order you’ll meet them' }).scrollIntoViewIfNeeded();
    await page.evaluate(() => scrollBy({ top: 500, behavior: 'instant' }));
    expect(await below(), way).toBeGreaterThan(100);
  }
  // a round begins at its question, wherever Start was pressed
  await page.evaluate(() => scrollTo({ top: 400, behavior: 'instant' }));
  await button(page, 'Start').click();
  await expect(ask(page)).toBeInViewport({ ratio: 1 });
  await expect(page.locator('#board')).toBeInViewport({ ratio: 1 });
});

for (const colorScheme of ['light', 'dark'] as const)
  test(`is accessible and fits in ${colorScheme}`, async ({ page }) => {
    test.slow(); // four looks at the whole page
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await open(page);
    const check = async (state: string) => {
      await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
      // the label of a mark says "flat" where its dot shows a ♭: trainer-courses.test.ts compares them
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).disableRules('label-content-name-mismatch').analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.html.slice(0, 160)).join(' | ')}`), state).toEqual([]);
    };
    await check('Learn');
    await choose(page, 'Practice');
    await onMap(page, '1-3').click();
    await check('Practice, notes');
    await button(page, 'Start').click();
    await find(page, () => false);
    await button(page, 'Stop').click();
    await check('a result');
    await page.clock.runFor(600);
    await choose(page, 'Intervals');
    await box(page, 'minor 3rd').click({ force: true });
    await check('Practice, intervals');
    for (const side of ['Intervals', 'Notes']) {
      await choose(page, side);
      for (const width of [320, 390, 700, 761, 820, 920, 1024, 1280, 2560]) {
        await page.setViewportSize({ width, height: 800 });
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${side} at ${width}`).toBeLessThanOrEqual(0);
      }
    }
  });
