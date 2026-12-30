/** The drawings of the Intervals page, as the insides of an SVG of a given width. Pure string building. */
import { degreeOf, halfSteps, tintOf, TRITONE, turned, type Interval } from '../harmony/intervals';
import { drawNeck, twoColors, type Mark } from '../neck';
import { OPEN_STRINGS } from '../theory';
import { NAMES, topOf } from './names';

export interface Drawing { inner: string; height: number }
const n1 = (v: number) => Math.round(v * 10) / 10;
const isRoot = (n: Interval) => n.semis % 12 === 0;

/** Thirteen frets of one string, each a little narrower than the one before. */
export const FRETS: readonly number[] = Array.from({ length: 13 }, (_, i) => 2 ** (-i / 24));

/** A note as a round dot, or as the red box of the root, with its two colors if it is the tritone. */
function dot(id: string, x: number, y: number, halfWide: number, halfHigh: number, tint: string, inside: string, corner?: number): string {
  const box = tint.startsWith('i1');
  const colors = tint === 'half' ? ` fill="url(#${id}-soft)" stroke="url(#${id}-full)"` : '';
  return `<g class="nk-interval ${tint}"><rect class="nk-dot"${colors} x="${n1(x - halfWide)}" y="${n1(y - halfHigh)}" width="${n1(halfWide * 2)}" height="${n1(halfHigh * 2)}" rx="${n1(corner ?? (box ? halfHigh * 0.34 : halfHigh))}"/>${inside}</g>`;
}
const word = (cls: string, text: string, x: number, y: number, size: number) => `<text class="${cls}" x="${n1(x)}" y="${n1(y)}" text-anchor="middle" font-size="${n1(size)}">${text}</text>`;

/** One string from the root up: each fret says its note, and under it what that counts as from the root. */
export function drawString(id: string, width: number, root: string, wide: 0 | 1): Drawing {
  const small = width < 640;
  const height = small ? 96 : 100;
  const mid = height / 2;
  const sum = FRETS.reduce((a, b) => a + b, 0);
  let wood = `<defs><linearGradient id="${id}-w" x2="0" y2="1"><stop class="nk-w1"/><stop class="nk-w3" offset="1"/></linearGradient>${twoColors(id)}</defs><rect width="${width}" height="${height}" fill="url(#${id}-w)"/>`;
  let dots = '';
  let x = 0;
  FRETS.forEach((share, i) => {
    const w = (share / sum) * width;
    wood += i || wide ? `<rect x="${n1(x + w - 1.6)}" width="3.2" height="${height}" class="nk-fret"/>` : `<rect width="${n1(w)}" height="${height}" class="nk-head"/><rect x="${n1(w - 5)}" width="7" height="${height}" class="nk-nut"/>`;
    const c = x + w / 2;
    const names = i === TRITONE ? NAMES[wide][i] : [NAMES[wide][i][0]];
    const home = isRoot(names[0]);
    const label = (n: Interval, at: number, y: number) => {
      const [note, degree] = [topOf(root, n), degreeOf(n)];
      const size = (text: string, px: number) => px * (text.length > 2 ? 0.8 : 1);
      return word('nk-note', note, at, y - (small ? 2 : 1), size(note, small ? 12 : 18)) + word('nk-degree', degree, at, y + (small ? 11 : 16), size(degree, small ? 10 : 13.5));
    };
    const r = Math.min(29, w * 0.46);
    if (small) {
      // too narrow for both names of the tritone side by side, so they stand one above the other
      const half = Math.min(27, w * 0.9) / 2;
      dots += names.map((n, k) => { const y = names.length > 1 ? mid + (k ? 20.5 : -20.5) : mid; return dot(id, c, y, half, 19, tintOf(n), label(n, c, y), home ? 7 : 12); }).join('');
    } else if (names.length > 1) {
      const half = Math.min(92, w * 0.92) / 2;
      dots += dot(id, c, mid, half, r, 'half', names.map((n, k) => label(n, c + (k ? 1 : -1) * half * 0.47, mid)).join(''));
    } else dots += dot(id, c, mid, r, r, tintOf(names[0]), label(names[0], c, mid));
    x += w;
  });
  wood += `<path class="nk-shadow" d="M0 ${mid + 3}H${width}" stroke-width="4"/><path class="nk-string nk-wound" d="M0 ${mid}H${width}" stroke-width="4"/>`;
  return { inner: wood + dots, height };
}

