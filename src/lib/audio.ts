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
/** The last thing before the speakers, and how loud it lets everything out. */
let exit: GainNode | null = null;
let level = 1;
const safari = typeof navigator !== 'undefined' && /^Apple/.test(navigator.vendor ?? '');
const files = new Map<string, Promise<ArrayBuffer | null>>();
const clips = new Map<string, Promise<AudioBuffer | null>>();
const ready = new Map<string, AudioBuffer>();
interface Ringing {
  gain: GainNode;
  source: AudioBufferSourceNode;
  /** When it starts, by the sound's own clock. */
  from: number;
}
/** What each string is sounding, so that a new note on it stops the old one. */
const sounding = new Map<number, Ringing>();
/** The latest press on each string: a clip that arrives after a newer one stays silent. */
const latest = new Map<number, number>();
let presses = 0;
/** When the last note will have died away, by the sound's own clock. */
let quietFrom = -1;
/**
 * The limiter starts out shut. By this time of the sound's own clock it is open.
 * A note before that would begin at a quarter of its loudness, and a chord would
 * begin almost without its low strings.
 */
const OPEN_AT = 0.06;
/** How long a generated note rings before it fades, and a recorded one that has to be short. */
const SHORT = 1.1;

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
      limiter.release.value = 0.01; // opens quickly this once, and from then on lets go slowly
      limiter.release.setValueAtTime(0.25, OPEN_AT - 0.01);
      exit = context.createGain();
      exit.gain.value = level;
      master.connect(limiter).connect(exit);
      // Firefox doesn't run the limiter in silence, so it would stay shut: a hum a hundred thousand times softer than a note opens it
      const hum = context.createConstantSource();
      hum.offset.value = 1e-5;
      hum.connect(master);
      hum.start();
      hum.stop(OPEN_AT);
      exit.connect(context.destination);
      if (safari)
        document.addEventListener('visibilitychange', () => {
          if (document.hidden) rest();
          else run();
        });
    }
    run();
  } catch {
    context = null;
  }
  return context;
}

/** Lets something else than notes be heard, past the limiter. Only after wakeAudio(). */
export function joinSound(node: AudioNode): void {
  if (exit) node.connect(exit);
}
/** Lets something be heard together with the notes, through the same limiter. Only after wakeAudio(). */
export function joinNotes(node: AudioNode): void {
  if (master) node.connect(master);
}
/** How loud a page is. The limiter makes what goes through it louder by about 3 dB, which is too much for a whole band. */
export function setLevel(loudness: number): void {
  level = loudness;
  if (exit) exit.gain.value = loudness;
}
/** For sound that goes on by itself: until this is called with false, nothing sleeps, not even while the page is hidden. */
export function keepAwake(on: boolean): void {
  awake = on;
  rest();
}
let awake = false;
/** Resolves once the sound's clock runs, or after 0.4 seconds. */
export async function whenAudible(): Promise<void> {
  await starting;
}

const after = <T>(ms: number, value: T) => new Promise<T>((done) => setTimeout(done, ms, value));
/** The context on its way to running. Its clock stands still until then, so notes would crowd together. */
let starting: Promise<void> | null = null;
/** Told to sleep. The context still says "running" for a moment after that. */
let asleep = false;
function run(): void {
  rest();
  if (!context || (context.state === 'running' && !asleep)) return;
  asleep = false;
  const mine = Promise.race([context.resume().catch(() => {}), after(400, undefined)]).then(() => {
    if (starting === mine) starting = null;
  });
  starting = mine;
}

/*
 * Safari can lose the sound of a tab. Everything here still says "running", but
 * nothing reaches the speakers until the page is opened in another tab: reloading
 * doesn't help, and a page can't tell (WebKit bugs 276687 and 335814). So in Safari
 * the context sleeps while the page is hidden, which kept the sound for the person
 * who reported the first of the two.
 *
 * An audio element that plays a MediaStream is said to help too. Never use one for
 * notes: whenever a little too much or too little sound is waiting, Safari plays it
 * 5 percent faster or slower to catch up, which is almost a fret, for up to a second
 * or more (AudioSampleDataConverter in WebKit). A chord then starts as another one
 * and jumps to the right one.
 */
