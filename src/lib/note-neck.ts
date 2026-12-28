/** A neck whose notes can be pressed and heard. Used on the home page and by Guitar Fretboard. */
import { play, preload, preloadAll, wakeAudio } from './audio';
import { drawNeck, geometry, noteMarks, type NeckOptions } from './neck';
import { swing } from './pluck-motion';
import { isTall } from './screen';
import { flatName, isNatural, pitchClassAt, placeName, sharpName } from './theory';

export interface NoteNeckState {
  sharps: boolean;
  flats: boolean;
}

export function mountNoteNeck(svg: SVGSVGElement, readout: HTMLElement | null) {
  const state: NoteNeckState = { sharps: false, flats: false };
  let on: { s: number; f: number } | null = null;
  let options: NeckOptions;
  let focus = '0-0';
  const shortFrets = svg.dataset.short === 'yes';

  const draw = () => {
    const width = Math.round(svg.getBoundingClientRect().width) || 1200;
    const narrow = isTall();
    const lastFret = narrow && shortFrets ? 4 : 12;
    options = { id: svg.id, width, lastFret, across: svg.dataset.across && !narrow ? Number(svg.dataset.across) : undefined, marks: noteMarks(state.sharps, state.flats, lastFret), press: 'marks' };
    if (narrow && !shortFrets) Object.assign(options, { tall: true, length: Math.max(560, Math.min(760, innerHeight - (svg.getBoundingClientRect().top + scrollY) - (readout?.offsetHeight ?? 0) - 6)) });
    const { inner, height } = drawNeck(options);
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.style.height = `${height}px`;
    svg.innerHTML = inner;
    const marks = [...svg.querySelectorAll<SVGGElement>('.nk-mark')];
    const home = marks.find((m) => `${m.dataset.s}-${m.dataset.f}` === focus) ?? marks.find((m) => m.dataset.s === '0' && m.dataset.f === '0');
    home?.setAttribute('tabindex', '0');
    if (on) markAt(on.s, on.f)?.classList.add('is-on');
  };
  const markAt = (s: number, f: number) => svg.querySelector<SVGGElement>(`.nk-mark[data-s="${s}"][data-f="${f}"]`);

  const press = (el: SVGGElement) => {
    const s = Number(el.dataset.s);
    const f = Number(el.dataset.f);
    wakeAudio();
    void play(s, f).then(() => preloadAll());
    swing(svg, geometry(options), s, f);
    svg.querySelector('.is-on')?.classList.remove('is-on');
    el.classList.add('is-on');
    on = { s, f };
    moveFocus(el, false);
    if (readout) {
      const pc = pitchClassAt(s, f);
      const name = isNatural(pc) ? sharpName(pc) : state.sharps && state.flats ? `${sharpName(pc)} or ${flatName(pc)}` : state.sharps ? sharpName(pc) : flatName(pc);
      const place = placeName(s, f);
      readout.replaceChildren(Object.assign(document.createElement('strong'), { textContent: name }), ` ${place[0].toUpperCase()}${place.slice(1)}.`);
    }
  };
  const moveFocus = (el: SVGGElement, go = true) => {
    svg.querySelector('.nk-mark[tabindex="0"]')?.setAttribute('tabindex', '-1');
    el.setAttribute('tabindex', '0');
    focus = `${el.dataset.s}-${el.dataset.f}`;
    if (go) el.focus();
  };

  const target = (e: Event) => (e.target as Element).closest<SVGGElement>('.nk-mark');
  svg.addEventListener('click', (e) => {
    const el = target(e);
    if (el) press(el);
  });
  for (const type of ['pointerover', 'focusin'] as const)
    svg.addEventListener(type, (e) => {
      const el = target(e);
      if (el) preload(Number(el.dataset.s), Number(el.dataset.f));
    });
  svg.addEventListener('keydown', (e) => {
    const el = target(e);
    if (!el) return;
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
    // step past spots whose note is hidden; between strings, take the nearest shown fret
    while (df && f >= 0 && f <= 12 && !markAt(s, f)) f += df;
    let next = markAt(s, f);
    if (!next && ds) next = markAt(s, f - 1) ?? markAt(s, f + 1);
    if (next) moveFocus(next);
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
    set(next: Partial<NoteNeckState>) {
      Object.assign(state, next);
      if (on && !isNatural(pitchClassAt(on.s, on.f)) && !state.sharps && !state.flats) on = null;
      draw();
    },
  };
}
