/**
 * Where a chord can go when someone carries it, and what the loop is after that.
 *
 * Between two bars it gets in as a bar of its own. What is empty takes it in, as far as there
 * is room. With another chord it trades places, and each of them lasts as long as its new
 * place. Nobody else gets longer or shorter. Beats are counted from the start of the loop.
 */
import { MOST_BARS, piecesOf, sameBars, sameSlot, type Bar, type Slot } from './jam';

/** A chord or a rest, and the beats it comes from. One from the list comes from none. */
export interface Load {
  slot: Slot | null;
  start: number;
  end: number;
}
export type Goal =
  /** In front of this bar, or `after` the one before it. That is the same place, but it can be at the end of a row. */
  | { how: 'between'; bar: number; after: boolean }
  /** On these beats. They are empty, or those of the chord that it trades with. */
  | { how: 'fill' | 'trade'; start: number; end: number };
export interface Moved {
  bars: Bar[];
  start: number;
  end: number;
  /** Where each bar has gone, for the band, and the way back. */
  to(bar: number): number;
  back(bar: number): number;
}

const fromList = ({ start, end }: Load) => start === end;
const beatOf = (bars: readonly Bar[], b: number): Slot | null | undefined => (b < 0 ? undefined : bars[Math.floor(b / bars[0].length)]?.[b % bars[0].length]);
const same = (a: Slot | null | undefined, b: Slot | null | undefined) => !!a && !!b && sameSlot(a, b);
/** No chord goes on over the line in front of this bar. */
const isOpen = (bars: readonly Bar[], bar: number) => bar <= 0 || bar >= bars.length || !same(bars[bar - 1].at(-1), bars[bar][0]);
/** All the beats of the chord that sounds on this one. */
function around(bars: readonly Bar[], b: number): [number, number] {
  const slot = beatOf(bars, b);
  let [start, end] = [b, b + 1];
  while (same(beatOf(bars, start - 1), slot)) start--;
  while (same(beatOf(bars, end), slot)) end++;
  return [start, end];
}
/** The bars that hold nothing else. */
function alone(bars: readonly Bar[], { start, end }: Load): number[] {
  const per = bars[0]?.length ?? 1;
  return bars.flatMap((bar, b) => (b * per < end && (b + 1) * per > start && bar.every((slot, i) => !slot || (b * per + i >= start && b * per + i < end)) ? b : []));
}
/** A copy of the bars, and a way to put something on some of their beats. */
function copyOf(bars: readonly Bar[], per: number) {
  const all = bars.map((bar) => [...bar]);
  return { all, put: (from: number, to: number, what: Slot | null) => { for (let b = from; b < to; b++) all[Math.floor(b / per)][b % per] = what; } };
}

/** So much of a box at a bar line means the line, and not the box: a part of the bar, and not more than a part of the box. */
const LINE = 1 / 3;
const OF_CHORD = 0.34;
const OF_REST = 0.14;

/**
 * What a pointer means that is this far into a bar, from 0 to 1. `moved` is how many beats it
 * has come since it took the chord. Null is where the chord is already, or where nothing would change.
 * And it can be full: no other bar fits into the loop.
 */
export function goalAt(bars: readonly Bar[], per: number, load: Load, bar: number, part: number, moved = 0): Goal | 'full' | null {
  const goal = meant(bars, load, bar, part, moved);
  if (!goal) return null;
  const made = carry(bars, per, load, goal).bars;
  if (sameBars(made, bars)) return null;
  return made.length > MOST_BARS && made.length > bars.length ? 'full' : goal;
}
function meant(bars: readonly Bar[], load: Load, bar: number, part: number, moved: number): Goal | null {
  if (bar >= bars.length) return canGoBetween(bars, load, bars.length) ? { how: 'between', bar: bars.length, after: true } : null;
  const per = bars[0].length;
  const own = !fromList(load);
  const at = Math.min(per - 1e-6, Math.max(0, part * per));
  const piece = piecesOf(bars[bar]).find((p) => at < p.from + p.len)!;
  const p = bar * per + at;
  const mine = own && p >= load.start && p < load.end;

  if (!mine) {
    const near = Math.min(per * LINE, piece.len * (piece.slot ? OF_CHORD : OF_REST));
    const after = piece.from + piece.len === per && per - at <= near;
    const line = !piece.from && at < near ? bar : after ? bar + 1 : -1;
    if (line >= 0 && isOpen(bars, line)) {
      if (canGoBetween(bars, load, line)) return { how: 'between', bar: line, after };
      if (piece.slot) return null;
    }
  }
  const from = bar * per + piece.from;
  const length = load.end - load.start;
  const first = Math.floor(load.start / per);
  const inOne = load.end <= (first + 1) * per;
  if (own && load.slot && (inOne ? bar === first : load.start % per || load.end % per)) {
    // what is empty next to it belongs to its room, and there it moves beat by beat
    let [start, end] = [load.start, load.end];
    while (beatOf(bars, start - 1) === null && !(inOne && start % per === 0)) start--;
    while (beatOf(bars, end) === null && !(inOne && end % per === 0)) end++;
    if (p >= start && p < end) {
      const to = Math.min(end - length, Math.max(start, load.start + Math.round(moved)));
      return { how: 'fill', start: to, end: to + length };
    }
  }
  if (mine) return null;
  if (!piece.slot) {
    if (!load.slot) return null;
    const long = own ? Math.min(length, piece.len) : piece.len;
    const start = Math.min(from + piece.len - long, Math.max(from, Math.round(p - long / 2)));
    return { how: 'fill', start, end: start + long };
  }
  if (same(piece.slot, load.slot)) return null;
  // one from the list takes only the box that it is put on, like a press does, when the chord has begun in another one
  let [start, end] = around(bars, from);
  if (!own && start < from) [start, end] = [from, from + piece.len];
  return { how: 'trade', start, end };
}

