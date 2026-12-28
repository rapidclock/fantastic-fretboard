/** Hears which note a guitar is playing (the YIN method). Returns Hz, or 0 for no clear note. */
export function pitchOf(samples: Float32Array, sampleRate: number): number {
  const window = Math.floor(samples.length / 2);
  const shortest = Math.floor(sampleRate / 720);
  const longest = Math.min(window - 1, Math.ceil(sampleRate / 72));
  let energy = 0;
  for (let i = 0; i < window; i++) energy += samples[i] * samples[i];
  if (Math.sqrt(energy / window) < 0.006) return 0;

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
  for (let lag = shortest; lag <= longest; lag++)
    if (d[lag] < 0.15) {
      while (lag < longest && d[lag + 1] < d[lag]) lag++;
      const a = d[lag - 1];
      const b = d[lag + 1];
      const curve = a + b - 2 * d[lag];
      return sampleRate / (lag + (curve ? (a - b) / (2 * curve) : 0));
    }
  return 0;
}

export interface Listener {
  stop(): void;
}

/**
 * Follows the microphone and offers each steady note as a MIDI number. When
 * `onNote` returns true the note counts as dealt with, and isn't offered again
 * until it is played again.
 */
export async function listen(context: AudioContext, onNote: (midi: number) => boolean, onEnd: () => void): Promise<Listener> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  for (const track of stream.getTracks()) track.addEventListener('ended', onEnd); // not sent for our own stop()
  const analyser = context.createAnalyser();
  analyser.fftSize = 4096;
  const source = context.createMediaStreamSource(stream);
  source.connect(analyser);
  const buffer = new Float32Array(4096);
  const follower = new NoteFollower();
  const timer = setInterval(() => {
    analyser.getFloatTimeDomainData(buffer);
    const note = follower.hear(buffer, context.sampleRate);
    if (note != null && onNote(note)) follower.accept(note);
  }, 60);
  return {
    stop() {
      clearInterval(timer);
      source.disconnect();
      for (const track of stream.getTracks()) track.stop();
    },
  };
}

export class NoteFollower {
  private steady = 0;
  private note = 0;
  private reported = 0;
  private level = 0;
  private quiet = 0;

  hear(samples: Float32Array, sampleRate: number): number | null {
    let energy = 0;
    for (const x of samples) energy += x * x;
    if (energy > this.level * 2.2) this.reported = 0; // a fresh pick stroke, not the last note still ringing
    this.level = energy;
    const hz = pitchOf(samples, sampleRate);
    if (!hz) {
      this.steady = 0;
      if (++this.quiet > 2) this.reported = 0;
      return null;
    }
    this.quiet = 0;
    const exact = 69 + 12 * Math.log2(hz / 440);
    const nearest = Math.round(exact);
    this.steady = nearest === this.note && Math.abs(exact - nearest) < 0.42 ? this.steady + 1 : 0;
    this.note = nearest;
    if (this.steady < 2 || nearest === this.reported) return null;
    return nearest;
  }

  accept(midi: number): void {
    this.reported = midi;
  }
}
