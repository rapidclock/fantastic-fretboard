/**
 * The chords of the jam. A box is as wide as it is long: a bar is a quarter of the
 * row, and a chord of one beat a quarter of that. Its dashes are the beats, so they
 * show the time signature and how long the chord lasts. A chord that goes on over the
 * next bar makes one wide box with it. Where the bass and the guitar rest the box is empty.
 */
import { spokenChord, symbolOf, type Chord } from '../harmony/chords';
import { spoken } from '../harmony/notes';
import { MOST_BARS, romanFor, toneOf, type Tile } from './jam';
import { edgeOf, goesOn, type Session } from './session';
import { lasting, type Signature } from './times';

/** More dashes than this in a box are too fine to read: then a beat gets one, and not each of its eighths. */
const FINE = 12;
/** Dashes for each beat of this box. */
export const dashesIn = (beats: number, { inside }: Signature): number => (beats * inside > FINE ? 1 : inside);
function dashes({ at, beats }: Tile, time: Signature): string {
  const each = dashesIn(beats, time);
  const beat = each > 1 ? `<span>${'<i></i>'.repeat(each)}</span>` : '<i></i>';
  let html = '';
  for (let from = at; from < at + beats; ) {
    const n = Math.min(at + beats, (Math.floor(from / time.beats) + 1) * time.beats) - from;
    html += `<span style="flex:${n}">${beat.repeat(n)}</span>`;
    from += n;
  }
  return html;
}

/** A chord's name in parts, because only the first one is large: "B♭m", "7♭5" and "E♭" for B♭m7♭5/E♭. */
export function partsOf(c: Chord): { main: string; tail: string; bass: string } {
  const bass = c.bass?.note ?? '';
  const kind = symbolOf(c).slice(c.root.length, bass ? -bass.length - 1 : undefined);
  const minor = /^m(?!aj)/.test(kind) ? 'm' : '';
  return { main: c.root + minor, tail: kind.slice(minor.length), bass };
}
export function nameHtml(c: Chord): string {
  const { main, tail, bass } = partsOf(c);
  return `${main}${tail ? `<small>${tail}</small>` : ''}${bass ? `<small>/${bass}</small>` : ''}`;
}

/* How wide the letters are, in parts of their size, so that a long name gets just as small as it has to: names, their small ends, and numerals. */
const NAME: Record<string, number> = { A: 0.761, B: 0.71, C: 0.706, D: 0.703, E: 0.593, F: 0.552, G: 0.729, m: 1.014, '♯': 0.5, '♭': 0.472 };
const ENDING: Record<string, number> = { A: 0.73, B: 0.681, C: 0.679, D: 0.671, E: 0.577, F: 0.537, G: 0.701, 1: 0.566, 2: 0.614, 3: 0.619, 4: 0.61, 5: 0.607, 6: 0.613, 7: 0.553, 9: 0.612, m: 0.969, a: 0.665, j: 0.304, d: 0.667, i: 0.291, s: 0.655, u: 0.653, g: 0.671, b: 0.666, '♯': 0.5, '♭': 0.472, '/': 0.465, '(': 0.36, ')': 0.362 };
const NUMERAL: Record<string, number> = { I: 0.28, V: 0.765, i: 0.26, v: 0.577, 1: 0.401, 2: 0.586, 3: 0.598, 4: 0.659, 5: 0.605, 6: 0.636, 7: 0.604, 9: 0.636, m: 0.969, a: 0.627, j: 0.266, d: 0.627, s: 0.537, u: 0.62, g: 0.61, b: 0.627, '♯': 0.5, '♭': 0.472, '/': 0.319, '(': 0.305, ')': 0.305, ø: 0.617, '°': 0.471, '+': 0.582 };
const widthOf = (text: string, letters: Record<string, number>) => [...text].reduce((sum, c) => sum + (letters[c] ?? 0.65), 0);

/** "Bar 3, beat 2". */
export const placeIn = (beat: number, perBar: number): string => `bar ${Math.floor(beat / perBar) + 1}${beat % perBar ? `, beat ${(beat % perBar) + 1}` : ''}`;

const PLUS = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 3v14M3 10h14" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>';
export interface Layout {
  /** Bars in a row, and how many of them a row has room for. */
  perRow: number;
  columns: number;
}
/** Each bar with its boxes, and while the chords are being changed the place for the next one. */
export function chartHtml({ key, time, editing, shown: jam, tiles: all }: Session, { perRow, columns }: Layout, tiles = all): string {
  const box = (t: Tile, i: number) => {
    const where = placeIn(t.at, time.beats);
    const how = lasting(t.beats, time.beats);
    const again = goesOn(tiles, i - 1);
    const look = [
      t.slot ? toneOf(key, jam, t.slot) : 'rest',
      again && 'again',
      again && t.bar % perRow && 'joined',
      goesOn(tiles, i) && (t.bar + 1) % perRow && 'goes',
      editing && edgeOf(tiles, i, 'start') >= 0 && 'starts',
      editing && edgeOf(tiles, i, 'end') >= 0 && 'ends',
      t.len / jam.per / columns < 0.2 && 'part',
    ].filter(Boolean).join(' ');
    const roman = t.slot ? romanFor(key, t.slot) : 'Rest';
    const { main, tail, bass } = t.chord ? partsOf(t.chord) : { main: '', tail: '', bass: '' };
    const long = t.chord ? widthOf(main, NAME) + 0.62 * widthOf(tail + (bass && `/${bass}`), ENDING) : 1;
    const style = `grid-column:span ${t.len};--share:${(t.len / jam.per / columns).toFixed(4)};--long:${long.toFixed(3)};--says:${widthOf(roman, NUMERAL).toFixed(3)}`;
    const said = `${where[0].toUpperCase()}${where.slice(1)}: ${t.chord ? `${spokenChord(t.chord)}, ${spoken(roman)}` : 'rest'}, ${how}`;
    return `<button type="button" class="cell ${look}" tabindex="-1" data-bar="${t.bar}" data-from="${t.from}" style="${style}"><span class="sr-only">${said}</span>${t.chord ? `<b aria-hidden="true">${nameHtml(t.chord)}</b>` : ''}<em aria-hidden="true">${roman}</em><span class="beats" aria-hidden="true">${dashes(t, time)}</span></button>`;
  };
  const place = (b: number) => `${Math.floor(b / perRow) + 1} / ${(b % perRow) + 1}`;
  const n = jam.bars.length;
  let i = 0;
  let html = '';
  for (let b = 0; b < n; b++) {
    html += `<div class="one" style="grid-area:${place(b)};--per:${jam.per}">`;
    for (; tiles[i]?.bar === b; i++) html += box(tiles[i], i);
    html += '</div>';
  }
  if (!editing && n) return html;
  // the place for the next chord stands right behind the last bar, in a narrow column of its own if the row is full
  return `${html}<button type="button" class="cell plus${n ? '' : ' first'}" tabindex="-1" data-bar="${n}" data-from="0"${n < MOST_BARS ? '' : ' aria-disabled="true"'} style="grid-area:${n ? `${Math.ceil(n / perRow)} / ${((n - 1) % perRow) + 2}` : '1 / 1'}"><span class="sr-only">Add a chord</span>${PLUS}</button>`;
}
