/** The chart on the page: draws the boxes, marks those that count at the moment, and lets them glide to their new places. */
import { isTall } from '../screen';
import { chartHtml, type Layout } from './chart';
import { $, calm } from './dom';
import type { Slot, Tile } from './jam';
import type { JamPage } from './page';
import type { Side, Spot } from './session';

/** A box, and where it stands on the page. */
export interface Stand {
  el: HTMLElement;
  name: string;
  box: DOMRect;
  bar: number;
}
const GLIDE = { duration: 130, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' };
/** The boxes stand this far apart. */
const GAP = 3;
/** The letters of a name are at least this large, in pixels, as long as two bars in a row give them the room. Its end, such as 7♭5, is smaller. */
const LEAST = 13.5;
/** Someone who has scrolled the chart gets so much time to look at it, before it goes back to the bar that sounds. */
const LOOK = 4000;
const LOOKS = ['is-on', 'is-next', 'is-at', 'is-queued', 'is-chosen', 'is-past', 'alone'];

export const spotOf = ({ dataset }: HTMLElement): Spot => ({ bar: Number(dataset.bar), from: Number(dataset.from) });

export class ChartView {
  readonly el = $('chart');
  /** What the chart scrolls in when it is longer than its room. */
  readonly sheet = this.el.parentElement!;
  /** How it is divided at the moment. */
  layout: Layout = { perRow: 4, columns: 4 };
  /** What the boxes on the page stand for. */
  private drawn: readonly Tile[] = [];
  private width = 0;
  /** So many dashes of the box that sounds are full. */
  private full = -1;
  /** The next chord is marked. */
  private soon = false;
  private readonly names = new WeakMap<Slot, number>();
  private named = 0;
  /** Until then the chart stays where someone has scrolled it. */
  private looking = 0;

  constructor(private readonly page: JamPage) {
    this.el.addEventListener('keydown', (e) => this.key(e));
    for (const type of ['wheel', 'touchmove']) this.sheet.addEventListener(type, () => this.look(), { passive: true });
    new ResizeObserver(() => {
      if (page.isHeld || this.el.getAnimations({ subtree: true }).length) return;
      // a narrower one can need other rows
      if (isTall() && this.el.clientWidth !== this.width) this.draw();
      else page.ends.place();
    }).observe(this.el);
  }
  private look(): void {
    this.looking = performance.now() + LOOK;
  }

  get boxes(): HTMLElement[] {
    return [...this.el.querySelectorAll<HTMLElement>('.one .cell')];
  }
  get plus(): HTMLElement | null {
    return this.el.querySelector('.plus');
  }
  cellAt({ bar, from }: Spot): HTMLElement | null {
    return this.el.querySelector(`[data-bar="${bar}"][data-from="${from}"]`);
  }
  /** The box that is chosen, or the place for the next chord. */
  get chosen(): HTMLElement | null {
    const { jam } = this.page;
    return this.cellAt(jam.tiles[jam.tileAt(jam.chosen)] ?? jam.chosen);
  }

  /** `moving` is the end of a chord that someone has hold of. Or the boxes come from where they stood before. */
  draw(moving?: Side | Stand[]): void {
    const { jam, ends } = this.page;
    const before = !moving || calm.matches ? null : typeof moving === 'string' ? this.stands(moving) : moving;
    const active = document.activeElement as HTMLElement;
    const had = this.el.contains(active);
    // a phone has room for the letters of four bars in a row, but not when a beat has a chord of its own, not for a long name in a short box, and not for a finger that drags one
    const tall = isTall();
    const narrow = tall && (jam.editing || jam.tiles.some((t) => t.len < jam.s.jam.per / 2));
    this.write(narrow ? 2 : 4);
    if (tall && !narrow && this.isTiny) this.write(2);
    this.drawn = jam.tiles;
    this.width = this.el.clientWidth;
    this.el.classList.toggle('is-long', (jam.shown.times ?? 1) >= 4);
    this.page.transport.find();
    this.mark();
    if (had) (jam.editing ? this.chosen : this.cellAt(spotOf(active)))?.focus({ preventScroll: true });
    ends.place(typeof moving === 'string');
    if (before) this.glide(before, typeof moving === 'string' ? moving : 'start');
  }

  /** The boxes, with so many bars in a row. */
  private write(perRow: number): void {
    const { jam, root } = this.page;
    const { length } = jam.shown.bars;
    // a loop of less than a row has all of it. While it is being changed there is room for more
    this.layout = { perRow, columns: jam.editing ? perRow : Math.min(perRow, length || perRow) };
    this.el.innerHTML = chartHtml(jam, this.layout);
    this.el.style.setProperty('--columns', String(this.layout.columns));
    if (jam.draft) return; // while someone drags, the rows stay as high as they are
    const rows = Math.max(1, Math.ceil(length / perRow));
    this.el.style.setProperty('--rows', String(rows));
    root.dataset.rows = rows > 4 ? 'many' : String(rows);
  }
  /** One of the names has become too small to read. */
  private get isTiny(): boolean {
    return [...this.el.querySelectorAll('.one b')].some((name) => parseFloat(getComputedStyle(name).fontSize) < LEAST);
  }

  /** The box that sounds can be seen. */
  get isMarked(): boolean {
    return !!this.el.querySelector('.is-on');
  }
  /** Marks the boxes again: what sounds, what is on the neck, where the band goes next, and what is chosen. */
  mark(): void {
    const { jam, band, transport, carrying } = this.page;
    for (const look of LOOKS) for (const el of this.el.querySelectorAll(`.${look}`)) el.classList.remove(look);
    for (const el of this.el.querySelectorAll('[aria-current]')) el.removeAttribute('aria-current');
    this.full = -1;
    this.soon = false;
    const now = jam.tiles[jam.at];
    if (now && band.playing && !transport.counting) this.cellAt(now)?.classList.add('is-on');
    if (now && !band.playing && !jam.editing) this.paint(jam.firstOf(jam.at), 'is-at');
    if (now && !jam.editing) this.cellAt(now)?.setAttribute('aria-current', 'true');
    if (jam.editing) {
      const i = jam.tileAt(jam.chosen);
      if (i >= 0 && jam.starts(i)) this.paint(i, 'is-chosen');
      else this.chosen?.classList.add('is-chosen', 'alone');
      for (const el of this.el.querySelectorAll('.cell')) el.setAttribute('aria-pressed', String(el.classList.contains('is-chosen')));
    }
    if (jam.queued !== null) this.cellAt(jam.tiles[jam.boxIn(jam.queued)])?.classList.add('is-queued');
    this.stop(now);
    carrying.mark();
  }
  /** The Tab key stops at one of the boxes, and the arrows go to the others. */
  private stop(now: Tile | undefined): void {
    const active = document.activeElement as HTMLElement;
    const at = this.el.contains(active) ? active : this.page.jam.editing ? this.chosen : now && this.cellAt(now);
    for (const el of this.el.querySelectorAll('.cell[tabindex="0"]')) el.setAttribute('tabindex', '-1');
    (at ?? this.el.querySelector('.cell'))?.setAttribute('tabindex', '0');
  }
  /** The look goes on all boxes of the chord that begins here. */
  private paint(i: number, look: string, on = true): void {
    for (const t of this.page.jam.runFrom(i)) this.cellAt(t)?.classList.toggle(look, on);
  }
  /** Marks the chord that comes next. */
  next(i: number, on: boolean): void {
    if (on === this.soon || !this.page.jam.starts(i)) return;
    this.soon = on;
    this.paint(i, 'is-next', on);
  }
  /** Fills the dashes of a box up to this one. */
  fill(t: Tile, upTo: number): void {
    if (upTo === this.full) return;
    this.full = upTo;
    this.cellAt(t)?.querySelectorAll('.beats i').forEach((el, n) => el.classList.toggle('is-past', n <= upTo));
  }

  private key(e: KeyboardEvent): void {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const cells = [...this.el.querySelectorAll<HTMLElement>('.cell')];
    const i = cells.indexOf(e.target as HTMLElement);
    const { perRow } = this.layout;
    const { bar, from } = spotOf(e.target as HTMLElement);
    /** The box below or above. */
    const over = (rows: number) => cells.findLast((el) => Number(el.dataset.bar) === bar + rows * perRow && Number(el.dataset.from) <= from);
    const to = { ArrowRight: cells[i + 1], ArrowLeft: cells[i - 1], ArrowDown: over(1), ArrowUp: over(-1), Home: cells[0], End: cells.at(-1) }[e.key];
    if (i < 0 || !/^(Arrow|Home|End)/.test(e.key)) return;
    e.preventDefault();
    if (!to) return;
    for (const el of cells) el.setAttribute('tabindex', el === to ? '0' : '-1');
    this.look();
    to.focus();
  }

  /* What can be seen of a long chart */

  /** Keeps the bar that sounds in sight, but not while someone looks at another one. */
  follow(t: Tile): void {
    const { sheet } = this;
    const el = this.cellAt(t);
    if (!el || this.page.jam.editing || performance.now() < this.looking || sheet.scrollHeight <= sheet.clientHeight + 2) return;
    const y = el.getBoundingClientRect().top - sheet.getBoundingClientRect().top;
    const row = el.offsetHeight + 4;
    if (y < row * 0.5 || y + row > sheet.clientHeight - row * 0.5) sheet.scrollTo({ top: sheet.scrollTop + y - sheet.clientHeight / 2 + row / 2, behavior: calm.matches ? 'auto' : 'smooth' });
  }
  /** Brings what is chosen into sight. */
  reveal(smooth = false): void {
    const { sheet } = this;
    const box = this.chosen?.getBoundingClientRect();
    if (!box) return;
    const all = sheet.getBoundingClientRect();
    const by = box.top < all.top + 4 ? box.top - all.top - 8 : box.bottom > all.bottom - 4 ? box.bottom - all.bottom + 8 : 0;
    if (by) sheet.scrollTo({ top: sheet.scrollTop + by, behavior: smooth && !calm.matches ? 'smooth' : 'auto' });
  }

  /* When someone drags a chord, every box glides from where it was */

  /** From now on a chord that has just come into the chart goes by this name, so that it can glide from where it was. */
  nameNew(slot: Slot): string {
    this.names.set(slot, ++this.named);
    return `${this.named} 1`;
  }
  /**
   * A chord is known by the object that stands for it, and its boxes by their number: from
   * the last one when its start moves, because that one stays. A rest is known by what
   * comes before it.
   */
  stands(moving: Side, cells = this.boxes, shown = this.drawn): Stand[] {
    const all = new Map<Slot, number>();
    for (const { slot } of shown) if (slot) all.set(slot, (all.get(slot) ?? 0) + 1);
    const seen = new Map<Slot, number>();
    let name = '';
    return cells.map((el, i) => {
      const { slot, bar } = shown[i];
      if (!slot) name += ' rest';
      else {
        const nth = seen.get(slot) ?? 0;
        seen.set(slot, nth + 1);
        if (!this.names.has(slot)) this.names.set(slot, ++this.named);
        name = `${this.names.get(slot)} ${moving === 'end' ? nth : all.get(slot)! - nth}`;
      }
      return { el, name, box: el.getBoundingClientRect(), bar };
    });
  }
  glide(before: readonly Stand[], moving: Side, all = this.stands(moving), shown = this.drawn): void {
    const was = new Map(before.map((stand) => [stand.name, stand]));
    const moves: Animation[] = [];
    all.forEach(({ el, name, box, bar }, i) => {
      // a rest doesn't move to another bar
      const there = was.get(name);
      const old = there && (shown[i].slot || there.bar === bar) ? there.box : undefined;
      if (old && old.left === box.left && old.right === box.right && old.top === box.top && old.bottom === box.bottom) return;
      // what is new next to a chord follows its edge, and anything else only appears
      const beside = (k: number) => {
        const other = all[k]?.bar === bar ? was.get(all[k].name)?.box : undefined;
        return other?.top === box.top ? other : undefined;
      };
      const left = Math.max(box.left, Math.min(box.right, (beside(i - 1)?.right ?? -Infinity) + GAP));
      const from = old ?? new DOMRect(left, box.top, Math.max(0, Math.min(box.right, (beside(i + 1)?.left ?? Infinity) - GAP) - left), box.height);
      const { marginLeft, marginTop } = getComputedStyle(el);
      const [start, end] = [
        { marginLeft: `${parseFloat(marginLeft) + from.left - box.left}px`, marginRight: `${box.right - from.right}px`, marginTop: `${parseFloat(marginTop) + from.top - box.top}px`, marginBottom: `${box.bottom - from.bottom}px` },
        { marginLeft, marginRight: '0px', marginTop, marginBottom: '0px' },
      ];
      moves.push(el.animate(old ? [start, end] : [{ ...start, opacity: 0 }, { ...end, opacity: 1 }], GLIDE));
    });
    // the handles stand where the boxes come to rest
    void Promise.allSettled(moves.map((move) => move.finished)).then(() => !this.page.isHeld && this.page.ends.place());
  }
}
