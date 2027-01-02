/** The tempo: a number that can be typed, and a button on each side of it. */
import { drawCounted } from '../metronome/notes';
import { $ } from './dom';
import type { JamPage } from './page';
import { TEMPO } from './text';

/** A press on a button goes to the next of these. */
const STEP = 5;
/** Held, it goes on after the first time, and then from one to the next, in milliseconds. */
const [HELD, NEXT] = [450, 110];
const SAY_AFTER = 500;

export class Tempo {
  private readonly field = $<HTMLInputElement>('bpm');
  private readonly unit = $('bpm-unit');
  private saying: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly page: JamPage) {
    const { field } = this;
    for (const [id, by] of [['slower', -1], ['faster', 1]] as const) this.hold($(id), by);
    let entered = false;
    field.addEventListener('focus', () => {
      field.select(); // what is typed takes the place of the old number
      entered = true;
    });
    // some browsers put the cursor somewhere after the focus, so it is done again after the press
    field.addEventListener('click', () => {
      if (entered) field.select();
      entered = false;
    });
    field.addEventListener('beforeinput', (e) => /\D/.test(e.data ?? '') && e.preventDefault());
    field.addEventListener('change', () => this.set(Number(field.value)));
    field.addEventListener('blur', () => this.show());
    field.addEventListener('keydown', (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return; // those are the browser's own
      const by = { ArrowUp: 1, ArrowDown: -1 }[e.key];
      if (by) this.set(page.s.bpm + by);
      else if (e.key === 'Enter' || e.key === ' ') field.blur();
      else return;
      e.preventDefault();
      if (e.key === ' ') page.transport.toggle();
    });
  }

  show(): void {
    const { s, jam } = this.page;
    this.field.value = String(s.bpm);
    const { inside } = jam.time;
    if (this.unit.dataset.inside === String(inside)) return;
    this.unit.dataset.inside = String(inside);
    this.unit.innerHTML = `${inside > 1 ? drawCounted(inside, 8) : ''}bpm`;
    this.field.setAttribute('aria-label', this.words);
  }
  private get words(): string {
    return this.page.jam.time.inside > 1 ? 'Dotted quarter notes a minute' : 'Beats a minute';
  }
  /** By hand. */
  private set(bpm: number): void {
    const { page } = this;
    const { s } = page;
    page.arrive();
    const next = bpm ? Math.min(TEMPO.most, Math.max(TEMPO.least, Math.round(bpm))) : s.bpm;
    if (next !== s.bpm) {
      s.bpm = next;
      s.paced = true;
      void page.band.change();
      page.saving.show();
      page.keepSoon();
    }
    this.show();
  }
  private step(by: 1 | -1): void {
    const { bpm } = this.page.s;
    this.set(by > 0 ? (Math.floor(bpm / STEP) + 1) * STEP : (Math.ceil(bpm / STEP) - 1) * STEP);
    // the button doesn't say the number itself
    clearTimeout(this.saying);
    this.saying = setTimeout(() => this.page.say(`${this.page.s.bpm} ${this.words.toLowerCase()}`), SAY_AFTER);
  }
  /** Acts as the button goes down, and for as long as it is held. */
  private hold(button: HTMLElement, by: 1 | -1): void {
    let again: ReturnType<typeof setTimeout> | undefined;
    let down = false;
    const end = () => clearTimeout(again);
    button.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      end();
      down = true;
      this.step(by);
      const go = () => {
        this.step(by);
        again = setTimeout(go, NEXT);
      };
      again = setTimeout(go, HELD);
    });
    for (const how of ['pointerup', 'pointercancel', 'pointerleave', 'contextmenu', 'blur']) button.addEventListener(how, end);
    // a click that comes from a keyboard or a screen reader
    button.addEventListener('click', () => {
      if (!down) this.step(by);
      down = false;
    });
    // no click follows after these
    button.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && (down = false));
    for (const how of ['pointercancel', 'keydown']) button.addEventListener(how, () => (down = false));
  }
}
