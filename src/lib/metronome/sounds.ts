/**
 * What the clicks sound like. The woodblock and the claves are recordings. The
 * rest is worked out here, so that every click starts on its first sample.
 */

export type ClickSound = 'wood' | 'click' | 'beep' | 'clave' | 'cowbell';
export const CLICK_SOUNDS: Record<ClickSound, string> = { wood: 'Woodblock', click: 'Click', beep: 'Beep', clave: 'Claves', cowbell: 'Cowbell' };
/** What can be on a string of a groove. */
export type Drum = 'kick' | 'snare' | 'rim' | 'hat' | 'open' | 'foot' | 'ride' | 'claves' | 'bell' | 'beat';
export const DRUMS: Record<Drum, string> = {
  kick: 'Kick',
  snare: 'Snare',
  rim: 'Rim click',
  hat: 'Hi-hat',
  open: 'Open hi-hat',
  foot: 'Hi-hat foot',
  ride: 'Ride',
  claves: 'Claves',
  bell: 'Bell',
  beat: 'Beat',
};

/** Seconds that each clip in clicks.wav takes up, and their order there: see scripts/build-clicks.py. */
const SLOT = 0.2;
const CLIPS = ['wood-high', 'wood-middle', 'wood-low', 'clave-high', 'clave-middle', 'clave-low'];
export type Clips = Map<string, Float32Array>;
export function cutClips(all: Float32Array, rate: number): Clips {
  const size = Math.round(SLOT * rate);
  return new Map(CLIPS.map((name, i) => [name, all.subarray(i * size, (i + 1) * size)]));
}

type Wave = (t: number, i: number) => number;
const make = (rate: number, seconds: number, wave: Wave): Float32Array => Float32Array.from({ length: Math.round(rate * seconds) }, (_, i) => wave(i / rate, i));
const sine = (f: number, t: number) => Math.sin(2 * Math.PI * f * t);
const fall = (t: number, by: number) => Math.exp(-t / by);
/** Always the same noise. */
function hiss(seed = 9301): () => number {
  return () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
}
/** Lets through only what is higher, or lower, than f. Twice around makes it steeper. */
function pass(x: Float32Array, rate: number, f: number, high: boolean): Float32Array {
  const k = Math.exp((-2 * Math.PI * f) / rate);
  for (let turn = 0; turn < 2; turn++) {
    let low = 0;
    for (let i = 0; i < x.length; i++) {
      low = (1 - k) * x[i] + k * low;
      x[i] = high ? x[i] - low : low;
    }
  }
  return x;
}
/** Metal: six square waves that don't fit together. */
const METAL = [205.3, 304.4, 369.6, 522.7, 540, 800];
const metal = (t: number, tune = 1) => METAL.reduce((sum, f) => sum + Math.sign(sine(f * tune, t)), 0) / 6;

const tick = (rate: number, f: number) => {
  const noise = hiss();
  return make(rate, 0.04, (t) => sine(f, t) * fall(t, 0.007) + 0.3 * noise() * fall(t, 0.0008));
};
const beep = (rate: number, f: number) => make(rate, 0.055, (t) => sine(f, t) * Math.min(1, t / 0.0015, (0.055 - t) / 0.012));
const bell = (rate: number, tune: number) =>
  pass(make(rate, 0.32, (t) => (Math.sign(sine(540 * tune, t)) + Math.sign(sine(800 * tune, t))) * (0.6 * fall(t, 0.012) + 0.4 * fall(t, 0.075))), rate, 420, true);

