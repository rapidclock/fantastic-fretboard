import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { deleteAccount, inside, logOut, newEmail, onlineChoices, onlineProgress, openLocked, openTrainer, saved, setOnlineProgress, signInAs } from './pretend';
import { expectNotes, listen } from './sounds';

const PATH = 'tools/chord-lookup/';
const open = (page: Page, hash = '', email?: string) => openLocked(page, PATH + hash, email);
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const name = (page: Page) => page.locator('#chord-name [aria-hidden]');
const formula = (page: Page, id = 'formula') => page.locator(`#${id} .tone`).evaluateAll((all) => all.map((t) => `${t.querySelector('b')!.textContent} ${t.querySelector('span')!.textContent}`).join(', '));
const cards = (page: Page) => page.locator('#shapes .shape');
const place = (page: Page) => page.locator('.cc-place');
/** Presses a spot on the neck of the reverse lookup. */
const put = (page: Page, spot: string) => page.locator(`#lookup-neck .nk-press[data-s="${spot[0]}"][data-f="${spot.slice(2)}"]`).click();
/** The name as written, or the question while there are no notes. */
const guess = (page: Page) => page.locator('#guess [aria-hidden], #guess:not(:has(*))');
const others = (page: Page) => page.locator('#others .name');
/** On a phone the kinds of chord are folded away. */
async function pick(page: Page, kind: string) {
  const fold = page.locator('#kinds-fold summary');
  if (await fold.isVisible()) await fold.click();
  await page.locator('#kinds').getByRole('radio', { name: kind, exact: true }).click({ force: true });
}
/** So are the bass notes. */
async function pickBass(page: Page, note: string) {
  const fold = page.locator('#bass-fold summary');
  if (await fold.isVisible()) await fold.click();
  await page.locator('#bass label').filter({ has: page.getByText(note, { exact: true }) }).click();
}
/** "G up to B, major 3rd, 4 half steps" for each bracket, by its first note. */
const brackets = (page: Page, view = 'chart') => page.locator(`#${view} .bracket .sr-only`).allTextContents().then((t) => t.sort());
const bracket = (page: Page, words: string, view = 'chart') => page.locator(`#${view} .bracket`).filter({ hasText: words });
const tone = (page: Page, name: string, view = 'chart') => page.locator(`#${view} .tone`).filter({ hasText: name });
/** The two notes of an interval, as "string-fret", from the lowest string up. */
const places = (page: Page, isMobile: boolean) => marked(page, isMobile).evaluateAll((all) => all.map((m) => `${(m as SVGElement).dataset.at}${m.matches('.nk-ghost, .nk-ghost-root, .cb-ghost') ? ' hollow' : ''}`).sort());
/** What is marked on the neck, or on the songbook drawing of a phone. */
const marked = (page: Page, isMobile: boolean) => page.locator(isMobile ? '#stepper .cb-dot.chosen' : '#chart-neck .nk-mark.chosen');
const root = (page: Page, note: string) => page.locator('#roots').getByRole('radio', { name: note, exact: true }).click({ force: true });

test.use({ contextOptions: { reducedMotion: 'reduce' } });
let problems: string[];
test.beforeEach(({ page }) => {
  problems = [];
  page.on('pageerror', (e) => problems.push(String(e)));
});
test.afterEach(() => expect(problems).toEqual([]));

