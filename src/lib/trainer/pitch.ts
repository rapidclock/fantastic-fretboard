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
}

export interface Heard {
  midi: number;
  /** Clear enough to call it a wrong note. */
  sure: boolean;
  /** No other string was still ringing when this one was picked. False too when the microphone had only just turned on. */
  alone: boolean;
}

/**
 * Follows the microphone and offers each steady note. When `onNote` returns
 * true the note counts as dealt with, and isn't offered again until it is
 * played again.
 */
export async function listen(context: AudioContext, onNote: (note: Heard) => boolean, onEnd: () => void): Promise<Listener> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  for (const track of stream.getTracks()) track.addEventListener('ended', onEnd); // not sent for our own stop()
  const analyser = context.createAnalyser();
  analyser.fftSize = 4096;
  let source: MediaStreamAudioSourceNode;
  try {
    source = context.createMediaStreamSource(stream);
    source.connect(analyser);
  } catch (e) {
    for (const track of stream.getTracks()) track.stop(); // or it stays on, and the page says that it can't be used
    throw e;
  }
  const buffer = new Float32Array(4096);
  let follower = new NoteFollower();
  const timer = setInterval(() => {
    if (isSounding()) {
      // or the page would answer its own question: what is left of its note after this only gets quieter, so it can't pass for a stroke
      follower = new NoteFollower();
      return;
    }
    analyser.getFloatTimeDomainData(buffer);
    const note = follower.hear(buffer, context.sampleRate);
    if (note && onNote(note)) follower.accept();
  }, 60);
  return {
    stop() {
      clearInterval(timer);
      source.disconnect();
      for (const track of stream.getTracks()) track.stop();
    },
  };
}

/** Looks after a pick stroke in which its note has to show up: two seconds. Later sounds come from something else. */
const LATEST = 33;
/** Looks in which a microphone that was just turned on may still be starting up: one second. */
const OPENING = 16;

export class NoteFollower {
  /** What the last few looks heard, newest first; 0 for no note. */
  private notes: number[] = [];
  private doubts: number[] = [];
  private levels: number[] = [];
  private looks = 0;
  /** Looks since the last pick stroke began. */
  private since = 99;
  /** A string was picked, and its note hasn't been dealt with. Without a stroke, a hum in the room could pass for a note. */
  private picked = false;
  private steady = 0;
  /** The note that was already sounding when the last stroke came. */
  private ringing = 0;
  private alone = false;

  hear(samples: Float32Array, sampleRate: number): Heard | null {
    // not full yet: what begins as the microphone opens is the room, not a string
    if (++this.looks <= OPENING && samples[0] === 0) return null;
    let level = 0;
    for (let i = samples.length >> 2; i < samples.length; i++) level += samples[i] * samples[i];
    // a stroke can fall between two looks, so compare with the quietest of the last three
    if (++this.since > 4 && level > 2.2 * Math.min(...this.levels)) {
      this.since = 0;
      this.picked = true;
      this.ringing = this.steady;
      this.alone = !this.steady && this.notes.length > 3; // just turned on, it can't know
    }
    this.levels = [level, ...this.levels].slice(0, 3);

    const { hz, doubt } = pitchOf(samples, sampleRate);
    const exact = hz ? 69 + 12 * Math.log2(hz / 440) : 0;
    const midi = Math.abs(exact - Math.round(exact)) < 0.42 ? Math.round(exact) : 0;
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
}
