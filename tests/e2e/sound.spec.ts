import { expect, test, type Page } from '@playwright/test';
import { approve, newEmail, signInAs } from './pretend';
import { listen } from './sounds';

const CHORDS = 'tools/chord-lookup/';
const strum = (page: Page) => page.getByRole('button', { name: 'Strum', exact: true });

/** Every string that starts, by its clip ("0-3"), or "generated" for one that the page made itself. */
async function watch(page: Page): Promise<() => Promise<string[]>> {
  await page.addInitScript(() => {
    const started: string[] = [];
    Object.assign(window, { started });
    const clips = new WeakMap<object, string>();
    const { arrayBuffer } = Response.prototype;
    Response.prototype.arrayBuffer = async function () {
      const bytes = await arrayBuffer.call(this);
      const clip = /(\d-\d+)\.mp3/.exec(this.url)?.[1];
      if (clip) clips.set(bytes, clip);
      return bytes;
    };
    const { slice } = ArrayBuffer.prototype;
    ArrayBuffer.prototype.slice = function (...range) {
      const copy = slice.apply(this, range);
      const clip = clips.get(this);
      if (clip) clips.set(copy, clip);
      return copy;
    };
    const { decodeAudioData } = BaseAudioContext.prototype;
    BaseAudioContext.prototype.decodeAudioData = async function (bytes) {
      const clip = clips.get(bytes);
      const buffer = await decodeAudioData.call(this, bytes);
      if (clip) clips.set(buffer, clip);
      return buffer;
    };
    const { start } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start = function (...when) {
      started.push(clips.get(this.buffer!) ?? 'generated');
      return start.apply(this, when);
    };
  });
  return () => page.evaluate(() => (window as unknown as { started: string[] }).started.splice(0));
}
async function open(page: Page, chord: string): Promise<void> {
  const email = newEmail();
  await approve(email);
  await page.goto(`${CHORDS}#chord=${chord}`);
  await signInAs(page, email);
  await expect(strum(page)).toBeVisible();
}

test('has its full loudness from the very first note', async ({ page }) => {
  // the page gets a context that works out its sound afterwards, so this doesn't depend on how fast the computer is
  await page.addInitScript(() => {
    window.AudioContext = function () {
      const context = new OfflineAudioContext(1, 44_100, 44_100);
      Object.defineProperty(context, 'state', { value: 'running' });
      const first = new Promise<AudioBuffer>((done) => {
        const { createBufferSource } = context;
        context.createBufferSource = () => {
          const source = createBufferSource.call(context);
          const { start } = source;
          source.start = (...when) => {
            start.apply(source, when);
            done(source.buffer!);
          };
          return source;
        };
      });
      Object.assign(window, { context, first });
      return context;
    } as unknown as typeof AudioContext;
  });
  await page.goto('tools/guitar-fretboard/');
  await page.getByRole('button', { name: 'A, G string, fret 2' }).click();
  const loudness = await page.evaluate(async () => {
    const { context, first } = window as unknown as { context: OfflineAudioContext; first: Promise<AudioBuffer> };
    const note = (await first).getChannelData(0);
    const heard = (await context.startRendering()).getChannelData(0);
    const from = heard.findIndex((x) => Math.abs(x) > 0.001) - note.findIndex((x) => Math.abs(x) > 0.001);
    const level = (samples: Float32Array, at: number) => Math.hypot(...samples.subarray(at, at + 1100));
    return Array.from({ length: 12 }, (_, i) => level(heard, from + i * 1100) / level(note, i * 1100)); // 0.3 seconds of it
  });
  for (const part of loudness) expect(part, loudness.map((l) => l.toFixed(2)).join(' ')).toBeCloseTo(loudness[11], 1);
});

test('never mixes recorded and generated strings in a chord', async ({ page }) => {
  const started = await watch(page);
  // two of the six strings of G are late
  const waiting: (() => void)[] = [];
  await page.route(/\/(2-0|5-3)\.mp3/, async (route) => {
    await new Promise<void>((go) => waiting.push(go));
    await route.continue();
  });
  await open(page, 'G-maj');
  await strum(page).click();
  await expect.poll(() => waiting.length).toBe(2);
  let first: string[] = [];
  await expect.poll(async () => (first = [...first, ...(await started())]).length).toBe(6);
  expect(new Set(first)).toEqual(new Set(['generated']));
  waiting.forEach((go) => go());
  await expect
    .poll(async () => {
      await strum(page).click();
      return (await started()).sort().join(' ');
    }, { intervals: [500] })
    .toBe('0-3 1-2 2-0 3-0 4-0 5-3');
});

test('plays the first note of a scale in full when the sound takes long to start', async ({ page }) => {
  // Chrome with Safari's name, and with an audio element that needs 0.3 seconds: longer than a note of the scale lasts
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'vendor', { value: 'Apple Computer, Inc.' });
    const { play } = HTMLMediaElement.prototype;
    HTMLMediaElement.prototype.play = async function () {
      await play.call(this);
      await new Promise((done) => setTimeout(done, 300));
    };
  });
  await listen(page);
  const email = newEmail();
  await approve(email);
  await page.goto('theory/scales/');
  await signInAs(page, email);
  await page.locator('#pattern-speed').getByRole('radio', { name: 'Fast' }).click({ force: true });
  await page.locator('#pattern-play').click();
  const heard = () => page.evaluate(() => (window as unknown as { heard: number[] }).heard);
  await expect.poll(async () => (await heard()).length).toBeGreaterThan(2);
  const [root, second, third] = await heard();
  expect([second - root, third - root]).toEqual([2, 4]); // a major scale from its root
  const moments = await page.evaluate(() => (window as unknown as { moments: number[] }).moments);
  expect(moments[1] - moments[0]).toBeGreaterThan(200);
});

test('loads every recording ahead, so that the next chord is ready', async ({ page }) => {
  const loaded = new Set<string>();
  page.on('requestfinished', (r) => {
    const clip = /(\d-\d+)\.mp3/.exec(r.url())?.[1];
    if (clip) loaded.add(clip);
  });
  await open(page, 'C-maj');
  await expect.poll(() => loaded.size, { timeout: 20_000 }).toBe(6 * 13);
});

test('leaves out a chord that is replaced before it could start', async ({ page }) => {
  await page.addInitScript(() => {
    // the sound's clock stands still, as it does for a moment on a computer that takes long to start its sound
    AudioContext.prototype.resume = () => new Promise(() => {});
    const NativeContext = AudioContext;
    window.AudioContext = class extends NativeContext {
      constructor() {
        super();
        void this.suspend();
      }
    };
    const cut: number[] = [];
    Object.assign(window, { cut });
    const { stop } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.stop = function (...when) {
      cut.push(when.length);
      return stop.apply(this, when);
    };
  });
  const started = await watch(page);
  await open(page, 'B-m');
  await strum(page).click();
  let count = 0;
  await expect.poll(async () => (count += (await started()).length)).toBeGreaterThan(4);
  await strum(page).click();
  // each string of the first chord is stopped at once, not faded out from its start
  const cut = () => page.evaluate(() => (window as unknown as { cut: number[] }).cut.slice());
  await expect.poll(async () => (await cut()).length).toBeGreaterThanOrEqual(count);
  expect(new Set(await cut())).toEqual(new Set([0]));
});
