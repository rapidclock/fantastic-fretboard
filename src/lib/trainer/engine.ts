/**
 * The trainer's memory and its choice of what to ask next. No page, sound or
 * clock in here: the date, the time and chance are passed in, so every rule
 * can be tested.
 *
 * A "spot" is one string and one fret, 0 to 11, written "string-fret". Fret 12
 * is the open string again, so it is never counted separately. The intervals
 * are learned by the same rules, with a memory of their own. What is called a
 * spot here is then one of their shapes, see shapes.ts.
 */
import { freshEar, type EarProgress } from '../ear/saved';
import { isNatural, OPEN_STRINGS, pitchClassAt } from '../theory';

export type SpotId = string;
export type Mode = 'mix' | 'name' | 'find' | 'play';
export type Kind = 'name' | 'find' | 'play';

/** What is remembered about one spot. Short names keep the saved file compatible with the original trainer. */
export interface Spot {
  /** Level: 0 is still in its first day, LOCKED and up is locked in. */
  lv: number;
  /** Times asked, times right. */
  n: number;
  k: number;
  /** Typical answer time in ms; 0 until there is one. */
  rt: number;
  /** Day it was first met. */
  born: string;
  /** Day the count below belongs to. */
  d: string;
  /** Right answers still needed on day `d`. */
  need: number;
  /** 1 if it was missed on day `d`, or before and hasn't been made good since. */
  miss: number;
  /** Day it comes back. */
  due: string;
  /** When it last changed. */
  u: number;
  /** 1 if the learner said they already knew it. */
  kn?: number;
  /** 1 if it was missed in Practice on day `d` without being due: Learn asks for it from the next day on. */
  late?: number;
}

/** What is set for the notes and for the intervals, each by itself. */
export interface OwnSettings {
  /** New ones a day. */
  per: number;
  mode: Mode;
  u: number;
}
/** With the notes' settings comes what both share. */
export interface Settings extends OwnSettings {
  snd: 'acoustic' | 'clean' | 'crunch' | 'off';
  hand: 'r' | 'l';
}

/** What is saved about one of the two things to learn. */
export interface Progress {
  /** When progress was last erased. */
  rs: number;
  it: Record<SpotId, Spot>;
  set: OwnSettings;
  /** Extra new spots asked for today. */
  x: { d: string; n: number } | null;
}
/** Everything that is saved: the notes, in `iv` the intervals, and in `ear` what Ear Training has, which is a page of its own. */
export interface Saved extends Progress {
  v: 1;
  set: Settings;
  iv: Progress;
  ear: EarProgress;
}

export const LOCKED = 4;
/** Days until a spot comes back, by level. */
export const GAPS = [0, 1, 3, 7, 14, 30];
/** Order of frets within a string: the ones with marks and open strings first. */
const FRET_ORDER = [0, 5, 7, 3, 9, 10, 8, 2, 1, 4, 6, 11];
export const NAME_GOAL_MS = 3000;
export const PLAY_GOAL_MS = 5000;

export const spot = (string: number, fret: number): SpotId => `${string}-${fret % 12}`;
export const parse = (id: SpotId): [number, number] => id.split('-').map(Number) as [number, number];

/** Twelve steps: each string's naturals, then each string's sharps and flats. */
export const STEPS: SpotId[][] = [true, false].flatMap((natural) =>
  OPEN_STRINGS.map((_, s) => FRET_ORDER.filter((f) => isNatural(pitchClassAt(s, f)) === natural).map((f) => spot(s, f))),
);
export const ORDER: SpotId[] = STEPS.flat();

/** What there is to learn. */
export interface Syllabus {
  /** All of it, in the order to meet it. */
  order: readonly SpotId[];
  /** What two of them can have in common, so that one like the last isn't asked next. */
  group(id: SpotId): string;
}
/** For notes that is the string. */
export const NOTES: Syllabus = { order: ORDER, group: (id) => id[0] };

export const freshState = (): Saved => ({
  v: 1,
  rs: 0,
  it: {},
  set: { per: 4, snd: 'acoustic', hand: 'r', mode: 'mix', u: 0 },
  x: null,
  iv: { rs: 0, it: {}, set: { per: 2, mode: 'mix', u: 0 }, x: null },
  ear: freshEar(),
});

export interface World {
  now(): number;
  /** Today in the learner's own time zone, as YYYY-MM-DD, plus some days. */
  day(plus?: number): string;
  random(): number;
}

