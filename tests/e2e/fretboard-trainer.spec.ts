import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { holdClock, openTrainer, practiceFrom, saved } from './pretend';

const OPEN: Record<string, number> = { 'low E': 4, A: 9, D: 2, G: 7, B: 11, 'high E': 4 };
const PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** "Find F on the A string", taken apart. */
async function question(page: Page) {
  const ask = (await page.locator('#ask').textContent())!;
  const [, note, string] = ask.match(/^(?:Name this note|(?:Find|Play) (.+)) on the (.+) string$/)!;
  return { ask, note, string };
}
/** Reads the question as a person would and answers it. */
async function answer(page: Page, right = true) {
  const { ask, note, string } = await question(page);
  if (ask.startsWith('Find')) {
    const fret = (PC[note] - OPEN[string] + 12) % 12;
    await page.locator(`#board .nk-press[data-f="${right ? fret : (fret + 1) % 12}"]`).click();
  } else {
    // on the board, the asked spot is the only mark; its column says the fret
    const fret = await page.evaluate(() => {
      const box = (e: Element) => e.getBoundingClientRect();
      const dot = box(document.querySelector('#board .nk-mark .nk-dot')!);
      const tall = innerWidth <= 760;
      const mid = (r: DOMRect) => (tall ? r.y + r.height / 2 : r.x + r.width / 2);
      return [...document.querySelectorAll('#board .nk-num')].map((n) => ({ f: +n.textContent!, d: Math.abs(mid(box(n)) - mid(dot)) })).sort((a, b) => a.d - b.d)[0].f;
    });
    const pc = (OPEN[string] + fret) % 12;
    const choice = right ? pc : pc === 0 ? 2 : 0;
    await page.locator(`#answers [data-key="${choice}"]`).click();
  }
}
/** Goes on until a question of the wanted kind, or the end of the day. */
async function step(page: Page, right = true): Promise<string> {
  const ask = (await page.locator('#ask').textContent())!;
  if (ask.startsWith('New spot')) {
    await page.getByRole('button', { name: 'Got it, test me' }).click();
    await page.clock.runFor(600); // a second press at once would count as a double click
    return 'intro';
  }
  if (/^Done for today/.test(ask)) return 'done';
  await answer(page, right);
  await page.clock.runFor(2000);
  const next = page.locator('#actions [data-act="next"]');
  if (await next.isVisible()) await next.click();
  return 'answer';
}

/** Says "Got it" to new spots until a question comes up. The first is always the open low E. */
async function firstQuestion(page: Page) {
  while ((await page.locator('#ask').textContent())!.startsWith('New spot')) await step(page);
}

let uid: string;
test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date('2027-01-04T10:00:00') });
  ({ uid } = await openTrainer(page));
});

test('teaches a first day from the first spot to done, and picks up tomorrow', async ({ page }) => {
  await expect(page.locator('#ask')).toHaveText('New spot: E on the low E string');
  await expect(page.locator('#left')).toContainText('4 spots to go today');
  for (let i = 0; i < 60 && (await step(page)) !== 'done'; i++);
  await expect(page.locator('#ask')).toHaveText('Done for today');
  await expect(page.locator('#sub')).toHaveText('4 spots come back tomorrow.');
  await expect(page.locator('#count-unmet')).toHaveText('68');
  await expect(page.locator('#count-met')).toHaveText('4');
  expect(Object.keys((await saved(page)).it).sort()).toEqual(['0-0', '0-3', '0-5', '0-7']);

  await page.clock.setFixedTime(new Date('2027-01-05T10:00:00'));
  await page.reload();
  await expect(page.locator('#ask')).toHaveText('Ready for today?');
  await expect(page.locator('#sub')).toHaveText('4 spots to bring back and 4 new.');
  await expect(page.locator('#count-met')).toHaveText('4');
});

test('shows the right answer after a miss and asks again', async ({ page }) => {
  await firstQuestion(page);
  await answer(page, false);
  await expect(page.locator('#sub')).toHaveText('Not C. This is E, the open string.');
  await page.locator('#actions [data-act="next"]').click();
  expect((await saved(page)).it['0-0']).toMatchObject({ n: 1, k: 0, need: 3, miss: 1 });
});

test('takes a double press for one', async ({ page }) => {
  await page.getByRole('button', { name: 'Got it, test me' }).dblclick();
  await expect(page.locator('#ask')).toHaveText('New spot: A on the low E string'); // the second press would have skipped this one
  await expect(page.locator('#count-met')).toHaveText('1');
  await page.clock.runFor(600);
  await firstQuestion(page);
  await answer(page, false);
  await page.clock.runFor(600);
  const before = (await saved(page)).it;
  await page.getByRole('button', { name: 'Next' }).dblclick(); // "I don't know" comes up in the same place
  await expect(page.getByRole('button', { name: "I don’t know" })).toBeVisible();
  expect((await saved(page)).it).toEqual(before);
});

/** How many questions were answered so far. */
const asked = async (page: Page) => Object.values((await saved(page)).it as Record<string, { n: number }>).reduce((sum, { n }) => sum + n, 0);

test('takes the next press after one that just missed its button', async ({ page }) => {
  await firstQuestion(page);
  await page.clock.runFor(600);
  const [a, b] = await Promise.all([0, 1].map((i) => page.locator('#answers .note').nth(i).boundingBox()));
  const y = b!.y + b!.height / 2;
  await page.mouse.click((a!.x + a!.width + b!.x) / 2, y);
  await expect(page.locator('#answers .note').first()).toBeEnabled();
  await page.mouse.click(b!.x + 6, y);
  await expect.poll(() => asked(page)).toBe(1);
});

test('takes letters for an answer only where the question is in sight', async ({ page }) => {
  await firstQuestion(page);
  await page.clock.runFor(600);
  const far = page.locator('#inside').getByRole('heading').last(); // no link
  await far.scrollIntoViewIfNeeded();
  await far.click();
  await expect(page.locator('#answers')).not.toBeInViewport();
  await page.keyboard.press('b');
  expect(await asked(page)).toBe(0);
  await page.evaluate(() => document.getElementById('practice')!.scrollIntoView({ behavior: 'instant' }));
  await page.keyboard.press('b');
  await expect.poll(() => asked(page)).toBe(1);
});

