import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { holdClock, onlineProgress, openTrainer, practiceFrom, saved, setOnlineProgress } from './pretend';
import { expectNotes, expectStarted, listen } from './sounds';

const OPEN: Record<string, number> = { 'low E': 40, A: 45, D: 50, G: 55, B: 59, 'high E': 64 };
const DEGREES = ['root', '♭2', '2', '♭3', '3', '4', '♯4/♭5', '5', '♭6', '6', '♭7', '7', '8'];
/** "1-3" is the A string at fret 3. */
const midi = (at: string) => Object.values(OPEN)[+at[0]] + Number(at.slice(2));

const TODAY = '2027-01-04';
/** What is saved about a shape and about a spot. */
const shape = (due = TODAY, level = 1) => [level, 3, 3, 2000, '2026-12-20', '2027-01-03', 0, 0, due, 1];
const metToday = [1, 3, 3, 2000, TODAY, TODAY, 0, 0, '2027-01-09', 1];
const spot = (due = TODAY) => ({ lv: 1, n: 3, k: 3, rt: 2000, born: '2026-12-20', d: '2027-01-03', need: 0, miss: 0, due, u: 1 });
const progress = (shapes: object, { mode = 'mix', it = {}, hand = 'r', snd = 'off' } = {}) => ({
  v: 1, rs: 0, it, set: { per: 4, snd, hand, mode: 'mix', u: 1 }, x: null,
  iv: { rs: 0, it: shapes, set: { per: 2, mode, u: 1 }, x: null },
});
/** These shapes are due, and the two new ones of the day are done. */
const due = (ids: string[], options?: Parameters<typeof progress>[1]) => progress({ ...Object.fromEntries(ids.map((id) => [id, shape()])), '3/0': metToday, '4/0': metToday }, options);

const ask = (page: Page) => page.locator('#ask');
const sub = (page: Page) => page.locator('#sub');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const choose = (page: Page, name: string) => page.getByRole('radio', { name, exact: true }).check({ force: true });
/** Where the marks on the neck are, the root first. */
const marks = (page: Page, svg = '#board') => page.locator(`${svg} .nk-mark`).evaluateAll((all) => all.map((m) => (m as SVGElement).dataset.at!));
/** What screen readers hear comes after what everybody sees. */
const seen = (page: Page) => sub(page).evaluate((e) => e.firstChild!.textContent);

/** Opens the intervals as someone who has practiced this much. Gives the account's id. */
async function open(page: Page, state?: object): Promise<string> {
  const { uid } = await openTrainer(page);
  if (state) await practiceFrom(page, uid, state);
  await choose(page, 'Intervals');
  return uid;
}
/** Reads the question as a person would and answers it. */
async function answer(page: Page, right = true) {
  const question = (await ask(page).textContent())!;
  const [root, note] = await marks(page);
  if (question === 'Name this interval') {
    const number = (((midi(note) - midi(root) + 11) % 12) + 12) % 12 + 1; // also a lower note is counted up
    return page.locator(`#answers [data-key="${right ? number : (number % 12) + 1}"]`).click();
  }
  const [, degree, string] = /^Find the (.+) on the (.+) string$/.exec(question)!;
  const fret = (((midi(root) + DEGREES.indexOf(degree) - OPEN[string]) % 12) + 12) % 12;
  await page.locator(`#board .nk-press[data-f="${right ? fret : (fret + 1) % 12}"]`).click();
}

let problems: string[];
test.beforeEach(async ({ page }) => {
  problems = [];
  // on phones Firebase gets its login window ready with a script from Google, and gives up after five seconds, which soon pass when a test moves the clock
  page.on('pageerror', (e) => String(e).includes('auth/network-request-failed') || problems.push(String(e)));
  await page.clock.install({ time: new Date(`${TODAY}T10:00:00`) });
});
test.afterEach(() => expect(problems).toEqual([]));