test('shows any chord with its formula, its notes and its shapes', async ({ page }) => {
  await open(page);
  await expect(name(page)).toHaveText('C');
  expect(await formula(page)).toBe('1 C, 3 E, 5 G');
  await expect(place(page)).toContainText('Open chord, frets 1 to 3');

  await root(page, 'G');
  await pick(page, 'minor 7');
  await expect(name(page)).toHaveText('Gm7');
  expect(await formula(page)).toBe('1 G, ♭3 B♭, 5 D, ♭7 F');
  await expect(page.locator('#shapes h3').filter({ hasText: 'Root on the' })).toHaveText(['Root on the low E string', 'Root on the A string', 'Root on the D string']);
  await expect(page).toHaveURL(/#chord=G-m7$/);
  if (await page.locator('#kinds-fold').isVisible()) await expect(page.locator('#kinds')).toBeHidden(); // folded away again

  // a chord with two names, and the way to switch
  await root(page, 'C sharp or D flat');
  await expect(name(page)).toHaveText('C♯m7');
  await button(page, 'Write it as D♭m7').click();
  await expect(name(page)).toHaveText('D♭m7');
  expect(await formula(page)).toBe('1 D♭, ♭3 F♭, 5 A♭, ♭7 C♭');
});

test('names the interval from one note to each of the others', async ({ page, isMobile }) => {
  await listen(page);
  await open(page, '#chord=G-7');
  const fromRoot = ['G up to B, major 3rd, 4 half steps', 'G up to D, perfect 5th, 7 half steps', 'G up to F, minor 7th, 10 half steps'];
  expect(await brackets(page)).toEqual(fromRoot);
  for (const words of ['maj 3rd', '5th', 'min 7th']) await expect(page.locator('#chart .bracket > span').getByText(words, { exact: true })).toBeVisible();
  await expect(page.locator('#formula .root')).toHaveAccessibleName('1, G');

  // another note shows its own, without a sound
  await tone(page, '5, D').click();
  await expect(tone(page, '5, D')).toHaveAttribute('aria-pressed', 'true');
  expect(await brackets(page)).toEqual(['B up to D, minor 3rd, 3 half steps', 'D up to F, minor 3rd, 3 half steps', 'G up to D, perfect 5th, 7 half steps']);
  // two notes of the open G7 are a 5th apart, and are marked
  await bracket(page, 'G up to D').click();
  await expectNotes(page, [43, 50]);
  await expect(bracket(page, 'G up to D')).toHaveClass(/lit/);
  expect(await places(page, isMobile)).toEqual(['0-3', '2-0']);
  if (!isMobile) await expect(page.locator('#chart-neck .pair .tip')).toHaveCount(1);
  // the F of this shape is an octave too high, so the right one is drawn hollow. D stays the same D
  await bracket(page, 'D up to F').click();
  await expectNotes(page, [50, 53]);
  expect(await places(page, isMobile)).toEqual(['2-0', '2-3 hollow']);
  if (!isMobile) await expect(page.locator('#chart-neck .pair .tip')).toHaveCount(1);

  // three ways back to the root
  await button(page, 'Back to the root').click();
  expect(await brackets(page)).toEqual(fromRoot);
  await expect(tone(page, '1, G')).toBeFocused();
  await expect(marked(page, isMobile)).toHaveCount(0);
  await tone(page, '3, B').click();
  await expect(tone(page, '3, B')).toHaveAttribute('aria-pressed', 'true');
  await tone(page, '3, B').click();
  expect(await brackets(page)).toEqual(fromRoot);
  await tone(page, 'flat 7, F').click();
  await page.keyboard.press('Escape');
  expect(await brackets(page)).toEqual(fromRoot);
  await expect(button(page, 'Back to the root')).toHaveCount(0);

  // another shape keeps the two notes, another chord starts at its root
  await bracket(page, 'G up to D').click();
  await cards(page).nth(3).click();
  await expect(bracket(page, 'G up to D')).toHaveClass(/lit/);
  await pick(page, 'minor 7');
  await expect(page.locator('#chart .lit')).toHaveCount(0);
  expect(await brackets(page)).toEqual(['G up to B flat, minor 3rd, 3 half steps', 'G up to D, perfect 5th, 7 half steps', 'G up to F, minor 7th, 10 half steps']);
});

test('plays all intervals of a note from the same place', async ({ page, isMobile }) => {
  await listen(page);
  await open(page, '#chord=Bbb-aug');
  // two of its notes are the root. Both intervals fit above the one on the G string
  await bracket(page, 'up to D flat').click();
  await expectNotes(page, [57, 61]);
  expect(await places(page, isMobile)).toEqual(['3-2', '4-2']);
  await bracket(page, 'up to F').click();
  await expectNotes(page, [57, 65]);
  expect(await places(page, isMobile)).toEqual(['3-2', '5-1']);
  // from another note as well
  await tone(page, '3, D flat').click();
  await bracket(page, 'D flat up to F').click();
  await expectNotes(page, [61, 65]);
  expect(await places(page, isMobile)).toEqual(['4-2', '5-1']);
  await bracket(page, 'up to D flat').click();
  await expectNotes(page, [57, 61]);
  await page.keyboard.press('Escape');
  expect(await places(page, isMobile)).toEqual([]);

  // a root on the highest string has no room above it: the same root an octave lower, drawn hollow
  await page.evaluate(() => (location.hash = '#inversions=C-m'));
  await expect(name(page)).toHaveText('Cm');
  await page.getByRole('button', { name: /^C minor over E flat.*not played, not played, not played, fret 8, fret 8, fret 8/ }).click();
  await expectNotes(page, [63, 67, 72]);
  await bracket(page, 'C up to E flat').click();
  await expectNotes(page, [60, 63]);
  expect(await places(page, isMobile)).toEqual(['2-10 hollow', '3-8']);
  await bracket(page, 'C up to G').click();
  await expectNotes(page, [60, 67]);
  expect(await places(page, isMobile)).toEqual(['2-10 hollow', '4-8']);

  // the A of this one is above fret 15, so the neck gets longer
  await page.evaluate(() => (location.hash = '#chord=C-maj13-Db'));
  await expect(name(page)).toHaveText('Cmaj13/D♭');
  await bracket(page, 'C up to A').click();
  await expectNotes(page, [60, 81]);
  expect(await places(page, isMobile)).toEqual(['2-10', '5-17 hollow']);
  await page.keyboard.press('Escape');
  await expect(page.locator('#chart-neck .nk-num').last()).toHaveText('15');
});

test('draws a note that is not in the shape, and nothing moves for it', async ({ page, isMobile }) => {
  await open(page, '#chord=C-9');
  const size = () => page.locator(isMobile ? '#stepper .box' : '#chart-neck').evaluate((e) => [e.getBoundingClientRect(), document.querySelector('#strum')!.getBoundingClientRect()].map(({ x, y, width, height }) => [x, y + scrollY, width, height].map(Math.round).join()));
  for (const [i, card] of (await cards(page).all()).entries()) {
    if (i % 3) continue;
    await card.evaluate((c) => (c as HTMLElement).click());
    const before = await size();
    for (const words of ['C up to E', 'C up to G', 'C up to B flat', 'C up to D']) {
      await bracket(page, words).evaluate((b) => (b as HTMLElement).click());
      expect(await places(page, isMobile), `shape ${i + 1}, ${words}`).toHaveLength(2);
      expect(await size(), `shape ${i + 1}, ${words}`).toEqual(before);
    }
    await page.keyboard.press('Escape');
    expect(await size(), `shape ${i + 1}`).toEqual(before);
    await expect(page.locator('#chart-neck .nk-ghost, #chart-neck .nk-ghost-root, #stepper .cb-ghost')).toHaveCount(0);
  }
});

test('names intervals of altered chords and from a bass outside the chord', async ({ page }) => {
  await listen(page);
  await open(page, '#chord=C-7s9');
  expect(await brackets(page)).toContain('C up to D sharp, augmented 9th, 15 half steps, sounds like a minor 10th');
  await page.evaluate(() => (location.hash = '#chord=C-7s5'));
  await expect(name(page)).toHaveText('C7♯5');
  expect(await brackets(page)).toContain('C up to G sharp, augmented 5th, 8 half steps, sounds like a minor 6th');
  await page.evaluate(() => (location.hash = '#chord=D-maj-E'));
  await expect(name(page)).toHaveText('D/E');
  // the bass sounds below all of the chord, so the interval is counted up from it
  expect(await brackets(page)).toEqual(['D up to A, perfect 5th, 7 half steps', 'D up to F sharp, major 3rd, 4 half steps', 'E up to D, minor 7th, 10 half steps']);
  await bracket(page, 'E up to D').click();
  await expectNotes(page, [40, 50]); // the lowest E and the open D
});

test('works the brackets from the keyboard', async ({ page, isMobile }) => {
  test.skip(isMobile);
  await listen(page);
  await open(page, '#chord=C-maj');
  await tone(page, '1, C').focus();
  await page.keyboard.press('Tab');
  await expect(tone(page, '3, E')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(tone(page, '3, E')).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(page.locator('#chart .bracket:focus')).toHaveCount(1);
  const said = await page.locator('#chart .bracket:focus .sr-only').textContent();
  await page.keyboard.press('Enter');
  await expectNotes(page, said!.startsWith('C up to E') ? [48, 52] : [52, 55]);
  await expect(page.locator('#chart .bracket.lit:focus')).toHaveCount(1); // the focus stays on it
  // back to the root: a button that goes away gives the focus to the first note
  await page.locator('#chart .undo').focus();
  await page.setViewportSize({ width: 1100, height: 800 }); // drawn again for another width
  await expect(page.locator('#chart .undo')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#chart .undo')).toHaveCount(0);
  await expect(tone(page, '1, C')).toBeFocused();
  await tone(page, '3, E').press('Enter');
  await bracket(page, 'E up to G').focus();
  await page.keyboard.press('Escape');
  await expect(page.locator('#chart .bracket').filter({ hasText: 'C up to' })).toHaveCount(2);
  expect(await page.evaluate(() => !!document.activeElement?.closest('#chart-spelled'))).toBe(true);
});

/** The card about a bracket, line by line. */
const card = (page: Page, view = 'chart') => page.locator(`#${view} .about`);
const cardSays = (page: Page, view = 'chart') => card(page, view).evaluate((c) => [c.querySelector('.chip')!, ...c.querySelectorAll('.what, .feel')].map((e) => (e as HTMLElement).innerText.replace(/\n+/g, ' / ')));

test('says in a card what an interval is and how consonant it sounds', async ({ page, isMobile }) => {
  await listen(page);
  await open(page, '#chord=G-7');
  await expect(card(page)).toBeHidden();
  const label = (words: string) => bracket(page, words).locator('span[aria-hidden]');
  const show = (words: string) => (isMobile ? label(words).tap() : label(words).hover());
  await show('G up to D');
  await expect(card(page)).toBeVisible();
  expect(await cardSays(page)).toEqual(['P5', 'perfect 5th / G up to D, 7 half steps', 'Open consonance / Smooth and hollow.']);
  await expect(bracket(page, 'G up to D')).not.toHaveAttribute('title'); // or the browser's own box comes on top
  await expect(bracket(page, 'G up to D')).toHaveAccessibleDescription('Open consonance. Smooth and hollow.');
  if (isMobile) await expectNotes(page, [43, 50]); // a tap also plays the two notes
  await show('G up to F');
  await expect.poll(() => cardSays(page)).toEqual(['m7', 'minor 7th / G up to F, 10 half steps', 'Mild dissonance / A gentle rub.']);
  // further to the right for a rougher sound
  const spot = () => card(page).locator('.scale i').evaluate((i) => parseFloat((i as HTMLElement).style.left));
  const rough = await spot();
  await show('G up to B');
  await expect.poll(() => cardSays(page)).toEqual(['M3', 'major 3rd / G up to B, 4 half steps', 'Soft consonance / Smooth and full.']);
  expect(await spot()).toBeLessThan(rough);

  if (isMobile) {
    // and marks them. The card stays until the next tap elsewhere
    expect(await places(page, true)).toEqual(['0-3', '1-2']);
    await page.locator('#stepper .cc-place').tap();
    await expect(card(page)).toBeHidden();
    await expect(bracket(page, 'G up to B')).toHaveClass(/lit/);
  } else {
    // the mouse can go to the card, and a press keeps it open
    await card(page).hover();
    await page.waitForTimeout(400);
    await expect(card(page)).toBeVisible();
    await label('G up to B').click();
    await expect(bracket(page, 'G up to B')).toHaveClass(/lit/);
    await expect(card(page)).toBeVisible();
    await page.mouse.move(5, 5);
    await expect(card(page)).toBeHidden();
  }

  // a 4th depends on the bass, and theory calls a smooth sound dissonant if its name is diminished
  await page.evaluate(() => (location.hash = '#chord=C-sus4'));
  await expect(name(page)).toHaveText('Csus4');
  await expect(card(page)).toBeHidden();
  await show('C up to F');
  await expect.poll(() => cardSays(page)).toEqual(['P4', 'perfect 4th / C up to F, 5 half steps', 'Depends on the bass / Tense when C is the bass, stable when the bass is a lower note.']);
  await page.evaluate(() => (location.hash = '#chord=C-dim7'));
  await expect(name(page)).toHaveText('Cdim7');
  await expect(card(page)).toBeHidden();
  await show('9 half steps');
  await expect.poll(() => cardSays(page)).toEqual(['d7', 'diminished 7th / C up to B♭♭, 9 half steps / Sounds like a major 6th', 'Soft consonance / Smooth and full. In theory it counts as dissonant.']);
});

test('gives a slow mouse the time to reach the card', async ({ page, isMobile }) => {
  test.skip(isMobile);
  await open(page, '#chord=C-maj13');
  for (const width of [800, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const label = bracket(page, 'C up to A').locator('span[aria-hidden]');
    await label.hover();
    await expect.poll(async () => (await card(page).isVisible()) && (await cardSays(page))[0]).toBe('M13');
    const middle = async (part: Locator) => part.boundingBox().then((b) => [b!.x + b!.width / 2, b!.y + b!.height / 2]);
    const [from, to] = [await middle(label), await middle(card(page))];
    // over the other brackets and the notes, for about a second
    for (let i = 1; i <= 50; i++) {
      await page.mouse.move(from[0] + ((to[0] - from[0]) * i) / 50, from[1] + ((to[1] - from[1]) * i) / 50);
      await page.waitForTimeout(20);
    }
    await page.waitForTimeout(400);
    await expect(card(page), `at ${width}`).toBeVisible();
    expect((await cardSays(page))[0], `at ${width}`).toBe('M13');
    await page.mouse.move(5, 5);
    await expect(card(page)).toBeHidden();
  }
});

test('a tap on the card only puts it away, and a swipe leaves it', async ({ page, isMobile }) => {
  test.skip(!isMobile);
  await open(page, '#chord=C-dim7');
  await bracket(page, '9 half steps').locator('span[aria-hidden]').tap();
  await expect(card(page)).toBeVisible();
  await card(page).dispatchEvent('pointerdown', { pointerType: 'touch' });
  await page.locator('#stepper').dispatchEvent('pointerdown', { pointerType: 'touch' });
  await page.locator('#stepper').dispatchEvent('pointercancel', { pointerType: 'touch' });
  await expect(card(page)).toBeVisible();
  await card(page).tap({ position: { x: 30, y: 15 } }); // the buttons for the root are below it
  await expect(card(page)).toBeHidden();
  await expect(name(page)).toHaveText('Cdim7');
  await expect(page).toHaveURL(/#chord=C-dim7$/);
  await expect(page.locator('details[name="picking"][open]')).toHaveCount(0);
});

test('keeps the card inside the window on a scrolled page', async ({ page, isMobile }) => {
  await open(page, '#chord=C-dim7');
  for (const [width, height] of isMobile ? [[390, 664], [844, 390], [750, 342]] : [[1000, 700], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    for (const down of [0, 90, 180, 270]) {
      const out = await page.evaluate(async (down) => {
        document.querySelector<HTMLElement>('#chart .bracket')!.click();
        scrollTo(0, down);
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        document.querySelectorAll<HTMLElement>('#chart .bracket')[1].click();
        const { top, bottom } = document.querySelector('#chart .about')!.getBoundingClientRect();
        return Math.max(-top, bottom - innerHeight);
      }, down);
      expect(out, `${width} by ${height}, scrolled by ${down}`).toBeLessThanOrEqual(0);
    }
  }
});

test('opens the card about an interval from the keyboard, and Escape closes it', async ({ page, isMobile }) => {
  test.skip(isMobile);
  await open(page, '#chord=C-maj');
  await tone(page, '5, G').focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('#chart .bracket:focus')).toHaveCount(1);
  await expect(card(page)).toBeVisible();
  const [first] = await cardSays(page);
  // Enter plays it, and the card stays
  await page.keyboard.press('Enter');
  await expect(page.locator('#chart .bracket.lit:focus')).toHaveCount(1);
  await expect(card(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(card(page)).toBeHidden();
  await expect(page.locator('#chart .lit')).toHaveCount(0);
  await expect(page.locator('#chart .bracket:focus')).toHaveCount(1);
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(card(page)).toBeVisible();
  expect((await cardSays(page))[0]).toBe(first);
  await page.keyboard.press('Shift+Tab');
  await expect(tone(page, '5, G')).toBeFocused();
  await expect(card(page)).toBeHidden();
  // also right after a press on an empty place took the focus away
  await page.keyboard.press('Tab');
  await expect(card(page)).toBeVisible();
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await expect(card(page)).toBeHidden();
  await page.locator('#chart .bracket').first().focus();
  await expect(card(page)).toBeVisible();
});

for (const view of ['chart', 'reverse'] as const)
  test(`the card covers no note, no bracket and no neck: ${view}`, async ({ page, isMobile }) => {
    await open(page, view === 'chart' ? '#chord=C-maj' : '#notes=x-3-2-3-1-0');
    await expect(page.locator(`#${view}`)).toBeVisible();
    for (const width of isMobile ? [320, 412, 700] : [800, 927, 1000, 1200, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const bad = await page.evaluate(async (view) => {
        const all = <T extends HTMLElement>(q: string) => [...document.querySelectorAll<T>(`#${view} ${q}`)];
        const gap = (a: DOMRect, b: DOMRect) => Math.max(b.left - a.right, a.left - b.right, b.top - a.bottom, a.top - b.bottom);
        const bad: string[] = [];
        for (const chord of view === 'chart' ? ['C-maj', 'C-dim7', 'Fs-7s5b9', 'C-maj13', 'Cs-mmaj9-A'] : ['x-3-2-3-1-0', 'x-3-4-2-4-x', 'x-3-2-1-1-0']) {
          location.hash = view === 'chart' ? `#chord=${chord}` : `#notes=${chord}`;
          for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
          for (let from = 0; from < all('.tone').length; from++) {
            if (from) all('.tone')[from].click();
            for (const { key } of all('.bracket').map((b) => ({ ...b.dataset }))) {
              all(`.bracket[data-key="${key}"]`)[0].click();
              const [about] = all('.about');
              const box = about.getBoundingClientRect();
              const what = `${chord} ${key}`;
              if (!box.height || about.scrollWidth > about.clientWidth) bad.push(`${what}: not shown whole`);
              if (box.left < 0 || box.top < 0 || box.right > document.documentElement.clientWidth) bad.push(`${what}: off the page`);
              for (const [kind, q] of [['a note', '.tone'], ['a bracket', '.bracket > span'], ['the neck', view === 'reverse' ? '#lookup-neck' : innerWidth > 760 ? '#chart-neck' : '#stepper']])
                for (const other of all(q)) if (gap(box, other.getBoundingClientRect()) < 0) bad.push(`${what}: covers ${kind}`);
            }
          }
          all('.tone')[0].click();
        }
        return bad;
      }, view);
      expect(bad, `at ${width}`).toEqual([]);
    }
  });

test('leaves out the second note of an interval once another chord or view is chosen', async ({ page }) => {
  await listen(page);
  await open(page, '#chord=C-maj');
  await bracket(page, 'C up to G').click();
  await expectNotes(page, [48, 55]);
  for (const hash of ['#chord=D-maj', '#notes']) {
    await page.evaluate((h) => {
      const heard = (window as unknown as { heard: number[] }).heard;
      document.querySelector<HTMLElement>('#chart .bracket')!.click();
      const wait = () => (heard.length ? (location.hash = h) : requestAnimationFrame(wait));
      wait();
    }, hash);
    await expect(page).toHaveURL(new RegExp(hash));
    await page.waitForTimeout(1200); // twice as long as it takes to the second note
    expect(await page.evaluate(() => (window as unknown as { heard: number[] }).heard.splice(0).length), hash).toBe(1);
  }
});

/** Goes through chords and notes, and reports what touches, sticks out or moves. */
const tour = (page: Page, view: 'chart' | 'reverse') =>
  page.evaluate(async (view) => {
    const all = <T extends HTMLElement>(q: string) => [...document.querySelectorAll<T>(`#${view} ${q}`)];
    const frame = () => new Promise(requestAnimationFrame);
    const bad: string[] = [];
    const places: Record<string, number[]> = { left: [], top: [], neck: [] };
    const gap = (a: DOMRect, b: DOMRect) => Math.max(b.left - a.right, a.left - b.right, b.top - a.bottom, a.top - b.bottom);
    const neck = all(view === 'reverse' ? '#lookup-neck' : innerWidth > 760 ? '#chart-neck' : '#stepper')[0];
    function look(what: string) {
      const tones = all('.tone').map((t) => t.getBoundingClientRect());
      const labels = all('.bracket > span:not(.sr-only)').map((l) => l.getBoundingClientRect());
      if (labels.length !== tones.length - 1) bad.push(`${what}: ${labels.length} brackets for ${tones.length} notes`);
      const words = document.createRange();
      words.selectNodeContents(document.querySelector(view === 'chart' ? '#chord-name [aria-hidden]' : '#guess [aria-hidden]')!);
      const menus = [...document.querySelectorAll('header :is(a, summary)')].filter((m) => m.checkVisibility()).map((m) => ['top bar', m.getBoundingClientRect()] as const);
      const others = [...menus, ['name', words.getBoundingClientRect()], ['switch', document.getElementById('modes')!.getBoundingClientRect()], ...tones.map((t) => ['note', t] as const)] as const;
      labels.forEach((l, i) => {
        for (const o of labels.slice(i + 1)) if (gap(l, o) < 1) bad.push(`${what}: two labels touch`);
        for (const [kind, o] of others) if (gap(l, o) < 1) bad.push(`${what}: a label touches the ${kind}`);
      });
      tones.forEach((t, i) => i && t.left - tones[i - 1].right < 0 && bad.push(`${what}: two notes touch`));
      for (const t of tones) if (gap(t, words.getBoundingClientRect()) < 1) bad.push(`${what}: a note touches the name`);
      if (document.documentElement.scrollWidth > innerWidth) bad.push(`${what}: too wide`);
      // a sixth bracket below the notes takes a line more: a bass from outside a chord of six notes
      if (tones.length > 6) return;
      places.left.push(tones[0].left);
      places.top.push(tones[0].top + scrollY);
      places.neck.push(neck.getBoundingClientRect().top + scrollY);
    }
    async function each(what: string) {
      await frame();
      await frame(); // what follows the size of the page is drawn by now
      look(what);
      const count = all('.tone').length;
      for (let i = 1; i < count; i++) {
        all('.tone')[i].click();
        look(`${what} from note ${i + 1}`);
      }
      all('.tone')[0].click();
    }
    if (view === 'chart') {
      const kinds = all<HTMLInputElement>('#kinds input').map((i) => i.value);
      for (const [root, bass] of [['0', false], ['1', true]] as const)
        for (const kind of kinds) {
          all<HTMLInputElement>(`#roots input[value="${root}"]`)[0].click();
          all<HTMLInputElement>(`#kinds input[value="${kind}"]`)[0].click();
          if (bass) all<HTMLInputElement>('#bass input:enabled').at(-2)!.click();
          await each(document.querySelector('#chord-name [aria-hidden]')!.textContent!);
        }
    } else
      for (const notes of ['x-3-2-0-1-0', 'x-3-2-3-1-0', 'x-3-2-2-1-0', 'x-3-2-3-3-3', '8-x-8-9-10-10', 'x-3-4-2-4-2', '1-3-3-2-1-0', '3-x-3-2-1-1']) {
        location.hash = `#notes=${notes}`;
        await new Promise((done) => addEventListener('hashchange', done, { once: true }));
        await each(notes);
      }
    // by less than a pixel, where a font has a fraction of one
    const moved = Object.entries(places).filter(([, all]) => Math.max(...all) - Math.min(...all) >= 1).map(([what, all]) => `${what}: ${Math.min(...all)} to ${Math.max(...all)}`);
    return { bad: bad.slice(0, 8), moved };
  }, view);
for (const view of ['chart', 'reverse'] as const)
  for (const width of [1440, 1200, 927, 412, 360])
    test(`the brackets leave room for each other, and nothing moves from chord to chord: ${view} at ${width}`, async ({ page, isMobile }) => {
      test.skip(isMobile !== width < 700);
      if (view === 'chart') test.slow(); // about 400 drawings
      await open(page, view === 'chart' ? '#chord=C-maj' : '#notes=x-0-2-2-1-0');
      await page.setViewportSize({ width, height: 900 });
      await expect(page.locator(`#${view}`)).toBeVisible();
      expect(await tour(page, view)).toEqual({ bad: [], moved: [] });
    });

test('what stands below the neck keeps its place, however long the words beside it are', async ({ page, isMobile }) => {
  await open(page, '#chord=C-maj');
  for (const width of isMobile ? [320, 393, 440, 600] : [927, 1290, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const moved = await page.evaluate(async () => {
      const moved: string[] = [];
      for (const hash of ['#chord=C-maj9', '#chord=D-m13', '#chord=Fs-mmaj9', '#chord=B-m', '#chord=C-maj']) {
        location.hash = hash;
        await new Promise((done) => addEventListener('hashchange', done, { once: true }));
        const seen = new Set<string>();
        for (const shape of document.querySelectorAll('#shapes .shape').keys()) {
          document.querySelectorAll<HTMLElement>('#shapes .shape')[shape].click();
          await new Promise(requestAnimationFrame);
          for (const id of ['strum', 'favorite', 'labels', 'shapes']) {
            const { left, top } = document.getElementById(id)!.getBoundingClientRect();
            seen.add(`${id} ${Math.round(left)} ${Math.round(top + scrollY)}`);
          }
        }
        if (seen.size > 4) moved.push(`${hash}: ${[...seen].join(', ')}`);
      }
      return moved;
    });
    expect(moved, `at ${width}`).toEqual([]);
  }
});

test('the other names of a chord stay clear of its notes, and everything lines up', async ({ page, isMobile }) => {
  await open(page, '#notes=x-0-2-2-1-0');
  for (const width of isMobile ? [320, 393, 430] : [852, 932, 1024, 1290, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (const notes of ['x-3-2-2-1-0', 'x-3-2-2-3-3', 'x-3-4-2-4-2', 'x-3-3-3-1-1']) {
      const found = await page.evaluate(async (notes) => {
        location.hash = `#notes=${notes}`;
        await new Promise((done) => addEventListener('hashchange', done, { once: true }));
        for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
        const boxes = (q: string) => [...document.querySelectorAll(q)].map((e) => e.getBoundingClientRect());
        const [names, notes_] = [boxes('#others .name, #guess [aria-hidden]'), boxes('#reverse .tone')];
        const [title, name, neck] = ['#lookup-title', '#guess', '#lookup-neck'].map((q) => boxes(q)[0]);
        const buttons = boxes('#reverse .doing .btn');
        return {
          names: names.length,
          touching: names.filter((a) => notes_.some((b) => a.right > b.left && b.right > a.left && a.bottom > b.top && b.bottom > a.top)).length,
          askew: Math.abs(title.left - name.left) >= 1 || Math.abs(title.left - buttons[0].left) >= 1,
          neckEnds: neck.right <= innerWidth,
          rows: new Set(buttons.map((b) => `${b.top} ${b.height}`)).size,
        };
      }, notes);
      expect(found.names, notes).toBeGreaterThan(1);
      expect(found, `${notes} at ${width}`).toMatchObject({ touching: 0, askew: false, neckEnds: true, rows: 1 });
    }
  }
});

test('steps through the shapes, on the arrows and in the list', async ({ page }) => {
  await open(page, '#chord=F-maj');
  const count = await cards(page).count();
  await expect(place(page)).toContainText(`1 of ${count}`);
  await expect(place(page)).toContainText('Root on the low E string, frets 1 to 3');
  await button(page, 'Previous shape').click();
  await expect(place(page)).toContainText(`${count} of ${count}`);
  await button(page, 'Next shape').click();
  await button(page, 'Next shape').click();
  await expect(cards(page).nth(1)).toHaveAttribute('aria-pressed', 'true');
  await cards(page).nth(2).click();
  await expect(cards(page).nth(2)).toHaveAttribute('aria-pressed', 'true');
  await expect(place(page)).toContainText(`3 of ${count}`);
  await button(page, 'Strum').click();
});

test('the word below the lowest note stays on its white label on a phone', async ({ page }) => {
  await open(page, '#chord=C-13-Fs');
  for (const width of [320, 375, 393, 430]) {
    await page.setViewportSize({ width, height: 700 });
    for (const chord of ['C-13-Fs', 'C-maj13-E', 'C-9sus4-D', 'C-maj-E']) {
      await page.evaluate((c) => (location.hash = `#chord=${c}`), chord);
      await expect(page.locator('#formula .bass i')).toHaveText(/^bass$/i);
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      const over = await page.locator('#formula .bass i').evaluate((label) => {
        const word = document.createRange();
        word.selectNodeContents(label);
        return word.getBoundingClientRect().width - label.clientWidth;
      });
      expect(over, `${chord} at ${width}`).toBeLessThanOrEqual(0);
    }
  }
});

test('puts any note in the bass, from the chord or not', async ({ page }) => {
  await open(page, '#chord=D-maj');
  await pickBass(page, 'F♯');
  await expect(name(page)).toHaveText('D/F♯');
  await expect(page.locator('#chord-words')).toHaveText('D major over F♯, 1st inversion');
  expect(await formula(page)).toBe('1 D, 3 F♯, 5 A'); // each note once, with the bass marked in its place
  await expect(page.locator('#formula .bass')).toHaveAccessibleName('3, F sharp, in the bass');
  await expect(place(page)).toContainText('Open chord, frets 2 to 3');
  await expect(cards(page).first()).toHaveAccessibleName(/^D major over F sharp\. Open\. Frets 2 to 3\./);
  await expect(page.locator('#shapes h3').filter({ hasText: / on the / })).toContainText(['Bass on the', 'Bass on the', 'Bass on the']);
  await expect(page.locator('#shapes .cap')).not.toContainText(['/']);
  await expect(page).toHaveURL(/#chord=D-maj-Fs$/);
  if (await page.locator('#bass-fold').isVisible()) {
    await expect(page.locator('#bass')).toBeHidden(); // folded away again
    await expect(page.locator('#bass-fold')).toHaveText('Bass F♯');
    await expect(page.locator('#bass-fold summary')).toBeFocused();
  }
  await button(page, 'Strum').click();

  // another kind of chord keeps the bass, and so does the address
  await pick(page, 'dominant 7');
  await expect(name(page)).toHaveText('D7/F♯');
  await page.reload();
  await inside(page).waitFor();
  await expect(name(page)).toHaveText('D7/F♯');
  await expect(page.locator('#bass').getByRole('radio', { name: 'F sharp, 3 of the chord', includeHidden: true })).toBeChecked();

  // a note from outside the chord, and one that makes it another chord
  await pick(page, 'major');
  await pickBass(page, 'E');
  await expect(page.locator('#chord-words')).toHaveText('D major over E');
  expect(await formula(page)).toBe('1 D, 3 F♯, 5 A, 2 E'); // not in the chord, so it comes after it
  await expect(page.locator('#formula .bass')).toHaveAccessibleName('2, E, in the bass');
  await pickBass(page, 'B');
  await expect(page.locator('#chord-words')).toHaveText('D major over B, also Bm7');

  // its own root makes it a plain chord again, and so does another root
  await pickBass(page, 'D');
  await expect(name(page)).toHaveText('D');
  await expect(page.locator('#formula .bass')).toHaveCount(0);
  await expect(page).toHaveURL(/#chord=D-maj$/);
  await pickBass(page, 'C');
  await root(page, 'C sharp or D flat');
  await expect(name(page)).toHaveText('D♭');
  await pickBass(page, 'F');
  await button(page, 'Write it as C♯/E♯').click();
  await expect(name(page)).toHaveText('C♯/E♯');
});

test('offers only bass notes that a hand can reach', async ({ page, isMobile }) => {
  await open(page, '#chord=C-maj9-Eb'); // there is no way to hold this one
  await expect(name(page)).toHaveText('Cmaj9');
  if (isMobile) await page.locator('#bass-fold summary').click();
  const bass = page.locator('#bass').getByRole('radio');
  await expect(bass).toHaveCount(12);
  await expect(bass.nth(3)).toBeDisabled();
  await expect(bass.nth(4)).toBeEnabled();
  await bass.nth(0).focus();
  await page.keyboard.press('ArrowRight');
  await expect(name(page)).toHaveText('Cmaj9/D♭');
  await expect(bass.nth(1)).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight'); // past the one that is off
  await expect(name(page)).toHaveText('Cmaj9/E');
  await expect(bass.nth(4)).toBeFocused();
});

test('shows the bass on the neck, and keeps a preferred shape for each slash chord', async ({ page, isMobile }) => {
  const { uid } = await open(page, '#chord=C-maj-D');
  if (!isMobile) {
    await page.locator('#labels').getByRole('radio', { name: 'Degrees' }).click({ force: true });
    await expect(page.locator('#chart-neck .nk-mark:not(.nk-ghost) text')).toHaveText(['3', '1', '5', '2']); // from the high E string down
    await page.locator('#labels').getByRole('radio', { name: 'Notes' }).click({ force: true });
    await expect(page.locator('#chart-neck .nk-mark:not(.nk-ghost) text')).toHaveText(['E', 'C', 'G', 'D']);
  }
  await cards(page).nth(1).click();
  await button(page, 'Mark preferred shape').click();
  await expect(button(page, 'Preferred shape for C/D')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await onlineChoices(uid))['shape.maj.0/2']).toBe('maj/2:x.5.5.5.5.x');
  await pickBass(page, 'E');
  await expect(button(page, 'Mark preferred shape')).toBeVisible();
  await pickBass(page, 'D');
  await expect(button(page, 'Preferred shape for C/D')).toBeVisible(); // it starts there now
  await expect(cards(page).nth(1)).toHaveAttribute('aria-pressed', 'true');
});

test('labels the dots with fingers, degrees or notes, and shows the whole neck', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a phone shows the box in place of the neck');
  await open(page, '#chord=F-maj');
  const dots = page.locator('#chart-neck .nk-mark:not(.nk-ghost, .nk-ghost-root) text');
  await expect(dots).toHaveText(['1', '1', '2', '4', '3', '1']); // from the high E string down
  await page.locator('#labels').getByRole('radio', { name: 'Degrees' }).click({ force: true });
  await expect(dots).toHaveText(['1', '5', '3', '1', '5', '1']);
  await page.locator('#labels').getByRole('radio', { name: 'Notes' }).click({ force: true });
  await expect(dots).toHaveText(['F', 'C', 'A', 'F', 'C', 'F']);
  const ghosts = page.locator('#chart-neck :is(.nk-ghost, .nk-ghost-root)');
  await expect(ghosts).toHaveCount(0);
  await page.getByRole('switch', { name: 'Every note of the chord' }).click({ force: true });
  expect(await ghosts.count()).toBeGreaterThan(15);
  expect(new Set(await ghosts.locator('text').allTextContents())).toEqual(new Set(['F', 'A', 'C']));
  await expect(dots).toHaveCount(6);
});

test('keeps a preferred shape in the account, for every root', async ({ page, browser }) => {
  const { uid, email } = await open(page, '#chord=F-m7');
  const barre = page.getByRole('button', { name: /^F minor 7\. Root on the low E string/ }).nth(1);
  await barre.click();
  await button(page, 'Mark preferred shape').click();
  await expect(button(page, 'Preferred shape for m7')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#shapes .star')).toHaveCount(1);
  await root(page, 'G');
  await expect(button(page, 'Preferred shape for m7')).toBeVisible(); // it starts there now
  await expect(cards(page).first()).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(async () => (await onlineChoices(uid))['shape.m7']).toMatch(/^m7:E/);

  const phone = await (await browser.newContext()).newPage();
  await phone.goto(PATH + '#chord=B-m7');
  await signInAs(phone, email);
  await expect(button(phone, 'Preferred shape for m7')).toBeVisible();
  await button(phone, 'Preferred shape for m7').click();
  await expect(phone.locator('#shapes .star')).toHaveCount(0);
  await expect.poll(async () => (await onlineChoices(uid))['shape.m7']).toBe('');
  await phone.context().close();
});

test('draws every shape in the middle of its box, with nothing on top of it', async ({ page }) => {
  await open(page, '#chord=C-maj');
  await page.locator('#labels').getByRole('radio', { name: 'Notes' }).click({ force: true }); // the largest marks above the neck
  await button(page, 'Mark preferred shape').click();
  const boxes = await cards(page).evaluateAll((all) => all.map((card) => {
    const at = (what: string) => card.querySelector(what)?.getBoundingClientRect();
    const [box, neck, drawing, star] = [card.getBoundingClientRect(), at('.cb-wood')!, at('.box')!, at('.star')];
    return { uneven: Math.abs(neck.left - box.left - (box.right - neck.right)), star: star && star.top - drawing.bottom };
  }));
  expect(boxes).toHaveLength(6);
  for (const { uneven } of boxes) expect(uneven).toBeLessThan(1);
  expect(boxes[0].star).toBeGreaterThan(0);
});

test('names the notes that are put on the neck, likeliest first', async ({ page }) => {
  await open(page);
  await page.getByRole('radio', { name: 'Reverse lookup' }).click({ force: true });
  await expect(guess(page)).toHaveText('What chord is this?');
  await expect(button(page, 'Strum')).toBeDisabled();
  await put(page, '1-0');
  await expect(guess(page)).toHaveText('A');
  await expect(page.locator('#guess-words')).toHaveText('Add another note.');
  await put(page, '2-2');
  await expect(guess(page)).toHaveText('A5');
  for (const spot of ['3-0', '4-1', '5-0']) await put(page, spot);
  await expect(guess(page)).toHaveText('Am7');
  await expect(others(page)).toHaveText(['C major 6 over AC6/A']); // in words for a screen reader, and as written
  expect(await formula(page, 'guess-formula')).toBe('1 A, ♭3 C, 5 E, ♭7 G');
  await expect(page).toHaveURL(/#notes=x-0-2-0-1-0$/);
  // the brackets of these notes, marked on the neck where they were put
  expect(await brackets(page, 'reverse')).toEqual(['A up to C, minor 3rd, 3 half steps', 'A up to E, perfect 5th, 7 half steps', 'A up to G, minor 7th, 10 half steps']);
  await bracket(page, 'A up to E', 'reverse').click();
  const onNeck = () => page.locator('#lookup-neck .nk-mark.chosen').evaluateAll((all) => all.map((m) => `${(m as SVGElement).dataset.at}${m.matches('.nk-ghost') ? ' hollow' : ''}`));
  await expect.poll(onNeck).toEqual(['1-0', '2-2']);
  await expect(page.locator('#lookup-neck .pair .tip')).toHaveCount(1);
  await bracket(page, 'A up to C', 'reverse').click(); // nobody plays the C this near
  await expect.poll(onNeck).toEqual(['1-0', '1-3 hollow']);
  await expect(page).toHaveURL(/#notes=x-0-2-0-1-0$/);
  await page.keyboard.press('Escape');
  await expect(page.locator('#lookup-neck .chosen')).toHaveCount(0);

  await others(page).click(); // another name for the same notes
  await expect(guess(page)).toHaveText('C6/A');
  await expect(page.locator('#lookup-neck .nk-root text')).toHaveText(['C']);

  await put(page, '3-2'); // one note for each string: this moves the G to an A
  await expect(guess(page)).toHaveText('Am');
  await put(page, '3-2'); // and pressing it again takes it off
  await expect(page).toHaveURL(/#notes=x-0-2-x-1-0$/);
  await page.locator('#lookup-labels').getByRole('radio', { name: 'Degrees' }).click({ force: true });
  await expect(page.locator('#lookup-neck .nk-mark text')).toHaveText(['1', '5', '♭3', '5']);

  await button(page, 'All shapes').click();
  await expect(name(page)).toHaveText('Am');
  await expect(page.locator('#lookup-title')).toBeFocused();
  await page.getByRole('radio', { name: 'Reverse lookup' }).click({ force: true });
  await button(page, 'Clear').click();
  await expect(guess(page)).toHaveText('What chord is this?');
});

test('goes from the notes of a slash chord to its other shapes', async ({ page }) => {
  await open(page, '#notes=3-x-3-2-1-1');
  await expect(guess(page)).toHaveText('F/G');
  await expect(page.locator('#guess-words')).toHaveText('F major over G');
  expect(await formula(page, 'guess-formula')).toBe('1 F, 3 A, 5 C, 2 G');
  await page.locator('#lookup-labels').getByRole('radio', { name: 'Degrees' }).click({ force: true });
  await expect(page.locator('#lookup-neck .nk-mark text')).toHaveText(['2', '1', '3', '5', '1']);
  await button(page, 'All shapes').click();
  await expect(name(page)).toHaveText('F/G');
  await expect(page).toHaveURL(/#chord=F-maj-G$/);
});

test('opens where an address points, and says when no chord fits', async ({ page }) => {
  await open(page, '#notes=x-3-x-6-3-11');
  await expect(page.locator('#guess-words')).toHaveText('This page knows no chord with exactly these notes.');
  await expect(button(page, 'All shapes')).toBeDisabled();
  await page.evaluate(() => (location.hash = '#chord=Bb-7'));
  await expect(name(page)).toHaveText('B♭7');
  await page.reload();
  await inside(page).waitFor();
  await expect(name(page)).toHaveText('B♭7');
});

test('the neck of the reverse lookup works from the keyboard', async ({ page, isMobile }) => {
  test.skip(isMobile);
  await open(page, '#notes');
  await page.locator('#lookup-neck .nk-press[tabindex="0"]').focus();
  for (const key of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'Enter']) await page.keyboard.press(key);
  await expect(page).toHaveURL(/#notes=3-x-x-x-x-x$/);
  await page.keyboard.press('ArrowUp'); // the focus is still there after the neck was drawn again
  await page.keyboard.press(' ');
  await expect(page).toHaveURL(/#notes=3-3-x-x-x-x$/);
  await expect(page.locator('#lookup-neck [aria-pressed="true"]')).toHaveCount(2);
});

test('signing out here also saves and clears what other pages left in the browser', async ({ page }) => {
  const { uid } = await openTrainer(page);
  await button(page, 'Got it, test me').click();
  await button(page, 'Stop').click(); // saves at once
  await expect.poll(() => onlineProgress(uid)).not.toBeNull();
  const learned = await saved(page);
  await page.goto('about:blank');
  await setOnlineProgress(uid, { ...learned, it: {} }); // as if the last save had not arrived
  await page.goto(PATH);
  await inside(page).waitFor();
  await page.locator('#labels').getByRole('radio', { name: 'Notes' }).click({ force: true });
  await logOut(page);
  await expect(button(page, 'Sign in with Google')).toBeVisible();
  expect(Object.keys((await onlineProgress(uid)).it)).toEqual(Object.keys(learned.it));
  expect((await onlineChoices(uid))['chords.labels']).toBe('notes');
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('fantastic-fretboard')))).toEqual([]);
});

test('deletes the preferences with the account', async ({ page }) => {
  const { uid } = await open(page);
  await page.locator('#labels').getByRole('radio', { name: 'Notes' }).click({ force: true });
  await expect.poll(async () => (await onlineChoices(uid))['chords.labels']).toBe('notes');
  await page.locator('#labels').getByRole('radio', { name: 'Degrees' }).click({ force: true }); // on its way when the account goes
  await deleteAccount(page);
  expect(await onlineChoices(uid)).toEqual({});
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('fantastic-fretboard')))).toEqual([]);
});

test('works before the database knows about preferences, and an account can still be deleted', async ({ page }) => {
  // the published rules may be older than the page: Google then refuses these
  await page.route('http://127.0.0.1:8080/**', (route) => {
    const about = route.request().url() + (route.request().postData() ?? '');
    if (!about.includes('/preferences/')) return route.continue();
    return route.fulfill({ status: 403, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(refusal(route.request().url())) });
  });
  const refusal = (url: string) => {
    const error = { error: { code: 403, message: 'Missing or insufficient permissions.', status: 'PERMISSION_DENIED' } };
    return url.includes(':batchGet') ? [error] : error;
  };
  const { email } = await open(page, '#chord=E-7');
  await expect(name(page)).toHaveText('E7');
  await page.locator('#labels').getByRole('radio', { name: 'Notes' }).click({ force: true });
  await logOut(page);
  await expect(button(page, 'Sign in with Google')).toBeVisible();
  await signInAs(page, email);
  await inside(page).waitFor();
  await expect(page.locator('#labels').getByRole('radio', { name: 'Notes' })).toBeChecked(); // this browser remembers
  await deleteAccount(page);
});

for (const colorScheme of ['light', 'dark'] as const)
  test(`is accessible and fits in ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await open(page, '#chord=Cs-m7b5', `${'long'.repeat(12)}-${newEmail()}`);
    for (const view of ['#chord=Cs-m7b5', '#chord=F-maj13', '#chord=Cs-mmaj9-Gs', '#notes=3-x-0-0-1-0', '#notes=x-3-x-6-3-11']) {
      await page.evaluate((h) => (location.hash = h), view);
      const part = view.startsWith('#chord') ? 'chart' : 'reverse';
      await expect(page.locator(`#${part}`)).toBeVisible();
      if (await page.locator(`#${part} .bracket`).count()) {
        await page.locator(`#${part} .bracket`).last().click();
        await expect(card(page, part)).toBeVisible();
      }
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.html.slice(0, 160)).join(' | ')}`), view).toEqual([]);
      const size = page.viewportSize()!;
      for (const width of [320, 390, 667, 820, 1000, 1280, 2560]) {
        await page.setViewportSize({ width, height: 800 });
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))); // it is drawn again for this width
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${view} at ${width}`).toBeLessThanOrEqual(0);
      }
      await page.setViewportSize(size);
    }
  });
