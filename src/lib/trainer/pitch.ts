import { isSounding } from '../audio';

/** Lowest and highest pitch listened for, in Hz: a little past a guitar's low E and its high E at fret 12. */
const LOWEST = 72;
const HIGHEST = 720;
/** Anything quieter is silence. Laptops pick a guitar up softly, so this sits far below a normal note. */
const SILENCE = 0.0004;
/** How far from perfectly repeating a sound may be, from 0 to 1, to count as a note at all. */
const UNEVEN = 0.2;

/**
 * Hears which note a guitar is playing (the YIN method). Returns Hz, or 0 for
 * no clear note, and how far the sound is from repeating perfectly.
 */
export function pitchOf(samples: Float32Array, sampleRate: number): { hz: number; doubt: number } {
  const shortest = Math.floor(sampleRate / HIGHEST);
  const longest = Math.ceil(sampleRate / LOWEST);
  const window = samples.length - longest - 1;
  let energy = 0;
  for (const x of samples) energy += x * x;
  if (Math.sqrt(energy / samples.length) < SILENCE) return { hz: 0, doubt: 1 };

  const d = new Float32Array(longest + 2);
  d[0] = 1;
  let running = 0;
  for (let lag = 1; lag <= longest + 1; lag++) {
    let sum = 0;
    for (let i = 0; i < window; i += 2) {
      const x = samples[i] - samples[i + lag];
      sum += x * x;
    }
    running += sum;
    d[lag] = running ? (sum * lag) / running : 1;
  }
  let doubt = 1;
  for (let lag = shortest; lag <= longest; lag++) doubt = Math.min(doubt, d[lag]);
  if (doubt >= UNEVEN) return { hz: 0, doubt };
  // the shortest repeat that is about as good as the best: a small microphone loses the
  // bass of a low note, and then half its length repeats fairly well too
  for (let lag = shortest; lag <= longest; lag++)
    if (d[lag] <= doubt + 0.06) {
      while (lag < longest && d[lag + 1] < d[lag]) lag++;
      const a = d[lag - 1];
      const b = d[lag + 1];
      const curve = a + b - 2 * d[lag];
      return { hz: sampleRate / (lag + (curve ? (a - b) / (2 * curve) : 0)), doubt };
    }
  return { hz: 0, doubt };
}

export interface Listener {
  stop(): void;
  /** Another note may ring on from now on. Only for one that was started with a root. */
  over(root: number): void;
}

export interface Heard {
  midi: number;
  /** Clear enough to call it a wrong note. */
  sure: boolean;
  /** No other string was still ringing when this one was picked. False too when the microphone had only just turned on. */
  alone: boolean;
}

/** Samples in one look: a twelfth of a second. */
const LOOK = 4096;
/** Samples kept to look back on: a third of a second. */
const MEMORY = 4 * LOOK;
/** The most samples that a browser gives at once. */
const MOST = 32768;

/**
 * Follows the microphone and offers each steady note. When `onNote` returns
 * true the note counts as dealt with, and isn't offered again until it is
 * played again. With a `root`, notes are also heard while that one rings on.
 */
export async function listen(context: AudioContext, onNote: (note: Heard) => boolean, onEnd: () => void, root?: number): Promise<Listener> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  for (const track of stream.getTracks()) track.addEventListener('ended', onEnd); // not sent for our own stop()
  const size = root ? MEMORY : LOOK;
  // a look is meant for 44.1 or 48 kHz: of a sound with more samples, every second or fourth says as much about a guitar
  const every = Math.min(MOST / size, 2 ** Math.max(0, Math.round(Math.log2(context.sampleRate / 48000))));
  const analyser = context.createAnalyser();
  analyser.fftSize = size * every;
  let source: MediaStreamAudioSourceNode;
  try {
    source = context.createMediaStreamSource(stream);
    source.connect(analyser);
  } catch (e) {
    for (const track of stream.getTracks()) track.stop(); // or it stays on, and the page says that it can't be used
    throw e;
  }
  const all = new Float32Array(size * every);
  const buffer = new Float32Array(size);
  const start = (): NoteFollower | IntervalFollower => (root ? new IntervalFollower(root) : new NoteFollower());
  let follower = start();
  const timer = setInterval(() => {
    if (isSounding()) {
      // or the page would answer its own question: what is left of its note after this only gets quieter, so it can't pass for a stroke
      follower = start();
      return;
    }
    analyser.getFloatTimeDomainData(all);
    for (let i = 0; i < size; i++) buffer[i] = all[i * every];
    follower.follow(buffer, context.sampleRate / every, onNote);
  }, 60);
  return {
    stop() {
      clearInterval(timer);
      source.disconnect();
      for (const track of stream.getTracks()) track.stop();
    },
    over(next) {
      root = next;
      follower = start();
    },
  };
}

