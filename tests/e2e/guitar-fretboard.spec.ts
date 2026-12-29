import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('tools/guitar-fretboard/');
});

test('shows only natural notes until sharps or flats are switched on', async ({ page }) => {
  const marks = page.locator('#note-neck .nk-mark');
  const sharps = page.getByRole('switch', { name: 'Sharps' });
  const flats = page.getByRole('switch', { name: 'Flats' });
  await expect(sharps).not.toBeChecked();
  await expect(flats).not.toBeChecked();
  await expect(marks).toHaveCount(48);
  expect(new Set(await marks.allTextContents())).toEqual(new Set('ABCDEFG'));

  await sharps.check();
  await expect(marks).toHaveCount(78);
  await expect(page.getByRole('button', { name: 'C sharp, A string, fret 4', exact: true })).toHaveText('C♯');
  await flats.check();
  await expect(page.getByRole('button', { name: 'C sharp or D flat, A string, fret 4' })).toContainText('D♭');
  await sharps.uncheck();
  await expect(page.getByRole('button', { name: 'D flat, A string, fret 4', exact: true })).toHaveText('D♭');
  await flats.uncheck();
  await expect(marks).toHaveCount(48);
});

test('plays the recording of the note that was pressed', async ({ page }) => {
  await page.evaluate(() => {
    const started: { peak: number; seconds: number }[] = [];
    Object.assign(window, { started });
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...a: Parameters<typeof start>) {
      const d = this.buffer!.getChannelData(0);
      started.push({ peak: Math.max(...d.slice(0, 40000)), seconds: this.buffer!.duration });
      return start.apply(this, a);
    };
  });
  const clip = page.waitForResponse((r) => r.url().endsWith('/audio/notes/4-8.mp3') && r.ok());
  const note = page.getByRole('button', { name: 'G, B string, fret 8' });
  await note.click();
  await clip;
  await expect(page.locator('#say')).toHaveText('G B string, fret 8.');
  await expect.poll(() => page.evaluate(() => (window as unknown as { started: unknown[] }).started.length)).toBe(1);
  const [{ peak, seconds }] = await page.evaluate(() => (window as unknown as { started: { peak: number; seconds: number }[] }).started);
  expect(peak).toBeGreaterThan(0.1);
  expect(seconds).toBeGreaterThan(2.5); // the generated stand-in lasts 1.6 s
});

test('sounds every string of a quick strum, even while the clips load', async ({ page }) => {
  await page.route('**/audio/notes/**', async (r) => {
    await new Promise((done) => setTimeout(done, 250));
    await r.continue();
  });
  await page.evaluate(() => {
    Object.assign(window, { count: 0 });
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...a: Parameters<typeof start>) {
      (window as unknown as { count: number }).count++;
      return start.apply(this, a);
    };
  });
  for (const string of ['A, open A', 'D, open D', 'G, open G']) await page.getByRole('button', { name: `${string} string` }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { count: number }).count)).toBe(3);
});

