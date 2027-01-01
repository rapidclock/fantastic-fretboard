/** Scales, Arpeggios and Chord Chart: the pages that show a pattern first and put it in a key when asked. */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { inside, onlineChoices, openLocked } from './pretend';
import { expectStarted, listen } from './sounds';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const key = (page: Page, name: string) => page.locator('#keys').getByRole('radio', { name, exact: true }).click({ force: true });
const choice = (page: Page, group: string, name: string) => page.locator(group).getByRole('radio', { name, exact: true }).click({ force: true });
/** On a small screen the list is folded away. */
async function unfold(page: Page, list: 'scale' | 'arpeggio') {
  const fold = page.locator(`#${list}-fold`);
  if ((await fold.isVisible()) && (await fold.getAttribute('open')) === null) await fold.locator('summary').click();
}
const group = (page: Page, title: string) => page.locator('#scale-picks .turn', { hasText: title });
/** Each group of scales is folded too, until one of them is chosen. */
async function pick(page: Page, list: 'scale' | 'arpeggio', name: string) {
  await unfold(page, list);
  const item = page.locator(`#${list}-picks label`).filter({ has: page.locator('b', { hasText: new RegExp(`^${name}$`) }) });
  if (await item.isHidden()) {
    const id = await item.locator('xpath=ancestor::fieldset').getAttribute('id');
    await page.locator(`[aria-controls="${id}"]`).click();
  }
  await item.locator('input').click({ force: true });
}
const twoFrames = (page: Page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
const title = (page: Page) => page.locator('#pattern-name [aria-hidden]');
const words = (page: Page) => page.locator('#pattern-words [aria-hidden]');
const formula = (page: Page) => page.locator('#pattern-formula .sr-only');
const marks = (page: Page, kinds = '.nk-root, .nk-tone, .nk-blue') => page.locator(`#pattern-neck .nk-mark:is(${kinds})`);
/** Where the pattern is: the frets on each string, from the low E string up. */
const frets = (page: Page) =>
  marks(page).evaluateAll((all) => {
    const strings = Array.from({ length: 6 }, (_, s) => all.filter((m) => (m as SVGElement).dataset.s === String(s)).map((m) => Number((m as SVGElement).dataset.f)));
    return strings.map((f) => f.sort((a, b) => a - b).join(' ')).join(', ');
  });
const symbols = (page: Page, list: string) => page.locator('#chord-lists section').filter({ has: page.getByRole('heading', { name: list }) }).locator('li b').allInnerTexts();
const kind = (page: Page, id: string) => page.locator(`#kind-${id}`);

test.use({ contextOptions: { reducedMotion: 'reduce' } });
let problems: string[];
test.beforeEach(({ page }) => {
  problems = [];
  page.on('pageerror', (e) => problems.push(String(e)));
});
test.afterEach(() => expect(problems).toEqual([]));

test('shows a scale on both sides of its root, and then in a key', async ({ page }) => {
  await openLocked(page, 'theory/scales/');
  await expect(title(page)).toHaveText('Major');
  await expect(formula(page)).toHaveText('Formula: 1, 2, 3, 4, 5, 6, 7');
  await pick(page, 'scale', 'Minor pentatonic');
  await expect(title(page)).toHaveText('Minor pentatonic');
  await expect(words(page)).toHaveText('Minor without the 2 and ♭6');
  await expect(formula(page)).toHaveText('Formula: 1, flat 3, 4, 5, flat 7');
  await expect(page.locator('#scale-now')).toHaveText('Minor pentatonic');
  // the root is in the middle of the neck, at a pretend fret 8, with four frets of the pattern on each side
  expect(await frets(page)).toBe('6 8 11, 6 8 10, 5 8 10, 5 8 10, 6 8 11, 6 8 11');
  await expect(marks(page).locator('text').first()).toHaveText('♭7');
  await expect(page.locator('#pattern-labels')).toBeHidden();

  await key(page, 'A');
  await expect(title(page)).toHaveText('A minor pentatonic');
  await expect(formula(page)).toHaveText('Formula: 1 is A, flat 3 is C, 4 is D, 5 is E, flat 7 is G');
  await expect(page).toHaveURL(/#scale=A-minor-pentatonic$/);
  expect(new Set(await page.locator('#pattern-neck .nk-mark text').allTextContents())).toEqual(new Set(['A', 'C', 'D', 'E', 'G']));
  await choice(page, '#pattern-sides', 'Higher frets');
  expect(await frets(page)).toBe('5 8, 5 7, 5 7, 5 7, 5 8, 5 8'); // the box that everyone learns first
  await choice(page, '#pattern-sides', 'Lower frets');
  expect(await frets(page)).toBe('3 5, 3 5, 2 5, 2 5, 3 5, 3 5');

  await choice(page, '#pattern-roots', 'Root on the A string');
  await choice(page, '#pattern-sides', 'Higher frets');
  expect(await frets(page)).toBe('0 3 12 15, 0 3 12 15, 0 2 12 14, 0 2 12 14, 1 3 13 15, 0 3 12 15');
  await expect(page.locator('#pattern-roots [data-at="1"]')).toHaveText('frets 0 and 12');

  await button(page, 'Same notes as C major pentatonic').click();
  await expect(title(page)).toHaveText('C major pentatonic');
  await expect(page.locator('#keys input:checked')).toHaveAttribute('value', '0');
  await key(page, 'Generic');
  await expect(title(page)).toHaveText('Major pentatonic');
  await expect(page).toHaveURL(/#scale=major-pentatonic$/);
});

test('folds the scales away in groups, with only the one in use open', async ({ page }) => {
  await openLocked(page, 'theory/scales/');
  await unfold(page, 'scale');
  const heads = page.locator('#scale-picks .turn');
  await expect(heads).toHaveText([
    'Major scale and its modes, Major is chosen', 'Pentatonic and blues', 'Melodic minor and its modes', 'Harmonic minor and its modes', 'Harmonic major and its modes', 'Hungarian minor and its modes', 'Symmetrical scales',
  ]);
  const open = page.locator('#scale-picks .turn[aria-expanded="true"]');
  const items = page.locator('#scale-picks label:visible b');
  await expect(open).toHaveText(/^Major scale/);
  await expect(items).toHaveText(['Major', 'Dorian', 'Phrygian', 'Lydian', 'Mixolydian', 'Minor', 'Locrian']);

  // looking into another group changes nothing yet
  await group(page, 'Hungarian minor and its modes').click();
  await expect(open).toHaveText('Hungarian minor and its modes');
  await expect(items).toHaveText(['Hungarian minor', 'Mixolydian ♭2 ♭5', 'Ionian ♯2 ♯5', 'Locrian ♭♭3 ♭♭7', 'Double harmonic major', 'Lydian ♯2 ♯6', 'Ultraphrygian']);
  await expect(page.getByRole('radio', { name: 'Hungarian minor Double harmonic minor', exact: true })).not.toBeChecked();
  await expect(page.getByRole('radio', { name: 'Ionian sharp 2 sharp 5 Ionian augmented sharp 2', exact: true })).toBeVisible();
  await key(page, 'C'); // nor does a key close it
  await expect(title(page)).toHaveText('C major');
  await expect(open).toHaveText('Hungarian minor and its modes');
  await group(page, 'Hungarian minor and its modes').click();
  await expect(open).toHaveCount(0);
  await expect(items).toHaveCount(0);

  await pick(page, 'scale', 'Super Locrian');
  await expect(title(page)).toHaveText('C Super Locrian');
  await expect(words(page)).toHaveText('Also the altered scale, Locrian with a lowered 4');
  await expect(page.locator('#scale-picks input:checked')).toHaveCount(1); // of all the groups
  await expect(page.locator('#scale-now')).toHaveText('Super Locrian');
  await key(page, 'C sharp or D flat');
  await expect(title(page)).toHaveText('C♯ Super Locrian');
  await expect(formula(page)).toHaveText('Formula: 1 is C sharp, flat 2 is D, flat 3 is E, flat 4 is F, flat 5 is G, flat 6 is A, flat 7 is B');

  // everything else that changes the scale opens its group: a button, an address, a page that loads again
  await button(page, 'Same notes as D melodic minor').click();
  await expect(title(page)).toHaveText('D melodic minor');
  await page.evaluate(() => (location.hash = '#scale=E-phrygian-dominant'));
  await expect(title(page)).toHaveText('E Phrygian dominant');
  for (const again of [false, true]) {
    if (again) {
      await page.reload();
      await inside(page).waitFor();
    }
    await unfold(page, 'scale');
    await expect(open).toHaveText('Harmonic minor and its modes, Phrygian dominant is chosen');
    await expect(page.locator('#scale-picks input:checked')).toHaveValue('phrygian-dominant');
    await expect(page.locator('#scale-picks input:checked')).toBeInViewport();
  }
});

test('keeps the title that was pressed under the finger while another group closes above it', async ({ page }) => {
  await openLocked(page, 'theory/scales/');
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 440 }); // so there is something to scroll
  await unfold(page, 'scale');
  await group(page, 'Harmonic major and its modes').click();
  for (const name of ['Hungarian minor and its modes', 'Symmetrical scales']) {
    const head = group(page, name);
    await head.scrollIntoViewIfNeeded();
    const top = () => head.evaluate((h) => h.getBoundingClientRect().top);
    const before = await top();
    await head.click();
    await expect(head).toHaveAttribute('aria-expanded', 'true');
    // on a computer the list also scrolls on, to show all of the group that opened
    const after = await top();
    expect(after, name).toBeLessThanOrEqual(before + 1);
    expect(after, name).toBeGreaterThanOrEqual(0);
    const last = page.locator('#scale-picks label:visible').last();
    if (await page.locator('#scale-fold').isVisible()) expect(Math.abs(after - before), name).toBeLessThanOrEqual(1);
    else await expect(last).toBeInViewport({ ratio: 0.9 });
  }
});

test('explains on a card what symmetrical scales are', async ({ page, isMobile }) => {
  await openLocked(page, 'theory/scales/');
  await unfold(page, 'scale');
  const ask = page.getByRole('button', { name: 'What symmetrical scales are' });
  const card = page.locator('#why-symmetrical');
  await expect(card).toBeHidden();
  const whole = async (where: string) => {
    await expect(card, where).toBeVisible();
    const box = (await card.boundingBox())!;
    const { width, height } = page.viewportSize()!;
    expect(box.x, where).toBeGreaterThanOrEqual(0);
    expect(box.y, where).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, where).toBeLessThanOrEqual(width);
    expect(box.y + box.height, where).toBeLessThanOrEqual(height);
  };
  if (isMobile) {
    await ask.tap();
    await expect(card).toBeVisible();
    await whole('on a phone');
    await card.tap(); // a press on it leaves it open
    await expect(card).toBeVisible();
    await ask.tap();
    await expect(card).toBeHidden();
    await ask.tap();
    await expect(card).toBeVisible();
    await page.locator('#pattern-neck').dispatchEvent('pointerup', { pointerType: 'touch' }); // all that an iPhone sends for a press on something that isn't a button
  } else {
    await ask.hover();
    await expect(card).toBeVisible();
    // and it can be read, also when the way to it cuts a corner
    const from = (await ask.boundingBox())!;
    const to = (await card.boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y - 14);
    await page.mouse.move(to.x + 40, to.y + 10, { steps: 4 });
    await page.waitForTimeout(400);
    await expect(card).toBeVisible();
    await page.locator('.bar h1').hover();
  }
  await expect(card).toBeHidden();
  await expect(ask).toHaveAttribute('aria-expanded', 'false');

  // with the keyboard, after the title that it stands beside
  await group(page, 'Symmetrical scales').focus();
  await page.keyboard.press('Tab');
  await expect(ask).toBeFocused();
  await expect(card).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
  await page.keyboard.press('Enter');
  await expect(card).toBeVisible();
  for (const [width, height] of [[320, 640], [390, 700], [667, 700], [980, 800], [981, 800], [1280, 600], [1440, 900]]) {
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width, height });
    await unfold(page, 'scale');
    await ask.scrollIntoViewIfNeeded();
    await ask.press('Enter');
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    await whole(`${width} by ${height}`);
  }
  await expect(card.locator('.octave').nth(1).locator('i')).toHaveText(['W', 'W', 'W', 'W', 'W', 'W']);
  await expect(card.locator('.octave').nth(2).locator('i')).toHaveText(['H', 'W', 'H', 'W', 'H', 'W', 'H', 'W']);
});

