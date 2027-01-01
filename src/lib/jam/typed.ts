/** Chords that someone types: "Am F C G", or "C-G Am-F" with two to a bar. */
import { CHORD_TYPES, chord, over, type Chord } from '../harmony/chords';
import { guessKeys } from '../harmony/guess-key';
import { pitchOf } from '../harmony/notes';
import { MOST_BARS, keyFor, shared, slotOf } from './jam';
import type { Tune } from './text';

/** People write one kind of chord in many ways, such as Cm7, Cmin7, CMI7 and C-7, or Cmaj7, CMaj7, CM7 and CΔ. This makes one of them. */
const ALIKE: readonly (readonly [RegExp, string])[] = [
  [/[()]/g, ''],
  [/[Δ△](?=9|11|13)/, 'maj'],
  [/[Δ△]7?/, 'maj7'],
  [/^(?:min|mi|-|−)/i, 'm'],
  [/maj|ma(?=\d|$)/i, 'maj'],
  [/M(?=\d|$)/, 'maj'],
  [/^[oº°]/, 'dim'],
  [/^ø7?/, 'm7♭5'],
  [/^\+/, 'aug'],
  [/7\+$/, '7♯5'],
  [/(\d)\+(?=\d)/, '$1♯'],
  [/(\d)-(?=\d)/, '$1♭'],
  [/69$/, '6/9'],
  [/^dom/, ''],
  [/add2$/, 'add9'],
  [/add4$/, 'add11'],
  [/sus$/, 'sus4'],
];
const plainly = (kind: string): string => ALIKE.reduce((text, [from, to]) => text.replace(from, to), kind);
/** What can follow the root, for each kind of chord. Where two kinds are written alike, the one that is listed first has it. */
const ENDINGS = new Map([...CHORD_TYPES].reverse().flatMap((t) => [t.symbol, ...t.also].map((kind) => [plainly(kind), t.id] as const)));
ENDINGS.set('', 'maj');

/** With signs in place of # and b. Safari before 16.4 can't read a page's script that looks back with (?<=). */
const signed = (s: string): string => s.replace(/#/g, '♯').replace(/([A-G\d(m])b/g, '$1♭');
/** "Am7", "f#m", "Bb7", "C/E", "g/b". */
export function readChord(word: string): Chord | null {
  const text = signed(word.replace(/^[a-g]|\/[a-g](?=[#b♯♭]?$)/g, (note) => note.toUpperCase()));
  const [, root, rest, low] = /^([A-G][♯♭]?)([^/]*(?:\/9)?)(?:\/([A-G][♯♭]?))?$/u.exec(text) ?? [];
  const id = root && ENDINGS.get(plainly(rest));
  if (!id) return null;
  try {
    const c = chord(root, id);
    return low ? over(c, pitchOf(low)) : c;
  } catch {
    return null; // it would need a note with three signs
  }
}
/**
 * Chords in a line, one for each bar. Up to four with a dash or a + between them share a bar,
 * but in "Am-F-C-G" and "Am – F – C – G" the dashes stand for the spaces. Null unless all of it is chords.
 */
function barsIn(text: string): Chord[][] | null {
  const words = text.trim().replace(/\s+[-–—−]\s+|\s*(?:->|→|>)\s*/g, ' ').split(/[\s,|]+/).filter(Boolean);
  const bars = words.map((word) => {
    const one = readChord(word);
    return one ? [one] : word.split(/[-–—−+](?=[A-Ga-g])/).map((part) => (part ? readChord(part) : null));
  });
  if (!bars.every((bar): bar is Chord[] => bar.every(Boolean))) return null;
  return bars.length === 1 ? bars[0].map((c) => [c]) : bars.some((bar) => bar.length > 4) ? null : bars;
}
/** They are chords, but for more bars than there can be. */
export const isTooLong = (text: string): boolean => (barsIn(text)?.length ?? 0) > MOST_BARS;
/** The loop that someone has typed. */
export function readLine(text: string): Pick<Tune, 'jam' | 'home'> | null {
  const bars = barsIn(text);
  if (!bars || bars.length > MOST_BARS || bars.flat().length < 2) return null;
  const key = keyFor(guessKeys(bars.flat())[0], bars.flat());
  return { jam: { mode: key.mode, per: 4, bars: bars.map((bar) => shared(bar.map((c) => slotOf(key, c)), 4)) }, home: key.tonic };
}
