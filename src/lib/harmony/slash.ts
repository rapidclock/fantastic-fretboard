/**
 * Shapes for a chord over any bass note: C/G, D/F♯, C/D. There are too many to
 * write down, so they are worked out: every way to hold the chord above the
 * bass note is found and given a cost for what makes it hard to play or
 * unusual, and the cheapest are kept. The costs are judgment calls. The tests
 * hold them to the shapes that songbooks print for the usual slash chords.
 */
import { OPEN_STRINGS, type PitchClass } from '../theory';
import type { Chord } from './chords';
import { pitchOf, semitonesOf } from './notes';
import type { Fingers, Frets, ShapeGroup } from './shapes';

export interface Held {
  /** The string that has the bass, or "open" if any string rings open. */
  group: ShapeGroup;
  frets: Frets;
  fingers: Fingers;
  /** How hard or unusual it is. Lower is better. */
  cost: number;
}

/** The highest fret that the bass note is looked for at. */
const LAST = 12;
/** Open strings ring along only near the nut. */
const OPEN_UNTIL = 4;
/** Shapes for each string that can have the bass. */
const MOST: readonly number[] = [4, 4, 3];
/** Shapes much worse than the best one on the same string aren't worth a look. */
const FAR = 3;
/** A string more is worth this much, as long as the hand doesn't have to reach further for it. */
const FULLER = 0.6;
/** So are open strings in a shape up to the highest one, when it comes to which is shown first. A stretch takes half of that away, unless the highest one is open as well. */
const RINGING = 1.2;
/** Beyond this, nobody would play it. */
const TOO_HARD = 6.5;

interface Spot {
  s: number;
  f: number;
}

/**
 * The most comfortable fingering, or null if there is none. Fingers never
 * cross: a higher fret, or a higher string at the same fret, takes a later one.
 */
export function fingering(frets: Frets): { fingers: Fingers; cost: number } | null {
  const spots: Spot[] = frets.flatMap((f, s) => (f ? [{ s, f }] : [])).sort((a, b) => a.f - b.f || a.s - b.s);
  if (!spots.length) return { fingers: frets.map((f) => (f == null ? null : 0)), cost: 0 };
  const low = spots[0].f;
  // near the nut each finger has its own fret. Elsewhere the index finger is at the lowest one
  const first = frets.includes(0) ? Math.min(low, 1) : low;
  let best: { fingers: Fingers; cost: number } | null = null;
  let least = Infinity;
  const used: number[] = [];

  function finish() {
    let cost = 0;
    let odd = 0; // what makes one of two fingerings that are as easy the less usual one
    const by = [1, 2, 3, 4].map((g) => spots.filter((_, i) => used[i] === g));
    by.forEach((held, i) => {
      if (!held.length) return;
      const g = i + 1;
      cost += 0.35 + Math.abs(held[0].f - first + 1 - g) * 0.25;
      if (frets.includes(0) && g < held[0].f) odd += 0.01;
      if (held.length < 2) return;
      if (frets.includes(0) && g === 2) odd += 0.2;
      const [from, to] = [held[0].s, held[held.length - 1].s];
      for (let s = from; s <= to; s++) if (frets[s] === 0 || (frets[s] != null && frets[s]! < held[0].f)) cost = Infinity;
      // lying flat, a finger also stops what is above it. Only a fingertip on two strings can stay clear of that
      if (frets.slice(to + 1).some((f) => f != null && f < held[0].f)) cost += g === 1 || held.length > 2 ? Infinity : 1.5;
      cost += (g === 1 ? 0.5 : g === 2 ? 1.5 : held.length === 2 ? 1 : 1.6) + (frets.includes(0) ? 0.4 : 0); // among open strings, single fingers are cleaner
      for (let s = from; s <= to; s++) if (frets[s] == null) cost += 0.8; // it has to be kept quiet
      // only the index finger can lie across strings that other fingers press higher up
      if (g > 1 && (to - from + 1 > held.length || held.length > (g === 3 ? 4 : 3))) cost = Infinity;
    });
    // how far fingers next to each other have to spread. Lower on the neck the frets are wider
    const at = by.map((held) => held[0]?.f);
    let before = -1;
    at.forEach((f, i) => {
      if (f == null) return;
      if (before >= 0) {
        const spread = f - at[before]! - (i - before);
        if (spread > 1) cost = Infinity;
        else if (spread > 0) cost += low < 5 ? 0.6 : 0.4;
        // side by side, but on strings far apart
        const apart = by[i][0].s - by[before][by[before].length - 1].s;
        if (f === at[before] && apart > 3) cost += 0.5 * (apart - 3);
      }
      before = i;
    });
    if (spots[spots.length - 1].f - low === 3) cost += low < 5 ? 1 : 0.8; // a finger's reach beyond three frets
    if (by[2].length < 4) least = Math.min(least, cost); // the ring finger across four strings is usual, as in an A6, but makes no shape easier to choose
    if (cost + odd < (best?.cost ?? Infinity)) best = { cost: cost + odd, fingers: frets.map((f, s) => (f == null ? null : f ? used[spots.findIndex((p) => p.s === s)] : 0)) };
  }
  (function give(i: number, from: number) {
    if (i === spots.length) return finish();
    for (let g = from; g <= 4; g++) {
      if (i && g === used[i - 1] && spots[i].f !== spots[i - 1].f) continue;
      used[i] = g;
      give(i + 1, g);
    }
  })(0, 1);
  return best && { fingers: (best as { fingers: Fingers }).fingers, cost: least };
}

