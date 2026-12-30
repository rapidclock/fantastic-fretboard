import { describe, expect, it } from 'vitest';
import { pluckedString } from '../../src/lib/audio';
import { Meter, type Reading } from '../../src/lib/tuner/meter';
import { A4, centsBetween, hzOf, nameOf, nearestNote, nearestString, octaveOf, TUNINGS } from '../../src/lib/tuner/notes';
import { clarity, GEARS, Recent } from '../../src/lib/tuner/strobe';

const RATE = 48000;

/** The same numbers in every run. */
const dice = (seed: number) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;
function hiss(seconds: number, level: number, rate = RATE, seed = 11): Float32Array {
  const roll = dice(seed);
  return Float32Array.from({ length: Math.round(seconds * rate) }, () => Math.sqrt(-2 * Math.log(roll())) * Math.cos(2 * Math.PI * roll()) * level);
}
interface Wave {
  rate?: number;
  partials?: number[];
  /** How stiff the string is: this pulls its partials sharp. */
  stiff?: number;
  fade?: number;
  level?: number;
  /** Cents that the pitch goes up by in a second. */
  climb?: number;
  seed?: number;
}
/** A string that starts at once and dies away, the high partials first. */
function string(hz: number, seconds: number, { rate = RATE, partials = [1, 0.8, 0.6, 0.4, 0.3, 0.2, 0.15, 0.1], stiff = 1e-4, fade = 0.5, level = 0.05, climb = 0, seed = 5 }: Wave = {}): Float32Array {
  const roll = dice(seed);
  const out = new Float32Array(Math.round(seconds * rate));
  partials.forEach((size, i) => {
    const n = i + 1;
    let phase = roll() * 2 * Math.PI;
    for (let j = 0; j < out.length; j++) {
      const t = j / rate;
      phase += (2 * Math.PI * hz * n * Math.sqrt((1 + stiff * n * n) / (1 + stiff)) * 2 ** ((climb * t) / 1200)) / rate;
      out[j] += level * size * Math.exp(-fade * (1 + 0.3 * i) * t) * Math.min(1, t / 0.003) * Math.sin(phase);
    }
  });
  return out;
}
/** Sounds over each other, each with the second it starts at, in a room that is never quite still. */
function room(seconds: number, ...sounds: [at: number, sound: Float32Array][]): Float32Array {
  const out = hiss(seconds, 2e-5);
  for (const [at, sound] of sounds) sound.forEach((x, i) => (out[Math.round(at * RATE) + i] += x));
  return out;
}
/** Ends a sound the way a finger does. */
const stopped = (sound: Float32Array, at: number) => sound.map((x, i) => (i < at * RATE ? x : x * Math.exp((at * RATE - i) / (0.02 * RATE))));

/** Every reading, a hundred a second. */
function measure(samples: Float32Array, rate = RATE): (Reading | null)[] {
  const meter = new Meter(rate);
  const all: (Reading | null)[] = [];
  for (let i = 0; i < samples.length; i += 512) meter.push(samples.subarray(i, i + 512), (r) => all.push(r));
  return all;
}
const from = (all: (Reading | null)[], seconds: number, to = Infinity) => all.slice(Math.round(seconds * 100), to * 100);
/** The largest error in cents; infinite when a reading is missing. */
const worst = (all: (Reading | null)[], hz: number, which: 'quick' | 'steady' = 'steady') => Math.max(...all.map((r) => (r ? Math.abs(centsBetween(r[which], hz)) : Infinity)));

