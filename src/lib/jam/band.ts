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
/** When it tries again to get sounds that are missing while it plays, in milliseconds. */
const AGAIN = 4000;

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
  private on: Record<Member, boolean> | null = null;
  private style: Style | null = null;
  private beats: Beat[] = [];
  /** What the worklet was last told to play. Null as long as it hasn't been told to start. */
  private plan: Plan | null = null;
  /** Counts the changes, so that one that waits for its sounds gives way to the next. */
  private changes = 0;
  /** A change that still waits for its sounds begins its bar again. */
  private again = false;
  /** Every time that the bars got other numbers, as long as a beat from before that may still be heard. */
  private moves: { id: number; to(bar: number): number }[] = [];
  private lastMove = 0;
  /** The last of them that the worklet was told of. */
  private told = 0;
  private wishes = 0;

  /** `now` says what to play, and the bar to begin with. The band asks for it once the sounds are there, because it may have changed by then. */
  constructor(
    private readonly now: () => [plan: Plan, bar: number],
    /** It stopped by itself. True if nothing was ever heard. */ ended: (silent: boolean) => void,
    /** After a change: whether it plays without some of the sounds. */ private readonly lacks: (some: boolean) => void,
  ) {
    super({ url: workletUrl, name: 'jam', outputs: { numberOfOutputs: OUTPUTS.length, outputChannelCount: OUTPUTS.map((name) => CHANNELS[name]) } }, ended);
  }

  /** Brings the recordings that are needed now. Fails if some of them didn't come. */
  async load(): Promise<void> {
    for (let song: Song | undefined; song !== this.now()[0].song; ) {
      [{ song }] = this.now();
      await this.sounds.load(song).finally(() => this.supply());
    }
  }
  /** Brings what the other styles need, too. */
  loadAhead(): void {
    this.sounds.fetchAll();
  }

  /** Call from a click or key press. It counts in and begins once everything is there. False if this browser can't, or without the recordings. */
  start(): Promise<boolean> {
    return this.begin(() => {
      const [plan, bar] = this.now();
      this.beats = [];
      this.moves = [];
      this.told = this.lastMove;
      this.again = false;
      this.plan = plan;
      this.order({ do: 'start', run: this.turn, plan, bar, wait: WAIT, moves: this.lastMove, wishes: this.wishes });
    }, this.load().then(() => true, () => false));
  }
  stop(): void {
    this.plan = null;
    this.end({ do: 'stop' }, TAIL);
  }
  /**
   * There is something else to play now. A change is heard from the next beat on, and another
   * song from the next bar on. With `again` the bar begins again on the next beat, because
   * the chords are divided into other bars. Until the sounds are there, nothing changes.
   */
  async change(again = false): Promise<void> {
    if (!this.plan) return; // it starts with what there is by then
    const mine = ++this.changes;
    this.again ||= again;
    // what was to come in before doesn't
    if (this.now()[0].form !== this.plan.form) this.order({ do: 'follow', plan: null, moves: this.lastMove });
    const isWhole = await this.load().then(() => true, () => false);
    if (mine !== this.changes || !this.plan) return;
    // what didn't come stays silent for now
    this.lacks(!isWhole);
    if (!isWhole) setTimeout(() => mine === this.changes && void this.change(), AGAIN);
    const [plan, bar] = this.now();
    const isOther = plan.form !== this.plan.form && !this.again;
    const to = !isOther && this.told < this.lastMove ? this.plan.song.bars.map((_, i) => this.nowAt(i, this.told)) : undefined;
    this.order(isOther ? { do: 'follow', plan, moves: this.lastMove } : { do: 'change', plan, moves: this.lastMove, to, again: this.again ? bar : undefined });
    this.plan = plan;
    this.told = this.lastMove;
    this.again = false;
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
  seat(on: Record<Member, boolean>): void {
    this.on = { ...on };
    this.desk?.seat(this.on);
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
    if (beat.style !== this.style) this.desk?.style((this.style = beat.style));
  }
  protected join(on: boolean): void {
    if (!this.desk) return;
    if (on) joinNotes(this.desk.out);
    else this.desk.out.disconnect();
  }
  protected build(context: AudioContext, node: AudioWorkletNode): void {
    this.desk = new Desk(context, node);
    if (this.on) this.desk.seat(this.on);
    this.supply();
  }
  /** Hands over what has come. */
  private supply(): void {
    if (!this.node) return;
    const clips = this.sounds.take();
    if (clips.length) this.order({ do: 'clips', clips }, clips.flatMap(([, { data }]) => data.map(({ buffer }) => buffer as ArrayBuffer)));
  }
}
