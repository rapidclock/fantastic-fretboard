/**
 * Notes as blocks side by side. The higher a note sounds, the taller its block,
 * by the same amount for every half step. So a scale is a staircase, and an
 * interval is how much taller the second block is.
 */
import { spoken } from '../harmony/notes';

export interface Block {
  /** Half steps above the lowest note. */
  at: number;
  /** Its number. */
  label: string;
  /** The note's letter. */
  note?: string;
  /** Its color, as classes of intervals.css. */
  tint?: string;
  /** open: not learned yet. unknown: what is asked. */
  look?: 'open' | 'unknown';
  mark?: 'right' | 'wrong' | 'locked' | 'picked' | 'free';
  /** What it is called, and how things are with it, for who can't see it. */
  says?: string;
  /** What it stands for when it is pressed. */
  id?: string;
  /** Can't be pressed now. */
  off?: boolean;
}

export class Blocks {
  private all = new Map<string, HTMLElement>();

  /** With `press` the blocks are buttons. */
  constructor(readonly host: HTMLElement, private readonly press?: (id: string, at: number) => void) {
    host.classList.add('blocks');
    host.replaceChildren();
    host.addEventListener('click', (e) => {
      const el = (e.target as Element).closest<HTMLButtonElement>('button.block');
      if (el && !el.disabled) this.press?.(el.dataset.id!, Number(el.dataset.at));
    });
  }

  show(blocks: readonly Block[]): void {
    const now = new Map<string, HTMLElement>();
    for (const { at, label, note, tint, look, mark, id, off, says = '' } of blocks) {
      const key = look === 'unknown' ? '?' : String(at);
      const el = this.all.get(key) ?? document.createElement(this.press ? 'button' : 'div');
      el.className = ['block', tint && look !== 'unknown' ? `iv ${tint}` : '', look ? `is-${look}` : '', mark ? `is-${mark}` : ''].filter(Boolean).join(' ');
      el.dataset.at = String(at);
      el.dataset.id = id ?? '';
      el.style.setProperty('--at', String(at));
      const inside = `<b>${label}</b>${note ? `<small>${note}</small>` : ''}`;
      if (el.innerHTML !== inside) el.innerHTML = inside;
      if (this.press) {
        (el as HTMLButtonElement).type = 'button';
        (el as HTMLButtonElement).disabled = !!off;
        el.setAttribute('aria-label', spoken(`${label.replace('<br>', ' / ')}${note ? `, ${note}` : ''}${says}`));
        if (mark === 'picked' || mark === 'free') el.setAttribute('aria-pressed', String(mark === 'picked'));
        else el.removeAttribute('aria-pressed');
      }
      now.set(key, el);
    }
    this.host.style.setProperty('--n', String(blocks.length));
    const els = [...now.values()];
    if (els.length !== this.host.children.length || els.some((el, i) => this.host.children[i] !== el)) this.host.replaceChildren(...els);
    this.all = now;
  }

  /** Shows what sounds. */
  light(what: readonly (number | '?')[]): void {
    for (const on of this.host.querySelectorAll('.is-on')) on.classList.remove('is-on');
    for (const at of what) {
      const el = this.all.get(String(at));
      el?.getBoundingClientRect(); // starts its motion again
      el?.classList.add('is-on');
    }
  }
}
