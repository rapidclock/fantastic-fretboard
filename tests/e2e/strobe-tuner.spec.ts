import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { GEARS, shapeIn, STRIPES } from '../../src/lib/tuner/strobe';
import { logOut, onlineChoices, openLocked } from './pretend';

interface Room {
  /** Sounds a string that doesn't die away, and stops the one before. Nothing for 0. */
  pluck: (hz: number) => void;
  /** Tightens the string that sounds by this many cents, or loosens it, within a quarter of a second. */
  turn: (cents: number) => void;
  asked: number;
  tracks: MediaStreamTrack[];
  /** Seconds of sound since the last pluck. */
  lasted: () => number;
  /** Answers the browser's question when the test says so. */
  allow: () => void;
}
/** A microphone in a room where only one string at a time sounds. */
async function pretend(page: Page, answer: 'allow' | 'refuse' | 'wait' = 'allow', still = false) {
  await page.addInitScript(
    ([answer, still]) => {
      const w = window as unknown as Room;
      Object.assign(w, { asked: 0, tracks: [] });
      const stream = () => {
        const context = new AudioContext();
        const out = context.createMediaStreamDestination();
        const hiss = context.createBufferSource();
        hiss.buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
        if (!still) hiss.buffer.getChannelData(0).forEach((_, i, all) => (all[i] = (Math.random() - 0.5) * 1e-4));
        hiss.loop = true;
        hiss.connect(out);
        hiss.start();
        let before: GainNode | null = null;
        w.pluck = (hz) => {
          const now = context.currentTime;
          w.lasted = () => context.currentTime - now;
          before?.gain.setTargetAtTime(0, now, 0.01);
          before = null;
          if (!hz) return;
          const string = (before = context.createGain());
          const partials: OscillatorNode[] = [];
          w.turn = (cents) =>
            partials.forEach(({ frequency }) => {
              frequency.setValueAtTime(frequency.value, context.currentTime);
              frequency.linearRampToValueAtTime(frequency.value * 2 ** (cents / 1200), context.currentTime + 0.25);
            });
          string.gain.setValueAtTime(0, now);
          string.gain.setTargetAtTime(1, now + 0.08, 0.002);
          string.connect(out);
          for (let n = 1; n <= 8; n++) {
            const partial = context.createOscillator();
            const level = context.createGain();
            partial.frequency.value = hz * n * Math.sqrt((1 + 1e-4 * n * n) / (1 + 1e-4));
            level.gain.value = 0.06 / n;
            partial.connect(level).connect(string);
            partial.start();
            partials.push(partial);
          }
        };
        w.tracks.push(...out.stream.getTracks());
        return out.stream;
      };
      navigator.mediaDevices.getUserMedia = async () => {
        w.asked++;
        if (answer === 'refuse') throw new DOMException('no', 'NotAllowedError');
        if (answer === 'wait') await new Promise<void>((yes) => (w.allow = yes));
        return stream();
      };
    },
    [answer, still] as const,
  );
}
const pluck = (page: Page, hz: number) => page.evaluate((f) => (window as unknown as Room).pluck(f), hz);
const live = (page: Page) => page.evaluate(() => (window as unknown as Room).tracks.filter((t) => t.readyState === 'live').length);
const start = async (page: Page) => {
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('#waiting')).toBeVisible();
};
const note = (page: Page) => page.locator('#note');
const cents = async (page: Page) => Number((await page.locator('#cents .sr-only').innerText()).trim().replace('−', '-'));
const advice = (page: Page) => page.locator('#advice');
const off = (hz: number, by: number) => hz * 2 ** (by / 1200);
const open = (page: Page, email?: string) => openLocked(page, 'tools/strobe-tuner/', email);

let problems: string[];
test.beforeEach(({ page }) => {
  problems = [];
  page.on('pageerror', (e) => problems.push(String(e)));
});
test.afterEach(() => expect(problems).toEqual([]));

