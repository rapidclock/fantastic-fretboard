/** An arrow on a neck, from one note to another. Neighbors have no room for one. */
export interface Outline { x: number; y: number; w: number; h: number; round: boolean; corner: number }

/** The size and the place of a note that is on the neck. */
export function outlineOf(svg: SVGSVGElement, [string, fret]: readonly [string: number, fret: number]): Outline | null {
  const dot = svg.querySelector<SVGGraphicsElement>(`.nk-mark[data-at="${string}-${fret}"] .nk-dot`);
  if (!dot) return null;
  const b = dot.getBBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width / 2, h: b.height / 2, round: dot.tagName === 'circle', corner: b.width > b.height * 1.1 ? b.height / 2 : b.height * 0.17 };
}
/** `gap` is how far the arrow stays away from the notes. */
export function arrowBetween(a: Outline, b: Outline, gap: number): string {
  const long = Math.hypot(b.x - a.x, b.y - a.y);
  const [ux, uy] = [(b.x - a.x) / long, (b.y - a.y) / long];
  // how far a note reaches along the arrow: a box more at its corners
  const edge = (e: Outline) => (e.round ? e.w + gap : Math.min((e.w + gap) / Math.abs(ux || 1e-9), (e.h + gap) / Math.abs(uy || 1e-9), (e.w + gap) * (e.w > e.h * 1.1 ? 1 : 1.25)));
  const [first, last] = [edge(a), long - edge(b) - 1];
  const at = (along: number, side = 0) => `${a.x + ux * along - uy * side} ${a.y + uy * along + ux * side}`;
  return last - first > 14 ? `<path d="M${at(first)}L${at(last - 11)}"/><path class="tip" d="M${at(last)}L${at(last - 15, 9)}L${at(last - 15, -9)}z"/>` : '';
}
/** Puts a drawing below the notes of the neck, in place of the one before it. */
export function drawPair(svg: SVGSVGElement, inner: string): void {
  svg.querySelector('.pair')?.remove();
  if (!inner) return;
  const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  g.setAttribute('class', 'pair');
  g.innerHTML = inner;
  svg.querySelector('.nk-marks')!.before(g);
}
