/** A jam: chords as steps of a key, so that it can move to any key, laid out beat by beat. */
import type { Progression } from '../../data/progressions';
import { chordType, over, type Chord } from '../harmony/chords';
import { chordAt, keyNotes, keysOn, type Key, type Mode } from '../harmony/keys';
import { bassBelow, degreeBetween, noteAt, pitchOf, type Degree, type NoteName } from '../harmony/notes';
import { isMinorStep } from '../harmony/palette';
import { romanOf, scaleNotes } from '../harmony/scales';
import { barsOf } from '../progressions/related';

export interface Slot {
  degree: Degree;
  type: string;
  bass?: Degree;
}
/** One bar of the chart, beat by beat. Where no chord stands the bass and the guitar rest, and the drums go on. */
export type Bar = readonly (Slot | null)[];
export interface Jam {
  /** The progression of the site that it comes from. */
  from?: string;
  /** The one of their own that it is. */
  own?: string;
  name?: string;
  /** Someone has changed its chords since it was opened. */
  edited?: true;
  mode: Mode;
  blues?: boolean;
  /** Beats in each bar. */
  per: number;
  bars: readonly Bar[];
  /** How many bars a box stands for, when everything lasts longer than written. */
  times?: number;
}
/** More bars than this are no loop any more. */
export const MOST_BARS = 64;

export const sameSlot = (a: Slot, b: Slot): boolean => a.degree === b.degree && a.type === b.type && a.bass === b.bass;
/** The same chord, or a rest both times. */
export const alike = (a: Slot | null, b: Slot | null): boolean => (a && b ? sameSlot(a, b) : a === b);
export const sameBars = (a: readonly Bar[], b: readonly Bar[]): boolean => a.length === b.length && a.every((bar, i) => bar.length === b[i].length && bar.every((slot, n) => alike(slot, b[i][n])));

/** A bar in one piece for each chord and each rest. */
export interface Piece {
  slot: Slot | null;
  from: number;
  len: number;
}
export function piecesOf(bar: Bar): Piece[] {
  const pieces: Piece[] = [];
  bar.forEach((slot, from) => {
    const last = pieces.at(-1);
    if (last && alike(last.slot, slot)) last.len++;
    else pieces.push({ slot, from, len: 1 });
  });
  return pieces;
}
export const slotsOf = (bars: readonly Bar[]): Slot[] => bars.flatMap((bar) => piecesOf(bar).flatMap((p) => p.slot ?? []));
export const fill = (slot: Slot | null, beats: number): Bar => Array<Slot | null>(beats).fill(slot);
/** Chords that share a bar get the same number of beats. What doesn't come out even goes to the first: 2 and 1 in a bar of 3/4. */
export const shared = (slots: readonly (Slot | null)[], per: number): Bar => slots.flatMap((slot, i) => fill(slot, Math.floor(per / slots.length) + (i < per % slots.length ? 1 : 0)));

/** A progression of the site, in 4/4. */
export const jamOf = (p: Progression): Jam => ({
  from: p.id,
  name: p.name,
  mode: p.mode,
  blues: p.blues,
  per: 4,
  bars: barsOf(p).map((bar) => shared(bar.map(({ degree, quality, bass }) => ({ degree, type: quality, ...(bass ? { bass } : {}) })), 4)),
});