let resting: ReturnType<typeof setTimeout> | undefined;
/** Puts the sound of a hidden page to sleep after its last note. */
function rest(): void {
  clearTimeout(resting);
  if (!safari || awake || !document.hidden) return;
  resting = setTimeout(() => {
    // its clock stands still while it isn't running, so a note would never be over
    if (context?.state === 'running' && isSounding()) return rest();
    asleep = true;
    void context?.suspend().catch(() => {});
  }, 500);
}

/** The recordings end at fret 12. Higher notes are that clip, played faster by as many semitones. */
const LAST_CLIP = 12;
const key = (string: number, fret: number) => `${string}-${Math.min(fret, LAST_CLIP)}`;
const speed = (fret: number) => 2 ** (Math.max(0, fret - LAST_CLIP) / 12);

function file(k: string, priority?: RequestPriority): Promise<ArrayBuffer | null> {
  let p = files.get(k);
  if (!p) {
    p = fetch(`${base}/audio/notes/${k}.mp3`, { priority })
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .catch(() => null)
      .then((bytes) => {
        if (!bytes) files.delete(k); // try again next time
        return bytes;
      });
    files.set(k, p);
  }
  return p;
}

function clip(string: number, fret: number): Promise<AudioBuffer | null> {
  const k = key(string, fret);
  let p = clips.get(k);
  if (!p) {
    p = (async () => {
      try {
        const bytes = await file(k);
        if (!bytes) throw new Error('not loaded');
        // decoding works in an offline context, before any press has allowed sound
        const decoder = context ?? new OfflineAudioContext(1, 1, 44100);
        const buffer = await decoder.decodeAudioData(bytes.slice(0));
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

/** The recording of a spot, for something that plays it by itself. Null if it can't be loaded. */
export const recordingAt = (string: number, fret: number): Promise<AudioBuffer | null> => clip(string, fret);
/** Fetch a clip early, for example when the pointer reaches its dot. Resolves to whether there is one. */
export const preload = async (string: number, fret: number): Promise<boolean> => !!(await clip(string, fret));

/** Fetches every clip (2 MB in all), so that later notes answer at once. Notes ask for it once they play. A page can ask sooner. */
let fetchedAll = false;
export async function preloadAll(): Promise<void> {
  const link = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (fetchedAll || link?.saveData) return;
  fetchedAll = true;
  for (let f = 0; f <= LAST_CLIP; f++) {
    await Promise.all(clips.values()); // what someone chose goes first
    await Promise.all([0, 1, 2, 3, 4, 5].map((s) => file(key(s, f), 'low')));
  }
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

interface How {
  shape?: 'crunch';
  /** Fade after this many seconds. */
  release?: number;
  /** Play the clip this many times faster. */
  rate?: number;
  /** Start this many seconds from now. */
  wait?: number;
}
/** Lets a note die away quickly from a moment on. One that would only start then is never heard. */
function damp({ gain, source, from }: Ringing, at: number): void {
  if (from >= at) return source.stop();
  gain.gain.cancelScheduledValues(at);
  gain.gain.setTargetAtTime(0, at, 0.02);
  source.stop(at + 0.15);
}
function start(string: number, buffer: AudioBuffer, level: number, { shape, release, rate = 1, wait = 0 }: How = {}): void {
  if (!context || !master) return;
  const now = Math.max(context.currentTime, OPEN_AT) + wait;
  const old = sounding.get(string);
  if (old) damp(old, now);
  const source = context.createBufferSource();
  const gain = context.createGain();
  source.buffer = buffer;
  source.playbackRate.value = rate;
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
  const entry = { gain, source, from: now };
  sounding.set(string, entry);
  source.onended = () => {
    if (sounding.get(string) === entry) sounding.delete(string);
    gain.disconnect();
  };
  source.start(now);
  run(); // the clip may have taken so long to load that a hidden page fell asleep
  const lasts = buffer.duration / rate;
  quietFrom = Math.max(quietFrom, now + (release ? Math.min(lasts, release + 0.6) : lasts));
}

/**
 * True while a microphone could still hear the page's own guitar. The speakers
 * are a little behind, Bluetooth ones by about a fifth of a second, and not
 * every browser says by how much.
 */
export function isSounding(): boolean {
  return !!context && context.currentTime < quietFrom + Math.max(context.outputLatency || 0, 0.2);
}

/** Stops every note, and any that is still loading. */
export function silence(): void {
  presses++;
  for (const string of latest.keys()) latest.set(string, presses);
  const now = context?.currentTime ?? 0;
  for (const note of sounding.values()) damp(note, now);
  quietFrom = Math.min(quietFrom, now + 0.15);
}

function generate(string: number, fret: number, voice: 'clean' | 'crunch', wait = 0, level = 1): void {
  if (!context) return;
  const samples = pluckedString(frequencyOf(midiAt(string, fret)), context.sampleRate);
  const buffer = context.createBuffer(1, samples.length, context.sampleRate);
  buffer.copyToChannel(samples, 0);
  if (voice === 'crunch') start(string, buffer, 0.16, { shape: 'crunch', release: SHORT, wait });
  else start(string, buffer, 0.45 * level, { release: SHORT, wait });
}

/**
 * Play one spot. Resolves to the voice that sounded, for tests. Silent until
 * wakeAudio() has been called from a click or key press, because browsers would
 * hold the note back and let it out at the next click. A short note fades after
 * about a second instead of ringing out.
 */
export async function play(string: number, fret: number, voice: Voice = 'acoustic', short = false): Promise<Voice> {
  const mine = ++presses;
  latest.set(string, mine);
  if (voice === 'off' || !context) return 'off';
  run(); // a round goes on by itself, also in a hidden page
  if (starting) {
    await starting;
    if (latest.get(string) !== mine) return 'off';
  }
  if (voice !== 'acoustic') {
    generate(string, fret, voice);
    return voice;
  }
  const have = ready.get(key(string, fret));
  if (have) {
    start(string, have, 1, { release: short ? SHORT : undefined, rate: speed(fret) });
    void preloadAll();
    return 'acoustic';
  }
  // a slow connection must not leave a press silent
  const got = await Promise.race([clip(string, fret), after(700, null)]);
  void preloadAll();
  if (latest.get(string) !== mine) return 'off';
  if (got) {
    start(string, got, 1, { release: short ? SHORT : undefined, rate: speed(fret) });
    return 'acoustic';
  }
  generate(string, fret, 'clean');
  return 'clean';
}

/**
 * Plays several strings as one chord, lowest first, `gap` seconds apart. Other
 * strings stop ringing. A note with a `level` under 1 is softer than usual, and
 * louder above. Resolves once the notes are on their way.
 */
export async function strum(spots: readonly { string: number; fret: number; level?: number }[], gap = 0.032): Promise<void> {
  if (!context) return;
  run();
  silence();
  const mine = ++presses;
  for (const { string } of spots) latest.set(string, mine);
  const late = after(900, null);
  // all of them first, so that a slow one doesn't break up the chord
  const got = await Promise.all(spots.map(({ string, fret }) => Promise.race([clip(string, fret), late])));
  if (starting) await starting;
  // never some of each: generated strings stop sooner, and the chord would change while it rings
  const recorded = got.every((buffer) => buffer !== null);
  spots.forEach(({ string, fret, level = 1 }, i) => {
    if (latest.get(string) !== mine) return;
    if (recorded) start(string, got[i]!, 0.7 * level, { rate: speed(fret), wait: i * gap });
    else generate(string, fret, 'clean', i * gap, level);
  });
  void preloadAll();
}
