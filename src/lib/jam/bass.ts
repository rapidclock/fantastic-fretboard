/**
 * The bass. Where each line was learned:
 * Soul: root, 5, 6 (or ♭7) and the root above, from https://www.notreble.com
 * (January 15 and December 3, 2025). The root falls in with the bass drum.
 * Country: root and 5 in turn, and a walk to the next root before some changes,
 * from https://www.notreble.com (January 14, 2026).
 * Blues: 1, 3, 5 and 6, each in the time of the shuffle:
 * https://www.bluesharmonica.com/bass_lines_chords
 * Jazz: a walking bass: a note of the chord on every beat, and a half step into
 * the next one. In three: https://nerdboy.co.uk/walking-bass/playing-in-3
 * Waltz: the root, and the 5 in every second bar of a chord:
 * https://playbluegrass.com/how-to-play-bass-in-a-bluegrass-jam/
 * Bossa nova: root and 5 with the bass drum, on 1, the "and" of 2, 3 and the
 * "and" of 4: https://www.drumeo.com/beat/5-styles-beginner-drummers/ and
 * https://www.talkingbass.net/bossa-nova-bass-lines-beginners/
 * Rock in 6/8: on the eighths 1, 4 and 6: https://bass.rhytlab.com/en/guide-4
 */
import type { Chord } from '../harmony/chords';
import { pitchOf, semitonesOf } from '../harmony/notes';
import { seeded, steps, type BarToPlay, type Note, type Part } from './parts';
import type { Style } from './styles';

/** The lowest string of a bass, E1. */
const LOWEST = 28;
/** The lowest place of a note from there up. */
const lowest = (pitch: number): number => LOWEST + (((pitch - LOWEST) % 12) + 12) % 12;
const bassOf = (c: Chord): number => pitchOf(c.bass?.note ?? c.root);
/** The place of a note that is nearest to where the hand is. */
function near(pitch: number, to: number, high: number): number {
  const all: number[] = [];
  for (let m = lowest(pitch); m <= high; m += 12) all.push(m);
  return all.reduce((a, b) => (Math.abs(b - to) < Math.abs(a - to) ? b : a));
}

/** Where the bass player's hand is, so that a walking line goes on from there. */
export interface BassHand {
  last: number;
  bar: number;
  from: number;
}
export const newHand = (): BassHand => ({ last: 33, bar: -1, from: 33 });

/** A 6 or 7 to go from the 5 to the root: the chord's own, or the one that is in the key. The 6 comes first, in a minor chord the ♭7. */
function between(c: Chord, fits: ReadonlySet<number>): number | null {
  const has = (...all: string[]) => all.some((d) => c.type.formula.includes(d));
  const own = has('6', '♭♭7') ? 9 : has('♭7') ? 10 : null;
  const { fifth } = steps(c);
  return own ?? (has('♭3') ? [10, 9] : [9, 10]).find((step) => step > fifth + 1 && fits.has((pitchOf(c.root) + step) % 12)) ?? null;
}
/** The two notes of the key right before the next root, if it is a fourth or more away and the first of them isn't hard to sing. */
function walkTo(from: number, to: number, fits: ReadonlySet<number>): number[] | null {
  if (Math.abs(to - from) < 5) return null;
  const side = Math.sign(from - to);
  const line = [to];
  while (line.length < 3) {
    const next = [1, 2].map((step) => line[0] + side * step).find((m) => fits.has(m % 12));
    if (next === undefined) return null;
    line.unshift(next);
  }
  return Math.abs(line[0] - from) === 6 ? null : line.slice(0, 2);
}

/**
 * A walking bass, a quarter note for each beat: the root, one or two notes of
 * the chord or the key, and a half step into the next root. Before a rest
 * there is nowhere to lead to, so there it stays with the chord.
 */
