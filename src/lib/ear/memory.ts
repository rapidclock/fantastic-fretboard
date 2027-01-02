/**
 * What is remembered about one skill, and what to ask next.
 *
 * Learn goes by the Fretboard Trainer's rules: three right answers on the first
 * day, then one each time a sound comes back, after about 1, 3, 7, 14 and 30
 * days. One thing differs: with only a few sounds the same one can come twice
 * in a row, or every answer would rule one out.
 *
 * Practice asks only what was picked, all of it alike. What was due today is
 * done with a right answer there too. A miss never opens a day again that was
 * done: it comes back in Learn on the next one.
 */
import { GAPS, LOCKED, realWorld, type World } from '../trainer/engine';
import type { SkillProgress, Sound } from './saved';

export type Next = { view: 'intro' | 'question'; id: string } | { view: 'done' };
/** A round of Practice. */
export interface Run {
  /** Length, 0 for no limit. */
  n: number;
  done: number;
  ok: number;
  miss: string[];
  /** What was picked. */
  only: readonly string[];
  /** How often each of them was asked. */
  asked: Record<string, number>;
  /** Missed, and not right since. */
  open: string[];
}
export interface Course {
  order: readonly string[];
  /** New ones on the first day. */
  first: number;
  /** Whether this one can be asked about among these: it takes two to tell them apart. */
  askable(id: string, met: readonly string[]): boolean;
}

export class Memory {
  run: Run | null = null;
  /** One more day's worth of new sounds: only these are asked, plus known ones in between. */
  lesson: string[] | null = null;
  turn = 0;
  last: string | null = null;
  today: string;
  private trail: string[] = [];
  private notBefore: Record<string, number> = {};
  private recent: boolean[] = [];
  private fills = 0;

  constructor(public state: SkillProgress, readonly course: Course, readonly world: World = realWorld) {
    this.today = world.day();
  }
  get it(): Record<string, Sound> {
    return this.state.it;
  }
  /** New sounds a day. */
  get per(): number {
    return this.state.set.per;
  }
  set per(n: number) {
    this.state.set = { per: n, u: Math.max(this.world.now(), this.state.set.u + 1) };
  }
  /** The time for a change, always later than what it changes: devices whose clocks disagree still agree on what is newest. */
  private stamp(previous = 0): number {
    return Math.max(this.world.now(), this.state.rs + 1, previous + 1);
  }

  refreshDay(): void {
    this.today = this.world.day();
  }
  met = (): string[] => Object.keys(this.it);
  stateOf(id: string): 'unmet' | 'met' | 'locked' {
    const r = this.it[id];
    return !r ? 'unmet' : r.lv >= LOCKED && !(r.miss && r.need) ? 'locked' : 'met'; // one that was missed has to come back first
  }
  /** Right answers that it still needs today. */
  pending(id: string): number {
    const r = this.it[id];
    if (!r) return 0;
    if (r.d === this.today) return r.late === this.today ? 0 : r.need;
    if (!r.lv) return 3;
    return r.due <= this.today || (r.miss && r.need) ? 1 : 0; // a miss that wasn't made good comes back the next day
  }
  owed = (): string[] => this.met().filter((id) => this.pending(id) > 0);
  unmet = (): string[] => this.course.order.filter((id) => !this.it[id]);

  /** So many new ones, or more where one can't be asked about without the next. */
  private whole(count: number): number {
    const next = this.unmet();
    const met = this.met();
    const waiting = this.owed();
    let n = Math.min(count, next.length);
    const all = () => [...met, ...next.slice(0, n)];
    while (n < next.length && [...waiting, ...next.slice(0, n)].some((id) => !this.course.askable(id, all()))) n++;
    return n;
  }
  /** How many were new today, over what a day has. Ones that they already knew don't count. */
  private over(): number {
    const met = this.met();
    const fresh = met.filter((id) => this.it[id].born === this.today && !this.it[id].kn).length;
    const isFirstDay = met.every((id) => this.it[id].born === this.today);
    return fresh - (isFirstDay ? Math.max(this.course.first, this.per) : this.per);
  }
  /** New ones still to come today. */
  newLeft(): number {
    const { x } = this.state;
    const extra = x?.d === this.today ? x.n : 0;
    return this.whole(Math.max(0, extra - this.over()));
  }
  /** Sounds still to do today, or in this lesson. Right answers wouldn't do for the counter: known ones are asked in between, and theirs don't count. */
  left(): number {
    return this.newLeft() + this.owed().filter((id) => !this.lesson || this.lesson.includes(id)).length;
  }
  /** The day it comes back in Learn. */
  back(id: string): string {
    const { due, miss, need } = this.it[id];
    const tomorrow = this.world.day(1);
    return this.pending(id) ? this.today : miss && need && due > tomorrow ? tomorrow : due;
  }
  dueTomorrow(): number {
    const tomorrow = this.world.day(1);
    return this.met().filter((id) => this.back(id) <= tomorrow).length;
  }

