import { expect, test } from '@playwright/test';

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

test('in Safari, plays straight to the speakers and sleeps while the page is hidden', async ({ page }) => {
  const NOTE = 'G, B string, fret 8';
  // Chrome with Safari's name, keeping hold of what plays
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'vendor', { value: 'Apple Computer, Inc.' });
    const heard = { straight: 0, notes: 0, streams: 0 } as { context: BaseAudioContext; straight: number; notes: number; streams: number };
    Object.assign(window, { heard });
    const { connect } = AudioNode.prototype;
    AudioNode.prototype.connect = function (this: AudioNode, ...to: unknown[]) {
      if (!(this.context instanceof OfflineAudioContext)) {
        heard.context ??= this.context;
        if (to[0] instanceof AudioDestinationNode) heard.straight++;
        if (to[0] instanceof MediaStreamAudioDestinationNode) heard.streams++;
      }
      return Reflect.apply(connect, this, to);
    } as typeof connect;
    const { start } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start = function (...when) {
      if (!(this.context instanceof OfflineAudioContext)) heard.notes++;
      return start.apply(this, when);
    };
  });
  await page.goto('tools/guitar-fretboard/');
  const heard = () => page.evaluate(() => {
    const { context, straight, notes, streams } = (window as unknown as { heard: { context: BaseAudioContext; straight: number; notes: number; streams: number } }).heard;
    return `${context?.state}, ${notes} notes, ${straight} to the speakers, ${streams} to a stream`;
  });
  const hide = (hidden: boolean) =>
    page.evaluate((value) => {
      Object.defineProperty(document, 'hidden', { value, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
  await page.getByRole('button', { name: NOTE }).click();
  // Safari bends the pitch of what an audio element plays from a stream
  await expect.poll(heard).toBe('running, 1 notes, 1 to the speakers, 0 to a stream');
  await hide(true);
  await expect.poll(heard, { timeout: 20_000 }).toBe('suspended, 1 notes, 1 to the speakers, 0 to a stream');
  await hide(false);
  await expect.poll(heard).toBe('running, 1 notes, 1 to the speakers, 0 to a stream');
  await page.getByRole('button', { name: NOTE }).click();
  await expect.poll(heard).toBe('running, 2 notes, 1 to the speakers, 0 to a stream');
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
