import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { sections } from '../../src/data/pages';
import { inside, logOut, newEmail, openLocked, signInAs } from './pretend';

const LOCKED = sections.flatMap((s) => s.pages.filter((p) => p.locked).map((p) => ({ ...p, path: `${s.id}/${p.slug}/` })));
const PAGES = ['', ...sections.flatMap((s) => [`${s.id}/`, ...s.pages.map((p) => `${s.id}/${p.slug}/`)]), 'settings/', 'privacy/', '404.html'];
const twoFrames = (page: Page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
const needsLogin = (path: string) => path === 'settings/' || LOCKED.some((p) => p.path === path);
const signIn = (page: Page) => page.getByRole('button', { name: 'Sign in with Google' });

// the strings on the home page are slow to draw without a graphics chip, so they only move where a test is about that
test.use({ contextOptions: { reducedMotion: 'reduce' } });

let problems: string[];
test.beforeEach(({ page }) => {
  problems = [];
  page.on('pageerror', (e) => problems.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('response', (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`));
});
test.afterEach(() => expect(problems).toEqual([]));

/** These styles without the blocks for devices with a mouse. */
function withoutMouse(css: string): string {
  let rest = '';
  let from = 0;
  for (const { index } of css.matchAll(/@media[^{]*\(hover:\s*hover\)[^{]*\{/g)) {
    if (index < from) continue;
    rest += css.slice(from, index);
    let depth = 0;
    for (from = index; from < css.length; from++) {
      if (css[from] === '{') depth++;
      if (css[from] === '}' && !--depth) break;
    }
    from++;
  }
  return rest + css.slice(from);
}
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

for (const path of PAGES)
  for (const colorScheme of ['light', 'dark'] as const)
    test(`/${path} is accessible and fits in ${colorScheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await page.goto(path);
      if (needsLogin(path)) await expect(signIn(page)).toBeVisible();
      await expect(page.locator('h1:visible')).toHaveCount(1);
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

test('every page carries its own styles', async ({ request }) => {
  // a separate file can be missing for a moment while a new version is published
  for (const path of PAGES) expect(await (await request.get(path)).text(), path).not.toMatch(/rel="?stylesheet/);
});

test('the built pages are sound, and phones and older browsers can draw them', async ({ request }) => {
  for (const path of PAGES) {
    const html = await (await request.get(path)).text();
    expect(html.split('</html>')[1].trim(), `${path} ends with the page`).toBe('');
    expect(html, `${path}: a picture needs an address`).not.toMatch(/<img(?![^>]*\ssrc=)/);
    const styles = [...html.matchAll(/<style[^>]*>([^]*?)<\/style>/g)].map((m) => m[1]).join('\n');
    // Safari before 17.5 and 16.2 don't know these, and then a neck or a chord of the circle is a black box
    expect(styles, path).not.toMatch(/light-dark\(|color-mix\(/);
    // a phone keeps the looks of a mouse over whatever was pressed last
    expect(withoutMouse(styles), path).not.toContain(':hover');
  }
});

test("a stranger's script that got into a page doesn't run", async ({ page }) => {
  for (const path of ['', 'settings/', 'tools/chord-lookup/']) {
    await page.goto(path);
    if (needsLogin(path)) await expect(signIn(page)).toBeVisible();
    expect(problems.splice(0), path).toEqual([]);
    const stopped = await page.evaluate(async () => {
      const stopped: string[] = [];
      document.addEventListener('securitypolicyviolation', (e) => stopped.push(e.effectiveDirective));
      const ran = window as unknown as { ran?: string };
      document.body.insertAdjacentHTML('beforeend', `<img src="data:," onerror="ran = 'from a picture'"><iframe src="https://example.com/"></iframe>`);
      for (const more of [{ textContent: "ran = 'from the page'" }, { src: 'https://example.com/a.js' }]) document.body.append(Object.assign(document.createElement('script'), more));
      const sent = await fetch('https://example.com/?all-your-progress').then(() => true, () => false);
      await new Promise((done) => setTimeout(done, 200));
      return { ran: ran.ran, sent, stopped: [...new Set(stopped)].sort() };
    });
    expect(stopped, path).toEqual({ ran: undefined, sent: false, stopped: ['connect-src', 'frame-src', 'script-src-attr', 'script-src-elem'] });
    problems.length = 0; // the browser says each time what it stopped
  }
});

test('no page mentions where the code is', async ({ request }) => {
  for (const path of PAGES) expect(await (await request.get(path)).text(), path).not.toContain('github.com/rapidclock');
});

test('fits narrow, short and very wide screens', async ({ page }) => {
  for (const [width, height] of [[320, 640], [667, 375], [820, 1180], [2560, 1300]])
    for (const path of PAGES.filter((p) => p !== '404.html')) {
      await page.setViewportSize({ width, height });
      await page.goto(path);
      if (needsLogin(path)) await expect(signIn(page)).toBeVisible();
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

test("the browser's own bar has the color of the page", async ({ page }) => {
  const bar = () => page.evaluate(() => [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].find((m) => !m.media || matchMedia(m.media).matches)?.content);
  const paper = () => page.evaluate(() => '#' + getComputedStyle(document.body).backgroundColor.match(/\d+/g)!.slice(0, 3).map((n) => (+n).toString(16).padStart(2, '0')).join(''));
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('tools/');
  const light = await bar();
  expect(light).toBe(await paper());
  await page.getByRole('radio', { name: 'Dark' }).check({ force: true });
  await expect.poll(bar).not.toBe(light);
  expect(await bar()).toBe(await paper());
  await page.goto('theory/');
  expect(await bar()).toBe(await paper());
  await page.getByRole('radio', { name: 'Match my device' }).check({ force: true });
  await expect.poll(bar).toBe(light);
  // the theme was changed on another page, and then the Back button brings this one back as it was
  await page.evaluate(() => {
    localStorage.setItem('fantastic-fretboard.theme', 'dark');
    dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  });
  await expect.poll(bar).not.toBe(light);
  expect(await bar()).toBe(await paper());
  await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked();
});

test('prints in dark ink on white, without the bars', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('privacy/');
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('body > header')).toBeHidden();
  await expect(page.locator('body > footer')).toBeHidden();
  const { paper, ink } = await page.evaluate(() => ({
    paper: [document.documentElement, document.body].map((e) => getComputedStyle(e).backgroundColor),
    ink: getComputedStyle(document.querySelector('main p')!).color.match(/\d+/g)!.slice(0, 3),
  }));
  expect(paper).toEqual(['rgba(0, 0, 0, 0)', 'rgb(255, 255, 255)']);
  for (const part of ink) expect(+part).toBeLessThan(110);
});

test('the menus fit a phone that is held sideways', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto('tools/');
  const links = page.getByRole('navigation', { name: 'Main' }).getByRole('link');
  for (const { id, pages } of sections) {
    await page.locator(`#${id}-menu summary`).click();
    await expect(links).toHaveCount(pages.length + 1);
    for (const link of await links.all()) await expect(link).toBeInViewport({ ratio: 1 });
  }
});

test('the two lists of the footer stand side by side as soon as there is room', async ({ page }) => {
  await page.goto('privacy/');
  const tops = () => page.locator('footer').evaluate((f) => [...f.querySelectorAll('ul')].map((u) => Math.round(u.getBoundingClientRect().top)));
  for (const width of [761, 927, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await twoFrames(page);
    const [a, b] = await tops();
    expect(a, `at ${width}`).toBe(b);
  }
  await page.setViewportSize({ width: 390, height: 800 });
  await twoFrames(page);
  const [a, b] = await tops();
  expect(b).toBeGreaterThan(a);
});

test('a locked page opens without other words first, and nothing jumps', async ({ page }) => {
  await openLocked(page, LOCKED[0].path);
  await page.addInitScript(() => {
    const w = window as unknown as { jumps: number; words: string[] };
    w.jumps = 0;
    w.words = [];
    new PerformanceObserver((list) => list.getEntries().forEach((e) => (w.jumps += (e as unknown as { value: number }).value))).observe({ type: 'layout-shift', buffered: true });
    const start = performance.now();
    const look = () => {
      // after half a second it may say that it is opening: a busy computer can take that long
      if (performance.now() - start < 450) for (const h of document.querySelectorAll<HTMLElement>('#gate h2')) if (h.checkVisibility({ visibilityProperty: true })) w.words.push(h.textContent!);
      requestAnimationFrame(look);
    };
    look();
  });
  for (const { path } of LOCKED) {
    await page.goto(path);
    await inside(page).waitFor();
    await twoFrames(page);
    const { jumps, words } = await page.evaluate(() => {
      const { jumps, words } = window as unknown as { jumps: number; words: string[] };
      return { jumps, words };
    });
    expect(words, path).toEqual([]);
    expect(jumps, path).toBeLessThan(0.1);
  }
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
    await expect(links).toHaveText(['Guitar Fretboard', 'Interval Map, needs sign-in', 'Chord Lookup, needs sign-in', 'Fretboard Trainer, needs sign-in', 'Ear Training, needs sign-in', 'Jam Mode, needs sign-in', 'Strobe Tuner, needs sign-in', 'Metronome, needs sign-in', 'All tools']);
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
  await links.filter({ hasText: 'Fretboard Trainer' }).click();
  await expect(page).toHaveURL(/fretboard-trainer/);
});

test('Theory comes before Tools, in the top bar and in the footer', async ({ page }) => {
  await page.goto('');
  await expect(page.locator('header nav summary')).toHaveText(['Theory', 'Tools']);
  await page.goto('tools/');
  await expect(page.locator('footer nav p')).toHaveText(['Theory', 'Tools']);
});

test('only the Guitar Fretboard is open to everyone', () => {
  expect(sections.flatMap((s) => s.pages.filter((p) => !p.locked).map((p) => p.name))).toEqual(['Guitar Fretboard']);
});

for (const { path, name } of LOCKED)
  test(`${name} shows nothing but the sign-in until someone approved is in`, async ({ page }) => {
    const seen = () => page.locator('main').innerText();
    await page.goto(path);
    await expect(page.getByRole('heading', { name: 'For approved people only' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
    await expect(inside(page)).toHaveCount(0);
    expect((await seen()).split(/\s+/).length).toBeLessThan(40);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');

    await signInAs(page, newEmail());
    await expect(page.getByRole('heading', { name: "You’re not on the list yet" })).toBeVisible();
    await expect(inside(page)).toHaveCount(0);
    await expect(page.locator('html')).not.toHaveAttribute('data-inside'); // so the padlocks stay shut
    expect((await seen()).split(/\s+/).length).toBeLessThan(80);
  });

for (const [what, files] of [['its own script', 'harmonizer.*.js'], ['a script that it imports', 'gate.*.js']])
  test(`a locked page without ${what} opens by itself once that is there`, async ({ page }) => {
    let missed = 0;
    await page.route(`**/_astro/${files}`, (r) => (missed++, r.fulfill({ status: 404, contentType: 'text/html', body: 'Page not found' })));
    await page.goto('theory/harmonizer/');
    await page.evaluate(() => history.replaceState({ moved: 5 }, '')); // Chord Progressions keeps its place there
    await expect(page.locator('#gate-note')).toContainText('This is taking longer than usual.');
    await expect.poll(() => missed).toBeGreaterThan(1); // it looked, and stayed
    expect(await page.evaluate(() => performance.getEntriesByType('navigation').map((n) => (n as PerformanceNavigationTiming).type))).toEqual(['navigate']);
    await page.unroute(`**/_astro/${files}`);
    await expect(signIn(page)).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('#gate-note')).toBeEmpty();
    expect(await page.evaluate(() => history.state.moved)).toBe(5);
    problems = problems.filter((p) => !p.includes('404')); // the ones made here
  });

test('a locked page that keeps failing loads itself again three times, and then stops', async ({ page }) => {
  await page.clock.install();
  let loads = 0;
  page.on('load', () => loads++);
  // the script seems to be there when the page looks, and still doesn't load
  await page.route('**/_astro/gate.*.js', (r) => r.fulfill({ status: r.request().method() === 'HEAD' ? 200 : 404, body: '' }));
  await page.goto('theory/harmonizer/');
  for (const n of [2, 3, 4]) {
    await page.clock.runFor(50_000);
    await expect.poll(() => loads).toBe(n);
  }
  await page.clock.runFor(5 * 60_000);
  await expect(page.locator('#gate-note')).toContainText('load the page again');
  expect(loads).toBe(4);
  problems = problems.filter((p) => !p.includes('404'));
});

test('locked pages stay out of the sitemap, and closed without JavaScript', async ({ browser, request, page }) => {
  await page.goto('');
  const map = await (await request.get(new URL('sitemap-0.xml', page.url()).href)).text();
  expect(map).toContain('/tools/guitar-fretboard/');
  for (const { path } of [...LOCKED, { path: 'settings/' }]) expect(map).not.toContain(path);
  const plain = await browser.newContext({ javaScriptEnabled: false });
  const without = await plain.newPage();
  for (const { path } of LOCKED) {
    await without.goto(new URL(path, page.url()).href);
    await expect(without.locator('noscript p')).toBeInViewport(); // Playwright's getByText passes over a noscript
    await expect(without.locator('#inside')).toBeHidden();
  }
  await without.goto(new URL('settings/', page.url()).href);
  await expect(without.locator('noscript p')).toBeVisible();
  await expect(without.getByRole('button')).toHaveCount(0);
  await expect(without.locator('#account-menu')).toBeHidden();
  await plain.close();
});

test('padlocks open for someone who is approved, and close when they sign out', async ({ page }) => {
  const locked = page.locator('main').getByText('needs sign-in');
  for (const { id, pages } of sections) {
    await page.goto(`${id}/`);
    await expect(locked).toHaveCount(pages.filter((p) => p.locked).length);
  }
  await openLocked(page, LOCKED[0].path);
  await page.goto('tools/');
  await expect(page.locator('main .padlock').first()).toBeVisible();
  for (const words of await locked.all()) await expect(words).toBeHidden();
  await page.goto(LOCKED[1].path); // still signed in there
  await inside(page).waitFor();
  await logOut(page);
  await expect(signIn(page)).toBeVisible();
  await page.goto('tools/');
  await expect(locked.first()).toBeVisible();
});

test.describe('home page', () => {
  const strings = (page: Page) => page.locator('#strings canvas');
  /** Opens the page with the strings moving, in a small window that even a machine without a graphics chip can keep up with. */
  const open = async (page: Page) => {
    test.slow();
    await page.setViewportSize({ width: 480, height: 400 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('');
  };
  /** Whether the picture changes within a number of frames, or ever. It waits for frames, not for seconds. */
  const changes = (page: Page, frames = Infinity) =>
    strings(page).evaluate(async (canvas: HTMLCanvasElement, frames) => {
      const small = new OffscreenCanvas(96, 64).getContext('2d', { willReadFrequently: true })!;
      const look = () =>
        new Promise<string>((done) =>
          requestAnimationFrame(() => {
            small.clearRect(0, 0, 96, 64);
            small.drawImage(canvas, 0, 0, 96, 64);
            done(small.getImageData(0, 0, 96, 64).data.join());
          }),
        );
      const first = await look();
      for (let i = 0; i < frames; i++) if ((await look()) !== first) return true;
      return false;
    }, frames);
  // how much of the picture is strings, with the words over it out of the way
  const drawn = async (page: Page) => {
    await page.addStyleTag({ content: 'header, h1, #strings-hold { visibility: hidden !important }' });
    const shot = (await strings(page).screenshot()).toString('base64');
    return page.evaluate(async (data) => {
      const img = new Image();
      img.src = `data:image/png;base64,${data}`;
      await img.decode();
      const c = new OffscreenCanvas(img.width, img.height).getContext('2d')!;
      c.drawImage(img, 0, 0);
      const { data: px } = c.getImageData(0, 0, img.width, img.height);
      let n = 0;
      for (let i = 0; i < px.length; i += 4) if (Math.abs(px[i] - px[0]) + Math.abs(px[i + 1] - px[1]) + Math.abs(px[i + 2] - px[2]) > 40) n++;
      return n / (px.length / 4);
    }, shot);
  };

  test('is the strings and three words, and makes no sound', async ({ page }) => {
    const audio: string[] = [];
    page.on('request', (r) => r.url().includes('/audio/') && audio.push(r.url()));
    await open(page);
    await expect(page.locator('main')).toHaveText('Know every note');
    await expect(page.locator('main a')).toHaveCount(0);
    expect(await changes(page)).toBe(true);
    expect(audio).toEqual([]);
  });

  test('fills the screen of a phone, down to its edge', async ({ page }) => {
    for (const [width, height] of [[390, 664], [360, 640], [844, 390], [1280, 800]]) {
      await page.setViewportSize({ width, height });
      await page.goto('');
      const end = await strings(page).evaluate((c) => c.closest('#strings')!.getBoundingClientRect().bottom + scrollY);
      expect(Math.abs(end - height), `${width} by ${height}`).toBeLessThanOrEqual(1);
    }
  });

  test('can be paused and played', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Pause the animation' }).click();
    await page.mouse.move(5, 5);
    expect(await changes(page, 3)).toBe(false);
    await page.getByRole('button', { name: 'Play the animation' }).click();
    expect(await changes(page)).toBe(true);
  });

  test('holds a still picture for people who ask for less motion', async ({ page }) => {
    await page.goto('');
    await expect(page.getByRole('button', { name: 'Play the animation' })).toBeVisible();
    expect(await changes(page, 3)).toBe(false);
    expect(await drawn(page)).toBeGreaterThan(0.07);
  });

  test('has a picture without WebGL', async ({ page }) => {
    await page.addInitScript(() => {
      const real = HTMLCanvasElement.prototype.getContext as (...a: unknown[]) => unknown;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
        return kind === 'webgl2' ? null : real.call(this, kind, ...rest);
      } as typeof HTMLCanvasElement.prototype.getContext;
    });
    await page.goto('');
    await expect(page.locator('#strings-hold')).toBeHidden();
    expect(await drawn(page)).toBeGreaterThan(0.07);
  });
});

test('has its own icon in every format browsers ask for', async ({ page, request }) => {
  await page.goto('');
  const icons = await page.$$eval('link[rel="icon"], link[rel="apple-touch-icon"]', (els) => els.map((e) => (e as HTMLLinkElement).href));
  expect(icons.map((u) => u.split('/').at(-1))).toEqual(['favicon.ico', 'icon.svg', 'apple-touch-icon.png']);
  const starts = [[0, 0, 1, 0], [...Buffer.from('<svg')], [0x89, 0x50, 0x4e, 0x47]];
  for (const [i, u] of icons.entries()) expect([...(await (await request.get(u)).body()).subarray(0, 4)], u).toEqual(starts[i]);
});
