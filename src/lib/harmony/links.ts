/** Addresses of chords, scales and arpeggios, so that any page can lead to them, and they can be shared. */
import { to } from '../url';
import { chord, chordType, over, type Chord } from './chords';
import { pitchOf, type NoteName } from './notes';
import type { Frets } from './shapes';

const PLAIN: Record<string, string> = { '♭': 'b', '♯': 's', '𝄪': 'ss' };
const PAGE = '/tools/chord-lookup/';
const plain = (note: NoteName): string => note.replace(/[♭♯𝄪]/gu, (s) => PLAIN[s]);
const signed = (letter: string, sign: string): NoteName => letter + ({ b: '♭', bb: '♭♭', s: '♯', ss: '𝄪' }[sign] ?? '');

/** "#chord=Cs-m7" for C♯m7, "#chord=D-maj-Fs" for D/F♯. */
export const chordHash = (c: Pick<Chord, 'root' | 'type' | 'bass'>): string => `#chord=${plain(c.root)}-${c.type.id}${c.bass ? `-${plain(c.bass.note)}` : ''}`;
export const chordLink = (c: Pick<Chord, 'root' | 'type' | 'bass'>): string => to(PAGE) + chordHash(c);
/** "#notes=x-3-2-0-1-0". */
export const notesHash = (frets: Frets): string => `#notes=${frets.map((f) => f ?? 'x').join('-')}`;

export function chordFromHash(hash: string): Chord | null {
  const [, letter, sign, id, low, lowSign] = /^#chord=([A-G])(bb?|ss?|)-(\w+)(?:-([A-G])(bb?|ss?|))?$/.exec(hash) ?? [];
  if (!letter) return null;
  try {
    const c = chord(signed(letter, sign), chordType(id));
    return low ? over(c, pitchOf(signed(low, lowSign))) : c;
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

/** The Theory pages that show patterns, and what their addresses call them. */
const PATTERN_PAGES = { scale: '/theory/scales/', arpeggio: '/theory/arpeggios/', chart: '/theory/chord-chart/' };
export type PatternPage = keyof typeof PATTERN_PAGES;
/** "#scale=minor-pentatonic" for the pattern, "#scale=A-minor-pentatonic" in a key. */
export const patternHash = (page: PatternPage, key: NoteName | null, id: string): string => `#${page}=${[key && plain(key), id].filter(Boolean).join('-')}`;
export const patternLink = (page: PatternPage, key: NoteName | null, id: string): string => to(PATTERN_PAGES[page]) + patternHash(page, key, id);
export function patternFromHash(page: PatternPage, hash: string, ids: readonly string[]): { key: NoteName | null; id: string } | null {
  const [, name, letter, sign, id] = /^#(\w+)=(?:([A-G])(bb?|ss?|)(?:-|$))?([a-z0-9-]*)$/.exec(hash) ?? [];
  if (name !== page || !ids.includes(id)) return null;
  return { key: letter ? signed(letter, sign) : null, id };
}
