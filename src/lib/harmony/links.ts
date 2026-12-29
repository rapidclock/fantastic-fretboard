/** Addresses inside Chord Lookup, so that any page can lead to a chord, and a chord can be shared. */
import { to } from '../url';
import { chord, chordType, type Chord } from './chords';
import type { NoteName } from './notes';
import type { Frets } from './shapes';

const PLAIN: Record<string, string> = { '♭': 'b', '♯': 's', '𝄪': 'ss' };
const PAGE = '/tools/chord-lookup/';
const plain = (note: NoteName): string => note.replace(/[♭♯𝄪]/gu, (s) => PLAIN[s]);
const signed = (letter: string, sign: string): NoteName => letter + ({ b: '♭', bb: '♭♭', s: '♯', ss: '𝄪' }[sign] ?? '');

/** "#chord=Cs-m7" for C♯m7. */
export const chordHash = (c: Pick<Chord, 'root' | 'type'>): string => `#chord=${plain(c.root)}-${c.type.id}`;
export const chordLink = (c: Pick<Chord, 'root' | 'type'>): string => to(PAGE) + chordHash(c);
/** "#notes=x-3-2-0-1-0". */
export const notesHash = (frets: Frets): string => `#notes=${frets.map((f) => f ?? 'x').join('-')}`;

export function chordFromHash(hash: string): Chord | null {
  const [, letter, sign, id] = /^#chord=([A-G])(bb?|ss?|)-(\w+)$/.exec(hash) ?? [];
  if (!letter) return null;
  try {
    return chord(signed(letter, sign), chordType(id));
  } catch {
    return null;
  }
}
export function notesFromHash(hash: string, lastFret: number): Frets | null {
  const cells = /^#notes=((?:x|\d{1,2})(?:-(?:x|\d{1,2})){5})$/.exec(hash)?.[1].split('-');
  if (!cells) return null;
  const frets = cells.map((c) => (c === 'x' ? null : Number(c)));
  return frets.every((f) => f == null || f <= lastFret) ? frets : null;
}
