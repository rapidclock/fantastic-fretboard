/**
 * Draws a progression as a strip, four bars to a row. A chord is as wide as it
 * is long, so the shape of the strip is the rhythm of the loop.
 */
import type { Progression } from '../../data/progressions';
import { barsOf } from './related';
import { isHome, isInKey, romanName, seventhName, type Numeral } from './roman';

/** Every bar is twelve units wide, so that it splits evenly into two, three or four chords. */
export const BAR = 12;
const BARS_PER_ROW = 4;

export interface Span {
  chord: Numeral;
  /** First unit, counted from the start of the progression. */
  start: number;
  units: number;
}

/** Chords with their lengths. A chord that is held keeps one cell, but never runs over the end of a row. */
export function spansOf(progression: Progression): Span[] {
  const spans: Span[] = [];
  let at = 0;
  for (const bar of barsOf(progression)) {
    for (const chord of bar) {
      const last = spans.at(-1);
      const units = BAR / bar.length;
      if (last && last.chord.text === chord.text && at % (BAR * BARS_PER_ROW)) last.units += units;
      else spans.push({ chord, start: at, units });
      at += units;
    }
  }
  return spans;
}

export const beatsOf = (units: number) => (units * 4) / BAR;

/** What to write in a cell. */
export interface Face {
  main: string;
  /** Set smaller: a seventh. */
  tail?: string;
  /** Set smaller, after a slash: the note in the bass. */
  bass?: string;
}

export const romanFace = (chord: Numeral): Face => ({
  main: romanName(chord),
  tail: seventhName(chord),
  bass: chord.bass,
});

const ORDINALS = ['', '1', '2', '3', '4', '5', '6', '7'];

/** A numeral as it is said aloud: "flat 7", "6 minor", "5 seventh over 7". */
export function spokenNumeral(chord: Numeral): string {
  const degree = (text: string) =>
    (text.startsWith('♭') ? 'flat ' : text.startsWith('♯') ? 'sharp ' : '') + ORDINALS[Number(text.at(-1))];
  const kind = { maj: '', m: ' minor', '7': ' seventh', m7: ' minor seventh', maj7: ' major seventh' }[chord.quality];
  return degree(chord.degree) + kind + (chord.bass ? ` over ${degree(chord.bass)}` : '');
}

export const escape = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const faceHtml = ({ main, tail, bass }: Face) =>
  `<b aria-hidden="true">${escape(main)}${tail ? `<small>${escape(tail)}</small>` : ''}${bass ? `<small class="bass">/${escape(bass)}</small>` : ''}</b>`;

export interface StripOptions {
  /** What each cell says. Roman numerals when left out. */
  face?: (chord: Numeral) => Face;
  /** A second, smaller line in each cell. */
  under?: (chord: Numeral) => Face;
  /** Makes each cell a button. This says its chord in words, for screen readers. */
  press?: (chord: Numeral) => string;
}

export const toneOf = (chord: Numeral, progression: Progression) =>
  isHome(chord) ? 'home' : progression.blues || isInKey(chord, progression.mode) ? 'in' : 'out';

const OUTSIDE = 'from outside the key';

/** The cells. Unless they are buttons they are hidden from screen readers, which get sayStrip instead. */
export function stripHtml(progression: Progression, { face = romanFace, under, press }: StripOptions = {}): string {
  const cells = spansOf(progression).map(({ chord, units }, i) => {
    const look = `class="cell ${toneOf(chord, progression)}${units < BAR ? ' part' : ''}" style="--u:${units};--bars:${Math.max(1, units / BAR)}" data-span="${i}"`;
    const says = `${faceHtml(face(chord))}${under ? `<i>${faceHtml(under(chord))}</i>` : ''}`;
    return press
      ? `<button type="button" ${look}><span class="sr-only">${escape(press(chord))}${toneOf(chord, progression) === 'out' ? `, ${OUTSIDE}` : ''}</span>${says}</button>`
      : `<span ${look}>${says}</span>`;
  }).join('');
  return press ? `<div class="strip big">${cells}</div>` : `<span class="strip" aria-hidden="true">${cells}</span>`;
}

/** The progression in words, one bar at a time where chords share a bar. */
export function sayStrip(progression: Progression, say: (chord: Numeral) => string = spokenNumeral): string {
  return spansOf(progression).map(({ chord, units }) => {
    const bars = units / BAR;
    return say(chord) + (toneOf(chord, progression) === 'out' ? ` ${OUTSIDE}` : '') + (bars > 1 ? ` for ${bars} bars` : '');
  }).join(', ');
}