test('opens with the notes, and keeps the two apart', async ({ page, isMobile }) => {
  await openTrainer(page);
  await expect(page.getByRole('radio', { name: 'Notes', exact: true })).toBeChecked();
  await expect(ask(page)).toHaveText('New spot: E on the low E string');
  const text = async () => (await page.locator('#inside').innerText()).replace(/^\s*(Notes|Intervals)\s*$/gm, '');
  expect(await text()).not.toMatch(/interval|shape you|new shape/i);
  await expect(page.locator('#map')).toBeVisible();
  await expect(page.locator('#planks')).toBeHidden();

  await choose(page, 'Intervals');
  await expect(ask(page)).toHaveText('New shape: 5 on the next higher string');
  expect(await text()).not.toMatch(/\bspots?\b|note names/i);
  await expect(page.locator('#map')).toBeHidden();
  await expect(page.locator('#planks')).toBeVisible();

  // the kind of question and how many are new belong to one of them, the hand and the sound to both
  await expect(page.locator('#modes')).toBeVisible({ visible: !isMobile }); // a phone has no room for it in the very first lesson
  if (isMobile) await button(page, 'Stop').click();
  await choose(page, 'Find it');
  await page.getByLabel('New shapes a day').selectOption('6');
  await page.getByLabel('Neck drawn for').selectOption('l');
  await expect(page.locator('#pace')).toHaveText("At 6 new shapes a day, you’ll have met all 66 in 11 practice days.");
  const settings = async () => [await page.locator('#modes input:checked').inputValue(), await page.locator('#per').inputValue(), await page.locator('#hand').inputValue()];
  await choose(page, 'Notes');
  expect(await settings()).toEqual(['mix', '4', 'l']);
  await page.reload();
  await expect(ask(page)).toHaveText('New spot: E on the low E string');
  await choose(page, 'Intervals');
  expect(await settings()).toEqual(['find', '6', 'l']);
});

test('teaches the first two shapes, and brings them back tomorrow', async ({ page }) => {
  await open(page);
  await expect(ask(page)).toHaveText('New shape: 5 on the next higher string');
  await expect(sub(page)).toHaveText('Perfect 5th, two frets up.');
  await expect(page.locator('#tip > span')).toHaveText(['Root and 5 together are a power chord.', 'Press another fret to move it.']);
  await expect(page.locator('#left')).toHaveText('2 shapes to go today');
  let asked = 0;
  for (let i = 0; i < 30 && (await ask(page).textContent()) !== 'Done for today'; i++) {
    if ((await ask(page).textContent())!.startsWith('New shape')) await button(page, 'Got it, test me').click();
    else {
      await answer(page);
      await expect(sub(page)).toContainText(/^Right, (perfect 5th|octave)/);
      await page.clock.runFor(2000);
      asked++;
    }
  }
  expect(asked).toBe(6);
  await expect(sub(page)).toHaveText('2 shapes come back tomorrow.');
  await expect(page.locator('.legend b')).toHaveText(['64', '2', '0', /^\d\.\d s$/]);
  await expect(page.locator('#shape-steps li').first()).toContainText('2 of 3');
  const kept = await saved(page);
  expect([Object.keys(kept.it), Object.keys(kept.iv.it)]).toEqual([[], ['7/1', '12/2']]);

  await page.clock.setFixedTime(new Date('2027-01-05T10:00:00'));
  await page.reload();
  await expect(ask(page)).toHaveText('New spot: E on the low E string'); // nothing has changed for the notes
  await choose(page, 'Intervals');
  await expect(ask(page)).toHaveText('Ready for today?');
  await expect(sub(page)).toHaveText('2 shapes to bring back and 2 new.');
});

test('shows something new in three places, and each time the root sounds first', async ({ page }) => {
  await listen(page);
  await openTrainer(page);
  await holdClock(page);
  await choose(page, 'Intervals');
  for (const [i, [root, note]] of [['0-5', '1-7'], ['1-8', '2-10'], ['2-3', '3-5']].entries()) {
    expect(await marks(page)).toEqual([root, note]);
    if (i) await page.clock.runFor(500); // it glides there
    await expectStarted(page, 1);
    await page.clock.runFor(i ? 400 : 1000);
    await expectNotes(page, [midi(root), midi(note)]);
    await page.clock.runFor(1400); // a new place every 2.3 seconds
  }
  await page.clock.runFor(10_000);
  expect(await marks(page)).toEqual(['2-3', '3-5']);

  // the root goes where the press was, and no further than its strings and frets go
  for (const [press, place] of [['4-3', ['4-3', '5-5']], ['3-0', ['2-0', '3-2']]] as const) {
    await page.locator(`#board .nk-press[data-s="${press[0]}"][data-f="${press.slice(2)}"]`).click();
    expect(await marks(page)).toEqual(place);
    await page.clock.runFor(500);
    await expectStarted(page, 1);
    await page.clock.runFor(400);
    await expectNotes(page, place.map(midi));
  }
});