test('hears any note and says how far off it is', async ({ page }) => {
  await pretend(page);
  await open(page);
  expect(await page.evaluate(() => (window as unknown as Room).asked)).toBe(0); // not before it is wanted
  await start(page);
  await expect(page.locator('#waiting')).toHaveText('Play a note');

  await pluck(page, off(110, -12.6));
  await expect(advice(page)).toHaveText('Tune up');
  await expect(note(page)).toHaveText('A');
  await expect(page.locator('#octave')).toHaveText('2');
  await expect.poll(async () => Math.abs((await cents(page)) + 12.6)).toBeLessThan(0.15);
  await expect(page.locator('#hertz .sr-only')).toHaveText('109.20 Hz');
  await expect(page.locator('#spoken')).toHaveText('A, 13 cents flat');

  await pluck(page, off(369.994, 7.3));
  await expect(note(page)).toHaveText('F♯');
  await expect(advice(page)).toHaveText('Tune down');
  await expect.poll(async () => Math.abs((await cents(page)) - 7.3)).toBeLessThan(0.15);

  await pluck(page, 82.407);
  await expect(note(page)).toHaveText('E');
  await expect(advice(page)).toHaveText('In tune');
  await expect(page.locator('#deck')).toHaveClass(/is-good/);
  await expect(page.locator('#spoken')).toHaveText('E, in tune');

  await pluck(page, 0);
  await expect(page.locator('#readout')).toHaveClass(/is-old/); // what was heard last stays, but fades
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect.poll(() => live(page)).toBe(0);
  await expect(page.locator('#readout')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeFocused();
});

test('is in tune within two cents, and stays so while the pitch drops a little', async ({ page }) => {
  test.slow();
  await pretend(page);
  await open(page);
  const by = (off: number) => expect.poll(async () => Math.abs((await cents(page)) - off), { timeout: 8000 }).toBeLessThan(0.15);
  const turn = (by: number) => page.evaluate((cents) => (window as unknown as Room).turn(cents), by);
  const stop = page.getByRole('button', { name: 'Stop', exact: true });
  // A busy computer loses bits of the sound between the pretend guitar and the page. The reading then swings by
  // a few cents for half a second, which can be just enough to count as in tune, or a string that never dies away
  // is taken for the hum of the room. So it starts over, and all of it has to be right in one go.
  await expect(async () => {
    if (await stop.isVisible()) await stop.click();
    await start(page);
    await pluck(page, off(196, 1.7));
    await expect(page.locator('#deck')).toHaveClass(/is-good/);
    await expect(advice(page)).toHaveText('In tune');
    await turn(-4.2);
    await by(-2.5);
    await expect(page.locator('#deck')).toHaveClass(/is-good/);
    await turn(-2.5);
    await by(-5);
    await expect(page.locator('#deck')).not.toHaveClass(/is-good/);
    await expect(advice(page)).toHaveText('Tune up');
    // from there, being as close as before isn't enough
    await turn(2.5);
    await by(-2.5);
    await expect(page.locator('#deck')).not.toHaveClass(/is-good/);
    await expect(advice(page)).toHaveText('Tune up');
  }).toPass({ timeout: 60_000 });
});

test('turns the rings right for sharp and left for flat, at the right speed', async ({ page }) => {
  await pretend(page);
  await open(page);
  await start(page);
  for (const by of [-9, 9]) {
    await pluck(page, off(196, by));
    await expect(advice(page)).toHaveText(by < 0 ? 'Tune up' : 'Tune down');
    await expect.poll(async () => Math.abs((await cents(page)) - by)).toBeLessThan(0.15);
    // follows the stripes of the second ring for a while, and counts how many pass
    const speed = await page.evaluate(
      async ([half, radius, x, y, step]) => {
        const canvas = document.querySelector<HTMLCanvasElement>('#strobe')!;
        const pen = canvas.getContext('2d')!;
        const scale = canvas.width / canvas.getBoundingClientRect().width;
        const phase = () => {
          let [re, im] = [0, 0];
          const turns = Math.floor(half / step / 1.5);
          for (let i = 0; i < turns * 40; i++) {
            const a = (i / 40 - turns / 2) * step;
            const [r, g] = pen.getImageData(Math.round((x + radius * Math.sin(a)) * scale), Math.round((y - radius * Math.cos(a)) * scale), 1, 1).data;
            re += (r + g) * Math.cos((2 * Math.PI * a) / step);
            im += (r + g) * Math.sin((2 * Math.PI * a) / step);
          }
          return Math.atan2(im, re) / (2 * Math.PI);
        };
        const frame = () => new Promise<number>((next) => requestAnimationFrame(next));
        await frame();
        let [before, moved] = [phase(), 0];
        const begun = await frame();
        let now = begun;
        before = phase();
        while (now - begun < 900) {
          now = await frame();
          const next = phase();
          moved += next - before - Math.round(next - before);
          before = next;
        }
        return (moved / (now - begun)) * 1000;
      },
      await page.locator('#strobe').evaluate((c) => c.getBoundingClientRect().width).then((width) => {
        const { half, radius, x, y } = shapeIn(width);
        return [half, radius * 0.66, x, y, (STRIPES[1] * Math.PI) / 180] as const;
      }),
    );
    // a frame counts for a tenth of a second at most, so a slow machine sees it turn more slowly
    expect(speed * Math.sign(by)).toBeGreaterThan(9 * GEARS[1] * 0.2);
    expect(speed * Math.sign(by)).toBeLessThan(9 * GEARS[1] * 1.4);
  }
});

test('goes through the strings of a tuning, or stays with one', async ({ page }) => {
  await pretend(page);
  const { uid, email } = await open(page);
  const strings = page.getByRole('group', { name: 'String' });
  await expect(strings).toBeHidden();
  await page.getByLabel('Tuning').selectOption({ label: 'Drop D' });
  await expect(strings.getByRole('radio')).toHaveCount(7);
  await start(page);
  await expect(page.locator('#waiting')).toHaveText('Play a string');

  // far off, but nearer to the low D than to any other string
  await pluck(page, 82.407);
  await expect(note(page)).toHaveText('D');
  await expect.poll(async () => Math.abs((await cents(page)) - 200)).toBeLessThan(1);
  await expect(strings.locator('.is-heard')).toHaveText(/String 6/);
  await expect(strings.locator('.is-done')).toHaveCount(0);
  await pluck(page, 73.416);
  await expect(advice(page)).toHaveText('In tune');
  await expect(strings.getByRole('radio', { name: 'String 6, D, in tune' })).toBeVisible();
  await pluck(page, off(246.942, 5));
  await expect(strings.locator('.is-heard')).toHaveText(/String 2/);
  await expect(strings.locator('.is-done')).toHaveCount(1); // the one before keeps its tick
  await pluck(page, off(73.416, -12)); // until it is heard to be off again
  await expect(strings.locator('.is-done')).toHaveCount(0);
  await pluck(page, 73.416);
  await expect(strings.locator('.is-done')).toHaveCount(1);

  await strings.getByRole('radio', { name: 'String 1, E' }).check({ force: true });
  await pluck(page, 246.942);
  await expect(note(page)).toHaveText('E');
  await expect.poll(async () => Math.abs((await cents(page)) + 500)).toBeLessThan(1);

  await page.getByRole('button', { name: 'Raise by 1 Hz' }).click();
  await page.getByLabel('A above middle C, in Hz').fill('432');
  await page.getByLabel('A above middle C, in Hz').press('Enter');
  await expect(strings.locator('.is-done')).toHaveCount(0); // it was in tune with another A
  await strings.getByRole('radio', { name: 'Auto' }).check({ force: true });
  await pluck(page, 108);
  await expect(note(page)).toHaveText('A');
  await expect(advice(page)).toHaveText('In tune');

  // both choices follow the account
  await expect.poll(() => onlineChoices(uid)).toMatchObject({ 'tuner.tuning': 'drop-d', 'tuner.a4': 432 });
  await logOut(page);
  await expect(page.getByRole('heading', { name: 'For approved people only' })).toBeVisible();
  await openLocked(page, 'tools/strobe-tuner/', email);
  await expect(page.getByLabel('Tuning')).toHaveValue('drop-d');
  await expect(page.getByLabel('A above middle C, in Hz')).toHaveValue('432');
});

test('takes only sensible pitches for A', async ({ page }) => {
  await open(page);
  const pitch = page.getByLabel('A above middle C, in Hz');
  for (const [typed, taken] of [['500', '466'], ['100', '415'], ['', '440'], ['441.27', '441.3']]) {
    await pitch.fill(typed);
    await pitch.press('Enter');
    await expect(pitch).toHaveValue(taken);
  }
  await pitch.fill('466');
  await pitch.press('Enter');
  await expect(page.getByRole('button', { name: 'Raise by 1 Hz' })).toBeDisabled();
  // the last press leaves the focus on the button, and a screen reader hears each new A
  await pitch.fill('417');
  await pitch.press('Enter');
  const lower = page.getByRole('button', { name: 'Lower by 1 Hz' });
  await lower.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#spoken')).toHaveText('416 Hz');
  await page.keyboard.press('Enter');
  await expect(lower).toBeDisabled();
  await expect(lower).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(pitch).toHaveValue('415');
  await expect(page.locator('#spoken')).toHaveText('415 Hz');
});

test('has the microphone on only while it is used', async ({ page }) => {
  await pretend(page);
  await open(page);
  await start(page);
  await expect.poll(() => live(page)).toBe(1);
  const hide = (hidden: boolean) =>
    page.evaluate((h) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
  await hide(true);
  await expect.poll(() => live(page)).toBe(0);
  await hide(false);
  await expect.poll(() => live(page)).toBe(1); // without another press
  await pluck(page, 110);
  await expect(advice(page)).toHaveText('In tune');

  // the browser can take it away too
  await page.evaluate(() => (window as unknown as Room).tracks.at(-1)!.dispatchEvent(new Event('ended')));
  await expect(page.locator('#trouble')).toHaveText('The microphone was turned off.');
  await start(page);
  await expect(page.locator('#trouble')).toHaveText('');
  // logging out loads the page again, so what happened before that has to be written down
  await page.evaluate(() => {
    const track = (window as unknown as Room).tracks.at(-1)!;
    const stop = track.stop.bind(track);
    track.stop = () => (sessionStorage.setItem('stopped', 'yes'), stop());
  });
  await logOut(page);
  await expect(page.getByRole('heading', { name: 'For approved people only' })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem('stopped'))).toBe('yes');
});

test('turns the microphone off when nobody has played for five minutes, also when something hums', async ({ page }) => {
  await page.clock.install();
  await pretend(page);
  await open(page);
  await start(page);
  await pluck(page, 100);
  await expect(note(page)).toHaveText('G');
  await page.clock.fastForward('04:30');
  await pluck(page, 110);
  await expect(note(page)).toHaveText('A');
  await expect.poll(() => page.evaluate(() => (window as unknown as Room).lasted()), { timeout: 20_000 }).toBeGreaterThan(3);
  expect(await live(page)).toBe(1);
  // On a slow computer the pretend sound can drop out for a moment. What comes after that counts as a new pick, and the five minutes start again
  await expect(async () => {
    await page.clock.fastForward('05:01');
    await expect(page.locator('#trouble')).toHaveText('The microphone is off. Nothing was played for 5 minutes.', { timeout: 2500 });
  }).toPass({ timeout: 15_000 });
  await expect.poll(() => live(page)).toBe(0);
});

test('says so in sight when the microphone is refused', async ({ page }) => {
  await pretend(page, 'refuse');
  await open(page);
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('#trouble')).toHaveText('Allow the microphone in your browser, then press Start.');
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeEnabled();
  for (const [width, height] of [[1280, 720], [393, 660], [375, 553], [320, 568], [667, 331], [568, 320]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => scrollTo(0, 0));
    await expect(page.locator('#trouble'), `${width} by ${height}`).toBeInViewport({ ratio: 1 });
  }
});