test('names the scale with the same notes as this one writes them', async ({ page }) => {
  await openLocked(page, 'theory/scales/#scale=Ab-minor');
  await button(page, 'Same notes as C♭ major').click();
  await expect(title(page)).toHaveText('C♭ major');
  await expect(formula(page)).toHaveText('Formula: 1 is C flat, 2 is D flat, 3 is E flat, 4 is F flat, 5 is G flat, 6 is A flat, 7 is B flat');
  await button(page, 'Same notes as A♭ minor').click();
  await expect(title(page)).toHaveText('A♭ minor');
  await page.evaluate(() => (location.hash = '#scale=Db-super-locrian')); // E♭♭ melodic minor would be hard to read
  await expect(page.locator('#pattern-relative')).toHaveText('Sounds like D melodic minor');
});

test('puts the chords of a symmetrical scale in columns that repeat', async ({ page }) => {
  await openLocked(page, 'theory/scales/#scale=C-half-whole-diminished');
  await expect(words(page)).toHaveText('Also dominant diminished, half steps and whole steps in turn');
  expect(await symbols(page, 'Triads')).toEqual(['C', 'E♭', 'F♯', 'A', 'Cm', 'E♭m', 'F♯m', 'Am', 'Cdim', 'E♭dim', 'F♯dim', 'Adim', 'C♯dim', 'Edim', 'Gdim', 'B♭dim']);
  const lefts = await page.locator('#chord-lists section').first().locator('li').evaluateAll((all) => all.map((li) => Math.round(li.getBoundingClientRect().left)));
  expect(new Set(lefts).size).toBe(4);
  lefts.forEach((left, i) => expect(left).toBe(lefts[i % 4]));
  await button(page, 'Sounds like C♯ whole-half diminished').click();
  await expect(title(page)).toHaveText('C♯ whole-half diminished');
  await page.evaluate(() => (location.hash = '#scale=B-whole-tone'));
  await expect(page.locator('#pattern-relative')).toBeHidden();
  expect(await symbols(page, 'Triads')).toEqual(['Baug', 'D♭aug', 'E♭aug', 'Faug', 'Gaug', 'Aaug']);
  await page.getByRole('button', { name: /^F augmented,/ }).click();
  await expect(page.locator('#chord-notes')).toHaveText(/1\s*F\s*3\s*A\s*♯5\s*C♯/);
  await expect(page.locator('#chord-all')).toHaveAttribute('href', /#chord=F-aug$/);
});

test('shows every scale in the list, and each of them fits', async ({ page }) => {
  await openLocked(page, 'theory/scales/');
  await page.setViewportSize({ width: 320, height: 800 });
  const all = await page.locator('#scale-picks input').evaluateAll((inputs) => inputs.map((i) => [(i as HTMLInputElement).value, i.parentElement!.querySelector('b')!.textContent!]));
  expect(all).toHaveLength(42);
  for (const [id, name] of all) {
    await page.evaluate((h) => (location.hash = h), `#scale=Gs-${id}`); // some can't be written from G sharp, and are written from A flat
    await expect(title(page)).toHaveText(new RegExp(`^(G♯|A♭) ${name}$`, 'i'));
    await expect(page.locator('#scale-now')).toHaveText(name);
    await expect(marks(page).first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), id).toBeLessThanOrEqual(0);
    // no name runs out of its box
    expect(await page.locator('#chord-lists button').evaluateAll((tiles) => tiles.filter((t) => t.scrollWidth > t.clientWidth).map((t) => t.textContent)), id).toEqual([]);
  }
});

