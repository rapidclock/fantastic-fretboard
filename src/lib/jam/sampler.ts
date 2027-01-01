/**
 * The band's instruments: plays the recordings that the notes ask for, and lets
 * them end as they would on a real one. It runs in the sound's own thread.
 */
import { BASSES, DRUM, HITS, INSTRUMENTS, LEVELS, RECORDED, SHORT } from './instruments';
import { seeded, type Lane, type Note } from './parts';
import type { Style } from './styles';

export interface Clip {
  /** One channel, or two. */
  data: readonly Float32Array[];
  /** Samples a second. */
  rate: number;
  /** Where the note begins, in seconds: some browsers leave the silence that MP3 puts in front. */
  from: number;
}
/** Each of them has an output of its own, so that the page can mix them. */
export const OUTPUTS = ['drums', 'bass', 'guitar', 'count'] as const;
export type Output = (typeof OUTPUTS)[number];
/** Channels of each output. */
export const CHANNELS: Record<Output, number> = { drums: 2, bass: 1, guitar: 1, count: 2 };

/** How long a note takes to die away: to a third of its loudness, in seconds. */
const FADE = { bass: 0.045, guitar: 0.05, short: 0.03, hush: 0.03, string: 0.015, plucked: 0.012 };
/** After so many of these it is gone. */
const GONE = 8;

interface Voice {
  /** What it is played on. The next note on the same string ends it. */
  on: string;
  out: number;
  clip: Clip;
  /** Where it is in the recording, and how many of its samples go into one of the sound's. */
  at: number;
  speed: number;
  gain: number;
  /** From this sample on it dies away, each sample so much softer than the one before, and at `end` it is gone. */
  until: number;
  fade: number;
  end: number;
}
/** Something that happens at a sample: what is heard on these ends, and perhaps something begins. */
interface Due {
  at: number;
  stop: readonly string[];
  fade: number;
  voice?: Voice;
}

/** What is between two samples, on a curve through the two before and after. */
function between(a: Float32Array, i: number, part: number): number {
  const b = a[i];
  if (!part) return b;
  const before = i ? a[i - 1] : 0;
  const c = i + 1 < a.length ? a[i + 1] : 0;
  const after = i + 2 < a.length ? a[i + 2] : 0;
  const bend = before - b * 2.5 + c * 2 - after * 0.5;
  const twist = (after - before) * 0.5 + (b - c) * 1.5;
  return ((twist * part + bend) * part + (c - before) * 0.5) * part + b;
}

const GUITAR = ['guitar 0', 'guitar 1', 'guitar 2', 'guitar 3', 'guitar 4', 'guitar 5'];

export class Sampler {
  private readonly clips = new Map<string, Clip>();
  private voices: Voice[] = [];
  /** In the order in which they come. */
  private due: Due[] = [];
  private readonly lastTake = new Map<string, number>();
  private readonly chance = seeded(41);

  constructor(/** Samples a second. */ private readonly rate: number) {}

  add(name: string, clip: Clip): void {
    this.clips.set(name, clip);
  }
  /** One note of the band. `beat` is the length of a beat in samples. */
  note(n: Note, style: Style, at: number, beat: number): void {
    // nobody plays like a machine
    const loose = (this.chance() - 0.5) * (n.who === 'drums' ? 0.005 : 0.008);
    const when = Math.round(at + ((n.late ?? 0) + loose) * this.rate);
    const vel = n.vel * (0.94 + this.chance() * 0.12);
    const level = LEVELS[style][n.who];
    const has = (what: 'upright' | 'nylon') => INSTRUMENTS[style].includes(what);
    if (n.who === 'drums') this.hit(n.lane!, vel, level, when);
    else if (n.who === 'bass') this.bass(n.midi!, has('upright') ? 'upright' : 'electric', level * (0.35 + 0.65 * vel), when, when + n.len! * beat);
    else this.pluck(n, has('nylon'), vel, level * (0.25 + 0.75 * vel), when, at + n.len! * beat, SHORT.includes(style) ? FADE.short : FADE.guitar);
  }
  /** Drum sticks before the music, played on the rim. They are heard even with the drums off. */
  count(at: number, weight: 'bar' | 'beat' | 'inside'): void {
    this.begin(`drums rim-${weight === 'inside' ? 0 : 1}-${weight === 'bar' ? 0 : 1}`, 'count', { at: Math.round(at), gain: { bar: 2.6, beat: 2, inside: 1.5 }[weight] });
  }
  /** Bass and guitar stop. */
  rest(at: number): void {
    this.plan({ at: Math.round(at), stop: ['bass', ...GUITAR], fade: FADE.hush });
  }
  /** Everything stops, and nothing that was on its way comes any more. */
  hush(now: number): void {
    this.due = [];
    for (const voice of this.voices) this.end(voice, now, FADE.hush);
  }

