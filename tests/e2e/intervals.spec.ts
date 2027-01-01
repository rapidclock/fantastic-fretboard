import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { inside, openLocked } from './pretend';
import { expectNotes, listen } from './sounds';

const PATH = 'theory/intervals/';
const open = (page: Page, hash = '') => openLocked(page, PATH + hash);
const column = (page: Page, step: number) => page.locator(`#iv-names [data-step="${step}"]`);
const steps = (page: Page) => page.locator('#iv-steps');
const key = (page: Page, note: string) => page.locator('#iv-keys').getByRole('radio', { name: note, exact: true }).click({ force: true });
const choice = (page: Page, name: string) => page.locator('#inside').getByRole('radio', { name, exact: true }).click({ force: true });
const button = (page: Page, name: string) => page.locator('#inside').getByRole('button', { name, exact: true });
/** The two name cards: "minor 3rd: C D E♭". */
const cards = (page: Page, id = 'iv-cards') => page.locator(`#${id} .name`).evaluateAll((all) => all.map((c) => `${c.querySelector('h3')!.textContent}: ${[...c.querySelectorAll('.letters span:not(.one)')].map((s) => s.firstChild!.textContent).join(' ')}`));
const ask = (page: Page, level: string) => page.locator('#iv-scale .ask').filter({ hasText: level });
const settled = (page: Page) => page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
/** Two frames later everything that follows the width is drawn again. */
const drawn = (page: Page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

test.use({ contextOptions: { reducedMotion: 'reduce' } });
let problems: string[];
test.beforeEach(async ({ page }) => {
  problems = [];
  page.on('pageerror', (e) => problems.push(String(e)));
  await listen(page);
});
test.afterEach(() => expect(problems).toEqual([]));

test('explains and plays an interval, with both of its names', async ({ page }) => {
  await open(page);
  await expect(page.locator('#iv-names .col')).toHaveCount(13);
  await expect(page.locator('#iv-names .nm b')).toHaveText(['P1', 'd2', 'm2', 'A1', 'M2', 'd3', 'm3', 'A2', 'M3', 'd4', 'P4', 'A3', 'A4', 'd5', 'P5', 'd6', 'm6', 'A5', 'M6', 'd7', 'm7', 'A6', 'M7', 'd8', 'P8', 'A7']);
  await column(page, 8).click();
  await expectNotes(page, [48, 56]);
  await expect(column(page, 8)).toHaveAttribute('aria-pressed', 'true');
  await expect(column(page, 8)).toHaveAccessibleName('8 half steps: minor 6th or augmented 5th');
  await expect(steps(page)).toHaveText('8 half steps');
  await expect(page.locator('#iv-same')).toHaveText('C up to A♭, or C up to G♯.');
  await expect(page.locator('#iv-feel')).toHaveText('Soft consonance');
  await expect(page.locator('#iv-tune-name')).toHaveText('Sweet Caroline, Neil Diamond, the chorus');
  await expect(page.locator('#iv-words mark')).toHaveCount(2);
  expect(await cards(page)).toEqual(['minor 6th: C D E F G A♭', 'augmented 5th: C D E F G♯']);
  await expect(page).toHaveURL(/#interval=C-8$/);

  await button(page, 'High to low').click();
  await expectNotes(page, [56, 48]);
  await button(page, 'Together').click();
  await expectNotes(page, [48, 56], true);

  // from the scale of consonance too
  await page.locator('#iv-scale').getByRole('button', { name: 'perfect 5th' }).click();
  await expect(steps(page)).toHaveText('7 half steps');
  await expectNotes(page, [48, 55]);

  // another root changes the notes without a sound
  await key(page, 'D sharp or E flat');
  await expect(page.locator('#iv-same')).toHaveText('E♭ up to B♭, or E♭ up to C♭♭.');
  await button(page, 'Write it as D♯').click();
  await expect(page.locator('#iv-same')).toContainText('D♯ up to A♯');
  await button(page, 'Low to high').click();
  await expectNotes(page, [51, 58]);
  await page.reload();
  await inside(page).waitFor();
  await expect(page.locator('#iv-same')).toContainText('D♯ up to A♯');
});

test('swaps the notes, and adds an octave', async ({ page }) => {
  await open(page, '#interval=C-4');
  await expect(page.locator('#iv-swap-says')).toHaveText('Move C up an octave. Now E is the low note, and the interval is a minor 6th.');
  await expect(page.locator('#iv-nine')).toContainText('(3 + 6)');
  await page.locator('#iv-before').click();
  await expectNotes(page, [48, 52]);
  await page.locator('#iv-after').click();
  await expectNotes(page, [52, 60]);

  await expect(page.locator('#iv-wider-says')).toContainText('a major 3rd becomes a major 10th');
  const link = page.locator('#iv-wider-go');
  const place = () => link.evaluate((e) => Math.round(e.getBoundingClientRect().top));
  await link.evaluate((e) => e.scrollIntoView({ block: 'center' }));
  const before = await place();
  await link.click();
  await expect(steps(page)).toHaveText('16 half steps');
  await drawn(page);
  expect(Math.abs((await place()) - before)).toBeLessThan(3); // it stays under the finger
  await expect(page.locator('#iv-width').getByRole('radio', { name: 'Past the octave' })).toBeChecked();
  await expectNotes(page, [48, 64]);
  await expect(page).toHaveURL(/#interval=C-16$/);
  await column(page, 2).click();
  await expectNotes(page, [48, 62]);
  await expect(page.locator('#iv-in-chord')).toContainText('9');
  await page.locator('#iv-wider-go').click();
  await expect(steps(page)).toHaveText('2 half steps');
  await expectNotes(page, [48, 50]);
});

test('swaps the notes of a wide interval without its extra octave', async ({ page }) => {
  await open(page, '#interval=C-15');
  const says = page.locator('#iv-swap-says');
  await expect(says).toHaveText('Without the extra octave it is a minor 3rd. Move C up an octave. Now E♭ is the low note, and the interval is a major 6th.');
  await page.locator('#iv-after').click();
  await expectNotes(page, [51, 60]);
  await column(page, 12).click();
  await expectNotes(page, [48, 72]);
  await expect(says).toHaveText('Without the extra octave it is an octave. Move the low C up an octave. Both notes are now the same: a unison.');
  // the first one past the octave is the octave itself
  await column(page, 0).click();
  await expectNotes(page, [48, 60]);
  await expect(says).toHaveText('Move the low C up an octave. Both notes are now the same: a unison.');
  await expect(page.locator('#iv-nine')).toContainText('(8 + 1), the half steps to 12 (12 + 0)');
  await page.locator('#iv-before').click();
  await expectNotes(page, [48, 60]);
  await expect(page.locator('#iv-tune-row')).toBeHidden(); // no tune is that wide
});

test('shows and plays its shapes on the neck, and leads to the Interval Map', async ({ page }) => {
  await open(page, '#interval=C-7');
  const shapes = page.locator('#iv-shapes .card');
  await expect(shapes).toHaveCount(5);
  await shapes.first().click();
  await expect(shapes.first()).toHaveAttribute('aria-pressed', 'true');
  await expectNotes(page, [46, 53]); // the power chord from fret 6: A string, fret 8
  await expect(shapes.nth(3)).toContainText('G to B'); // the B string is tuned a half step closer
  await expect(shapes.nth(3)).toContainText('one fret higher');
  await shapes.nth(3).click();
  await expectNotes(page, [61, 68]);
  await choice(page, 'Skip 1');
  await expect(shapes).toHaveCount(4);
  await shapes.first().click();
  await expectNotes(page, [46, 53]); // the same pitch, two strings away
  await page.getByRole('link', { name: 'See it on the Interval Map' }).click();
  await inside(page).waitFor();
  await expect(page).toHaveURL(/tools\/interval-map\/#map=C-0\.7$/);
  await expect(page.locator('#map-strip [aria-pressed="true"] em')).toHaveText(['C', 'G']);
});

test('a card explains each level of consonance, with examples to hear', async ({ page, isMobile }) => {
  await open(page);
  const card = page.locator('#tip-1');
  const label = ask(page, 'Depends on the');
  const press = isMobile ? label.tap.bind(label) : label.hover.bind(label);
  await expect(card).toBeHidden();
  await press();
  await expect(card).toBeVisible();
  await expect(label).toHaveAttribute('aria-expanded', 'true');
  await expect(card.locator('.title')).toHaveText('Perfect 4th');
  await expect(card).toContainText('In Csus4, F wants to move down to E.');

  // the sus4 chord note by note, then the major chord it leads to
  await card.getByRole('button', { name: 'Play tense' }).click();
  await expect(card.locator('.now').first()).toBeVisible();
  await expectNotes(page, [48, 53, 55, 48, 52, 55]);
  await card.getByRole('button', { name: 'Play stable' }).click();
  await expectNotes(page, [48, 52, 55, 60]);
  await expect(card).toBeVisible();
  await expect(card.locator('.now')).toHaveCount(0, { timeout: 15_000 }); // no note stays lit

  if (isMobile) {
    await label.tap();
    await expect(card).toBeHidden();
    await label.tap();
    const { width, height } = page.viewportSize()!;
    await page.setViewportSize({ width, height: height + 60 }); // the browser's bar goes away while scrolling
    await drawn(page);
    await expect(card).toBeVisible();
    await page.locator('#iv-steps').tap();
    await expect(card).toBeHidden();
    return;
  }
  await page.mouse.move(2, 2);
  await expect(card).toBeHidden();
  await page.locator('#iv-scale').getByRole('button', { name: 'perfect 4th' }).focus();
  await page.keyboard.press('Tab');
  await expect(label).toBeFocused();
  await expect(card).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(card.getByRole('button', { name: 'Play tense' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
  await expect(label).toBeFocused();
});

test('a card opens by touch on an iPhone, where a press says that it came from a mouse, and stays open under a mouse that says nothing', async ({ page, isMobile }) => {
  // WebKit bug 282988, and Safari before 18.2
  await page.addInitScript((says) => {
    const real = Object.getOwnPropertyDescriptor(PointerEvent.prototype, 'pointerType')!;
    Object.defineProperty(PointerEvent.prototype, 'pointerType', { get(this: PointerEvent) { return this.type === 'click' ? says : real.get!.call(this); } });
  }, isMobile ? 'mouse' : '');
  await open(page);
  const card = page.locator('#tip-0');
  const label = page.locator('#iv-scale .ask').first();
  if (isMobile) {
    await label.tap();
    await expect(card).toBeVisible();
    await label.tap();
    await expect(card).toBeHidden();
    return;
  }
  await label.hover();
  await expect(card).toBeVisible();
  await label.click();
  await expect(card).toBeVisible();
});

test('a card that closes stops its example', async ({ page, isMobile }) => {
  await open(page);
  const card = page.locator('#tip-1');
  const label = ask(page, 'Depends on the');
  if (isMobile) await label.tap();
  else await label.hover();
  const play = card.getByRole('button', { name: 'Play tense' });
  if (isMobile) await play.tap();
  else await play.click();
  await expect(card.locator('.now')).toHaveCount(1);
  if (isMobile) await page.locator('#iv-steps').tap();
  else await page.mouse.move(2, 2);
  await expect(card).toBeHidden();
  await expect(card.locator('.now')).toHaveCount(0);
  const count = () => page.evaluate(() => (window as unknown as { heard: number[] }).heard.length);
  const soFar = await count();
  expect(soFar).toBeLessThan(4);
  await page.waitForTimeout(1500); // the next three notes would have come by now
  expect(await count()).toBe(soFar);
});

test('every card fits on the screen, in any key', async ({ page, isMobile }) => {
  await open(page);
  for (const root of ['C', 'Gs']) {
    await page.evaluate((r) => (location.hash = `#interval=${r}-3`), root); // no click, or the mouse would rest on a label of the phone
    for (const width of isMobile ? [320, 393] : [634, 927, 1280]) {
      await page.setViewportSize({ width, height: 850 });
      await drawn(page);
      for (let i = 0; i < 6; i++) {
        const label = page.locator('#iv-scale .ask').nth(i);
        await page.keyboard.press('Escape'); // a card can lie over the next label
        await label.evaluate((e) => e.scrollIntoView({ block: 'center' }));
        if (isMobile) await label.tap();
        else await label.hover();
        const card = page.locator(`#tip-${i}`);
        await expect(card).toBeVisible();
        const sides = await card.evaluate((c) => {
          const { left, right } = c.getBoundingClientRect();
          const cut = [...c.querySelectorAll<HTMLElement>('.notes > *, button')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent);
          return { fits: left >= 0 && right <= document.documentElement.clientWidth && document.documentElement.scrollWidth <= innerWidth, cut };
        });
        expect(sides, `card ${i} at ${width}`).toEqual({ fits: true, cut: [] });
      }
    }
  }
});

test('on a phone, the page moves so that all of a card can be read', async ({ page, isMobile }) => {
  test.skip(!isMobile);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await page.setViewportSize({ width: 393, height: 659 });
  await drawn(page);
  for (const [i, from] of [[1, 250], [3, 300], [4, 420]]) {
    const label = page.locator('#iv-scale .ask').nth(i);
    await page.keyboard.press('Escape');
    await label.evaluate((e, y) => scrollBy({ top: e.getBoundingClientRect().top - y, behavior: 'instant' }), from);
    await label.tap();
    const { top, bottom } = await page.locator(`#tip-${i}`).evaluate((c) => c.getBoundingClientRect());
    expect(top, `card ${i}`).toBeGreaterThanOrEqual(0);
    expect(bottom, `card ${i}`).toBeLessThanOrEqual(659);
  }
});

test('the longest names fit on the narrowest phone', async ({ page, isMobile }) => {
  test.skip(!isMobile);
  await open(page);
  await page.setViewportSize({ width: 320, height: 568 });
  for (const [hash, name] of [['Cb-Cs', 'doubly augmented unison'], ['Cs-Cb', 'doubly diminished octave'], ['C-Ds', 'augmented 2nd'], ['C-Fs', 'augmented 4th']]) {
    await page.evaluate((h) => (location.hash = `#pair=${h}`), hash);
    await expect(page.locator('#pair-name')).toHaveText(name);
    await drawn(page);
    const right = await page.locator('#pair-name').evaluate((e) => {
      const words = document.createRange();
      words.selectNodeContents(e);
      return words.getBoundingClientRect().right;
    });
    expect(right, name).toBeLessThanOrEqual(320 - 12);
  }
});

test('names any two notes', async ({ page }) => {
  await open(page);
  await choice(page, 'Name any two notes');
  await expect(page.locator('#iv-all')).toBeHidden();
  const name = page.locator('#pair-name');
  await expect(name).toHaveText('minor 6th'); // E up to C
  await expect(page.locator('#pair-says')).toHaveText('C is 8 half steps above the root, E.');
  await expect(page).toHaveURL(/#pair=E-C$/);
  await page.locator('#pair-up').click();
  await expectNotes(page, [52, 60]);
  await page.locator('#pair-swap').click();
  await expect(name).toHaveText('major 3rd');
  await expectNotes(page, [48, 52]);

  const pick = (id: string, name: string) => page.locator(`#${id}`).getByRole('radio', { name, exact: true }).click({ force: true });
  await pick('to-letter', 'D');
  await pick('to-sign', 'sharp');
  await expect(name).toHaveText('augmented 2nd');
  await expect(page.locator('#pair-says')).toHaveText('D♯ is 3 half steps above the root, C.');
  expect(await cards(page, 'pair-cards')).toEqual(['augmented 2nd: C D♯', 'minor 3rd: C D E♭']);
  await expect(page).toHaveURL(/#pair=C-Ds$/);
  await pick('from-letter', 'B');
  await pick('from-sign', 'sharp');
  await pick('to-letter', 'C');
  await pick('to-sign', 'natural');
  await expect(name).toHaveText('diminished 2nd');
  await expect(page.locator('#pair-says')).toHaveText('C sounds the same as the root, B♯.');

  await page.evaluate(() => (location.hash = '#pair=A-Fs'));
  await expect(name).toHaveText('major 6th');
  await button(page, 'See it among all intervals').click();
  await expect(page.locator('#iv-two')).toBeHidden();
  await expect(steps(page)).toHaveText('9 half steps');
  await expect(page.locator('#iv-same')).toContainText('A up to F♯');
  await expect(page.locator('#iv-view').getByRole('radio', { name: 'All intervals' })).toBeFocused();
});

test('ignores an address it can’t read', async ({ page }) => {
  await open(page, '#interval=Q-99');
  await expect(steps(page)).toHaveText('3 half steps');
  await page.evaluate(() => (location.hash = '#interval=Bb-6'));
  await expect(page.locator('#iv-same')).toHaveText('B♭ up to E, or B♭ up to F♭.');
  await page.evaluate(() => (location.hash = '#interval=Bb-25'));
  await expect(page.locator('#iv-same')).toHaveText('B♭ up to E, or B♭ up to F♭.');
});

for (const width of [320, 375, 393, 634, 768, 927, 1024, 1280])
  test(`stays still and holds all its words, from any root and for any interval, at ${width}`, async ({ page, isMobile }) => {
    test.skip(isMobile !== width < 500);
    await open(page);
    await page.setViewportSize({ width, height: 900 });
    await drawn(page);
    const { bad, moved } = await page.evaluate(() => {
      const bad = new Set<string>();
      const places: Record<string, Set<number>> = {};
      const one = <T extends Element>(q: string) => document.querySelector<T>(q)!;
      const inside = (what: string, inner: DOMRect, outer: DOMRect) => (inner.left < outer.left - 1 || inner.right > outer.right + 1) && bad.add(what);
      for (const input of document.querySelectorAll<HTMLInputElement>('#iv-keys input'))
        for (const wide of ['0', '1']) {
          input.click();
          one<HTMLInputElement>(`#iv-width input[value="${wide}"]`).click();
          for (let step = 0; step < 13; step++) {
            one<HTMLElement>(`#iv-names [data-step="${step}"]`).click();
            const at = `${one('#iv-key-root').textContent} ${step}${wide === '1' ? ' wide' : ''}`;
            // in a narrow window the name cards are as high as their words, so what is below them may move, and past the octave there is no tune
            for (const id of ['iv-names', 'iv-steps', 'iv-scale', 'iv-cards', ...(innerWidth > 900 ? ['iv-strings'] : [])]) (places[innerWidth > 760 ? id : `${id} ${wide}`] ??= new Set()).add(Math.round(one(`#${id}`).getBoundingClientRect().top + scrollY));
            if (document.documentElement.scrollWidth > innerWidth) bad.add(`${at}: too wide`);
            for (const e of document.querySelectorAll('.letters span:not(.one), .chip, .sound b, .ladder span, dd')) {
              const words = document.createRange();
              words.selectNodeContents(e);
              inside(`${at}: ${e.className} ${e.textContent}`, words.getBoundingClientRect(), e.getBoundingClientRect());
            }
            for (const mark of document.querySelectorAll(`:is(#iv-string, #iv-swap, #iv-wider${innerWidth > 760 ? ', #iv-shapes' : ''}) .nk-interval`)) for (const t of mark.querySelectorAll('text')) inside(`${at}: dot ${t.textContent}`, t.getBoundingClientRect(), mark.querySelector('.nk-dot')!.getBoundingClientRect());
            const tune = one('#iv-words').getBoundingClientRect();
            if (tune.right > innerWidth) bad.add(`${at}: tune`);
          }
        }
      return { bad: [...bad].slice(0, 8), moved: Object.entries(places).filter(([, tops]) => tops.size > 1).map(([id, tops]) => `${id} ${[...tops].join(' ')}`) };
    });
    expect({ bad, moved }, `at ${width}`).toEqual({ bad: [], moved: [] });
  });

for (const colorScheme of ['light', 'dark'] as const)
  test(`is accessible and fits in ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await open(page);
    const size = page.viewportSize()!;
    for (const view of ['#interval=C-3', '#interval=Gb-18', '#interval=Gs-8', '#pair=Gb-As']) {
      await page.evaluate((h) => (location.hash = h), view);
      await expect(page.locator(view.startsWith('#pair') ? '#iv-two' : '#iv-all')).toBeVisible();
      if (view === '#interval=C-3') await ask(page, 'Neutral or').focus(); // with a card open
      await settled(page);
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.html.slice(0, 160)).join(' | ')}`), view).toEqual([]);
      for (const width of [320, 390, 634, 820, 1000, 1280, 2560]) {
        await page.setViewportSize({ width, height: 800 });
        await drawn(page);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${view} at ${width}`).toBeLessThanOrEqual(0);
      }
      await page.setViewportSize(size);
    }
  });
