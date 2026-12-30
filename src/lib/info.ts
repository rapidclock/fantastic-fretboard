/**
 * A small card that a question mark opens, on hover, on a press and from the
 * keyboard. It lies above everything else, because the list beside the page
 * cuts off what is wider than itself.
 */
const EDGE = 12;

export function mountInfo(info: HTMLElement): void {
  const button = info.querySelector<HTMLButtonElement>('.ask')!;
  const card = info.querySelector<HTMLElement>('.info-card')!;
  let isOpen = false;
  /** Whether a mouse rests on it, which keeps it open. A press can't tell: on an iPhone it says that it came from a mouse (WebKit bug 282988). */
  let hovered = false;

  /** To the right of the question mark, or else below it, or above it where only that has room. Always inside the window. */
  function place(): void {
    const at = button.getBoundingClientRect();
    const { offsetWidth: wide, offsetHeight: high } = card;
    const across = document.documentElement.clientWidth;
    const beside = at.right + EDGE + wide + EDGE <= across;
    const inside = (from: number, size: number, room: number) => Math.max(EDGE, Math.min(from, room - EDGE - size));
    const left = beside ? at.right + EDGE : inside(at.right - wide, wide, across);
    const above = at.bottom + 6 + high > innerHeight - EDGE && at.top - 6 - high >= EDGE;
    const top = beside ? inside(at.top - 20, high, innerHeight) : above ? at.top - 6 - high : at.bottom + 6;
    Object.assign(card.style, { left: `${left + scrollX}px`, top: `${top + scrollY}px` });
  }
  function show(open: boolean): void {
    if (open === isOpen) return;
    isOpen = open;
    button.setAttribute('aria-expanded', String(open));
    card.togglePopover(open);
    if (open) place();
  }

  /** Where neither side has room for all of it, the page moves. Not for a mouse that only passes by. */
  function reveal(): void {
    if (!isOpen) return;
    const hidden = card.getBoundingClientRect().bottom + EDGE - innerHeight;
    const by = Math.min(hidden, button.getBoundingClientRect().top - EDGE);
    if (by > 0) scrollBy({ top: by, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }

  const isMouse = (e: PointerEvent) => e.pointerType === 'mouse';
  info.addEventListener('pointerenter', (e) => {
    hovered = isMouse(e);
    if (hovered) show(true);
  });
  info.addEventListener('pointerleave', (e) => {
    if (!isMouse(e)) return;
    hovered = false;
    if (!button.matches(':focus-visible')) show(false); // someone reads it from the keyboard, and the mouse only lay in the way
  });
  button.addEventListener('focus', () => {
    if (!button.matches(':focus-visible')) return;
    show(true);
    reveal();
  });
  button.addEventListener('blur', () => !hovered && show(false));
  document.addEventListener('click', (e) => {
    if (button.contains(e.target as Node)) {
      show(!isOpen || hovered);
      reveal();
    } else if (!card.contains(e.target as Node)) show(false);
  });
  document.addEventListener('keydown', (e) => e.key === 'Escape' && show(false));
  // the list stays in place while the page scrolls below it
  addEventListener('scroll', () => isOpen && place(), { passive: true, capture: true });
  addEventListener('resize', () => isOpen && place());
}