/* Two or three notes on a line drawn to scale */

const LINE = 88;
/** A square bracket from one note to another, with its words in the middle if there is room for them. */
function bracket(a: number, b: number, y: number, tint: string, label: string, above = false): string {
  const end = y + (above ? 9 : -9);
  const fits = label.length * 7.4 < b - a - 14;
  return `<path class="span ${tint}" d="M${n1(a + 1.5)} ${end}V${y}H${n1(b - 1.5)}V${end}"/>${fits ? `<text class="say" x="${n1((a + b) / 2)}" y="${above ? y - 8 : y + 19}" text-anchor="middle">${label}</text>` : ''}`;
}
const bead = (id: string, x: number, r: number, tint: string, note: string) => dot(id, x, LINE, r, r, tint, word('nk-note', note, x, LINE + r * 0.33, r * (note.length > 2 ? 0.72 : 0.94)));
const placer = (width: number, count: number) => {
  const gap = (width - 48) / count;
  return { gap, at: (i: number) => 24 + i * gap };
};

/** A dotted arch from one place to another, with an arrow head that points the way the arch comes down. */
function leap(from: number, to: number, y: number): string {
  const [side, top] = [Math.max(26, (to - from) * 0.075), 18];
  const long = Math.hypot(side, y - top);
  const [ux, uy] = [side / long, (y - top) / long];
  const at = (back: number, aside = 0) => [to - ux * back - uy * aside, y - uy * back + ux * aside];
  // the arch ends inside the head, whose tip is where it was going
  const [endX, endY] = at(9);
  const points = [[from, y], [from + side, top], [endX - side, endY - (y - top)], [endX, endY]];
  const along = (t: number, axis: number) => (1 - t) ** 3 * points[0][axis] + 3 * (1 - t) ** 2 * t * points[1][axis] + 3 * (1 - t) * t ** 2 * points[2][axis] + t ** 3 * points[3][axis];
  let length = 0;
  for (let i = 0; i < 100; i++) length += Math.hypot(along((i + 1) / 100, 0) - along(i / 100, 0), along((i + 1) / 100, 1) - along(i / 100, 1));
  // dots of 2 and gaps of 7, so that the last dot is at the very end
  const whole = Math.round((length - 2) / 9) * 9 + 2;
  const [first, second, third, last] = points.map((point) => point.map(n1).join(' '));
  return `<path class="lift" pathLength="${whole}" d="M${first}C${second} ${third} ${last}"/><path class="lift-end" d="M${at(0).map(n1).join(' ')}L${at(14, 7).map(n1).join(' ')}L${at(14, -7).map(n1).join(' ')}z"/>`;
}

/** The root goes up an octave, so the other note is now the low one. */
export function drawSwap(id: string, width: number, root: string, step: number): Drawing {
  const [first, second] = NAMES[0][step];
  const { gap, at } = placer(width, 12);
  const r = Math.min(21, gap * 0.47);
  const [top, other] = [topOf(root, first), topOf(root, second)];
  const half = Math.min(72, gap * 2.6) / 2;
  const ticks = Array.from({ length: 13 }, (_, i) => `<path class="tick" d="M${n1(at(i))} ${LINE - 6}v12"/>`).join('');
  const middle = step === TRITONE
    ? dot(id, at(step), LINE, half, r, 'half', word('nk-note', top, at(step) - half * 0.48, LINE + r * 0.33, r * 0.86) + word('nk-note', other, at(step) + half * 0.48, LINE + r * 0.33, r * 0.86))
    : step % 12 ? bead(id, at(step), r, tintOf(first), top) : '';
  const [from, to] = [at(0), at(12)];
  const lift = `${leap(from, to, LINE - r - 7)}<text class="say" x="${n1(at(6))}" y="14" text-anchor="middle">${root} goes up an octave</text>`;
  const spans = (step ? bracket(from, at(step), LINE + 40, tintOf(first), halfSteps(step)) : '') + (step < 12 ? bracket(at(step), to, LINE + 40, tintOf(turned(first)), halfSteps(12 - step)) : '');
  return { inner: `<defs>${twoColors(id)}</defs><path class="string" d="M${n1(from)} ${LINE}H${n1(to)}"/>${ticks}${lift}${bead(id, from, r, 'i1', root)}${bead(id, to, r, 'i1', root)}${middle}${spans}`, height: 160 };
}

