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
/** The last thing before the speakers. */
let exit: GainNode | null = null;
const safari = typeof navigator !== 'undefined' && /^Apple/.test(navigator.vendor ?? '');
const files = new Map<string, Promise<ArrayBuffer | null>>();
const clips = new Map<string, Promise<AudioBuffer | null>>();
const ready = new Map<string, AudioBuffer>();
/** What each string is sounding, so that a new note on it stops the old one. */
const sounding = new Map<number, { gain: GainNode; source: AudioBufferSourceNode }>();
/** The latest press on each string: a clip that arrives after a newer one stays silent. */
const latest = new Map<number, number>();
let presses = 0;
/** When the last note will have died away, by the sound's own clock. */
let quietFrom = -1;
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
      exit = context.createGain();
      master.connect(limiter).connect(exit);
      if (!safari || !throughElement(context, exit)) exit.connect(context.destination);
    }
    if (context.state !== 'running') void context.resume().catch(() => {});
    unmute();
  } catch {
    context = null;
  }
  return context;
}

/** Lets something else than notes be heard, past the limiter. Only after wakeAudio(). */
export function joinSound(node: AudioNode): void {
  if (exit) node.connect(exit);
}
/**
 * For sound that goes on by itself: until this is called with null, nothing
 * sleeps, not even while the page is hidden. `cut` is called if the browser
 * stops the sound, as it may when headphones are pulled out.
 */
export function keepAwake(cut: (() => void) | null): void {
  awake = cut;
  if (speaker) rest();
}
let awake: (() => void) | null = null;
/** Resolves once the way to the speakers is open. */
export const whenAudible = async (): Promise<void> => (await opening) ?? undefined;

/*
 * Safari can lose the sound of a tab. Everything here still says "running", but
 * nothing reaches the speakers until the page is opened in another tab: reloading
 * doesn't help, and a page can't tell (WebKit bugs 276687 and 335814). Two things
 * against it, in Safari only: the notes leave through an audio element instead of
 * straight from the context, and the context is put to sleep while the page is
 * hidden, which kept the sound for the person who reported the first of the two.
 */
let speaker: HTMLAudioElement | null = null;
/** Connects the notes straight to the speakers, or no longer. */
let straight = (_on: boolean) => {};
/** The audio element on its way to playing: the start of a note would be lost before it does. */
let opening: Promise<void> | null = null;
let resting: ReturnType<typeof setTimeout> | undefined;

function throughElement(of: AudioContext, from: AudioNode): boolean {
  try {
    const out = of.createMediaStreamDestination();
    speaker = new Audio();
    speaker.srcObject = out.stream;
    from.connect(out);
  } catch {
    speaker = null;
    return false;
  }
  let on = false;
  straight = (next) => {
    if (next === on) return;
    on = next;
    if (on) from.connect(of.destination);
    else from.disconnect(of.destination);
  };
  speaker.addEventListener('pause', () => {
    // a hidden page plays on, straight to the speakers if the element isn't allowed to
    if (awake && document.hidden) unmute();
    else awake?.();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void of.resume().catch(() => {});
    rest();
  });
  return true;
}
/** Starts the audio element, if there is one and it stands still, and wakes the context if the hidden page put it to sleep. */
function unmute(): void {
  if (!speaker) return;
  rest();
  if (context && context.state !== 'running') void context.resume().catch(() => {});
  if (!speaker.paused || opening) return;
  const playing = speaker.play().then(
    () => straight(false),
    // not allowed to play this time: straight to the speakers is better than nothing
    (e: DOMException) => e.name !== 'AbortError' && straight(true),
  );
  const late = new Promise<void>((done) => setTimeout(done, 400));
  opening = Promise.race([playing, late]).then(() => {
    opening = null;
  });
}
/** Stops it after half a minute without a note, or Safari would mark the tab as playing sound for as long as it is open. A hidden page goes quiet with its last note. */
function rest(): void {
  clearTimeout(resting);
  if (awake) return;
  resting = setTimeout(
    () => {
      // its clock stands still while it isn't running, so a note would never be over
      if (context?.state === 'running' && isSounding()) return rest();
      speaker?.pause();
      if (document.hidden) void context?.suspend().catch(() => {});
    },
    document.hidden ? 500 : 30_000,
  );
}

