/** A song as the Harmonizer has it: places side by side, each with a chord, the notes of a tune over it, or both. */
import type { Chord } from '../harmony/chords';
import { pitchOf } from '../harmony/notes';
import { LAST_FRET, pitchClassAt, type PitchClass } from '../theory';
import { chordFor, chordsFromHash, MOST_CHORDS, shortFor } from './address';
import { startingWay, waysOf, type Way } from './ways';

/** A spot on the neck: a string, low E first, and a fret. */
export type Spot = readonly [string: number, fret: number];
export interface Place {
  /** The chord, and the shape it is played in. */
  way: Way | null;
  notes: readonly Spot[];
}
export interface Song {
  places: readonly Place[];
  /** The place that is being worked on. */
  open: number;
}
export const MOST_NOTES = 8;
export const EMPTY: Place = { way: null, notes: [] };
export const isEmpty = (p: Place): boolean => !p.way && !p.notes.length;
export const chordsIn = (places: readonly Place[]): Chord[] => places.flatMap((p) => p.way?.chord ?? []);
/** The notes of a place, each once, in the order in which they were pressed. */
export const pitchesOf = (p: Place): PitchClass[] => [...new Set(p.notes.map(([s, f]) => pitchClassAt(s, f)))];

/** Chords in a row, each near the one before it on the neck. */
export function songOf(chords: readonly Chord[], goesOn = false): Song {
  const places: Place[] = [];
  for (const c of chords) places.push({ way: startingWay(c, places[places.length - 1]?.way?.shape.frets ?? null), notes: [] });
  if (goesOn || !places.length) places.push(EMPTY);
  return { places, open: places.length - 1 };
}

const sameNote = (a: Chord, b: Chord, of: (c: Chord) => string) => pitchOf(of(a)) === pitchOf(of(b));
/** The same chords in the same order, under whatever names. */
export const sameChords = (a: readonly Chord[], b: readonly Chord[]): boolean =>
  a.length === b.length && a.every((c, i) => c.type.id === b[i].type.id && sameNote(c, b[i], (o) => o.root) && sameNote(c, b[i], (o) => o.bass?.note ?? o.root));

/* What is kept for the next visit: "1/C-maj:x32010:.G-m:355333:534a" has C and Gm, with fret 3 and fret 10 of the two highest strings over the Gm, which is open. */

const one = (fret: number | null): string => fret?.toString(36) ?? 'x';
export const written = ({ places, open }: Song): string =>
  `${open}/${places.map(({ way, notes }) => [way ? shortFor(way.chord) : '', way?.shape.frets.map(one).join('') ?? '', notes.map(([s, f]) => `${s}${one(f)}`).join('')].join(':')).join('.')}`;

export function songFrom(text: string): Song | null {
  // from before shapes and tunes were kept: "#chords=C-maj.G-m", or "#key=C-major&chords=C-maj.G-m"
  const old = text.startsWith('#') && chordsFromHash(text.replace(/^#key=[\w-]+&/, '#'));
  if (old) return songOf(old.chords);
  const [, open, list] = /^(\d+)\/([\w:.-]+)$/.exec(text) ?? [];
  if (!list) return null;
  const places: Place[] = [];
  for (const place of list.split('.').slice(0, MOST_CHORDS)) {
    const [short, frets = '', tune = ''] = place.split(':');
    const c = short ? chordFor(short) : null;
    if (short && !c) return null;
    const notes = (tune.match(/../g) ?? []).map(([s, f]): Spot => [Number(s), parseInt(f, 36)]);
    if (notes.length > MOST_NOTES || !notes.every(([s, f]) => s < 6 && f <= LAST_FRET)) return null;
    const before = places[places.length - 1]?.way?.shape.frets ?? null;
    const way = c && (waysOf(c, null).turns.flatMap((t) => t.ways).find((w) => w.shape.frets.map(one).join('') === frets && sameChords([w.chord], [c])) ?? startingWay(c, before));
    places.push({ way, notes });
  }
  return places[Number(open)] ? { places, open: Number(open) } : null;
}
