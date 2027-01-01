/** What the two drawings of the voice leading view have in common: notes that can move, arrows, and motion that eases out. */
import type { Grip } from './paths';

/** What the view shows at the moment. */
export interface Scene {
  loop: readonly Grip[];
  /** The loop ends on its first chord and plays it once more there, as a 12-bar blues can. */
  isClosed: boolean;
  /** The column of the chord that is on the neck. The one after the last chord is the first chord again. */
  at: number;
  /** That chord sounds. */
  isOn: boolean;
}
export const gripAt = ({ loop }: Pick<Scene, 'loop'>, column: number): Grip => loop[column % loop.length];

export interface Point {
  x: number;
  y: number;
}
export const clamp = (v: number, least: number, most: number): number => Math.min(most, Math.max(least, v));
export const n1 = (v: number): number => Math.round(v * 10) / 10;

/** A place for each voice, from low to high. With three strings the first one waits unseen behind the second, so that a fourth voice can come in from there. */
export const SLOTS: readonly number[] = [0, 1, 2, 3];
export const slots = <T>(list: readonly T[]): T[] => (list.length < SLOTS.length ? [list[0], ...list] : [...list]);
/** Whether no string uses this place. */
export const isSpare = (slot: number, { frets }: Grip): boolean => slot < SLOTS.length - frets.length;

const SVG = 'http://www.w3.org/2000/svg';
export function shape<K extends keyof SVGElementTagNameMap>(name: K, attrs: Record<string, string | number>, inside?: Element): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, String(value));
  inside?.append(el);
  return el;
}

/** An empty note. A circle is a box with round corners here, so that it can turn into the box of a root. */
export function newNote(inside: Element): SVGGElement {
  const g = shape('g', {}, inside);
  shape('rect', { class: 'nk-dot' }, g);
  shape('text', { 'text-anchor': 'middle' }, g);
  return g;
}
/** Writes a note in the look that it has on every neck of the site. */
export function setNote(g: SVGGElement, { degree, note }: Grip['tones'][number], r: number, look: '' | 'ghost' | 'is-on' = ''): void {
  const isRoot = degree === '1';
  const kind = look === 'ghost' ? (isRoot ? 'ghost-root' : 'ghost') : isRoot ? 'root' : 'tone';
  g.setAttribute('class', `vl-note nk-mark nk-${kind}${look === 'is-on' ? ' is-on' : ''}`);
  const [box, text] = g.children as unknown as [SVGRectElement, SVGTextElement];
  const half = isRoot ? r * 0.98 : r;
  for (const [key, value] of Object.entries({ x: -half, y: -half, width: half * 2, height: half * 2 })) box.setAttribute(key, String(n1(value)));
  const corner = n1(isRoot ? r * 0.34 : r);
  box.setAttribute('rx', String(corner));
  box.style.setProperty('rx', `${corner}px`); // only as a style can it glide
  const size = r < 13 ? 12 : r < 16 ? 14 : 16;
  text.setAttribute('font-size', String(note.length > 2 ? size * 0.84 : size));
  text.setAttribute('y', String(n1(size * 0.35)));
  text.textContent = note;
}
export function put(notes: readonly SVGGElement[], points: readonly Point[]): void {
  points.forEach(({ x, y }, i) => notes[i].setAttribute('transform', `translate(${n1(x)} ${n1(y)})`));
}

/** A line with a tip. */
export function newArrow(inside: Element, name = ''): SVGGElement {
  const g = shape('g', { class: name }, inside);
  shape('path', {}, g);
  shape('path', { class: 'tip' }, g);
  return g;
}
export function setArrow(g: SVGGElement, { line, tip }: Arrow): void {
  g.children[0].setAttribute('d', line);
  g.children[1].setAttribute('d', tip);
}
export interface Arrow {
  line: string;
  tip: string;
}
/** An arrow from one point to another that leaves some room around both. Nothing, if there isn't enough between them. */
export function arrow(a: Point, b: Point, room: number, scale = 1): Arrow {
  const long = Math.hypot(b.x - a.x, b.y - a.y);
  const head = 13 * scale;
  const end = long - room;
  if (end - room < head * 0.8) return { line: '', tip: '' };
  const [ux, uy] = [(b.x - a.x) / long, (b.y - a.y) / long];
  const at = (along: number, side = 0) => `${n1(a.x + ux * along - uy * side)} ${n1(a.y + uy * along + ux * side)}`;
  return {
    line: end - room > head + 2 ? `M${at(room)}L${at(end - head + 3)}` : '',
    tip: `M${at(end)}L${at(end - head, 7.5 * scale)}L${at(end - head, -7.5 * scale)}z`,
  };
}

/**
 * Notes that are too near to stand above each other stand side by side, as on a
 * staff. These are the notes of one chord, from low to high. A root is a box, and
 * its corners reach further than a circle.
 */
export function standAside(points: Point[], { tones }: Pick<Grip, 'tones'>, r: number): void {
  for (let i = 0; i + 1 < points.length; i++) {
    const isBox = tones[i].degree === '1' || tones[i + 1].degree === '1';
    const [inner, round] = isBox ? [0.64 * r, 1.34 * r] : [0, 2 * r];
    const up = Math.max(0, points[i].y - points[i + 1].y - inner);
    if (up >= round) continue;
    const aside = (inner + Math.sqrt(round ** 2 - up ** 2)) / 2;
    points[i].x -= aside;
    points[i + 1].x += aside;
  }
}

/** How long notes take to the next chord, and to another way of playing all of them. In milliseconds. */
export const STEP = 240;
export const GLIDE = 420;
/** Someone has asked their device for less motion. */
export const isStill = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Runs from 0 to 1 and eases out. Without any time it is at 1 at once. Returns a way to stop it. */
export function tween(ms: number, step: (t: number) => void, done: () => void = () => {}): () => void {
  if (!ms) {
    step(1);
    done();
    return () => {};
  }
  const start = performance.now();
  let frame = 0;
  const run = (now: number) => {
    const t = clamp((now - start) / ms, 0, 1);
    step(1 - (1 - t) ** 3);
    if (t < 1) frame = requestAnimationFrame(run);
    else done();
  };
  step(0);
  frame = requestAnimationFrame(run);
  return () => cancelAnimationFrame(frame);
}
/** Between two sets of points, `t` of the way. */
export const between = (from: readonly Point[], to: readonly Point[], t: number): Point[] =>
  to.map(({ x, y }, i) => ({ x: from[i].x + (x - from[i].x) * t, y: from[i].y + (y - from[i].y) * t }));
