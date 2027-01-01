/**
 * Decides which sample each click starts on. It runs inside the sound card's
 * own thread (see worklet.ts), so nothing on the page can hold it up, and it
 * counts samples, not milliseconds. The place of every click is worked out from
 * the start of its beat, so rounding never adds up.
 */

/** A click: where it falls within its beat, from 0 up to 1, and which of the sounds play, one bit for each. */
export interface Hit {
  at: number;
  lanes: number;
}
/** One beat. Its length is counted in the note that the tempo counts, so a dotted quarter is 1 when the tempo counts dotted quarters. */
export interface Beat {
  length: number;
  hits: readonly Hit[];
  /** The first beat of a bar. */
  bar?: boolean;
}
export interface Program {
  beats: readonly Beat[];
  /** Plays `every` bars at each of these tempos, and stays at the last. Other numbers meanwhile go on from the tempo that plays. */
  climb?: { tempos: readonly number[]; every: number; /** Comes back with every place, so that nobody takes it for one from before a change. */ name?: string };
  /** Plays some bars, then stays silent for some, over and over. */
  gaps?: { play: number; rest: number };
  /** Ends at the first new bar after this many seconds, or after this many bars. Both count from when they are switched on, as the silent bars do. */
  seconds?: number;
  bars?: number;
}

/** Where the bar stood at one moment. Everything between two of these moves evenly. */
export interface Place {
  /** In samples since the sound began. Not always a whole number. */
  frame: number;
  beat: number;
  /** From 0 up to 1. */
  phase: number;
  /** How long this beat lasts, in samples. */
  length: number;
  bar: number;
  bpm: number;
  silent: boolean;
  /** Bars until it ends, with this one, if it ends after a number of bars. */
  left?: number;
  /** If it climbs: the bars of the climb before this one, and the sample on which this tempo began. If this tempo is not one of the climb's, then the one that comes with the next bar. */
  climb?: { name?: string; passed: number; since: number; next?: number };
}
export interface Listener {
  /** A click starts on this sample of the block that is being made. */
  hit(offset: number, lanes: number): void;
  place(place: Place): void;
  end(): void;
}

/** How many beats each bar has. */
const barOf = ({ beats }: Program): number => {
  const next = beats.findIndex((beat, i) => i > 0 && beat.bar);
  return next < 0 ? beats.length : next;
};

export class Sequencer {
  private program: Program = { beats: [{ length: 1, hits: [], bar: true }] };
  private bpm = 120;
  private beat = 0;
  /** The next click of this beat. */
  private next = 0;
  /** When this beat began, in samples. */
  private began = 0;
  private bar = 0;
  /** When the seconds were switched on, in samples, and the bars in which the others were. */
  private timed = 0;
  private barsFrom = 0;
  private gapsFrom = 0;
  /** The bar in which the climb began, or would have with the numbers that it has now, and the bar and the sample in which its tempo did. */
  private climbFrom = 0;
  private stepFrom = 0;
  private stepped = 0;
  running = false;

  constructor(private readonly rate: number, private readonly to: Listener) {}

  /** The first click comes at this sample. */
  start(program: Program, bpm: number, frame: number): void {
    this.program = program;
    this.bpm = program.climb?.tempos[0] ?? bpm;
    this.beat = this.next = this.bar = this.barsFrom = this.gapsFrom = this.climbFrom = this.stepFrom = 0;
    this.began = this.timed = this.stepped = frame;
    this.running = true;
    this.tell(frame);
  }
  stop(): void {
    this.running = false;
  }

  /** Another tempo from this sample on. The place in the beat stays what it was. */
  tempo(bpm: number, frame: number): void {
    const phase = this.phaseAt(frame);
    this.bpm = bpm;
    this.began = frame - phase * this.length;
    if (this.running && phase >= 0) this.tell(frame);
  }