test('keeps the names off the map while a question waits, and says what its colors mean', async ({ page }) => {
  const name = page.locator('#map .nk-mark text').first();
  const meaning = page.getByText('A spot is locked in once you have recalled it');
  await firstQuestion(page);
  await expect(page.locator('html')).toHaveClass(/practicing/);
  await expect(name).toBeHidden();
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(name).toBeVisible();
  await page.locator('#map').getByRole('button', { name: 'E, open low E string, coming back' }).click();
  await expect(page.locator('#map-say')).toHaveText(/^E, open low E string\. Right /);
  await expect(meaning).toBeVisible();
});

test('marks a locked-in spot with more than its color', async ({ page }) => {
  const spot = { lv: 4, n: 9, k: 9, rt: 2000, born: '2026-12-01', d: '2027-01-03', need: 0, miss: 0, due: '2027-02-01', u: 1 };
  await practiceFrom(page, uid, { v: 1, rs: 0, it: { '0-3': spot, '0-5': { ...spot, lv: 2 }, '0-7': { ...spot, miss: 1, need: 1 } }, set: { per: 4, snd: 'off', hand: 'r', mode: 'mix', u: 1 }, x: null });
  await expect(page.locator('#count-locked')).toHaveText('1'); // the one that was missed has to come back first
  await expect(page.locator('#map .nk-mark:has(.nk-ring)')).toHaveCount(1);
  await expect(page.locator('#map [data-at="0-3"] .nk-ring')).toHaveCount(1);
  await expect(page.locator('#map').getByRole('button', { name: 'G, low E string, fret 3, locked in' })).toHaveCount(1);
  await expect(page.locator('#map').getByRole('button', { name: 'A, low E string, fret 5, coming back' })).toHaveCount(1);
});

test('can ask to find a note, or to play it on a guitar', async ({ page }) => {
  await firstQuestion(page);
  await page.getByRole('radio', { name: 'Find it' }).check({ force: true });
  await expect(page.locator('#ask')).toHaveText('Find E on the low E string');
  await expect(page.locator('#board .nk-press')).toHaveCount(13);
  await page.getByRole('radio', { name: 'On my guitar' }).check({ force: true });
  await expect(page.locator('#ask')).toHaveText('Play E on the low E string');
  await page.getByRole('button', { name: 'Show me' }).click();
  await expect(page.locator('#sub')).toHaveText('The open string. Did you play that one?');
});

test('keeps settings and draws the neck for left-handers', async ({ page }) => {
  // the first spot is the open low E: at the nut when the neck lies flat, on the outer edge when it stands up
  const dot = () => page.locator('#board .nk-mark .nk-dot').evaluate((e) => +e.getAttribute('cx')! / (e as SVGCircleElement).ownerSVGElement!.viewBox.baseVal.width);
  expect(await dot()).toBeLessThan(0.3);
  await page.getByLabel('Neck drawn for').selectOption('l');
  await page.getByLabel('New spots a day').selectOption('10');
  expect(await dot()).toBeGreaterThan(0.7);
  await page.reload();
  await expect(page.getByLabel('Neck drawn for')).toHaveValue('l');
  await expect(page.locator('#pace')).toContainText('10 new spots a day');
  await expect(page.locator('#left')).toContainText('10 spots to go today');
});

test('saves a backup and brings it back after everything was erased', async ({ page }) => {
  await firstQuestion(page);
  await firstQuestion(page);
  /** Everything but the time of the last change, which moves on when a backup is restored. */
  const spots = async () => Object.fromEntries(Object.entries<Record<string, unknown>>((await saved(page)).it).map(([id, { u, ...rest }]) => [id, rest]));
  const before = await spots();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save a backup' }).click();
  const file = await (await download).path();
  expect(JSON.parse(readFileSync(file, 'utf8')).it).toEqual((await saved(page)).it);

  await page.getByRole('button', { name: 'Start over' }).click();
  await page.getByRole('button', { name: 'Yes, erase my note progress' }).click();
  await expect(page.locator('#count-unmet')).toHaveText('72');
  await page.locator('#restore-file').setInputFiles(file);
  await expect.poll(spots).toEqual(before);

  await page.locator('#restore-file').setInputFiles({ name: 'other.json', mimeType: 'application/json', buffer: Buffer.from('{"hello":1}') });
  await expect(page.locator('#save-note')).toContainText(/isn.t|not/);
  expect(await spots()).toEqual(before);
});

test('works from the keyboard alone', async ({ page, isMobile }) => {
  test.skip(isMobile, 'phones have no keyboard');
  await page.keyboard.press('Enter'); // Got it, test me
  await page.keyboard.press('Enter'); // the second new spot
  await expect(page.locator('#ask')).toHaveText('Name this note on the low E string');
  await page.keyboard.press('e');
  await expect(page.locator('#sub')).toContainText('Right, E');

  await page.getByRole('radio', { name: 'Find it' }).check({ force: true });
  const fret = page.locator('#board .nk-press[data-f="0"]');
  while (!(await page.locator('#ask').textContent())!.startsWith('Find')) await step(page);
  // a letter typed with the focus somewhere else on the page is no answer, and neither is a shortcut of the browser
  await page.getByRole('radio', { name: 'Name it' }).check({ force: true });
  const asked = (await page.locator('#ask').textContent())!;
  expect(asked).toMatch(/^Name this note/);
  await page.getByLabel('New spots a day').focus();
  await page.keyboard.press('c');
  await page.getByRole('link', { name: 'Open the Guitar Fretboard' }).focus();
  await page.keyboard.press('c');
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.keyboard.press('Alt+c');
  await expect(page.locator('#ask')).toHaveText(asked);
  await expect(page.locator('#sub')).toContainText('Pick its name below.');
  await page.getByRole('radio', { name: 'Find it' }).check({ force: true });
  await expect(page.locator('#board .nk-press[tabindex="0"]')).toHaveCount(1);
  await fret.focus();
  const { note, string } = await question(page);
  const target = (PC[note] - OPEN[string] + 12) % 12;
  for (let i = 0; i < target; i++) await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(page.locator('#sub')).toContainText('Right,');
  await page.clock.runFor(2000);
  // the next thing to press has the focus, not the top of the page
  expect(await page.evaluate(() => document.activeElement?.closest('#practice') !== null)).toBe(true);
});