/** How many frets the fingers are spread over, or two if it is less: that much is never a stretch. */
function reach({ frets }: Pick<Held, 'frets'>): number {
  const pressed = frets.filter((f): f is number => !!f);
  return Math.max(2, Math.max(...pressed) - Math.min(...pressed));
}

/** `known` are the shapes that the chord has over its root: what the hand has learned already is easier to find. */
export function slashShapes(c: Chord, bass: PitchClass, known: readonly Frets[]): Held[] {
  const root = pitchOf(c.root);
  const tones = c.type.formula.map((d) => (root + semitonesOf(d)) % 12);
  const needed = c.type.formula.flatMap((d, i) => (c.type.optional.includes(d) ? [] : [tones[i]]));
  const outside = !tones.includes(bass);
  const fewest = Math.min(4, c.type.formula.length + 1);

  const all = [0, 1, 2].flatMap((low) => {
    const found: Pick<Held, 'frets' | 'cost'>[] = [];
    for (let at = (bass - (OPEN_STRINGS[low] % 12) + 12) % 12; at <= LAST; at += 12) {
      const frets: (number | null)[] = Array(6).fill(null);
      frets[low] = at;
      (function fill(s: number) {
        if (s === 6) {
          const cost = rate(frets, low);
          if (cost < Infinity) found.push({ frets: [...frets], cost });
          return;
        }
        frets[s] = null;
        fill(s + 1);
        const pressed = frets.filter((f): f is number => !!f);
        const [min, max] = [Math.min(...pressed), Math.max(...pressed)];
        const [from, to] = pressed.length ? [Math.max(1, max - 3), min + 3] : [1, OPEN_UNTIL];
        for (let f = 0; f <= to; f = f || from > 1 ? Math.max(from, f + 1) : 1) {
          if ((!f && pressed.length && max > OPEN_UNTIL) || !tones.includes((OPEN_STRINGS[s] + f) % 12)) continue;
          if (OPEN_STRINGS[s] + f <= OPEN_STRINGS[low] + at) continue;
          frets[s] = f;
          fill(s + 1);
        }
        frets[s] = null;
      })(low + 1);
    }

    function rate(frets: Frets, low: number): number {
      const above = frets.map((f, s) => (f == null || s === low ? null : OPEN_STRINGS[s] + f));
      const heard = above.filter((m): m is number => m != null);
      if (heard.length + 1 < fewest) return Infinity;
      if (frets.includes(0) && Math.max(...frets.map(Number)) > OPEN_UNTIL) return Infinity;
      const has = new Set(heard.map((m) => m % 12));
      if (!outside) has.add(bass);
      if (!needed.every((p) => has.has(p))) return Infinity;
      if (outside && has.has(bass)) return Infinity;
      let cost = 1.2 * tones.filter((p) => !has.has(p)).length;
      // quiet strings: one next to the bass is easy to touch, any between the others isn't
      const top = 5 - [...above].reverse().findIndex((m) => m != null);
      const first = above.findIndex((m) => m != null);
      if (first - low > 2 || above.slice(first, top).includes(null)) return Infinity;
      if (first - low === 2) cost += low === 0 && frets[0] ? 0.5 : 1.2; // the finger on the low E string can touch the A string
      cost += [2, 2, 2, 0.9, 0.3, 0][heard.length]; // the fuller, the better
      if (top < 4) cost += 0.6; // dark without the two high strings
      if (new Set(heard).size < heard.length) cost += 2; // the same note on two strings
      const bottom = OPEN_STRINGS[low] + frets[low]!;
      if (heard[0] - bottom < 3) cost += 1; // close low notes are muddy
      // of two shapes that are as easy, the one nearer to the nut is the better known
      return cost + 0.12 * Math.min(...frets.map((f) => f ?? LAST));
    }

    const chosen: Held[] = [];
    const learned = (frets: Frets) => known.some((k) => frets.every((f, s) => s <= low || f == null || f === k[s] || (!f && k[s] == null)) && frets.filter((f, s) => s > low && f != null).length >= 3);
    const rated = found.flatMap((h): Held[] => {
      const fingers = fingering(h.frets);
      if (!fingers || fingers.cost === Infinity) return [];
      return [{ group: h.frets.includes(0) ? 'open' : (['E', 'A', 'D'] as const)[low], frets: h.frets, fingers: fingers.fingers, cost: h.cost + fingers.cost - (learned(h.frets) ? 1 : 0) }];
    }).sort((a, b) => a.cost - b.cost);
    // the same shape with a string more or less is no news, and the fuller one sounds better
    const alike = (a: Held, b: Held) => a.group === b.group && a.frets.every((f, s) => f == null || b.frets[s] == null || f === b.frets[s]);
    const strings = (h: Held) => h.frets.filter((f) => f != null).length;
    for (const h of rated) {
      if (chosen.length === MOST[low] || h.cost > Math.min(rated[0].cost + FAR, TOO_HARD)) break;
      if (chosen.some((o) => alike(o, h))) continue;
      chosen.push(rated.filter((o) => o.cost <= h.cost + FULLER && reach(o) <= reach(h) && alike(o, h) && !chosen.some((other) => alike(o, other))).reduce((a, b) => (strings(b) > strings(a) ? b : a)));
    }
    return chosen;
  });

  // the group with the best shape comes first
  const first = (h: Held) => (h.group !== 'open' || h.frets[5] == null ? h.cost : h.cost - (h.frets[5] && reach(h) > 2 ? RINGING / 2 : RINGING));
  const best = (group: ShapeGroup) => Math.min(...all.filter((h) => h.group === group).map(first));
  return all.sort((a, b) => best(a.group) - best(b.group) || a.group.localeCompare(b.group) || first(a) - first(b));
}