export const realWorld: World = {
  now: () => Date.now(),
  day: (plus = 0) => {
    const d = new Date();
    const t = new Date(d.getFullYear(), d.getMonth(), d.getDate() + plus);
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  },
  random: () => Math.random(),
};

export type Next = { view: 'intro' | 'question'; id: SpotId } | { view: 'done' };
/** A round of Practice. */
export interface Run {
  /** How many questions, 0 for no limit. */
  n: number;
  done: number;
  ok: number;
  miss: SpotId[];
  /** What was picked: nothing else is asked. */
  only: readonly SpotId[];
  /** How often each of them was asked. */
  asked: Record<SpotId, number>;
  /** Missed, and not right since. */
  open: SpotId[];
}

export class Engine {
  state: Progress;
  /** Counts questions, to space repeats within a sitting. */
  turn = 0;
  last: SpotId | null = null;
  /** The round of Practice, while one is going. */
  run: Run | null = null;
  /** A press on Learn: only its new spots are asked, plus known ones in between. */
  lesson: SpotId[] | null = null;
  today: string;
  private trail: SpotId[] = [];
  private notBefore: Record<SpotId, number> = {};
  private recent: boolean[] = [];
  private fills = 0;

  constructor(
    state: Progress,
    readonly world: World = realWorld,
    private readonly syllabus: Syllabus = NOTES,
  ) {
    this.state = state;
    this.today = world.day();
  }

  refreshDay(): void {
    this.today = this.world.day();
  }

  met(): SpotId[] {
    return Object.keys(this.state.it);
  }
  stateOf(id: SpotId): 'unmet' | 'met' | 'locked' {
    const r = this.state.it[id];
    return !r ? 'unmet' : r.lv >= LOCKED && !(r.miss && r.need) ? 'locked' : 'met'; // one that was missed has to come back first
  }

  /** Right answers this spot still needs today. */
  pending(id: SpotId): number {
    const r = this.state.it[id];
    if (!r) return 0;
    if (r.d === this.today) return r.late ? 0 : r.need;
    if (r.lv === 0) return 3;
    return r.due <= this.today || (r.miss && r.need) ? 1 : 0; // a miss that wasn't made good comes back the next day
  }
  owed(): number {
    return this.met().filter((id) => this.pending(id) > 0).length;
  }
  private firstUnmet(): SpotId | undefined {
    return this.syllabus.order.find((id) => !this.state.it[id]);
  }
  unmetCount(): number {
    return this.syllabus.order.filter((id) => !this.state.it[id]).length;
  }
  /** New spots met today. Ones the learner already knew don't count. */
  private newToday(): number {
    const { it } = this.state;
    return this.met().filter((id) => it[id].born === this.today && !it[id].kn).length;
  }
  /** New spots still to come today. */
  newLeft(): number {
    const { set, x } = this.state;
    const extra = x && x.d === this.today ? x.n : 0;
    return Math.min(Math.max(0, set.per + extra - this.newToday()), this.unmetCount());
  }
  /** Spots still to do today, or in this lesson, for the counter under the neck. Right answers wouldn't do: known spots are asked in between, and theirs don't count. */
  spotsLeft(): number {
    return this.newLeft() + this.met().filter((id) => this.pending(id) > 0 && (!this.lesson || this.lesson.includes(id))).length;
  }
  /** The day on which Learn asks for it again. */
  back(id: SpotId): string {
    const { due, miss, need } = this.state.it[id];
    if (this.pending(id)) return this.today;
    const tomorrow = this.world.day(1);
    return miss && need && due > tomorrow ? tomorrow : due;
  }
  dueTomorrow(): number {
    const tomorrow = this.world.day(1);
    return this.met().filter((id) => this.back(id) <= tomorrow).length;
  }
  /** The next day on which a spot comes back. */
  nextDue(): string | undefined {
    return this.met().map((id) => this.back(id)).sort()[0];
  }

  /** The time for a change, always later than what it changes: devices whose clocks disagree still agree on what is newest. */
  private stamp(previous = 0): number {
    return Math.max(this.world.now(), this.state.rs + 1, previous + 1);
  }