// sound takes a while to make and measure on a busy machine
describe('measuring', { timeout: 30_000 }, () => {
  it('is within a tenth of a cent on a steady tone, from a bass to past the last fret', () => {
    for (const hz of [41.2, 82.41, 110.37, 196, 329.63, 440, 659.3, 1318.5])
      for (const rate of [44100, 48000]) {
        const tone = string(hz, 1.6, { rate, partials: [1], fade: 0 });
        const noise = hiss(1.6, 0.05 / Math.SQRT2 / 100, rate);
        const all = measure(tone.map((x, i) => x + noise[i]), rate);
        expect(worst(from(all, 1.1), hz), `${hz} Hz at ${rate}`).toBeLessThan(0.1);
      }
  });

  it('gives the fundamental of a stiff string, not the average of its sharp partials', () => {
    for (const midi of [38, 40, 45, 50, 55, 59, 64])
      for (const stiff of [2e-5, 1.5e-4]) {
        const hz = hzOf(midi, A4) * 2 ** (7.3 / 1200);
        const all = measure(room(2, [0.5, string(hz, 1.5, { stiff })]));
        expect(worst(from(all, 1.2), hz), `${midi} with ${stiff}`).toBeLessThan(0.25);
      }
  });

  it('is not led astray when only a few partials are there', () => {
    for (const [hz, partials, stiff] of [[440, [1, 0.01], 0], [440, [1, 0.5, 0.3], 0], [392, [1, 0.6, 0.4, 0.3], 4.3e-4], [523.25, [1, 0.6, 0.4, 0.3], 7.7e-4]] as const) {
      const all = measure(room(2, [0.5, string(hz, 1.5, { partials: [...partials], stiff })]));
      expect(worst(from(all, 1.2), hz), `${hz} Hz with ${partials.length}`).toBeLessThan(0.1);
    }
  });

  it('reaches from a low B to the top of a piano', () => {
    for (let midi = 23; midi <= 108; midi++) {
      const all = measure(room(1.7, [0.5, string(hzOf(midi, A4), 1.2, { partials: [1, 0.5, 0.3, 0.2] })]));
      expect(worst(from(all, 1.2), hzOf(midi, A4)), `${nameOf(midi)}${octaveOf(midi)}`).toBeLessThan(1);
    }
  });

  it('hears a low string through a microphone without bass', () => {
    const hz = hzOf(40, A4);
    const all = measure(room(2, [0.5, string(hz, 1.5, { partials: [0.01, 0.1, 0.6, 1, 0.7, 0.4, 0.2, 0.1] })]));
    expect(worst(from(all, 1.2), hz)).toBeLessThan(0.25);
  });

  it('has the pitch of every note on the neck within three tenths of a second', () => {
    for (let midi = 38; midi <= 86; midi++) {
      const hz = hzOf(midi, A4);
      for (const [kind, sound] of [['guitar', string(hz, 0.8)], ['generated', pluckedString(hz, RATE, 0.8)]] as const)
        expect(worst(from(measure(room(1.3, [0.5, sound])), 0.8), hz), `${kind} ${nameOf(midi)}${octaveOf(midi)}`).toBeLessThan(1);
    }
  });

  it('follows a peg that turns, and settles as soon as it stops', () => {
    const hz = 110;
    const turning = string(hz, 1.2, { climb: 100, fade: 0 });
    const after = string(hz * 2 ** (120 / 1200), 1, { fade: 0 });
    const all = measure(room(2.7, [0.5, turning], [1.7, after]));
    from(all, 1, 1.6).forEach((r, i) => {
      const now = (0.5 + i / 100) * 100;
      const late = now - centsBetween(r!.quick, hz);
      expect(late).toBeGreaterThan(-3);
      expect(late).toBeLessThan(25);
    });
    expect(worst(from(all, 2.3), hz * 2 ** (120 / 1200))).toBeLessThan(0.3);
  });

  it('keeps to the same string when it is picked again', () => {
    for (const midi of [38, 40, 43, 45, 50, 55, 59, 64])
      for (const [up, level] of [[0, 0.05], [12, 0.03], [-25, 0.08]]) {
        const [one, two] = [hzOf(midi, A4), hzOf(midi, A4) * 2 ** (up / 1200)];
        const all = measure(room(2.5, [0.5, stopped(string(one, 1.2), 0.9)], [1.45, string(two, 1.05, { level, seed: 9 })]));
        // never another octave, not even for a moment
        for (const r of from(all, 0.8)) if (r) expect(Math.abs(centsBetween(r.steady, two)), `${nameOf(midi)} ${up}`).toBeLessThan(60);
        expect(worst(from(all, 2), two), `${nameOf(midi)} ${up}`).toBeLessThan(0.3);
      }
  });

  it('hears the octave right after the open string, as for checking the intonation', () => {
    for (const midi of [40, 45, 50, 55, 59, 64])
      for (const [level, stiff] of [[0.05, 4e-4], [0.02, 1e-4]]) {
        const octave = 2 * hzOf(midi, A4);
        const all = measure(room(2.6, [0.5, stopped(string(octave / 2, 1.2), 0.9)], [1.5, string(octave, 1.1, { level, stiff, seed: 9 })]));
        expect(worst(from(all, 2.1), octave), nameOf(midi)).toBeLessThan(1);
      }
  });

  it('hears a softer string that is picked as the last one is stopped', () => {
    const open = [40, 45, 50, 55, 59, 64];
    for (const first of open)
      for (const next of open.filter((midi) => midi !== first)) {
        const all = measure(room(2.4, [0.5, stopped(string(hzOf(first, A4), 1.2), 0.8)], [1.3, string(hzOf(next, A4), 1.1, { level: 0.025, seed: 9 })]));
        expect(worst(from(all, 1.9), hzOf(next, A4)), `${nameOf(first)} then ${nameOf(next)}`).toBeLessThan(1);
      }
  });

  it('hears a new string over one that still rings as loudly', () => {
    for (const [first, next] of [[40, 45], [45, 50], [50, 55], [55, 59], [59, 64], [64, 40], [40, 64], [40, 52], [45, 64], [50, 38]]) {
      const all = measure(room(2.2, [0.5, string(hzOf(first, A4), 1.7)], [1.2, string(hzOf(next, A4), 1, { seed: 9 })]));
      const goal = hzOf(next, A4);
      expect(worst(from(all, 1.7, 2.15), goal), `${nameOf(first)} then ${nameOf(next)}`).toBeLessThan(1);
    }
  });

  it('shows nothing in a still room, or for the hum of the mains', () => {
    const hum = (hz: number, level: number) => string(hz, 3, { partials: [1, 0.4, 0.3], stiff: 0, fade: 0, level });
    for (const [name, sound] of Object.entries({ hiss: hiss(3, 0.002), 'very quiet': hiss(3, 3e-5), hum50: room(3, [0, hum(50, 0.0008)]), hum60: room(3, [0, hum(60, 0.0008)]) }))
      expect(measure(sound).filter(Boolean).length, name).toBe(0);
  });
});

