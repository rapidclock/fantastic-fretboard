import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const PAGES = ['', 'tools/', 'tools/guitar-fretboard/', 'tools/fretboard-trainer/', 'privacy/', '404.html'];

let problems: string[];
test.beforeEach(({ page }) => {
  problems = [];
  page.on('pageerror', (e) => problems.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('response', (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`));
});
test.afterEach(() => expect(problems).toEqual([]));

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

for (const path of PAGES)
  for (const colorScheme of ['light', 'dark'] as const)
    test(`/${path} is accessible and fits in ${colorScheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await page.goto(path);
      if (path.includes('trainer')) await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
      await expect(page.locator('h1')).toHaveCount(1);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.html.slice(0, 160)).join(' | ')}`)).toEqual([]);
    });

test('every internal link and image works', async ({ page, request }) => {
  const seen = new Set<string>();
  for (const path of PAGES) {
    await page.goto(path);
    for (const href of await page.$$eval('a[href], link[href], img[src], meta[property="og:image"]', (els) => els.map((e) => (e as HTMLAnchorElement).href || (e as HTMLImageElement).src || (e as HTMLMetaElement).content))) seen.add(href);
  }
  const base = new URL(page.url()).origin;
  const ours = [...seen].map((u) => u.replace('https://rapidclock.github.io', base)).filter((u) => u.startsWith(base));
  expect(ours.length).toBeGreaterThan(6);
  for (const u of ours) expect((await request.get(u)).status(), u).toBe(200);
});

test('fits narrow, short and very wide screens', async ({ page }) => {
  for (const [width, height] of [[320, 640], [667, 375], [820, 1180], [2560, 1300]])
    for (const path of PAGES.slice(0, 5)) {
      await page.setViewportSize({ width, height });
      await page.goto(path);
      if (path.includes('trainer')) await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
      expect(await overflow(page), `${path} at ${width}`).toBeLessThanOrEqual(0);
    }
});

test('remembers the chosen theme on every page', async ({ page }) => {
  const paper = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('');
  const light = await paper();
  await page.getByRole('radio', { name: 'Dark' }).check({ force: true });
  const dark = await paper();
  expect(dark).not.toBe(light);
  await page.goto('tools/');
  expect(await paper()).toBe(dark);
  await page.getByRole('radio', { name: 'Match my device' }).check({ force: true });
  await expect.poll(paper).toBe(light);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(paper).toBe(dark);
});

test('keeps every tool in the Tools menu', async ({ page }) => {
  const menu = page.locator('#tools-menu');
  const button = menu.locator('summary');
  const links = page.getByRole('navigation', { name: 'Main' }).getByRole('link');
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 640 });
    await page.goto('tools/guitar-fretboard/');
    await expect(links).toHaveCount(0);
    await button.click();
    await expect(links).toHaveText(['Guitar Fretboard', 'Fretboard Trainer', 'All tools']);
    await expect(links.first()).toHaveAttribute('aria-current', 'page');
    for (const link of await links.all()) await expect(link).toBeInViewport({ ratio: 1 });
  }
  const { violations } = await new AxeBuilder({ page }).include('header').analyze();
  expect(violations.map((v) => v.id)).toEqual([]);

  await page.locator('h1').click();
  await expect(links).toHaveCount(0);
  await button.press('Enter');
  await page.keyboard.press('Tab');
  await expect(links.first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(links).toHaveCount(0);
  await expect(button).toBeFocused();
  await button.press('Enter');
  await links.nth(1).click();
  await expect(page).toHaveURL(/fretboard-trainer/);
});
