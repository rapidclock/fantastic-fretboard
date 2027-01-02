import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { decide, live, loudness, pick, pretend, pretendMicrophone } from './microphone';
import { holdClock, onlineProgress, openLocked, practiceFrom, saved } from './pretend';
import { listen } from './sounds';

/*
 * The tests answer by ear: they know only which notes came out of the speakers,
 * and what those are by the theory written down here, apart from the site's own.
 */
const PATH = 'tools/ear-training/';
type Exercise = 'intervals' | 'chords' | 'progressions' | 'scales' | 'play';
const NAMES: Record<Exercise, string> = { intervals: 'Intervals', chords: 'Chord types', progressions: 'Progressions', scales: 'Scales', play: 'Play by ear' };
const EXERCISES = Object.keys(NAMES) as Exercise[];
const INTERVALS = ['', 'm2', 'M2', 'm3', 'M3', 'P4', 'TT', 'P5', 'm6', 'M6', 'm7', 'M7', 'P8'];
/** Half steps above the root. */
const CHORDS: Record<string, string> = { maj: '0 4 7', m: '0 3 7', 5: '0 7', 7: '0 4 7 10', m7: '0 3 7 10', maj7: '0 4 7 11', sus4: '0 5 7', sus2: '0 2 7', dim: '0 3 6', aug: '0 4 8', m7b5: '0 3 6 10', dim7: '0 3 6 9' };
const SCALES: Record<string, string> = {
  major: '0 2 4 5 7 9 11', minor: '0 2 3 5 7 8 10', 'minor-pentatonic': '0 3 5 7 10', 'major-pentatonic': '0 2 4 7 9', 'minor-blues': '0 3 5 6 7 10', mixolydian: '0 2 4 5 7 9 10',
  dorian: '0 2 3 5 7 9 10', 'harmonic-minor': '0 2 3 5 7 8 11', lydian: '0 2 4 6 7 9 11', phrygian: '0 1 3 5 7 8 10', 'melodic-minor': '0 2 3 5 7 9 11', locrian: '0 1 3 5 6 8 10',
};
/** Half steps above home, and whether the chord is minor. */
const NUMERALS: Record<string, string> = { '0': 'I', '0m': 'i', '2m': 'ii', '4m': 'iii', '5': 'IV', '7': 'V', '9m': 'vi', '10': 'bVII', '8': 'bVI', '3': 'bIII', '5m': 'iv', '7m': 'v' };
const LEVELS = [1, 2, 3, 4, 5, 6].flatMap((n) => [`near-${n}`, `far-${n}`]);
const IDS: Record<Exercise, string[]> = {
  intervals: INTERVALS.slice(1), chords: ['maj', 'm', '5', '7', 'm7', 'maj7', 'sus4', 'sus2', 'dim', 'aug', 'm7b5', 'dim7'], progressions: Object.values(NUMERALS).filter((id) => id.toLowerCase() !== 'i'), scales: Object.keys(SCALES), play: LEVELS,
};
const idOf = (table: Record<string, string>, steps: string) => Object.keys(table).find((id) => table[id] === steps);

const view = (page: Page) => page.evaluate(() => document.documentElement.dataset.view);
const ask = (page: Page) => page.locator('#ask');
const sub = (page: Page) => page.locator('#sub');
const press = (page: Page, name: string | RegExp) => page.locator('#practice').getByRole('button', { name, exact: typeof name === 'string' }).click();
/** One side of a switch. */
const turn = (page: Page, name: string) => page.getByRole('radio', { name, exact: true }).check({ force: true });
const enter = (page: Page, exercise: Exercise) => turn(page, NAMES[exercise]);
/** Moves the page's clock on in small steps until it is so. */
const until = (page: Page, so: () => Promise<boolean>) => expect.poll(async () => (await page.clock.runFor(100), so()), { timeout: 20_000, intervals: [0] }).toBe(true);
/** A second press at the same place at once would count as a double click. */
const wait = (page: Page) => page.clock.runFor(600);

