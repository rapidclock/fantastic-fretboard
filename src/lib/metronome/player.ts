/**
 * The page's side of the clicks: starts the worklet, passes on what to play, and
 * knows what can be heard at this moment, so that the picture keeps time with
 * the sound and not with the page.
 */
import { joinSound, keepAwake, wakeAudio, whenAudible } from '../audio';
import { to } from '../url';
import type { Place, Program } from './sequencer';
import { cutClips, type Clips } from './sounds';
import type { News, Order } from './worklet';
import workletUrl from './worklet.ts?worker&url';

/** From the press to the first click, in seconds: enough for the first sample not to be lost. */
const WAIT = 0.06;
/** How long the sound may be away, for example during a phone call, before the metronome counts as stopped. */
const AWAY = 1500;
/** How long the first start waits for the recorded clicks before it goes on with made ones, and for the part that plays them before it gives up. */
const PATIENCE = { clips: 1500, worklet: 10_000 };
const wait = (time: number): Promise<void> => new Promise((done) => setTimeout(done, time));

export interface Heard {
  place: Place;
  /** From 0 up to 1. */
  phase: number;
  /** Seconds since the first click. */
  passed: number;
  /** Seconds at this tempo, if it climbs. */
  held: number;
}

export class Player {
  playing = false;
  private context: AudioContext | null = null;
  private node: AudioWorkletNode | null = null;
  private volume: GainNode | null = null;
  private loading: Promise<void> | null = null;
  private clips: Clips = new Map();
  private readonly file: Promise<ArrayBuffer | null>;
  private places: Place[] = [];
  /** The sample of the first click. */
  private first = 0;
  /** Seconds between the page's clock and the sound's. */
  private apart: number | null = null;
  private away: ReturnType<typeof setTimeout> | undefined;
  private quiet: ReturnType<typeof setTimeout> | undefined;
  private lock: { release(): Promise<void> } | null = null;
  /** Counts every start and stop, so that whatever arrives late from an earlier one is left alone. */
  private turn = 0;

  constructor(private loudness: number, private readonly sounds: (rate: number, clips: Clips) => Float32Array[], /** It stopped by itself. True if nothing was ever heard. */ private readonly ended: (silent: boolean) => void) {
    this.file = fetch(to('/audio/clicks.wav')).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
    void fetch(workletUrl).catch(() => {}); // so that the first press finds it here
    document.addEventListener('visibilitychange', () => {
      if (document.hidden || !this.playing) return;
      void this.context?.resume().catch(() => {});
      void this.stayLit();
    });
  }

  /** Call from a click or key press. False if this browser can't. */
  async start(program: () => [Program, bpm: number]): Promise<boolean> {
    const turn = ++this.turn;
    this.playing = true;
    const ready = await this.wake();
    if (turn !== this.turn) return true; // stopped or started again in the meantime
    if (!ready) return (this.playing = false);
    keepAwake(true);
    this.plug();
    this.places = [];
    const [now, bpm] = program(); // it may have changed while the sound was loading
    this.order({ do: 'start', run: turn, program: now, bpm, wait: WAIT });
    this.watch(this.context!); // it may not have been allowed to start
    void this.stayLit();
    return true;
  }
  stop(): void {
    this.turn++;
    this.playing = false;
    clearTimeout(this.away);
    this.away = undefined;
    this.order({ do: 'stop' });
    this.unplug(100);
    keepAwake(false);
    void this.lock?.release().catch(() => {});
    this.lock = null;
  }
  change(program: Program): void {
    if (this.playing) this.order({ do: 'change', program });
  }
  tempo(bpm: number): void {
    if (this.playing) this.order({ do: 'tempo', bpm });
  }
  /** After choosing another sound. */
  refresh(): void {
    if (this.context) this.order({ do: 'sounds', sounds: this.sounds(this.context.sampleRate, this.clips) });
  }
  /** One click by itself. Call from a click or key press. */
  async try(lane: number): Promise<void> {
    if (!(await this.wake())) return;
    // later, it would sound together with something else
    if (this.context!.state !== 'running' || this.playing) return;
    this.plug();
    this.order({ do: 'try', lane });
    this.unplug(3000);
  }
  setVolume(loudness: number): void {
    this.loudness = loudness;
    if (this.context) this.volume?.gain.setTargetAtTime(loudness, this.context.currentTime, 0.015);
  }

