import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const KEY = 'fantastic-fretboard.trainer';
const OPEN: Record<string, number> = { 'low E': 4, A: 9, D: 2, G: 7, B: 11, 'high E': 4 };
const PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const saved = (page: Page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), KEY);

/** Reads the question as a person would and answers it. */
async function answer(page: Page, right = true) {
  const ask = (await page.locator('#ask').textContent())!;
  const string = (await page.locator('#sub').textContent())!.match(/On the (.+?) string/)![1];
  if (ask.startsWith('Find')) {
    const fret = (PC[ask.slice(5, 6)] - OPEN[string] + 12) % 12;
    await page.locator(`#board .nk-press[data-f="${right ? fret : (fret + 1) % 12}"]`).click();
  } else {
    // on the board, the asked spot is the only mark; its column says the fret
    const fret = await page.evaluate(() => {
      const box = (e: Element) => e.getBoundingClientRect();
      const dot = box(document.querySelector('#board .nk-mark .nk-dot')!);
      const tall = innerWidth <= 760;
      const mid = (r: DOMRect) => (tall ? r.y + r.height / 2 : r.x + r.width / 2);
      return [...document.querySelectorAll('#board .nk-num')].map((n) => ({ f: +n.textContent!, d: Math.abs(mid(box(n)) - mid(dot)) })).sort((a, b) => a.d - b.d)[0].f;
    });
    const pc = (OPEN[string] + fret) % 12;
    const choice = right ? pc : pc === 0 ? 2 : 0;
    await page.locator(`#answers [data-pc="${choice}"]`).click();
  }
}
/** Goes on until a question of the wanted kind, or the end of the day. */
async function step(page: Page, right = true): Promise<string> {
  const ask = (await page.locator('#ask').textContent())!;
  if (ask.startsWith('New spot')) {
    await page.getByRole('button', { name: 'Got it, test me' }).click();
    return 'intro';
  }
  if (/^Done for today/.test(ask)) return 'done';
  await answer(page, right);
  await page.clock.runFor(2000);
  const next = page.locator('#actions [data-act="next"]');
  if (await next.isVisible()) await next.click();
  return 'answer';
}

/** Says "Got it" to new spots until a question comes up. The first is always the open low E. */
async function firstQuestion(page: Page) {
  while ((await page.locator('#ask').textContent())!.startsWith('New spot')) await step(page);
}

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date('2027-01-04T10:00:00') });
  await page.goto('tools/fretboard-trainer/');
});

test('teaches a first day from the first spot to done, and picks up tomorrow', async ({ page }) => {
  await expect(page.locator('#ask')).toHaveText('New spot: E');
  await expect(page.locator('#left')).toContainText('12 right answers to go today');
  for (let i = 0; i < 60 && (await step(page)) !== 'done'; i++);
  await expect(page.locator('#ask')).toHaveText('Done for today');
  await expect(page.locator('#sub')).toHaveText('4 spots come back tomorrow.');
  await expect(page.locator('#count-unmet')).toHaveText('68');
  await expect(page.locator('#count-met')).toHaveText('4');
  expect(Object.keys((await saved(page)).it).sort()).toEqual(['0-0', '0-3', '0-5', '0-7']);

  await page.clock.setFixedTime(new Date('2027-01-05T10:00:00'));
  await page.reload();
  await expect(page.locator('#ask')).not.toHaveText('Done for today');
  await expect(page.locator('#count-met')).toHaveText('4');
});

test('shows the right answer after a miss and asks again', async ({ page }) => {
  await firstQuestion(page);
  await answer(page, false);
  await expect(page.locator('#sub')).toContainText('E is the open string.');
  await page.locator('#actions [data-act="next"]').click();
  expect((await saved(page)).it['0-0']).toMatchObject({ n: 1, k: 0, need: 3, miss: 1 });
});

test('can ask to find a note, or to play it on a guitar', async ({ page }) => {
  await firstQuestion(page);
  await page.getByRole('radio', { name: 'Find it' }).check({ force: true });
  await expect(page.locator('#ask')).toHaveText('Find E');
  await expect(page.locator('#board .nk-press')).toHaveCount(13);
  await page.getByRole('radio', { name: 'On my guitar' }).check({ force: true });
  await expect(page.locator('#ask')).toHaveText('Play E');
  await page.getByRole('button', { name: 'Show me' }).click();
  await expect(page.locator('#sub')).toHaveText('E is the open low E string. Did you play that one?');
});

test('keeps settings and draws the neck for left-handers', async ({ page }) => {
  const nut = () => page.locator('#board .nk-head').evaluate((e) => +e.getAttribute('x')!);
  const wide = await page.evaluate(() => innerWidth > 760);
  const before = await nut();
  await page.getByLabel('Neck drawn for').selectOption('l');
  await page.getByLabel('New spots a day').selectOption('10');
  if (wide) expect(await nut()).toBeGreaterThan(before);
  await page.reload();
  await expect(page.getByLabel('Neck drawn for')).toHaveValue('l');
  await expect(page.locator('#pace')).toContainText('10 new spots a day');
  await expect(page.locator('#left')).toContainText('30 right answers');
});

test('saves a backup and brings it back after everything was erased', async ({ page }) => {
  await firstQuestion(page);
  await firstQuestion(page);
  const before = (await saved(page)).it;
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save a backup' }).click();
  const file = await (await download).path();
  expect(JSON.parse(readFileSync(file, 'utf8')).it).toEqual(before);

  await page.getByRole('button', { name: 'Start over' }).click();
  await page.getByRole('button', { name: 'Yes, erase my progress' }).click();
  await expect(page.locator('#count-unmet')).toHaveText('72');
  await page.locator('#restore-file').setInputFiles(file);
  await expect.poll(async () => (await saved(page)).it).toEqual(before);

  await page.locator('#restore-file').setInputFiles({ name: 'other.json', mimeType: 'application/json', buffer: Buffer.from('{"hello":1}') });
  await expect(page.locator('#save-note')).toContainText(/isn.t|not/);
  expect((await saved(page)).it).toEqual(before);
});

test('works from the keyboard, letters included', async ({ page, isMobile }) => {
  test.skip(isMobile, 'phones have no keyboard');
  await firstQuestion(page);
  await expect(page.locator('#ask')).toHaveText('Which note is this?');
  await page.locator('#answers [data-pc="4"]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#sub')).toContainText('Right, E');
});
