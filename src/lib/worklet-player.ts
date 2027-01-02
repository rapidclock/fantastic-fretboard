/**
 * The page's side of something that plays from inside the sound's own thread,
 * such as the Metronome's clicks and the band of Jam Mode. It starts the
 * worklet, keeps the sound going through phone calls and while the page is
 * hidden, and knows what can be heard at this moment, so that the picture keeps
 * time with the sound and not with the page.
 */
import { keepAwake, wakeAudio, whenAudible } from './audio';

/** From the press to the first sound, in seconds: enough for the first sample not to be lost. */
export const WAIT = 0.06;
/** How long the sound may be away, for example during a phone call, before this counts as stopped. */
const AWAY = 1500;
/** How long the first start waits for the worklet before it gives up. */
const PATIENCE = 10_000;
export const wait = (time: number): Promise<void> => new Promise((done) => setTimeout(done, time));

export interface Worklet {
  url: string;
  /** What it is registered as. */
  name: string;
  outputs: AudioWorkletNodeOptions;
}

export abstract class WorkletPlayer<Order, News extends { run: number }> {
  playing = false;
  protected context: AudioContext | null = null;
  protected node: AudioWorkletNode | null = null;
  /** Counts every start and stop, so that whatever arrives late from an earlier one is left alone. */
  protected turn = 0;
  private loading: Promise<void> | null = null;
  /** Seconds between the page's clock and the sound's. */
  private apart: number | null = null;
  private away: ReturnType<typeof setTimeout> | undefined;
  private quiet: ReturnType<typeof setTimeout> | undefined;
  private lock: { release(): Promise<void> } | null = null;

  constructor(private readonly worklet: Worklet, /** It stopped by itself. True if nothing was ever heard. */ protected readonly ended: (silent: boolean) => void) {
    void fetch(worklet.url).catch(() => {}); // so that the first press finds it here
    document.addEventListener('visibilitychange', () => {
      if (document.hidden || !this.playing) return;
      void this.context?.resume().catch(() => {});
      void this.stayLit();
    });
  }

  /** What has to be there before the first start, besides the worklet. */
  protected fetchMore(_context: AudioContext): Promise<unknown> {
    return Promise.resolve();
  }
  /** The worklet is there: this leads its sound on to the speakers. */
  protected abstract build(context: AudioContext, node: AudioWorkletNode): void;
  /** Connects the sound, and takes it away again. */
  protected abstract join(on: boolean): void;
  /** Something has been heard since the last start. */
  protected abstract get begun(): boolean;
  /** What the worklet says about the run that is on. */
  protected abstract hear(news: News): void;

  /** Call from a click or key press. Once everything is there, `go` sends the first order. False if this browser can't, or without `more`. */
  protected async begin(go: () => void, more: Promise<boolean> = Promise.resolve(true)): Promise<boolean> {
    const turn = ++this.turn;
    this.playing = true;
    const ready = (await Promise.all([this.wake(), more])).every(Boolean);
    if (turn !== this.turn) return true; // stopped or started again in the meantime
    if (!ready) return (this.playing = false);
    keepAwake(true);
    this.plug();
    go();
    this.watch(this.context!); // it may not have been allowed to start
    void this.stayLit();
    return true;
  }
  /** `after` so many milliseconds nothing is heard any more. */
  protected end(order: Order, after: number): void {
    this.turn++;
    this.playing = false;
    clearTimeout(this.away);
    this.away = undefined;
    this.order(order);
    this.unplug(after);
    keepAwake(false);
    void this.lock?.release().catch(() => {});
    this.lock = null;
  }
  protected order(order: Order, give: Transferable[] = []): void {
    this.node?.port.postMessage(order, give);
  }

  /** The sample that is coming out of the speakers now. */
  protected get frame(): number {
    const { currentTime, outputLatency, baseLatency, sampleRate } = this.context!;
    const page = performance.now() / 1000;
    // the sound's clock moves in small jumps, so follow it smoothly
    const now = page - currentTime;
    this.apart = this.apart === null || Math.abs(now - this.apart) > 0.05 ? now : this.apart + (now - this.apart) * 0.1;
    return (page - this.apart - (outputLatency || baseLatency || 0)) * sampleRate;
  }

  /** Connects the sound only while there is any. Safari marks a tab as playing sound for as long as it is connected, even silent. */
  protected plug(): void {
    clearTimeout(this.quiet);
    this.join(true);
  }
  protected unplug(after: number): void {
    clearTimeout(this.quiet);
    this.quiet = setTimeout(() => this.join(false), after);
  }

  protected async wake(): Promise<boolean> {
    const context = wakeAudio();
    if (!context?.audioWorklet) return false;
    this.context = context;
    this.loading ??= this.install(context);
    try {
      await this.loading;
    } catch {
      this.loading = null; // try again at the next press
      return false;
    }
    await whenAudible();
    return true;
  }
  private async install(context: AudioContext): Promise<void> {
    const { url, name, outputs } = this.worklet;
    const late = wait(PATIENCE).then(() => Promise.reject(new Error('The worklet never came')));
    await Promise.all([this.fetchMore(context), Promise.race([context.audioWorklet.addModule(url), late])]);
    this.node = new AudioWorkletNode(context, name, { numberOfInputs: 0, ...outputs });
    this.node.port.onmessage = ({ data }: MessageEvent<News>) => {
      if (this.playing && data.run === this.turn) this.hear(data);
    };
    this.build(context, this.node);
    context.addEventListener('statechange', () => {
      // headphones pulled out, or the pause key. A phone call says "interrupted" instead, and the sound goes on after it
      if (this.playing && this.begun && context.state === 'suspended') this.ended(false);
      else this.watch(context);
    });
  }
  /** A phone call or another app can take the sound away. */
  private watch(context: AudioContext): void {
    clearTimeout(this.away);
    if (context.state === 'running' || !this.playing) return;
    void context.resume().catch(() => {});
    this.away = setTimeout(() => this.playing && context.state !== 'running' && this.ended(!this.begun), AWAY);
  }
  /** Keeps a phone's screen on while it plays, where the browser can. */
  private async stayLit(): Promise<void> {
    const { turn } = this;
    try {
      const lock = await navigator.wakeLock?.request('screen');
      if (turn !== this.turn) return void (await lock?.release());
      void this.lock?.release().catch(() => {});
      this.lock = lock;
    } catch {} // it plays without
  }
}