test('leaves the microphone off when Start is taken back before the browser has its answer', async ({ page }) => {
  await pretend(page, 'wait');
  await open(page);
  const button = page.locator('#go');
  await button.click();
  await expect(button).toHaveAttribute('aria-busy', 'true');
  await button.click();
  await expect(button).not.toHaveAttribute('aria-busy');
  await page.evaluate(() => (window as unknown as Room).allow());
  await expect.poll(() => page.evaluate(() => (window as unknown as Room).tracks.map((t) => t.readyState))).toEqual(['ended']);
  await expect(button).toHaveText('Start');
});

test('turns the microphone off at once, even while the page still loads what it needs to listen', async ({ page }) => {
  await pretend(page);
  await open(page);
  let load = () => {};
  const held = new Promise<void>((go) => (load = go));
  await page.route(/capture/, async (route) => {
    await held;
    await route.continue();
  });
  await page.locator('#go').click();
  await expect.poll(() => live(page)).toBe(1);
  await page.locator('#go').click();
  await expect.poll(() => live(page)).toBe(0);
  load();
  await expect(page.locator('#go')).toHaveText('Start');
  await start(page); // and it works the next time
  await expect.poll(() => live(page)).toBe(1);
});

test('says so when the microphone is muted', async ({ page }) => {
  await pretend(page, 'allow', true);
  await open(page);
  await start(page);
  await expect(page.locator('#trouble')).toHaveText('No sound is coming from the microphone.', { timeout: 15_000 });
  await pluck(page, 110);
  await expect(note(page)).toHaveText('A');
  await expect(page.locator('#trouble')).toHaveText('');
  await pluck(page, 0); // and the note makes room when it happens again
  await expect(page.locator('#trouble')).toHaveText('No sound is coming from the microphone.', { timeout: 15_000 });
  await expect(page.locator('#readout')).toBeHidden();
});

