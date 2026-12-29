/**
 * Where the roots of a progression sit around its home note, on the three
 * lowest strings. It has no fret numbers: slide it along the neck and it fits
 * every key. Frets on both sides of the home note are shown.
 */
import type { Progression } from '../../data/progressions';
import { midiAt } from '../theory';
import { changesOf } from './related';
import { toneOf, romanFace, escape } from './strip';
import { chordKey, type Numeral } from './roman';

/** Low E, A and D. */
export const ROOT_STRINGS = [0, 1, 2];
export const REACH = 5; // frets shown on each side of the home note

export interface Root {
  string: number;
  /** Frets above (or below) the home note on the low E string. */
  fret: number;
  chord: Numeral;
}

/** Each chord of the progression once, in the order it first comes. */
export function chordsOnce(progression: Progression): Numeral[] {
  const seen = new Set<string>();
  return changesOf(progression).filter((chord) => !seen.has(chordKey(chord)) && seen.add(chordKey(chord)));
}

export function rootsOf(progression: Progression): Root[] {
  const chords = chordsOnce(progression);
  return ROOT_STRINGS.flatMap((string) =>
    Array.from({ length: REACH * 2 + 1 }, (_, i) => i - REACH).flatMap((fret) => {
      const above = (((midiAt(string, fret) - midiAt(0, 0)) % 12) + 12) % 12;
      return chords.filter((chord) => chord.semitones === above).map((chord) => ({ string, fret, chord }));
    }));
}

export function rootsHtml(progression: Progression): string {
  const roots = rootsOf(progression);
  const names = ['E', 'A', 'D'];
  const rows = [...ROOT_STRINGS].reverse().map((string) => {
    const cells = Array.from({ length: REACH * 2 + 1 }, (_, i) => i - REACH).map((fret) => {
      const here = roots.filter((root) => root.string === string && root.fret === fret);
      if (!here.length) return '<span class="fret"></span>';
      // IV and iv share a root, so they share a dot
      const names = here.map(({ chord }) => `<span>${escape(romanFace(chord).main)}</span>`).join('');
      const keys = here.map(({ chord }) => chordKey(chord)).join(' ');
      return `<span class="fret"><b class="root ${toneOf(here[0].chord, progression)}${here.length > 1 ? ' both' : ''}" data-key="${keys}">${names}</b></span>`;
    }).join('');
    return `<span class="string"><span class="name">${names[string]}</span>${cells}</span>`;
  }).join('');
  return `<div class="roots" role="img" aria-label="${escape(sayRoots(progression))}">${rows}</div>`;
}

function sayRoots(progression: Progression): string {
  const nearest = chordsOnce(progression).filter((chord) => chord.semitones).map((chord) => {
    const spot = rootsOf(progression)
      .filter((root) => root.chord === chord || chordKey(root.chord) === chordKey(chord))
      .filter((root) => root.string < 2)
      .sort((a, b) => Math.abs(a.fret) - Math.abs(b.fret))[0];
    const side = spot.fret === 0 ? 'same fret' : `${Math.abs(spot.fret)} fret${Math.abs(spot.fret) === 1 ? '' : 's'} ${spot.fret > 0 ? 'higher' : 'lower'}`;
    return `${romanFace(chord).main}: ${spot.string ? 'A' : 'low E'} string, ${side}`;
  });
  return `Roots seen from the home note on the low E string. ${nearest.join('. ')}.`;
}
