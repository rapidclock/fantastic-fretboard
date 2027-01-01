/**
 * The notes of every chord side by side: the higher a note, the higher up it is.
 * A soft bar is a note that stays, an arrow is one that moves, and the notes that
 * sound go along them from chord to chord. At the end is the first chord again.
 */
import { arrow, between, clamp, GLIDE, gripAt, isSpare, isStill, n1, newArrow, newNote, put, setArrow, setNote, shape, SLOTS, slots, standAside, STEP, tween, type Point, type Scene } from './draw';
import { midiOf, type Grip } from './paths';

/** Room in the scrolling box for the outline of a chord. */
const EDGE = 8;
/** How wide the last column is next to the others. */
const LAST = 0.7;

interface Parts {
  /** Scrolls sideways when a long loop doesn't fit on a phone. */
  box: HTMLElement;
  heads: HTMLElement;
  board: SVGSVGElement;
}
interface Drawn {
  /** The shade behind the chord that is on the neck. There are two, because one goes out at the end while the other comes in at the start. */
  bands: SVGRectElement[];
  links: SVGGElement[][];
  notes: SVGGElement[][];
  walkers: SVGGElement[];
}

export function mountPicture({ box, heads, board }: Parts, scene: Scene) {
  const phone = matchMedia('(max-width: 620px)');
  let size = { width: 0, height: 0, column: 0, last: 0, r: 0 };
  let drawn: Drawn | null = null;
  let dots: Point[][] = [];
  let band: number | null = null; // the one that is seen
  let stopGlide: (() => void) | undefined;
  let stopWalk: (() => void) | undefined;

  const count = () => scene.loop.length;
  const centerOf = (column: number) => (column < count() ? (column + 0.5) * size.column : count() * size.column + size.last / 2);
  /** The last column, unless the loop itself ends there. */
  const isHollow = (column: number) => column === count() && !scene.isClosed;

  /** Fits the drawing to the page. */
  function fit(): void {
    const height = Math.round(phone.matches ? clamp(innerHeight * 0.27, 180, 210) : clamp(innerHeight * 0.285, 200, 262));
    const share = count() + LAST;
    const room = box.clientWidth - 2 * EDGE;
    const column = Math.max(phone.matches ? 58 : 64, room / share);
    size = { width: Math.max(room, column * share), height, column, last: column * LAST, r: 0 };
    board.setAttribute('viewBox', `0 0 ${n1(size.width)} ${height}`);
    board.style.height = `${height}px`;
    board.style.width = heads.style.width = `${n1(size.width)}px`;
    heads.style.gridTemplateColumns = `repeat(${count()}, ${n1(column)}px) ${n1(size.last)}px`;

    board.replaceChildren();
    const layer = () => shape('g', {}, board);
    const bands = [0, 1].map(() => shape('rect', { class: 'vl-now', height, rx: 8 }, board));
    const [under, over, top] = [layer(), layer(), layer()];
    drawn = {
      bands,
      links: scene.loop.map(() => SLOTS.map(() => newArrow(under))),
      notes: [...scene.loop, null].map(() => SLOTS.map(() => newNote(over))),
      walkers: SLOTS.map(() => newNote(top)),
    };
    dots = [];
    band = null;
  }

  function dotsOf(range: number): Point[][] {
    const heights = scene.loop.flatMap(midiOf);
    const middle = (Math.max(...heights) + Math.min(...heights)) / 2;
    const step = Math.min(15, (size.height - 2 * size.r - 10) / range);
    return Array.from({ length: count() + 1 }, (_, column) => {
      const grip = gripAt(scene, column);
      const points = midiOf(grip).map((midi): Point => ({ x: centerOf(column), y: size.height / 2 - (midi - middle) * step }));
      standAside(points, grip, size.r);
      return slots(points);
    });
  }

  function paint(): void {
    dots.forEach((column, i) => put(drawn!.notes[i], column));
    drawn!.links.forEach((column, i) => column.forEach((link, v) => {
      const [a, b] = [dots[i][v], dots[i + 1][v]];
      if (link.classList.contains('stays')) setArrow(link, { line: `M${n1(a.x + size.r - 2)} ${n1(a.y)}L${n1(b.x - size.r + (isHollow(i + 1) ? 0 : 2))} ${n1(b.y)}`, tip: '' });
      else setArrow(link, arrow(a, b, size.r + (phone.matches ? 4 : 6), phone.matches ? 0.8 : 1));
    }));
    put(drawn!.walkers, dots[scene.at]);
  }

  const look = (notes: SVGGElement[], grip: Grip, which: 'ghost' | 'is-on' | '') => {
    const tones = slots(grip.tones);
    notes.forEach((note, v) => {
      setNote(note, tones[v], size.r, which);
      note.classList.toggle('spare', isSpare(v, grip));
    });
  };
  /** Shows which chord is on the neck, and whether it sounds. */
  function light(): void {
    if (!drawn) return;
    heads.querySelectorAll('.cell').forEach((cell, i) => {
      cell.classList.toggle('is-here', i === scene.at);
      cell.setAttribute('aria-current', String(i === scene.at));
      cell.classList.toggle('is-on', i === scene.at && scene.isOn);
    });
    look(drawn.walkers, gripAt(scene, scene.at), scene.isOn ? 'is-on' : '');
    for (const note of drawn.walkers) note.classList.toggle('gone', !scene.isOn);
    put(drawn.walkers, dots[scene.at]);
  }

  /** Moves the shade to the chord on the neck. From the end of the loop it goes out over the hollow chord, and comes in again at the start. */
  function shade(from: number | null): void {
    const { bands } = drawn!;
    const set = (i: number, column: number, isSeen: boolean) => {
      bands[i].setAttribute('width', String(n1(column < count() ? size.column : size.last)));
      bands[i].style.transform = `translateX(${n1(column * size.column)}px)`;
      bands[i].style.opacity = isSeen ? '1' : '0';
    };
    const place = (i: number, column: number) => {
      bands[i].style.transition = 'none';
      set(i, column, false);
      bands[i].getBoundingClientRect(); // now, or else it would glide there
      bands[i].style.transition = '';
    };
    if (band === null) {
      for (const i of bands.keys()) place(i, scene.at);
      band = 0;
    }
    if (scene.at === 0 && from === count() - 1 && !scene.isClosed) {
      set(band, count(), false);
      band = 1 - band;
      place(band, 0);
    }
    set(band, scene.at, true);
  }

  /** A long loop scrolls along, so that the next chord is always in sight. */
  function follow(): void {
    if (size.width <= box.clientWidth + 1) return;
    const center = centerOf(scene.at) + (scene.at < count() ? size.column / 2 : 0);
    box.scrollTo({ left: clamp(center - box.clientWidth / 2, 0, size.width), behavior: isStill() ? 'auto' : 'smooth' });
  }

  /** Goes on to the chord that is on the neck now. From the chord before it, the notes that sound go along their lines, as the fingers do on the neck. */
  function step(from: number | null): void {
    stopWalk?.();
    shade(from);
    light();
    follow();
    if (from === null || from === scene.at || isStill()) return;
    const isBack = scene.at === 0 && from === count() - 1;
    if (!isBack && from !== scene.at - 1) return;
    const { walkers } = drawn!;
    const [start, goal] = [dots[from], dots[isBack ? count() : scene.at]];
    stopWalk = tween(STEP, (t) => put(walkers, between(start, goal, t)), () => put(walkers, dots[scene.at]));
  }

  /**
   * Draws the loop. `range` is how many half steps there are between its highest and
   * its lowest note, or between those of another way that it is compared with, so that
   * both have one scale. `most` is the same for every key and all strings: the size of
   * the notes goes by that, and doesn't change with the key.
   */
  function show(range: number, most: number, glide: boolean): void {
    const big = phone.matches ? 12.5 : 15;
    size.r = Math.min(big, ((size.height - 2 * big - 10) / most) * 1.5 - 0.3); // the notes of a minor third just touch
    drawn!.links.forEach((column, i) => {
      const [now, next] = [gripAt(scene, i), gripAt(scene, i + 1)];
      const [from, to] = [slots(now.frets), slots(next.frets)];
      column.forEach((link, v) => link.setAttribute('class', `vl-link ${from[v] === to[v] ? 'stays' : 'moves'}${isSpare(v, now) ? ' spare' : ''}`));
    });
    drawn!.notes.forEach((column, i) => look(column, gripAt(scene, i), isHollow(i) ? 'ghost' : ''));
    stopGlide?.();
    const [from, to] = [dots, dotsOf(range)];
    dots = from.length ? from : to;
    light();
    stopGlide = tween(glide && from.length && !isStill() ? GLIDE : 0, (t) => {
      dots = t < 1 ? to.map((column, i) => between(from[i], column, t)) : to;
      paint();
    });
    shade(null);
    if (!glide) follow(); // a choice leaves a long loop where it was scrolled to
  }

  return {
    fit,
    show,
    step,
    light,
    /** The notes stay where they are from now on. */
    rest: () => stopWalk?.(),
    /** The column at this place on the screen. */
    columnAt: (x: number): number => clamp(Math.floor((x - board.getBoundingClientRect().left) / size.column), 0, count()),
  };
}
