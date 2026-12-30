/**
 * A chord drawn the way songbooks do: strings run down the page, low E on the
 * left, and dots show where the fingers go. Small enough to have many on a page.
 */
import type { Degree, NoteName } from './harmony/notes';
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
}

const GAP = 22;
const ROW = 27;
/** Room for a fret number, and as much on the other side, so that the neck is in the middle. */
const LEFT = 31;
const TOP = 27;
const RADIUS = 10.2;
const WIDTH = 2 * LEFT + 5 * GAP;

export function drawBox({ frets, fingers, voices, labels, moveable = false }: BoxOptions): string {
  const pressed = frets.filter((f): f is number => f != null && (moveable || f > 0));
  const low = Math.min(...pressed, Infinity);
  const high = Math.max(...pressed, 0);
  const first = moveable ? low : high <= 4 ? 1 : low;
  const rows = Math.max(4, high - first + 1);
  const x = (s: number) => LEFT + s * GAP;
  const y = (f: number) => TOP + (f - first + 0.5) * ROW;
  const bottom = TOP + rows * ROW;
  const nut = !moveable && first === 1;

  let h = `<rect class="cb-wood" x="${LEFT - 5}" y="${TOP}" width="${5 * GAP + 10}" height="${rows * ROW}"/>`;
  for (let i = nut ? 1 : 0; i <= rows; i++) h += `<path class="cb-fret" d="M${LEFT - 5} ${TOP + i * ROW}h${5 * GAP + 10}"/>`;
  if (nut) h += `<rect class="cb-nut" x="${LEFT - 5}" y="${TOP - 4}" width="${5 * GAP + 10}" height="6" rx="1"/>`;
  else if (!moveable) h += `<text class="cb-number" x="${LEFT - RADIUS - 4}" y="${y(first) + 5}" text-anchor="end">${first}</text>`;
  for (let s = 0; s < 6; s++) h += `<path class="cb-string" d="M${x(s)} ${TOP}V${bottom}" stroke-width="${2.6 - s * 0.32}"/>`;

  for (const [, fret, from, to] of barresOf({ frets, fingers }))
    if (moveable || fret) h += `<rect class="cb-barre" x="${x(from) - RADIUS}" y="${y(fret) - RADIUS}" width="${(to - from) * GAP + 2 * RADIUS}" height="${2 * RADIUS}" rx="${RADIUS}"/>`;

  frets.forEach((f, s) => {
    if (f == null) {
      h += `<path class="cb-mute" d="M${x(s) - 4} ${TOP - 17}l8 8m0-8l-8 8"/>`;
      return;
    }
    const voice = voices[s];
    const open = !moveable && !f;
    const text = labels === 'fingers' ? (open ? '' : String(fingers[s])) : labels === 'degrees' ? (voice?.degree ?? '') : (voice?.note ?? '');
    const cy = open ? TOP - 14.5 : y(f);
    const size = text.length > 2 ? 9.5 : text.length > 1 ? 11 : 13;
    const root = voice?.degree === '1';
    const r = open && !text ? 5.5 : RADIUS;
    h += `<g class="cb-dot${root ? ' cb-root' : ''}${open ? ' cb-open' : ''}" data-at="${s}-${f}">${root ? rootBox(x(s), cy, r) : `<circle cx="${x(s)}" cy="${cy}" r="${r}"/>`}${text && `<text x="${x(s)}" y="${cy + size * 0.35}" font-size="${size}" text-anchor="middle">${text}</text>`}</g>`;
  });
  return `<svg class="box" viewBox="0 0 ${WIDTH} ${bottom + 3}" aria-hidden="true">${h}</svg>`;
}

/** "Strings from low E: not played, fret 3, fret 2, open, fret 1, open." */
export const spokenBox = (frets: Frets): string => `Strings from low E: ${frets.map((f) => (f == null ? 'not played' : f ? `fret ${f}` : 'open')).join(', ')}.`;
/** The same without a key: "Strings from low E: root's fret, 2 frets higher, not played, ..." */
export const spokenPattern = (frets: Frets): string =>
  `Strings from low E: ${frets.map((f) => (f == null ? 'not played' : f ? `${Math.abs(f)} ${Math.abs(f) > 1 ? 'frets' : 'fret'} ${f < 0 ? 'lower' : 'higher'}` : "the root's fret")).join(', ')}.`;
