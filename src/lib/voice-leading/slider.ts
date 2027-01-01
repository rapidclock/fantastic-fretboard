/**
 * Which strings play: a pill over the names of the six strings, as wide as there
 * are strings that do. It can be dragged, and a press on a string brings it there.
 * For the keyboard and screen readers there is a range input below.
 */
import { STRING_NAMES } from '../theory';
import { clamp } from './draw';
import { isSameSet, nearest, type Strings } from './paths';

/** How far a mouse can slip before it drags, and a finger, which may be about to scroll the page. */
const SLIP = { mouse: 4, finger: 10 };

export function mountSlider(box: HTMLElement, pick: (to: Strings) => void) {
  const input = box.querySelector('input')!;
  const letters = [...box.querySelectorAll('b')];
  let now: Strings;
  /** The strings on which every chord can be held. */
  let free: readonly Strings[] = [];
  /** Where a finger went down: on the screen, and in strings from the left. And the strings until then. */
  let held: { x: number; y: number; at: number; was: Strings } | null = null;
  let isDragged = false;

  const draw = () => {
    if (!isDragged) box.style.setProperty('--at', String(now.low));
    input.value = String(now.low);
  };
  const has = ({ low, count }: Strings, string: number) => string >= low && string < low + count;
  function show(strings: Strings, all: readonly Strings[], glide: boolean): void {
    now = strings;
    free = all;
    const { low, count } = now;
    const names = STRING_NAMES.slice(low, low + count);
    input.max = String(STRING_NAMES.length - count);
    input.setAttribute('aria-valuetext', `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
    box.classList.toggle('at-once', !glide);
    box.style.setProperty('--count', String(count));
    draw();
    letters.forEach((letter, string) => {
      letter.classList.toggle('is-in', has(now, string));
      letter.classList.toggle('is-off', !free.some((set) => set.count === count && has(set, string)));
    });
  }
  const go = (to: Strings | undefined) => (to && !isSameSet(to, now) ? pick(to) : draw());

  // the arrow keys pass over strings on which these chords can't be held
  input.addEventListener('input', () => {
    const to = Number(input.value);
    const way = Math.sign(to - now.low);
    const ahead = free.filter(({ low, count }) => count === now.count && (low - now.low) * way > 0);
    go(ahead.sort((a, b) => Math.abs(a.low - to) - Math.abs(b.low - to))[0]);
  });

  const along = ({ clientX }: PointerEvent) => (clientX - letters[0].getBoundingClientRect().left) / letters[0].offsetWidth;
  /** Brings the pill to the string that was pressed, or as near as it can go. */
  function take(): void {
    input.focus({ preventScroll: true });
    box.classList.add('is-pressed');
    const string = clamp(Math.floor(held!.at), 0, letters.length - 1);
    const there = free.filter((set) => set.count === now.count && has(set, string));
    go(nearest(there.length ? there : free, clamp(now.low, string - now.count + 1, string), now.count));
  }
  box.addEventListener('pointerdown', (event) => {
    if (event.button) return;
    event.preventDefault();
    box.setPointerCapture(event.pointerId);
    held = { x: event.clientX, y: event.clientY, at: along(event), was: now };
    if (event.pointerType === 'mouse') take(); // a finger may only want to scroll the page
  });
  box.addEventListener('pointermove', (event) => {
    if (!held) return;
    if (!isDragged) {
      const least = event.pointerType === 'mouse' ? SLIP.mouse : Math.max(SLIP.finger, Math.abs(event.clientY - held.y));
      if (Math.abs(event.clientX - held.x) < least) return;
      take();
      held.at -= now.low; // from now on that is where it holds the pill
      isDragged = true;
      box.classList.add('is-dragged');
    }
    const at = clamp(along(event) - held.at, 0, letters.length - now.count);
    box.style.setProperty('--at', String(at));
    go(nearest(free, Math.round(at), now.count));
  });
  const letGo = ({ type }: PointerEvent) => {
    if (!held) return;
    if (type === 'pointerup' && !isDragged) take();
    if (type === 'pointercancel') go(held.was); // the finger scrolls the page after all
    held = null;
    isDragged = false;
    box.classList.remove('is-dragged', 'at-once');
    draw();
  };
  for (const end of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) box.addEventListener(end, letGo);
  // the outline is for the keyboard, and some browsers show it after a press as well
  for (const end of ['keydown', 'blur']) input.addEventListener(end, () => box.classList.remove('is-pressed'));

  return { show };
}