test('writes a key in both ways where it has two names', async ({ page }) => {
  await openLocked(page, 'theory/scales/#scale=Cs-minor');
  await expect(title(page)).toHaveText('C♯ minor');
  await expect(formula(page)).toHaveText('Formula: 1 is C sharp, 2 is D sharp, flat 3 is E, 4 is F sharp, 5 is G sharp, flat 6 is A, flat 7 is B');
  await key(page, 'F sharp or G flat');
  await pick(page, 'scale', 'Major');
  await expect(title(page)).toHaveText('F♯ major');
  await button(page, 'Write it as G♭ major').click();
  await expect(title(page)).toHaveText('G♭ major');
  await expect(formula(page)).toContainText('4 is C flat');
  await page.reload();
  await inside(page).waitFor();
  await expect(title(page)).toHaveText('G♭ major');
});

test('lists the chords of a scale, and shows each of them on a small neck', async ({ page, isMobile }) => {
  await openLocked(page, 'theory/scales/#scale=major');
  expect(await symbols(page, 'Triads')).toEqual(['major', 'minor', 'minor', 'major', 'major', 'minor', 'dim']);
  expect(await symbols(page, 'Seventh chords')).toEqual(['maj7', 'm7', 'm7', 'maj7', '7', 'm7', 'm7♭5']);
  await expect(page.locator('.cc-place')).toContainText('Root on the low E string');

  await key(page, 'G');
  expect(await symbols(page, 'Triads')).toEqual(['G', 'Am', 'Bm', 'C', 'D', 'Em', 'F♯dim']);
  expect(await symbols(page, 'Seventh chords')).toEqual(['Gmaj7', 'Am7', 'Bm7', 'Cmaj7', 'D7', 'Em7', 'F♯m7♭5']);
  const shown = page.locator('#chord-title');
  await expect(shown).toHaveText('G');
  const d7 = page.getByRole('button', { name: /^D dominant 7, on 5/ });
  if (!isMobile) {
    await d7.hover(); // pointing at it is enough
    await expect(shown).toHaveText('D7');
    await page.locator('#chord-title').hover(); // but it doesn't stay
    await expect(shown).toHaveText('G');
  }
  await (isMobile ? d7.tap() : d7.click());
  await expect(shown).toHaveText('D7');
  await expect(d7).toHaveAttribute('aria-pressed', 'true');
  if (!isMobile) {
    await page.getByRole('button', { name: /^E minor 7,/ }).hover(); // on the way to the arrows
    await expect(shown).toHaveText('Em7');
    await page.locator('#chord-title').hover();
    await expect(shown).toHaveText('D7');
    await d7.press('Tab');
    await expect(shown).toHaveText('Em7');
    await page.keyboard.press('Shift+Tab');
  }
  await expect(page.locator('#chord-notes')).toHaveText(/1\s*D\s*3\s*F♯\s*5\s*A\s*♭7\s*C/);
  await expect(page.locator('#chord-card')).toBeInViewport({ ratio: 0.9 });
  await expect(d7).toBeInViewport({ ratio: 0.9 });
  await expect(page.locator('#chord-all')).toHaveAttribute('href', /tools\/chord-lookup\/#chord=D-7$/);
  await key(page, 'A');
  await expect(shown).toHaveText('E7'); // still the chord on 5
  await page.locator('#chord-arpeggio').click();
  await expect(title(page)).toHaveText('E7');
  await expect(page).toHaveURL(/theory\/arpeggios\/#arpeggio=E-7$/);
});

test('names the chords of the unusual scales by what they sound like', async ({ page }) => {
  await openLocked(page, 'theory/scales/#scale=A-hungarian-minor');
  expect(await symbols(page, 'Triads')).toEqual(['Am', 'B(♭5)', 'Caug', 'D♯sus2♭5', 'E', 'F', 'G♯m']);
  await page.getByRole('button', { name: /^G sharp minor 6,/ }).click();
  await expect(page.locator('#chord-notes')).toHaveText(/1\s*G♯\s*♭3\s*B\s*5\s*D♯\s*♭♭7\s*F/); // F, as in the scale
  await expect(page.locator('#chord-plain')).toHaveText('♭♭7 sounds like 6');
  await expect(page.locator('#chord-all')).toHaveAttribute('href', /#chord=Gs-m6$/);
  await page.getByRole('button', { name: /^B major flat 5,/ }).click();
  await expect(page.locator('.cc-place')).toContainText('of 3');
  await expect(page.locator('#chord-all')).toBeHidden(); // Chord Lookup doesn't have it

  await pick(page, 'scale', 'Minor blues');
  await expect(marks(page, '.nk-blue').first().locator('text')).toHaveText('E♭');
  await pick(page, 'scale', 'Harmonic minor');
  await expect(page.locator('#pattern-relative')).toBeHidden();
  await key(page, 'G sharp or A flat');
  await page.getByRole('button', { name: /^F double sharp diminished,/ }).click();
  await page.locator('#chord-arpeggio').click();
  await expect(title(page)).toHaveText('F𝄪dim');
  await button(page, 'Write it as Gdim').click();
  await expect(title(page)).toHaveText('Gdim');
});

for (const { what, speed, pace, path, root, side, notes } of [
  { what: 'a scale', speed: 'Slow', pace: 1200, path: 'theory/scales/#scale=A-minor-pentatonic', root: 'low E', side: 'Higher', notes: '0-5 0-8 1-5 1-7 2-5 2-7 3-5 3-7 4-5 4-8 5-5' }, // not on to the C at fret 8, but from root to root
  { what: 'an arpeggio', speed: 'Slow', pace: 1200, path: 'theory/arpeggios/#arpeggio=G-maj', root: 'D', side: 'Higher', notes: '2-5 2-9 3-7 4-8 5-7' }, // G, B, D, G and B: up to the highest note of the shape
  { what: 'an arpeggio fast', speed: 'Fast', pace: 260, path: 'theory/arpeggios/#arpeggio=G-maj', root: 'D', side: 'Higher', notes: '2-5 2-9 3-7 4-8 5-7' },
  { what: 'a scale near the nut', speed: 'Fast', pace: 240, path: 'theory/scales/#scale=C-major', root: 'A', side: 'Lower', notes: '1-15 2-12 2-14 2-15 3-12 3-14 4-12 4-13' }, // below fret 3 the pattern is cut off, so an octave higher
])
  test(`plays ${what} up and back to the root, and stops when asked or when something changes`, async ({ page }) => {
    await listen(page);
    await openLocked(page, path);
    // time stands still here, so nothing ends by itself
    await page.clock.install();
    await page.clock.pauseAt(Date.now() + 60_000);
    const on = page.locator('#pattern-neck .is-on');
    const lit = () => on.evaluate((m) => `${(m as SVGElement).dataset.s}-${(m as SVGElement).dataset.f}`);
    await choice(page, '#pattern-roots', `Root on the ${root} string`);
    await choice(page, '#pattern-sides', `${side} frets`);
    await expect(page.locator('#pattern-speed').getByRole('radio', { name: 'Slow' })).toBeChecked();
    if (speed === 'Fast') await choice(page, '#pattern-speed', speed);
    await button(page, 'Play').click();
    await expect(button(page, 'Stop')).toBeVisible();
    await expectStarted(page, 1);
    const heard = [await lit()];
    const up = notes.split(' ');
    const all = [...up, ...up.slice(0, -1).reverse()];
    while (heard.length < all.length) {
      await page.clock.runFor(pace);
      await expectStarted(page, heard.length + 1);
      heard.push(await lit());
    }
    expect(heard).toEqual(all);
    const last = Math.max(pace, speed === 'Fast' ? pace * 3 : 0); // the last note is not cut short
    await page.clock.runFor(last - 10);
    await expect(on).toHaveCount(1);
    await page.clock.runFor(20);
    await expect(button(page, 'Play')).toBeVisible();
    await expect(on).toHaveCount(0);

    await button(page, 'Play').click();
    await button(page, 'Stop').click();
    await page.clock.runFor(pace * 2); // nothing more comes
    await expect(button(page, 'Play')).toBeVisible();
    await expect(on).toHaveCount(0);
    await button(page, 'Play').click();
    await expect(on).toHaveCount(1);
    await key(page, 'D');
    await page.clock.runFor(pace * 2);
    await expect(button(page, 'Play')).toBeVisible();
    await expect(on).toHaveCount(0);
    await page.locator('#pattern-neck .nk-root').first().click(); // any note can be pressed too
    await expect(on).toHaveCount(1);
  });

test('changes speed in the middle of a note, and keeps the speed in the account', async ({ page }) => {
  await listen(page);
  const { uid } = await openLocked(page, 'theory/scales/#scale=A-minor-pentatonic');
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 60_000);
  const lit = () => page.locator('#pattern-neck .is-on').evaluate((m) => `${(m as SVGElement).dataset.s}-${(m as SVGElement).dataset.f}`);
  await choice(page, '#pattern-sides', 'Higher frets');
  await button(page, 'Play').click();
  await expectStarted(page, 1);
  await page.clock.runFor(1190);
  expect(await lit()).toBe('0-5');
  await page.clock.runFor(110);
  await expectStarted(page, 2);
  expect(await lit()).toBe('0-8'); // since a tenth of a second
  await choice(page, '#pattern-speed', 'Fast');
  await page.clock.runFor(130);
  expect(await lit()).toBe('0-8');
  await page.clock.runFor(20);
  await expectStarted(page, 3);
  expect(await lit()).toBe('1-5');
  await page.clock.runFor(240);
  await expectStarted(page, 4);
  expect(await lit()).toBe('1-7');
  await page.clock.runFor(200);
  await choice(page, '#pattern-speed', 'Slow'); // this note gets longer
  await page.clock.runFor(900);
  expect(await lit()).toBe('1-7');
  await page.clock.runFor(100);
  await expectStarted(page, 5);
  expect(await lit()).toBe('2-5');
  await page.clock.runFor(800);
  await choice(page, '#pattern-speed', 'Fast'); // this one is over already
  await page.clock.runFor(10);
  await expectStarted(page, 6);
  expect(await lit()).toBe('2-7');

  await page.clock.resume();
  await expect.poll(async () => (await onlineChoices(uid))['patterns.speed']).toBe('fast');
  await page.goto('theory/arpeggios/');
  await inside(page).waitFor();
  await expect(page.locator('#pattern-speed').getByRole('radio', { name: 'Fast' })).toBeChecked();
});

test('keeps the screen on while it plays, and stops when the page is hidden', async ({ page }) => {
  await page.addInitScript(() => {
    let held = 0;
    const request = () => new Promise((done) => setTimeout(() => (held++, done({ release: async () => void held-- })), 120));
    Object.defineProperty(navigator, 'wakeLock', { value: { request } });
    Object.assign(window, { held: () => held });
  });
  await openLocked(page, 'theory/scales/');
  const held = () => page.evaluate(() => (window as unknown as { held(): number }).held());
  await button(page, 'Play').click();
  await expect.poll(held).toBe(1);
  await page.evaluate(() => {
    for (let i = 0; i < 3; i++) document.getElementById('pattern-play')!.click(); // off, on and off, faster than the screen's answer
  });
  await expect.poll(held).toBe(0);
  await page.waitForTimeout(500);
  expect(await held()).toBe(0);

  await button(page, 'Play').click();
  await expect.poll(held).toBe(1);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(button(page, 'Play')).toBeVisible();
  await expect.poll(held).toBe(0);
});

// a scale has the root on that line too, where there is room for it in a key
for (const { what, path, last, widths } of [
  { what: 'an arpeggio', path: 'arpeggios/#arpeggio=C-maj7', last: '#pattern-labels', widths: [761, 900, 980, 981, 1000, 1024, 1130, 1131, 1280, 1360, 1361, 1440] },
  { what: 'a scale in a key', path: 'scales/#scale=C-major', last: '#pattern-roots', widths: [900, 980, 1205, 1246, 1247, 1315, 1316, 1412, 1413, 1440, 1560, 1561] },
  { what: 'a scale', path: 'scales/#scale=major', last: '#pattern-roots', widths: [900, 980, 1205, 1290] },
])
  test(`keeps the controls of ${what} on one line on wide screens`, async ({ page, isMobile }) => {
    test.skip(isMobile);
    await openLocked(page, `theory/${path}`);
    for (const width of widths) {
      await page.setViewportSize({ width, height: 800 });
      const [play, end] = await Promise.all(['#pattern-play', last].map((id) => page.locator(id).boundingBox()));
      expect(Math.abs(play!.y - end!.y), `at ${width}`).toBeLessThan(20);
    }
  });

test('the first key moves nothing, on Scales or Arpeggios', async ({ page, isMobile }) => {
  test.skip(isMobile, 'the switch between notes and degrees has a line of its own there');
  for (const path of ['theory/scales/', 'theory/arpeggios/']) {
    await openLocked(page, path);
    const tops = () => page.evaluate(() => ['pattern-formula', 'pattern-play', 'pattern-neck'].map((id) => Math.round(document.getElementById(id)!.getBoundingClientRect().top)).join());
    for (const width of [800, 940, 1024, 1194, 1290, 1680]) {
      await page.setViewportSize({ width, height: 900 });
      await key(page, 'Generic');
      await twoFrames(page);
      const before = await tops();
      for (const name of ['C', 'F sharp or G flat']) {
        await key(page, name);
        await twoFrames(page);
        expect(await tops(), `${path} at ${width}`).toBe(before);
      }
    }
  }
});

test('Notes and Degrees can be changed while it plays', async ({ page }) => {
  await listen(page);
  await openLocked(page, 'theory/scales/#scale=A-minor-pentatonic');
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 60_000);
  await choice(page, '#pattern-sides', 'Higher frets');
  await button(page, 'Play').click();
  await expectStarted(page, 1);
  await page.clock.runFor(600);
  await choice(page, '#pattern-labels', 'Degrees');
  await expect(button(page, 'Stop')).toBeVisible();
  await expect(page.locator('#pattern-neck .is-on text')).toHaveText('1'); // the note that sounds stays lit
  await page.clock.runFor(700);
  await expectStarted(page, 2);
  await expect(page.locator('#pattern-neck .is-on text')).toHaveText('♭3');
});

test('on a phone, the notes that play are in view until someone scrolls', async ({ page, isMobile }) => {
  test.skip(!isMobile);
  test.slow(); // it listens to three patterns
  await listen(page);
  await openLocked(page, 'theory/scales/');
  for (const [path, height] of [['theory/scales/', 659], ['theory/scales/#scale=E-major', 553], ['theory/arpeggios/#arpeggio=C-maj7', 553]] as const) {
    await page.goto('about:blank'); // or a new hash would load nothing
    await page.goto(path);
    await inside(page).waitFor();
    await page.setViewportSize({ width: 393, height });
    await twoFrames(page);
    await choice(page, '#pattern-speed', 'Fast');
    await button(page, 'Play').scrollIntoViewIfNeeded();
    await button(page, 'Play').click();
    // every note that lights up, until it has played them all
    const seen = await page.evaluate(async () => {
      const notes = new Map<string, boolean>();
      while (document.querySelector('#pattern-play.is-playing')) {
        const on = document.querySelector<SVGElement>('#pattern-neck .is-on');
        const box = on?.getBoundingClientRect();
        if (on && box) notes.set(`${on.dataset.s}-${on.dataset.f}`, notes.get(`${on.dataset.s}-${on.dataset.f}`) || (box.top >= 0 && box.bottom <= innerHeight));
        await new Promise(requestAnimationFrame);
      }
      return [...notes];
    });
    expect(seen.length, path).toBeGreaterThan(7);
    expect(seen.filter(([, inView]) => !inView), path).toEqual([]);
  }
  // a finger that scrolls decides what is on the screen
  await button(page, 'Play').click();
  await page.evaluate(() => {
    dispatchEvent(new Event('touchmove'));
    scrollTo({ top: 0, behavior: 'instant' });
  });
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

test('a page that is moved by keyboard or by its scrollbar stays there while notes play', async ({ page, isMobile }) => {
  test.skip(isMobile);
  await listen(page);
  await openLocked(page, 'theory/scales/#scale=E-major');
  await page.setViewportSize({ width: 1280, height: 620 });
  const top = () => page.evaluate(() => scrollY);
  for (const move of [() => page.keyboard.press('End'), () => page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }))]) {
    await button(page, 'Play').click();
    await page.waitForTimeout(1100); // what it scrolls itself takes less
    await move();
    await page.waitForTimeout(600); // the End key scrolls there smoothly
    const there = await top();
    expect(there).toBeGreaterThan(500);
    await page.waitForTimeout(2600); // two slow notes
    await expect(page.locator('#pattern-play')).toHaveClass(/is-playing/);
    expect(await top()).toBe(there);
    await button(page, 'Stop').click();
  }
});

