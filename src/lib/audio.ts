/**
 * Plays notes. "acoustic" is a recorded guitar, one clip for every spot on the
 * neck. "clean" and "crunch" are a generated electric string, which also stands
 * in when a recording can't be loaded.
 */
import { frequencyOf, midiAt } from './theory';

export type Voice = 'acoustic' | 'clean' | 'crunch' | 'off';

const base = import.meta.env.BASE_URL.replace(/\/$/, '');
let context: AudioContext | null = null;
let master: GainNode | null = null;
const clips = new Map<string, Promise<AudioBuffer | null>>();
const ready = new Map<string, AudioBuffer>();
/** What each string is sounding, so that a new note on it stops the old one. */
const sounding = new Map<number, { gain: GainNode; source: AudioBufferSourceNode }>();
let request = 0;

/** Call from a click or key press: browsers only allow sound to start there. */
export function wakeAudio(): AudioContext | null {
  try {
    if (!context) {
      const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
      if (session) session.type = 'playback'; // lets an iPhone play with its mute switch on
      context = new AudioContext();
      master = context.createGain();
      const limiter = context.createDynamicsCompressor();
      limiter.threshold.value = -6;
      limiter.ratio.value = 12;
      limiter.attack.value = 0.002;
      master.connect(limiter).connect(context.destination);
    }
    if (context.state !== 'running') void context.resume().catch(() => {});
  } catch {
    context = null;
  }
  return context;
}

const key = (string: number, fret: number) => `${string}-${fret}`;

function clip(string: number, fret: number): Promise<AudioBuffer | null> {
  const k = key(string, fret);
  let p = clips.get(k);
  if (!p) {
    p = (async () => {
      try {
        const res = await fetch(`${base}/audio/notes/${k}.mp3`);
        if (!res.ok) throw new Error(String(res.status));
        const bytes = await res.arrayBuffer();
        // decoding works in an offline context, before any press has allowed sound
        const decoder = context ?? new OfflineAudioContext(1, 1, 44100);
        const buffer = await decoder.decodeAudioData(bytes);
        ready.set(k, buffer);
        return buffer;
      } catch {
        clips.delete(k); // try again next time
        return null;
      }
    })();
    clips.set(k, p);
  }
  return p;
}

/** Fetch a clip early, for example when the pointer reaches its dot. */
export function preload(string: number, fret: number): void {
  void clip(string, fret);
}

/**
 * One plucked string by the Karplus-Strong method. A plain delay line can only
 * hold a whole number of samples, which leaves high notes several cents out, so
 * an all-pass filter supplies the missing fraction.
 */
export function pluckedString(frequency: number, sampleRate: number, seconds = 1.6): Float32Array<ArrayBuffer> {
  const period = sampleRate / frequency;
  let whole = Math.floor(period - 0.5);
  let fraction = period - 0.5 - whole;
  if (fraction < 0.1) {
    whole--;
    fraction++;
  }
  const c = (1 - fraction) / (1 + fraction);
  const out = new Float32Array(Math.round(sampleRate * seconds));
  // fixed noise, so the same note always sounds the same
  let seed = 9301;
  let mean = 0;
  for (let i = 0; i < whole; i++) {
    seed = (seed * 16807) % 2147483647;
    out[i] = (seed / 2147483647) * 2 - 1;
    mean += out[i] / whole;
  }
  for (let i = 0; i < whole; i++) out[i] -= mean;
  let lastIn = 0;
  let lastOut = 0;
  for (let i = whole; i < out.length; i++) {
    const averaged = 0.4985 * (out[i - whole] + (i > whole ? out[i - whole - 1] : 0));
    lastOut = c * averaged + lastIn - c * lastOut;
    lastIn = averaged;
    out[i] = lastOut;
  }
  return out;
}

function start(string: number, buffer: AudioBuffer, level: number, shape?: 'crunch', release?: number): void {
  if (!context || !master) return;
  const now = context.currentTime;
  const old = sounding.get(string);
  if (old) {
    old.gain.gain.cancelScheduledValues(now);
    old.gain.gain.setTargetAtTime(0, now, 0.02);
    old.source.stop(now + 0.15);
  }
  const source = context.createBufferSource();
  const gain = context.createGain();
  source.buffer = buffer;
  gain.gain.value = level;
  if (shape === 'crunch') {
    const drive = context.createWaveShaper();
    const tone = context.createBiquadFilter();
    drive.curve = new Float32Array(1025).map((_, i) => Math.tanh((i / 512 - 1) * 14));
    tone.type = 'lowpass';
    tone.frequency.value = 3200;
    source.connect(drive).connect(tone).connect(gain);
  } else source.connect(gain);
  gain.connect(master);
  if (release) gain.gain.setTargetAtTime(0, now + release, 0.12);
  const entry = { gain, source };
  sounding.set(string, entry);
  source.onended = () => {
    if (sounding.get(string) === entry) sounding.delete(string);
    gain.disconnect();
  };
  source.start(now);
}

function generate(string: number, fret: number, voice: 'clean' | 'crunch'): void {
  if (!context) return;
  const samples = pluckedString(frequencyOf(midiAt(string, fret)), context.sampleRate);
  const buffer = context.createBuffer(1, samples.length, context.sampleRate);
  buffer.copyToChannel(samples, 0);
  if (voice === 'crunch') start(string, buffer, 0.16, 'crunch', 1.1);
  else start(string, buffer, 0.45, undefined, 1.1);
}

/** Play one spot. Resolves to the voice that sounded, for tests. */
export async function play(string: number, fret: number, voice: Voice = 'acoustic'): Promise<Voice> {
  const mine = ++request;
  if (voice === 'off' || !wakeAudio()) return 'off';
  if (voice !== 'acoustic') {
    generate(string, fret, voice);
    return voice;
  }
  const have = ready.get(key(string, fret));
  if (have) {
    start(string, have, 1);
    return 'acoustic';
  }
  // a slow connection must not leave a press silent
  const late = new Promise<'late'>((done) => setTimeout(() => done('late'), 700));
  const got = await Promise.race([clip(string, fret), late]);
  if (mine !== request) return 'off'; // something else was pressed meanwhile
  if (got && got !== 'late') {
    start(string, got, 1);
    return 'acoustic';
  }
  generate(string, fret, 'clean');
  return 'clean';
}
