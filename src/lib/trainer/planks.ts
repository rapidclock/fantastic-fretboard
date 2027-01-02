/**
 * The map of the intervals: four planks, each half a neck with three strings.
 * The root on them stands for any fret, so every shape has just one place.
 */
import type { Known } from './course';
import { noteMark, rootMark, SHAPES, titleOf, type Shape } from './shapes';
import { spoken } from '../harmony/notes';
import type { Spot } from '../intervals/hear';
import { drawNeck, geometry, type Mark, type NeckOptions } from '../neck';

/** The fret that the roots are drawn on. */
const HOME = 8;
export interface Plank {
  name: string;
  root: Spot;
  /** The lowest and the highest of its strings. */
  strings: readonly [number, number];
  lower: boolean;
  crosses: boolean;
}
/** What is higher than the root and what is lower, and both again across between G and B. */
export const PLANKS: readonly Plank[] = [
  { name: 'Higher than the root', root: [0, HOME], strings: [0, 2], lower: false, crosses: false },
  { name: 'Higher, from G to B: one fret up', root: [3, HOME], strings: [3, 5], lower: false, crosses: true },
  { name: 'Lower than the root', root: [2, HOME], strings: [0, 2], lower: true, crosses: false },
  { name: 'Lower, from B to G: one fret back', root: [4, HOME], strings: [2, 4], lower: true, crosses: true },
];
export const shapesOn = ({ lower, crosses }: Plank): Shape[] => [...SHAPES.values()].filter((shape) => shape.lower === lower && shape.crosses === crosses);
const spotOf = ({ over, frets }: Shape, [string, fret]: Spot): Spot => [string + over, fret + frets];
/** The shape from the plank's root to a spot, if there is one. */
export const shapeOn = (plank: Plank, [string, fret]: Spot): Shape | undefined =>
  shapesOn(plank).find((shape) => {
    const [s, f] = spotOf(shape, plank.root);
    return s === string && f === fret;
  });

/** Its root and its shapes, marked by how well they are known. To pick from them, the root is no button. */
export const marksOn = (plank: Plank, known: Known, still = false): Mark[] => [
  { ...rootMark(plank.root), spoken: 'The root', still },
  ...shapesOn(plank).map((shape): Mark => {
    const { kind, how } = known(shape.id);
    const { string, fret, label } = noteMark(shape.semis, spotOf(shape, plank.root));
    return { string, fret, kind, label, spoken: `${spoken(titleOf(shape))}, ${how}` };
  }),
];

/** Every fret as wide as the next. */
const EVEN = 1e6;
/** Room for the word beside or below the root. */
const WORD = 28;
/**
 * Draws a plank: its strings, cut out of a whole neck. Two planks stand side by
 * side in `room`. In the tall layout only the left one has the word beside it,
 * which is what `worded` is for.
 */
export function drawPlank(svg: SVGSVGElement, { root, strings }: Plank, marks: Mark[], o: { room: number; tall: boolean; lefty: boolean; worded: boolean }): NeckOptions {
  const { room, tall, lefty } = o;
  const options: NeckOptions = {
    id: svg.id, marks, lefty, press: 'marks', width: Math.floor(tall ? room : room / 2) || 550,
    ...(tall ? { tall, length: 448 } : { across: Math.min(290, Math.max(214, room * 0.19)) }),
    firstFret: HOME - 3, lastFret: HOME + 4, taper: EVEN, inlays: false, columns: [HOME], captions: { [HOME]: 'Root' },
  };
  const g = geometry(options);
  const { inner, width, height } = drawNeck(options);
  const half = (Math.abs(g.strings[1] - g.strings[0]) * 6.2) / 2;
  const [a, b] = strings.map((s) => g.toPoint(0, g.strings[s])[tall ? 0 : 1]);
  const from = (a + b) / 2 - half / 2;
  const [x, y] = g.toPoint(g.cellCenter(root[1]), 0);
  const word = (x: number, y: number) => `<text class="nk-num nk-num-key nk-num-root${tall ? ' nk-num-word' : ''}" x="${x}" y="${y}" text-anchor="middle">Root</text>`;
  // a drawing inside a drawing cuts off what is outside of it
  const cut = (at: number, view: string, w: number, h: number) => `<svg x="${at}" width="${w}" height="${h}" viewBox="${view} ${w} ${h}">${inner}</svg>`;
  const beside = o.worded ? WORD : 0;
  const [w, h] = tall ? [half + beside, height] : [width, half + WORD];
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.style.width = tall ? `${w}px` : '';
  svg.style.height = `${h}px`;
  svg.innerHTML = tall ? cut(beside, `${from} 0`, half, height) + (beside && word(13, y + 5)) : cut(0, `0 ${from}`, width, half) + word(x, half + 20);
  svg.querySelector('.nk-mark[role="button"]')?.setAttribute('tabindex', '0');
  return options;
}