test('moves nothing when it starts, and shows the whole name of a tuning', async ({ page }) => {
  await pretend(page);
  await open(page);
  const longest = await page.locator('#tuning option').evaluateAll((all) => all.map((o) => o.textContent!).sort((a, b) => b.length - a.length)[0]);
  await page.getByLabel('Tuning').selectOption({ label: longest });
  for (const [width, height] of [[1280, 720], [430, 739], [393, 760], [375, 667], [360, 700], [320, 568]]) {
    await page.setViewportSize({ width, height });
    const places = () => page.evaluate(() => ['strobe', 'strings', 'go'].map((id) => document.getElementById(id)!.getBoundingClientRect()).map((r, i) => (i < 2 ? [r.x, r.y, r.width, r.height] : [r.x, r.width, r.height]).map(Math.round)));
    await expect.poll(async () => (await places())[0][2]).toBeLessThan(width);
    const before = await places();
    await start(page);
    await pluck(page, 98);
    await expect(note(page)).toHaveText('G');
    if (height > 640) expect(await places(), `${width} by ${height}`).toEqual(before); // on the smallest, the top bar makes room for the strings
    await page.locator('#go').click();
    await expect(page.locator('#go')).toHaveText('Start');
    const cut = await page.locator('#tuning').evaluate((list: HTMLSelectElement) => {
      const look = getComputedStyle(list);
      const copy = document.body.appendChild(document.createElement('span'));
      copy.textContent = list.selectedOptions[0].textContent;
      Object.assign(copy.style, { position: 'absolute', whiteSpace: 'nowrap', font: look.font, letterSpacing: look.letterSpacing });
      const room = list.clientWidth - parseFloat(look.paddingLeft) - parseFloat(look.paddingRight);
      const needs = copy.getBoundingClientRect().width;
      copy.remove();
      return needs - room;
    });
    expect(cut, `${longest} at ${width}`).toBeLessThanOrEqual(0);
  }
});

