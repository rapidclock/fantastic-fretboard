import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { inside, onlineChoices, openLocked } from './pretend';
import { expectNotes, listen } from './sounds';
import { spoken } from '../../src/lib/harmony/notes';

const PATH = 'tools/interval-map/';
const open = (page: Page, hash = '') => openLocked(page, PATH + hash);
const marks = (page: Page) => page.locator('#map-neck .nk-mark');
/** "1-3" is the A string at fret 3. */
const spot = (page: Page, at: string) => page.locator(`#map-neck .nk-mark[data-at="${at}"]`);
const press = (page: Page, at: string) => spot(page, at).click();
const cell = (page: Page, step: number) => page.locator(`#map-strip [data-step="${step}"]`);
const quick = (page: Page, name: string) => page.locator('#map-presets').getByRole('button', { name, exact: true });
const key = (page: Page, note: string) => page.locator('#map-keys').getByRole('radio', { name: note, exact: true }).click({ force: true });
const choice = (page: Page, name: string) => page.locator('#inside').getByRole('radio', { name, exact: true }).click({ force: true });
const button = (page: Page, name: string) => page.locator('#map-says').getByRole('button', { name, exact: true });
const title = (page: Page) => page.locator('#map-says h2');
const words = (page: Page) => page.locator('#map-says .words p');
/** The rings around the two chosen notes, and the arrow between them. */
const joined = (page: Page) => page.locator('#map-neck .pair').evaluate((g) => `${g.querySelectorAll('circle, rect').length} rings, ${g.querySelectorAll('.tip').length} arrow`);
/** The root inside the first ring, and what it says. */
const start = (page: Page) =>
  page.locator('#map-neck').evaluate((neck) => {
    const middle = (el: Element) => {
      const { x, y, width, height } = el.getBoundingClientRect();
      return [x + width / 2, y + height / 2];
    };
    const [x, y] = middle(neck.querySelector('.pair rect')!);
    const at = [...neck.querySelectorAll<SVGElement>('.nk-mark')].find((m) => {
      const [a, b] = middle(m.querySelector('.nk-dot')!);
      return Math.hypot(a - x, b - y) < 2;
    });
    return at ? `${at.dataset.at} ${at.querySelector('text')!.textContent}` : 'nowhere';
  });

test.use({ contextOptions: { reducedMotion: 'reduce' } });
let problems: string[];
test.beforeEach(async ({ page }) => {
  problems = [];
  page.on('pageerror', (e) => problems.push(String(e)));
  await listen(page);
});
test.afterEach(() => expect(problems).toEqual([]));

