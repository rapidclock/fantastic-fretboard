/** A jam: chords as steps of a key, so that it can move to any key, laid out beat by beat. */
import type { Progression } from '../../data/progressions';
import { chordType, over, type Chord, type ChordType } from '../harmony/chords';
import { chordAt, keyNotes, keysOn, type Key, type Mode } from '../harmony/keys';
import { noteAt, pitchOf, semitonesOf, type Degree, type NoteName } from '../harmony/notes';
import { isMinorStep } from '../harmony/palette';
import { romanOf, scaleNotes } from '../harmony/scales';
import { isOdd, spelledIn } from '../harmony/suggest';
import { cost } from '../progressions/keys';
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

/** A chord or a rest, with its beats. */
export interface Piece {
  slot: Slot | null;
  from: number;
  len: number;
}
/** A bar in one piece for each chord and each rest, or several bars in a row, where a chord that goes on over the bar line is one piece. */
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

/* The key, and how its chords are counted */

/** Nobody says A♯ minor, whatever chords it has. */
const namesOn = (pitch: number, mode: Mode): Key[] => keysOn(pitch, mode).filter(({ tonic }) => tonic !== 'A♯');
/** The key on this pitch, under the name that makes these chords easiest to read. */
export function keyOf({ mode, bars }: Pick<Jam, 'mode' | 'bars'>, pitch: number): Key {
  const degrees = slotsOf(bars).flatMap(({ degree, bass }) => (bass ? [degree, bass] : [degree]));
  const total = ({ tonic }: Key) =>
    degrees.reduce((sum, degree) => {
      try {
        return sum + cost(noteAt(tonic, degree));
      } catch {
        return sum + 20;
      }
    }, 0);
  return namesOn(pitch, mode).reduce((a, b) => (total(b) < total(a) ? b : a));
}
/** The same key, called like these chords are written: C♯ major for "C♯ F♯ G♯", although it is mostly D♭ major. */
export function keyFor({ tonic, mode }: Key, chords: readonly Chord[]): Key {
  const kept = (key: Key) => chords.filter((c) => chordOf(key, slotOf(key, c)).root === c.root).length;
  return namesOn(pitchOf(tonic), mode).reduce((a, b) => (kept(b) > kept(a) ? b : a));
}

/** Diminished chords lead a half step up: ♯i°7 to ii. */
const leadsUp = ({ formula }: ChordType) => formula.includes('♭3') && formula.includes('♭5');
/** A name that only a key with this note would give it, or notes with double signs, which dim7 chords just have. */
const isHard = ({ root, notes, type }: Chord) => isOdd(root) || (!leadsUp(type) && notes.some((n) => /𝄪|♭♭/u.test(n)));
/** The chord on this step, spelled in the key. One from outside that would be hard to read has the name that the Harmonizer gives it: F, and not E♯, in C♯ minor. */
export function chordOf(key: Key, { degree, type, bass }: Slot): Chord {
  const usual = chordAt(key, degree, type);
  const c = isHard(usual) && !keyNotes(key).includes(usual.root) ? spelledIn(key, usual) : usual;
  return bass ? over(c, (pitchOf(key.tonic) + semitonesOf(bass)) % 12) : c;
}
/** How a note is counted from the home note, for each half step between them. Of two ways the first is the usual one. */
const WAYS: readonly (readonly Degree[])[] = [['1'], ['♭2', '♯1'], ['2'], ['♭3', '♯2'], ['3', '♭4'], ['4'], ['♯4', '♭5'], ['5'], ['♭6', '♯5'], ['6'], ['♭7', '♯6'], ['7']];
/** The ways that make sense for a chord. Besides the usual one these are C♯m and D♯dim7 in C major, and D♭7 in A minor, which falls to C. */
function waysOf(type: ChordType, away: number): readonly Degree[] {
  const isMinor = type.formula.includes('♭3');
  const isDominant = !isMinor && type.formula.includes('♭7');
  const both = away === 6 || (away === 4 ? isDominant : leadsUp(type) || (away === 1 && isMinor));
  return both ? WAYS[away] : WAYS[away].slice(0, 1);
}
const isNamed = (tonic: NoteName, degree: Degree, note: NoteName): boolean => {
  try {
    return noteAt(tonic, degree) === note;
  } catch {
    return false; // it would need three signs
  }
};
/** As it is written, if it can be counted like that. */
function degreeOf({ tonic }: Key, note: NoteName, ways: (away: number) => readonly Degree[], otherwise = note): Degree {
  const all = ways((pitchOf(note) - pitchOf(tonic) + 12) % 12);
  return [note, otherwise].flatMap((name) => all.find((degree) => isNamed(tonic, degree, name)) ?? [])[0] ?? all[0];
}
export const slotOf = (key: Key, c: Chord): Slot => ({
  degree: degreeOf(key, c.root, (away) => waysOf(c.type, away), spelledIn(key, c).root),
  type: c.type.id,
  ...(c.bass ? { bass: degreeOf(key, c.bass.note, (away) => WAYS[away]) } : {}),
});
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
