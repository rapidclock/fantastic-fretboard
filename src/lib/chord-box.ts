/**
 * A chord drawn the way songbooks do: strings run down the page, low E on the
 * left, and dots show where the fingers go. Small enough to have many on a page.
 */
import type { Degree, NoteName } from './harmony/notes';
import { tintAt } from './harmony/intervals';
import { barresOf, type Fingers, type Frets } from './harmony/shapes';
import { rootBox } from './neck';

export type BoxLabels = 'fingers' | 'degrees' | 'notes';
export interface BoxOptions {
  frets: Frets;
  fingers: Fingers;
  /** What each string plays. */
  voices: readonly ({ degree: Degree; note?: NoteName } | null)[];
  labels: BoxLabels;
  /** For a pattern in no particular key: no nut and no fret number. Frets then only count from each other, and may be negative. */
  moveable?: boolean;
  /** Notes that aren't in the shape, drawn hollow. */
  more?: readonly { string: number; fret: number; degree: Degree; note: NoteName }[];
  /** A pattern has no fret number: uses the room for that to draw the rest larger. */
  large?: boolean;
  /** Other frets to have in the drawing. It then shows more of the neck in the same space. */
  room?: readonly number[];
  /** The lowest note makes the inversion, so it gets the color of its interval. The strings that nobody plays are faint, because most of these shapes are small. */
  isInversion?: boolean;
  /** A shape over five frets takes no more height than the others, for a drawing with something below it that must not move. */
  isLevel?: boolean;
}

const GAP = 22;
const ROW = 27;
/** Room for a fret number, and as much on the other side, so that the neck is in the middle. */
const NUMBER = 31;
/** Room for no more than half a dot. */
const DOT = 15;
const TOP = 27;
const RADIUS = 10.2;
const MOST_ROWS = 8;
/** As many as most shapes need. */
const LEAST_ROWS = 4;

export function drawBox({ frets, fingers, voices, labels, moveable = false, large = false, more = [], room = [], isInversion = false, isLevel = false }: BoxOptions): string {
  const LEFT = moveable && large ? DOT : NUMBER;
  const WIDTH = 2 * LEFT + 5 * GAP;
  const rowsFor = (all: readonly (number | null)[]) => {
    const pressed = all.filter((f): f is number => f != null && (moveable || f > 0));
    const low = Math.min(...pressed, Infinity);
    const high = Math.max(...pressed, 0);
    const first = moveable ? low : high <= 4 ? 1 : low;
    return { first, rows: Math.max(LEAST_ROWS, high - first + 1) };
  };
  const own = rowsFor(frets);
  const nutToo = !moveable && own.first === 1 ? [1] : [];
  const all = rowsFor([...frets, ...room, ...nutToo]);
  // so many rows would be too small to read: only what is drawn then
  const { first, rows } = all.rows > MOST_ROWS ? rowsFor([...frets, ...more.map(({ fret }) => fret), ...nutToo]) : all;
  const x = (s: number) => LEFT + s * GAP;
  const y = (f: number) => TOP + (f - first + 0.5) * ROW;
  const bottom = TOP + rows * ROW;
  const nut = !moveable && first === 1;
  // more rows get smaller, so that the drawing keeps its height
  const width = (WIDTH * (bottom + 3)) / (TOP + (isLevel ? LEAST_ROWS : own.rows) * ROW + 3);

  let h = `<rect class="cb-wood" x="${LEFT - 5}" y="${TOP}" width="${5 * GAP + 10}" height="${rows * ROW}"/>`;
  for (let i = nut ? 1 : 0; i <= rows; i++) h += `<path class="cb-fret" d="M${LEFT - 5} ${TOP + i * ROW}h${5 * GAP + 10}"/>`;
  if (nut) h += `<rect class="cb-nut" x="${LEFT - 5}" y="${TOP - 4}" width="${5 * GAP + 10}" height="6" rx="1"/>`;
  else if (!moveable) h += `<text class="cb-number" x="${LEFT - RADIUS - 4}" y="${y(first) + 5}" text-anchor="end">${first}</text>`;
  for (let s = 0; s < 6; s++) h += `<path class="cb-string${isInversion && frets[s] == null ? ' cb-idle' : ''}" d="M${x(s)} ${TOP}V${bottom}" stroke-width="${2.6 - s * 0.32}"/>`;

  for (const [, fret, from, to] of barresOf({ frets, fingers }))
    if (moveable || fret) h += `<rect class="cb-barre" x="${x(from) - RADIUS}" y="${y(fret) - RADIUS}" width="${(to - from) * GAP + 2 * RADIUS}" height="${2 * RADIUS}" rx="${RADIUS}"/>`;

  const dot = (s: number, f: number, voice: BoxOptions['voices'][number], text: string, kind = '') => {
    const open = !moveable && !f;
    const cy = open ? TOP - 14.5 : y(f);
    const size = text.length > 2 ? 10.5 : text.length > 1 ? 12.5 : 14;
    const root = voice?.degree === '1';
    const r = open && !text ? 5.5 : RADIUS;
    h += `<g class="cb-dot${root ? ' cb-root' : ''}${open ? ' cb-open' : ''}${kind}" data-at="${s}-${f}">${root ? rootBox(x(s), cy, r) : `<circle cx="${x(s)}" cy="${cy}" r="${r}"/>`}${text && `<text x="${x(s)}" y="${cy + size * 0.35}" font-size="${size}" text-anchor="middle">${text}</text>`}</g>`;
  };
  const low = isInversion ? frets.findIndex((f) => f != null) : -1;
  frets.forEach((f, s) => {
    const voice = voices[s];
    const tint = s === low && voice && voice.degree !== '1' ? ` cb-low ${tintAt(voice.degree)}` : '';
    if (f != null) dot(s, f, voice, labels === 'fingers' ? (f || moveable ? String(fingers[s]) : '') : labels === 'degrees' ? (voice?.degree ?? '') : (voice?.note ?? ''), tint);
    else if (!more.some(({ string, fret }) => string === s && !fret)) h += `<path class="cb-mute" d="M${x(s) - 4} ${TOP - 17}l8 8m0-8l-8 8"/>`;
  });
  for (const { string, fret, degree, note } of more) dot(string, fret, { degree }, labels === 'degrees' ? degree : note, ' cb-ghost');
  return `<svg class="box" viewBox="${(WIDTH - width) / 2} 0 ${width} ${bottom + 3}" aria-hidden="true">${h}</svg>`;
}

/** "Strings from low E: not played, fret 3, fret 2, open, fret 1, open." */
export const spokenBox = (frets: Frets): string => `Strings from low E: ${frets.map((f) => (f == null ? 'not played' : f ? `fret ${f}` : 'open')).join(', ')}.`;
/** The same without a key: "Strings from low E: root's fret, 2 frets higher, not played, ..." */
export const spokenPattern = (frets: Frets): string =>
  `Strings from low E: ${frets.map((f) => (f == null ? 'not played' : f ? `${Math.abs(f)} ${Math.abs(f) > 1 ? 'frets' : 'fret'} ${f < 0 ? 'lower' : 'higher'}` : "the root's fret")).join(', ')}.`;
