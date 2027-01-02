/** Saving. What someone saves is always one of their own, and the site's progressions stay as they are. */
import { pitchOf } from '../harmony/notes';
import { escape } from '../progressions/strip';
import { $ } from './dom';
import { sameBars, type Jam } from './jam';
import type { JamPage } from './page';
import type { SavedJam } from './saved';

/** So long it says where the jam is now. */
const TOLD = 3200;
const FULL = 'There’s no more room. Delete one first.';

export class Saving {
  private readonly button = $<HTMLButtonElement>('save');
  private readonly card = $('saving');
  private readonly kept = $('kept');
  /** What someone was about to open when the chords that they had changed weren't saved yet. */
  private onward: (() => void) | null = null;
  private telling: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly page: JamPage) {
    this.button.addEventListener('click', () => {
      if (page.cards.opener === this.button) return page.cards.close();
      page.arrive();
      this.ask(null);
    });
    this.card.addEventListener('click', (e) => {
      if (!(e.target as Element).closest('[data-leave]')) return;
      page.cards.close();
      $('pick').focus({ preventScroll: true });
      this.onward?.();
    });
    this.card.addEventListener('submit', (e) => {
      e.preventDefault();
      this.save((e.submitter as HTMLButtonElement | null)?.value === 'new');
    });
    for (const press of ['pointerdown', 'keydown']) document.addEventListener(press, () => (this.kept.hidden = true));
  }

  ownOf(jam: Jam): SavedJam | undefined {
    return jam.own ? this.page.saved.find(jam.own) : undefined;
  }
  /** Its chords, or how long they last, are not as they were saved. */
  private hasOtherChords(one: SavedJam): boolean {
    const { jam, s } = this.page;
    const { bars, mode, times = 1 } = jam.written;
    return !sameBars(one.jam.bars, bars) || one.jam.mode !== mode || (one.jam.times ?? 1) !== times || one.time !== s.time;
  }
  /** Save stands beside Edit, and only there. It says when there is nothing left to save. */
  show(): void {
    const { s, jam } = this.page;
    const one = this.ownOf(s.jam);
    const isSaved = !!one && !this.hasOtherChords(one) && pitchOf(one.home) === pitchOf(s.home) && one.bpm === s.bpm && one.style === s.style;
    this.button.hidden = jam.editing || !s.jam.bars.length;
    this.button.disabled = isSaved;
    this.button.textContent = isSaved ? 'Saved' : 'Save';
  }

  /** Goes on to another jam. Chords that someone has changed and not saved would be gone, so it asks first. */
  leave(then: () => void): void {
    const { s } = this.page;
    const one = this.ownOf(s.jam);
    // while another one is about to come in they have answered that already
    if (s.jam.edited && !this.page.isComing && !this.page.jam.isEmpty && !(one && !this.hasOtherChords(one))) this.ask(then);
    else {
      this.page.cards.close(true);
      then();
    }
  }
  private ask(then: (() => void) | null): void {
    const { page, card, button } = this;
    const one = this.ownOf(page.s.jam);
    const name = escape(one?.name ?? page.saved.freeName(page.s.jam.name));
    const title = then ? 'Save your jam first?' : one ? 'Name' : 'Name your jam';
    const buttons = then
      ? '<button class="btn go">Save</button><button type="button" class="btn" data-leave>Don’t save</button>'
      : one ? '<button class="btn go">Save changes</button><button class="btn" value="new">Save as new</button>' : '<button class="btn go">Save</button>';
    card.innerHTML = one && then
      ? `<form><p>Save the changes to “${name}” first?</p><p class="taken" role="alert" hidden></p><div class="both">${buttons}</div></form>`
      : `<form><label for="name">${title}</label><input id="name" class="field" value="${name}" placeholder="${name}" maxlength="40" autocomplete="off" enterkeyhint="done" /><p class="taken" role="alert" hidden></p><div class="both">${buttons}</div></form>`;
    page.cards.close();
    page.cards.open(card, button.hidden ? $('edit') : button);
    this.onward = then;
    const first = card.querySelector<HTMLElement>('input, button')!;
    first.focus({ preventScroll: true });
    if (first instanceof HTMLInputElement) first.select();
  }
  private save(asNew: boolean): void {
    const { page } = this;
    const { s, jam, saved } = page;
    const one = asNew ? undefined : this.ownOf(s.jam);
    const field = this.card.querySelector<HTMLInputElement>('input');
    const name = field ? this.nameIn(field, one?.id, field.placeholder) : one?.name;
    if (!name) return;
    const id = saved.save({ ...s, jam: jam.written }, name, one?.id);
    if (!id) return this.refuse(field);
    jam.label({ name, own: id, from: undefined, edited: undefined });
    const { onward } = this;
    page.cards.close();
    page.refreshNames();
    $('pick').focus({ preventScroll: true });
    page.say(`${name} is saved. It is in the list under Custom.`);
    if (onward) onward();
    else this.tell();
  }

  /** What someone typed, or this name if they typed nothing. Two jams of one name would be hard to tell apart, so then it is null and the card says so. */
  nameIn(field: HTMLInputElement, id: string | undefined, otherwise: string): string | null {
    const name = field.value.trim() || otherwise;
    if (!this.page.saved.isTaken(name, id)) return name;
    this.complain(field, `You already have “${name}”.`);
    return null;
  }
  refuse(field: HTMLInputElement | null): void {
    this.complain(field, FULL);
  }
  private complain(field: HTMLInputElement | null, why: string): void {
    const note = (field?.form ?? this.card).querySelector<HTMLElement>('.taken')!;
    note.textContent = why;
    note.hidden = false;
    field?.focus();
    field?.select();
  }

  /** Says where it is now, right at the button for the list. */
  private tell(): void {
    const { kept } = this;
    kept.hidden = false;
    kept.style.left = `${$('pick').getBoundingClientRect().left + 14 - kept.parentElement!.getBoundingClientRect().left}px`;
    clearTimeout(this.telling);
    this.telling = setTimeout(() => (kept.hidden = true), TOLD);
  }
}