  /** What is coming out of the speakers now. */
  heard(): Heard | null {
    if (!this.playing || !this.context || !this.places.length) return null;
    const { currentTime, outputLatency, baseLatency, sampleRate } = this.context;
    const page = performance.now() / 1000;
    // the sound's clock moves in small jumps, so follow it smoothly
    const now = page - currentTime;
    this.apart = this.apart === null || Math.abs(now - this.apart) > 0.05 ? now : this.apart + (now - this.apart) * 0.1;
    const frame = (page - this.apart - (outputLatency || baseLatency || 0)) * sampleRate;
    while (this.places[1] && this.places[1].frame <= frame) this.places.shift();
    const place = this.places[0];
    if (frame < place.frame) return null;
    return { place, phase: Math.min(0.9999, place.phase + (frame - place.frame) / place.length), passed: (frame - this.first) / sampleRate, held: (frame - (place.climb?.since ?? frame)) / sampleRate };
  }

  /** Connects the clicks only while there are any. Safari marks a tab as playing sound for as long as they are connected, even silent. */
  private plug(): void {
    clearTimeout(this.quiet);
    this.node?.connect(this.volume!);
  }
  private unplug(after: number): void {
    clearTimeout(this.quiet);
    this.quiet = setTimeout(() => this.node?.disconnect(), after);
  }
  private order(order: Order): void {
    this.node?.port.postMessage(order);
  }

  private async wake(): Promise<boolean> {
    const context = wakeAudio();
    if (!context?.audioWorklet) return false;
    this.context = context;
    this.loading ??= this.load(context);
    try {
      await this.loading;
    } catch {
      this.loading = null; // try again at the next press
      return false;
    }
    await whenAudible();
    return true;
  }
  private async load(context: AudioContext): Promise<void> {
    const clips = this.file.then(async (bytes) => {
      const all = bytes && (await context.decodeAudioData(bytes).catch(() => null));
      if (!all) return;
      this.clips = cutClips(all.getChannelData(0), context.sampleRate);
      this.refresh(); // if they come late
    });
    const late = wait(PATIENCE.worklet).then(() => Promise.reject(new Error('The worklet never came')));
    await Promise.all([Promise.race([clips, wait(PATIENCE.clips)]), Promise.race([context.audioWorklet.addModule(workletUrl), late])]);
    this.node = new AudioWorkletNode(context, 'metronome', { numberOfInputs: 0, outputChannelCount: [1] });
    this.node.port.onmessage = ({ data }: MessageEvent<News>) => {
      if (!this.playing || data.run !== this.turn) return;
      if ('place' in data) {
        if (!this.places.length) this.first = data.place.frame;
        this.places.push(data.place);
        if (this.places.length > 200) this.places.splice(0, 100); // nobody looks while the page is hidden
      }
      else this.ended(false);
    };
    this.volume = context.createGain();
    this.volume.gain.value = this.loudness;
    joinSound(this.volume);
    this.refresh();
    context.addEventListener('statechange', () => {
      // headphones pulled out, or the pause key. A phone call says "interrupted" instead, and the clicks go on after it
      if (this.playing && this.places.length && context.state === 'suspended') this.ended(false);
      else this.watch(context);
    });
  }
  /** A phone call or another app can take the sound away. */
  private watch(context: AudioContext): void {
    clearTimeout(this.away);
    if (context.state === 'running' || !this.playing) return;
    void context.resume().catch(() => {});
    this.away = setTimeout(() => this.playing && context.state !== 'running' && this.ended(!this.places.length), AWAY);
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