test('keeps the focus on the neck and redraws the map when the window changes', async ({ page, isMobile }) => {
  test.skip(isMobile, 'phones have no keyboard');
  const spot = { lv: 1, n: 3, k: 3, rt: 2000, born: '2027-01-04', d: '2027-01-03', need: 0, miss: 0, due: '2027-01-04', u: 1 };
  await practiceFrom(page, uid, { v: 1, rs: 0, it: Object.fromEntries(['1-3', '1-5', '1-7', '1-0'].map((id) => [id, spot])), set: { per: 4, snd: 'off', hand: 'r', mode: 'find', u: 1 }, x: null });
  const map = () => page.locator('#map').getAttribute('viewBox');
  await expect(page.locator('#ask')).toHaveText('Ready for today?');
  expect(await map()).toMatch(/^0 0 1280 /);
  await page.setViewportSize({ width: 700, height: 900 });
  await expect.poll(map).toMatch(/^0 0 6\d\d 560$/); // tall, at the new width

  const focused = () => page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
  await page.getByRole('button', { name: 'Start', exact: true }).press('Enter');
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  expect(await focused()).toBe('Open string');
  await page.setViewportSize({ width: 1100, height: 800 });
  await expect.poll(() => page.locator('#board').getAttribute('viewBox')).toMatch(/^0 0 1100 /);
  expect(await focused()).toBe('Open string');
});

test('makes no sound before the first press, and none left over after it', async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(window, { made: 0, begun: 0 });
    const w = window as unknown as { made: number; begun: number };
    const Real = AudioContext;
    window.AudioContext = class extends Real {
      constructor() {
        super();
        w.made++;
      }
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...a: Parameters<typeof start>) {
      w.begun++;
      return start.apply(this, a);
    };
  });
  await page.reload();
  await expect(page.locator('#ask')).toHaveText('New spot: E on the low E string');
  const sound = () => page.evaluate(() => [(window as unknown as { made: number }).made, (window as unknown as { begun: number }).begun]);
  expect(await sound()).toEqual([0, 0]);
  await page.locator('#map .nk-press[data-s="4"][data-f="1"]').click();
  await expect.poll(sound).toEqual([1, 1]);
});

