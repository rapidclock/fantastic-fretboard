/** What the band plays from: the chords of the chart, laid out bar by bar. */
import type { Chord } from '../harmony/chords';
import type { Key } from '../harmony/keys';
import { pitchOf } from '../harmony/notes';
import type { Shape } from '../harmony/shapes';
import { midiAt } from '../theory';
import { gripFor } from './guitar';
import { aroundOf, type Tile } from './jam';
import type { Held, Part } from './parts';
import { styleOf, type Style } from './styles';
import { timeOf, type Signature } from './times';
import { nameFor, shapesForLoop } from './voices';

/** Plain data, because it goes to the sound's own thread. */
export interface Song {
  time: Signature;
  style: Style;
  bars: readonly (readonly Part[])[];
}

export const held = ({ frets }: Pick<Shape, 'frets'>): Held[] => frets.flatMap((fret, string) => (fret == null ? [] : [{ string, fret, midi: midiAt(string, fret) }]));
/** The chord's own notes and the key's others: what the neck shows while it sounds. */
export const fitting = (key: Key, c: Chord): ReadonlySet<number> => new Set([...c.notes, ...aroundOf(key, {}, c, 'scale')].map(pitchOf));

/** Styles whose guitar plays further up the neck. */
const MIDDLE: readonly Style[] = ['jazz', 'jazz3', 'soul'];

export function songFor(list: readonly Tile[], bars: number, style: Style, key: Key): Song {
  const time = timeOf(styleOf(style).time);
  const loop = list.flatMap((t) => t.chord ?? []);
  const shapes = loop.length ? shapesForLoop(loop, MIDDLE.includes(style) ? 'middle' : 'low') : new Map<string, Shape>();
  const parts: Part[][] = Array.from({ length: bars }, () => []);
  /** The first full bar of the chord, counting the boxes before that have the same one. */
  let began = 0;
  list.forEach(({ chord, at, beats }, i) => {
    if (!chord) return;
    const before = list[i - 1]?.chord;
    if (!before || nameFor(before) !== nameFor(chord)) began = Math.ceil(at / time.beats);
    const grip = gripFor(style, chord, held(shapes.get(nameFor(chord))!));
    const fits = fitting(key, chord);
    const end = at + beats;
    for (let from = at; from < end; ) {
      const bar = Math.floor(from / time.beats);
      const to = Math.min((bar + 1) * time.beats, end);
      parts[bar].push({ at: from - bar * time.beats, beats: to - from, chord, bar, since: Math.max(0, bar - began), fits, grip, then: to < end ? chord : list[(i + 1) % list.length].chord });
      from = to;
    }
  });
  return { time, style, bars: parts };
}
/** Where the band's guitar plays, to load those notes before they are due. */
export const spotsIn = (song: Song): Held[] => song.bars.flatMap((parts) => parts.flatMap((p) => p.grip));