/** What has sounded since the last time: each chord, or note, by itself. Of what came before the question there is nothing. */
async function heard(page: Page): Promise<number[][]> {
  const [notes, moments] = await page.evaluate(() => {
    const { heard, moments } = window as unknown as Record<'heard' | 'moments', number[]>;
    return [heard.splice(0), moments.splice(0)];
  });
  const groups: number[][] = [];
  notes.forEach((note, i) => (i && moments[i] - moments[i - 1] < 60 ? groups.at(-1)!.push(note) : groups.push([note])));
  return groups;
}
/** Waits for a question, until all of it has been heard. */
async function listenTo(page: Page): Promise<number[][]> {
  const sounds: number[][] = [];
  await until(page, async () => (await page.locator('#stand').textContent())?.trim() === 'Your turn');
  for (let quiet = 0; quiet < 14; ) {
    await page.clock.runFor(100);
    const more = await heard(page);
    sounds.push(...more);
    quiet = more.length ? 0 : quiet + 1;
  }
  return sounds;
}
const above = (root: number, notes: readonly number[]) => [...new Set(notes.map((n) => (((n - root) % 12) + 12) % 12))].sort((a, b) => a - b).join(' ');
/** The right answers to what was heard: names of keys, or for Play by ear the notes to find. */
function understand(exercise: Exercise, sounds: number[][]): (string | number)[] {
  const first = sounds[0][0];
  if (exercise === 'intervals') return [INTERVALS[sounds.at(-1)![0] - first]];
  if (exercise === 'chords') return [idOf(CHORDS, above(Math.min(...sounds[0]), sounds[0]))!];
  if (exercise === 'scales') return [idOf(SCALES, above(first, sounds.flat()))!];
  if (exercise === 'play') return sounds.slice(1).map(([note]) => note);
  const root = (chord: number[]) => Math.min(...chord);
  return sounds.slice(1).map((chord) => NUMERALS[`${above(root(sounds[0]), [root(chord)])}${above(root(chord), chord).startsWith('0 3') ? 'm' : ''}`]);
}
const OPEN = [40, 45, 50, 55, 59, 64];
/** The frets in the window, with the note of each. */
const frets = (page: Page) => page.locator('#window .nk-press').evaluateAll((all, open) => all.map((e) => ({ s: Number((e as SVGElement).dataset.s), f: Number((e as SVGElement).dataset.f) })).map((at) => ({ ...at, note: open[at.s] + at.f })), OPEN);
async function pressFret(page: Page, note: number): Promise<void> {
  const { s, f } = (await frets(page)).find((at) => at.note === note)!;
  await page.locator(`#window .nk-press[data-s="${s}"][data-f="${f}"]`).click({ force: true });
}
/** Answers the question that waits, right or wrong. */
async function answer(page: Page, exercise: Exercise, wants: readonly (string | number)[], right = true): Promise<void> {
  for (const want of wants) {
    if (typeof want === 'number') {
      if (!right) await pressFret(page, (await frets(page)).find(({ note }) => note % 12 !== want % 12 && !wants.includes(note))!.note);
      await wait(page);
      await pressFret(page, want);
    } else {
      const keys = await page.locator('#keys .key').evaluateAll((all) => all.map((e) => (e as HTMLElement).dataset.id!));
      expect(keys, `${exercise}: a key for ${want}`).toContain(want);
      await page.locator(`#keys .key[data-id="${right ? want : keys.find((id) => id !== want)}"]`).click();
    }
    await wait(page);
  }
  await until(page, async () => (await view(page)) !== 'question' || (await page.locator('#stand').textContent())!.trim() === 'Listen');
}

/** Progress in which the first so many sounds of each exercise are known. They come back on `due`. */
function knowing(count: number, due = '2027-01-09') {
  const sound = [1, 4, 4, '2027-01-03', '2027-01-03', 0, 0, due, 1];
  const ear = Object.fromEntries(EXERCISES.map((id) => [id, { rs: 0, it: Object.fromEntries((ORDER[id] ?? IDS[id]).slice(0, count).map((one) => [one, sound])), set: { per: 1, u: 1 }, x: null }]));
  return { v: 1, rs: 0, it: {}, set: { per: 4, snd: 'acoustic', hand: 'r', mode: 'mix', u: 1 }, x: null, ear };
}
const ORDER: Partial<Record<Exercise, string[]>> = { intervals: ['M2', 'P5', 'P8', 'M3', 'P4', 'm3', 'm2', 'M6', 'M7', 'TT', 'm7', 'm6'], progressions: ['IV', 'V', 'vi', 'ii', 'iii', 'bVII', 'bVI', 'bIII', 'iv', 'v'] };