test('picks the string of the root beside Play, with the chords right below the neck', async ({ page, isMobile }) => {
  await openLocked(page, 'theory/scales/#scale=C-major');
  const switches = page.getByRole('group', { name: 'Where the root is' });
  await expect(switches.getByRole('radio')).toHaveCount(3);
  await expect(switches.locator('svg')).toHaveCount(0);
  const box = async (id: string) => (await page.locator(id).boundingBox())!;
  for (const width of isMobile ? [320, 360, 393, 600, 760] : [761, 900, 1024, 1150, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 850 });
    const [root, plank, chords] = [await box('#pattern-roots'), await box('.plank'), await box('.chords')];
    expect(Math.abs(root.x + root.width - plank.x - plank.width), `the right edge at ${width}`).toBeLessThan(1.5);
    expect(root.y + root.height, `above the neck at ${width}`).toBeLessThan(plank.y);
    expect(chords.y - plank.y - plank.height, `the chords at ${width}`).toBeLessThan(60);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `sideways at ${width}`).toBeLessThanOrEqual(width); // a phone's innerWidth grows with what is too wide
    for (const one of await switches.locator('label').all()) expect((await one.boundingBox())!.width, `a string at ${width}`).toBeGreaterThanOrEqual(38);
  }
  const low = page.getByRole('radio', { name: 'Root on the low E string' });
  await expect(low).toBeChecked();
  await expect(low).toHaveAccessibleDescription('fret 8');
  await low.focus();
  await page.keyboard.press('ArrowRight');
  const next = page.getByRole('radio', { name: 'Root on the A string' });
  await expect(next).toBeChecked();
  await expect(next).toHaveAccessibleDescription('frets 3 and 15');
  await choice(page, '#pattern-sides', 'Higher frets');
  expect(await frets(page)).toBe('3 5 7 15, 3 5 7 15, 3 5 7 15, 4 5, 3 5 6 15, 3 5 7 15'); // up from the C at fret 3, and the start of the same an octave higher
});

