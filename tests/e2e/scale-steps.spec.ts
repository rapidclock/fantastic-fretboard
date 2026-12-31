/** The brackets on Scales that go from each note to the next, and the card about each. */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { openLocked } from './pretend';
import { expectNotes, listen } from './sounds';

const open = (page: Page, scale: string) => openLocked(page, `theory/scales/#scale=${scale}`);
const go = (page: Page, scale: string) => page.evaluate((h) => (location.hash = h), `#scale=${scale}`);
const brackets = (page: Page) => page.locator('#pattern-steps .bracket');
/** One of them by its name for a screen reader. */
const step = (page: Page, name: string | RegExp) => page.locator('#pattern-steps').getByRole('button', { name });
const letters = (page: Page) => brackets(page).locator('span').allTextContents().then((all) => all.join(' '));
const card = (page: Page) => page.locator('#pattern-steps .about');
const cardSays = (page: Page) => card(page).evaluate((c) => [c.querySelector('.chip')!, ...c.querySelectorAll('.what, .feel')].map((e) => (e as HTMLElement).innerText.replace(/\n+/g, ' / ')));
const choice = (page: Page, group: string, name: string) => page.locator(group).getByRole('radio', { name, exact: true }).click({ force: true });
/** The notes that stand out on the neck. */
const chosen = (page: Page) => page.locator('#pattern-neck.picking .nk-mark.chosen text').allTextContents().then((all) => [...new Set(all)].sort().join(' '));
const lit = (page: Page) => page.locator('#pattern-neck .is-on').evaluateAll((all) => all.map((m) => (m as SVGElement).dataset.at).sort().join(' '));
const heard = (page: Page) => page.evaluate(() => (window as unknown as { heard: number[] }).heard.splice(0).length);

test.use({ contextOptions: { reducedMotion: 'reduce' } });
let problems: string[];
test.beforeEach(({ page }) => {
  problems = [];
  page.on('pageerror', (e) => problems.push(String(e)));
});
test.afterEach(() => expect(problems).toEqual([]));

test('says how far each note of a scale is from the next', async ({ page }) => {
  await open(page, 'A-harmonic-minor');
  expect(await letters(page)).toBe('W H W W H 1½ H');
  expect(await brackets(page).locator('.sr-only').allTextContents()).toEqual([
    'A up to B, whole step, major 2nd, 2 half steps',
    'B up to C, half step, minor 2nd, 1 half step',
    'C up to D, whole step, major 2nd, 2 half steps',
    'D up to E, whole step, major 2nd, 2 half steps',
    'E up to F, half step, minor 2nd, 1 half step',
    'F up to G sharp, one and a half steps, augmented 2nd, 3 half steps, sounds like a minor 3rd',
    'G sharp up to A, half step, minor 2nd, 1 half step',
  ]);
  // the root stands again at the end, and only the gap that is wider than a whole step stands out
  await expect(page.locator('#pattern-formula .strip > :last-child')).toHaveText('1A');
  await expect(page.locator('#pattern-steps .wide span')).toHaveText('1½');

  // the same gap is a minor 3rd where a letter is left out
  await go(page, 'minor-pentatonic');
  await expect.poll(() => letters(page)).toBe('1½ W W 1½ W');
  await expect(step(page, 'flat 7 up to 1, whole step, major 2nd, 2 half steps')).toBeVisible();
  await expect(step(page, '5 up to flat 7, one and a half steps, minor 3rd, 3 half steps')).toHaveAccessibleDescription('Together: soft consonance. Smooth and full.');
  await expect(page.locator('#pattern-formula .strip > :last-child')).toHaveText('1');

  await go(page, 'half-whole-diminished');
  await expect.poll(() => letters(page)).toBe('H W H W H W H W');
  await expect(page.locator('#pattern-steps .wide')).toHaveCount(0);

  await page.goto('theory/arpeggios/#arpeggio=G-maj');
  await expect(page.locator('#pattern-formula .strip > *')).toHaveCount(12);
  await expect(brackets(page)).toHaveCount(0);
});