  private any<T>(list: readonly T[]): T {
    return list[Math.floor(this.world.random() * list.length)];
  }
  private wait = (id: SpotId): number => this.notBefore[id] ?? 0;
  /** Those that aren't like the last one, as on another string, if there are any. */
  private unlike(list: readonly SpotId[]): readonly SpotId[] {
    const { group } = this.syllabus;
    const others = this.last ? list.filter((id) => group(id) !== group(this.last!)) : list;
    return others.length ? others : list;
  }

  /** Practice: all that was picked comes up alike, and what was missed comes back soon, until it is right. */
  private practice({ n, done, only, asked, open }: Run): SpotId {
    const count = (id: SpotId) => asked[id] ?? 0;
    // every one of them comes up, where they all fit into the round
    const never = only.filter((id) => !count(id));
    if (never.length && only.length <= n && never.length >= n - done) return this.any(this.unlike(never));
    const again = open.filter((id) => this.wait(id) <= this.turn && id !== this.last);
    if (only.length < 5) {
      const least = Math.min(...only.map(count));
      return this.few(only, (id) => (again.includes(id) ? 3 : open.includes(id) && only.length > 2 ? 0 : 1) / (1 + count(id) - least));
    }
    if (again.length) return this.any(again);
    const rest = only.filter((id) => !this.trail.slice(-3).includes(id));
    const order = new Map(rest.map((id) => [id, count(id) + this.world.random() / 2]));
    return this.any(this.unlike(rest.sort((a, b) => order.get(a)! - order.get(b)!).slice(0, 3)));
  }
  /** With only a few, the same one may come twice in a row, or every answer would rule one out. */
  private few(list: readonly SpotId[], weight: (id: SpotId) => number): SpotId {
    const before = [...this.trail].reverse();
    const other = before.findIndex((id) => id !== this.last);
    const inARow = other < 0 ? before.length : other;
    const weights = list.map((id) => (id !== this.last || list.length < 2 ? 1 : inARow >= (list.length > 2 ? 2 : 3) ? 0 : 0.5) * weight(id));
    let at = this.world.random() * weights.reduce((a, b) => a + b, 0);
    return list.find((_, i) => (at -= weights[i]) < 0) ?? this.any(list.filter((id) => id !== this.last)); // all of them were missed just now
  }

  pick(): Next {
    this.refreshDay();
    if (this.run) return { view: 'question', id: this.practice(this.run) };
    const { it } = this.state;
    const { wait } = this;
    const ids = this.met();
    const candidates = ids.filter((id) => this.pending(id) > 0 && (!this.lesson || this.lesson.includes(id)));
    const learning = candidates.filter((id) => !it[id].lv);
    const ready = candidates.filter((id) => wait(id) <= this.turn && id !== this.last);
    // below three right in four, hold new spots back
    const holding = this.recent.length >= 12 && this.recent.filter(Boolean).length / this.recent.length < 0.75;

    if (this.newLeft() && (!candidates.length || (learning.length < 3 && !holding && (learning.length < 2 || !ready.length))))
      return { view: 'intro', id: this.firstUnmet()! };

    if (ready.length) {
      this.fills = 0;
      ready.sort((a, b) => wait(a) - wait(b));
      return { view: 'question', id: this.any(this.unlike(ready).slice(0, 3)) };
    }
    // nothing is ready yet: ask known spots in between, but only three in a row once one or two are left
    if (candidates.length > 2 || (candidates.length && this.fills < 3)) {
      const known = ids.filter((id) => it[id].lv && !this.pending(id) && !this.trail.slice(-3).includes(id));
      if (known.length) {
        this.fills++;
        return { view: 'question', id: this.any(known) };
      }
    }
    this.fills = 0;
    if (candidates.length) {
      candidates.sort((a, b) => wait(a) - wait(b));
      return { view: 'question', id: candidates.find((id) => id !== this.last) ?? candidates[0] };
    }
    return { view: 'done' };
  }

  /** The next question, or an introduction to a new spot. */
  next(): Next {
    this.turn++;
    return this.pick();
  }

  /** Which way to ask: mixed practice alternates between naming and finding. */
  kindFor(id: SpotId): Kind {
    const { mode } = this.state.set;
    return mode === 'mix' ? (this.state.it[id].n % 2 ? 'find' : 'name') : mode;
  }

