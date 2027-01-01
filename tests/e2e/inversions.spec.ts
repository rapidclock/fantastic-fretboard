import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { inside, newEmail, openLocked } from './pretend';
import { expectNotes, listen } from './sounds';
import { chord } from '../../src/lib/harmony/chords';
import { shapesFor } from '../../src/lib/harmony/shapes';

const open = (page: Page, hash = '#inversions=C-maj', email?: string) => openLocked(page, `tools/chord-lookup/${hash}`, email);
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const tab = (page: Page, name: string) => page.locator('#modes').getByRole('radio', { name, exact: true });
const name = (page: Page) => page.locator('#chord-name [aria-hidden]');
const words = (page: Page) => page.locator('#chord-words');
const place = (page: Page) => page.locator('.cc-place');
const titles = (page: Page) => page.locator('.turn h3');
/** The small drawing of an inversion with its lowest note on a string, counted from low E. */
const box = (page: Page, row: number, column: number) => page.locator(`.turn[data-row="${row}"] .mini[data-column="${column}"]`);
const chosen = (page: Page) => page.locator('.mini[aria-pressed="true"]').evaluateAll((all) => all.map((b) => `${b.closest<HTMLElement>('.turn')!.dataset.row}-${(b as HTMLElement).dataset.column}`));
/** What a drawing says from the lowest string up. */
const dots = (page: Page, row: number, column: number) => box(page, row, column).locator('.cb-dot text').allTextContents().then((all) => all.join(' '));
/** The names on the neck, from left to right, with the chosen one marked. */
const rungs = (page: Page) => page.locator('.rung-name').evaluateAll((all) => all.sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left).map((g) => g.textContent + (g.classList.contains('on') ? '*' : '')));
const label = (page: Page, text: string) => page.locator('#labels').getByRole('radio', { name: text }).click({ force: true });
const root = (page: Page, note: string) => page.locator('#roots').getByRole('radio', { name: note, exact: true }).click({ force: true });
/** On a phone the kinds of chord and the basses are folded away. */
async function unfold(page: Page, id: 'kinds' | 'bass') {
  const fold = page.locator(`#${id}-fold summary`);
  if ((await fold.isVisible()) && !(await page.locator(`#${id}`).isVisible())) await fold.click();
}
async function pick(page: Page, kind: string) {
  await unfold(page, 'kinds');
  await page.locator('#kinds').getByRole('radio', { name: kind, exact: true }).click({ force: true });
}
async function pickBass(page: Page, note: string) {
  await unfold(page, 'bass');
  // a note of the chord has the inversion below it
  await page.locator('#bass label').filter({ hasText: new RegExp(`^\\s*${note}(root|1st|2nd|3rd|inverted)?\\s*$`) }).click();
}

test.use({ contextOptions: { reducedMotion: 'reduce' } });
let problems: string[];
test.beforeEach(({ page }) => {
  problems = [];
  page.on('pageerror', (e) => problems.push(String(e)));
});
test.afterEach(() => expect(problems).toEqual([]));