test('stays where a press put it', async ({ page }) => {
  await openTrainer(page);
  await holdClock(page);
  await choose(page, 'Intervals');
  await page.locator('#board .nk-press[data-s="1"][data-f="1"]').click();
  await page.clock.runFor(10_000);
  expect(await marks(page)).toEqual(['1-1', '2-3']);
});

test('waits for the recording of the root, or plays both without one', async ({ page }) => {
  await listen(page);
  let send = () => {};
  await page.route('**/notes/0-8.mp3', async (route) => (await new Promise<void>((done) => (send = done)), route.continue()));
  await open(page, due(['7/1'], { snd: 'acoustic' }));
  await holdClock(page);
  const five = page.locator('#plank-0 .nk-mark[data-at="1-10"]');
  const other = page.waitForResponse('**/notes/1-10.mp3');
  await five.click();
  await (await other).finished();
  await page.clock.runFor(500);
  expect(await page.evaluate(() => (window as unknown as { heard: number[] }).heard)).toEqual([]); // not the note before its root
  send();
  await expectStarted(page, 1);
  await page.clock.runFor(400);
  await expectNotes(page, [48, 55]);

  await page.clock.resume();
  await page.reload();
  await choose(page, 'Intervals');
  await holdClock(page);
  await five.click();
  await page.clock.runFor(1000); // still no recording
  await expectStarted(page, 1);
  await page.clock.runFor(400);
  await expectNotes(page, [48, 55]);
  send();
});

test('counts up from the root, and says so where the answer was the way down', async ({ page }) => {
  await open(page, due(['7/-1'], { mode: 'name' }));
  await button(page, 'Start').click();
  await expect(ask(page)).toHaveText('Name this interval');
  expect(await seen(page)).toBe('Lower than the root. Count up to name it.');
  // everybody else sees where the two notes are
  const [root, note] = (await marks(page)).map(([string, , ...fret]) => `${Object.keys(OPEN)[+string]} string, fret ${fret.join('')}`.replace(/(.+), fret 0/, 'open $1'));
  await expect(sub(page).locator('.sr-only')).toHaveText(` Root: ${root}. Other note: ${note}.`);
  await page.locator('#answers').getByRole('button', { name: 'perfect 4th, 4' }).click();
  await expect(sub(page)).toHaveText('It is a perfect 4th down. Counted up, it is the 5.');
  await expect(page.locator('#tip > span')).toHaveText(['Next lower string, same fret.', 'A power chord with the 5 at the bottom.']);
  await expect(page.locator('#board .nk-mark text')).toHaveText(['1', '5']);
  const [level, n, k, , , , need, miss] = (await saved(page)).iv.it['7/-1'];
  expect([level, n, k, need, miss]).toEqual([1, 4, 3, 2, 1]);
});

test('shows a wrong fret beside the right one', async ({ page }) => {
  await open(page, due(['3/1'], { mode: 'find' }));
  await button(page, 'Start').click();
  await expect(ask(page)).toHaveText(/^Find the ♭3 on the (.+) string$/);
  const string = (await page.locator('#ask .the-string').textContent())!.replace(' string', '');
  expect(await seen(page)).toBe('Minor 3rd. Press its fret.');
  await expect(page.locator('#board .nk-press')).toHaveCount(13);
  const [root] = await marks(page);
  const wrong = midi(root) + 4 - OPEN[string]; // the major 3rd
  await page.locator(`#board .nk-press[data-f="${wrong}"]`).click();
  await expect(sub(page)).toHaveText('That was the 3. This is the ♭3, a minor 3rd.');
  await expect(page.locator('#board .nk-mark text')).toHaveText(['1', '♭3', '3']);
  await expect(page.locator('#board .nk-bad text')).toHaveText('3');
});

test('practices what was met, and lists what was missed', async ({ page }) => {
  const later = shape('2027-01-20');
  await open(page, progress({ '7/1': later, '12/2': later, '5/1': later, '4/1': later }, { mode: 'name' }));
  await choose(page, 'Practice');
  await expect(ask(page)).toHaveText('Practice 4 shapes');
  await expect(sub(page)).toHaveText('All you’ve learned so far, nothing new.');
  await choose(page, 'No limit');
  await button(page, 'Start').click();
  for (const right of [true, false, true]) {
    await answer(page, right);
    if (right) await page.clock.runFor(2000);
    else await button(page, 'Next').click();
  }
  await expect(page.locator('#left')).toHaveText('Question 4');
  await button(page, 'Stop').click();
  await expect(ask(page)).toHaveText('2 of 3 right');
  await expect(sub(page)).toHaveText(/^Missed: (perfect 5th|octave|perfect 4th|major 3rd) (on the next higher string|two strings higher)\. It comes back in Learn tomorrow\.$/);
});

