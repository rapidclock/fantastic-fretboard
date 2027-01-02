/** The cards that open over the page. There is never more than one, and a press anywhere else closes it. */
import { isShort, isTall } from '../screen';
import { $ } from './dom';
import type { JamPage } from './page';

const CARDS = ['pop', 'timing', 'lengths', 'saving', 'list'];
/** What can have the focus in a card: what is chosen comes before everything else. */
const FIRST = ['input:checked', '[aria-pressed="true"]', 'input, button'];

export class Cards {
  /** What the open card was opened with. */
  opener: HTMLElement | null = null;
  private card: HTMLElement | null = null;

  constructor(private readonly page: JamPage) {
    document.addEventListener('pointerdown', ({ target }) => {
      if (this.opener && !this.card!.contains(target as Node) && !this.opener.contains(target as Node)) this.close();
    });
    document.addEventListener('keydown', (e) => e.key === 'Escape' && this.opener && this.close(true));
    for (const id of CARDS)
      $(id).addEventListener('focusout', ({ relatedTarget: to }) => {
        // someone has left it with the Tab key
        if (to instanceof Element && !$(id).contains(to) && to !== this.opener && this.card === $(id)) this.close();
      });
  }

  /** Opens a card, or closes it if it is open already. With `focus` someone uses the keyboard and goes on inside it. */
  open(card: HTMLElement, from: HTMLElement, { focus = false } = {}): void {
    const isOpen = this.opener === from;
    this.close();
    if (isOpen) return;
    this.card = card;
    this.opener = from;
    if (!this.page.ends.isHandle(from)) from.setAttribute('aria-expanded', 'true');
    card.hidden = false;
    this.place(card, from);
    if (focus) this.enter();
  }
  /** `back` gives the focus to the button that opened it. */
  close(back = false): void {
    const { opener, card } = this;
    if (!opener || !card) return;
    this.opener = this.card = null; // first, because hiding it takes the focus away from it
    card.hidden = true;
    if (!this.page.ends.isHandle(opener)) opener.setAttribute('aria-expanded', 'false');
    if (back) opener.focus({ preventScroll: true });
  }
  enter(): void {
    for (const what of FIRST) {
      const el = this.card?.querySelector<HTMLElement>(what);
      if (el) return el.focus({ preventScroll: true });
    }
  }

  /** At its button, but never over the edge of the page. For the others the styles say where they are. */
  private place(card: HTMLElement, from: HTMLElement): void {
    if (card.id === 'list' || card.id === 'saving') return;
    const { chart, ends } = this.page;
    const holder = card.parentElement!.getBoundingClientRect();
    const button = from.getBoundingClientRect();
    const between = (least: number, x: number, most: number) => `${Math.max(least, Math.min(x, most))}px`;
    if (ends.isHandle(from)) {
      // below the box, in the middle under the handle
      const gutter = parseFloat(getComputedStyle(card.parentElement!).paddingLeft);
      card.style.left = between(gutter, (button.left + button.right) / 2 - holder.left - card.offsetWidth / 2, holder.width - gutter - card.offsetWidth);
      card.style.top = `${button.bottom - holder.top + 9}px`;
      return;
    }
    card.style.left = between(0, button.left - holder.left, holder.width - card.offsetWidth);
    // on a phone it opens below the chords, so that they show what it changes
    if (card.id === 'timing') card.style.top = isTall() || isShort() ? `${chart.sheet.getBoundingClientRect().bottom - holder.top + 2}px` : '';
  }
}