/** The interval with an octave added. */
export function drawWider(id: string, width: number, root: string, step: number): Drawing {
  const small = NAMES[0][step][0];
  const { gap, at } = placer(width, 24);
  const r = Math.min(21, Math.max(gap * 0.47, 12));
  const far = 12 + step;
  // two notes side by side need more room than a half step has here, so the octave is then only a mark
  const clear = !step || step * gap > 2 * r + 2;
  const ticks = Array.from({ length: 25 }, (_, i) => `<path class="tick" d="M${n1(at(i))} ${LINE - (i === 12 ? 12 : 5)}v${i === 12 ? 24 : 10}"/>`).join('');
  const beads = bead(id, at(0), r, 'i1', root) + (clear ? bead(id, at(12), r, 'i1', root) : '') + (step ? bead(id, at(far), r, tintOf(small), topOf(root, small)) : '');
  const spans = bracket(at(0), at(12), LINE - 38, 'i1', 'octave', true) + (step ? bracket(at(12), at(far), LINE - 38, tintOf(small), small.short, true) : '') + bracket(at(0), at(far), LINE + 40, tintOf(small), halfSteps(far));
  return { inner: `<path class="string" d="M${n1(at(0))} ${LINE}H${n1(at(24))}"/>${ticks}${beads}${spans}`, height: 160 };
}

/** A line that is smooth on the left and rough on the right. */
export function drawWave(width = 1200, height = 26): string {
  let d = '';
  for (let x = 0; x <= width; x += 2) {
    const t = x / width;
    const y = Math.sin(x / 19) * (1 - 0.55 * t) + t * t * (0.75 * Math.sin(x / 2.9) + 0.45 * Math.sin(x / 1.7 + 1));
    d += `${d ? 'L' : 'M'}${x} ${(height / 2 + (y / 1.75) * (height / 2 - 2)).toFixed(1)}`;
  }
  return `<path d="${d}"/>`;
}

/* Shapes */

/** The fret that shapes are drawn and heard from. */
export const SHAPE_FRET = 6;
/** How many frets the second note is above the first, on a string further up. */
export const fretsUp = (semis: number, string: number, skip: number): number => semis - (OPEN_STRINGS[string + skip] - OPEN_STRINGS[string]);
export const pairsOf = (skip: number): number[] => Array.from({ length: 6 - skip }, (_, s) => s);
/** How far apart the two strings of a shape can be, with every fret still in reach of a hand. */
export const skipsFor = (semis: number): number[] => [1, 2, 3, 4, 5].filter((skip) => pairsOf(skip).every((s) => Math.abs(fretsUp(semis, s, skip)) <= (skip === 1 && semis < 2 ? 5 : 4)));

/** An interval on two strings, from a root at any fret. */
export function drawShape(id: string, width: number, tall: boolean, wide: 0 | 1, step: number, string: number, skip: number): Drawing {
  const names = NAMES[wide][step];
  const usual = fretsUp(names[0].semis, 0, skip);
  // all shapes of one interval show the same frets
  const [low, high] = [Math.min(0, usual, usual + 1), Math.max(0, usual, usual + 1)];
  const spare = Math.max(0, 4 - (high - low));
  const [firstFret, lastFret] = [SHAPE_FRET + low - Math.floor(spare / 2), SHAPE_FRET + high + Math.ceil(spare / 2)];
  const both = step === TRITONE;
  const marks: Mark[] = [
    { string, fret: SHAPE_FRET, kind: 'interval', tint: 'i1', label: '1' },
    { string: string + skip, fret: SHAPE_FRET + fretsUp(names[0].semis, string, skip), kind: 'interval', tint: both ? 'half' : tintOf(names[0]), label: both ? [degreeOf(names[0]), degreeOf(names[1])] : degreeOf(names[0]) },
  ];
  const size = tall ? { tall, across: width, length: Math.max(150, (lastFret - firstFret + 1) * 30) } : { across: Math.min(170, width * 0.86) };
  return drawNeck({ id, width, ...size, firstFret, lastFret, taper: 1e6, inlays: false, numbers: false, marks });
}