let uid: string;
test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date('2027-01-04T10:00:00') });
  await listen(page);
  // a question starts with nothing heard: what an answer played before it doesn't belong to it
  await page.addInitScript(() => {
    new MutationObserver(() => {
      if (document.documentElement.dataset.view !== 'question') return;
      const { heard, moments } = window as unknown as Record<'heard' | 'moments', number[]>;
      heard.length = moments.length = 0;
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-view'] });
  });
  ({ uid } = await openLocked(page, PATH));
});
const practice = async (page: Page, exercise: Exercise, count = 12, due?: string) => {
  await practiceFrom(page, uid, knowing(count, due), PATH);
  await enter(page, exercise);
};

for (const exercise of EXERCISES)
  test(`leads through the first day, and then practices what was learned: ${NAMES[exercise]}`, async ({ page }) => {
    test.slow();
    await holdClock(page);
    await enter(page, exercise);
    await turn(page, 'Practice');
    await expect(ask(page)).toHaveText('Nothing to practice yet');
    await press(page, 'Go to Learn');
    await wait(page);
    await press(page, 'Start');
    let [lessons, questions, missed] = [0, 0, false];
    for (let i = 0; i < 60 && (await view(page)) !== 'done'; i++) {
      await wait(page);
      const now = await view(page);
      if (now === 'intro' || now === 'step') {
        if (now === 'intro') lessons++;
        await until(page, async () => page.evaluate(() => (window as unknown as { heard: number[] }).heard.length > 0));
        await page.locator('#actions .go').click();
        await heard(page);
      } else if (now === 'question') {
        questions++;
        const sounds = await listenTo(page);
        // nothing on the screen gives it away
        if (exercise !== 'chords') expect((await page.locator('#strip, #stage').allTextContents()).join()).toContain('?');
        const wants = understand(exercise, sounds);
        const right = missed || questions < 2;
        await answer(page, exercise, wants, right);
        if (!right) {
          missed = true;
          await expect(page.locator('#stand')).toHaveText(/^\s*(Not quite|Found|Here it is)$/);
          await wait(page);
          await press(page, 'Next');
          await heard(page);
        }
      } else if (await page.getByRole('button', { name: 'Next', exact: true }).isVisible()) await press(page, 'Next');
      if (now !== 'question') continue;
      await until(page, async () => !['right'].includes((await view(page))!) || page.getByRole('button', { name: 'Next', exact: true }).isVisible());
    }
    await expect(ask(page)).toHaveText('Done for today');
    expect(questions).toBeGreaterThan(3);
    expect(lessons).toBe({ intervals: 3, chords: 2, progressions: 2, scales: 2, play: 1 }[exercise]);
    const known = Object.values((await saved(page)).ear[exercise].it as Record<string, unknown[]>);
    expect(known).toHaveLength(lessons);
    for (const [lv, n, k] of known) expect([lv, Number(n) - Number(k) < 2]).toEqual([1, true]);

    await turn(page, 'Practice');
    await expect(ask(page)).toHaveText(/^Practice \d/);
    await press(page, 'Start');
    for (let i = 0; i < 3; i++) {
      await answer(page, exercise, understand(exercise, await listenTo(page)));
      await until(page, async () => (await view(page)) === 'question');
    }
    await press(page, 'Stop');
    await expect(ask(page)).toHaveText('3 of 3 right');
    await expect(sub(page)).toHaveText('Nothing missed.');
  });