test('is accessible while it listens, in both themes', async ({ page }) => {
  test.slow();
  await pretend(page);
  await open(page);
  await page.getByLabel('Tuning').selectOption({ label: 'Standard' });
  await start(page);
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    for (const [hz, says] of [[off(110, -20), 'Tune up'], [110, 'In tune']] as const) {
      await pluck(page, hz);
      await expect(advice(page)).toHaveText(says);
      // colors fade when the note comes in tune, and halfway they have less contrast
      await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getComputedTiming().iterations === Infinity));
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`), `${colorScheme}, ${says}`).toEqual([]);
    }
  }
});

test('fits every screen while it listens', async ({ page }) => {
  await pretend(page);
  await open(page);
  await page.getByLabel('Tuning').selectOption({ label: 'Standard' });
  await start(page);
  await pluck(page, off(110, -34.5));
  await expect(advice(page)).toHaveText('Tune up');
  for (const [width, height] of [[1440, 800], [1280, 720], [1024, 768], [820, 1180], [430, 739], [393, 660], [390, 664], [375, 553], [320, 568], [568, 320], [667, 331], [740, 360], [844, 340]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => scrollTo(0, 0));
    const at = `${width} by ${height}`;
    expect(await page.evaluate(() => document.documentElement.scrollWidth), at).toBeLessThanOrEqual(width);
    const lowest = () => page.evaluate(() => Math.max(...['go', 'strings', 'strobe', 'readout'].map((id) => document.getElementById(id)!.getBoundingClientRect().bottom)));
    await expect.poll(lowest, at).toBeLessThanOrEqual(height);
  }
});