  /** Start remembering a spot after its introduction. */
  meet(id: SpotId, known: boolean): void {
    this.refreshDay();
    const T = this.today;
    this.state.it[id] = { lv: 0, n: 0, k: 0, rt: 0, born: T, d: T, need: known ? 1 : 3, miss: 0, due: T, u: this.stamp(), ...(known ? { kn: 1 } : {}) };
    this.lesson?.push(id);
    this.notBefore[id] = this.turn + (known ? 1 : 2);
    this.last = id;
  }

  /**
   * Record an answer. `ms` is null when the time can't be trusted, `slips` is
   * how many wrong notes the microphone heard first. Returns whether it was slow.
   *
   * In Practice, a right answer counts for what is due today. On top of that it
   * makes nothing go faster, and a miss never opens a day again that was done.
   */
  grade(id: SpotId, ok: boolean, ms: number | null, kind: Kind, slips = 0): boolean {
    this.refreshDay(); // it may have been asked just before midnight
    const r = this.state.it[id];
    const goal = kind === 'play' ? PLAY_GOAL_MS : NAME_GOAL_MS;
    const slow = (ms != null && ms > goal) || slips > 0;
    const due = this.pending(id);
    if (r.d !== this.today) {
      const open = r.need > 0; // not finished on an earlier day: if it was missed then, that still counts
      r.need = due;
      r.d = this.today;
      if (!open) r.miss = 0;
      delete r.late;
    }
    r.n++;
    r.u = this.stamp(r.u);
    this.recent.push(ok);
    if (this.recent.length > 12) this.recent.shift();
    if (ok) {
      r.k++;
      if (ms != null && kind !== 'play') {
        const capped = Math.min(ms, 20000);
        r.rt = Math.round(r.rt ? r.rt * 0.6 + capped * 0.4 : capped);
      }
      this.notBefore[id] = this.turn + (slow ? 4 : 7);
      if (due && --r.need === 0) {
        // a miss is never better than a slow right answer: on a locked-in spot, both take that away and bring it back in three days
        const sooner = slow || (!!r.miss && r.lv >= LOCKED);
        if (r.miss && r.lv) r.lv = Math.max(1, Math.min(LOCKED, r.lv) - 1);
        else if (!r.lv) r.lv = r.kn && !slow && !r.miss ? 2 : 1;
        else if (slow) r.lv = Math.min(LOCKED - 1, r.lv + 1);
        else if (ms == null) r.lv = Math.max(r.lv, Math.min(LOCKED - 1, r.lv + 1)); // nobody knows how quick it was
        else r.lv = Math.min(5, r.lv + 1);
        r.due = this.world.day(sooner && r.lv > 1 ? GAPS[r.lv - 1] : GAPS[r.lv]);
      }
    } else {
      r.miss = 1;
      r.need = Math.min(3, due + 1);
      if (this.run && !due) r.late = 1;
      else delete r.late;
      // in Practice not always after the same number of others, or it could be guessed
      this.notBefore[id] = this.turn + (this.run ? 3 + Math.floor(this.world.random() * 3) : 2);
    }

    this.last = id;
    this.trail.push(id);
    if (this.trail.length > 6) this.trail.shift();
    if (this.run) {
      const { asked, open, miss } = this.run;
      this.run.done++;
      if (ok) this.run.ok++;
      else if (!miss.includes(id)) miss.push(id);
      asked[id] = (asked[id] ?? 0) + 1;
      this.run.open = [...open.filter((one) => one !== id), ...(ok ? [] : [id])];
    }
    if (this.lesson && !ok && !this.lesson.includes(id)) this.lesson.push(id);
    return slow;
  }

  /** Starts a round of Practice with these. */
  startRun(n: number, only: readonly SpotId[]): void {
    this.run = { n, done: 0, ok: 0, miss: [], only, asked: {}, open: [] };
  }
  /** One more day's worth of new spots, or what is left of today's. */
  startLesson(): void {
    this.refreshDay();
    if (!this.newLeft()) this.state.x = { d: this.today, n: this.newToday() }; // a day's worth on top, however many there were
    this.lesson = [];
  }
  /** How many that is once today's are met. */
  lessonSize(): number {
    return Math.min(this.state.set.per, this.unmetCount());
  }

  erase(): void {
    this.state.rs = this.stamp(Math.max(0, ...Object.values(this.state.it).map((r) => r.u)));
    this.state.it = {};
    this.state.x = null;
    this.notBefore = {};
    this.recent = [];
    this.trail = [];
    this.last = null;
    this.run = null;
    this.lesson = null;
  }
}
