/** Plays the band from inside the sound's own thread. The page only sends it what to play. */
import { Clock, type Beat, type Plan } from './clock';
import { Sampler, type Clip } from './sampler';

export type Order =
  | { do: 'clips'; clips: readonly (readonly [name: string, clip: Clip])[] }
  /** Counts in and begins with this bar. The numbers are those of the last change of the bars and of the last wish. */
  | { do: 'start'; run: number; plan: Plan; bar: number; wait: number; moves: number; wishes: number }
  /** From the next beat on. `to` says where each bar is now, if they have other numbers. With `again` that bar begins on that beat. */
  | { do: 'change'; plan: Plan; moves: number; to?: readonly number[]; again?: number }
  /** From the next bar on. With null nothing new comes in. */
  | { do: 'follow'; plan: Plan | null; moves: number }
  | { do: 'jump'; bar: number | null; wishes: number }
  | { do: 'stop' };
/** A beat that is about to be heard, and the number that its run was started with. */
export interface News {
  run: number;
  beat: Beat;
}

/* what the sound's thread has and a page doesn't */
declare const sampleRate: number;
declare const currentFrame: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, made: new () => AudioWorkletProcessor): void;

/** A beat is worked out a little before it is due, because some of its notes may come a few thousandths of a second early. */
const AHEAD = Math.round(sampleRate * 0.005);

registerProcessor(
  'jam',
  class extends AudioWorkletProcessor {
    private readonly orders: Order[] = [];
    private run = 0;
    private readonly sampler = new Sampler(sampleRate);
    private readonly clock = new Clock(sampleRate, {
      note: (note, style, at, beat) => this.sampler.note(note, style, at, beat),
      rest: (at) => this.sampler.rest(at),
      count: (at, weight) => this.sampler.count(at, weight),
      beat: (beat) => this.port.postMessage({ run: this.run, beat } satisfies News),
    });

    constructor() {
      super();
      this.port.onmessage = ({ data }: MessageEvent<Order>) => this.orders.push(data);
    }

    private obey(order: Order): void {
      if (order.do === 'clips') for (const [name, clip] of order.clips) this.sampler.add(name, clip);
      else if (order.do === 'start') {
        this.run = order.run;
        this.sampler.hush(currentFrame);
        this.clock.start(order.plan, order.bar, currentFrame + Math.round(order.wait * sampleRate), order.moves, order.wishes);
      } else if (order.do === 'change') this.clock.change(order.plan, order.moves, order.to, order.again);
      else if (order.do === 'follow') this.clock.follow(order.plan, order.moves);
      else if (order.do === 'jump') this.clock.jump(order.bar, order.wishes);
      else {
        this.clock.stop();
        this.sampler.hush(currentFrame);
      }
    }

    process(_: Float32Array[][], outputs: Float32Array[][]): boolean {
      for (const order of this.orders.splice(0)) this.obey(order);
      this.clock.run(currentFrame + outputs[0][0].length + AHEAD);
      this.sampler.mix(outputs, currentFrame);
      return true;
    }
  },
);
