/**
 * One chord with arrows that step through its shapes. It starts at the shape
 * that someone saved as their favorite, if they have one. A page can hold as
 * many of these as it likes.
 */
import type { Preferences } from './account/preferences';
import { preload, preloadAll, strum, wakeAudio } from './audio';
import { drawBox, spokenBox, spokenPattern, type BoxLabels, type BoxOptions } from './chord-box';
import { over, symbolOf, type Chord } from './harmony/chords';
import { favoriteIndex, favoritePattern } from './harmony/favorites';
import { noteAt, pitchOf } from './harmony/notes';
import { moveableShapes, shapesFor, voicesOf, type Frets, type Shape } from './harmony/shapes';
import { STRING_NAMES } from './theory';

const LOWEST: Record<string, string> = { E: 'low E', A: 'A', D: 'D' };
/** What the shapes of one kind have in common: "Root on the A string", or the strings that a small shape is on. */
export function groupOf(s: Shape): string {
  if (s.group === 'open') return 'Open';
  if (LOWEST[s.group]) return `${s.bass === '1' ? 'Root' : 'Bass'} on the ${LOWEST[s.group]} string`;
  const used = s.frets.flatMap((f, i) => (f == null ? [] : [STRING_NAMES[i]]));
  const text = `${used.slice(0, -1).join(', ')} and ${used[used.length - 1]} strings`;
  return text[0].toUpperCase() + text.slice(1);
}
/** Where the fingers are: "fret 3", or "frets 5 to 8". */
export function fretsOf(s: Pick<Shape, 'frets'>): string {
  const pressed = s.frets.filter((f): f is number => !!f);
  if (!pressed.length) return 'open strings';
  const [low, high] = [Math.min(...pressed), Math.max(...pressed)];
  return low === high ? `fret ${low}` : `frets ${low} to ${high}`;
}
/** "without the 5", "without the 5 and 9". */
export const without = (degrees: readonly string[]): string =>
  degrees.length ? `without the ${degrees.length > 1 ? `${degrees.slice(0, -1).join(', ')} and ${degrees[degrees.length - 1]}` : degrees[0]}` : '';
/** The symbol with the lowest note of a shape, if that isn't the root: "C/E". */
export const slashOf = (c: Chord, s: Shape): string => symbolOf(c.bass ? c : over(c, pitchOf(noteAt(c.root, s.bass))));

/** Plays the strings of a shape one after another, low to high. Resolves once they are on their way. */
export function strumFrets(frets: Frets): Promise<void> {
  wakeAudio();
  return strum(frets.flatMap((fret, string) => (fret == null ? [] : [{ string, fret }])));
}

/** Moveable shapes count frets from their root. They are heard as if it was at this fret. */
const HEARD_AT = 5;
/** A pattern as it sounds: every fret moved up from the root's. */
export const heard = (frets: Frets): Frets => frets.map((f) => (f == null ? null : f + HEARD_AT));

export interface ChordCard {
  /** Shows a chord, at the favorite shape or at the one asked for. As a pattern, it shows the shapes that can be moved, without a key: only the kind of chord counts then. */
  show(c: Chord, index?: number, asPattern?: boolean): void;
  /** Goes to a shape by its place in the list. The first follows the last. */
  go(index: number): void;
  labels(labels: BoxLabels): void;
  /** Resolves once its notes are on their way. */
  play(): Promise<void>;
  readonly shapes: readonly Shape[];
  readonly index: number;
  readonly shape: Shape;
}
interface Settings {
  kept: Preferences;
  labels?: BoxLabels;
  /** The shapes to step through, if not all that the chord has. */
  shapesOf?(c: Chord): readonly Shape[];
  /** What to say about a shape, if not where it is and how many there are. */
  wordsFor?(shape: Shape, index: number): readonly [place: string, more: string] | undefined;
  draw?(options: BoxOptions): string;
  /** After every change of chord or shape. */
  onShow?(shape: Shape, index: number): void;
  onPlay?(shape: Shape): void;
}

