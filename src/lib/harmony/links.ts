/** Addresses of chords, scales and arpeggios, so that any page can lead to them, and they can be shared. */
import { to } from '../url';
import { chord, chordOn, chordType, over, type Chord, type ChordType } from './chords';
import { pitchOf, type NoteName } from './notes';
import type { Frets } from './shapes';

const PLAIN: Record<string, string> = { '♭': 'b', '♯': 's', '𝄪': 'ss' };
const PAGE = '/tools/chord-lookup/';
const plain = (note: NoteName): string => note.replace(/[♭♯𝄪]/gu, (s) => PLAIN[s]);
const signed = (letter: string, sign: string): NoteName => letter + ({ b: '♭', bb: '♭♭', s: '♯', ss: '𝄪' }[sign] ?? '');

/** What addresses call the two ways to look at a chord. */
export type ChordView = 'chord' | 'inversions';
/** "#chord=Cs-m7" for C♯m7, "#chord=D-maj-Fs" for D/F♯, "#inversions=D-maj-Fs" for the same among its inversions. */
export const chordHash = (c: Pick<Chord, 'root' | 'type' | 'bass'>, view: ChordView = 'chord'): string => `#${view}=${plain(c.root)}-${c.type.id}${c.bass ? `-${plain(c.bass.note)}` : ''}`;
export const chordLink = (c: Pick<Chord, 'root' | 'type' | 'bass'>): string => to(PAGE) + chordHash(c);
/** "#notes=x-3-2-0-1-0". */
export const notesHash = (frets: Frets): string => `#notes=${frets.map((f) => f ?? 'x').join('-')}`;

/** The chord on this root. A few can't be written from there: A𝄪m6 would need a note with three sharps, so it is Bm6. */
function chordFrom(root: NoteName, type: ChordType): Chord {
  try {
    return chord(root, type);
  } catch {
    return chordOn(pitchOf(root), type);
  }
}
export function chordFromHash(hash: string, view: ChordView = 'chord'): Chord | null {
  const [, name, letter, sign, id, low, lowSign] = /^#(chord|inversions)=([A-G])(bb?|ss?|)-(\w+)(?:-([A-G])(bb?|ss?|))?$/.exec(hash) ?? [];
  if (name !== view) return null;
  try {
    const c = chordFrom(signed(letter, sign), chordType(id));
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

/** "#map=A" for the Interval Map from A, "#map=A-0.4.7" with only some of its twelve steps, "#map=generic" for any root. */
export const mapHash = (key: NoteName | null, shown: readonly number[]): string => `#map=${key ? plain(key) : 'generic'}${shown.length < 12 ? `-${shown.join('.')}` : ''}`;
export const mapLink = (key: NoteName | null, shown: readonly number[]): string => to('/tools/interval-map/') + mapHash(key, shown);
export function mapFromHash(hash: string): { key: NoteName | null; shown: number[] } | null {
  const [all, letter, sign, steps] = /^#map=(?:generic|([A-G])(b|s|))(?:-((?:\d+(?:\.\d+)*)?))?$/.exec(hash) ?? [];
  if (!all) return null;
  const shown = steps === undefined ? Array.from({ length: 12 }, (_, i) => i) : [...new Set(steps.split('.').filter(Boolean).map(Number))];
  return shown.every((i) => i < 12) ? { key: letter ? signed(letter, sign) : null, shown } : null;
}

/** "#interval=C-3" for three half steps up from C on the Intervals page, "#pair=E-C" for its two notes E and C. */
export const intervalHash = (root: NoteName, semis: number): string => `#interval=${plain(root)}-${semis}`;
export const pairHash = (from: NoteName, to: NoteName): string => `#pair=${plain(from)}-${plain(to)}`;
export function intervalFromHash(hash: string): { root: NoteName; semis: number } | { from: NoteName; to: NoteName } | null {
  const [, letter, sign, semis] = /^#interval=([A-G])(b|s|)-(\d{1,2})$/.exec(hash) ?? [];
  if (letter) return Number(semis) <= 24 ? { root: signed(letter, sign), semis: Number(semis) } : null;
  const [, low, lowSign, high, highSign] = /^#pair=([A-G])(b|s|)-([A-G])(b|s|)$/.exec(hash) ?? [];
  return low ? { from: signed(low, lowSign), to: signed(high, highSign) } : null;
}

/** "#progression=I-V-vi-IV&key=G&bpm=100" for one of the site's progressions in Jam Mode. */
export const jamHash = (progression: string, home: NoteName, bpm: number): string => `#progression=${progression}&key=${plain(home)}&bpm=${bpm}`;
export const jamLink = (progression: string, home: NoteName, bpm: number): string => to('/tools/jam-mode/') + jamHash(progression, home, bpm);
export function jamFromHash(hash: string): { progression: string; home: NoteName; bpm: number } | null {
  const [, progression, letter, sign, bpm] = /^#progression=([\w-]+)&key=([A-G])(b|s|)&bpm=(\d{2,3})$/.exec(hash) ?? [];
  return progression ? { progression, home: signed(letter, sign), bpm: Number(bpm) } : null;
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
