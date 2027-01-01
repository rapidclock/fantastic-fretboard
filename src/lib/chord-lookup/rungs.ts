/** The inversions of a chord on the neck: a soft patch holds the notes of each together, with its name beside it. */
import type { Frets } from '../harmony/shapes';
import { outlineOf } from '../neck-pair';

export interface Rung {
  /** What the patch picks when it is pressed. */
  stop: number;
  /** The notes that belong together. */
  frets: Frets;
  /** Another note on the neck that the name has to stay away from. */
  bass?: number;
  name: string;
  /** For a narrow neck. */
  short: string;
  isOn: boolean;
}
type Point = readonly [x: number, y: number];

/** Necks narrower than this have no room for "1st inversion". */
const NARROW = 760;
/** The height of a name. */
const HIGH = 25;
/** The room between two names, and between a name and the end of the neck. */
const GAP = 4;
/** How far a name may be from the middle of its notes. Where the long names would need more, the short ones are used. */
const ASIDE = 12;
const svgOf = (name: string, attrs: Record<string, string | number>): SVGElement => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
};

/** The corners of the smallest outline around some points, in order. */
function around(points: readonly Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: readonly Point[]) => {
    const way: Point[] = [];
    for (const p of list) {
      while (way.length > 1) {
        const [a, b] = way.slice(-2);
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        way.pop();
      }
      way.push(p);
    }
    return way.slice(0, -1);
  };
  return [...half(sorted), ...half([...sorted].reverse())];
}

/** Places for names in one line, from left to right: as near to where they want to be as they can without touching. */
export function sideBySide(wanted: readonly number[], widths: readonly number[], width: number): number[] {
  // measured from where each would be if they stood shoulder to shoulder, no name may be further left than the one before
  const packed: number[] = [];
  widths.forEach((w, i) => packed.push(i ? packed[i - 1] + (widths[i - 1] + w) / 2 + GAP : w / 2 + GAP));
  const from = wanted.map((x, i) => x - packed[i]);
  const spare = Math.max(0, width - packed[packed.length - 1] - widths[widths.length - 1] / 2 - GAP);
  return packed.map((x, i) => x + Math.max(0, Math.min(spare, (Math.max(...from.slice(0, i + 1)) + Math.min(...from.slice(i))) / 2)));
}

/** Draws the patches below the notes and the names above them. Returns the function for it, because every new drawing of the neck needs them again. */
export function mountRungs(svg: SVGSVGElement, onPick: (stop: number) => void): (rungs: readonly Rung[]) => void {
  let shown: readonly Rung[] = [];

  /** The patch that the pointer is on, also by way of one of its notes. */
  const rungAt = (e: Event): Rung | undefined => {
    const on = e.target as Element;
    const [string, fret] = on.closest<SVGElement>('.nk-mark')?.dataset.at?.split('-').map(Number) ?? [];
    if (string !== undefined) return shown.find((r) => r.frets[string] === fret);
    const stop = on.closest<SVGElement>('[data-stop]')?.dataset.stop;
    return shown.find((r) => String(r.stop) === stop);
  };
  const light = (rung?: Rung) => {
    for (const el of svg.querySelectorAll<SVGElement>('[data-stop]')) el.classList.toggle('near', el.dataset.stop === String(rung?.stop));
  };
  svg.addEventListener('pointerover', (e) => light(rungAt(e)));
  svg.addEventListener('pointerleave', () => light());
  svg.addEventListener('click', (e) => {
    // the notes are buttons of their own
    const rung = (e.target as Element).closest('[data-stop]') && rungAt(e);
    if (rung) onPick(rung.stop);
  });

  function draw(rungs: readonly Rung[]) {
    shown = rungs;
    svg.querySelectorAll('.rungs, .rung-names').forEach((g) => g.remove());
    svg.classList.toggle('has-rungs', rungs.length > 1);
    const notes = svg.querySelector('.nk-marks');
    if (!rungs.length || !notes) return;
    // every note says which inversion it belongs to
    const patches = svgOf('g', { class: 'rungs', 'aria-hidden': 'true' });
    const names = svgOf('g', { class: 'rung-names', 'aria-hidden': 'true' });
    notes.before(patches);
    notes.after(names);
    const width = svg.viewBox.baseVal.width;
    const drawn = rungs.flatMap((rung) => {
      const { stop, frets, bass, isOn } = rung;
      const strings = frets.flatMap((f, s) => (f == null ? [] : [s]));
      const dots = strings.flatMap((s) => outlineOf(svg, [s, frets[s]!]) ?? []);
      if (dots.length < strings.length) return [];
      patches.append(svgOf('path', { class: `rung${isOn ? ' on' : ''}`, 'data-stop': stop, 'stroke-width': dots[0].w * 2.9, d: `M${around(dots.map(({ x, y }): Point => [x, y])).map((p) => p.join(' ')).join('L')}Z` }));

      // the name goes on the nearest string that nobody plays, below the notes if there is one
      const far = (s: number) => Math.min(...strings.map((m) => Math.abs(m - s)));
      const free = [0, 1, 2, 3, 4, 5].filter((s) => frets[s] == null && s !== bass).sort((a, b) => far(a) - far(b) || a - b)[0];
      const gap = (dots[0].y - dots[1].y) / (strings[1] - strings[0]);
      const y = dots[0].y - (free - strings[0]) * gap;
      const text = svgOf('text', { 'text-anchor': 'middle', y: y + 5 }) as SVGTextElement;
      const group = svgOf('g', { class: 'rung-name', 'data-stop': stop });
      group.append(text);
      names.append(group);
      const xs = dots.map(({ x }) => x);
      return [{ rung, group, text, y, middle: (Math.min(...xs) + Math.max(...xs)) / 2 }];
    });
    if (!drawn.length) return;

    /** Writes the names, and says where they go and how far that is from their notes. */
    function write(which: 'name' | 'short') {
      // the chosen one is bold. All are as wide as that, so that none moves when another is chosen
      const widths = drawn.map(({ rung, text }) => {
        text.textContent = rung[which];
        text.style.fontWeight = '700';
        const wide = text.getComputedTextLength() + 20;
        text.style.fontWeight = '';
        return wide;
      });
      const wanted = drawn.map(({ middle }, i) => Math.max(widths[i] / 2 + GAP, Math.min(width - widths[i] / 2 - GAP, middle)));
      const xs = sideBySide(wanted, widths, width);
      return { widths, xs, away: Math.max(...xs.map((x, i) => Math.abs(x - wanted[i]))) };
    }
    let { widths, xs, away } = write(width < NARROW ? 'short' : 'name');
    if (away > ASIDE) ({ widths, xs } = write('short'));
    drawn.forEach(({ rung, group, text, y }, i) => {
      group.classList.toggle('on', rung.isOn);
      text.setAttribute('x', String(xs[i]));
      text.before(svgOf('rect', { x: xs[i] - widths[i] / 2, y: y - HIGH / 2, width: widths[i], height: HIGH, rx: HIGH / 2 }));
    });
  }
  void document.fonts.ready.then(() => draw(shown)); // a name is as wide as its letters
  return draw;
}