/** Looks after a pick stroke in which its note has to show up: two seconds. Later sounds come from something else. */
const LATEST = 33;
/** Looks after a pick stroke in which its note is usually clear: half a second. */
const SOON = 8;
/** Looks in which a microphone that was just turned on may still be starting up: one second. */
const OPENING = 16;

export class NoteFollower {
  /** What the last few looks heard, newest first; 0 for no note. */
  private notes: number[] = [];
  private doubts: number[] = [];
  private levels: number[] = [];
  private looks = 0;
  /** Looks since the last pick stroke began. */
  since = 99;
  /** A string was picked, and its note hasn't been dealt with. Without a stroke, a hum in the room could pass for a note. */
  picked = false;
  /** The note that sounds now, or 0. */
  steady = 0;
  /** The note that was already sounding when the last stroke came. */
  private ringing = 0;
  private alone = false;
  /** How high the last look was, in Hz, where it was very clear. */
  clear = 0;
  /** How much louder it is than it was a moment ago. */
  louder = 1;

  /** `pause` is how many looks belong to one stroke, before another can come. */
  constructor(private readonly pause = 4) {}

  /** `isNote` is false for what can't be one, however it sounds. */
  hear(samples: Float32Array, sampleRate: number, isNote = true): Heard | null {
    // not full yet: what begins as the microphone opens is the room, not a string
    if (++this.looks <= OPENING && samples[0] === 0) return null;
    let level = 0;
    for (let i = samples.length >> 2; i < samples.length; i++) level += samples[i] * samples[i];
    this.louder = level / Math.min(...this.levels);
    // a stroke can fall between two looks, so compare with the quietest of the last three
    if (++this.since > this.pause && isNote && this.louder > 2.2) {
      this.since = 0;
      this.picked = true;
      this.ringing = this.steady;
      this.alone = !this.steady && this.notes.length > 3; // just turned on, it can't know
    }
    this.levels = [level, ...this.levels].slice(0, 3);

    const { hz, doubt } = isNote ? pitchOf(samples, sampleRate) : { hz: 0, doubt: 1 };
    const exact = hz ? 69 + 12 * Math.log2(hz / 440) : 0;
    const midi = Math.abs(exact - Math.round(exact)) < 0.42 ? Math.round(exact) : 0;
    this.clear = midi && doubt < 0.05 ? hz : 0;
    this.notes = [midi, ...this.notes].slice(0, 5);
    this.doubts = [doubt, ...this.doubts].slice(0, 5);

    // three looks in four, because one of them often falls on the scrape of a pick
    const held = this.notes.slice(0, 4).filter((n) => n === midi).length;
    if (held > 2) this.steady = midi; // 0 again once the last note has died away
    if (!midi || held < 3 || !this.picked || this.since > LATEST) return null;
    // saying a wrong note aloud, or an older string still ringing, must not count as playing one
    const sure = midi !== this.ringing && this.notes.length > 4 && this.notes.every((n) => n === midi) && this.doubts.every((d) => d < 0.1);
    return { midi, sure, alone: this.alone };
  }

  /** The note was dealt with: nothing more until the next stroke. */
  accept(): void {
    this.picked = false;
  }

  /** One look of a microphone: offers what it heard, and lets go of it once it was dealt with. */
  follow(samples: Float32Array, sampleRate: number, onNote: (note: Heard) => boolean): void {
    const note = this.hear(samples, sampleRate);
    if (note && onNote(note)) this.accept();
  }
}

/** A sound without one of its notes: whatever repeats every `period` samples cancels out, and the rest stays. */
function without(sound: Float32Array, period: number): Float32Array {
  const whole = Math.floor(period);
  const part = period - whole;
  const rest = new Float32Array(LOOK);
  for (let i = 0, at = sound.length - LOOK; i < LOOK; i++, at++) rest[i] = sound[at] - sound[at - whole] * (1 - part) - sound[at - whole - 1] * part;
  return rest;
}
const powerOf = (sound: Float32Array): number => sound.reduce((sum, x) => sum + x * x, 0);