  private any = <T>(list: readonly T[]): T => list[Math.floor(this.world.random() * list.length)];
  private draw(list: readonly string[], weight: (id: string) => number): string {
    const weights = list.map(weight);
    let at = this.world.random() * weights.reduce((a, b) => a + b, 0);
    return list.find((_, i) => (at -= weights[i]) < 0) ?? list[0];
  }

  /** With only a few, the same one can come again at once: how likely is it that this one comes next? */
  private chance(id: string, of: number): number {
    if (id !== this.last || of < 2) return 1;
    const before = [...this.trail].reverse();
    const other = before.findIndex((one) => one !== before[0]);
    const inARow = other < 0 ? before.length : other;
    return inARow >= (of > 2 ? 2 : 3) ? 0 : of > 2 ? 0.5 : 1;
  }
  /** Practice: all that was picked comes up alike, and what was missed comes back soon, until it is right. */
  private practice({ n, done, only, asked, open }: Run): string {
    const count = (id: string) => asked[id] ?? 0;
    const again = open.filter((id) => (this.notBefore[id] ?? 0) <= this.turn && id !== this.last);
    // all of them come up, where they fit into the round
    const never = only.filter((id) => !count(id));
    if (never.length && only.length <= n && never.length >= n - done) return this.any(never);
    if (only.length < 5) {
      const least = Math.min(...only.map(count));
      return this.draw(only, (id) => this.chance(id, only.length) * (again.includes(id) ? 3 : 1) / (1 + count(id) - least));
    }
    if (again.length) return this.any(again);
    const rest = only.filter((id) => !this.trail.slice(-3).includes(id));
    const order = new Map(rest.map((id) => [id, count(id) + this.world.random() / 2]));
    return this.any(rest.sort((a, b) => order.get(a)! - order.get(b)!).slice(0, 3));
  }

  /** The next question, or a new sound. */
  next(): Next {
    this.turn++;
    this.refreshDay();
    if (this.run) return { view: 'question', id: this.practice(this.run) };
    const wait = (id: string) => this.notBefore[id] ?? 0;
    const ids = this.met();
    const candidates = ids.filter((id) => this.pending(id) > 0 && (!this.lesson || this.lesson.includes(id)));
    const learning = candidates.filter((id) => !this.it[id].lv);
    const ready = candidates.filter((id) => wait(id) <= this.turn && id !== this.last);
    // below three right in four, hold new ones back
    const holding = this.recent.length >= 12 && this.recent.filter(Boolean).length / this.recent.length < 0.75;
    const alone = candidates.some((id) => !this.course.askable(id, this.met()));
    if (this.newLeft() && (alone || !candidates.length || (learning.length < 3 && !holding && (learning.length < 2 || !ready.length))))
      return { view: 'intro', id: this.unmet()[0] };

    if (!candidates.length) return { view: 'done' };
    const ask = (id: string): Next => ({ view: 'question', id });
    if (ids.length < 5) {
      // only a few: by chance, and mostly what still counts today
      const before = [...this.trail].reverse();
      const idle = before.findIndex((id) => candidates.includes(id));
      const mustCount = candidates.some((id) => id !== this.last) && (idle < 0 ? before.length : idle) >= 2;
      return ask(this.draw(ids, (id) => this.chance(id, ids.length) * (candidates.includes(id) ? 4 : mustCount ? 0 : 1)));
    }
    if (ready.length) {
      this.fills = 0;
      return ask(this.any(ready.sort((a, b) => wait(a) - wait(b)).slice(0, 3)));
    }
    // nothing is ready yet: known ones in between, but only three in a row once one or two are left
    if (candidates.length > 2 || this.fills < 3) {
      const known = ids.filter((id) => this.it[id].lv && !this.pending(id) && !this.trail.slice(-3).includes(id));
      if (known.length) {
        this.fills++;
        return ask(this.any(known));
      }
    }
    this.fills = 0;
    const others = candidates.filter((id) => id !== this.last);
    return ask(this.any(others.length ? others : candidates));
  }

