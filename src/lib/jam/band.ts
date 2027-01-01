/** The page's side of the band: brings the recordings, passes on what to play, and knows which beat can be heard at this moment. */
import { joinNotes } from '../audio';
import { WAIT, WorkletPlayer } from '../worklet-player';
import type { Beat, Plan } from './clock';
import { Desk } from './desk';
import { CHANNELS, OUTPUTS } from './sampler';
import type { Song } from './song';
import { Sounds } from './sounds';
import type { Member, Style } from './styles';
import type { News, Order } from './worklet';
import workletUrl from './worklet.ts?worker&url';

/** How long the last notes and the room need to die away, in milliseconds. */
const TAIL = 1200;

export interface Heard {
  /** The bar, by the number that it has now. Below 0 while counting in. */
  bar: number;
  beat: number;
  /** How much of the beat has passed, from 0 to 1. */
  part: number;
  /** How long the beat is, in seconds. */
  long: number;
  form: number;
  /** The band has gone where it was last asked to go. */
  arrived: boolean;
}

export class Band extends WorkletPlayer<Order, News> {
  private readonly sounds = new Sounds();
  private desk: Desk | null = null;
  private mix: [style: Style, on: Record<Member, boolean>] | null = null;
  private beats: Beat[] = [];
  /** The song that the worklet was last told of. */
  private song: Song | null = null;
  /** Every time that the bars got other numbers, as long as a beat from before that may still be heard. */
  private moves: { id: number; to(bar: number): number }[] = [];
  private lastMove = 0;
  /** The last of them that the worklet was told of. */
  private told = 0;
  private wishes = 0;

  constructor(/** It stopped by itself. True if nothing was ever heard. */ ended: (silent: boolean) => void) {
    super({ url: workletUrl, name: 'jam', outputs: { numberOfOutputs: OUTPUTS.length, outputChannelCount: OUTPUTS.map((name) => CHANNELS[name]) } }, ended);
  }

  /** Brings what a song needs. Fails without a connection. */
  async load(song: Song): Promise<void> {
    await this.sounds.load(song);
    this.supply();
  }
  /** Brings what the other styles need, too. */
  loadAhead(): void {
    this.sounds.fetchAll();
  }

  /** Call from a click or key press. It counts in, and begins with the bar that `from` says once everything is there. False if this browser can't, or without its sounds. */
  start(from: () => [plan: Plan, bar: number]): Promise<boolean> {
    // it may change while its sounds are on their way
    const loaded = async () => {
      for (let song: Song | undefined; song !== from()[0].song; ) await this.load((song = from()[0].song));
      return true;
    };
    return this.begin(() => {
      this.beats = [];
      this.moves = [];
      this.told = this.lastMove;
      const [plan, bar] = from();
      this.song = plan.song;
      this.order({ do: 'start', run: this.turn, plan, bar, wait: WAIT, moves: this.lastMove, wishes: this.wishes });
    }, loaded().catch(() => false));
  }
  stop(): void {
    this.end({ do: 'stop' }, TAIL);
  }
  /** From the next beat on. With `again` this bar begins on that beat. */
  change(plan: Plan, again?: number): void {
    if (!this.playing) return;
    const to = this.told < this.lastMove ? this.song?.bars.map((_, bar) => this.nowAt(bar, this.told)) : undefined;
    this.song = plan.song;
    this.told = this.lastMove;
    this.order({ do: 'change', plan, moves: this.lastMove, to, again });
  }
  /** From the next bar on, and from its first one. With null the one that plays stays. */
  follow(plan: Plan | null): void {
    this.order({ do: 'follow', plan });
  }
  /** Goes to this bar after the one that plays. */
  jump(bar: number | null): void {
    this.order({ do: 'jump', bar, wishes: ++this.wishes });
  }
  /** The bars have other numbers now. The band hears of it with the next change. */
  moved(to: (bar: number) => number): void {
    this.moves.push({ id: ++this.lastMove, to });
  }
  /** Who is heard. */
  set(style: Style, on: Record<Member, boolean>): void {
    this.mix = [style, { ...on }];
    this.desk?.set(...this.mix);
  }

  /** What is coming out of the speakers now. */
  heard(): Heard | null {
    if (!this.playing || !this.context || !this.beats.length) return null;
    const { frame, beats } = this;
    while (beats[1] && beats[1].frame <= frame) beats.shift();
    const [now] = beats;
    if (frame < now.frame) return null;
    if (this.moves.length) this.moves = this.moves.filter(({ id }) => id > now.moves);
    return { bar: this.nowAt(now.bar, now.moves), beat: now.beat, part: Math.min(1, (frame - now.frame) / now.length), long: now.length / this.context.sampleRate, form: now.form, arrived: now.wishes === this.wishes };
  }
  /** Where a bar is now that had this number after an earlier move. */
  private nowAt(bar: number, since: number): number {
    return bar < 0 ? bar : this.moves.reduce((at, { id, to }) => (id > since ? to(at) : at), bar);
  }

  protected get begun(): boolean {
    return this.beats.length > 0;
  }
  protected hear({ beat }: News): void {
    this.beats.push(beat);
    if (this.beats.length > 200) this.beats.splice(0, 100); // nobody looks while the page is hidden
  }
  protected join(on: boolean): void {
    if (!this.desk) return;
    if (on) joinNotes(this.desk.out);
    else this.desk.out.disconnect();
  }
  protected build(context: AudioContext, node: AudioWorkletNode): void {
    this.desk = new Desk(context, node);
    if (this.mix) this.desk.set(...this.mix);
    this.supply();
  }
  /** Hands over what has come. */
  private supply(): void {
    if (!this.node) return;
    const clips = this.sounds.take();
    if (clips.length) this.order({ do: 'clips', clips }, clips.flatMap(([, { data }]) => data.map(({ buffer }) => buffer as ArrayBuffer)));
  }
}