  private hit(lane: Lane, vel: number, level: number, at: number): void {
    const { layers, takes } = HITS[lane];
    const layer = Math.min(layers - 1, Math.floor(vel * layers * 1.02));
    // within a layer a softer hit is only a little softer: the recording of the next layer does the rest
    const inside = (vel * layers) % 1;
    // the foot closes the hi-hat
    const stop = lane === 'hat' || lane === 'foot' ? ['open'] : [];
    this.begin(`drums ${lane}-${layer}-${this.take(lane + layer, takes[layer])}`, 'drums', { on: lane, at, gain: level * DRUM[lane] * (0.82 + 0.24 * inside), stop, fade: FADE.plucked });
  }
  private bass(midi: number, which: keyof typeof BASSES, gain: number, at: number, until: number): void {
    const [low, high] = BASSES[which];
    const from = Math.min(high, Math.max(low, midi));
    this.begin(`${which} ${from}`, 'bass', { on: 'bass', at, gain, pitch: midi - from, until, dies: FADE.bass, stop: ['bass'], fade: FADE.plucked });
  }
  private pluck({ string, fret, midi }: Note, nylon: boolean, vel: number, gain: number, at: number, until: number, dies: number): void {
    const on = GUITAR[string!];
    const how = { on, at, gain, until, dies, stop: [on], fade: FADE.string };
    // the recordings of the nylon strings end at fret 12
    if (nylon) return this.begin(`nylon ${string}-${Math.min(fret!, 12)}`, 'guitar', { ...how, pitch: Math.max(0, fret! - 12) });
    const from = RECORDED.reduce((a, b) => (Math.abs(b - midi!) < Math.abs(a - midi!) ? b : a));
    const soft = vel < 0.62 && from !== 67;
    this.begin(`guitar ${from}-${soft ? 's' : this.take(`${from}`, 2)}`, 'guitar', { ...how, pitch: midi! - from });
  }
  /** Another recording than the last time. */
  private take(of: string, count: number): number {
    const last = this.lastTake.get(of) ?? -1;
    const next = count > 1 ? (last + 1 + Math.floor(this.chance() * (count - 1))) % count : 0;
    this.lastTake.set(of, next);
    return next;
  }

  /** `pitch` is in half steps above the recording, `dies` how long it takes after `until`. Without its recording a note stays silent. */
  private begin(name: string, out: Output, { on = '', at, gain, pitch = 0, until = Infinity, dies = 1, stop = [], fade = 1 }: { on?: string; at: number; gain: number; pitch?: number; until?: number; dies?: number; stop?: readonly string[]; fade?: number }): void {
    const clip = this.clips.get(name);
    if (!clip) return;
    this.plan({
      at, stop, fade,
      voice: { on, out: OUTPUTS.indexOf(out), clip, at: Math.round(clip.from * clip.rate), speed: (2 ** (pitch / 12) * clip.rate) / this.rate, gain, until, fade: this.each(dies), end: until + GONE * dies * this.rate },
    });
  }
  private plan(one: Due): void {
    let i = this.due.length;
    while (i && this.due[i - 1].at > one.at) i--;
    this.due.splice(i, 0, one);
  }
  /** What is left after one sample of something that dies away like this. */
  private each(seconds: number): number {
    return Math.exp(-1 / (seconds * this.rate));
  }
  private end(voice: Voice, at: number, seconds: number): void {
    Object.assign(voice, { until: at, fade: this.each(seconds), end: at + GONE * seconds * this.rate });
  }

  /** Adds everything that is heard from sample `now` on, for as long as the outputs are. */
  mix(outputs: readonly (readonly Float32Array[])[], now: number): void {
    const all = outputs[0][0].length;
    for (let from = 0; from < all; ) {
      while (this.due.length && this.due[0].at <= now + from) this.happen(this.due.shift()!, now + from);
      const to = Math.min(all, this.due.length ? this.due[0].at - now : all);
      for (const voice of this.voices) this.render(voice, outputs[voice.out], from, to, now);
      from = to;
    }
    this.voices = this.voices.filter((voice) => voice.end > now + all && voice.at < voice.clip.data[0].length);
  }
  private happen({ stop, fade, voice }: Due, at: number): void {
    for (const old of this.voices) if (stop.includes(old.on)) this.end(old, at, fade);
    if (voice) this.voices.push(voice);
  }
  private render(voice: Voice, output: readonly Float32Array[], from: number, to: number, now: number): void {
    const { clip: { data }, speed, until, fade } = voice;
    const [left, right] = output;
    const [a, b = a] = data;
    for (let i = from; i < to && voice.at < a.length; i++) {
      if (now + i >= until) voice.gain *= fade;
      const whole = Math.floor(voice.at);
      const part = voice.at - whole;
      left[i] += voice.gain * between(a, whole, part);
      if (right) right[i] += voice.gain * between(b, whole, part);
      voice.at += speed;
    }
  }
}