/** The recordings end at fret 12. Higher notes are that clip, played faster by as many semitones. */
const LAST_CLIP = 12;
const key = (string: number, fret: number) => `${string}-${Math.min(fret, LAST_CLIP)}`;
const speed = (fret: number) => 2 ** (Math.max(0, fret - LAST_CLIP) / 12);

function file(k: string): Promise<ArrayBuffer | null> {
  let p = files.get(k);
  if (!p) {
    p = fetch(`${base}/audio/notes/${k}.mp3`)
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

/** Fetch a clip early, for example when the pointer reaches its dot. Resolves to whether there is one. */
export const preload = async (string: number, fret: number): Promise<boolean> => !!(await clip(string, fret));

/** After the first press, fetch the rest (2 MB in all) so that later ones answer at once. */
let fetchedAll = false;
export async function preloadAll(): Promise<void> {
  const link = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (fetchedAll || link?.saveData) return;
  fetchedAll = true;
  for (let f = 0; f <= 12; f++) await Promise.all([0, 1, 2, 3, 4, 5].map((s) => file(key(s, f))));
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
function start(string: number, buffer: AudioBuffer, level: number, { shape, release, rate = 1, wait = 0 }: How = {}): void {
  if (!context || !master) return;
  const now = context.currentTime + wait;
  const old = sounding.get(string);
  if (old) {
    old.gain.gain.cancelScheduledValues(now);
    old.gain.gain.setTargetAtTime(0, now, 0.02);
    old.source.stop(now + 0.15);
  }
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
  const entry = { gain, source };
  sounding.set(string, entry);
  source.onended = () => {
    if (sounding.get(string) === entry) sounding.delete(string);
    gain.disconnect();
  };
  source.start(now);
  unmute(); // the clip may have taken so long to load that a hidden page fell asleep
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
  for (const { gain, source } of sounding.values()) {
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(0, now, 0.02);
    source.stop(now + 0.15);
  }
  quietFrom = Math.min(quietFrom, now + 0.15);
}

function generate(string: number, fret: number, voice: 'clean' | 'crunch', wait = 0): void {
  if (!context) return;
  const samples = pluckedString(frequencyOf(midiAt(string, fret)), context.sampleRate);
  const buffer = context.createBuffer(1, samples.length, context.sampleRate);
  buffer.copyToChannel(samples, 0);
  if (voice === 'crunch') start(string, buffer, 0.16, { shape: 'crunch', release: SHORT, wait });
  else start(string, buffer, 0.45, { release: SHORT, wait });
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
  if (voice === 'off' || !context) {
    if (!isSounding()) speaker?.pause(); // the press has started it for nothing
    return 'off';
  }
  unmute(); // a round goes on by itself, long after the last press
  if (opening) {
    await opening;
    if (latest.get(string) !== mine) return 'off';
  }
  if (voice !== 'acoustic') {
    generate(string, fret, voice);
    return voice;
  }
  const have = ready.get(key(string, fret));
  if (have) {
    start(string, have, 1, { release: short ? SHORT : undefined, rate: speed(fret) });
    return 'acoustic';
  }
  // a slow connection must not leave a press silent
  const late = new Promise<'late'>((done) => setTimeout(() => done('late'), 700));
  const got = await Promise.race([clip(string, fret), late]);
  if (latest.get(string) !== mine) return 'off';
  if (got && got !== 'late') {
    start(string, got, 1, { release: short ? SHORT : undefined, rate: speed(fret) });
    return 'acoustic';
  }
  generate(string, fret, 'clean');
  return 'clean';
}

/**
 * Plays several strings as one chord, lowest first, `gap` seconds apart. Other
 * strings stop ringing. Resolves once the notes are on their way.
 */
export async function strum(spots: readonly { string: number; fret: number }[], gap = 0.032): Promise<void> {
  if (!context) return;
  unmute();
  silence();
  const mine = ++presses;
  for (const { string } of spots) latest.set(string, mine);
  const late = new Promise<null>((done) => setTimeout(done, 900, null));
  // all of them first, so that a slow one doesn't break up the chord
  const got = await Promise.all(spots.map(({ string, fret }) => Promise.race([clip(string, fret), late])));
  if (opening) await opening;
  spots.forEach(({ string, fret }, i) => {
    if (latest.get(string) !== mine) return;
    const buffer = got[i];
    if (buffer) start(string, buffer, 0.7, { rate: speed(fret), wait: i * gap });
    else generate(string, fret, 'clean', i * gap);
  });
}