test.describe('in Safari, which can lose the sound of a tab', () => {
  type Heard = { element: HTMLMediaElement; context: BaseAudioContext; allowed: boolean; straight: number; notes: number };
  const NOTE = 'G, B string, fret 8';
  test.beforeEach(async ({ page }) => {
    // Chrome with Safari's name, keeping hold of what plays
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'vendor', { value: 'Apple Computer, Inc.' });
      const heard = { allowed: true, straight: 0, notes: 0 } as Heard;
      Object.assign(window, { heard });
      const { play } = HTMLMediaElement.prototype;
      HTMLMediaElement.prototype.play = function () {
        heard.element = this;
        return heard.allowed ? play.call(this) : Promise.reject(new DOMException('', 'NotAllowedError'));
      };
      const { connect, disconnect } = AudioNode.prototype;
      const toSpeakers = (to: unknown) => to instanceof AudioDestinationNode && !(to.context instanceof OfflineAudioContext);
      AudioNode.prototype.connect = function (this: AudioNode, ...to: unknown[]) {
        if (!(this.context instanceof OfflineAudioContext)) heard.context ??= this.context;
        if (toSpeakers(to[0])) heard.straight++;
        return Reflect.apply(connect, this, to);
      } as typeof connect;
      AudioNode.prototype.disconnect = function (this: AudioNode, ...from: unknown[]) {
        if (toSpeakers(from[0])) heard.straight--;
        return Reflect.apply(disconnect, this, from);
      } as typeof disconnect;
      const { start } = AudioBufferSourceNode.prototype;
      AudioBufferSourceNode.prototype.start = function (...when) {
        if (!(this.context instanceof OfflineAudioContext)) heard.notes++;
        return start.apply(this, when);
      };
    });
    await page.goto('tools/guitar-fretboard/');
  });
  const heard = <T>(page: Page, what: (heard: Heard) => T) => page.evaluate(`(${what})(window.heard)`) as Promise<T>;
  /** The loudest that the audio element gets in the next moment. */
  const peak = (page: Page) =>
    page.evaluate(async () => {
      const { element } = (window as unknown as { heard: Heard }).heard;
      const context = new AudioContext();
      const meter = context.createAnalyser();
      context.createMediaStreamSource(element.srcObject as MediaStream).connect(meter);
      let most = 0;
      for (let i = 0; i < 20; i++) {
        await new Promise((done) => setTimeout(done, 30));
        const samples = new Float32Array(meter.fftSize);
        meter.getFloatTimeDomainData(samples);
        most = Math.max(most, ...samples);
      }
      await context.close();
      return element.paused ? 0 : most;
    });
  const hide = (page: Page, hidden: boolean) =>
    page.evaluate((value) => {
      Object.defineProperty(document, 'hidden', { value, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);

  test('plays through an audio element, and sleeps while the page is hidden', async ({ page }) => {
    await page.getByRole('button', { name: NOTE }).click();
    await expect.poll(() => peak(page)).toBeGreaterThan(0.02);
    expect(await heard(page, (h) => h.straight)).toBe(0);
    await hide(page, true);
    await expect.poll(() => heard(page, (h) => `${h.element.paused} ${h.context.state}`), { timeout: 20_000 }).toBe('true suspended');
    await hide(page, false);
    await expect.poll(() => heard(page, (h) => h.context.state)).toBe('running');
    await page.getByRole('button', { name: NOTE }).click();
    await expect.poll(() => heard(page, (h) => h.notes)).toBe(2);
    await expect.poll(() => peak(page)).toBeGreaterThan(0.02);
  });

  test('plays straight to the speakers for as long as the audio element is not allowed to', async ({ page }) => {
    await heard(page, (h) => (h.allowed = false));
    await page.getByRole('button', { name: NOTE }).click();
    await expect.poll(() => heard(page, (h) => h.straight)).toBe(1);
    await heard(page, (h) => (h.allowed = true));
    await page.getByRole('button', { name: NOTE }).click();
    await expect.poll(() => heard(page, (h) => h.straight)).toBe(0);
    await expect.poll(() => heard(page, (h) => h.notes)).toBe(2);
    await expect.poll(() => peak(page)).toBeGreaterThan(0.02);
  });
});

test('works from the keyboard', async ({ page, isMobile }) => {
  test.skip(isMobile, 'the arrows follow the tall neck on phones');
  await page.getByRole('switch', { name: 'Flats' }).focus();
  await page.keyboard.press('Tab'); // straight to a note, without a stop at the whole neck
  await expect(page.locator('.nk-mark:focus')).toHaveAttribute('aria-label', 'E, open low E string');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.nk-mark:focus')).toHaveAttribute('aria-label', 'F, low E string, fret 1');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.nk-mark:focus')).toHaveAttribute('aria-label', 'G, low E string, fret 3');
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('.nk-mark:focus')).toHaveAttribute('aria-label', 'C, A string, fret 3');
  await page.keyboard.press('Enter');
  await expect(page.locator('#say')).toHaveText('C A string, fret 3.');
});

test('still sounds when the recordings cannot be loaded', async ({ page }) => {
  await page.route('**/audio/notes/**', (r) => r.abort());
  await page.evaluate(() => {
    Object.assign(window, { count: 0 });
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...a: Parameters<typeof start>) {
      (window as unknown as { count: number }).count++;
      return start.apply(this, a);
    };
  });
  await page.getByRole('button', { name: 'A, open A string' }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { count: number }).count)).toBe(1);
});
