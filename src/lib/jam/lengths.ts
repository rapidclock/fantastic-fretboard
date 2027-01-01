/** How long the chords of a jam last: all of them alike, one of them by a beat more or less, or in another time signature. */
import { MOST_BARS, alike, fill, piecesOf, sameSlot, type Bar, type Jam, type Piece, type Slot } from './jam';

const inBars = (beats: Bar, per: number): Bar[] => Array.from({ length: beats.length / per }, (_, b) => beats.slice(b * per, (b + 1) * per));

/** The same chord before and after a bar line counts as one. Lengths are in beats. */
function runsOf({ bars, times = 1 }: Pick<Jam, 'bars' | 'times'>): { slot: Slot | null; beats: number }[] {
  const runs: { slot: Slot | null; beats: number }[] = [];
  for (const { slot, len } of bars.flatMap(piecesOf)) {
    const last = runs.at(-1);
    if (last && alike(last.slot, slot)) last.beats += len * times;
    else runs.push({ slot, beats: len * times });
  }
  return runs;
}
/** The bars that every chord lasts, if all last the same and nothing rests. */
export function evenLength(jam: Pick<Jam, 'bars' | 'per' | 'times'>): number | null {
  const runs = runsOf(jam);
  return runs.length && runs.every((r) => r.slot && r.beats === runs[0].beats) ? runs[0].beats / jam.per : null;
}
/** Can every chord last this long, in bars? Two or four in a bar only work out for so many chords that the last bar is full, too. And there is an end to how many bars there can be. */
export function canLast(jam: Jam, each: number): boolean {
  const { length } = runsOf(jam);
  return Number.isInteger(each * jam.per) && (each >= 1 ? each * length <= MOST_BARS : length % (1 / each) === 0);
}
/** The same chords, each this many bars long. */
export function evenedOut(jam: Jam, each: number): Jam {
  const slots = runsOf(jam).map((r) => r.slot);
  return { ...jam, bars: inBars(slots.flatMap((slot) => fill(slot, Math.min(1, each) * jam.per)), jam.per), times: Math.max(1, each) };
}

/** The same music with a box for each bar, so that a chord can change its length by a beat. */
export const unfolded = (jam: Jam): Jam => ({ ...jam, times: 1, bars: inBars(jam.bars.flat().flatMap((slot) => fill(slot, jam.times ?? 1)), jam.per) });
/** And back again, if this many bars still fit in each box. */
export function folded(jam: Jam, times: number): Jam | null {
  const beats = jam.bars.flat();
  if (jam.bars.length % times || beats.some((slot, i) => !alike(slot, beats[i - (i % times)]))) return null;
  return { ...jam, times, bars: inBars(beats.filter((_, i) => i % times === 0), jam.per) };
}

/** The same chords in bars of another time signature. */
export function fitted(jam: Jam, per: number): Jam {
  return jam.per === per ? jam : { ...jam, per, bars: jam.bars.flatMap((bar) => fitBar(bar, per)) };
}
function fitBar(bar: Bar, per: number): Bar[] {
  const pieces = piecesOf(bar);
  // more chords than beats: it takes two bars
  if (pieces.length > per) {
    const half = Math.ceil(bar.length / 2);
    return [...fitBar(bar.slice(0, half), per), ...fitBar(bar.slice(half), per)];
  }
  // whole beats that come as close as they can to the lengths that the chords had
  const wish = pieces.map((p) => (p.len * per) / bar.length);
  const beats = wish.map((w) => Math.max(1, Math.floor(w)));
  const over = () => beats.reduce((a, b) => a + b, 0) - per;
  while (over() < 0) {
    const short = wish.map((w, i) => w - beats[i]);
    beats[short.indexOf(Math.max(...short))]++;
  }
  while (over() > 0) {
    const short = wish.map((w, i) => (beats[i] > 1 ? w - beats[i] : Infinity));
    beats[short.indexOf(Math.min(...short))]--;
  }
  return [pieces.flatMap((p, i) => fill(p.slot, beats[i]))];
}

/* Longer and shorter by a beat. Beats are counted from the start of the loop. */

/** One object for all the beats of a chord, and another one where the same chord comes again, so that the page can tell which is which. */
export function toldApart(bars: readonly Bar[]): Bar[] {
  const seen = new Set<Slot>();
  let last: Slot | null = null;
  return bars.map((bar) =>
    bar.map((slot) => {
      if (!slot || !last || !sameSlot(slot, last)) last = slot && seen.has(slot) ? { ...slot } : slot;
      if (last) seen.add(last);
      return last;
    }));
}

