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

test('shows what the switches say when someone comes back to the page', async ({ page }) => {
  const marks = page.locator('#note-neck .nk-mark');
  await page.getByRole('switch', { name: 'Sharps' }).check();
  await page.getByRole('switch', { name: 'Flats' }).check();
  await expect(marks).toHaveCount(78);
  await page.goto('privacy/');
  await page.goBack();
  const on = await page.getByRole('switch', { name: 'Sharps' }).isChecked(); // that is up to the browser
  await expect(marks).toHaveCount(on ? 78 : 48);
});

test('names the note that was pressed as the switches do', async ({ page }) => {
  const line = page.locator('#say');
  const [sharps, flats] = ['Sharps', 'Flats'].map((name) => page.getByRole('switch', { name }));
  await sharps.check();
  await page.getByRole('button', { name: 'C sharp, A string, fret 4', exact: true }).click();
  await expect(line).toHaveText('C♯ A string, fret 4.');
  await flats.check();
  await sharps.uncheck();
  await expect(line).toHaveText('D♭ A string, fret 4.');
  await flats.uncheck();
  await expect(line).not.toContainText('fret 4');
});

test('answers a press with the note that is nearest, on every fret', async ({ page }) => {
  await page.getByRole('switch', { name: 'Sharps' }).check();
  await expect(page.locator('#note-neck .nk-mark')).toHaveCount(78);
  const wrong = await page.evaluate(() => {
    const middle = (s: number, f: number) => {
      const dot = document.querySelector(`#note-neck [data-at="${s}-${f}"] .nk-dot`)!;
      const { left, top, width, height } = dot.getBoundingClientRect();
      return [left + width / 2, top + height / 2];
    };
    const bad: string[] = [];
    for (let s = 0; s < 6; s++)
      for (let f = 0; f <= 12; f++) {
        document.querySelector(`#note-neck [data-at="${s}-${f}"]`)!.scrollIntoView({ block: 'center', behavior: 'instant' });
        for (const [s2, f2] of [[s, f - 1], [s, f + 1], [s - 1, f], [s + 1, f]]) {
          if (s2 < 0 || s2 > 5 || f2 < 0 || f2 > 12) continue;
          const [x2, y2] = middle(s2, f2);
          const [x, y] = middle(s, f);
          const [dx, dy] = [x2 - x, y2 - y];
          // up to 20 px away, or nearly halfway to the next one
          const part = Math.min(0.42, 20 / Math.hypot(dx, dy));
          const hit = document.elementFromPoint(x + dx * part, y + dy * part)?.closest<SVGElement>('[data-at]')?.dataset.at;
          if (hit !== `${s}-${f}`) bad.push(`${s}-${f} towards ${s2}-${f2}: ${hit}`);
        }
      }
    return bad;
  });
  expect(wrong).toEqual([]);
});

test('keeps the place of the neck from the start', async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(window, { moved: 0 });
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as unknown as { value: number }[]) (window as unknown as { moved: number }).moved += e.value;
    }).observe({ type: 'layout-shift', buffered: true });
  });
  for (const size of [null, { width: 393, height: 659 }, { width: 820, height: 1180 }]) {
    if (size) await page.setViewportSize(size);
    await page.goto('tools/guitar-fretboard/');
    await expect(page.locator('#note-neck .nk-mark').first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))));
    expect(await page.evaluate(() => (window as unknown as { moved: number }).moved), JSON.stringify(size)).toBeLessThan(0.05);
  }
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
  // these belong to the browser: back, the address bar, the start of the page
  const kept = () => page.evaluate(() => (window as unknown as { kept?: boolean }).kept);
  await page.evaluate(() => addEventListener('keydown', (e) => void ((window as unknown as { kept: boolean }).kept = e.defaultPrevented)));
  for (const key of ['Alt', 'Control', 'Meta']) {
    await page.locator('.nk-mark:focus').dispatchEvent('keydown', { key: 'ArrowRight', [`${key === 'Control' ? 'ctrl' : key.toLowerCase()}Key`]: true, bubbles: true, cancelable: true });
    expect(await kept(), key).toBe(false);
    await expect(page.locator('.nk-mark:focus')).toHaveAttribute('aria-label', 'C, A string, fret 3');
  }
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
