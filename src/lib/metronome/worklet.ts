/** Plays the clicks from inside the sound's own thread. The page only sends it what to play. */
import { Sequencer, type Place, type Program } from './sequencer';

export type Order =
  | { do: 'sounds'; sounds: readonly Float32Array[] }
  | { do: 'start'; run: number; program: Program; bpm: number; wait: number }
  | { do: 'change'; program: Program }
  | { do: 'tempo'; bpm: number }
  /** One click by itself, to hear a sound. */
  | { do: 'try'; lane: number }
  | { do: 'stop' };
/** What is told about a run, which has the number that it was started with. */
export type News = { run: number } & ({ place: Place } | { end: true });

/* what the sound's thread has and a page doesn't */
declare const sampleRate: number;
declare const currentFrame: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, made: new () => AudioWorkletProcessor): void;

interface Voice {
  lane: number;
  sound: Float32Array;
  at: number;
  /** Counts down to silence once another click has taken over, or everything stops. */
  left: number;
}
const FADE = Math.round(sampleRate * 0.003);

/** Lets loud moments, such as three drums at once, bend instead of break. */
const bend = (x: number): number => {
  const over = Math.abs(x) - 0.7;
  return over <= 0 ? x : Math.sign(x) * (0.7 + 0.3 * Math.tanh(over / 0.3));
};

registerProcessor(
  'metronome',
  class extends AudioWorkletProcessor {
    private orders: Order[] = [];
    private sounds: readonly Float32Array[] = [];
    private voices: Voice[] = [];
    private run = 0;
    private readonly sequencer = new Sequencer(sampleRate, {
      hit: (offset, lanes) => {
        for (let lane = 0; lane < this.sounds.length; lane++) if (lanes & (1 << lane)) this.strike(lane, offset);
      },
      place: (place) => this.port.postMessage({ run: this.run, place } satisfies News),
      end: () => this.port.postMessage({ run: this.run, end: true } satisfies News),
    });

    constructor() {
      super();
      this.port.onmessage = ({ data }: MessageEvent<Order>) => this.orders.push(data);
    }

    private strike(lane: number, offset: number): void {
      for (const voice of this.voices) if (voice.lane === lane) voice.left = Math.min(voice.left, FADE + offset);
      this.voices.push({ lane, sound: this.sounds[lane], at: -offset, left: Infinity });
    }

    private obey(order: Order): void {
      if (order.do === 'sounds') this.sounds = order.sounds;
      else if (order.do === 'start') {
        this.run = order.run;
        this.sequencer.start(order.program, order.bpm, currentFrame + Math.round(order.wait * sampleRate));
      } else if (order.do === 'change') this.sequencer.change(order.program, currentFrame);
      else if (order.do === 'tempo') this.sequencer.tempo(order.bpm, currentFrame);
      else if (order.do === 'try') this.strike(order.lane, 0);
      else {
        this.sequencer.stop();
        for (const voice of this.voices) voice.left = Math.min(voice.left, FADE);
      }
    }

    process(_: Float32Array[][], [output]: Float32Array[][]): boolean {
      const out = output[0];
      for (const order of this.orders.splice(0)) this.obey(order);
      this.sequencer.run(currentFrame, out.length);
      for (const voice of this.voices) {
        const { sound } = voice;
        for (let i = Math.max(0, -voice.at); i < out.length; i++) {
          const from = voice.at + i;
          const left = voice.left - i;
          if (from >= sound.length || left <= 0) break;
          out[i] += left < FADE ? (sound[from] * left) / FADE : sound[from];
        }
        voice.at += out.length;
        voice.left -= out.length;
      }
      this.voices = this.voices.filter((voice) => voice.at < voice.sound.length && voice.left > 0);
      for (let i = 0; i < out.length; i++) out[i] = bend(out[i]);
      for (const more of output.slice(1)) more.set(out);
      return true;
    }
  },
);