test('a switch in the middle of a round ends it, and each side goes on where it was', async ({ page }) => {
  await open(page, due(['7/1', '12/2'], { it: { '0-0': spot(), '0-5': spot() } }));
  await button(page, 'Start').click();
  await button(page, 'Stop').click(); // phones put the switch away during a round
  await expect(ask(page)).toHaveText('Stopped for now');
  await choose(page, 'Notes');
  await expect(ask(page)).toHaveText('Ready for today?');
  await expect(sub(page)).toHaveText('2 spots to bring back and 4 new.');
  await expect(page.locator('#count-met')).toHaveText('2');
  await choose(page, 'Intervals');
  await expect(ask(page)).toHaveText('Ready for today?');
  await expect(page.locator('#count-met')).toHaveText('4');
});

test('takes a double tap on Stop for one, though the switch comes up in its place', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phones only');
  const { uid } = await openTrainer(page);
  await practiceFrom(page, uid, progress({}, { it: { '0-0': spot() } }));
  await button(page, 'Start').click();
  await page.clock.runFor(600);
  const { x, y, width, height } = (await button(page, 'Stop').boundingBox())!;
  const at = [x + width / 2, y + height / 2] as const;
  await page.touchscreen.tap(...at);
  await expect(ask(page)).toHaveText('Stopped for now');
  expect(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)!.closest('label')?.textContent, at)).toBe('Intervals');
  await page.touchscreen.tap(...at);
  await page.clock.runFor(600);
  await expect(page.getByRole('radio', { name: 'Notes', exact: true })).toBeChecked();
  await expect(ask(page)).toHaveText('Stopped for now');
  await page.touchscreen.tap(...at);
  await expect(page.getByRole('radio', { name: 'Intervals', exact: true })).toBeChecked();
});

test('works from the keyboard alone', async ({ page, isMobile }) => {
  test.skip(isMobile, 'phones have no keyboard');
  await open(page, due(['9/-1', '6/1', '8/2'], { mode: 'name' }));
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.keyboard.press('Enter'); // Start
  for (let i = 0; i < 3; i++) {
    const [root, note] = await marks(page);
    const number = (((midi(note) - midi(root)) % 12) + 12) % 12;
    await page.keyboard.press({ 6: 'Shift+Digit4', 8: 'Shift+Digit6', 9: 'Digit6' }[number]!);
    await expect(sub(page)).toHaveText(/^Right, (tritone|minor 6th|the 6) in/);
    await page.clock.runFor(2000);
  }
  await expect(ask(page)).toHaveText('Done for today');

  // the arrow keys walk over the map, also across the gaps in it
  await page.locator('#plank-0 [tabindex="0"]').focus();
  const on = () => page.evaluate(() => (document.activeElement as HTMLElement).dataset.at);
  const walk = [];
  for (const key of ['ArrowRight', 'ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowUp', 'ArrowLeft']) {
    await page.keyboard.press(key);
    walk.push(await on());
  }
  expect(walk).toEqual(['0-9', '0-9', '0-10', '1-10', '2-10', '2-9']);
  await page.keyboard.press('Enter');
  await expect(page.locator('#map-say')).toHaveText("Major 7th. Two strings higher, one fret up. You haven’t met this one yet.");
});

test('the map says what a shape is and when it comes back', async ({ page }) => {
  await listen(page);
  await open(page, progress({ '7/1': shape('2027-01-20', 4), '12/2': shape() }, { snd: 'acoustic' }));
  await holdClock(page);
  const press = async (plank: number, at: string) => {
    await page.locator(`#plank-${plank} .nk-mark[data-at="${at}"]`).click();
    return page.locator('#map-say');
  };
  await expect(await press(0, '1-10')).toHaveText(/^Perfect 5th\. Next higher string, two frets up\. Right 3 of 3 times, typically in 2\.0 s\. It comes back on .*20.*\.$/);
  await expectStarted(page, 1);
  await page.clock.runFor(400);
  await expectNotes(page, [48, 55]);
  await expect(await press(0, '2-10')).toHaveText(/^Octave\. Two strings higher, two frets up\. .* It’s in today’s round\.$/);
  await expect(await press(1, '4-8')).toHaveText("Major 3rd. G to B, same fret. You haven’t met this one yet.");
  await expect(await press(2, '1-8')).toHaveText("The 5, lower than the root. Next lower string, same fret. You haven’t met this one yet.");
  await expect(await press(3, '3-7')).toHaveText("The 5, lower than the root. B to G, one fret back. You haven’t met this one yet.");
  await expect(page.locator('#plank-0 .nk-locked')).toHaveCount(1);
  await expect(page.locator('#plank-0 .nk-mark[data-at="1-10"]')).toHaveAttribute('aria-label', 'perfect 5th on the next higher string, locked in');
});