test('marks every root with a box, on the neck and in the chord boxes, and nothing else', async ({ page }) => {
  await openLocked(page, 'theory/scales/#scale=A-minor-pentatonic');
  const boxed = page.locator('#pattern-neck .nk-mark:has(rect.nk-dot) text');
  const round = page.locator('#pattern-neck .nk-mark:has(circle.nk-dot) text');
  expect(new Set(await boxed.allTextContents())).toEqual(new Set(['A']));
  expect(new Set(await round.allTextContents())).toEqual(new Set(['C', 'D', 'E', 'G']));
  const root = page.locator('#pattern-neck .nk-root .nk-dot').first();
  for (const [colorScheme, red] of [['light', 'rgb(200, 32, 15)'], ['dark', 'rgb(222, 35, 23)']] as const) {
    await page.emulateMedia({ colorScheme });
    await expect(root).toHaveCSS('fill', red);
  }

  await page.goto('theory/chord-chart/#chart=C-');
  await inside(page).waitFor();
  await choice(page, '#chart-labels', 'Notes');
  expect(new Set(await page.locator('.chart .cb-dot:has(rect) text').allTextContents())).toEqual(new Set(['C']));
  expect(await page.locator('.chart .cb-dot:has(circle) text').allTextContents()).not.toContain('C');
});

