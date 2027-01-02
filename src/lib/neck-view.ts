/** A neck on the page: fits it to the screen, and moves the focus from note to note with the arrow keys. */
import { drawNeck, geometry, type NeckOptions } from './neck';
import { swing } from './pluck-motion';
import { isTall } from './screen';

/** What the neck shows. The size is worked out here. */
export type NeckContent = Omit<NeckOptions, 'id' | 'width' | 'tall' | 'length'>;
/** Content that depends on the width is worked out again whenever that changes. */
type Shown = NeckContent | (() => NeckContent);
export interface NeckView {
  show(content: Shown): void;
  /** Makes a string swing, as if it was just played. */
  swing(string: number, fret: number): void;
}
interface Settings {
  onPress(string: number, fret: number): void;
  /** The pointer or the focus reached a note. */
  onReach?(string: number, fret: number): void;
  /** The neck was drawn again with these options, so anything added to it has to be added again. */
  onDraw?(options: NeckOptions): void;
  /** How long the neck is on a phone, where it stands upright. */
  tallLength?(): number;
}

export function mountNeck(svg: SVGSVGElement, content: Shown, { onPress, onReach, onDraw, tallLength = () => 560 }: Settings): NeckView {
  let options: NeckOptions;
  let focus = '0-0';
  const pressable = '.nk-mark[role="button"], .nk-press';
  const at = (s: number, f: number) => svg.querySelector<SVGElement>(`:is(.nk-mark[role="button"], .nk-press)[data-s="${s}"][data-f="${f}"]`);

  function draw() {
    const had = svg.contains(document.activeElement);
    const width = Math.round(svg.getBoundingClientRect().width);
    if (!width && options) return; // hidden: it is drawn again once it shows
    options = { ...(typeof content === 'function' ? content() : content), id: svg.id, width: width || 1200 };
    if (isTall()) Object.assign(options, { tall: true, length: tallLength(), across: undefined });
    const { inner, height } = drawNeck(options);
    svg.setAttribute('viewBox', `0 0 ${options.width} ${height}`);
    svg.style.height = `${height}px`;
    svg.innerHTML = inner;
    const spots = [...svg.querySelectorAll<SVGElement>(pressable)];
    const home = spots.find((m) => `${m.dataset.s}-${m.dataset.f}` === focus) ?? spots.find((m) => m.dataset.s === '0') ?? spots[0];
    for (const m of spots) m.setAttribute('tabindex', m === home ? '0' : '-1');
    if (had) home?.focus({ preventScroll: true });
    onDraw?.(options);
  }
  function moveFocus(el: SVGElement, go: boolean) {
    svg.querySelector('[tabindex="0"]')?.setAttribute('tabindex', '-1');
    el.setAttribute('tabindex', '0');
    focus = `${el.dataset.s}-${el.dataset.f}`;
    if (go) el.focus();
  }

  const target = (e: Event) => (e.target as Element).closest<SVGElement>(pressable);
  const press = (el: SVGElement) => {
    moveFocus(el, false);
    onPress(Number(el.dataset.s), Number(el.dataset.f));
  };
  svg.addEventListener('click', (e) => {
    const el = target(e);
    if (el) press(el);
  });
  const reach = (e: Event) => {
    const el = target(e);
    if (el) onReach?.(Number(el.dataset.s), Number(el.dataset.f));
  };
  svg.addEventListener('pointerover', reach);
  // not on the drawing itself: Chrome would make all of it a stop for the Tab key
  svg.parentElement!.addEventListener('focusin', reach);
  svg.addEventListener('keydown', (e) => {
    const el = target(e);
    if (!el || e.altKey || e.ctrlKey || e.metaKey) return; // those are the browser's own
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      return press(el);
    }
    const way = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowUp: [1, 0], ArrowDown: [-1, 0] }[e.key];
    if (!way) return;
    e.preventDefault();
    // on the tall neck, strings run down the page and frets follow them
    const [ds, df] = options.tall ? [way[1], -way[0]] : way;
    let s = Number(el.dataset.s) + ds;
    let f = Number(el.dataset.f) + df;
    const last = options.lastFret ?? 12;
    const isSpot = options.press === 'spots';
    // step past spots that show nothing; between strings, take the nearest shown fret
    if (!isSpot) while (df && f >= (options.firstFret ?? 0) && f <= last && !at(s, f)) f += df;
    let next = at(s, f);
    if (!next && ds)
      for (; s >= 0 && s < 6 && !next; s += ds)
        for (let far = 0; far <= last && !next; far++) next = at(s, f - far) ?? at(s, f + far);
    if (next) moveFocus(next, true);
  });

  let width = 0;
  new ResizeObserver(() => {
    const w = Math.round(svg.getBoundingClientRect().width);
    if (w !== width) {
      width = w;
      draw();
    }
  }).observe(svg.parentElement!);
  draw();
  return {
    show(next) {
      content = next;
      draw();
    },
    swing: (string, fret) => swing(svg, geometry(options), string, fret, options.firstFret),
  };
}
