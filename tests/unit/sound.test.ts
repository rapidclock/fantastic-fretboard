import { existsSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { pluckedString } from '../../src/lib/audio';
import { frequencyOf, midiAt } from '../../src/lib/theory';
import { NoteFollower, pitchOf } from '../../src/lib/trainer/pitch';

const RATE = 48000;
const cents = (hz: number, target: number) => 1200 * Math.log2(hz / target);
const spots = [0, 1, 2, 3, 4, 5].flatMap((s) => Array.from({ length: 13 }, (_, f) => [s, f] as const));

/** Phase advance of the first harmonic over half a second: far finer than counting samples. */
function measure(samples: Float32Array, near: number): number {
  const phase = (from: number) => {
    let re = 0;
    let im = 0;
    const n = Math.round(RATE * 0.25);
    for (let i = 0; i < n; i++) {
      const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
      const a = (2 * Math.PI * near * (from + i)) / RATE;
      re += samples[from + i] * w * Math.cos(a);
      im -= samples[from + i] * w * Math.sin(a);
    }
    return Math.atan2(im, re);
  };
  const gap = Math.round(RATE * 0.1);
  let turn = phase(RATE * 0.2 + gap) - phase(RATE * 0.2);
  turn -= 2 * Math.PI * Math.round(turn / (2 * Math.PI));
  return near + (turn / (2 * Math.PI)) * (RATE / gap);
}

describe('recordings', () => {
  it('has a clip for every spot', () => {
    for (const [s, f] of spots) {
      const file = `public/audio/notes/${s}-${f}.mp3`;
      expect(existsSync(file), file).toBe(true);
      expect(statSync(file).size).toBeGreaterThan(8000);
    }
  });
});

describe('generated notes', () => {
  it('are within two cents of pitch on every spot', () => {
    for (const [s, f] of spots) {
      const target = frequencyOf(midiAt(s, f));
      expect(Math.abs(cents(measure(pluckedString(target, RATE, 0.8), target), target)), `${s}-${f}`).toBeLessThan(2);
    }
  });
});

describe('listening', () => {
  const string = (s: number, f: number) => pluckedString(frequencyOf(midiAt(s, f)), RATE, 0.4).slice(2000, 2000 + 4096);

  it('hears the right note on every spot', () => {
    for (const [s, f] of spots) expect(Math.round(69 + 12 * Math.log2(pitchOf(string(s, f), RATE) / 440)), `${s}-${f}`).toBe(midiAt(s, f));
  });

  it('ignores silence and noise', () => {
    let seed = 7;
    const noise = new Float32Array(4096).map(() => ((seed = (seed * 48271) % 2147483647) / 2147483647 - 0.5) * 0.4);
    expect(pitchOf(new Float32Array(4096), RATE)).toBe(0);
    expect(pitchOf(noise, RATE)).toBe(0);
  });

  it('reports a note once it is steady, and not again while it rings', () => {
    const follower = new NoteFollower();
    const heard = [1, 2, 3, 4, 5].map(() => {
      const note = follower.hear(string(1, 3), RATE);
      if (note != null) follower.accept(note);
      return note;
    });
    expect(heard).toEqual([null, null, 48, null, null]);
  });
});