test.describe('with a microphone', () => {
  interface Pretend {
    tracks: MediaStreamTrack[];
    /** Answers the browser's question. */
    decide: () => void;
    /** A note, and maybe another one that rings on under it. */
    sound: (hz: number, under?: number) => void;
    lasted: () => number;
    /** For each note the page played, whether a microphone was on. */
    played: boolean[];
    /** How loud the page's speakers are, from 0 to 1. */
    loudness: () => number;
  }
  /** A pretend microphone that is silent until pick(), hears the page's own speakers, and waits to be allowed. */
  const microphone = async (page: Page, answer: 'allow' | 'refuse' | 'busy', snd = 'off', second = '2027-01-09') => {
    await page.addInitScript((answer) => {
      const w = window as unknown as Pretend;
      let busy = answer === 'busy'; // only the first time
      w.tracks = [];
      w.played = [];
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...a: Parameters<typeof start>) {
        w.played.push(w.tracks.some((t) => t.readyState === 'live'));
        return start.apply(this, a);
      };
      // what the page plays reaches the microphone too, a fifth of a second late, as from a Bluetooth speaker
      let room: MediaStreamAudioDestinationNode;
      const connect = AudioNode.prototype.connect as (this: AudioNode, to: AudioNode) => AudioNode;
      AudioNode.prototype.connect = function (this: AudioNode, to: AudioNode) {
        if (to instanceof AudioDestinationNode) {
          const { context } = this;
          const late = context.createDelay();
          const meter = context.createAnalyser();
          const wave = new Float32Array((meter.fftSize = 4096));
          late.delayTime.value = 0.2;
          room = (context as AudioContext).createMediaStreamDestination();
          connect.call(this, late);
          connect.call(late, room);
          connect.call(this, meter);
          w.loudness = () => {
            meter.getFloatTimeDomainData(wave);
            return wave.reduce((most, x) => Math.max(most, Math.abs(x)), 0);
          };
        }
        return connect.call(this, to);
      } as typeof AudioNode.prototype.connect;
      navigator.mediaDevices.getUserMedia = () =>
        new Promise((yes, no) => {
          w.decide = () => {
            if (answer === 'refuse') return no(new DOMException('no', 'NotAllowedError'));
            if (busy) return (busy = false), no(new DOMException('in use', 'NotReadableError'));
            const context = new AudioContext();
            const out = context.createMediaStreamDestination();
            const string = (quiet: number) => {
              const tone = context.createOscillator();
              const volume = context.createGain();
              tone.type = 'sawtooth';
              volume.gain.value = quiet;
              connect.call(tone, volume);
              connect.call(volume, out);
              tone.start();
              return (hz: number) => {
                tone.frequency.value = hz || 440;
                volume.gain.value = hz ? 0.02 : quiet;
              };
            };
            const [one, other] = [string(1e-5), string(0)]; // a real microphone is never quite silent
            connect.call(context.createMediaStreamSource(room.stream), out);
            w.sound = (hz, under = 0) => {
              one(hz);
              other(under);
              const since = context.currentTime;
              w.lasted = () => context.currentTime - since;
            };
            w.tracks.push(...out.stream.getTracks());
            yes(out.stream);
          };
        });
    }, answer);
    const spot = { lv: 1, n: 3, k: 3, rt: 2000, born: '2027-01-04', d: '2027-01-03', need: 0, miss: 0, due: '2027-01-04', u: 1 };
    await practiceFrom(page, uid, { v: 1, rs: 0, it: { '1-3': spot, '1-5': { ...spot, due: second }, '1-7': { ...spot, due: '2027-01-09' }, '1-0': { ...spot, due: '2027-01-09' } }, set: { per: 4, snd, hand: 'r', mode: 'play', u: 1 }, x: null });
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    await expect(page.locator('#ask')).toHaveText(second < '2027-01-05' ? /^Play [CD] on the A string$/ : 'Play C on the A string');
  };
  const pretend = <T,>(page: Page, fn: (w: Pretend) => T) => page.evaluate(`(${fn})(window)`) as Promise<T>;
  const live = (page: Page) => pretend(page, (w) => w.tracks.map((t) => t.readyState));
  const decide = (page: Page) => pretend(page, (w) => w.decide());
  const listening = (page: Page) => page.locator('#ear-on');
  const use = (page: Page) => page.getByRole('button', { name: 'Use microphone' });
  /** Picks a string after a moment of silence. The page's clock stands still, but its sound doesn't. */
  const pick = async (page: Page, hz: number) => {
    for (const now of [0, hz]) {
      await page.evaluate((hz) => (window as unknown as Pretend).sound(hz), now);
      // by the sound's own clock, because a busy machine falls behind
      await expect.poll(() => pretend(page, (w) => w.lasted())).toBeGreaterThan(0.25);
      await page.clock.runFor(420);
    }
  };
  const C = 130.813; // A string, fret 3
  const loudness = (page: Page) => pretend(page, (w) => w.loudness());
  /** Does something that should sound a note, in silence, and waits for it to come out of the speakers. */
  const hears = async (page: Page, act: () => Promise<void>) => {
    await expect.poll(() => loudness(page), { timeout: 15_000 }).toBeLessThan(0.005);
    await act();
    await expect.poll(() => loudness(page)).toBeGreaterThan(0.02);
  };

  test('hears the right note and moves on', async ({ page }) => {
    await microphone(page, 'allow');
    await use(page).click();
    await expect(use(page)).toBeHidden(); // it can't be asked for twice
    await decide(page);
    await expect(page.locator('#sub')).toContainText('Listening.');
    await pick(page, C);
    // right at the first try, so it moves up a level and stays away for three days
    expect((await saved(page)).it['1-3']).toMatchObject({ n: 4, k: 4, need: 0, lv: 2, due: '2027-01-07' });
  });

  test('is on only while a question waits for a guitar, and every note the page shows can be heard', async ({ page }) => {
    test.slow(); // it waits for each note to die away before the next
    await microphone(page, 'allow', 'acoustic');
    await use(page).click();
    await decide(page);
    await expect(listening(page)).toBeVisible();
    await pick(page, C);
    await expect(page.locator('#sub')).toContainText('Right, C');
    await expect(listening(page)).toBeHidden();
    expect(await live(page)).toEqual(['ended']);
    expect(await pretend(page, (w) => w.played)).toEqual([]); // their own guitar is still ringing

    await page.clock.runFor(1600);
    await expect(page.locator('#ask')).toHaveText('Done for today');
    const map = (s: number, f: number) => page.locator(`#map .nk-press[data-s="${s}"][data-f="${f}"]`).click();
    const press = (name: string) => page.getByRole('button', { name }).click();
    await hears(page, () => map(4, 1));
    await hears(page, () => press('Learn 4 more'));
    await expect(page.locator('#ask')).toContainText('New spot');
    await hears(page, () => map(2, 5));
    await page.locator('#snd').selectOption('off');
    await map(4, 1);
    await expect(page.locator('#map-say')).toContainText('C, ');
    expect(await pretend(page, (w) => w.played.length)).toBe(3);
    await hears(page, async () => void (await page.locator('#snd').selectOption('crunch'))); // a sample of the sound
    while ((await page.locator('#ask').textContent())!.startsWith('New spot')) await step(page);
    await expect(page.locator('#ask')).toContainText('Play ');
    await decide(page); // it came back by itself
    await expect(listening(page)).toBeVisible();
    await press('Show me');
    expect(await live(page)).toEqual(['ended', 'ended']);
    await hears(page, () => press('I missed it'));
    expect(await pretend(page, (w) => w.played.some(Boolean)), 'a note was played with the microphone on').toBe(false);
  });

  for (const snd of ['acoustic', 'clean', 'crunch'])
    test(`plays a note in the middle of a question without taking it for an answer (${snd})`, async ({ page }) => {
      await microphone(page, 'allow', snd);
      await use(page).click();
      await decide(page);
      await expect(listening(page)).toBeVisible();
      await hears(page, () => page.locator('#map .nk-press[data-s="1"][data-f="3"]').click()); // the very note it asks for
      await expect(listening(page)).toBeHidden();
      await expect(page.locator('#sub')).toHaveText('Listening again in a moment.');
      // once it has died away, the microphone comes back
      await expect.poll(async () => (await page.clock.runFor(60), page.locator('#sub').textContent()), { timeout: 15_000 }).toBe('Turning the microphone on.');
      await decide(page);
      await expect(listening(page)).toBeVisible();
      await page.clock.runFor(2000);
      expect(await pretend(page, (w) => w.played)).toEqual([false]);
      await expect(page.locator('#ask')).toHaveText('Play C on the A string');
      await expect(page.locator('#sub')).toHaveText('Listening. Let the note ring.');
      await pick(page, C);
      await expect(page.locator('#sub')).toContainText('Right, C');
    });

  test('does not take its own note for an answer when it only starts once the microphone is on', async ({ page }) => {
    // a slow connection holds back the recording of the very note it asks for
    let send = () => {};
    const sent = new Promise<void>((done) => (send = done));
    await page.route('**/notes/1-3.mp3', async (route) => (await sent, route.continue()));
    await microphone(page, 'allow', 'acoustic');
    await use(page).click();
    await page.locator('#map .nk-press[data-s="1"][data-f="3"]').click();
    await decide(page);
    await expect(listening(page)).toBeVisible();
    for (let i = 0; i < 6; i++) await Promise.all([page.clock.runFor(60), page.waitForTimeout(60)]); // it listens to a quiet room first
    send();
    await expect.poll(() => loudness(page)).toBeGreaterThan(0.02);
    for (let i = 0; i < 30; i++) await Promise.all([page.clock.runFor(60), page.waitForTimeout(60)]);
    await expect(page.locator('#sub')).toHaveText('Listening. Let the note ring.');
    expect((await saved(page)).it['1-3'].n).toBe(3);
  });

  test('is turned on once by a double click', async ({ page }) => {
    await microphone(page, 'allow');
    await use(page).dblclick();
    await decide(page);
    await expect(listening(page)).toBeVisible();
  });

  test('is tried again at the next question when it was busy', async ({ page }) => {
    await microphone(page, 'busy');
    await use(page).click();
    await decide(page);
    await expect(page.locator('#tip')).toContainText("The microphone can’t be used right now.");
    await expect(use(page)).toBeVisible();
    await page.getByRole('button', { name: 'Show me' }).click();
    await page.getByRole('button', { name: 'I missed it' }).click();
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.locator('#ask')).toContainText('Play ');
    await decide(page);
    await expect(listening(page)).toBeVisible();
    await expect(page.locator('#tip')).toBeHidden();
  });

  test('is turned off again when its sound cannot be used', async ({ page }) => {
    await microphone(page, 'allow');
    await use(page).click();
    await pretend(page, (w) => {
      w.decide();
      AudioContext.prototype.createMediaStreamSource = () => {
        throw new DOMException('another sample rate', 'NotSupportedError'); // as in Firefox
      };
    });
    await expect(page.locator('#tip')).toContainText('The microphone can’t be used right now.');
    expect(await live(page)).toEqual(['ended']);
  });

  test('says what it heard when the note is wrong, and counts the answer as slow', async ({ page }) => {
    await microphone(page, 'allow');
    await use(page).click();
    await decide(page);
    await expect(page.locator('#sub')).toContainText('Listening.');
    await page.clock.runFor(600); // a note that comes at once was meant for the last question
    await pick(page, 146.832);
    await expect(page.locator('#sub')).toHaveText('Heard D. Try again.');
    await pick(page, C * 2);
    await expect(page.locator('#sub')).toHaveText('That C is an octave too high.');
    await pick(page, 164.814 / 2);
    await expect(page.locator('#sub')).toHaveText('Heard E. Try again.');
    await pick(page, C);
    await expect(page.locator('#sub')).toContainText('Right, C');
    expect((await saved(page)).it['1-3']).toMatchObject({ n: 4, k: 4, need: 0, lv: 2, due: '2027-01-05' });
  });

  test('shows that it is on for as long as it is, and no longer', async ({ page }) => {
    await microphone(page, 'allow');
    await use(page).click();
    await decide(page);
    await expect(listening(page)).toBeVisible();
    await page.getByRole('radio', { name: 'Name it' }).check({ force: true });
    await expect(listening(page)).toBeHidden();
    await expect.poll(() => live(page)).toEqual(['ended']);
    await page.getByRole('radio', { name: 'On my guitar' }).check({ force: true });
    await decide(page);
    await expect(listening(page)).toBeVisible();
    // the browser takes it back
    await pretend(page, (w) => w.tracks[1].dispatchEvent(new Event('ended')));
    await expect(listening(page)).toBeHidden();
    await expect(page.locator('#sub')).toHaveText('The microphone was turned off.');
    await expect(use(page)).toBeVisible();
  });

  test('is off while nobody sees the page, and on again when they come back', async ({ page }) => {
    await microphone(page, 'allow');
    await use(page).click();
    await decide(page);
    await expect(listening(page)).toBeVisible();
    const look = (away: boolean) =>
      page.evaluate((away) => {
        Object.defineProperty(document, 'hidden', { configurable: true, value: away });
        document.dispatchEvent(new Event('visibilitychange'));
      }, away);
    await look(true);
    await expect(listening(page)).toBeHidden();
    expect(await live(page)).toEqual(['ended']);
    await look(false);
    await decide(page);
    await expect(listening(page)).toBeVisible();
    expect(await live(page)).toEqual(['ended', 'live']);
    await pick(page, C);
    await expect(page.locator('#sub')).toHaveText('Right, C.'); // no time, because nobody knows how long they looked
  });

  test('does not come on for the next question while nobody sees the page', async ({ page }) => {
    await microphone(page, 'allow', 'off', '2027-01-04');
    await use(page).click();
    await decide(page);
    await expect(listening(page)).toBeVisible();
    await page.clock.runFor(600);
    const isC = (await page.locator('#ask').textContent())!.includes('C');
    await pick(page, isC ? C : 146.832);
    await expect(page.locator('#sub')).toContainText(`Right, ${isC ? 'C' : 'D'}`);
    const look = (away: boolean) =>
      page.evaluate((away) => {
        Object.defineProperty(document, 'hidden', { configurable: true, value: away });
        document.dispatchEvent(new Event('visibilitychange'));
      }, away);
    await look(true);
    await page.clock.runFor(3000);
    await expect(page.locator('#ask')).toContainText('Play ');
    await expect(page.locator('#sub')).not.toContainText('Turning');
    expect(await live(page)).toEqual(['ended']);
    await look(false);
    await page.clock.runFor(400);
    await expect(page.locator('#sub')).toHaveText('Turning the microphone on.');
    await decide(page);
    await expect(listening(page)).toBeVisible();
  });

  test('costs no time when it is refused', async ({ page }) => {
    await microphone(page, 'refuse');
    await use(page).click();
    await page.clock.runFor(6000); // the browser's question stays open
    await decide(page);
    await expect(page.locator('#tip')).toContainText('The microphone is not available.');
    await page.getByRole('button', { name: 'Show me' }).click();
    await page.clock.runFor(600);
    await page.getByRole('button', { name: 'I had it' }).click();
    await expect(page.locator('#sub')).toHaveText(/^Right, [A-G] in [0-2]\.\d s\.$/);
  });

  test('turns off when the learner stopped or changed mode before allowing it', async ({ page }) => {
    await microphone(page, 'allow');
    await use(page).click();
    await page.getByRole('button', { name: 'Stop', exact: true }).click();
    await decide(page);
    await expect.poll(() => live(page)).toEqual(['ended']);
    await expect(page.locator('#sub')).not.toContainText('Listening');
    await page.getByRole('button', { name: 'Continue' }).click(); // it was wanted, so it is asked for again
    await page.clock.runFor(300);
    await expect(page.locator('#sub')).toHaveText('Turning the microphone on.');
    await page.getByRole('radio', { name: 'Name it' }).check({ force: true });
    await decide(page);
    await expect.poll(() => live(page)).toEqual(['ended', 'ended']);
    await expect(page.locator('#ask')).toHaveText('Name this note on the A string');
  });

  const wasAsked = (page: Page) => page.waitForFunction(() => 'decide' in window);

  test('comes back by itself, except after Stop listening', async ({ page }) => {
    await microphone(page, 'allow');
    await use(page).click();
    await decide(page);
    await expect(listening(page)).toBeVisible();
    await page.getByRole('button', { name: 'Stop', exact: true }).click();
    await expect.poll(() => live(page)).toEqual(['ended']); // never on between rounds
    await expect(listening(page)).toBeHidden();
    await page.getByRole('button', { name: 'Continue' }).click();
    await decide(page);
    await expect(page.locator('#sub')).toContainText('Listening.');
    await expect.poll(() => live(page)).toEqual(['ended', 'live']);

    await page.getByRole('button', { name: 'Stop listening' }).click();
    await page.getByRole('button', { name: 'Stop', exact: true }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(use(page)).toBeVisible();
    expect(await live(page)).toEqual(['ended', 'ended']);
  });

  test('comes back on the next visit only if the browser still allows it', async ({ page, context }) => {
    await microphone(page, 'allow');
    await use(page).click();
    await decide(page);
    await expect(listening(page)).toBeVisible();
    const again = async () => {
      await page.reload();
      await page.locator('#inside:not([hidden])').waitFor();
      await page.getByRole('button', { name: 'Start', exact: true }).click();
      await expect(page.locator('#ask')).toHaveText('Play C on the A string');
    };
    await context.grantPermissions(['microphone']);
    await again();
    await wasAsked(page);
    await decide(page);
    await expect(listening(page)).toBeVisible();
    const stillOff = async () => {
      await again();
      await expect(use(page)).toBeVisible();
      expect(await page.evaluate(() => 'decide' in window)).toBe(false);
    };
    await context.clearPermissions();
    await stillOff();
    // allowed again, but stopped by hand
    await context.grantPermissions(['microphone']);
    await again();
    await wasAsked(page);
    await decide(page);
    await page.getByRole('button', { name: 'Stop listening' }).click();
    await stillOff();
  });

  test('offers another way when it is refused', async ({ page }) => {
    await microphone(page, 'refuse');
    await use(page).click();
    await decide(page);
    await expect(page.locator('#tip')).toContainText('The microphone is not available.');
    await expect(page.getByRole('button', { name: 'Show me' })).toBeVisible();
    await expect(use(page)).toBeVisible(); // for when they have allowed it after all
    await page.getByRole('button', { name: 'Show me' }).click();
    await page.getByRole('button', { name: 'I missed it' }).click();
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.locator('#sub')).toHaveText('Say it, play it, then check.'); // it doesn't ask again by itself
    await expect(use(page)).toBeVisible();
  });

  test.describe('for intervals', () => {
    const sub = (page: Page) => page.locator('#sub');
    /** Moves the clock on in small steps until the line says this: on a busy machine, what is played reaches the page late. */
    const says = (page: Page, line: RegExp) => expect.poll(async () => (await page.clock.runFor(60), sub(page).textContent()), { timeout: 15_000 }).toMatch(line);
    /** Starts a round with these shapes, and nothing else. From here on only the test moves the clock. */
    const round = async (page: Page, ids: string[], snd = 'off') => {
      await microphone(page, 'allow');
      const shape = (born: string, due: string) => [1, 3, 3, 2000, born, '2027-01-03', 0, 0, due, 1];
      const today = Object.fromEntries(['3/0', '4/0'].map((id) => [id, shape('2027-01-04', '2027-01-09')])); // the two new ones
      const it = { ...today, ...Object.fromEntries(ids.map((id) => [id, shape('2026-12-20', '2027-01-04')])) };
      await practiceFrom(page, uid, { v: 1, rs: 0, it: {}, set: { per: 4, snd, hand: 'r', mode: 'mix', u: 1 }, x: null, iv: { rs: 0, it, set: { per: 2, mode: 'play', u: 1 }, x: null } });
      await holdClock(page);
      await page.getByRole('radio', { name: 'Intervals', exact: true }).check({ force: true });
      await page.getByRole('button', { name: 'Start', exact: true }).click();
      await use(page).click();
    };

    test('knows the root when it is played first, and names a wrong note as seen from it', async ({ page }) => {
      await round(page, ['7/1', '12/2']);
      for (const slip of [false, true]) {
        await decide(page);
        await expect(listening(page)).toBeVisible();
        await page.clock.runFor(600); // a note that comes at once was meant for the last question
        const [, degree] = /^Play the (5|8) on the .+ string$/.exec((await page.locator('#ask').textContent())!)!;
        const [id, semis, name] = degree === '5' ? ['7/1', 7, 'perfect 5th'] : ['12/2', 12, 'octave'];
        const [string, fret] = (await page.locator('#board .nk-mark').getAttribute('data-at'))!.split('-').map(Number);
        const pickUp = (semis: number) => pick(page, 440 * 2 ** (([40, 45, 50, 55, 59, 64][string] + fret + semis - 69) / 12));
        await pickUp(0);
        await says(page, new RegExp(`^That is the root\\. Now the ${degree}\\.$`));
        if (slip) {
          await pickUp(5);
          await says(page, /^That was the 4\. Try again\.$/);
        }
        await pickUp(semis);
        await says(page, new RegExp(`^Right, ${name}${slip ? ', after 1 wrong note\\.$' : ' in'}`));
        // the root first is no slip, so it can wait for three days
        const [level, asked, right, , , , , , due] = (await saved(page)).iv.it[id];
        expect([level, asked, right, due]).toEqual([2, 4, 4, slip ? '2027-01-05' : '2027-01-07']);
        await page.clock.runFor(1600);
      }
      await expect(page.locator('#ask')).toHaveText('Done for today');
    });

    test('hears the other note while the root still rings', async ({ page }) => {
      await round(page, ['7/1']);
      await decide(page);
      await expect(listening(page)).toBeVisible();
      const [string, fret] = (await page.locator('#board .nk-mark').getAttribute('data-at'))!.split('-').map(Number);
      const hz = (semis: number) => 440 * 2 ** (([40, 45, 50, 55, 59, 64][string] + fret + semis - 69) / 12);
      const sound = (note: number, under: number) => page.evaluate(([a, b]) => (window as unknown as Pretend).sound(a, b), [note, under]);
      const wait = async () => {
        await expect.poll(() => pretend(page, (w) => w.lasted())).toBeGreaterThan(0.5); // by the sound's own clock
        await page.clock.runFor(600);
      };
      await sound(0, 0);
      await wait();
      await sound(0, hz(0));
      await says(page, /^That is the root\. Now the 5\.$/);
      await sound(hz(5), hz(0));
      await says(page, /^That was the 4\. Try again\.$/);
      await sound(0, hz(0));
      await wait();
      await sound(hz(7), hz(0));
      await says(page, /^Right, perfect 5th, after 1 wrong note\.$/);
    });

    test('is off for both notes of a shape on the map, and for the notes of the other side', async ({ page, isMobile }) => {
      await round(page, ['7/1'], 'acoustic');
      await decide(page);
      await expect(listening(page)).toBeVisible();
      const question = (await page.locator('#ask').textContent())!;
      await hears(page, () => page.locator('#plank-0 .nk-mark[data-at="1-10"]').click()); // the very interval it asks for
      await expect(listening(page)).toBeHidden();
      await says(page, /^Turning the microphone on\.$/);
      await decide(page);
      await expect(listening(page)).toBeVisible();
      await page.clock.runFor(2000);
      expect(await pretend(page, (w) => w.played)).toEqual([false, false]);
      await expect(page.locator('#ask')).toHaveText(question);
      await expect(sub(page)).toHaveText('Listening. Let the note ring.');

      if (isMobile) return; // phones put the switch away during a round
      await page.getByRole('radio', { name: 'Notes', exact: true }).check({ force: true });
      await expect(listening(page)).toBeHidden();
      expect(await live(page)).toEqual(['ended', 'ended']);
    });
  });
});

