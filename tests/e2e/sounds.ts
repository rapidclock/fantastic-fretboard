/** Hears what a page plays: a list of the notes that started, as MIDI numbers, and when each did. */
import { expect, type Page } from '@playwright/test';

/** Call it before the page opens. */
export async function listen(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const heard: number[] = [];
    const moments: number[] = [];
    /** When each starts by the sound's own clock, which may stand still at first. */
    const starts: number[] = [];
    Object.assign(window, { heard, moments, starts });
    // a clip is known by its file, "string-fret.mp3", so follow it from there to its sound
    const files = new WeakMap<object, string>();
    const follow = <T extends object>(from: object | null, to: T): T => {
      const file = from && files.get(from);
      if (file) files.set(to, file);
      return to;
    };
    const { arrayBuffer } = Response.prototype;
    Response.prototype.arrayBuffer = async function () {
      const bytes = await arrayBuffer.call(this);
      files.set(bytes, this.url);
      return bytes;
    };
    const { slice } = ArrayBuffer.prototype;
    ArrayBuffer.prototype.slice = function (...range) {
      return follow(this, slice.apply(this, range));
    };
    const { decodeAudioData } = BaseAudioContext.prototype;
    BaseAudioContext.prototype.decodeAudioData = async function (bytes) {
      const file = { of: bytes };
      follow(bytes, file);
      return follow(file, await decodeAudioData.call(this, bytes));
    };
    /** A note that is generated because its clip was late: the string repeats itself after as many samples as its pitch asks for. */
    const pitchOf = (buffer: AudioBuffer) => {
      const wave = buffer.getChannelData(0);
      const alike = (lag: number) => {
        let sum = 0;
        for (let i = 0; i < 1200; i++) sum += wave[i] * wave[i + lag];
        return sum;
      };
      let best = 30;
      for (let lag = 30; lag < 700; lag++) if (alike(lag) > alike(best)) best = lag;
      return Math.round(69 + 12 * Math.log2(buffer.sampleRate / (best + 0.5) / 440));
    };
    const { start } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start = function (...when) {
      const [, string, fret] = /(\d)-(\d+)\.mp3$/.exec((this.buffer && files.get(this.buffer)) ?? '') ?? [];
      if (this.buffer && this.buffer.length > 5000) {
        // a note above fret 12 is the clip of that fret, played faster
        const raised = Math.round(12 * Math.log2(this.playbackRate.value));
        heard.push((string ? [40, 45, 50, 55, 59, 64][Number(string)] + Number(fret) : pitchOf(this.buffer)) + raised);
        moments.push(performance.now());
        starts.push(when[0] ?? this.context.currentTime);
      }
      return start.apply(this, when);
    };
  });
}

/** Waits until exactly these notes have been heard since the last time. The order of notes played together is not fixed. */
export async function expectNotes(page: Page, notes: readonly number[], together = false): Promise<void> {
  const order = (all: readonly number[]) => (together ? [...all].sort((a, b) => a - b) : [...all]);
  await expect.poll(async () => order(await page.evaluate(() => (window as unknown as { heard: number[] }).heard)), { timeout: 15_000 }).toEqual(order(notes));
  await page.evaluate(() => {
    const { heard, moments } = window as unknown as Record<'heard' | 'moments', number[]>;
    heard.length = moments.length = 0;
  });
}

/** Waits until this many notes have started since the page opened. Playing a row of notes counts on from when each one sounds, so a test that moves the clock by hand waits for that first. */
export const expectStarted = (page: Page, count: number): Promise<void> => expect.poll(() => page.evaluate(() => (window as unknown as { heard: number[] }).heard.length), { timeout: 15_000 }).toBe(count);
