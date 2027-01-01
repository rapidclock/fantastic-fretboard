/** Chords that someone types: "Am F C G", or "C-G Am-F" with two to a bar. */
import { CHORD_TYPES, chord, over, type Chord } from '../harmony/chords';
import { guessKeys } from '../harmony/guess-key';
import { pitchOf } from '../harmony/notes';
import { MOST_BARS, shared, slotOf, type Jam } from './jam';

/** What can follow the root, for each kind of chord. Where two kinds are written alike, the one that is listed first has it. */
const ENDINGS = new Map<string, string>();
for (const t of [...CHORD_TYPES].reverse()) for (const s of [t.symbol, ...t.also]) ENDINGS.set(s, t.id);
ENDINGS.set('', 'maj');

/** With signs in place of # and b. Safari before 16.4 can't read a page's script that looks back with (?<=). */
const signed = (s: string): string => s.replace(/#/g, '♯').replace(/([A-G\d(m])b/g, '$1♭');
/** "Am7", "f#m", "Bb7", "C/E". */
export function readChord(word: string): Chord | null {
  const text = signed(word[0].toUpperCase() + word.slice(1));
  const [, root, rest, low] = /^([A-G][♯♭]?)([^/]*(?:\/9)?)(?:\/([A-G][♯♭]?))?$/u.exec(text) ?? [];
  const id = root && ENDINGS.get(rest);
  if (!id) return null;
  try {
    const c = chord(root, id);
    return low ? over(c, pitchOf(low)) : c;
  } catch {
    return null; // it would need a note with three signs
  }
}
/** Chords in a line, one for each bar. Up to four with a dash or a + between them share a bar. Null unless all of it is chords. */
function barsIn(text: string): Chord[][] | null {
  const bars = text.trim().split(/[\s,|]+/).filter(Boolean).map((words) => words.split(/[-+](?=[A-Ga-g])/).map((word) => (word ? readChord(word) : null)));
  return bars.some((bar) => bar.length > 4 || bar.some((c) => !c)) ? null : (bars as Chord[][]);
}
/** They are chords, but for more bars than there can be. */
export const isTooLong = (text: string): boolean => (barsIn(text)?.length ?? 0) > MOST_BARS;
/** The loop that someone has typed. */
export function readLine(text: string): { jam: Jam; home: number } | null {
  const bars = barsIn(text);
  if (!bars || bars.length > MOST_BARS || bars.flat().length < 2) return null;
  const [key] = guessKeys(bars.flat());
  return { jam: { mode: key.mode, per: 4, bars: bars.map((bar) => shared(bar.map((c) => slotOf(key, c)), 4)) }, home: pitchOf(key.tonic) };
}
