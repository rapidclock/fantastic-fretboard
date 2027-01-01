/** The list of progressions and saved jams, and the button that opens it. On a phone it fills the screen. */
import { byId } from '../progressions/related';
import { isTall } from '../screen';
import { $, radio } from './dom';
import { pitchOf } from '../harmony/notes';
import { jamOf, keyOf, titleOf } from './jam';
import { TABS, listHtml, type Look, type Tab } from './library';
import type { JamPage } from './page';
import { keyIn, type Tune } from './text';
import { readLine } from './typed';

const CROSS = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 3.5l9 9m0-9l-9 9" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

export class List {
  private readonly el = $('list');
  private readonly pick = $('pick');
  private readonly look: Look = { words: '', tab: '', doing: null };

  constructor(private readonly page: JamPage) {
    const { el, look } = this;
    this.pick.addEventListener('click', () => this.open());
    el.addEventListener('input', (e) => {
      const { id, name, value } = e.target as HTMLInputElement;
      if (id === 'words') look.words = value;
      else if (name === 'tab') look.tab = value as Tab;
      else return;
      look.doing = null;
      $<HTMLInputElement>('words').placeholder = this.hint;
      this.draw();
    });
    el.addEventListener('keydown', (e) => {
      // only the row goes back to what it was, and the list stays
      if (e.key === 'Escape' && look.doing) {
        e.stopPropagation();
        return this.undo();
      }
      if (e.key !== 'Enter' || (e.target as Element).id !== 'words') return;
      e.preventDefault(); // or else it also presses the button that gets the focus back
      el.querySelector<HTMLElement>('#found button')?.click();
    });
    el.addEventListener('click', (e) => {
      const button = (e.target as Element).closest<HTMLElement>('button');
      if (button) this.press(button);
    });
    el.addEventListener('submit', (e) => {
      e.preventDefault();
      this.rename();
    });
  }

  /** The name of what is on the page, or comes next, and if it is one of their own. */
  showName(tune: Pick<Tune, 'jam' | 'home'>): void {
    $('title').textContent = titleOf(tune.jam, keyIn(tune));
    $('kind').textContent = this.page.saving.ownOf(tune.jam) ? 'Custom' : 'Progression';
  }

  private open(): void {
    const { el, look, page } = this;
    look.words = '';
    look.doing = null;
    if (page.saving.ownOf(page.s.jam)) look.tab = 'custom';
    const tabs = TABS.map(([value, name]) => radio('tab', value, name, value === look.tab)).join('');
    el.innerHTML = `<div class="seek"><input id="words" class="field" type="search" aria-label="Search by song, name or chords" placeholder="${this.hint}" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" /><button id="new" type="button" class="btn">New</button><button id="shut" type="button" class="round" aria-label="Close">${CROSS}</button><fieldset class="modes"><legend class="sr-only">Which ones</legend>${tabs}</fieldset></div><div id="found" class="found"></div>`;
    page.cards.open(el, this.pick);
    if (el.hidden) return; // it was open
    this.draw();
    // on a phone the keyboard would cover most of the list
    (matchMedia('(hover: hover)').matches ? $('words') : el).focus({ preventScroll: true });
  }
  private get hint(): string {
    return `${this.look.tab === 'custom' ? 'Name' : 'Song'}${isTall() ? ', or' : ' or chords:'} Am F C G`;
  }
  private draw(toTop = true): void {
    const { jam, home } = this.page.s;
    const found = $('found');
    found.innerHTML = listHtml(this.look, this.page.saved.all(), pitchOf(home), jam.own ?? jam.from);
    if (toTop) found.scrollTop = 0;
  }

  private press(button: HTMLElement): void {
    const { page, look } = this;
    const { from, home, own, rename, delete: bin, gone, stop, typed } = button.dataset;
    if (button.id === 'shut') page.cards.close(true);
    else if (button.id === 'new') page.saving.leave(() => page.takeNew());
    else if (from) {
      const jam = jamOf(byId(from)!);
      page.saving.leave(() => page.take(jam, keyOf(jam, Number(home)).tonic));
    }
    else if (rename || bin) this.ask((rename ?? bin)!, rename ? 'rename' : 'delete');
    else if (gone) this.drop(gone);
    else if (stop !== undefined) this.undo();
    else if (own) {
      // read again when it is time, because it may just have been saved
      page.saving.leave(() => {
        const one = page.saved.find(own);
        if (one) page.take(one.jam, one.home, one);
      });
    } else if (typed !== undefined) {
      const line = readLine(look.words);
      if (line) page.saving.leave(() => page.take(line.jam, line.home));
    }
  }

  /* Another name for one of their own, or away with it, right in its row */

  private ask(id: string, what: 'rename' | 'delete'): void {
    this.look.doing = { id, what };
    this.draw(false);
    const first = this.el.querySelector<HTMLElement>('.naming :is(input, [data-stop])');
    first?.focus({ preventScroll: true });
    if (first instanceof HTMLInputElement) first.select();
    first?.closest('li')?.scrollIntoView({ block: 'nearest' });
  }
  private undo(): void {
    const { id } = this.look.doing!;
    this.look.doing = null;
    this.draw(false);
    this.el.querySelector<HTMLElement>(`[data-own="${id}"]`)?.focus({ preventScroll: true });
  }
  private rename(): void {
    const { page, look } = this;
    const one = page.saved.find(look.doing?.id);
    const field = this.el.querySelector<HTMLInputElement>('.naming input');
    const name = one && field && page.saving.nameIn(field, one.id, one.name);
    if (!name) return;
    if (!page.saved.save(one, name, one.id)) return page.saving.refuse(field);
    if (page.s.jam.own === one.id) page.jam.label({ own: one.id, name });
    this.undo();
    page.refreshNames();
  }
  private drop(id: string): void {
    const { page, look } = this;
    const name = page.saved.find(id)?.name;
    page.saved.drop(id);
    // the one on the page goes on, only it isn't saved any more
    if (page.s.jam.own === id) page.jam.label({ own: undefined, name: undefined });
    look.doing = null;
    this.draw(false);
    page.refreshNames();
    page.say(`${name} is deleted.`);
    this.el.querySelector<HTMLElement>('[name="tab"]:checked')?.focus({ preventScroll: true });
  }
}