test.describe('in two tabs', () => {
  test('erasing in one ends the round in the other', async ({ page, context }) => {
    for (let i = 0; i < 6; i++) await step(page);
    await page.getByRole('button', { name: 'Stop', exact: true }).click();
    await page.getByRole('radio', { name: 'Practice', exact: true }).check({ force: true });
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    const other = await context.newPage();
    await other.goto('tools/fretboard-trainer/');
    await other.getByRole('button', { name: 'Start over' }).click();
    await other.getByRole('button', { name: 'Yes, erase my note progress' }).click();
    await expect(page.locator('#ask')).toHaveText('New spot: E on the low E string');
    await expect(page.locator('#count-unmet')).toHaveText('72');
    expect(errors).toEqual([]);
  });

  test('a spot met in one is not started again by the other', async ({ page, context }) => {
    const other = await context.newPage();
    await other.goto('tools/fretboard-trainer/');
    await other.getByRole('button', { name: 'Got it, test me' }).click();
    await expect(page.locator('#ask')).toHaveText('Ready for today?');
    expect(Object.keys((await saved(page)).it)).toEqual(['0-0']);
  });
});

async function fitsOneLine(page: Page, name: string) {
  const [over, lines] = await page.locator('#ask').evaluate((e) => [e.scrollWidth - e.clientWidth, e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).fontSize)]);
  expect(over, name).toBeLessThanOrEqual(0);
  expect(lines, name).toBeLessThan(2);
}

