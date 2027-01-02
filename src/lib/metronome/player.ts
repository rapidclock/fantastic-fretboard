/** The page's side of the clicks: passes on what to play, and knows which place in the bar can be heard at this moment. */
import { joinSound } from '../audio';
import { to } from '../url';
import { WAIT, WorkletPlayer, wait } from '../worklet-player';
import type { Place, Program } from './sequencer';
import { cutClips, type Clips } from './sounds';
import type { News, Order } from './worklet';
import workletUrl from './worklet.ts?worker&url';

/** How long the first start waits for the recorded clicks before it goes on with made ones. */
const PATIENCE = 1500;

export interface Heard {
  place: Place;
  /** From 0 up to 1. */
  phase: number;
  /** Seconds since the first click. */
  passed: number;
  /** Seconds at this tempo, if it climbs. */
  held: number;
}

export class Player extends WorkletPlayer<Order, News> {
  private volume: GainNode | null = null;
  private clips: Clips = new Map();
  private readonly file: Promise<ArrayBuffer | null>;
  private places: Place[] = [];
  /** The sample of the first click. */
  private first = 0;

  constructor(private loudness: number, private readonly sounds: (rate: number, clips: Clips) => Float32Array[], /** It stopped by itself. True if nothing was ever heard. */ ended: (silent: boolean) => void) {
    super({ url: workletUrl, name: 'metronome', outputs: { outputChannelCount: [1] } }, ended);
    this.file = fetch(to('/audio/clicks.wav')).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
  }

  /** Call from a click or key press. False if this browser can't. */
  start(program: () => [Program, bpm: number]): Promise<boolean> {
    return this.begin(() => {
      this.places = [];
      const [now, bpm] = program(); // it may have changed while the sound was loading
      this.order({ do: 'start', run: this.turn, program: now, bpm, wait: WAIT });
    });
  }
  stop(): void {
    this.end({ do: 'stop' }, 100);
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
    const { frame } = this;
    const { sampleRate } = this.context;
    while (this.places[1] && this.places[1].frame <= frame) this.places.shift();
    const place = this.places[0];
    if (frame < place.frame) return null;
    return { place, phase: Math.min(0.9999, place.phase + (frame - place.frame) / place.length), passed: (frame - this.first) / sampleRate, held: (frame - (place.climb?.since ?? frame)) / sampleRate };
  }

  protected get begun(): boolean {
    return this.places.length > 0;
  }
  protected hear(news: News): void {
    if (!('place' in news)) return this.ended(false);
    if (!this.places.length) this.first = news.place.frame;
    this.places.push(news.place);
    if (this.places.length > 200) this.places.splice(0, 100); // nobody looks while the page is hidden
  }
  protected join(on: boolean): void {
    if (on) this.node?.connect(this.volume!);
    else this.node?.disconnect();
  }
  protected fetchMore(context: AudioContext): Promise<unknown> {
    const clips = this.file.then(async (bytes) => {
      const all = bytes && (await context.decodeAudioData(bytes).catch(() => null));
      if (!all) return;
      this.clips = cutClips(all.getChannelData(0), context.sampleRate);
      this.refresh(); // if they come late
    });
    return Promise.race([clips, wait(PATIENCE)]);
  }
  protected build(context: AudioContext): void {
    this.volume = context.createGain();
    this.volume.gain.value = this.loudness;
    joinSound(this.volume);
    this.refresh();
  }
}