  /** Starts to remember a sound after its introduction. */
  meet(id: string, known: boolean): void {
    this.refreshDay();
    const T = this.today;
    this.it[id] = { lv: 0, n: 0, k: 0, born: T, d: T, need: known ? 1 : 3, miss: 0, due: T, u: this.stamp(), ...(known ? { kn: 1 } : {}) };
    this.lesson?.push(id);
    this.notBefore[id] = this.turn + (known ? 1 : 2);
    this.last = id;
  }

  /** An answer about one sound. */
  grade(id: string, ok: boolean): void {
    this.refreshDay(); // it may have been asked just before midnight
    const r = this.it[id];
    const due = this.pending(id);
    r.u = this.stamp(r.u);
    r.n++;
    if (ok) r.k++;
    // in Practice a missed one comes back soon, but not always after the same number of others, or it could be guessed
    this.notBefore[id] = this.turn + (ok ? 7 : this.run ? 2 + Math.floor(this.world.random() * 3) : 2);
    if (this.run && !due) {
      // on top of what was due: nothing gets done faster, and a miss comes back in Learn tomorrow
      if (!ok) Object.assign(r, { d: this.today, need: 1, miss: 1, late: this.today });
    } else {
      if (r.d !== this.today) {
        const isOpen = r.need > 0; // not finished on an earlier day: if it was missed then, that still counts
        r.need = due;
        r.d = this.today;
        if (!isOpen) r.miss = 0;
      }
      delete r.late;
      if (!ok) {
        r.miss = 1;
        r.need = Math.min(3, r.need + 1);
      } else if (r.need > 0 && --r.need === 0) {
        const wasLocked = !!r.miss && r.lv >= LOCKED;
        if (r.miss && r.lv) r.lv = Math.max(1, Math.min(LOCKED, r.lv) - 1);
        else if (!r.lv) r.lv = r.kn && !r.miss ? 2 : 1;
        else r.lv = Math.min(5, r.lv + 1);
        r.due = this.world.day(GAPS[wasLocked ? r.lv - 1 : r.lv]);
      }
    }
    this.recent.push(ok);
    if (this.recent.length > 12) this.recent.shift();
    this.last = id;
    this.trail.push(id);
    if (this.trail.length > 6) this.trail.shift();
    if (this.lesson && !ok && !this.lesson.includes(id)) this.lesson.push(id);
    if (!this.run) return;
    const { asked, open } = this.run;
    asked[id] = (asked[id] ?? 0) + 1;
    this.run.open = [...open.filter((one) => one !== id), ...(ok ? [] : [id])];
  }
  /** A question of Practice is over. */
  count(ok: boolean, missed: readonly string[]): void {
    if (!this.run) return;
    this.run.done++;
    if (ok) this.run.ok++;
    for (const id of missed) if (!this.run.miss.includes(id)) this.run.miss.push(id);
  }
  /** Starts a round of Practice with these. */
  start(n: number, only: readonly string[]): void {
    this.run = { n, done: 0, ok: 0, miss: [], only, asked: {}, open: [] };
  }

  /** One more day's worth of new sounds. */
  startLesson(): void {
    this.refreshDay();
    if (!this.newLeft()) this.state.x = { d: this.today, n: this.over() + this.per };
    this.lesson = [];
  }
  lessonSize = (): number => this.newLeft() || this.whole(this.per);
  /** A new sitting. */
  rest(): void {
    this.last = null;
    this.trail = [];
  }
}