test('keeps what the dots say in the account', async ({ page }) => {
  const { uid } = await openLocked(page, 'theory/arpeggios/#arpeggio=Bb-m7');
  await choice(page, '#pattern-labels', 'Degrees');
  expect(new Set(await page.locator('#pattern-neck .nk-mark text').allTextContents())).toEqual(new Set(['1', '♭3', '5', '♭7']));
  await expect.poll(async () => (await onlineChoices(uid))['patterns.labels']).toBe('degrees');
  await page.goto('theory/chord-chart/#chart=C-');
  await inside(page).waitFor();
  await choice(page, '#chart-labels', 'Fingers');
  await expect.poll(async () => (await onlineChoices(uid))['chart.labels']).toBe('fingers');
  await page.goto('theory/scales/#scale=D-dorian');
  await inside(page).waitFor();
  await expect(page.locator('#pattern-labels').getByRole('radio', { name: 'Degrees' })).toBeChecked();
});

test('shows all ten arpeggios from three strings', async ({ page }) => {
  await openLocked(page, 'theory/arpeggios/');
  await expect(page.locator('#arpeggio-picks input')).toHaveCount(10);
  await expect(page.locator('#pattern-roots svg:has(.nk-mark)')).toHaveCount(3); // the small necks
  expect(await page.locator('#pattern-roots').evaluate((e) => parseFloat(getComputedStyle(e).marginTop))).toBeGreaterThan(10); // clear of the neck above them
  await choice(page, '#pattern-sides', 'Higher frets');
  // a major arpeggio, with its root at a pretend fret 8 of each string
  for (const [string, where] of [['low E', '8 12, 10, 10, 9, 8, 8 12'], ['A', ', 8 12, 10, 10, 10, 8'], ['D', ', , 8 12, 10, 11, 10']]) {
    await choice(page, '#pattern-roots', `Root on the ${string} string`);
    expect((await frets(page)).split(', ').join(', '), string).toBe(where);
  }
  await pick(page, 'arpeggio', 'Augmented 7');
  await expect(title(page)).toHaveText('Augmented 7');
  await expect(page.locator('#pattern-words')).toContainText('Written 7♯5');
  await expect(formula(page)).toHaveText('Formula: 1, 3, sharp 5, flat 7');
  await key(page, 'E');
  await expect(title(page)).toHaveText('E7♯5');
  await page.locator('#arpeggio-chord').click();
  await expect(page).toHaveURL(/theory\/chord-chart\/#chart=E-7s5$/);
  await expect(kind(page, '7s5').locator('h3')).toHaveText('E7♯5');
  await expect(kind(page, '7s5')).toBeInViewport();
});

test('charts every kind of chord by the string of its root', async ({ page }) => {
  await openLocked(page, 'theory/chord-chart/');
  const major = kind(page, 'maj');
  await expect(major.locator('h3')).toHaveText('Major');
  await expect(major.locator('.cells')).toHaveText(/^\s*1\s*3\s*5\s*$/);
  await expect(page.locator('.kind')).toHaveCount(25);
  for (const row of await page.locator('.kind').all()) for (const cell of await row.locator('.shapes').all()) expect(await cell.locator('.shape').count(), await row.getAttribute('id') ?? '').toBeGreaterThan(0);
  await expect(page.locator('#chart-notes')).toBeHidden();
  await major.getByRole('button').first().click(); // sounds without a key, and without an error
  await expect(major.getByRole('button').first()).toHaveAccessibleName(/^major\. root on the low E string/);

  await key(page, 'G');
  await expect(page).toHaveURL(/#chart=G$/);
  await expect(major.locator('h3')).toHaveText('G');
  await expect(major.locator('.cells')).toHaveText(/1\s*G\s*3\s*B\s*5\s*D/);
  await expect(major.locator('.shape .cap').first()).toHaveText('Frets 3 to 5');
  await choice(page, '#chart-labels', 'Notes');
  await expect(major.locator('.shape').first()).toContainText('G');
  await expect(kind(page, 'm7').getByRole('link', { name: /^All shapes/ })).toHaveAttribute('href', /tools\/chord-lookup\/#chord=G-m7$/);

  const fold = page.locator('#chart-fold summary');
  if (await fold.isVisible()) await fold.click();
  await page.locator('#chart-picks').getByRole('link', { name: 'Diminished 7' }).click();
  await expect(kind(page, 'dim7').locator('h3')).toHaveText('Gdim7');
  await expect(kind(page, 'dim7').locator('h3')).toBeFocused();
  await expect(kind(page, 'dim7')).toBeInViewport();
  await expect(page).toHaveURL(/#chart=G-dim7$/);
  await key(page, 'C sharp or D flat'); // stays there, and the whole group has one name for the root
  await expect(page).toHaveURL(/#chart=(Cs|Db)-dim7$/);
  await expect(kind(page, 'dim7').locator('h3')).toHaveText('C♯dim7');
  await expect(kind(page, 'dim7').locator('h3')).toBeInViewport();
  await expect(page.locator('#kind-m h3, #kind-m6 h3, #kind-mmaj7 h3')).toHaveText(['C♯m', 'C♯m6', 'C♯m(maj7)']);
  await expect(page.locator('#kind-7 h3, #kind-7b9 h3')).toHaveText(['D♭7', 'D♭7♭9']);
});

test('the dots of the chart are large enough to read, and the keys keep their distance', async ({ page, isMobile }) => {
  await openLocked(page, 'theory/chord-chart/');
  for (const path of ['#chart=maj', '#chart=F-maj']) {
    await page.evaluate((hash) => (location.hash = hash), path);
    for (const width of isMobile ? [375, 393, 430] : [700, 768, 834, 900, 980, 1024, 1194, 1280, 1290, 1440, 1680]) {
      await page.setViewportSize({ width, height: 900 });
      await twoFrames(page);
      const { one, two, gap, past } = await page.evaluate(() => {
        const size = (t: SVGTextElement) => parseFloat(getComputedStyle(t).fontSize) * t.getScreenCTM()!.a;
        const texts = [...document.querySelectorAll<SVGTextElement>('#chart-rows .cb-dot text')];
        const smallest = (letters: number) => Math.min(...texts.filter((t) => t.textContent!.length === letters).map(size));
        const keys = [...document.querySelectorAll('#keys label > span')].map((k) => k.getBoundingClientRect());
        const gaps = keys.slice(1).flatMap((k, i) => (Math.abs(k.top - keys[i].top) < 4 ? [k.left - keys[i].right] : []));
        const switches = document.querySelector('#chart-labels')!.getBoundingClientRect();
        const head = document.querySelector('#chart-heads p')!.getBoundingClientRect();
        return { one: smallest(1), two: smallest(2), gap: Math.min(...gaps), past: head.width ? switches.right - head.left : 0 };
      });
      const where = `${path} at ${width}`;
      expect(one, where).toBeGreaterThan(path.includes('F-') ? 8.5 : 10.5);
      expect(two, where).toBeGreaterThan(path.includes('F-') ? 7.6 : 9.3);
      expect(gap, where).toBeGreaterThan(3);
      expect(past, where).toBeLessThan(0.5);
    }
  }
});

test('marks where someone is in the chart, whatever the height of the window', async ({ page, isMobile }) => {
  test.skip(isMobile, 'the list is folded away');
  await openLocked(page, 'theory/chord-chart/');
  const now = page.locator('#chart-picks [aria-current]');
  for (const [height, name] of [[700, 'Minor 6'], [1400, 'Diminished 7'], [900, 'Power chord']] as const) {
    await page.setViewportSize({ width: 1280, height });
    await page.locator('#chart-picks').getByRole('link', { name }).click();
    await expect(now, `${name} at ${height}`).toContainText(name);
    await expect(now).toBeInViewport({ ratio: 1 });
  }
  await kind(page, 'maj7').evaluate((e) => scrollTo(0, e.getBoundingClientRect().top + scrollY - 60));
  await expect(now).toContainText('Major 7');
});

test('leaves the focus on the folded list after a choice', async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 900 });
  await openLocked(page, 'theory/scales/');
  await pick(page, 'scale', 'Dorian');
  await expect(page.locator('#scale-fold summary')).toBeFocused();
  await expect(page.locator('#scale-fold')).not.toHaveAttribute('open');
});

test('the keys and the lists work from the keyboard', async ({ page, isMobile }) => {
  test.skip(isMobile);
  await openLocked(page, 'theory/scales/');
  await page.locator('#keys input:checked').focus();
  for (const _ of [1, 2, 3]) await page.keyboard.press('ArrowRight');
  await expect(title(page)).toHaveText('D major');
  await page.locator('#scale-picks input:checked').focus();
  await page.keyboard.press('ArrowDown');
  await expect(title(page)).toHaveText('D Dorian');
  // Tab goes through the open group and on to the next title, also when nothing in the group is chosen
  await page.keyboard.press('Tab');
  await expect(group(page, 'Pentatonic and blues')).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('radio', { name: 'Major pentatonic' })).toBeFocused();
  await expect(title(page)).toHaveText('D Dorian');
  await page.keyboard.press('ArrowDown');
  await expect(title(page)).toHaveText('D minor pentatonic');
  await expect(page.locator('#scale-picks input:checked')).toHaveCount(1);
  await expect(page.locator('#scale-picks input:checked')).toBeFocused();
  await page.locator('#pattern-neck .nk-mark[tabindex="0"]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#pattern-neck .is-on')).toHaveCount(1);
});