/** A bar of its own in front of bar `k`. Next to where it is that would change nothing. */
function canGoBetween(bars: readonly Bar[], load: Load, k: number): boolean {
  if (fromList(load)) return true;
  const per = bars[0].length;
  const first = Math.floor(load.start / per);
  const last = Math.ceil(load.end / per);
  const left = alone(bars, load).length;
  // a rest can't leave a bar that it shares: the beats would still be empty
  if (!load.slot && left < last - first) return false;
  if (left === last - first) return k < first || k > last;
  return last - first === 1 || k < first || k >= last;
}

/** The loop after that, and where the chord is in it. */
export function carry(bars: readonly Bar[], per: number, load: Load, goal: Goal): Moved {
  const { slot, start, end } = load;
  const { all, put } = copyOf(bars, per);
  if (goal.how === 'trade') {
    put(start, end, beatOf(bars, goal.start)!);
    put(goal.start, goal.end, slot);
    return { bars: all, start: goal.start, end: goal.end, to: (bar) => bar, back: (bar) => bar };
  }
  put(start, end, null);
  if (goal.how === 'fill') put(goal.start, goal.end, slot);
  // a bar with nothing left in it goes
  const gone = alone(bars, load).filter((b) => all[b].every((x) => !x));
  const first = Math.floor(start / per);
  const length = end - start || per;
  const fresh: Bar[] = goal.how === 'fill' ? [] : Array.from({ length: Math.ceil(length / per) }, (_, b) => Array.from({ length: per }, (_, i) => (b * per + i < length ? slot : null)));
  const made: { bar: Bar; was: number }[] = [];
  let here = 0;
  for (let b = 0; b <= bars.length; b++) {
    if (goal.how === 'between' && goal.bar === b) {
      here = made.length * per;
      made.push(...fresh.map((bar, i) => ({ bar, was: gone.includes(first + i) ? first + i : -1 })));
    }
    if (goal.how === 'fill' && goal.start >= b * per && goal.start < (b + 1) * per) here = made.length * per + goal.start - b * per;
    if (b < bars.length && !gone.includes(b)) made.push({ bar: all[b], was: b });
  }
  const now = new Map(made.map(({ was }, i) => [was, i]));
  return {
    bars: made.map((x) => x.bar),
    start: here,
    end: here + (goal.how === 'fill' ? goal.end - goal.start : length),
    to: (bar) => now.get(bar) ?? Math.floor(here / per),
    back(bar) {
      const was = made[bar]?.was ?? -1;
      return was >= 0 ? was : fromList(load) ? Math.min(bar, Math.max(0, bars.length - 1)) : first;
    },
  };
}

/** What the chart shows before someone lets go: no bar comes or goes yet. `leaves` is true while the chord can still be seen at its old place. */
export function preview(bars: readonly Bar[], per: number, load: Load, goal: Goal): { bars: readonly Bar[]; leaves: boolean } {
  if (goal.how === 'between') return { bars, leaves: !fromList(load) };
  if (goal.how === 'trade') return { bars: carry(bars, per, load, goal).bars, leaves: false };
  const { all, put } = copyOf(bars, per);
  const within = !fromList(load) && Math.floor(goal.start / per) < Math.ceil(load.end / per) && Math.ceil(goal.end / per) > Math.floor(load.start / per);
  if (within) put(load.start, load.end, null);
  put(goal.start, goal.end, load.slot);
  return { bars: all, leaves: !within && !fromList(load) };
}

/** One place further in this direction, for the keyboard. */
export function nextGoal(bars: readonly Bar[], per: number, load: Load, by: 1 | -1): Goal | null {
  const goal = beside(bars, per, load, by);
  return goal && !sameBars(carry(bars, per, load, goal).bars, bars) ? goal : null;
}
function beside(bars: readonly Bar[], per: number, { start, end, slot }: Load, by: 1 | -1): Goal | null {
  if (start % per === 0 && end % per === 0) {
    let k = by > 0 ? end / per + 1 : start / per - 1;
    while (k > 0 && k < bars.length && !isOpen(bars, k)) k += by;
    return k < 0 || k > bars.length ? null : { how: 'between', bar: k, after: by > 0 };
  }
  const next = by > 0 ? end : start - 1;
  const other = beatOf(bars, next);
  if (other === undefined) return null;
  if (other) {
    const [from, to] = around(bars, next);
    return { how: 'trade', start: from, end: to };
  }
  if (!slot) return null;
  const bar = Math.floor(next / per);
  const piece = piecesOf(bars[bar]).find((p) => next % per < p.from + p.len)!;
  const from = bar * per + piece.from;
  const near = bar === Math.floor((by > 0 ? end - 1 : start) / per);
  const long = near ? end - start : Math.min(end - start, piece.len);
  const at = by > 0 ? from + piece.len - long : from;
  return { how: 'fill', start: at, end: at + long };
}
