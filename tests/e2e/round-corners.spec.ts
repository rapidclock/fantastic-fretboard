import { expect, test, type Page } from '@playwright/test';
import { openLocked } from './pretend';

/** The part of each page that stays at the bottom of a phone's screen, and what brings it up. */
const BOTTOMS: [path: string, bottom: string, prepare?: (page: Page) => Promise<void>][] = [
  ['tools/metronome/', '.go-bar .btn'],
  ['tools/jam-mode/', '.bar :is(.btn, .modes, .round)'],
  ['tools/fretboard-trainer/', '#actions .btn'],
  ['tools/fretboard-trainer/#rest', '#actions .btn', (page) => page.getByRole('button', { name: 'Stop', exact: true }).click()],
  ['tools/ear-training/', '#actions .btn'],
  ['tools/guitar-fretboard/', '#say'],
  ['tools/interval-map/', '#map-says .btn', (page) => page.locator('#map-neck .nk-mark').first().click()],
  ['theory/harmonizer/', '.side :is(button, a)'],
  ['theory/scales/', '#chord-detail :is(button, a)', (page) => page.locator('#chord-lists button').first().click()],
];
/** How far the words or buttons are from the bottom of the screen. */
const above = (page: Page, bottom: string) =>
  page.locator(bottom).evaluateAll((all) => {
    const ends = all.map((e) => e.getBoundingClientRect().bottom - (e.matches('button, a') ? 0 : parseFloat(getComputedStyle(e).paddingBottom)));
    return Math.round(innerHeight - Math.max(...ends));
  });
const phone = (width: number, height: number, bar: number) => ({ viewport: { width, height: height - bar }, contextOptions: { reducedMotion: 'reduce' as const, screen: { width, height } } });

test.skip(({ isMobile }) => !isMobile, 'only phones have round corners');

test.describe('an iPhone 17 Pro without the browser’s bar', () => {
  test.use(phone(402, 874, 62));
  for (const [path, bottom, prepare] of BOTTOMS)
    test(`stays clear of the round corners: ${path}`, async ({ page }) => {
      if (path === 'tools/guitar-fretboard/') await page.goto(path);
      else await openLocked(page, path);
      await prepare?.(page);
      // links in the middle of a panel are smaller than their line, so they can be a little higher
      await expect.poll(async () => ((n) => n >= 24 && n <= 34)(await above(page, bottom))).toBe(true);
    });
});

test.describe('an iPhone with square corners', () => {
  test.use(phone(375, 667, 20));
  test('leaves no gap under the buttons', async ({ page }) => {
    await openLocked(page, 'tools/metronome/');
    await expect.poll(() => above(page, '.go-bar .btn')).toBe(10);
    await openLocked(page, 'tools/fretboard-trainer/');
    await expect.poll(() => above(page, '#actions .btn')).toBeLessThan(10);
  });
});