for (const exercise of EXERCISES)
  test(`asks only what was picked, and says what was missed: ${NAMES[exercise]}`, async ({ page }) => {
    test.slow();
    await practice(page, exercise);
    await turn(page, 'Practice');
    await holdClock(page);
    await expect(page.locator('#gallery [aria-pressed="true"]')).toHaveCount(IDS[exercise].length);
    await press(page, 'Start');
    await wait(page);
    const wants = understand(exercise, await listenTo(page));
    await answer(page, exercise, wants, false);
    await expect(page.locator('#stand')).not.toHaveText('Right');
    // what they pressed stays wrong for all to see, and the right one is shown
    await expect(page.locator('#practice :is(.is-right, .is-missed, .nk-interval)').first()).toBeVisible();
    await press(page, 'Stop');
    await expect(ask(page)).toHaveText('0 of 1 right');
    await expect(sub(page)).toHaveText(/^Missed: .+ back in Learn( tomorrow)?\.$/);

    const two = exercise === 'progressions' ? ['IV', 'vi'] : IDS[exercise].slice(2, 4);
    await page.getByRole('button', { name: 'None' }).click();
    await expect(page.locator('#actions .go')).toBeDisabled();
    for (const id of two) await page.locator(`#gallery [data-id="${id}"]`).click();
    await expect(ask(page)).toHaveText(/^Practice 2 /);
    await press(page, /^(Start|Go again)$/);
    for (let i = 0; i < 4; i++) {
      await wait(page);
      const wants = understand(exercise, await listenTo(page));
      if (exercise !== 'play') for (const want of wants) expect([...two, 'I']).toContain(want);
      else expect(wants).toHaveLength(Number(two[0].at(-1)));
      await answer(page, exercise, wants);
      await until(page, async () => (await view(page)) === 'question');
    }
    await press(page, 'Stop');
    await expect(ask(page)).toHaveText('4 of 4 right');
  });

test('can be heard again from the first note, and doesn’t count what comes too early', async ({ page }) => {
  await practice(page, 'scales');
  await turn(page, 'Practice');
  await holdClock(page);
  await press(page, 'Start');
  await page.locator('#keys .key').first().click(); // before anything was heard
  expect(await view(page)).toBe('question');
  const sounds = await listenTo(page);
  await page.getByRole('button', { name: 'Hear it again' }).filter({ visible: true }).first().click();
  const again: number[][] = [];
  await until(page, async () => (again.push(...(await heard(page))), again.length === sounds.length));
  expect(again).toEqual(sounds);
});

test('a lesson that was stopped starts afresh', async ({ page }) => {
  await holdClock(page);
  await enter(page, 'play');
  await press(page, 'Start');
  await expect(ask(page)).toHaveText('Find the second note');
  await wait(page);
  await press(page, 'Stop');
  await expect(ask(page)).toHaveText('Stopped for now');
  await wait(page);
  await press(page, 'Continue');
  await expect(sub(page)).toContainText('C is your reference, and you see where it is.');
  await press(page, 'Try it');
  await wait(page);
  await listenTo(page);
  await expect(ask(page)).toHaveText('Find this note on the neck');
});

test('says how far a note is from the reference, with its direction', async ({ page }) => {
  test.slow();
  const WORDS = ['same note', 'minor 2nd', 'major 2nd', 'minor 3rd', 'major 3rd', 'perfect 4th', 'tritone', 'perfect 5th', 'minor 6th', 'major 6th', 'minor 7th', 'major 7th', 'octave'];
  await practice(page, 'play');
  await turn(page, 'Practice');
  await page.getByRole('button', { name: 'None' }).click();
  await page.locator('#gallery [data-id="far-3"]').click();
  await holdClock(page);
  await press(page, 'Start');
  for (let i = 0; i < 3; i++) {
    await wait(page);
    const [[first], ...rest] = await listenTo(page);
    const boxes = page.locator('#strip .is-main .chip');
    await expect(boxes).toHaveText(['?', '?', '?']);
    for (const [k, [note]] of rest.entries()) {
      await pressFret(page, note);
      const away = note - first;
      const word = WORDS[Math.abs(away)] === 'tritone' ? '(augmented 4th|diminished 5th|tritone)' : WORDS[Math.abs(away)];
      await expect(boxes.nth(k)).toHaveText(new RegExp(`^[A-G][♯♭]?\\s*${word}${away ? ` ?${away > 0 ? '↑' : '↓'}` : ''}$`));
      await wait(page);
    }
    await until(page, async () => (await view(page)) === 'question');
  }
});

