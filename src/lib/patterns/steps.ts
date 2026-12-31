/**
 * The steps of a scale. Below its formula, a square bracket goes from each note
 * to the next, up to the root at the octave, and says how far apart the two
 * are. Pointing at one opens a card about the interval and shows its two notes
 * on the neck. Pressing it plays them.
 */
import { halfSteps, soundsLike, tintOf, upFrom, withArticle, type Interval } from '../harmony/intervals';
import { noteAt, semitonesOf, spoken, type Degree } from '../harmony/notes';
import { aboutCard, mountAbout, spokenFeel } from '../intervals/about';
import type { Spot } from '../intervals/hear';
import { pitchClassAt } from '../theory';
import type { Subject } from './view';

export interface Step {
  low: Degree;
  high: Degree;
  is: Interval;
}
/** From each note of a scale to the next. The last one leads to the root at the octave. */
export const stepsOf = (formula: readonly Degree[]): Step[] =>
  formula.map((low, i) => {
    const high = formula[i + 1] ?? '1';
    return { low, high, is: upFrom(low, high)! };
  });
/** What a step is called, by its half steps, and how that is read out. No scale here has a wider one. */
export const STEP_NAMES: Readonly<Record<number, readonly [short: string, words: string]>> = { 1: ['H', 'half step'], 2: ['W', 'whole step'], 3: ['1½', 'one and a half steps'] };

export interface Steps {
  show(subject: Subject): void;
  /** The neck was drawn again. */
  mark(): void;
  /** The step that is pointed at, counted from the root. */
  at(): number | null;
}
interface Settings {
  /** The formula, which the card stays clear of. */
  above: HTMLElement;
  neck: SVGSVGElement;
  /** Where the two notes of a step are played. */
  spotsOf(step: number): readonly Spot[];
  /** Another step is pointed at. */
  onPoint(): void;
  onPress(step: number): void;
}

/** Room between the card and what it is about, and between the card and the edge of the window. */
const GAP = 10;
const EDGE = 6;

export function mountSteps(box: HTMLElement, { above, neck, spotsOf, onPoint, onPress }: Settings): Steps {
  const rail = box.querySelector<HTMLElement>('.rail')!;
  let subject: Subject | null = null;
  let steps: Step[] = [];
  let at: number | null = null;

  /** The two notes stand out wherever they are on the neck, in the pattern or not. */
  function mark(): void {
    const wanted = at === null ? [] : spotsOf(at).map((spot) => pitchClassAt(...spot));
    neck.classList.toggle('picking', at !== null);
    for (const dot of neck.querySelectorAll<SVGElement>('[data-at]')) {
      const [string, fret] = dot.dataset.at!.split('-').map(Number);
      dot.classList.toggle('chosen', wanted.includes(pitchClassAt(string, fret)));
    }
  }

  const nameOf = (degree: Degree) => (subject!.key ? noteAt(subject!.key, degree) : degree);
  const about = mountAbout(box, (a) => {
    const { low, high, is } = steps[a];
    // without a key the notes are numbers
    return aboutCard(is, `${subject!.key ? '' : 'From '}${nameOf(low)} up to ${nameOf(high)}`, nameOf(low), true);
  }, (card, bracket) => {
    const [whole, formula, on] = [box, above, bracket].map((part) => part.getBoundingClientRect());
    const { offsetWidth: wide, offsetHeight: high } = card;
    const left = Math.max(0, Math.min(whole.width - wide, on.left + on.width / 2 - whole.left - wide / 2));
    let top = formula.top - GAP - high;
    // on a scrolled page there may only be room below the brackets
    if (top < EDGE) top = whole.bottom + EDGE;
    top = Math.max(EDGE, Math.min(top, innerHeight - EDGE - high));
    Object.assign(card.style, { left: `${left}px`, top: `${top - whole.top}px` });
  }, (bracket) => {
    rail.querySelector('.lit')?.classList.remove('lit');
    bracket?.classList.add('lit');
    at = bracket && [...rail.children].indexOf(bracket);
    if (at !== null) onPoint();
    mark();
  });
  rail.addEventListener('click', (e) => {
    const bracket = (e.target as Element).closest('.bracket');
    if (bracket) onPress([...rail.children].indexOf(bracket));
  });
  new ResizeObserver(() => about.follow()).observe(box);

  return {
    show(next) {
      if (next === subject) return about.follow();
      about.forget();
      subject = next;
      steps = stepsOf(next.formula);
      const cell = 100 / 13;
      rail.innerHTML = steps.map(({ low, high, is }, i) => {
        const [short, words] = STEP_NAMES[is.semis];
        const like = soundsLike(is);
        const says = [`${spoken(nameOf(low))} up to ${spoken(nameOf(high))}`, words, is.name, halfSteps(is.semis), like && `sounds like ${withArticle(like.name)}`].filter(Boolean).join(', ');
        // a gap wider than a whole step stands out, in the color that three half steps have everywhere
        const kind = is.semis > 2 ? `wide ${tintOf(is)}` : 'plain';
        return `<button type="button" class="bracket ${kind}" data-key="${i}-${i + 1}" aria-describedby="step-${i}" style="left:${(semitonesOf(low) + 0.5) * cell}%;width:${is.semis * cell}%"><small class="sr-only">${says}</small><span aria-hidden="true">${short}</span><small id="step-${i}" hidden>${spokenFeel(is, spoken(nameOf(low)), true)}</small></button>`;
      }).join('');
    },
    mark,
    at: () => at,
  };
}