const drawn: Record<Exclude<Drum, 'claves' | 'beat'>, (rate: number) => Float32Array> = {
  // a skin that drops in pitch from 190 to 52 Hz as it lets go
  kick: (rate) => make(rate, 0.4, (t) => Math.tanh(1.7 * Math.sin(2 * Math.PI * (52 * t + 138 * 0.026 * (1 - fall(t, 0.026))))) * fall(t, 0.11) + 0.35 * sine(1900, t) * fall(t, 0.0016)),
  snare: (rate) => {
    const noise = hiss();
    const wires = pass(make(rate, 0.26, (t) => noise() * fall(t, 0.055)), rate, 1500, true);
    return make(rate, 0.26, (t, i) => 0.62 * wires[i] + 0.5 * sine(188, t) * fall(t, 0.045) + 0.28 * sine(332, t) * fall(t, 0.03));
  },
  rim: (rate) => {
    const noise = hiss();
    return make(rate, 0.09, (t) => 0.55 * sine(465, t) * fall(t, 0.012) + 0.6 * sine(1690, t) * fall(t, 0.009) + 0.3 * sine(2740, t) * fall(t, 0.005) + 0.25 * noise() * fall(t, 0.0012));
  },
  hat: (rate) => hihat(rate, 0.09, 0.02),
  open: (rate) => hihat(rate, 0.36, 0.13),
  foot: (rate) => pass(hihat(rate, 0.08, 0.016), rate, 6000, false),
  ride: (rate) => {
    const wash = pass(make(rate, 0.9, (t) => metal(t, 1.71) * (0.5 * fall(t, 0.03) + 0.5 * fall(t, 0.3))), rate, 5200, true);
    return make(rate, 0.9, (t, i) => wash[i] + 0.16 * sine(3150, t) * fall(t, 0.05) + 0.1 * sine(4730, t) * fall(t, 0.035));
  },
  bell: (rate) => bell(rate, 1.25),
};
function hihat(rate: number, seconds: number, by: number): Float32Array {
  const noise = hiss();
  return pass(pass(make(rate, seconds, (t) => (0.7 * metal(t, 1.63) + 0.5 * noise()) * fall(t, by)), rate, 5500, true), rate, 9000, false);
}

/** As high as the given peak, with its last few milliseconds faded so that it ends without a tick. */
function level(x: Float32Array, peak: number, rate: number): Float32Array {
  const most = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  const fade = Math.min(x.length, Math.round(rate * 0.004));
  return x.map((v, i) => ((v * peak) / most) * Math.min(1, (x.length - i) / fade));
}

/** Loud, medium and soft. */
export function clickSounds(sound: ClickSound, rate: number, clips: Clips): Float32Array[] {
  const clip = (name: string) => clips.get(name) ?? tick(rate, name.endsWith('high') ? 2600 : 1700);
  const three = {
    wood: () => [clip('wood-high'), clip('wood-middle'), clip('wood-low')],
    click: () => [tick(rate, 2600), tick(rate, 1700), tick(rate, 1700)],
    beep: () => [beep(rate, 1760), beep(rate, 880), beep(rate, 880)],
    clave: () => [clip('clave-high'), clip('clave-middle'), clip('clave-low')],
    cowbell: () => [bell(rate, 1.25), bell(rate, 1), bell(rate, 1)],
  }[sound]();
  return three.map((x, i) => level(x, PEAKS[sound][i], rate));
}
/** Chosen by measuring: loud is about 6 dB over medium and 12 over soft, and as loud in one sound as in another (A-weighted, over 50 ms). */
const PEAKS: Record<ClickSound, [number, number, number]> = {
  wood: [0.95, 0.62, 0.18],
  click: [0.95, 0.52, 0.23],
  beep: [0.26, 0.155, 0.07],
  clave: [0.75, 0.72, 0.225],
  cowbell: [0.95, 0.65, 0.29],
};
const DRUM_PEAKS: Record<Drum, number> = { kick: 0.6, snare: 0.55, rim: 0.45, hat: 0.22, open: 0.17, foot: 0.3, ride: 0.16, claves: 0.6, bell: 0.45, beat: 0.15 };

export function drumSounds(drums: readonly Drum[], rate: number, clips: Clips): Float32Array[] {
  return drums.map((drum) => {
    const x = drum === 'claves' ? (clips.get('clave-high') ?? tick(rate, 2600)) : drum === 'beat' ? (clips.get('wood-low') ?? tick(rate, 1700)) : drawn[drum](rate);
    return level(x, DRUM_PEAKS[drum], rate);
  });
}
