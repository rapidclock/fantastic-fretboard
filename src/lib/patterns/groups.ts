/** A list whose titles fold, as in PickList.astro: only one group is open at a time, and one choice counts for all of them. */
import { spoken } from '../harmony/notes';

export interface Groups {
  /** Marks this one as chosen, and opens its group. Where it was chosen already, the list stays as it is: someone may be looking through another group. */
  choose(value: string): void;
}

export function mountGroups(picks: HTMLElement): Groups {
  const groups = [...picks.querySelectorAll<HTMLButtonElement>('.turn')].map((turn) => ({ turn, items: document.getElementById(turn.getAttribute('aria-controls')!) as HTMLFieldSetElement }));
  const box = picks.parentElement!;
  let now = '';

  function open(one: HTMLButtonElement | null): void {
    for (const { turn, items } of groups) {
      turn.setAttribute('aria-expanded', String(turn === one));
      items.hidden = turn !== one;
    }
  }
  /** Each group has radio buttons of its own, or Tab would pass by a group without the chosen one. So the others are cleared here. */
  function mark(input: HTMLInputElement): void {
    for (const other of picks.querySelectorAll<HTMLInputElement>('input:checked')) if (other !== input) other.checked = false;
    for (const { turn, items } of groups) {
      const has = items.contains(input);
      turn.classList.toggle('has-chosen', has);
      turn.querySelector('.sr-only')!.textContent = has ? `, ${spoken(input.closest('label')!.querySelector('b')!.textContent!)} is chosen` : '';
    }
  }
  // before anyone else hears of the change
  picks.addEventListener('change', (e) => mark(e.target as HTMLInputElement), { capture: true });

  picks.addEventListener('click', (e) => {
    const turn = (e.target as Element).closest<HTMLButtonElement>('.turn');
    if (!turn) return;
    const from = turn.getBoundingClientRect().top;
    open(turn.getAttribute('aria-expanded') === 'true' ? null : turn);
    // a group that closes above moves this title: keep it under the pointer, as far as there is something to scroll
    const moved = () => turn.getBoundingClientRect().top - from;
    if (getComputedStyle(box).overflowY !== 'auto') return void scrollBy({ top: moved(), behavior: 'instant' });
    box.scrollTop += moved();
    // and show all of the open group, where there is room for it
    const { top, bottom } = box.getBoundingClientRect();
    const end = groups.find((g) => g.turn === turn)!.items.getBoundingClientRect().bottom;
    box.scrollTop += Math.max(0, Math.min(end + 8 - bottom, turn.getBoundingClientRect().top - top - 8));
  });

  return {
    choose(value) {
      if (value === now) return;
      now = value;
      const input = [...picks.querySelectorAll<HTMLInputElement>('input')].find((i) => i.value === value)!;
      input.checked = true;
      mark(input);
      open(groups.find((g) => g.items.contains(input))!.turn);
    },
  };
}