test('says more in a card, and shows the two notes on the neck', async ({ page, isMobile }) => {
  await listen(page);
  await open(page, 'A-harmonic-minor');
  const label = (words: string) => step(page, words).locator('span');
  const show = (words: string) => (isMobile ? label(words).tap() : label(words).hover());
  await expect(card(page)).toBeHidden();
  await show('F up to G sharp');
  await expect(card(page)).toBeVisible();
  expect(await cardSays(page)).toEqual(['A2', 'augmented 2nd / F up to G♯, 3 half steps / Sounds like a minor 3rd', 'Together: soft consonance / Smooth and full. In theory it counts as dissonant.']);
  expect(await chosen(page)).toBe('F G♯');
  await expect(step(page, 'F up to G sharp')).toHaveClass(/lit/);
  if (isMobile) await expectNotes(page, [53, 56]); // a tap plays them too
  await show('E up to F');
  await expect.poll(() => cardSays(page)).toEqual(['m2', 'minor 2nd / E up to F, 1 half step', 'Together: sharp dissonance / The strongest clash.']);
  expect(await chosen(page)).toBe('E F');
  await expect(page.locator('#pattern-steps .lit')).toHaveCount(1);

  if (isMobile) await page.locator('#pattern-name').tap({ position: { x: 5, y: 5 }, force: true });
  else {
    expect(await heard(page)).toBe(0); // a mouse that rests plays nothing
    await card(page).hover(); // it can go to the card
    await page.waitForTimeout(400);
    await expect(card(page)).toBeVisible();
    await page.mouse.move(5, 5);
  }
  await expect(card(page)).toBeHidden();
  await expect(page.locator('#pattern-neck.picking')).toHaveCount(0);
  await expect(page.locator('#pattern-steps .lit, #pattern-neck .chosen')).toHaveCount(0);

  // without a key the notes are numbers
  await go(page, 'harmonic-minor');
  await expect(page.locator('#pattern-name [aria-hidden]')).toHaveText('Harmonic minor');
  await show('flat 6 up to 7');
  await expect(card(page)).toBeVisible();
  expect((await cardSays(page))[1]).toBe('augmented 2nd / From ♭6 up to 7, 3 half steps / Sounds like a minor 3rd');
  expect(await chosen(page)).toBe('7 ♭6');
  // another scale puts the card away
  await go(page, 'major');
  await expect(card(page)).toBeHidden();
  await expect(page.locator('#pattern-neck .chosen')).toHaveCount(0);
});

test('plays the two notes of a step in the pattern on the neck', async ({ page }) => {
  await listen(page);
  await open(page, 'C-major');
  const second = step(page, 'D up to E');
  await second.click();
  await expectNotes(page, [50, 52]);
  expect(await lit(page)).toBe('0-10 0-12'); // from the root at fret 8 of the low E string up, the way that Play goes
  await expect.poll(() => lit(page)).toBe(''); // once they are over
  await choice(page, '#pattern-roots', 'Root on the D string');
  await second.click();
  await expectNotes(page, [62, 64]);
  expect(await lit(page)).toBe('2-12 2-14');
  // this side has a lower C too, at fret 8 of the low E string, and Play starts there
  await choice(page, '#pattern-sides', 'Lower frets');
  await second.click();
  await expectNotes(page, [50, 52]);
  expect(await lit(page)).toBe('0-10 1-7');
  // the lower frets of a root near the nut are twelve frets up, as for Play
  await choice(page, '#pattern-roots', 'Root on the A string');
  await second.click();
  await expectNotes(page, [62, 64]);
  expect(await lit(page)).toBe('2-12 2-14');
  await step(page, 'B up to C').click();
  await expectNotes(page, [71, 72]);
});

test('stops the first note of a step when the second begins, also on another string', async ({ page }) => {
  await listen(page);
  await page.addInitScript(() => {
    const { stop } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.stop = function (...when) {
      const { heard } = window as unknown as { heard: number[] };
      if (this.buffer && this.buffer.length > 5000) ((window as unknown as { stops: number[] }).stops ??= []).push(heard.length);
      return stop.apply(this, when);
    };
  });
  await open(page, 'C-major');
  await step(page, 'E up to F').click();
  await expect.poll(() => lit(page)).toBe('0-12 1-8');
  // one was told to stop after one note had begun and before the next did
  expect(await page.evaluate(() => (window as unknown as { stops?: number[] }).stops)).toEqual([1]);
  await expectNotes(page, [52, 53]);
});