test('sets the note and the string apart, on one line', async ({ page }) => {
  const spot = { lv: 1, n: 3, k: 3, rt: 2000, born: '2027-01-04', d: '2027-01-03', need: 0, miss: 0, due: '2027-01-09', u: 1 };
  // the longest question there is
  await practiceFrom(page, uid, { v: 1, rs: 0, it: { '5-9': { ...spot, due: '2027-01-04' }, '1-5': spot, '1-7': spot, '1-0': spot }, set: { per: 4, snd: 'off', hand: 'r', mode: 'play', u: 1 }, x: null });
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('#ask')).toHaveText('Play C♯ / D♭ on the high E string');
  const look = (part: string) => page.locator(`#ask .${part}`).evaluate((e) => [getComputedStyle(e).color, getComputedStyle(e).fontFamily]);
  const [note, string] = [await look('the-note'), await look('the-string')];
  expect(string[0]).not.toBe(note[0]);
  expect(string[1]).not.toBe(note[1]);
  await fitsOneLine(page, 'the longest question');
});

test('gives each idea in a hint a line of its own', async ({ page }) => {
  const spot = { lv: 5, n: 9, k: 9, rt: 2000, born: '2026-12-01', d: '2027-01-03', need: 0, miss: 0, due: '2027-02-01', u: 1 };
  const it = Object.fromEntries(Array.from({ length: 72 }, (_, i) => [`${Math.floor(i / 12)}-${i % 12}`, spot]));
  delete it['2-10'];
  await practiceFrom(page, uid, { v: 1, rs: 0, it, set: { per: 4, snd: 'off', hand: 'r', mode: 'name', u: 1 }, x: null });
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('#ask')).toHaveText('New spot: C on the D string');
  const ideas = page.locator('#tip > span');
  await expect(ideas).toHaveText(['One fret above B. E to F and B to C have no note between them.', 'Octave shape: C on the low E string, two frets back.']);
  const [first, second] = await ideas.evaluateAll((els) => els.map((el) => el.getBoundingClientRect()).map(({ x, top, bottom }) => ({ x, top, bottom })));
  expect(second.x).toBe(first.x);
  expect(second.top).toBeGreaterThanOrEqual(first.bottom);
});