/** One overtone in the look that ends `ago` samples back: its size and where in its swing it is, as x and y. */
function overtone(sound: Float32Array, hz: number, sampleRate: number, ago: number): [number, number] {
  const turn = (2 * Math.PI * hz) / sampleRate;
  const from = sound.length - ago - LOOK;
  let x = 0;
  let y = 0;
  for (let i = 0; i < LOOK; i++) {
    const v = sound[from + i] * (1 - Math.cos((2 * Math.PI * i) / LOOK));
    x += v * Math.cos(turn * (from + i));
    y -= v * Math.sin(turn * (from + i));
  }
  return [x, y];
}
interface Change {
  /** How far an overtone is from ringing on as it did before. A string that nobody touches keeps its swing. */
  off: number;
  /** How large it was. */
  was: number;
}
function changeOf(hz: number, sound: Float32Array, sampleRate: number): Change {
  const [now, then, before] = [0, 2 * LOOK, 3 * LOOK].map((ago) => overtone(sound, hz, sampleRate, ago));
  const was = Math.hypot(...then);
  // from `then` to now is twice as long as from `before` to `then`
  const angle = 3 * Math.atan2(then[1], then[0]) - 2 * Math.atan2(before[1], before[0]);
  const left = was * Math.min(1, was / (Math.hypot(...before) || 1)) ** 2;
  return { off: Math.hypot(now[0] - left * Math.cos(angle), now[1] - left * Math.sin(angle)), was };
}
const sumOf = (list: number[]): number => list.reduce((sum, x) => sum + x, 0);
/** How much some overtones have changed, for what they were. */
const changed = (some: Change[]): number => sumOf(some.map(({ off }) => off)) / (sumOf(some.map(({ was }) => was)) || 1);
/** What part of them all the first one is. */
const partOfFirst = (sizes: number[]): number => sizes[0] / (sumOf(sizes) || 1);
const ODD = [1, 3, 5];
const EVEN = [2, 4, 6];

/**
 * Hears an interval whose root rings on under its other note. Together the two
 * can sound like one much lower note, so it also listens to what is left
 * without the root. Only the root's octaves are missing there, as all of their
 * sound is part of the root's. But whoever plays the next one up changes every
 * second overtone of the root, and leaves the others alone.
 */
export class IntervalFollower {
  private readonly all = new NoteFollower();
  private readonly rest = new NoteFollower(1);
  /** How high the root really sounds: few guitars are in perfect tune. */
  private hz: number;

  constructor(private readonly root: number) {
    this.hz = 440 * 2 ** ((root - 69) / 12);
  }

  /** What it may have heard, the best guess first. `sound` is as long as MEMORY. */
  hear(sound: Float32Array, sampleRate: number): Heard[] {
    const { all, rest, root } = this;
    const look = sound.subarray(-LOOK);
    const whole = all.hear(look, sampleRate);
    if (all.clear && all.steady === root && Math.abs(all.clear / this.hz - 1) < 0.03) this.hz = all.clear;
    const others = without(sound, sampleRate / this.hz);
    const share = Math.sqrt(powerOf(others) / (powerOf(look) || 1));
    const other = rest.hear(others, sampleRate, share > 0.15);

    const found: Heard[] = [];
    if (other) found.push(other);
    /** How far from the root the other note is, in half steps, where it is clear. */
    const away = rest.clear ? Math.round(12 * Math.log2(rest.clear / this.hz)) : null;
    const justPicked = rest.picked && (rest.since === 1 || rest.since === 2);
    if (justPicked && (away ?? 12) === 12 && this.hz * 2 < HIGHEST && share < 0.5 && all.louder > 1) {
      const [odd, even] = [ODD, EVEN].map((numbers) => numbers.map((n) => changeOf(n * this.hz, sound, sampleRate)));
      // a root that is played again changes all of them, and one that only rings on changes none
      const isPlayed = changed(even) > 0.3 && changed(odd) < 0.5 && changed(odd) < 0.15 * changed(even);
      // a note that is two octaves up changes the fourth, and hardly the second
      if (isPlayed && partOfFirst(even.map(({ off }) => off)) > 0.1) found.push({ midi: root + 12, sure: true, alone: false });
    }
    if (whole) {
      const above = whole.midi - root;
      // The root and the octaves above it are missing in the rest. A root that fades can turn into its own octave, so that one has to be new.
      const isOctave = above > 0 && above % 12 === 0;
      const isNew = all.since > 1 && all.since < SOON;
      // two strings that are picked together can sound like a note that nobody played
      const isAlone = whole.alone && (away ?? above) === above;
      if (isOctave ? isNew && (above > 12 || this.isOneOctaveUp(sound, sampleRate)) : isAlone || !above) found.push(whole);
    }
    return found;
  }

  /** Over a root that rings on, a note two octaves up can sound like its octave. But then the second overtone is small beside the fourth and the sixth. */
  private isOneOctaveUp(sound: Float32Array, sampleRate: number): boolean {
    const [odd, even] = [ODD, EVEN].map((numbers) => numbers.map((n) => Math.hypot(...overtone(sound, n * this.hz, sampleRate, 0))));
    const isOverRoot = sumOf(odd) > 0.05 * sumOf(even);
    return !isOverRoot || partOfFirst(even) > 0.3;
  }

  follow(sound: Float32Array, sampleRate: number, onNote: (note: Heard) => boolean): void {
    const note = this.hear(sound, sampleRate).find(onNote);
    if (!note) return;
    this.all.accept();
    if (note.midi !== this.root) this.rest.accept(); // after the root, the other note is still to come
  }
}
