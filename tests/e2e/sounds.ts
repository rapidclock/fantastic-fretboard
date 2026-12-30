/** Hears what a page plays: a list of the recorded notes that started, as MIDI numbers. */
import { expect, type Page } from '@playwright/test';

/** Call it before the page opens. */
export async function listen(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const heard: number[] = [];
    Object.assign(window, { heard });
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
    const { start } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start = function (...when) {
      const [, string, fret] = /(\d)-(\d+)\.mp3$/.exec((this.buffer && files.get(this.buffer)) ?? '') ?? [];
      if (string) heard.push([40, 45, 50, 55, 59, 64][Number(string)] + Number(fret));
      return start.apply(this, when);
    };
  });
}

/** Waits until exactly these notes have been heard since the last time. The order of notes played together is not fixed. */
export async function expectNotes(page: Page, notes: readonly number[], together = false): Promise<void> {
  const order = (all: readonly number[]) => (together ? [...all].sort((a, b) => a - b) : [...all]);
  await expect.poll(async () => order(await page.evaluate(() => (window as unknown as { heard: number[] }).heard)), { timeout: 15_000 }).toEqual(order(notes));
  await page.evaluate(() => void ((window as unknown as { heard: number[] }).heard.length = 0));
}