const VIEWS = { 'theory/scales/': ['#scale=minor-blues', '#scale=Ds-hungarian-minor', '#scale=Gs-half-whole-diminished'], 'theory/arpeggios/': ['#arpeggio=dim7', '#arpeggio=Cs-m7b5'], 'theory/chord-chart/': ['#chart=', '#chart=Cs'] };
for (const [path, views] of Object.entries(VIEWS))
  for (const colorScheme of ['light', 'dark'] as const)
    test(`/${path} is accessible and fits in ${colorScheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await openLocked(page, path + views[0]);
      const size = page.viewportSize()!;
      for (const view of views) {
        await page.evaluate((h) => (location.hash = h), view);
        await expect(page.locator('#keys input:checked')).toHaveAttribute('value', view === views[0] ? '' : /\d/);
        const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
        expect(violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.html.slice(0, 160)).join(' | ')}`), view).toEqual([]);
        for (const width of [320, 390, 667, 820, 1000, 1280, 2560]) {
          await page.setViewportSize({ width, height: 800 });
          // two frames later everything that follows the width is drawn again
          expect(await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(document.documentElement.scrollWidth - innerWidth))))), `${view} at ${width}`).toBeLessThanOrEqual(0);
        }
        await page.setViewportSize(size);
      }
    });