const cost = (name: string): number => (name.length === 1 ? 0 : /𝄪|♭♭/u.test(name) ? 9 : /^(C♭|F♭|E♯|B♯)$/.test(name) ? 2 : 1);
/** The key on this note, under the name that makes its chords easiest to read. Nobody says A♯ minor, whatever it has. */
export function keyOf({ mode, bars }: Pick<Jam, 'mode' | 'bars'>, home: number): Key {
  const degrees = slotsOf(bars).flatMap(({ degree, bass }) => (bass ? [degree, bass] : [degree]));
  const total = ({ tonic }: Key) =>
    degrees.reduce((sum, degree) => {
      try {
        return sum + cost(noteAt(tonic, degree));
      } catch {
        return sum + 20;
      }
    }, 0);
  return keysOn(home, mode).filter(({ tonic }) => tonic !== 'A♯').reduce((a, b) => (total(b) < total(a) ? b : a));
}
export function chordOf(key: Key, { degree, type, bass }: Slot): Chord {
  const c = chordAt(key, degree, type);
  return bass ? over(c, pitchOf(noteAt(key.tonic, bass))) : c;
}
/** How a note is counted from the home note: as it is written, or as usual if nobody would count it like that: the A♯ of someone who types "A♭ A♯" would need two signs, and the A♭ of "A♭ Am" would be a ♭1. */
function degreeIn({ tonic }: Key, note: NoteName): Degree {
  const written = degreeBetween(tonic, note);
  return /^(♯?1|[♭♯]?[2-7])$/u.test(written) ? written : bassBelow(tonic, pitchOf(note)).degree;
}
export const slotOf = (key: Key, c: Chord): Slot => ({ degree: degreeIn(key, c.root), type: c.type.id, ...(c.bass ? { bass: degreeIn(key, c.bass.note) } : {}) });
export const romanFor = (key: Key, { degree, type, bass }: Slot): string => romanOf(degree, chordType(type), isMinorStep(key.mode, degree)) + (bass ? `/${bass}` : '');

/** Where a chord stands to the key: home, one of its own chords, or from outside. The blues has no outside. */
export function toneOf(key: Key, jam: Pick<Jam, 'blues'>, slot: Slot): 'home' | 'in' | 'out' {
  if (slot.degree === '1') return 'home';
  if (jam.blues) return 'in';
  const scale = new Set(keyNotes(key).map(pitchOf));
  const raised = (pitchOf(key.tonic) + 11) % 12;
  const isDominant = key.mode === 'minor' && slot.degree === '5';
  return chordOf(key, { ...slot, bass: undefined }).notes.every((n) => scale.has(pitchOf(n)) || (isDominant && pitchOf(n) === raised)) ? 'in' : 'out';
}

/** One box of the chart, a chord or a rest, and when it sounds. */
export interface Tile {
  bar: number;
  /** The beat of the bar that it begins on, and its beats, as the chart shows them. */
  from: number;
  len: number;
  /** The same in beats from the start of the loop, as the band plays them. */
  at: number;
  beats: number;
  slot: Slot | null;
  chord: Chord | null;
}
export const tilesOf = (key: Key, { bars, per, times = 1 }: Pick<Jam, 'bars' | 'per' | 'times'>): Tile[] =>
  bars.flatMap((bar, b) => piecesOf(bar).map(({ slot, from, len }) => ({ bar: b, from, len, at: (b * per + from) * times, beats: len * times, slot, chord: slot && chordOf(key, slot) })));
export const barsIn = ({ bars, times = 1 }: Pick<Jam, 'bars' | 'times'>): number => bars.length * times;

/** What a jam without a name is called: its first chords. */
export function titleOf(jam: Jam, key: Key): string {
  if (jam.name) return jam.name;
  const all = slotsOf(jam.bars).filter((s, i, list) => !i || !sameSlot(s, list[i - 1]));
  if (!all.length) return 'New jam';
  const short = all.slice(0, 5).map((s) => romanFor(key, s)).join(' ');
  return all.length > 5 ? `${short} …` : short;
}

/** The dots of the neck beside the chord. */
export type Around = 'none' | 'scale' | 'pentatonic';
/** The key's other notes while this chord sounds, or all of them during a rest. One that has the chord's letter with another sign gives way to it: G to the G♯ of E7 in A minor. */
export function aroundOf(key: Key, jam: Pick<Jam, 'blues'>, c: Chord | null, around: Around): NoteName[] {
  if (around === 'none') return [];
  const own = new Set(c?.notes.map(pitchOf));
  if (around === 'pentatonic') return scaleNotes(key.tonic, key.mode === 'minor' || jam.blues ? 'minor-pentatonic' : 'major-pentatonic').filter((n) => !own.has(pitchOf(n)));
  const letters = new Set(c?.notes.map((n) => n[0]));
  return keyNotes(key).filter((n) => !own.has(pitchOf(n)) && !letters.has(n[0]));
}