test('the line under the map keeps up with what is practiced and erased', async ({ page }) => {
  await open(page, due(['7/1'], { mode: 'name' }));
  const line = page.locator('#map-say');
  await page.locator('#plank-0 .nk-mark[data-at="1-10"]').click();
  await expect(line).toHaveText(/ Right 3 of 3 times, .* It’s in today’s round\.$/);
  await button(page, 'Start').click();
  await page.clock.runFor(600);
  await answer(page);
  await expect(line).toHaveText(/ Right 4 of 4 times, .* It comes back on .*\.$/);
  await button(page, 'Start over').click();
  await button(page, 'Yes, erase my interval progress').click();
  await expect(line).toHaveText('Perfect 5th. Next higher string, two frets up. You haven’t met this one yet.');
});

test('keeps the numbers off the map while a question waits, and marks what is locked in with more than its color', async ({ page }) => {
  await open(page, progress({ '7/1': shape(), '5/1': shape('2027-02-01', 4), '3/0': metToday, '4/0': metToday }));
  const [root, number] = ['.i1', ':not(.i1)'].map((which) => page.locator(`#plank-0 .nk-mark${which} text`).first());
  await expect(page.locator('#planks .nk-mark:has(.nk-ring)')).toHaveCount(1);
  await expect(page.locator('#plank-0 [data-at="1-8"] .nk-ring')).toHaveCount(1);
  await expect(number).toBeVisible();
  await button(page, 'Start').click();
  await expect(ask(page)).toHaveText(/^(Name|Find)/);
  await expect(number).toBeHidden();
  await expect(root).toBeVisible();
  await button(page, 'Stop').click();
  await expect(number).toBeVisible();
  await expect(page.getByText('A shape is locked in once you have recalled it')).toBeVisible();
});

test('is drawn for left-handers, the map too', async ({ page }) => {
  await open(page, progress({ '7/1': shape() }));
  const order = (svg: string) => page.locator(`${svg} .nk-mark`).evaluateAll((all) => {
    const tall = innerWidth <= 760;
    const at = all.map((m) => ({ at: (m as SVGElement).dataset.at!, box: m.getBoundingClientRect() }));
    return at.sort((a, b) => (tall ? a.box.x - b.box.x || a.box.y - b.box.y : a.box.y - b.box.y || a.box.x - b.box.x)).map((m) => m.at);
  });
  const before = await order('#plank-0');
  await page.getByLabel('Neck drawn for').selectOption('l');
  const tall = page.viewportSize()!.width <= 760;
  // flat, each string runs the other way, and upright the strings change sides
  const mirrored = (key: number) => (a: string, b: string) => (key ? 1 : -1) * (+a.split('-')[key] - +b.split('-')[key]);
  const strings = (list: string[]) => [...new Set(list.map((at) => at[0]))];
  const after = await order('#plank-0');
  if (tall) expect(strings(after)).toEqual(strings(before).reverse());
  else expect(after).toEqual([...before].sort((a, b) => mirrored(0)(a, b) || -mirrored(1)(a, b)));
  await expect(page.locator('#planks [id^="plank-"] > text')).toHaveText(Array(tall ? 2 : 4).fill('Root'));
});

