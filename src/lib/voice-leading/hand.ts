/**
 * One chord of the loop on the neck, with arrows to hollow notes where its fingers
 * go next. Strings and frets that the whole loop has no use for are dimmed.
 */
import { drawNeck, geometry, type NeckGeometry, type NeckOptions } from '../neck';
import { swing } from '../pluck-motion';
import { LAST_FRET } from '../theory';
import { arrow, between, GLIDE, gripAt, isSpare, isStill, n1, newArrow, newNote, put, setArrow, setNote, shape, SLOTS, slots, tween, type Point, type Scene } from './draw';
import type { Grip } from './paths';

interface Drawn {
  g: NeckGeometry;
  /** Over the frets on both sides of those in use. */
  shades: SVGRectElement[];
  notes: SVGGElement[];
  next: SVGGElement[];
  ways: SVGGElement[];
}

export function mountHand(svg: SVGSVGElement, scene: Scene) {
  let drawn: Drawn | null = null;
  let spots: Point[] = [];
  let bright: [from: number, to: number] | null = null;
  let stopSlide: (() => void) | undefined;
  let stopShade: (() => void) | undefined;

  /** Draws the empty neck as wide as the page has room for it. On a narrow one the high frets are wider than in life, or their notes would touch. */
  function fit(): void {
    const width = Math.round(svg.getBoundingClientRect().width);
    const options: NeckOptions = { id: svg.id, width, lastFret: LAST_FRET, ...(width < 560 ? { taper: 44, across: 158 } : width < 760 ? { taper: 24, across: 186 } : {}) };
    const g = geometry(options);
    const { inner, height } = drawNeck(options);
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.style.height = `${height}px`;
    svg.innerHTML = inner;
    const layer = svg.querySelector('.nk-marks')!;
    const shades = [0, 1].map(() => shape('rect', { class: 'vl-shade', y: 0, height: g.strings[0] + g.strings[5] }));
    layer.before(...shades);
    drawn = { g, shades, ways: SLOTS.map(() => newArrow(layer, 'vl-link moves')), next: SLOTS.map(() => newNote(layer)), notes: SLOTS.map(() => newNote(layer)) };
    spots = [];
    bright = null;
  }

  /** Keeps the strings and the frets bright that the loop needs: a few frets with voice leading, and most of the neck without. */
  function use(glide: boolean): void {
    const { g, shades } = drawn!;
    const [{ low, frets }] = scene.loop;
    svg.querySelectorAll<SVGElement>('[data-line]').forEach((line) => {
      const string = Number(line.dataset.line);
      line.classList.toggle('nk-dim', string < low || string >= low + frets.length);
    });
    const all = scene.loop.flatMap((grip) => grip.frets);
    const to: [number, number] = [g.edges[Math.min(...all)], g.edges[Math.max(...all) + 1]];
    const from = bright ?? to;
    stopShade?.();
    stopShade = tween(glide && !isStill() ? GLIDE : 0, (t) => {
      bright = [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
      const cover = (box: SVGRectElement, x: number, end: number) => {
        box.setAttribute('x', String(n1(x)));
        box.setAttribute('width', String(n1(Math.max(0, end - x))));
      };
      cover(shades[0], 0, bright[0]);
      cover(shades[1], bright[1], g.length);
    });
  }

  const spotsOf = ({ low, frets }: Grip): Point[] => slots(frets.map((fret, i) => ({ x: drawn!.g.cellCenter(fret), y: drawn!.g.strings[low + i] })));

  /** Puts the chord on the neck. Given some time, the fingers slide there, and only then show where they go next. */
  function show(ms = 0): void {
    if (!drawn) return;
    const { g, notes, next, ways } = drawn;
    const grip = gripAt(scene, scene.at);
    const after = gripAt(scene, scene.at < scene.loop.length ? scene.at + 1 : 1);
    const [to, then] = [spotsOf(grip), spotsOf(after)];
    const [tones, goals, frets, aims] = [slots(grip.tones), slots(after.tones), slots(grip.frets), slots(after.frets)];
    for (const v of SLOTS) {
      const moves = !isSpare(v, grip) && frets[v] !== aims[v];
      setNote(notes[v], tones[v], g.radius, scene.isOn ? 'is-on' : '');
      notes[v].classList.toggle('spare', isSpare(v, grip));
      setNote(next[v], goals[v], g.radius, 'ghost');
      next[v].classList.toggle('gone', !moves);
      setArrow(ways[v], moves ? arrow(to[v], then[v], g.radius + 4, g.radius < 13 ? 0.7 : 1) : { line: '', tip: '' });
    }
    put(next, then);
    stopSlide?.();
    const from = spots.length ? spots : to;
    const hints = [...next, ...ways];
    for (const hint of hints) hint.style.opacity = '0';
    stopSlide = tween(isStill() ? 0 : ms, (t) => {
      spots = between(from, to, t);
      put(notes, spots);
    }, () => { for (const hint of hints) hint.style.opacity = ''; });
  }

  return {
    fit,
    use,
    show,
    /** The strings of the chord swing. */
    pluck(): void {
      const { low, frets } = gripAt(scene, scene.at);
      if (drawn) frets.forEach((fret, i) => swing(svg, drawn!.g, low + i, fret));
    },
  };
}