test('shows which note is the lowest in each inversion, on every set of strings', async ({ page, isMobile }) => {
  await open(page, '#chord=C-maj');
  await label(page, 'Notes');
  await tab(page, 'Inversions').check({ force: true });
  await expect(page).toHaveURL(/#inversions=C-maj$/);
  await expect(name(page)).toHaveText('C');
  await expect(words(page)).toHaveText('C major, root position');
  await expect(place(page)).toHaveText('Root position Frets 3 to 5');
  await expect(titles(page)).toHaveText(['Root position C', '1st inversion C/E', '2nd inversion C/G']);
  await expect(page.locator('.mini')).toHaveCount(12);
  for (const [row, notes] of ['C E G', 'E G C', 'G C E'].entries()) for (let column = 0; column < 4; column++) expect(await dots(page, row, column)).toBe(notes);
  expect(await chosen(page)).toEqual(['0-3']);
  // all six strings, those that nobody plays faint, and the lowest note in the color of its interval
  await expect(page.locator('.mini .cb-string')).toHaveCount(12 * 6);
  await expect(page.locator('.mini .cb-string.cb-idle')).toHaveCount(12 * 3);
  await expect(page.locator('.turn[data-row="0"] .cb-low')).toHaveCount(0); // the root has its own
  await expect(page.locator('.turn[data-row="1"] .cb-low.i3')).toHaveCount(4);
  await expect(page.locator('.turn[data-row="2"] .cb-low.i5')).toHaveCount(4);
  if (!isMobile) {
    expect(await rungs(page)).toEqual(['2nd inversion', 'Root position*', '1st inversion', '2nd inversion']);
    await expect(page.locator('#chart-neck .nk-mark text')).toHaveCount(12);
    await expect(page.locator('#chart-neck .nk-mute')).toHaveCount(0);
  }
  for (const hidden of ['#shapes', '#favorite', '.wide-only']) await expect(page.locator(hidden)).toBeHidden();

  // the chart has the full shapes, as before
  await tab(page, 'Chord chart').check({ force: true });
  await expect(page).toHaveURL(/#chord=C-maj$/);
  await expect(page.locator('#shapes h3')).toHaveText(['Open', 'Root on the low E string', 'Root on the A string', 'Root on the D string']);
  for (const hidden of ['#inversions', '#play-all']) await expect(page.locator(hidden)).toBeHidden();
  await expect(button(page, 'Mark preferred shape')).toBeVisible();
  await expect(page.locator('.rung, .rung-name')).toHaveCount(0);
  await expect(words(page)).toHaveText('C major, also Cmaj or CM');
});

test('goes up the neck with the arrows, and plays each inversion', async ({ page, isMobile }) => {
  await listen(page);
  await open(page);
  await button(page, 'Next shape').click();
  await expectNotes(page, [64, 67, 72]);
  await expect(name(page)).toHaveText('C/E');
  await expect(words(page)).toHaveText('C major over E, 1st inversion');
  await expect(place(page)).toHaveText('1st inversion Frets 8 to 9');
  await expect(page).toHaveURL(/#inversions=C-maj-E$/);
  await expect(page.locator('#formula .bass')).toHaveAccessibleName('3, E, in the bass');
  expect(await chosen(page)).toEqual(['1-3']);
  await button(page, 'Next shape').click();
  await expectNotes(page, [67, 72, 76]); // above fret 12: the small drawing shows that one now
  await expect(place(page)).toHaveText('2nd inversion Frets 12 to 13');
  await expect(box(page, 2, 3)).toHaveAccessibleName(/^C major over G\. 2nd inversion\. G, B and high E strings\. Frets 12 to 13\. /);
  if (!isMobile) expect(await rungs(page)).toEqual(['2nd inversion', 'Root position', '1st inversion', '2nd inversion*']);
  await button(page, 'Next shape').click();
  await expectNotes(page, [55, 60, 64]); // and back to the first
  await expect(place(page)).toHaveText('2nd inversion Fret 1');
  await expect(box(page, 2, 3)).toHaveAccessibleName(/Fret 1\. Strings from low E: not played, not played, not played, open, fret 1, open\.$/);
  await button(page, 'Next shape').click();
  await expectNotes(page, [60, 64, 67]);
  await expect(name(page)).toHaveText('C');
});

test('picks an inversion from the drawings, the bass row and the neck', async ({ page, isMobile }) => {
  await listen(page);
  await open(page);
  await box(page, 1, 1).click();
  await expectNotes(page, [52, 55, 60]);
  await expect(name(page)).toHaveText('C/E');
  await expect(box(page, 1, 1)).toHaveAttribute('aria-pressed', 'true');
  // the bass row stays on these strings, and says which inversion each note makes
  await pickBass(page, 'G');
  await expectNotes(page, [55, 60, 64]);
  expect(await chosen(page)).toEqual(['2-1']);
  await unfold(page, 'bass');
  const bass = page.locator('#bass');
  await expect(bass.locator('small')).toHaveText(['root', '1st', '2nd']);
  await expect(bass.getByRole('radio', { name: 'G, 2nd inversion' })).toBeChecked();
  await expect(bass.getByRole('radio', { name: 'C, root position' })).not.toBeChecked();
  await expect(bass.getByRole('radio', { name: 'D, not in the chord' })).toBeEnabled();
  if (isMobile) return;
  expect(await rungs(page)).toEqual(['Root position', '1st inversion', '2nd inversion*', 'Root position']);
  // a note of another inversion, its patch, and its name
  await page.getByRole('button', { name: /^E, 3, finger \d, Root position, D string, fret 14$/ }).click();
  await expectNotes(page, [60, 64, 67]);
  await expect(place(page)).toHaveText('Root position Frets 12 to 15');
  await page.locator('.rung-name').filter({ hasText: '1st inversion' }).click();
  await expectNotes(page, [52, 55, 60]);
  await page.locator('.rung').first().dispatchEvent('click');
  await expectNotes(page, [48, 52, 55]);
  // a note of the chosen one sounds alone
  await page.locator('#chart-neck .nk-root').click();
  await expectNotes(page, [48]);
  await expect(name(page)).toHaveText('C');
});

test('puts a bass from outside the chord below the inversions', async ({ page, isMobile }) => {
  await listen(page);
  await open(page);
  await label(page, 'Notes');
  await pickBass(page, 'D');
  await expectNotes(page, [50, 60, 64, 67]);
  await expect(name(page)).toHaveText('C/D');
  await expect(words(page)).toHaveText('C major over D, not an inversion: D isn’t in the chord');
  await expect(titles(page)).toHaveText(['Root position over D', '1st inversion over D', '2nd inversion over D']);
  await expect(place(page)).toHaveText('Root position over D Frets 3 to 5');
  for (const drawing of await page.locator('.mini').all()) expect((await drawing.locator('.cb-dot text').allTextContents())[0]).toBe('D');
  if (!isMobile) expect(await rungs(page)).toEqual(['Root position*']); // the patch leaves out the D
  await box(page, 1, 2).click();
  await expectNotes(page, [50, 64, 67, 72]);
  if (!isMobile) {
    await page.locator('.rung').dispatchEvent('click');
    await expectNotes(page, [50, 64, 67, 72]);
  }
  // another bass stays below the same inversion
  await pickBass(page, 'B♭');
  await expect(name(page)).toHaveText('C/B♭');
  await expect(page.locator('.turn.on h3')).toHaveText('1st inversion over B♭');
  await expect(page).toHaveURL(/#inversions=C-maj-Bb$/);
  // and a note of the chord makes an inversion again
  await pickBass(page, 'E');
  await expect(words(page)).toHaveText('C major over E, 1st inversion');
  await expect(titles(page)).toHaveText(['Root position C', '1st inversion C/E', '2nd inversion C/G']);
});

test('shows big chords with each of their notes in the bass', async ({ page, isMobile }) => {
  await open(page, '#inversions=Bb-9-C');
  await expect(titles(page)).toHaveText(['Root position B♭9', '1st inversion B♭9/D', '2nd inversion B♭9/F', '3rd inversion B♭9/A♭', '9 in the bass B♭9/C']);
  await expect(words(page)).toContainText('B♭ dominant 9 over C, 9 in the bass');
  await expect(page.locator('.turn.on')).toHaveAttribute('data-row', '4');
  await expect(page.locator('.rung-name')).toHaveCount(0); // they are all over the neck
  if (!isMobile) await expect(page.locator('#chart-neck :is(.nk-ghost, .nk-ghost-root)')).toHaveCount(0);
  await pickBass(page, 'E');
  await expect(titles(page).first()).toHaveText('Over E B♭9/E');
  await expect(words(page)).toContainText('not an inversion');
  await box(page, 1, 0).click();
  await expect(name(page)).toHaveText('B♭9');
  await expect(titles(page).first()).toHaveText('Over E B♭9/E'); // it is still there to go back to
  // a bass that no hand can reach can't be chosen
  await page.evaluate(() => (location.hash = '#inversions=C-maj9'));
  await unfold(page, 'bass');
  await expect(page.locator('#bass').getByRole('radio', { name: 'E flat, not in the chord' })).toBeDisabled();
});

test('keeps the inversion and the strings for the next chord', async ({ page }) => {
  await open(page);
  await box(page, 2, 2).click();
  await root(page, 'G');
  await expect(name(page)).toHaveText('G/D');
  await expect(words(page)).toHaveText('G major over D, 2nd inversion');
  expect(await chosen(page)).toEqual(['2-2']);
  await pick(page, 'minor 7');
  await expect(name(page)).toHaveText('Gm7/D');
  expect(await chosen(page)).toEqual(['2-2']);
  await button(page, 'Previous shape').click(); // whichever it is
  await box(page, 3, 1).click();
  await expect(name(page)).toHaveText('Gm7/F');
  await pick(page, 'minor'); // has no 7
  await expect(name(page)).toHaveText('Gm');
  await pick(page, 'power chord');
  await expect(titles(page)).toHaveText(['Root position G5', 'Inverted G5/D']);
  await box(page, 1, 0).click();
  await expect(words(page)).toHaveText('G power chord over D, inverted');
  // over a bass from outside as well, as long as it is outside
  await page.evaluate(() => (location.hash = '#inversions=C-maj-D'));
  await box(page, 2, 1).click();
  await pick(page, 'minor');
  await expect(name(page)).toHaveText('Cm/D');
  await expect(page.locator('.turn.on h3')).toHaveText('2nd inversion over D');
  await pickBass(page, 'B♭');
  await expect(page.locator('.turn.on h3')).toHaveText('2nd inversion over B♭');
  await pick(page, 'minor 7'); // has the B♭
  await expect(name(page)).toHaveText('Cm7/B♭');
  await expect(words(page)).toContainText('3rd inversion');
});

test('opens where an address points', async ({ page }) => {
  await open(page, '#inversions=D-maj-Fs');
  await expect(tab(page, 'Inversions')).toBeChecked();
  await expect(name(page)).toHaveText('D/F♯');
  await expect(page.locator('.turn.on h3')).toHaveText('1st inversion D/F♯');
  await button(page, 'Next shape').click();
  await expect(name(page)).toHaveText('D/A');
  await page.reload();
  await inside(page).waitFor();
  await expect(tab(page, 'Inversions')).toBeChecked();
  await expect(name(page)).toHaveText('D/A');
  // holding a key on an arrow doesn't write more addresses than Safari takes, and the last one is right
  const writes = await page.evaluate(() => {
    const real = history.replaceState.bind(history);
    let count = 0;
    history.replaceState = (...args) => {
      count++;
      real(...args);
    };
    for (let i = 0; i < 121; i++) document.querySelector<HTMLElement>('#stepper .cc-step:last-of-type')!.click();
    return count;
  });
  expect(writes).toBeLessThan(60);
  await expect(name(page)).toHaveText('D');
  await expect(page.locator('#formula .bass')).toHaveCount(0);
  await expect(page).toHaveURL(/#inversions=D-maj$/);
  await page.evaluate(() => (location.hash = '#chord=A-m7-G'));
  await page.reload();
  await inside(page).waitFor();
  await expect(tab(page, 'Chord chart')).toBeChecked();
  await expect(name(page)).toHaveText('Am7/G');
  // the other tab takes the chord along, bass and all
  await tab(page, 'Inversions').check({ force: true });
  await expect(name(page)).toHaveText('Am7/G');
  await expect(page.locator('.turn.on h3')).toHaveText('3rd inversion Am7/G');
  await tab(page, 'Reverse lookup').check({ force: true });
  await expect(page.locator('#chart')).toBeHidden();
  await expect(page).toHaveURL(/#notes/);
  await tab(page, 'Inversions').check({ force: true });
  await expect(name(page)).toHaveText('Am7/G');
  await expect(page).toHaveURL(/#inversions=A-m7-G$/);
  // spelled the other way, it stays where it is
  await page.evaluate(() => (location.hash = '#inversions=Cs-m'));
  await box(page, 2, 1).click();
  const before = await place(page).textContent();
  await page.locator('#respell').click();
  await expect(name(page)).toHaveText('D♭m/A♭');
  expect(await chosen(page)).toEqual(['2-1']);
  await expect(place(page)).toHaveText(before!);
});

test('the chart is where it was left after a look at the inversions', async ({ page }) => {
  await open(page, '#chord=G-maj');
  await page.locator('#shapes .shape').nth(2).click();
  await tab(page, 'Inversions').check({ force: true });
  await tab(page, 'Chord chart').check({ force: true });
  await expect(page.locator('#shapes .shape').nth(2)).toHaveAttribute('aria-pressed', 'true');
});

test('plays them all, one after the other, and stops when asked', async ({ page }) => {
  await listen(page);
  await open(page);
  const all = page.locator('#play-all');
  await expect(all).toHaveText('Play all');
  await all.click();
  await expect(all).toHaveText('Stop');
  await expect(page.locator('#chord-name').locator('..')).toHaveAttribute('aria-live', 'off');
  await expect(name(page)).toHaveText('C/E', { timeout: 15_000 });
  await expect(page.locator('.turn.on')).toHaveAttribute('data-row', '1');
  await expectNotes(page, [55, 60, 64, 60, 64, 67, 64, 67, 72, 67, 72, 76], true);
  await expect(all).toHaveText('Play all', { timeout: 15_000 });
  await expect(name(page)).toHaveText('C'); // where it began
  const gaps = await page.evaluate(() => (window as unknown as { starts: number[] }).starts).then((starts) => [3, 6, 9].map((i) => starts[i] - starts[i - 3]));
  for (const gap of gaps) expect(gap).toBeGreaterThan(1);

  // pressing it again stops there
  await all.click();
  await expectNotes(page, [55, 60, 64], true);
  await expect(name(page)).toHaveText('C/G');
  await all.click();
  await expect(all).toHaveText('Play all');
  await expect(name(page)).toHaveText('C/G');
  // so does anything else that is chosen
  await all.click();
  await expectNotes(page, [55, 60, 64], true);
  await box(page, 1, 0).click();
  await expect(all).toHaveText('Play all');
  await expectNotes(page, [52, 55, 60], true);
  const note = page.locator('#chart .tone').nth(1);
  for (const stop of [() => note.click(), () => page.keyboard.press('Escape')]) {
    await all.click();
    await expect(all).toHaveText('Stop');
    await stop();
    await expect(all).toHaveText('Play all');
  }
  await all.click();
  await expect(all).toHaveText('Stop');
  await tab(page, 'Chord chart').check({ force: true });
  await tab(page, 'Inversions').check({ force: true });
  await expect(all).toHaveText('Play all');
});

test('an interval that is marked has the neck to itself', async ({ page, isMobile }) => {
  await listen(page);
  await open(page);
  await page.locator('#chart .bracket').filter({ hasText: 'C up to E' }).click();
  await expectNotes(page, [60, 64]);
  await expect(page.locator('.rung-name')).toHaveCount(0);
  await expect(page.locator(isMobile ? '#stepper .chosen' : '#chart-neck .chosen')).toHaveCount(2);
  if (!isMobile) await expect(page.locator('#chart-neck .nk-mark')).toHaveCount(3);
  // the next inversion shows all of them again
  await button(page, 'Next shape').click();
  await expect(page.locator('#chart .bracket.chosen, #chart .lit')).toHaveCount(0);
  if (!isMobile) expect(await rungs(page)).toHaveLength(4);
});

test('a small shape that someone prefers stays in the chart', async ({ page }) => {
  const { uid } = await open(page, '#chord=C-maj');
  await expect(page.locator('#shapes .shape')).toHaveCount(6);
  // chosen before the inversions had a view of their own
  const small = shapesFor(chord('C', 'maj')).filter((s) => s.group === 'inversion')[3];
  await page.evaluate(([who, id]) => localStorage.setItem(`fantastic-fretboard.preferences.${who}`, JSON.stringify({ v: 1, p: { 'shape.maj': [id, Date.now()] } })), [uid, small.id]);
  await page.reload();
  await inside(page).waitFor();
  const shapes = page.locator('#shapes .shape');
  await expect(shapes).toHaveCount(7);
  await expect(shapes.last()).toHaveAttribute('aria-pressed', 'true');
  await expect(shapes.last().locator('.star')).toHaveCount(1);
  await expect(button(page, 'Preferred shape for major')).toHaveAttribute('aria-pressed', 'true');
  await root(page, 'D');
  await expect(shapes.last().locator('.star')).toHaveCount(1); // for every root
  // it can be let go of, and is among the inversions all the same
  await button(page, 'Preferred shape for major').click();
  await expect(page.locator('#shapes .star')).toHaveCount(0);
  await root(page, 'C');
  await expect(shapes).toHaveCount(6);
  await tab(page, 'Inversions').check({ force: true });
  await expect(page.locator('.mini')).toHaveCount(12);
});

test('says fingers, degrees or notes everywhere', async ({ page, isMobile }) => {
  await open(page, '#inversions=C-maj7-E');
  const neck = page.locator('#chart-neck .nk-mark:not(.nk-ghost, .nk-ghost-root) text');
  for (const [what, small, big] of [['Fingers', '2 4 1 3', '3 1 4 2'], ['Degrees', '3 7 1 5', '5 1 7 3'], ['Notes', 'E B C G', 'G C B E']]) {
    await label(page, what);
    expect(await dots(page, 1, 2)).toBe(small);
    if (!isMobile) await expect(neck).toHaveText(big.split(' ')); // from the high E string down
  }
  await expect(page.locator('#stepper .cb-low.i3')).toHaveCount(1);
});

test('works from the keyboard', async ({ page, isMobile }) => {
  test.skip(isMobile);
  await listen(page);
  await open(page);
  await tab(page, 'Chord chart').focus();
  await page.keyboard.press('ArrowRight');
  await expect(tab(page, 'Inversions')).toBeFocused();
  await expect(tab(page, 'Reverse lookup')).not.toBeChecked();
  await box(page, 1, 3).focus();
  await page.keyboard.press('Enter');
  await expectNotes(page, [64, 67, 72]);
  await expect(box(page, 1, 3)).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(box(page, 2, 0)).toBeFocused();
  await page.keyboard.press('Space');
  await expectNotes(page, [43, 48, 52]);
  await page.locator('#bass').getByRole('radio', { name: 'G, 2nd inversion' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(name(page)).toHaveText('C/A♭');
  await expect(page.locator('#bass').getByRole('radio', { name: 'A flat, not in the chord' })).toBeFocused();
});

/** Goes through every kind of chord and every inversion in the page, and reports what moved, touches or is too wide. Going through the inversions of one chord, nothing may move at all. */
const tour = (page: Page) =>
  page.evaluate(async () => {
    const all = (q: string) => [...document.querySelectorAll<HTMLElement>(q)].filter((e) => e.checkVisibility());
    const press = (q: string) => document.querySelector<HTMLElement>(q)!.click();
    const frames = async () => {
      for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
    };
    const bad = new Set<string>();
    /** Where the parts are on the page. */
    const where = (...parts: string[]) => parts.flatMap((q) => all(q).map((e, i) => [`${q} ${i}`, e.getBoundingClientRect()] as const)).map(([what, r]) => ({ what, at: [r.left, r.top + scrollY, r.width, r.height] }));
    const fixed = ['#modes', '#chart .head', '#bass', '#chart-neck', '#stepper .cc-step', '#labels', '#strum', '#play-all'];
    const say = (at?: number[]) => at?.map((n) => n.toFixed(1)).join(' ');
    const differ = (words: string, a: Where, b: Where) => a.forEach(({ what, at }, i) => at.some((n, j) => !(Math.abs(n - b[i]?.at[j]) < 1)) && bad.add(`${words}: ${what} ${say(at)}, then ${say(b[i]?.at)}`));
    type Where = ReturnType<typeof where>;
    let first: Where | undefined;
    // over C♭, a D♭maj13 has seven notes, and six in its own inversions
    for (const [root, bass, only] of [[0, 0], [8, 10], [1, 11, 'maj13']] as const)
      for (const kind of [...document.querySelectorAll<HTMLInputElement>('#kinds input')].map((i) => i.value)) {
        if (only && kind !== only) continue;
        press(`#roots input[value="${root}"]`);
        press(`#kinds input[value="${kind}"]`);
        if (root !== bass && !document.querySelector(`#bass input[value="${bass}"]:disabled`)) press(`#bass input[value="${bass}"]`);
        await frames();
        const chord = document.querySelector('#chord-name [aria-hidden]')!.textContent!;
        // a sixth bracket below the notes takes a line more
        if (all('#chart .tone').length < 7) differ(`${chord} moved`, (first ??= where(...fixed)), where(...fixed));
        const start = where(...fixed, '#inversions', '.turn', '.mini');
        const steps = all('.mini').length;
        for (let i = 0; i < steps; i++) {
          if (i % 2) press('#stepper .cc-step:last-of-type');
          else all('.mini')[i].click();
          const words = `${chord}, ${document.querySelector('.cc-place')!.textContent}`;
          differ(`${words} moved`, start, where(...fixed, '#inversions', '.turn', '.mini'));
          const names = [...document.querySelectorAll('.rung-name rect')].filter((e) => e.checkVisibility()).map((e) => e.getBoundingClientRect()).sort((a, b) => a.left - b.left);
          names.forEach((r, j) => j && r.left - names[j - 1].right < 2 && bad.add(`${words}: two names touch`));
          const neck = document.querySelector('#chart-neck')!.getBoundingClientRect();
          if (names.length && (names[0].left < neck.left || names.at(-1)!.right > neck.right)) bad.add(`${words}: a name is past the neck`);
        }
        for (const e of all('.turn h3, #bass small, .cc-place, .mini')) if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth) bad.add(`${chord}: ${e.textContent} is cut off`);
        // about as large as the small drawings in the chart
        for (const s of document.querySelectorAll<SVGSVGElement>('.mini svg')) if (s.getBoundingClientRect().width / s.viewBox.baseVal.width < (innerWidth > 760 ? 0.69 : 0.575)) bad.add(`${chord}: a drawing is too small`);
        if (document.documentElement.scrollWidth > innerWidth) bad.add(`${chord}: too wide`);
      }
    return [...bad].slice(0, 10);
  });
for (const width of [1440, 1290, 985, 927, 768, 412, 320])
  test(`nothing moves from inversion to inversion, and names keep apart: ${width}`, async ({ page, isMobile }) => {
    test.skip(isMobile !== width < 700);
    test.slow();
    await open(page);
    await page.setViewportSize({ width, height: 900 });
    await expect(page.locator('#inversions')).toBeVisible();
    await label(page, 'Notes');
    expect(await tour(page)).toEqual([]);
  });

test('nothing moves while all of them play', async ({ page }) => {
  await open(page, '#inversions=C-maj7');
  const where = () => page.evaluate(() => ['#strum', '#play-all', '#labels', '#chart-neck', '#inversions', '.turn', '.mini', '#modes'].flatMap((q) => [...document.querySelectorAll(q)].filter((e) => e.checkVisibility()).map((e) => e.getBoundingClientRect())).map((r) => [r.left, r.top + scrollY, r.width, r.height].map(Math.round).join()));
  const before = await where();
  await page.locator('#play-all').click();
  await expect(page.locator('#play-all')).toHaveText('Stop');
  expect(await where()).toEqual(before);
  await expect(name(page)).not.toHaveText('Cmaj7', { timeout: 15_000 });
  expect(await where()).toEqual(before);
});

test('the reverse lookup has its brackets above the notes, clear of the three tabs', async ({ page, isMobile }) => {
  test.skip(isMobile);
  await open(page, '#notes=x-3-2-0-1-0');
  for (const width of [1230, 1290, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    await expect(page.locator('#reverse .above')).toBeVisible();
    const [tabs, brackets] = await Promise.all(['#modes', '#reverse .spelled'].map((q) => page.locator(q).boundingBox()));
    expect(brackets!.x - tabs!.x - tabs!.width, String(width)).toBeGreaterThan(20);
    for (const part of await page.locator('#reverse .tone > :not(.sr-only)').all()) expect(await part.evaluate((e) => e.getBoundingClientRect().width <= e.parentElement!.getBoundingClientRect().width)).toBe(true);
  }
});

test('the tabs fit on a phone with larger letters', async ({ page, isMobile }) => {
  test.skip(!isMobile);
  await open(page);
  await page.addStyleTag({ content: 'html { font-size: 125% }' });
  for (const width of [412, 390, 360]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), String(width)).toBeLessThanOrEqual(0);
  }
});

test('the bass keeps the color of its interval and has its name below it, in the same height', async ({ page, isMobile }) => {
  await open(page, '#chord=C-7s11');
  if (isMobile) await page.setViewportSize({ width: 320, height: 800 });
  const look = () => page.locator('#formula .tone').evaluateAll((all) => all.map((e) => [getComputedStyle(e).backgroundColor, e.getBoundingClientRect().height]));
  const before = await look();
  // a full color, a softer shade, and the narrowest note
  for (const [bass, at] of [['G', 2], ['Bb', 3], ['Fs', 4]] as const) {
    await page.evaluate((h) => (location.hash = h), `#chord=C-7s11-${bass}`);
    const label = page.locator('#formula .tone').nth(at).getByText('BASS', { exact: true });
    await expect(label).toBeVisible();
    await expect(page.locator('#formula').getByText('BASS', { exact: true })).toHaveCount(1);
    expect(await look()).toEqual(before);
    const [room, over] = await label.evaluate((e) => {
      const words = document.createRange();
      words.selectNodeContents(e);
      return [e.getBoundingClientRect().width - words.getBoundingClientRect().width, e.previousElementSibling!.getBoundingClientRect().bottom - e.getBoundingClientRect().top];
    });
    expect(room).toBeGreaterThan(0);
    expect(over).toBeLessThanOrEqual(0);
  }
});

test('the lowest note can be read in high contrast', async ({ page, isMobile }) => {
  test.skip(isMobile);
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  await open(page, '#inversions=C-maj-E');
  const [low, other] = await Promise.all(['.nk-interval', '.nk-tone'].map((q) => page.locator(`#chart-neck ${q} .nk-dot`).first().evaluate((e) => [getComputedStyle(e).fill, getComputedStyle(e).stroke])));
  expect(low).toEqual(other);
});

for (const colorScheme of ['light', 'dark'] as const)
  test(`is accessible and fits in ${colorScheme}`, async ({ page }) => {
    test.slow();
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await open(page, '#inversions=C-maj', `${'long'.repeat(12)}-${newEmail()}`);
    for (const view of ['#inversions=C-maj-G', '#inversions=Cs-m7b5', '#inversions=Ab-maj-Bb', '#inversions=F-maj13-E', '#inversions=Cs-mmaj9-G', '#inversions=A-5-E']) {
      await page.evaluate((h) => (location.hash = h), view);
      await expect(page).toHaveURL(new RegExp(`${view}$`));
      await expect(page.locator('#inversions')).toBeVisible();
      await page.mouse.move(0, 0);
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