test('a backup holds both, and starting over erases only what is practiced', async ({ page }) => {
  await open(page, progress({ '7/1': shape(), '12/2': shape() }, { it: { '0-0': spot() } }));
  const download = page.waitForEvent('download');
  await button(page, 'Save a backup').click();
  const file = await (await download).path();
  const backup = JSON.parse(readFileSync(file, 'utf8'));
  expect([Object.keys(backup.it), Object.keys(backup.iv.it)]).toEqual([['0-0'], ['7/1', '12/2']]);

  await button(page, 'Start over').click();
  await button(page, 'Yes, erase my interval progress').click();
  await expect(ask(page)).toHaveText('New shape: 5 on the next higher string');
  const met = async () => [Object.keys((await saved(page)).it), Object.keys((await saved(page)).iv.it)];
  expect(await met()).toEqual([['0-0'], []]);
  await page.locator('#restore-file').setInputFiles(file);
  await expect(page.locator('#save-note')).toHaveText('Restored 2 interval shapes from the backup.');
  expect(await met()).toEqual([['0-0'], ['7/1', '12/2']]);

  await choose(page, 'Notes');
  await button(page, 'Start over').click();
  await button(page, 'Yes, erase my note progress').click();
  await expect(ask(page)).toHaveText('New spot: E on the low E string');
  expect(await met()).toEqual([[], ['7/1', '12/2']]);
  await page.locator('#restore-file').setInputFiles(file);
  await expect(page.locator('#save-note')).toHaveText('Restored 1 spot from the backup.');
});

test('keeps the intervals when a tab from before they came goes on', async ({ page, context }) => {
  const uid = await open(page, progress({ '7/1': shape() }, { it: { '0-0': spot() } }));
  const shapes = async () => Object.keys((await saved(page)).iv?.it ?? {});
  const older = progress({}, { it: { '0-0': spot(), '0-5': spot() } });
  delete (older as Partial<typeof older>).iv; // that tab drops what it doesn't know
  const other = await context.newPage();
  await other.goto('tools/');
  const saveThere = (state: object) =>
    other.evaluate((text) => localStorage.setItem(Object.keys(localStorage).find((k) => k.startsWith('fantastic-fretboard.trainer.'))!, text), JSON.stringify(state));
  await saveThere(older);
  await choose(page, 'Notes');
  await expect(page.locator('#count-met')).toHaveText('2'); // it shows what the other one saved
  await choose(page, 'Intervals');
  await expect(page.locator('#count-met')).toHaveText('1');
  expect(await shapes()).toEqual(['7/1']);
  // while it is the only tab, it also saves to the account
  await page.goto('about:blank'); // it may still be saving
  await saveThere({ ...older, it: { ...older.it, '0-7': spot() } });
  await setOnlineProgress(uid, older);
  await page.goto('tools/fretboard-trainer/');
  await expect.poll(async () => Object.keys((await onlineProgress(uid)).iv?.it ?? {})).toEqual(['7/1']);
  expect(Object.keys((await onlineProgress(uid)).it).sort()).toEqual(['0-0', '0-5', '0-7']);
  await choose(page, 'Intervals');
  await expect(page.locator('#count-met')).toHaveText('1');
});

test('the settings count both', async ({ page }) => {
  await open(page, progress({ '7/1': shape() }, { it: { '0-0': spot(), '0-5': spot() } }));
  await page.goto('settings/');
  await button(page, 'Delete account').click();
  await expect(page.getByRole('dialog')).toContainText('Your training progress, on 2 spots and 1 interval shape');
});

test('shows all of the first shape on a phone on its side, and keeps the switch in its row', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phones only');
  await page.setViewportSize({ width: 740, height: 360 });
  const { uid } = await openTrainer(page);
  await practiceFrom(page, uid, progress({}, { it: { '0-0': spot() } })); // the notes wait for a press, and the intervals begin with a lesson
  const place = async () => (await page.locator('#sides').boundingBox())!;
  const { x, width } = await place();
  await choose(page, 'Intervals');
  await expect(ask(page)).toHaveText(/^New shape/);
  expect(await place()).toMatchObject({ x, width });
  for (const part of ['#sides', '#ask', '#board', '#low']) await expect(page.locator(part)).toBeInViewport({ ratio: 1 });
});