const arrow = (way: 'previous' | 'next') =>
  `<button type="button" class="btn cc-step" data-by="${way === 'next' ? 1 : -1}" aria-label="${way === 'next' ? 'Next' : 'Previous'} shape"><svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="${way === 'next' ? 'M7 4l6 6-6 6' : 'M13 4l-6 6 6 6'}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`;

/** The moveable shapes of a kind of chord, in the form that the card takes. Each has its root in the bass. */
const patternsFor = ({ type }: Chord): Shape[] =>
  moveableShapes(type).map(({ degrees, ...s }) => ({ ...s, bass: '1', missing: type.formula.filter((d) => !degrees.includes(d)) }));

export function mountChordCard(host: HTMLElement, c: Chord, { kept, labels = 'fingers', shapesOf = shapesFor, wordsFor, draw = drawBox, onShow, onPlay }: Settings): ChordCard {
  let pattern = false;
  let shapes = shapesOf(c);
  let index = favoriteIndex(kept, c, shapes);
  host.classList.add('chord-card');
  host.innerHTML = `${arrow('previous')}<button type="button" class="cc-box"></button>${arrow('next')}<p class="cc-place" aria-live="polite"><span></span> <span class="cc-count"></span></p>`;
  const box = host.querySelector<HTMLButtonElement>('.cc-box')!;
  const [place, count] = host.querySelectorAll<HTMLElement>('.cc-place span');

  function paint() {
    const s = shapes[index];
    // without a key there are no notes to name, and no frets to count
    const voices = pattern ? voicesOfPattern(s) : voicesOf(c, s.frets);
    box.innerHTML = `<span class="sr-only">Play this shape. ${pattern ? spokenPattern(s.frets) : spokenBox(s.frets)}</span>${draw({ ...s, voices, labels: pattern && labels === 'notes' ? 'degrees' : labels, moveable: pattern, steady: true })}`;
    const own = wordsFor?.(s, index);
    place.textContent = own?.[0] ?? [`${s.group === 'open' ? 'Open chord' : groupOf(s)}${pattern ? '' : `, ${fretsOf(s).replaceAll(' ', '\u00a0')}`}`, s.bass === '1' || c.bass ? '' : slashOf(c, s), without(s.missing)].filter(Boolean).join(', ');
    count.textContent = own?.[1] ?? `${index + 1} of ${shapes.length}`;
    for (const b of host.querySelectorAll<HTMLButtonElement>('.cc-step')) b.disabled = shapes.length < 2;
    sounding().forEach((f, string) => f != null && preload(string, f));
    onShow?.(s, index);
  }
  const sounding = () => (pattern ? heard(shapes[index].frets) : shapes[index].frets);
  const voicesOfPattern = (s: Shape) => moveableShapes(c.type).find((m) => m.id === s.id)!.degrees.map((degree) => (degree ? { degree } : null));
  function hear(): Promise<void> {
    const onTheWay = strumFrets(sounding());
    onPlay?.(shapes[index]);
    return onTheWay;
  }
  function go(to: number) {
    index = (to + shapes.length) % shapes.length;
    paint();
  }
  box.addEventListener('click', hear);
  for (const b of host.querySelectorAll<HTMLButtonElement>('.cc-step'))
    b.addEventListener('click', () => {
      go(index + Number(b.dataset.by));
      hear();
    });

  const card: ChordCard = {
    show(next, at, asPattern = false) {
      c = next;
      pattern = asPattern;
      shapes = pattern ? patternsFor(c) : shapesOf(c);
      index = at ?? (pattern ? favoritePattern(kept, c.type, shapes) : favoriteIndex(kept, c, shapes));
      paint();
    },
    go,
    labels(next) {
      labels = next;
      paint();
    },
    play: hear,
    get shapes() {
      return shapes;
    },
    get index() {
      return index;
    },
    get shape() {
      return shapes[index];
    },
  };
  paint();
  void preloadAll(); // the next chord may be played as soon as it is chosen
  return card;
}