test('leaves out the second note of a step once something else is pressed', async ({ page }) => {
  await listen(page);
  await open(page, 'C-major');
  await step(page, 'C up to D').click();
  await expectNotes(page, [48, 50]);
  for (const [what, press, more] of [
    ['another key', '#keys input[value="7"]', 0],
    ['a note on the neck', '#pattern-neck .nk-root', 1],
    ['another side', '#pattern-sides input[value="lower"]', 0],
  ] as const) {
    await page.evaluate((press) => {
      const { heard } = window as unknown as { heard: number[] };
      document.querySelector<HTMLElement>('#pattern-steps .bracket')!.click();
      const wait = () => (heard.length ? document.querySelector(press)!.dispatchEvent(new MouseEvent('click', { bubbles: true })) : requestAnimationFrame(wait));
      wait();
    }, press);
    await page.waitForTimeout(1500); // more than twice as long as it takes to the second note
    expect(await heard(page), what).toBe(1 + more);
  }
});

test('takes turns with Play', async ({ page }) => {
  await listen(page);
  await open(page, 'C-major');
  const play = page.locator('#pattern-play');
  await play.click();
  await expect(play).toHaveText('Stop');
  await expectNotes(page, [48]);
  await step(page, 'E up to F').click();
  await expect(play).toHaveText('Play');
  await expectNotes(page, [52, 53]);
  await page.waitForTimeout(1500); // the next note of the scale would have come by now
  expect(await heard(page)).toBe(0);
  // and the other way round
  await step(page, 'E up to F').click();
  await play.click();
  await expect(play).toHaveText('Stop');
  await expect.poll(() => lit(page)).toBe('0-8');
});

