/**
 * A small card about one bracket: what the interval is and how consonant it
 * sounds. It opens while a mouse rests on the bracket, on a press and from the
 * keyboard. It lies on the name of the chord, so that the notes, the other
 * brackets and the neck stay in view, unless the page is scrolled too far.
 */
import { halfSteps, soundsLike, tintOf, withArticle, type Interval } from '../harmony/intervals';
import { levelOf, roughnessOf } from '../intervals/facts';
import { drawWave } from '../intervals/figures';
import { inTheory } from '../intervals/names';

/** How it feels, in words. */
const feelOf = (n: Interval, low: string): string => [levelOf(n.semis).feel.replace('{low}', low), inTheory(n)].join(' ').trim();
/** The same for a screen reader, which hears the rest as the name of the bracket. */
export const spokenFeel = (n: Interval, low: string): string => `${levelOf(n.semis).name}. ${feelOf(n, low)}`;

const WAVE = drawWave(132, 20);
export function aboutCard(n: Interval, low: string, high: string): string {
  const tint = tintOf(n);
  const like = soundsLike(n);
  return `<b class="chip iv ${tint}">${n.short}</b>
    <p class="what"><b${n.name.length > 17 ? ' class="long"' : ''}>${n.name}</b>${low} up to ${high}, ${halfSteps(n.semis)}${like ? `<br>Sounds like ${withArticle(like.name)}` : ''}</p>
    <p class="scale">Consonant<span><svg viewBox="0 0 132 20" preserveAspectRatio="none">${WAVE}</svg><i class="${tint}" style="left:${(roughnessOf(n.semis) * 100).toFixed(1)}%"></i></span>Dissonant</p>
    <p class="feel"><b>${levelOf(n.semis).name}</b>${feelOf(n, low)}</p>`;
}

/** How long a mouse rests on a bracket before the card opens or changes, and how long the card stays once it leaves. On its way to the card, both start again. */
const REST = 120;
const GRACE = 250;

export interface About {
  /** The brackets were drawn again. */
  follow(): void;
  close(): void;
  /** The same, and what the mouse rests on is new to it: another chord. */
  forget(): void;
}
/** `write` gives what the card says about a bracket, and `place` puts it where it belongs. */
export function mountAbout(box: HTMLElement, write: (a: number, b: number) => string, place: (card: HTMLElement, bracket: HTMLElement) => void): About {
  const card = document.createElement('div');
  card.className = 'about';
  card.hidden = true;
  card.ariaHidden = 'true'; // each bracket says the same by itself
  box.append(card);
  /** Which bracket it is about, by its two notes. The same for what the mouse is on, and for the focus. */
  let shown = '';
  let aim = '';
  let focused = '';
  let timer = 0;
  let last = '';
  let away = 0;

  const bracketOf = (key: string) => box.querySelector<HTMLElement>(`.bracket[data-key="${key}"]`);
  const keyAt = (at: EventTarget | null): string => (at instanceof Element && box.contains(at) && at.closest<HTMLElement>('.bracket')?.dataset.key) || '';

  function show(key: string): void {
    clearTimeout(timer);
    const bracket = key && bracketOf(key);
    if (bracket && key !== shown) card.innerHTML = write(...(key.split('-').map(Number) as [number, number]));
    shown = bracket ? key : '';
    card.hidden = !bracket;
    if (bracket) place(card, bracket);
  }

  document.addEventListener('pointermove', (e) => {
    const here = `${e.clientX} ${e.clientY}`;
    if (e.pointerType === 'touch' || here === last) return; // the page moved, not the mouse
    last = here;
    const key = card.contains(e.target as Node) ? shown : keyAt(e.target);
    const { left, right, top, bottom } = card.getBoundingClientRect();
    const before = away;
    away = shown ? Math.hypot(Math.max(left - e.clientX, 0, e.clientX - right), Math.max(top - e.clientY, 0, e.clientY - bottom)) : 0;
    if (key === aim && away >= before) return;
    aim = key;
    clearTimeout(timer);
    if (key !== shown) timer = window.setTimeout(show, key ? REST : GRACE, key);
  });
  document.documentElement.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'touch') return;
    aim = '';
    clearTimeout(timer);
    if (shown) timer = window.setTimeout(show, GRACE, '');
  });
  // a press opens it too, because a finger can't rest on anything. The bracket was drawn again by then
  box.addEventListener('click', (e) => {
    const key = (e.target as Element).closest<HTMLElement>('.bracket')?.dataset.key;
    if (key) show(key);
  });
  // a press on the card puts it away, and so does one elsewhere, but not a swipe. The card must still be there for the click, or that goes to what is below
  card.addEventListener('click', () => show(''));
  document.addEventListener('pointerup', (e) => {
    if (shown && !keyAt(e.target) && !card.contains(e.target as Node)) show('');
  });
  // a new drawing takes the focus from a bracket and gives it back at once. That opens and closes nothing
  document.addEventListener('focusin', (e) => {
    const key = keyAt(e.target);
    if (key && key !== focused && (e.target as Element).matches(':focus-visible')) show(key);
    focused = key;
  });
  box.addEventListener('focusout', () => queueMicrotask(() => {
    focused = keyAt(document.activeElement);
    if (shown && shown !== aim && !focused) show('');
  }));

  return {
    follow() {
      if (!shown) return;
      const bracket = bracketOf(shown);
      if (bracket) place(card, bracket);
      else show('');
    },
    close: () => show(''),
    forget() {
      aim = '';
      show('');
    },
  };
}