test('fits every question on a phone without scrolling', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phones only');
  test.slow(); // 24 questions
  await page.addInitScript(() => (navigator.mediaDevices.getUserMedia = async () => new AudioContext().createMediaStreamDestination().stream));
  for (const [width, height] of [[390, 664], [375, 553], [320, 568], [568, 320], [667, 331], [740, 360]]) {
    await page.setViewportSize({ width, height });
    for (const [mode, sharps] of [['name', false], ['name', true], ['find', true], ['play', true]] as const) {
      const spot = { lv: 1, n: 3, k: 3, rt: 2000, born: '2027-01-04', d: '2027-01-03', need: 0, miss: 0, due: '2027-01-04', u: 1 };
      const ids = ['1-3', '1-5', '1-7', '1-0', ...(sharps ? ['1-4'] : [])];
      await practiceFrom(page, uid, { v: 1, rs: 0, it: Object.fromEntries(ids.map((id) => [id, spot])), set: { per: 4, snd: 'off', hand: 'r', mode, u: 1 }, x: null });
      await page.getByRole('button', { name: 'Start', exact: true }).click();
      await fitsOneLine(page, `${mode} at ${width}`);
      const lowest = () => page.evaluate(() => Math.max(...[...document.querySelectorAll<HTMLElement>('#low button, #board')].filter((e) => e.getBoundingClientRect().height).map((e) => e.getBoundingClientRect().bottom)));
      expect(await lowest(), `${mode}${sharps ? ' with sharps' : ''} at ${width} by ${height}`).toBeLessThanOrEqual(height);
      if (mode === 'find') {
        // wide enough for a finger, and a miss with its hint still fits
        const least = await page.locator('#board .nk-press').evaluateAll((all) => Math.min(...all.map((e) => e.getBoundingClientRect()).map((r) => Math.max(r.width, r.height) === r.width ? r.height : r.width)));
        expect(least, `a fret at ${width} by ${height}`).toBeGreaterThanOrEqual(width < height && height < 600 ? 25 : 28);
        await page.getByRole('button', { name: "I don’t know" }).click();
        await expect(page.getByRole('button', { name: 'Next' })).toBeVisible();
        expect(await lowest(), `after a miss at ${width} by ${height}`).toBeLessThanOrEqual(height);
      }
      if (mode === 'play') {
        await page.getByRole('button', { name: 'Use microphone' }).click();
        await expect(page.locator('#ear-on')).toBeVisible();
        expect(await lowest(), `listening at ${width} by ${height}`).toBeLessThanOrEqual(height);
        await page.getByRole('button', { name: 'Show me' }).click();
        expect(await lowest(), `after Show me at ${width} by ${height}`).toBeLessThanOrEqual(height);
      }
      await page.getByRole('button', { name: 'Stop', exact: true }).click();
      await expect(page.getByRole('link', { name: 'Tools' }).first()).toBeVisible(); // the menu is back
    }
  }
});

