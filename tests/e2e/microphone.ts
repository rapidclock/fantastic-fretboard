/** A guitar in front of a pretend microphone. */
import { expect, type Page } from '@playwright/test';

export interface Pretend {
  tracks: MediaStreamTrack[];
  /** How often the page has asked for it. */
  asked: number;
  /** Answers the browser's question. */
  decide: () => void;
  /** A note, and maybe another one that rings on under it. */
  sound: (hz: number, under?: number) => void;
  lasted: () => number;
  /** For each note the page played, whether a microphone was on. */
  played: boolean[];
  /** How loud the page's speakers are, from 0 to 1. */
  loudness: () => number;
}
/** Puts one in place before the page opens: it is silent until pick(), hears the page's own speakers, and waits to be allowed. */
export const pretendMicrophone = (page: Page, answer: 'allow' | 'refuse' | 'busy'): Promise<unknown> =>
  page.addInitScript((answer) => {
    const w = window as unknown as Pretend;
    let busy = answer === 'busy'; // only the first time
    w.tracks = [];
    w.asked = 0;
    w.played = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...a: Parameters<typeof start>) {
      w.played.push(w.tracks.some((t) => t.readyState === 'live'));
      return start.apply(this, a);
    };
    // what the page plays reaches the microphone too, a fifth of a second late, as from a Bluetooth speaker
    let room: MediaStreamAudioDestinationNode;
    const connect = AudioNode.prototype.connect as (this: AudioNode, to: AudioNode) => AudioNode;
    AudioNode.prototype.connect = function (this: AudioNode, to: AudioNode) {
      if (to instanceof AudioDestinationNode) {
        const { context } = this;
        const late = context.createDelay();
        const meter = context.createAnalyser();
        const wave = new Float32Array((meter.fftSize = 4096));
        late.delayTime.value = 0.2;
        room = (context as AudioContext).createMediaStreamDestination();
        connect.call(this, late);
        connect.call(late, room);
        connect.call(this, meter);
        w.loudness = () => {
          meter.getFloatTimeDomainData(wave);
          return wave.reduce((most, x) => Math.max(most, Math.abs(x)), 0);
        };
      }
      return connect.call(this, to);
    } as typeof AudioNode.prototype.connect;
    navigator.mediaDevices.getUserMedia = () =>
      new Promise((yes, no) => {
        w.asked++;
        w.decide = () => {
          if (answer === 'refuse') return no(new DOMException('no', 'NotAllowedError'));
          if (busy) return (busy = false), no(new DOMException('in use', 'NotReadableError'));
          const context = new AudioContext();
          const out = context.createMediaStreamDestination();
          const string = (quiet: number) => {
            const tone = context.createOscillator();
            const volume = context.createGain();
            tone.type = 'sawtooth';
            volume.gain.value = quiet;
            connect.call(tone, volume);
            connect.call(volume, out);
            tone.start();
            return (hz: number) => {
              tone.frequency.value = hz || 440;
              volume.gain.value = hz ? 0.02 : quiet;
            };
          };
          const [one, other] = [string(1e-5), string(0)]; // a real microphone is never quite silent
          connect.call(context.createMediaStreamSource(room.stream), out);
          w.sound = (hz, under = 0) => {
            one(hz);
            other(under);
            const since = context.currentTime;
            w.lasted = () => context.currentTime - since;
          };
          w.tracks.push(...out.stream.getTracks());
          yes(out.stream);
        };
      });
  }, answer);
export const pretend = <T,>(page: Page, fn: (w: Pretend) => T) => page.evaluate(`(${fn})(window)`) as Promise<T>;
export const live = (page: Page) => pretend(page, (w) => w.tracks.map((t) => t.readyState));
export const decide = (page: Page) => pretend(page, (w) => w.decide());
/** Picks a string after a moment of silence. The page's clock stands still, but its sound doesn't. */
export const pick = async (page: Page, hz: number) => {
  for (const now of [0, hz]) {
    await page.evaluate((hz) => (window as unknown as Pretend).sound(hz), now);
    // by the sound's own clock, because a busy machine falls behind
    await expect.poll(() => pretend(page, (w) => w.lasted())).toBeGreaterThan(0.25);
    // one look at a time, each at a sound that has gone on since
    for (let i = 0; i < 7; i++) {
      await page.clock.runFor(60);
      await page.waitForTimeout(15);
    }
  }
};
export const loudness = (page: Page) => pretend(page, (w) => w.loudness());
