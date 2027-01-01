/** Edit: opens it and closes it, takes chords away, and steps back. */
import { $ } from './dom';
import type { JamPage } from './page';
import type { Session } from './session';

const PENCIL = '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M3 15l.9-3.6L12 3.3a1.6 1.6 0 0 1 2.3 0l.4.4a1.6 1.6 0 0 1 0 2.3L6.6 14.1z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>';

export class Editor {
  private readonly edit = $('edit');
  private readonly tools = $('tools');
  private readonly remove = $('remove');
  private readonly undo = $('undo');

  constructor(private readonly page: JamPage) {
    this.edit.addEventListener('click', () => this.open(!page.jam.editing));
    this.does(this.remove, (jam) => jam.remove());
    this.does(this.undo, (jam) => jam.undo());
  }
  /** `change` gives back true if the chords are in other boxes after it. */
  private does(button: HTMLElement, change: (jam: Session) => boolean | void): void {
    button.addEventListener('click', () => {
      if (button.getAttribute('aria-disabled') === 'true') return;
      this.page.changed({ over: !!change(this.page.jam) });
      this.page.chart.reveal();
    });
  }

  open(on: boolean): void {
    const { page } = this;
    page.arrive();
    page.cards.close();
    page.jam.edit(on);
    page.refresh();
  }
  show(): void {
    const { jam, root } = this.page;
    const { editing } = jam;
    root.classList.toggle('is-editing', editing);
    this.edit.innerHTML = editing ? 'Done' : `${PENCIL}<span>Edit<span class="long"> chords</span></span>`;
    this.tools.hidden = !editing;
    $('view').hidden = editing;
    // one takes the place of the other
    this.page.builder.el.hidden = !editing;
    $('neck').toggleAttribute('hidden', editing);
    // not disabled, or the focus would be lost with the last step
    this.remove.setAttribute('aria-disabled', String(!jam.picked().length));
    this.undo.setAttribute('aria-disabled', String(!jam.canUndo));
  }
}