  /** Another pattern from this sample on, at the same place in the same beat. In a shorter bar, that is its last one at most, so that a new bar comes next. */
  change(program: Program, frame: number): void {
    const phase = this.phaseAt(frame);
    const [was, is] = [barOf(this.program), barOf(program)];
    if (!this.program.seconds) this.timed = frame;
    if (!this.program.bars) this.barsFrom = this.bar;
    if (!this.program.gaps) this.gapsFrom = this.bar;
    this.program = program;
    this.climbOn();
    if (was !== is || this.beat >= program.beats.length) this.beat = Math.min(this.beat % was, is - 1);
    this.began = frame - phase * this.length;
    this.next = this.beatNow.hits.findIndex((hit) => Math.round(this.began + hit.at * this.length) >= frame);
    if (this.next < 0) this.next = this.beatNow.hits.length;
    if (this.running && phase >= 0) this.tell(frame);
  }

  /** Finds the place in a climb that goes with the tempo that plays. It changes nothing if the numbers are the same. */
  private climbOn(): void {
    const { climb } = this.program;
    if (!climb) return;
    const { tempos, every } = climb;
    const last = tempos.length - 1;
    const higher = tempos.findIndex((bpm) => bpm >= this.bpm);
    const step = higher < 0 ? last : higher;
    const here = this.bar - this.stepFrom;
    if (tempos[step] === this.bpm) this.climbFrom = this.bar - step * every - (step < last ? Math.min(here, every - 1) : here);
    else this.climbFrom = this.bar + 1 - step * every; // from the next bar on
  }

  /** The climb's tempo in this bar, unless it hasn't begun. */
  private climbAt(bar: number): number | undefined {
    const { climb } = this.program;
    return climb?.tempos[Math.min(climb.tempos.length - 1, Math.floor((bar - this.climbFrom) / climb.every))];
  }

  /** Goes through a block of samples. */
  run(frame: number, count: number): void {
    const end = frame + count;
    while (this.running) {
      const { hits } = this.beatNow;
      const hit = hits[this.next];
      const due = this.began + (hit ? hit.at : 1) * this.length;
      if (Math.round(due) >= end) return;
      if (hit) {
        this.next++;
        if (!this.silent) this.to.hit(Math.max(0, Math.round(due) - frame), hit.lanes);
      } else this.turn(due);
    }
  }

  /** On to the next beat, which begins at this moment. */
  private turn(at: number): void {
    const { beats, seconds, bars } = this.program;
    this.beat = (this.beat + 1) % beats.length;
    this.next = 0;
    this.began = at;
    if (this.beatNow.bar) {
      this.bar++;
      if ((seconds && at - this.timed >= seconds * this.rate - 1) || (bars && this.bar - this.barsFrom >= bars)) {
        this.running = false;
        return this.to.end();
      }
      const bpm = this.climbAt(this.bar);
      if (bpm && bpm !== this.bpm) {
        this.bpm = bpm;
        this.stepFrom = this.bar;
        this.stepped = at;
      }
    }
    this.tell(at);
  }

  private get beatNow(): Beat {
    return this.program.beats[this.beat];
  }
  private get length(): number {
    return (this.beatNow.length * 60 * this.rate) / this.bpm;
  }
  private get silent(): boolean {
    const { gaps } = this.program;
    return !!gaps && (this.bar - this.gapsFrom) % (gaps.play + gaps.rest) >= gaps.play;
  }
  private phaseAt(frame: number): number {
    return (frame - this.began) / this.length;
  }
  private tell(frame: number): void {
    const { bars, climb } = this.program;
    this.to.place({ frame, beat: this.beat, phase: Math.max(0, this.phaseAt(frame)), length: this.length, bar: this.bar, bpm: this.bpm, silent: this.silent, ...(bars && { left: Math.max(1, bars - (this.bar - this.barsFrom)) }), ...(climb && { climb: { name: climb.name, passed: this.bar - this.climbFrom, since: this.stepped, ...(this.climbAt(this.bar) !== this.bpm && { next: this.climbAt(this.bar + 1) }) } }) });
  }
}