export function walk(c: Chord, beats: number, next: Chord | null, from: number, fits: ReadonlySet<number>, random: () => number): number[] {
  const root = pitchOf(c.root);
  const { third, fifth } = steps(c);
  if (!next) {
    const line = [from];
    for (const step of [third, fifth, third].slice(0, beats - 1)) line.push(near(root + step, line[line.length - 1], 48));
    return line;
  }
  const target = near(bassOf(next), from + (bassOf(next) === bassOf(c) ? (from < 35 ? 7 : -7) : 0), 45);
  const into = [target - 1, target + 1].filter((m) => m >= LOWEST && m <= 48);
  const nearest = (to: number, all: readonly number[]) => all.filter((m) => m !== from).sort((a, b) => Math.abs(a - to) - Math.abs(b - to)).slice(0, beats - 1);
  if (beats < 3) {
    const steps = nearest(from, into);
    // from the low F there is no other half step into the lowest E
    return [from, ...(steps.length ? steps : nearest(target, [third, fifth].map((step) => near(root + step, target, 48))))];
  }

  // how little each note is wanted: the 3 and the 5 most, the others of the chord a bit less
  const tones = new Map<number, number>([[0, 0.1], [third, 0], [fifth, 0], ...c.type.formula.map((d) => [semitonesOf(d) % 12, 0.25] as [number, number])]);
  // the key's step between root and third
  const step = [2, 1].find((s) => s < third && fits.has((root + s) % 12));
  if (step && !tones.has(step)) tones.set(step, 0.7);
  const spots: [midi: number, unwanted: number][] = [];
  for (let m = LOWEST; m <= 48; m++) {
    const unwanted = tones.get((m - root + 120) % 12);
    if (unwanted !== undefined) spots.push([m, unwanted]);
  }
  const leap = (a: number, b: number) => {
    const d = Math.abs(a - b);
    return d === 0 ? 5 : d <= 2 ? 0.3 : d <= 5 ? 0.2 : d <= 7 ? 1 : d === 12 ? 2 : 4;
  };
  let best = [from, from, from, from];
  let least = Infinity;
  if (beats < 4) {
    for (const [two, d2] of spots) {
      for (const three of into) {
        const sum = d2 * 1.4 + leap(from, two) + leap(two, three) + (three === from ? 2 : 0) + random() * 0.9;
        if (sum < least) [best, least] = [[from, two, three], sum];
      }
    }
    return best;
  }
  for (const [two, d2] of spots) {
    for (const [three, d3] of spots) {
      for (const four of into) {
        const turns = Math.sign(two - from) !== Math.sign(three - two) ? 0.3 : 0;
        const sum = d2 * 1.4 + d3 + leap(from, two) + leap(two, three) + leap(three, four) + turns + (three === from ? 2 : 0) + (four === two ? 1.5 : 0) + random() * 0.9;
        if (sum < least) [best, least] = [[from, two, three, four], sum];
      }
    }
  }
  return best;
}

/** A chord of the bar, and what its player has to know. */
interface Line extends Part {
  end: number;
  /** The root, or the note after the slash, on the lowest string or close to it. */
  low: number;
  /** `on` is a beat of the bar and not of the chord, so that a pattern keeps its place in it. Nothing rings past the chord. */
  add(on: number, midi: number, len: number, vel: number): void;
}
type Player = (line: Line) => void;