test('shows every interval from a root, without a key and in one', async ({ page }) => {
  await open(page);
  await expect(page.locator('#map-keys').getByRole('radio', { name: 'Generic' })).toBeChecked();
  await expect(marks(page)).toHaveCount(6 * 13);
  await expect(page.locator('#map-neck .i1.is-chosen')).toHaveCount(1);
  await expect(page.locator('#map-strip b')).toHaveText(['1', '♭2', '2', '♭3', '3', '4', '♯4/♭5', '5', '♭6', '6', '♭7', '7']);
  await expect(spot(page, '0-8')).toHaveAttribute('aria-label', '1, the root, low E string, on the root’s fret');
  await expect(spot(page, '1-3')).toHaveAttribute('aria-label', '1, the root, A string, 5 frets lower');
  await page.locator('#map-strings').getByRole('radio', { name: 'D', exact: true }).click({ force: true }); // the root on another string
  await expect(spot(page, '2-8')).toHaveClass(/i1.*is-chosen/);

  await key(page, 'A');
  await expect(page).toHaveURL(/#map=A$/);
  await expect(marks(page)).toHaveCount(6 * 13);
  // every A is a box in the color of the root, and nothing else is
  await expect(page.locator('#map-neck .i1:has(rect.nk-dot) .nk-two:first-of-type')).toHaveText(Array(7).fill('A'));
  expect(await page.locator('#map-neck .i1').evaluateAll((all) => all.map((m) => (m as HTMLElement).dataset.at).sort().join(' '))).toBe('0-5 1-0 1-12 2-7 3-2 4-10 5-5');
  await expect(page.locator('#map-strip em')).toHaveText(['A', 'B♭', 'B', 'C', 'C♯', 'D', 'D♯/E♭', 'E', 'F', 'F♯', 'G', 'G♯']);
  await expect(spot(page, '4-4').locator('text')).toHaveText(['D♯', '♯4', 'E♭', '♭5']); // the tritone has both of its names
  await expect(spot(page, '4-4')).toHaveAttribute('aria-label', 'D sharp, sharp 4 or E flat, flat 5, tritone, B string, fret 4');

  // what the dots say
  await choice(page, 'Notes');
  await expect(spot(page, '1-3').locator('text')).toHaveText('C');
  await expect(spot(page, '4-4').locator('text')).toHaveText(['D♯', 'E♭']);
  await choice(page, 'Intervals');
  await expect(spot(page, '1-3').locator('text')).toHaveText('♭3');
  await expect(spot(page, '4-4').locator('text')).toHaveText(['♯4', '♭5']);
});

test('keeps the last root and what the dots say in the account', async ({ page }) => {
  const { uid } = await open(page);
  await key(page, 'C sharp or D flat');
  await choice(page, 'Notes');
  await expect.poll(async () => { const c = await onlineChoices(uid); return `${c['map.root']} ${c['map.dots']}`; }).toBe('C♯ notes');
  await page.goto('about:blank');
  await page.goto(PATH);
  await inside(page).waitFor();
  await expect(page).toHaveURL(/#map=Cs$/);
  await expect(page.locator('#map-dots').getByRole('radio', { name: 'Notes' })).toBeChecked();
  await expect(spot(page, '1-4').locator('text')).toHaveText('C♯');
  await page.getByRole('button', { name: 'Write it as D♭' }).click();
  await expect(spot(page, '1-4').locator('text')).toHaveText('D♭');

  // and where intervals start
  await choice(page, 'Any note');
  await page.reload();
  await inside(page).waitFor();
  await expect(page.locator('#map-start').getByRole('radio', { name: 'Any note' })).toBeChecked();
  await expect(page.locator('#map-says')).toHaveText('Press the start, then the end.');
});

test('shows only the intervals that are wanted', async ({ page }) => {
  await open(page, '#map=C');
  await quick(page, '1 3 5').click();
  await expect(page).toHaveURL(/#map=C-0\.4\.7$/);
  await expect(quick(page, '1 3 5')).toHaveAttribute('aria-pressed', 'true');
  const notes = () => marks(page).locator('.nk-two:first-of-type').allTextContents().then((t) => [...new Set(t)].sort().join(' '));
  expect(await notes()).toBe('C E G');
  await cell(page, 10).press('Enter');
  expect(await notes()).toBe('B♭ C E G');
  await expect(cell(page, 10)).toBeFocused();
  await expect(cell(page, 10)).toHaveAttribute('aria-pressed', 'true');
  await expect(cell(page, 10)).toHaveAccessibleName('minor 7th, B flat');
  await expect(page.locator('#map-presets [aria-pressed="true"]')).toHaveCount(0);
  await page.reload();
  await inside(page).waitFor();
  expect(await notes()).toBe('B♭ C E G');

  // a note that is hidden can't stay chosen
  await press(page, '3-0');
  await expect(title(page)).toHaveText('perfect 5th');
  await cell(page, 7).click();
  await expect(title(page)).toHaveText('Start: C');
  await quick(page, 'All').click();
  await expect(marks(page)).toHaveCount(6 * 13);
  await expect(words(page)).toHaveText('Press any note. Another red square moves the start.');
  await cell(page, 0).click();
  await expect(words(page)).toHaveText('Press any note.'); // there are no red squares now

  // but the root that intervals start from
  await expect(page.locator('#map-neck .i1')).toHaveCount(1);
  await expect(page.locator('#map-neck .i1')).toHaveClass(/is-start/);
  expect(await start(page)).toBe('0-8 C');
  await press(page, '3-0');
  await expect(words(page)).toHaveText('C up to G, 7 half steps.');
  await choice(page, 'Any note');
  await expect(page.locator('#map-neck .i1')).toHaveCount(0);
  await choice(page, 'Root');
  await quick(page, 'Only the root').click();
  await expect(words(page)).toHaveText('Another red square moves the start.');
  await cell(page, 0).click();
  await expect(page.locator('#map-says')).toHaveText('Nothing is shown.');
});

test('the next root keeps the name it has on the neck, if it can', async ({ page }) => {
  await open(page, '#map=E');
  await press(page, '3-1');
  await expect(words(page)).toContainText('E up to G♯');
  await button(page, 'Make G♯ the root').click();
  await expect(title(page)).toHaveText('Start: G♯');
  await press(page, '1-3'); // B♯, which is no root
  await expect(words(page)).toContainText('B♯');
  await button(page, 'Make C the root').click();
  await press(page, '1-4');
  await button(page, 'Make D♭ the root').click();
  await expect(title(page)).toHaveText('Start: D♭');
  // a tritone has two names there, and the next map is easier to read from one of them
  for (const [root, next] of [['E', 'B♭'], ['A', 'E♭'], ['D', 'A♭']]) {
    await page.goto(`tools/interval-map/#map=${root}`);
    await marks(page).and(page.locator('[aria-label*="tritone"]')).first().press('Enter');
    await expect(button(page, `Make ${next} the root`)).toBeVisible();
  }
});

test('on a phone, the neck shows at once, and what is said about a note never covers it', async ({ page, isMobile }) => {
  test.skip(!isMobile);
  await open(page, '#map=C');
  await page.setViewportSize({ width: 393, height: 659 });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  const box = (what: string) => page.locator(what).evaluate((e) => (({ top, bottom }) => ({ top, bottom }))(e.getBoundingClientRect()));
  const note = (at: string) => box(`#map-neck .nk-mark[data-at="${at}"] .nk-dot`);
  expect((await note('0-0')).bottom).toBeLessThan(659);
  expect((await box('#map-says')).top).toBeGreaterThan(659);
  for (const at of ['2-0', '1-2', '4-5', '3-7', '5-12']) {
    // the lowest row in view, as far as the words leave one
    await page.evaluate(([y]) => scrollBy({ top: y, behavior: 'instant' }), [(await note(at)).bottom - Math.min(659, (await box('#map-says')).top) + 2]);
    await press(page, at);
    await expect(button(page, 'Clear')).toBeVisible();
    const [dot, says] = [await note(at), await box('#map-says')];
    expect(says.bottom, at).toBeLessThanOrEqual(660);
    expect(dot.bottom, at).toBeLessThan(says.top);
    expect(dot.top, at).toBeGreaterThan(0);
  }
  // the smallest windows too
  await page.setViewportSize({ width: 320, height: 454 });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await button(page, 'Clear').click();
  await page.evaluate(([y]) => scrollBy({ top: y, behavior: 'instant' }), [(await note('3-7')).top - 120]);
  await press(page, '3-7');
  expect((await box('#map-says h2')).bottom).toBeLessThan(454);
  expect((await note('3-7')).bottom).toBeLessThan((await box('#map-says')).top);
  // on its side there is no room for both: the words stay below the neck, and the page moves up to the name of the interval
  await page.setViewportSize({ width: 734, height: 343 });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await button(page, 'Clear').click();
  await page.evaluate(([y]) => scrollBy({ top: y, behavior: 'instant' }), [(await box('#map-neck')).bottom - 340]);
  await press(page, '3-7');
  expect((await box('#map-says')).top).toBeGreaterThanOrEqual((await box('#map-neck')).bottom);
  expect((await box('#map-says h2')).bottom).toBeLessThan(343);
  expect((await note('3-7')).top).toBeGreaterThan(0);
});

test('plays one note after the other on a slow connection too', async ({ page }) => {
  let wait = 0;
  await page.route('**/audio/notes/*.mp3', async (route) => {
    await new Promise((done) => setTimeout(done, (wait += 250))); // each clip takes longer than the one before
    await route.continue();
  });
  await open(page, '#map=C');
  await press(page, '2-2');
  await expect.poll(() => page.evaluate(() => (window as unknown as { heard: number[] }).heard.length)).toBe(2);
  const [first, second] = await page.evaluate(() => (window as unknown as { moments: number[] }).moments);
  expect(second - first).toBeGreaterThan(400);
  await expectNotes(page, [48, 52]);
  // clips that don't arrive in time are replaced by a string that the page makes itself
  wait = 60_000;
  await press(page, '4-5');
  await expectNotes(page, [48, 64]);
});

test('the neck stays in its place, whatever the root and however it is written', async ({ page, isMobile }) => {
  await open(page);
  for (const width of isMobile ? [320, 360, 390, 430] : [634, 761, 927, 1000, 1200, 1280, 1330, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const tops = await page.evaluate(async () => {
      const found = new Set<number>();
      const look = () => found.add(Math.round(document.getElementById('map-neck')!.getBoundingClientRect().top + scrollY));
      const other = document.getElementById('map-respell')!;
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      for (const input of document.querySelectorAll<HTMLInputElement>('#map-keys input')) {
        input.click();
        look();
        if (!other.checkVisibility({ visibilityProperty: true })) continue;
        other.click();
        look();
      }
      return [...found];
    });
    expect(tops, `at ${width}`).toHaveLength(1);
  }
});

test('starts on the low E string, whatever the root', async ({ page }) => {
  await open(page);
  await expect(page.locator('#map-strings').getByRole('radio', { name: 'low E', exact: true })).toBeChecked();
  expect(await start(page)).toBe('0-8 1');
  const found = [];
  for (const note of ['E', 'F', 'F sharp or G flat', 'G', 'G sharp or A flat', 'A', 'A sharp or B flat', 'B', 'C', 'C sharp or D flat', 'D', 'D sharp or E flat']) {
    await key(page, note);
    found.push(await start(page));
  }
  expect(found).toEqual(['0-0 E', '0-1 F', '0-2 F♯', '0-3 G', '0-4 A♭', '0-5 A', '0-6 B♭', '0-7 B', '0-8 C', '0-9 C♯', '0-10 D', '0-11 E♭']);
});

test('leaves the start where someone put it', async ({ page }) => {
  await open(page, '#map=Cs');
  await press(page, '2-11'); // another C♯
  expect(await start(page)).toBe('2-11 C♯');
  await page.getByRole('button', { name: 'Write it as D♭' }).click();
  expect(await start(page)).toBe('2-11 D♭');
  await press(page, '3-10');
  await expect(title(page)).toHaveText('major 3rd');
  await cell(page, 4).click(); // hides the note at the end
  await expect(title(page)).toHaveText('Start: D♭');
  expect(await start(page)).toBe('2-11 D♭');
  await key(page, 'C'); // another root starts on the low E string again
  expect(await start(page)).toBe('0-8 C');
});

test('starts at the root, and another red square moves the start', async ({ page }) => {
  await open(page, '#map=C');
  await expect(title(page)).toHaveText('Start: C');
  expect(await joined(page)).toBe('1 rings, 0 arrow');
  await press(page, '2-2');
  await expect(title(page)).toHaveText('major 3rd');
  await expect(words(page)).toHaveText('C up to E, 4 half steps.');
  expect(await joined(page)).toBe('2 rings, 1 arrow');
  await expectNotes(page, [48, 52]);
  await button(page, 'Play again').click();
  await expectNotes(page, [48, 52]);

  // below the root the distance and the name of the dot are two things
  await press(page, '1-2');
  await expect(title(page)).toHaveText('minor 2nd');
  await expect(words(page)).toHaveText('C down to B, 1 half step. Counted up, B is the major 7th of C.');
  await expectNotes(page, [48, 47]);
  // past the octave
  await press(page, '4-4');
  await expect(title(page)).toHaveText('minor 10th');
  await expect(words(page)).toHaveText('C up to E♭, 15 half steps. That is an octave and a minor 3rd.');
  await expectNotes(page, [48, 63]);
  await press(page, '3-11');
  await expect(title(page)).toHaveText(/tritone/);
  await expectNotes(page, [48, 66]);
  await press(page, '2-4');
  await expect(title(page)).toHaveText('tritone');
  await expect(words(page)).toHaveText('C up to F♯ or G♭, 6 half steps. An augmented 4th or a diminished 5th.');
  await expectNotes(page, [48, 54]);

  // going down, the two names of the tritone trade places: C is a diminished 5th above F♯
  await press(page, '0-2');
  await expect(title(page)).toHaveText('tritone');
  await expect(words(page)).toHaveText('C down to F♯ or G♭, 6 half steps. A diminished 5th or an augmented 4th.');
  await expectNotes(page, [48, 42]);

  // moving the start makes no sound: the next two notes are the first that are heard
  await press(page, '3-5');
  await expect(title(page)).toHaveText('Start: C');
  expect(await joined(page)).toBe('1 rings, 0 arrow');
  await press(page, '4-8');
  await expect(title(page)).toHaveText('perfect 5th');
  await expectNotes(page, [60, 67]);
  await page.keyboard.press('Escape');
  await expect(title(page)).toHaveText('Start: C');

  // the note at the end can be the next root
  await press(page, '2-2');
  await expectNotes(page, [48, 52]);
  await button(page, 'Make E the root').click();
  await expect(page).toHaveURL(/#map=E$/);
  await expect(title(page)).toHaveText('Start: E');
});

test('measures any two notes, and is silent until both are chosen', async ({ page }) => {
  await open(page, '#map=A');
  await choice(page, 'Any note');
  await expect(page.locator('#map-says')).toHaveText('Press the start, then the end.');
  await press(page, '1-2');
  await expect(title(page)).toHaveText('Start: B');
  await press(page, '1-2'); // the start again takes it off
  await expect(page.locator('#map-says')).toHaveText('Press the start, then the end.');
  await press(page, '1-2');
  await press(page, '2-1'); // the tritone of A, but from B it is a D♯
  await expect(title(page)).toHaveText('major 3rd');
  await expect(words(page)).toHaveText('B up to D♯, 4 half steps.');
  await expectNotes(page, [47, 51]);
  await press(page, '2-2'); // a third press starts again
  await expect(title(page)).toHaveText('Start: E');
  await button(page, 'Clear').click();
  await expect(page.locator('#map-says')).toHaveText('Press the start, then the end.');
  await press(page, '3-0');
  await press(page, '2-5');
  await expect(title(page)).toHaveText('same note');
  await expect(words(page)).toHaveText('The same pitch in another place.');
  await expectNotes(page, [55, 55]);
});

test('names intervals without a key', async ({ page }) => {
  await open(page);
  await expect(title(page)).toHaveText('Start: the root');
  await press(page, '2-9');
  await expect(title(page)).toHaveText('major 7th');
  await expect(words(page)).toHaveText('1 up to 7, 11 half steps.');
  await expectNotes(page, [48, 59]); // as if the root was on fret 8 of the low E string
  await press(page, '0-5');
  await expect(title(page)).toHaveText('minor 3rd');
  await expect(words(page)).toHaveText('1 down to 6, 3 half steps. Counted up, it is the major 6th.');
});

test('opens where an address points, and ignores what it can’t read', async ({ page }) => {
  await open(page, '#map=Fs-0.3.7');
  await expect(page.locator('#map-strip [aria-pressed="true"] em')).toHaveText(['F♯', 'A', 'C♯']);
  await page.evaluate(() => (location.hash = '#map=Bb'));
  await expect(page.locator('#map-strip em').first()).toHaveText('B♭');
  await page.evaluate(() => (location.hash = '#map=H-99'));
  await expect(page.locator('#map-strip em').first()).toHaveText('B♭');
});

test('works from the keyboard', async ({ page, isMobile }) => {
  test.skip(isMobile);
  await open(page, '#map=C');
  await page.locator('#map-neck [tabindex="0"]').focus();
  const at = await page.evaluate(() => (document.activeElement as HTMLElement).dataset.at);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => (document.activeElement as HTMLElement).dataset.at)).toBe(at!.replace(/\d+$/, (f) => String(Number(f) + 2)));
  await expect(button(page, 'Clear')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(title(page)).toHaveText('Start: C');

  // a button that goes away gives the focus back to the neck
  const isOnNeck = () => page.evaluate(() => !!document.activeElement?.closest('#map-neck'));
  for (const name of ['Clear', 'Make G the root']) {
    await page.locator('#map-neck [tabindex="0"]').focus();
    if (name !== 'Clear') await press(page, '3-0');
    else await page.keyboard.press('Enter');
    await button(page, name).focus();
    await page.keyboard.press('Enter');
    await expect(button(page, name)).toHaveCount(0);
    expect(await isOnNeck(), name).toBe(true);
  }

  // Escape closes an open menu and leaves the two notes
  await press(page, '3-4');
  await expect(title(page)).toHaveText('major 10th');
  await page.locator('header summary').filter({ hasText: 'Theory' }).press('Enter');
  await expect(page.locator('header details[open]')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('header details[open]')).toHaveCount(0);
  await expect(title(page)).toHaveText('major 10th');
});

for (const colorScheme of ['light', 'dark'] as const)
  test(`is accessible, fits and keeps the tritone inside its fret in ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await open(page);
    const size = page.viewportSize()!;
    for (const view of ['#map=generic', '#map=Gb', '#map=Gs-0.3.4.6.10.11']) {
      await page.evaluate((h) => (location.hash = h), view);
      await expect(page.locator('#map-strip em')).toHaveCount(view === '#map=generic' ? 0 : 12);
      await spot(page, view === '#map=generic' ? '2-8' : '2-3').or(marks(page).nth(5)).first().click();
      await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
      // this rule can't see that the "flat" in a dot's label is its ♭, so the dots are checked by hand below
      const RULE = 'label-content-name-mismatch';
      const all = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).disableRules(RULE).analyze();
      const labels = await new AxeBuilder({ page }).withRules(RULE).exclude('#map-neck').analyze();
      const violations = [...all.violations, ...labels.violations];
      const dots = await marks(page).evaluateAll((every) => every.map((m) => ({ label: m.getAttribute('aria-label')!, written: [...m.querySelectorAll('text')].map((t) => t.textContent!) })));
      for (const { label, written } of dots) {
        const said = written.map(spoken);
        const wanted = written.length === 4 ? `${said[0]}, ${said[1]} or ${said[2]}, ${said[3]}` : view === '#map=generic' && written.length === 2 ? said.join(' or ') : said.join(', ');
        expect(label.startsWith(`${wanted}, `), `"${label}" says ${wanted}`).toBe(true);
      }
      expect(violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.html.slice(0, 160)).join(' | ')}`), view).toEqual([]);
      for (const width of [320, 360, 390, 634, 820, 1000, 1280, 2560]) {
        await page.setViewportSize({ width, height: 800 });
        // two frames later everything that follows the width is drawn again
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
        const out = await page.evaluate(() => {
          const bad: string[] = [];
          if (document.documentElement.scrollWidth > innerWidth) bad.push('the page is too wide');
          const dots = [...document.querySelectorAll('#map-neck .nk-dot')].map((d) => ({ at: (d.parentElement as HTMLElement).dataset.at, box: d.getBoundingClientRect() }));
          for (const [i, a] of dots.entries())
            for (const b of dots.slice(i + 1)) if (Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left) > 0.5 && Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top) > 0.5) bad.push(`${a.at} touches ${b.at}`);
          for (const text of document.querySelectorAll('#map-neck .nk-mark text')) {
            const [t, d] = [text.getBoundingClientRect(), text.parentElement!.querySelector('.nk-dot')!.getBoundingClientRect()];
            if (t.left < d.left || t.right > d.right) bad.push(`${text.textContent} sticks out`);
          }
          for (const word of document.querySelectorAll<HTMLElement>('#map-strip .cell :is(b, span, em)')) {
            if (!word.checkVisibility() || word.classList.contains('sr-only')) continue;
            const range = document.createRange();
            range.selectNodeContents(word);
            const [t, c] = [range.getBoundingClientRect(), word.closest('.cell')!.getBoundingClientRect()];
            if (t.left < c.left + 4 || t.right > c.right - 4) bad.push(`${word.textContent} lies on the rim of its tile`);
          }
          return bad.slice(0, 5);
        });
        expect(out, `${view} at ${width}`).toEqual([]);
      }
      await page.setViewportSize(size);
    }
  });
