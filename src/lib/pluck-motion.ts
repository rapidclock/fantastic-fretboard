/** Makes a drawn string swing after it is played, from the fretted spot to the bridge. */
import type { NeckGeometry } from './neck';

const running = new WeakMap<Element, number>();

export function swing(svg: SVGSVGElement, g: NeckGeometry, string: number, fret: number, firstFret = 0): void {
  const line = svg.querySelector<SVGPathElement>(`[data-line="${string}"]`);
  if (!line || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  cancelAnimationFrame(running.get(line) ?? 0);
  const c = g.strings[string];
  const end = g.edges[g.edges.length - 1];
  // the string is free from the fret wire it is pressed against, or from the nut
  const from = fret ? g.edges[fret - firstFret + 1] : g.edges[1];
  const stop = fret ? Math.min(from, end - 1) : from;
  const p = (a: number, x: number) => g.toPoint(a, x).map((v) => Math.round(v * 10) / 10).join(' ');
  const rest = `M${p(0, c)}L${p(end, c)}`;
  const span = end - stop;
  const size = Math.min(7, 2.5 + span / 160);
  const t0 = performance.now();
  const frame = (now: number) => {
    const t = (now - t0) / 1000;
    if (t > 1.1 || !line.isConnected) {
      line.setAttribute('d', rest);
      running.delete(line);
      return;
    }
    const y = c + size * Math.exp(-3.6 * t) * Math.cos(2 * Math.PI * 13 * t);
    line.setAttribute('d', `M${p(0, c)}L${p(stop, c)}C${p(stop + span * 0.36, y)} ${p(end - span * 0.36, y)} ${p(end, c)}`);
    running.set(line, requestAnimationFrame(frame));
  };
  running.set(line, requestAnimationFrame(frame));
}