test('the very first lesson fits again after a phone was turned, and wherever the page is scrolled to', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phones only');
  const [upright, onItsSide] = [{ width: 390, height: 664 }, { width: 740, height: 360 }];
  await page.setViewportSize(upright);
  await openTrainer(page);
  const neck = async () => (await page.locator('#board').boundingBox())!.height;
  for (const [side, one] of [['Notes', 'spot'], ['Intervals', 'shape']]) {
    await choose(page, side);
    await expect(ask(page)).toHaveText(new RegExp(`^New ${one}`));
    const all = async (what: string) => {
      for (const part of ['#ask', '#board', '#low button >> nth=0']) await expect(page.locator(part), `${side}, ${what}: ${part}`).toBeInViewport({ ratio: 1 });
    };
    await all('upright');
    const before = await neck();
    await page.setViewportSize(onItsSide);
    await all('on its side');
    await page.setViewportSize(upright);
    await all('upright again');
    await expect.poll(neck, side).toBe(before);

    await page.getByLabel(`New ${one}s a day`).scrollIntoViewIfNeeded();
    await expect(ask(page)).not.toBeInViewport();
    await page.getByLabel(`New ${one}s a day`).selectOption('6');
    await button(page, 'Start over').click();
    await page.locator('#sure').click();
    expect(await neck(), `${side}, scrolled down`).toBe(before);
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  }
});

test('fits every question on a phone without scrolling', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phones only');
  const uid = await open(page);
  for (const [width, height] of [[390, 664], [375, 553], [320, 568], [568, 320], [667, 331], [740, 360]]) {
    await page.setViewportSize({ width, height });
    for (const mode of ['name', 'find', 'play']) {
      await practiceFrom(page, uid, due(['6/1', '6/-2', '6/-1b'], { mode })); // the longest questions there are
      await choose(page, 'Intervals');
      await button(page, 'Start').click();
      const check = async (state: string) => {
        const { over, lowest, wide } = await page.evaluate(() => {
          const line = document.querySelector('#ask')!;
          const shown = [...document.querySelectorAll<HTMLElement>('#low button, #board')].filter((e) => e.getBoundingClientRect().height);
          return { over: line.scrollWidth - line.clientWidth, lowest: Math.max(...shown.map((e) => e.getBoundingClientRect().bottom)), wide: document.documentElement.scrollWidth - innerWidth };
        });
        const what = `${mode}, ${state}, at ${width} by ${height}`;
        expect(over, what).toBeLessThanOrEqual(0);
        expect(lowest, what).toBeLessThanOrEqual(height);
        expect(wide, what).toBeLessThanOrEqual(0);
      };
      await check('asked');
      await expect(page.locator('#sides')).toBeHidden(); // it makes room for the neck
      if (mode === 'find') {
        // wide enough for a finger
        const least = await page.locator('#board .nk-press').evaluateAll((all, tall) => Math.min(...all.map((e) => e.getBoundingClientRect()[tall ? 'height' : 'width'])), width < height);
        expect(least, `a fret at ${width} by ${height}`).toBeGreaterThanOrEqual(width < height && height < 600 ? 25 : 28);
      }
      await button(page, mode === 'play' ? 'Show me' : "I don’t know").click();
      await check('answered');
      await button(page, 'Stop').click();
      await expect(page.locator('#sides')).toBeVisible();
    }
  }
});

for (const colorScheme of ['light', 'dark'] as const)
  test(`is accessible and fits in ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    const level = (i: number) => (i % 3 ? shape('2027-01-20', i % 3 === 1 ? 4 : 2) : shape());
    await open(page, progress({ ...Object.fromEntries(['7/1', '12/2', '5/1', '4/1', '3/1', '10/2', '7/1b', '7/-1'].map((id, i) => [id, level(i)])), '3/0': metToday, '4/0': metToday }, { mode: 'name' }));
    // this rule can't see that the "flat" in a label is the ♭ on its dot or button: trainer-courses.test.ts compares them
    const RULE = 'label-content-name-mismatch';
    const check = async (state: string) => {
      await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
      const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];
      const all = await new AxeBuilder({ page }).withTags(tags).disableRules(RULE).analyze();
      const labels = await new AxeBuilder({ page }).withRules(RULE).exclude('#planks').exclude('#board').exclude('#answers').analyze();
      expect([...all.violations, ...labels.violations].map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.html.slice(0, 160)).join(' | ')}`), state).toEqual([]);
    };
    await check('between rounds');
    await button(page, 'Start').click();
    await check('a question');
    await button(page, "I don’t know").click();
    await check('an answer');
    await choose(page, 'Find it');
    await expect(ask(page)).toContainText('Find the');
    await check('to find');
    await answer(page, false);
    await check('found wrong');
    await button(page, 'Stop').click();
    for (const width of [320, 390, 761, 820, 920, 1024, 1280, 2560]) {
      await page.setViewportSize({ width, height: 800 });
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `at ${width}`).toBeLessThanOrEqual(0);
    }
  });