test('a press on a chord after a right answer doesn’t hold up the next question', async ({ page }) => {
  await practice(page, 'progressions');
  await turn(page, 'Practice');
  await holdClock(page);
  await press(page, 'Start');
  await wait(page);
  const [want] = understand('progressions', await listenTo(page));
  await page.locator(`#keys .key[data-id="${want}"]`).click();
  await expect(page.locator('#stand')).toHaveText(/Right/);
  await page.clock.runFor(300);
  await page.locator('.bar-cell').last().click();
  await until(page, async () => (await view(page)) === 'question');
});

test.describe('just after the last note was found', () => {
  /** Finds the note, and does something at once. */
  async function found(page: Page, then: () => Promise<void>): Promise<void> {
    await practice(page, 'play');
    await turn(page, 'Practice');
    await page.getByRole('button', { name: 'None' }).click();
    await page.locator('#gallery [data-id="near-1"]').click();
    await holdClock(page);
    await press(page, 'Start');
    await wait(page);
    const [want] = understand('play', await listenTo(page));
    await pressFret(page, Number(want));
    await page.clock.runFor(100);
    await then();
  }
  const record = async (page: Page) => (await saved(page)).ear.play.it['near-1'].slice(1, 3);

  test('Stop stops', async ({ page }) => {
    await found(page, () => press(page, 'Stop'));
    await page.clock.runFor(3000);
    await expect(ask(page)).toHaveText('Practice 1 level');
    await expect(page.locator('#actions .go')).toBeEnabled();
    expect(await record(page)).toEqual([4, 4]);
  });
  test('another exercise can be chosen', async ({ page, isMobile }) => {
    test.skip(isMobile, 'phones hide the switch in a round');
    const errors: Error[] = [];
    page.on('pageerror', (e) => errors.push(e));
    await found(page, () => enter(page, 'chords'));
    await page.clock.runFor(3000);
    await expect(ask(page)).toHaveText('Practice 12 chord types');
    expect(errors).toEqual([]);
  });
  test('“I don’t know” counts as what it was, once', async ({ page }) => {
    await found(page, () => press(page, 'I don’t know'));
    await expect(page.locator('#stand')).toHaveText(/Right/);
    await page.clock.runFor(1000);
    expect(await record(page)).toEqual([5, 5]);
  });
});

test('the link that skips to the content leaves the exercise as it is', async ({ page, isMobile }) => {
  test.skip(isMobile, 'phones have no Tab key');
  await enter(page, 'chords');
  await page.getByRole('link', { name: 'Skip to content' }).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#main$/);
  await expect(page.getByRole('radio', { name: 'Chord types' })).toBeChecked();
});

test('tells about a sound that is pressed in the list, in its own letters', async ({ page }) => {
  await practice(page, 'progressions', 10);
  await turn(page, 'Learn');
  for (const [id, says] of [['v', 'v. Minor.'], ['bIII', '♭III. Major.'], ['ii', 'ii. Minor.']]) {
    await page.locator(`#gallery [data-id="${id}"]`).click();
    await expect(page.locator('#far-say')).toContainText(says);
    await expect(page.locator('#far-say')).toContainText('Right 4 of 4 times. It comes back on Jan 9.');
  }
  await expect(sub(page)).toHaveText('10 chords come back on Jan 9.');
  await enter(page, 'intervals');
  await expect(page.locator('#gallery [data-id="m3"]')).toHaveAccessibleName('flat 3, minor 3rd');
});