test('works from the keyboard', async ({ page, isMobile }) => {
  test.skip(isMobile);
  await listen(page);
  await open(page, 'C-major');
  await step(page, 'A up to B').focus();
  await page.keyboard.press('Tab');
  await expect(step(page, 'B up to C')).toBeFocused();
  await expect(card(page)).toBeVisible();
  expect((await cardSays(page))[0]).toBe('m2');
  await page.keyboard.press('Shift+Tab');
  await expect.poll(async () => (await cardSays(page))[0]).toBe('M2');
  expect(await heard(page)).toBe(0);
  await page.keyboard.press('Enter');
  await expectNotes(page, [57, 59]);
  await expect(card(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(card(page)).toBeHidden();
  await expect(page.locator('#pattern-neck .chosen')).toHaveCount(0);
  await expect(step(page, 'A up to B')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(card(page)).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.locator('#pattern-play')).toBeFocused();
  await expect(card(page)).toBeHidden();
});

test('keeps everything in its place from scale to scale, and nothing touches', async ({ page, isMobile }) => {
  test.slow(); // more than a thousand drawings
  await open(page, 'Gs-minor');
  for (const width of isMobile ? [320, 360, 393, 412, 600, 760] : [761, 927, 981, 1100, 1241, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const bad = await page.evaluate(async () => {
      const all = (q: string) => [...document.querySelectorAll<HTMLElement>(q)];
      const pick = (input: HTMLInputElement) => {
        input.checked = true;
        input.dispatchEvent(new Event('change', { bubbles: true }));
      };
      const frame = () => new Promise(requestAnimationFrame);
      await frame();
      await frame(); // what follows the width is drawn by now
      await document.fonts.ready;
      const words = document.createRange();
      const inkOf = (e: Element) => (words.selectNodeContents(e), words.getBoundingClientRect());
      const bad: string[] = [];
      const places: Record<string, Set<number>> = {};
      // without a key, in one with few signs, and in two with long names
      for (const key of all('#keys input').filter((_, i) => [0, 1, 4, 9].includes(i)) as HTMLInputElement[]) {
        pick(key);
        for (const scale of all('#scale-picks input') as HTMLInputElement[]) {
          pick(scale);
          const what = document.querySelector('#pattern-name [aria-hidden]')!.textContent!;
          const strip = all('.strip')[0].getBoundingClientRect();
          (places.strip ??= new Set()).add(Math.round(strip.top + scrollY));
          (places[key.value ? 'neck in a key' : 'neck'] ??= new Set()).add(Math.round(all('.plank')[0].getBoundingClientRect().top + scrollY));
          const notes = all('.strip .fs-on');
          for (const note of notes) for (const text of note.children) if (inkOf(text).width > note.clientWidth) bad.push(`${what}: ${text.textContent} is too wide`);
          const middle = (e: Element) => e.getBoundingClientRect().left + e.getBoundingClientRect().width / 2;
          all('#pattern-steps .bracket').forEach((b, i) => {
            const { left, right } = b.getBoundingClientRect();
            if (Math.abs(left - middle(notes[i])) > 1.5 || Math.abs(right - middle(notes[i + 1])) > 1.5) bad.push(`${what}: bracket ${i + 1} is not on its notes`);
            if (right - left < 23.9) bad.push(`${what}: bracket ${i + 1} is too narrow for a finger`);
          });
          const [first, second] = all('.pattern .head .link:not([hidden])').map((l) => l.getBoundingClientRect());
          if (second && first.bottom > second.top + 0.5 && first.right > second.left) bad.push(`${what}: one link lies on the other`);
          const labels = all('#pattern-steps .bracket > span').map((l) => l.getBoundingClientRect());
          labels.forEach((l, i) => i && l.left - labels[i - 1].right < 2 && bad.push(`${what}: two names touch`));
          const name = inkOf(document.querySelector('#pattern-name [aria-hidden]')!);
          const beside = document.querySelector('.pattern .head p')!.getBoundingClientRect();
          if (name.right > strip.right + 1) bad.push(`${what}: the name is too long`);
          if (beside.bottom > strip.top || (beside.left < name.right && beside.top < name.bottom - 6)) bad.push(`${what}: the words are in the way`);
          if (document.documentElement.scrollWidth > innerWidth) bad.push(`${what}: too wide`);
        }
      }
      for (const [what, tops] of Object.entries(places)) if (tops.size > 1) bad.push(`the ${what} moves: ${[...tops]}`);
      return bad;
    });
    expect(bad, `at ${width}`).toEqual([]);
  }
});

test('the card covers no note, no bracket and no neck, and stays inside the window', async ({ page, isMobile }) => {
  await open(page, 'C-hungarian-minor');
  for (const [width, height] of isMobile ? [[320, 800], [412, 839], [844, 390], [667, 375]] : [[761, 800], [927, 700], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    const bad = await page.evaluate(async () => {
      const all = (q: string) => [...document.querySelectorAll<HTMLElement>(q)];
      const bad: string[] = [];
      for (let down = 0; down <= 400; down += 50) {
        scrollTo(0, down);
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        const [strip, steps, neck] = ['.strip', '#pattern-steps', '.plank'].map((q) => all(q)[0].getBoundingClientRect());
        if (strip.top < 0) break;
        for (const [i, b] of all('#pattern-steps .bracket').entries()) {
          b.click();
          const c = all('#pattern-steps .about')[0].getBoundingClientRect();
          const what = `step ${i + 1}, scrolled by ${down}`;
          if (!c.height || c.top < 0 || c.bottom > innerHeight || c.left < 0 || c.right > document.documentElement.clientWidth) bad.push(`${what}: not inside the window`);
          // a phone on its side has no room for all of it
          if (innerHeight > 500 && c.bottom > strip.top && c.top < steps.bottom) bad.push(`${what}: covers the notes`);
          if (innerHeight > 500 && strip.top > c.height + 20 && c.bottom > neck.top) bad.push(`${what}: covers the neck`);
        }
      }
      return bad;
    });
    expect(bad, `${width} by ${height}`).toEqual([]);
  }
});

for (const colorScheme of ['light', 'dark'] as const)
  test(`is accessible with a card open in ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await open(page, 'A-harmonic-minor');
    for (const name of ['E up to F', 'F up to G sharp']) {
      await step(page, name).click();
      await expect(card(page)).toBeVisible();
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.html.slice(0, 160)).join(' | ')}`), name).toEqual([]);
    }
  });