/**
 * The chord from beat `start` to beat `end` lasts until `to`, or as close to it as it can.
 * Shorter: its beats stay empty, and a bar with nothing left in it goes.
 * Longer: it takes what is empty after it. In a bar that it shares it pushes the others
 * together, down to one beat each, and after that into a new bar, where they are as long as
 * they were. At a bar line it gets a new bar, and nobody loses a beat.
 * With `fixed` no bar comes or goes: it pushes the others together in the next bars too, as far as they give way.
 * It is `full` when it would take more bars than there can be.
 */
export function stretch(bars: readonly Bar[], start: number, end: number, to: number, fixed = false): { bars: Bar[]; end: number; full?: boolean } {
  const per = bars[0].length;
  const all = bars.map((bar) => [...bar]);
  const slot = all[Math.floor(start / per)][start % per];
  const last = Math.floor((end - 1) / per);
  to = Math.max(start + 1, to);
  if (to <= end) {
    for (let b = to; b < end; b++) all[Math.floor(b / per)][b % per] = null;
    if (!fixed) for (let b = last; b > Math.floor((to - 1) / per); b--) if (all[b].every((x) => !x)) all.splice(b, 1);
    return { bars: all, end: to };
  }
  let full = false;
  for (let pushed = false; ; ) {
    const bar = Math.floor(end / per);
    const from = end % per;
    // undefined is the end of the loop
    const next = all[bar]?.[from];
    // the same chord again after a rest: now they are one
    if (next && sameSlot(next, slot!)) {
      end++;
      continue;
    }
    if (end >= to) break;
    if (fixed) {
      if (!all[bar]) break;
    } else if (!from && next !== null && !pushed) {
      full = all.length >= MOST_BARS;
      if (full) break;
      all.splice(bar, 0, [...fill(null, per)]);
    }
    const after = piecesOf(all[bar].slice(from));
    const was = new Map(after.map((p) => [p, p.len]));
    const wanted = Math.min(to - end, per - from);
    let more = wanted;
    const give = (p: Piece, least: number) => {
      const n = Math.min(more, p.len - least);
      p.len -= n;
      more -= n;
    };
    for (const p of after) if (!p.slot) give(p, 0);
    // one that goes on in the next bar can leave this one
    const on = after.at(-1);
    const goesOn = (p: Piece) => p === on && !!all[bar + 1]?.[0] && sameSlot(p.slot!, all[bar + 1][0]!);
    for (const p of after) if (p.slot) give(p, goesOn(p) ? 0 : 1);
    const stay = after.filter((p) => p.len);
    const put = (beats: number) => {
      all[bar] = [...all[bar].slice(0, from), ...fill(slot, beats), ...stay.flatMap((p) => fill(p.slot, p.len))];
      end += beats;
    };
    pushed = more > 0;
    if (pushed && fixed) {
      if (more === wanted) break;
      put(wanted - more);
      continue;
    }
    if (pushed) {
      full = all.length >= MOST_BARS;
      // without another bar it goes as far as the others give way
      if (full) {
        if (more < wanted) put(wanted - more);
        break;
      }
      // each has one beat left, and there are more of them than beats
      const leave = stay.splice(per - from - wanted).flatMap((p) => fill(p.slot, was.get(p)!));
      all.splice(bar + 1, 0, [...leave, ...fill(null, per - leave.length)]);
    }
    put(wanted);
  }
  return { bars: all, end, full };
}

/**
 * The same at the other end: the chord from beat `start` to beat `end` begins at `to`. Later:
 * the beats before it stay empty. Earlier: it takes what is empty before it, and then pushes
 * the others together, down to one beat each. Everything after it stays where it is.
 */
export function pull(bars: readonly Bar[], start: number, end: number, to: number): { bars: Bar[]; start: number } {
  const turned = (list: readonly Bar[]) => list.map((bar) => [...bar].reverse()).reverse();
  const all = bars.length * bars[0].length;
  const r = stretch(turned(bars), all - end, all - start, all - to, true);
  return { bars: turned(r.bars), start: all - r.end };
}

/** Where each bar has gone after a change, for the band: those before it stay, those after it move along. There are at most `after` of those. */
export function movedTo(before: readonly Bar[], now: readonly Bar[], after = Infinity): (bar: number) => number {
  const a = before.map((bar) => JSON.stringify(bar));
  const b = now.map((bar) => JSON.stringify(bar));
  const short = Math.min(a.length, b.length);
  let head = 0;
  while (head < short && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < Math.min(after, short - head) && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  return (bar) => (bar < head ? bar : bar >= a.length - tail ? bar + b.length - a.length : Math.max(0, Math.min(bar, b.length - tail - 1)));
}