/** Eighths on the root. */
const rock: Player = ({ at, end, low, add }) => {
  for (let b = at; b < end; b += 0.5) add(b, low, 0.46, b % 1 ? 0.68 : b % 2 && b > at ? 0.8 : 0.9);
};
/** The root with the bass drum, and its 5 and 6 on the way back to it. Each note makes room for the snare. */
const soul = ({ at, end, chord, fits, then, low, add }: Line, count: number): void => {
  const { fifth } = steps(chord);
  const up = low + fifth - 12 < LOWEST ? 0 : -12; // from A up they lie under the root
  const five = chord.bass ? low : low + fifth + up;
  const six = chord.bass ? null : between(chord, fits);
  const eight = at === 2 || chord.bass ? low : low + 12 + up;
  const line: [on: number, midi: number, len: number, vel: number][] = [[at, low, 0.95, 0.92]];
  // a short note needs somewhere to go
  const more = (on: number, room: number, midi: number, len: number, vel: number) => {
    if (on >= at + room && on < end && (then || on + 0.5 < end)) line.push([on, midi, len, vel]);
  };
  more(1.5, 1, five, 0.45, 0.7);
  more(2, 1, line.length > 1 && six !== null ? low + six + up : five, 0.45, 0.76);
  more(2.5, 0.5, eight, 0.5, 0.88);
  if (count % 2) more(3.5, 1, five, 0.42, 0.64);
  line.forEach(([on, midi, len, vel], n) => add(on, midi, Math.min(len, (line[n + 1]?.[0] ?? end) - on - 0.05), vel));
};
/** Two notes to a bar: the root on 1, its 5 on 3. Before some changes it walks to the next root on 3 and 4. */
const country: Player = ({ at, beats, end, chord, bar, since, fits, then, low, add }) => {
  const { fifth } = steps(chord);
  const five = chord.bass ? low : low + fifth - (low + fifth >= 40 ? 12 : 0);
  const line = at < 2 && end === 4 && then && !chord.bass && (since > 0 || bar % 4 === 3) ? walkTo(low, lowest(bassOf(then)), fits) : null;
  add(at, low, at % 2 ? 0.9 : Math.min(1.6, beats * 0.9), 0.9);
  if (line) line.forEach((midi, b) => add(2 + b, midi, 0.92, 0.8));
  else if (at < 2 && end > 2) add(2, five, Math.min(1.6, (end - 2) * 0.9), 0.82);
};
/** Each beat falls into a long and a short note. */
const blues: Player = ({ at, beats, chord, low, add }) => {
  const { third, fifth, top } = steps(chord);
  const line = chord.bass ? [0, 0, 0, 0] : [[0], [0, fifth], [0, third, fifth], [0, third, fifth, top]][beats - 1];
  for (let b = 0; b < beats; b++) {
    add(at + b, low + line[b], 0.6, (at + b) % 2 ? 0.82 : 0.9);
    add(at + b + 2 / 3, low + line[b], 0.3, 0.62);
  }
};
/** The long notes on 1 and 3, and the short ones that lead to them. A short one needs somewhere to go. */
const bossa: Player = ({ at, beats, end, chord, then, low, add }) => {
  const { fifth } = steps(chord);
  const five = chord.bass ? low : low + fifth > 43 ? low + fifth - 12 : low + fifth;
  const even = at % 2 === 0;
  add(at, low, even ? Math.min(1.4, beats * 0.94) : 0.94, 0.9);
  for (const [on, midi, len, vel] of [[1.5, beats === 2 && even ? low : five, 0.45, 0.6], [2, five, 1.4, 0.82], [3.5, low, 0.45, 0.6]] as const) {
    if (on >= at + (even ? 0.5 : 1) && on < end && (len > 1 || then || on + 0.5 < end)) add(on, midi, Math.min(len, (end - on) * 0.94), vel);
  }
};
/** The root, and in every second bar of a chord its 5. */
const waltz: Player = ({ at, beats, chord, since, low, add }) => {
  const { fifth } = steps(chord);
  const five = chord.bass ? low : low + fifth > 43 ? low + fifth - 12 : low + fifth;
  add(at, since % 2 ? five : low, beats * 0.94, 0.9);
};
/** Each beat, and a short note that leads on to the next bar. */
const rock6: Player = ({ at, end, then, low, add }) => {
  const on = end === 2 && !!then;
  for (let b = at; b < end; b++) add(b, low, on && b === 1 ? 0.6 : 0.92, b > at ? 0.8 : 0.9);
  if (on) add(1 + 2 / 3, low, 0.3, 0.62);
};
/** Where the chord begins, and on 1 and 3. */
const ballad: Player = ({ at, end, low, add }) => {
  for (let b = at; b < end; b += 2 - (b % 2)) add(b, low, Math.min(2 - (b % 2), end - b) * 0.96, b > at ? 0.78 : 0.88);
};
const PLAYERS: Partial<Record<Style, Player>> = { rock, rock3: rock, country, blues, slow: blues, bossa, waltz, rock6, ballad6: ballad, ballad12: ballad };

/** `hand` can be asked about the same bar again and again. */
export function bass(style: Style, { parts, count }: BarToPlay, hand: BassHand): Note[] {
  const notes: Note[] = [];
  if (hand.bar !== count) [hand.bar, hand.from] = [count, hand.last];
  const walks = style === 'jazz' || style === 'jazz3';
  let at = hand.from;
  parts.forEach((part, i) => {
    const end = part.at + part.beats;
    const line: Line = { ...part, end, low: lowest(bassOf(part.chord)), add: (on, midi, len, vel) => notes.push({ who: 'bass', at: on, midi, len: Math.min(len, end - on), vel }) };
    if (style === 'soul') soul(line, count);
    else if (walks) {
      const walked = walk(part.chord, part.beats, part.then, near(bassOf(part.chord), at, 45), part.fits, seeded(count * 97 + i * 13 + 5));
      walked.forEach((midi, b) => line.add(part.at + b, midi, 0.94, (style === 'jazz' ? (part.at + b) % 2 : part.at + b === 0) ? 0.88 : 0.8));
      at = walked[walked.length - 1];
    } else PLAYERS[style]!(line);
  });
  hand.last = walks ? at : hand.from;
  return notes;
}