test('has the exercise in the address', async ({ page }) => {
  await enter(page, 'chords');
  await expect(page).toHaveURL(/#chord-types$/);
  await enter(page, 'play');
  await expect(page).toHaveURL(/#play-by-ear$/);
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Play by ear' })).toBeChecked();
  await expect(ask(page)).toHaveText('Hear a note, find it on the neck');
});

test('works with the keyboard alone', async ({ page, isMobile }) => {
  test.skip(isMobile, 'phones have none');
  await practice(page, 'intervals');
  await turn(page, 'Practice');
  await holdClock(page);
  await page.locator('#actions .go').focus();
  await page.keyboard.press('Enter');
  await wait(page);
  const [want] = understand('intervals', await listenTo(page)) as string[];
  await page.keyboard.press('Space'); // hears it again, and gives nothing up
  await expect.poll(async () => (await page.clock.runFor(100), (await heard(page)).length)).toBeGreaterThan(0);
  expect(await view(page)).toBe('question');
  await page.keyboard.press(want === 'TT' ? 'Shift+Digit4' : `${want[0] === 'm' ? 'Shift+' : ''}Digit${want[1]}`);
  await expect(page.locator('#stand')).toHaveText(/Right/);
  // and the neck with the arrows
  await press(page, 'Stop');
  await enter(page, 'play');
  await page.locator('#actions .go').focus();
  await page.keyboard.press('Enter');
  await wait(page);
  await listenTo(page);
  await page.locator('#window .nk-press[tabindex="0"]').focus();
  const at = () => page.evaluate(() => { const { s, f } = (document.activeElement as SVGElement).dataset; return [Number(s), Number(f)]; });
  const [s, f] = await at();
  await page.keyboard.press('ArrowUp');
  expect(await at()).toEqual([s + 1, f]);
  await page.keyboard.press('ArrowDown');
  expect(await at()).toEqual([s, f]);
});

test.describe('saving', () => {
  test('goes to the account, next to the Trainer’s progress, and comes back on another device', async ({ page, isMobile }) => {
    test.skip(isMobile, 'the same on a phone');
    test.slow();
    await practiceFrom(page, uid, { ...knowing(0), it: { '0-0': { lv: 1, n: 3, k: 3, rt: 900, born: '2027-01-03', d: '2027-01-03', need: 0, miss: 0, due: '2027-01-09', u: 5 } } }, PATH);
    await press(page, 'Start');
    await page.waitForTimeout(700);
    await press(page, 'I know this one');
    await press(page, 'Stop');
    await expect.poll(async () => Object.keys((await onlineProgress(uid)).ear?.intervals.it ?? {}), { timeout: 15_000 }).toEqual(['M2']);
    expect(Object.keys((await onlineProgress(uid)).it)).toEqual(['0-0']);

    // the Trainer keeps what it doesn't show
    await page.goto('tools/fretboard-trainer/');
    await page.locator('#inside:not([hidden])').waitFor();
    await page.locator('#per').selectOption('6');
    await expect.poll(async () => (await onlineProgress(uid)).set.per, { timeout: 15_000 }).toBe(6);
    expect(Object.keys((await onlineProgress(uid)).ear.intervals.it)).toEqual(['M2']);
    await page.evaluate(() => localStorage.clear()); // as another device would have it
    await page.goto(PATH);
    await expect(page.locator('#count-met')).toHaveText('1');
  });

  test('joins what two tabs did', async ({ page, context, isMobile }) => {
    test.skip(isMobile, 'the same on a phone');
    await practice(page, 'chords', 2);
    const other = await context.newPage();
    await other.clock.install({ time: new Date('2027-01-04T10:00:00') });
    await other.goto(`${PATH}#chord-types`);
    await expect(other.locator('#count-met')).toHaveText('2');
    await press(other, 'Start');
    await other.waitForTimeout(700);
    await press(other, 'I know this one');
    await expect(page.locator('#count-met')).toHaveText('3');
  });
});

test.describe('on their own guitar', () => {
  test.beforeEach(async ({ page }) => void (await pretendMicrophone(page, 'allow')));
  const hz = (note: number) => 440 * 2 ** ((note - 69) / 12);
  const use = (page: Page) => page.getByRole('button', { name: 'Use microphone' });
  const listening = (page: Page) => page.locator('#ear-on');
  /** Starts a round with one kind of question, and hears the first one. */
  async function start(page: Page, level: string): Promise<number[]> {
    await practice(page, 'play');
    await turn(page, 'Practice');
    await page.getByRole('button', { name: 'None' }).click();
    await page.locator(`#gallery [data-id="${level}"]`).click();
    await holdClock(page);
    await press(page, 'Start');
    await wait(page);
    return (await listenTo(page)).map(([note]) => note);
  }
  /** Waits until the browser has been asked for it so many times. */
  const asked = (page: Page, times: number) => expect.poll(async () => (await page.clock.runFor(100), pretend(page, (w) => w.asked)), { timeout: 15_000, intervals: [20] }).toBe(times);
  /** The speakers are quiet before they play. */
  const quiet = (page: Page) => expect.poll(() => loudness(page), { timeout: 15_000 }).toBeLessThan(0.005);

  test('hears the notes one by one, says what was wrong, and is off while the page plays', async ({ page }) => {
    test.slow();
    const [first, one, two] = await start(page, 'near-2');
    await expect(use(page)).toBeVisible();
    await use(page).click();
    await expect(use(page)).toBeHidden();
    await decide(page);
    await expect(listening(page)).toBeVisible();
    await expect(sub(page)).toHaveText(/^Listening\. [A-G] is your reference\. Play the notes after it on your guitar, one by one\. Any string is fine\.$/);
    await wait(page);
    await quiet(page);

    await pick(page, hz(first)); // never a mistake
    const off = one + 12 > 76 ? -12 : 12; // it hears no note above that
    await pick(page, hz(one + off));
    await expect(sub(page)).toHaveText(new RegExp(`^You played [A-G][♯♭]?\\. That’s the right letter, but an octave too ${off > 0 ? 'high' : 'low'}\\.$`));
    await pick(page, hz(one));
    await expect(sub(page)).toHaveText(/^Right, that’s .+\. Now note 2\.$/);
    const slip = [3, 4, 5].map((n) => two + n).find((n) => n !== one && n !== first && (n - two) % 12)!;
    await pick(page, hz(slip));
    await expect(sub(page)).toHaveText(/^You played [A-G][♯♭]?\. Note 2 is lower\.$/);
    expect(await live(page)).toEqual(['live']);
    await pick(page, hz(two));
    await expect(listening(page)).toBeHidden();
    expect(await live(page)).toEqual(['ended']);
    await until(page, async () => (await view(page)) === 'miss');
    await expect(page.locator('#stand')).toHaveText(/Found/);

    // it comes back by itself for the next one, once that has been heard
    await heard(page);
    await wait(page);
    await press(page, 'Next');
    await wait(page);
    const [, ...wants] = (await listenTo(page)).map(([note]) => note);
    await asked(page, 2);
    expect(await live(page)).toEqual(['ended']); // nobody has allowed it yet
    await decide(page);
    await expect(listening(page)).toBeVisible();
    await wait(page);
    await quiet(page);
    for (const note of wants) await pick(page, hz(note));
    await until(page, async () => (await view(page)) === 'right');
    expect(await pretend(page, (w) => w.played.some(Boolean)), 'something was played with the microphone on').toBe(false);
  });

  test('waits for the end of what the page plays, and hears the first note after it', async ({ page }) => {
    test.slow();
    const [, ...wants] = await start(page, 'near-3');
    await page.getByRole('button', { name: 'Hear it again' }).filter({ visible: true }).click();
    await page.clock.runFor(200);
    await use(page).click();
    await expect(sub(page)).toHaveText('The microphone comes on when the sound is over.');
    await expect(page.getByRole('button', { name: 'Stop listening' })).toBeVisible();
    expect(await pretend(page, (w) => w.asked)).toBe(0);
    await asked(page, 1);
    await decide(page);
    await expect(sub(page)).toHaveText(/^Listening\. .+ Any string is fine\.$/);
    await wait(page);
    await quiet(page);
    await pick(page, hz(wants[0]));
    await expect(sub(page)).toHaveText(/^Right, that’s .+\. Now note 2\.$/);
    expect(await pretend(page, (w) => w.played.some(Boolean))).toBe(false);
  });

  test('still takes a press on the screen, and turns off for its sound', async ({ page }) => {
    test.slow();
    const [, want] = await start(page, 'near-1');
    await use(page).click();
    await decide(page);
    await expect(listening(page)).toBeVisible();
    const wrong = (await frets(page)).find(({ note }) => note % 12 !== want % 12)!.note;
    await pressFret(page, wrong);
    await expect(listening(page)).toBeHidden();
    await expect(sub(page)).toHaveText(/^Too (low|high)\. The note is (higher|lower)\.$/);
    await expect.poll(async () => (await page.clock.runFor(100), (await live(page)).join())).toBe('ended');
    await until(page, async () => (await page.getByRole('button', { name: 'Stop listening' }).isVisible()));
    await pressFret(page, want);
    await until(page, async () => (await view(page)) === 'miss');
  });

  test('says so when it is refused, and is only there where it is of use', async ({ page }) => {
    await pretendMicrophone(page, 'refuse');
    await start(page, 'near-1');
    await use(page).click();
    await decide(page);
    await expect(sub(page)).toHaveText('The microphone is not available. Allow it in your browser to use it. You can still press the frets here.');
    await expect(use(page)).toBeVisible();
    await press(page, 'Stop');
    await enter(page, 'intervals');
    await press(page, 'Start');
    await expect(use(page)).toBeHidden();
  });

  test('stays off after Stop listening', async ({ page }) => {
    test.slow();
    await start(page, 'near-1');
    await use(page).click();
    await decide(page);
    await expect(listening(page)).toBeVisible();
    await wait(page);
    await press(page, 'Stop listening');
    await expect(sub(page)).toHaveText(/^Stopped listening\. [A-G] is your reference\. Press frets until one sounds like the note after it\.$/);
    expect(await live(page)).toEqual(['ended']);
    await wait(page);
    await press(page, 'I don’t know');
    await wait(page);
    await until(page, async () => page.getByRole('button', { name: 'Next', exact: true }).isVisible());
    await press(page, 'Next');
    await wait(page);
    await listenTo(page);
    await page.clock.runFor(2000);
    await expect(use(page)).toBeVisible();
    expect(await live(page)).toEqual(['ended']);
  });
});

for (const colorScheme of ['light', 'dark'] as const)
  test(`can be read by everyone, and nothing is wider than the screen (${colorScheme})`, async ({ page }) => {
    test.slow();
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await practiceFrom(page, uid, knowing(12, '2027-01-04'), PATH); // the clock goes on, as the check needs it
    const check = async (what: string) => {
      // this rule can't see that the "flat" in a name is the ♭ on its key, and it reads the numbers in the hidden chord boxes: both are compared below
      const { violations } = await new AxeBuilder({ page }).include('main').disableRules('label-content-name-mismatch').analyze();
      expect(violations.flatMap((v) => v.nodes.map((n) => `${v.id} ${n.target}`)), what).toEqual([]);
      const names = await page.locator('main button[aria-label]').evaluateAll((all) => all.map((e) => {
        const words = (text: string) => text.toLowerCase().replaceAll('♭', ' flat ').replaceAll('♯', ' sharp ').replace(/[^a-z0-9]+/g, ' ').trim();
        const seen = e.cloneNode(true) as HTMLElement;
        for (const hidden of seen.querySelectorAll('[aria-hidden]')) hidden.remove();
        return [words(seen.innerHTML.replace(/<[^>]*>/g, ' ')), words(e.getAttribute('aria-label')!)];
      }));
      for (const [seen, said] of names) expect(said, `${what}: what is said is what can be seen`).toContain(seen);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(over, what).toBe(0);
    };
    for (const exercise of EXERCISES) {
      await enter(page, exercise);
      await turn(page, 'Learn');
      await check(`${exercise}, Learn`);
      await turn(page, 'Practice');
      await check(`${exercise}, Practice`);
      await press(page, 'Start');
      await wait(page);
      await listenTo(page);
      await check(`${exercise}, a question`);
      await press(page, 'I don’t know');
      await until(page, async () => (await view(page)) === 'miss');
      await page.clock.runFor(6000);
      await check(`${exercise}, the answer`);
      const below = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
      expect(below, `${exercise} fits into the window`).toBeLessThanOrEqual(0);
      await press(page, 'Stop');
      await wait(page);
    }
  });