describe('notes', () => {
  it('knows the pitch of all six strings', () => {
    const standard = TUNINGS.find((t) => t.id === 'standard')!;
    expect(standard.strings.map(({ midi }) => Number(hzOf(midi, 440).toFixed(2)))).toEqual([82.41, 110, 146.83, 196, 246.94, 329.63]);
    expect(standard.strings.map(({ midi }) => `${nameOf(midi)}${octaveOf(midi)}`)).toEqual(['E2', 'A2', 'D3', 'G3', 'B3', 'E4']);
    expect(hzOf(69, 432)).toBe(432);
  });

  it('gets the other tunings by the steps that make them', () => {
    const steps = (id: string) => TUNINGS.find((t) => t.id === id)!.strings.map(({ midi }, i) => midi - TUNINGS[0].strings[i].midi);
    expect(Object.fromEntries(TUNINGS.map((t) => [t.id, steps(t.id)]))).toEqual({
      standard: [0, 0, 0, 0, 0, 0],
      'half-down': [-1, -1, -1, -1, -1, -1],
      'whole-down': [-2, -2, -2, -2, -2, -2],
      'drop-d': [-2, 0, 0, 0, 0, 0],
      'drop-c': [-4, -2, -2, -2, -2, -2],
      'double-drop-d': [-2, 0, 0, 0, 0, -2],
      dadgad: [-2, 0, 0, 0, -2, -2],
      'open-d': [-2, 0, 0, -1, -2, -2],
      'open-e': [0, 2, 2, 1, 0, 0],
      'open-g': [-2, -2, 0, 0, 0, -2],
      'open-c': [-4, -2, -2, 0, 1, 0],
    });
  });

  it('takes the nearest note, and stays with it a little past halfway', () => {
    expect(nearestNote(440, 440, null)).toBe(69);
    expect(nearestNote(440 * 2 ** (55 / 1200), 440, null)).toBe(70);
    expect(nearestNote(440 * 2 ** (55 / 1200), 440, 69)).toBe(69);
    expect(nearestNote(440 * 2 ** (65 / 1200), 440, 69)).toBe(70);
    expect(nearestNote(432, 432, null)).toBe(69);
    const dadgad = TUNINGS.find((t) => t.id === 'dadgad')!;
    expect(nearestString(hzOf(40, 440), 440, dadgad, null)).toBe(0);
    expect(nearestString(hzOf(59, 440), 440, dadgad, null)).toBe(4);
  });
});

describe('the strobe', () => {
  it('never flickers faster than three times a second', () => {
    for (let cents = 0; cents <= 60; cents += 0.05) for (const gear of GEARS) if (clarity(cents * gear) > 0) expect(cents * gear).toBeLessThan(3);
    expect(clarity(0)).toBe(1);
  });

  it('does not flicker between stripes and glow when the pitch wavers', () => {
    for (let hz = 0.5; hz <= 9; hz += 0.5)
      for (const depth of [2, 3, 5, 10, 20, 40])
        for (const gear of GEARS) {
          const recent = new Recent();
          const shown = Array.from({ length: 600 }, (_, i) => {
            const cents = depth * Math.sin((2 * Math.PI * hz * i) / 60);
            const clear = clarity(recent.add(i / 60, cents) * gear);
            if (clear > 0) expect(Math.abs(cents * gear)).toBeLessThan(3);
            return clear;
          });
          // each time that it turns from one into the other and back is a flash
          const turns = shown.filter((clear, i) => i && clear > 0.5 !== shown[i - 1] > 0.5).length;
          expect(turns / 2 / 10, `${hz} times a second, ${depth} cents, ring ${gear}`).toBeLessThan(2);
        }
  });

  it('always has a ring whose stripes can be followed', () => {
    for (let cents = 0; cents <= 50; cents += 0.5) expect(Math.max(...GEARS.map((g) => clarity(cents * g))), `${cents}`).toBeGreaterThan(0.5);
  });
});