test('shows all of the first spot on a small phone, and begins each round at its question', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phones only');
  await page.setViewportSize({ width: 375, height: 553 });
  await page.reload();
  await expect(page.locator('#ask')).toHaveText('New spot: E on the low E string');
  await expect(page.getByRole('button', { name: 'Got it, test me' })).toBeInViewport({ ratio: 1 });
  await page.evaluate(() => scrollTo({ top: 120, behavior: 'instant' }));
  await page.getByRole('button', { name: 'Got it, test me' }).click();
  await expect(page.locator('#ask')).toHaveText('New spot: A on the low E string');
  await expect(page.locator('#ask')).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: 'Got it, test me' })).toBeInViewport({ ratio: 1 });
});

test('shows the button of the first spot on a phone that lies on its side', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phones only');
  for (const [width, height] of [[667, 331], [734, 343], [814, 382]]) {
    await page.setViewportSize({ width, height });
    await page.reload();
    await expect(page.locator('#ask')).toHaveText('New spot: E on the low E string');
    await expect(page.locator('#ask')).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('button', { name: 'Got it, test me' }), `${width} by ${height}`).toBeInViewport({ ratio: 1 });
  }
});

test('shows that button also after the page was scrolled a little, or came in slowly', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phones only');
  const button = page.getByRole('button', { name: 'Got it, test me' });
  const scroll = (to: number) => page.evaluate((top) => scrollTo({ top, behavior: 'instant' }), to);
  const expectAll = async (when: string) => {
    await expect(button, when).toBeInViewport({ ratio: 1 });
    await expect(page.locator('#ask'), when).toBeInViewport({ ratio: 1 });
  };
  await page.setViewportSize({ width: 331, height: 667 });
  await page.reload();
  await expect(button).toBeVisible();
  await scroll(10);
  await page.setViewportSize({ width: 667, height: 331 });
  await expectAll('turned');

  // the browser puts a page that is loaded again back where it stood
  await scroll(24);
  await page.reload();
  await expectAll('loaded again');

  // and it does so only once everything is there, the letters too
  await scroll(0);
  await page.route(/\.woff2/, async (route) => {
    await new Promise((done) => setTimeout(done, 700));
    await route.continue().catch(() => {});
  });
  await page.reload();
  await expectAll('loaded slowly');
});

test('keeps every button between two rounds on a narrow screen', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phones only');
  await page.setViewportSize({ width: 320, height: 568 });
  const today = { lv: 1, n: 3, k: 3, rt: 2000, born: '2027-01-04', d: '2027-01-04', need: 0, miss: 0, due: '2027-01-05', u: 1 };
  const ids = Array.from({ length: 10 }, (_, i) => `0-${i}`);
  await practiceFrom(page, uid, { v: 1, rs: 0, it: Object.fromEntries(ids.map((id) => [id, today])), set: { per: 10, snd: 'off', hand: 'r', mode: 'mix', u: 1 }, x: null });
  await expect(page.locator('#actions button')).toHaveText(['Practice', 'Learn 10 more']);
  const fits = async () => {
    for (const b of await page.locator('#actions button, .modes:visible label').all()) {
      const box = (await b.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(320);
    }
  };
  await fits();
  await page.getByRole('button', { name: 'Practice', exact: true }).click();
  await expect(page.locator('#actions button')).toHaveText(['Start']);
  await fits();
});
