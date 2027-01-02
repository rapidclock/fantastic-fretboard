/** How long a chord lasts: its two handles, what happens while someone drags an edge, and a card that does the same without dragging. */
import { spokenChord, symbolOf } from '../harmony/chords';
import { placeIn } from './chart';
import { spotOf } from './chart-view';
import { $ } from './dom';
import { Grip, SIDES, type Hold, type Words } from './grip';
import { MOST_BARS } from './jam';
import { movedTo } from './lengths';
import type { JamPage } from './page';
import type { Side, Spot } from './session';
import { lasting } from './times';

/** No other bar fits into the loop. */
export const FULL: Words = [`${MOST_BARS} bars`, 'is the limit'];

export class Ends {
  private readonly handles: Record<Side, HTMLElement> = { start: $('handle-start'), end: $('handle-end') };
  /** Where they stood last, from the top of the chart. */
  private readonly high: Record<Side, number> = { start: 0, end: 0 };
  private readonly card = $('lengths');
  /** The side whose handle was pressed. */
  private pressed: Side = 'end';
  readonly grip: Grip;

  constructor(private readonly page: JamPage) {
    const { chart, root, jam } = page;
    this.grip = new Grip({ handles: this.handles, note: $('how-long'), chart: chart.el, page: root }, {
      grid: () => ({ per: jam.s.jam.per, perRow: chart.layout.perRow }),
      take: (box, side) => this.take(box, side),
      press: (side, byKey) => this.open(side, byKey),
    });
    for (const press of ['pointerdown', 'keydown']) document.addEventListener(press, () => this.grip.hush(), true);
    this.card.addEventListener('click', (e) => {
      const to = (e.target as Element).closest<HTMLElement>('[data-to]')?.dataset.to;
      if (!to) return;
      page.cards.close(true);
      const hold = this.take(null, this.pressed);
      hold?.to(Number(to));
      hold?.done(true);
    });
  }

  isHandle(el: Element | null): boolean {
    return el === this.handles.start || el === this.handles.end;
  }
  hide(): void {
    for (const side of SIDES) this.handles[side].hidden = true;
  }
  /** Puts the handles at both sides of what is chosen. */
  place(gliding = false): void {
    const { jam, chart } = this.page;
    const { sheet } = chart;
    // with nothing to scroll a finger can move a chord in any direction
    chart.el.classList.toggle('is-whole', sheet.scrollHeight <= sheet.clientHeight + 2);
    const paper = sheet.getBoundingClientRect();
    for (const side of SIDES) {
      const handle = this.handles[side];
      const i = jam.handled(side);
      const el = i < 0 ? null : chart.cellAt(jam.tiles[i]);
      const edge = jam.edgeAt(i, side);
      handle.hidden = !el || !edge;
      if (!el || !edge) continue;
      const box = el.getBoundingClientRect();
      const top = box.top - paper.top + sheet.scrollTop;
      handle.classList.toggle('is-gliding', gliding && top === this.high[side]);
      this.high[side] = top;
      Object.assign(handle.style, { left: `${(side === 'start' ? box.left : box.right) - paper.left}px`, top: `${top}px`, height: `${box.height}px` });
      handle.style.setProperty('--box', `${box.width}px`);
      const name = spokenChord(edge.chord);
      const ends = edge.moves === 'end';
      const { per } = jam.s.jam;
      handle.setAttribute('aria-label', ends ? `How long ${name} lasts` : `Where ${name} begins`);
      handle.setAttribute('aria-valuenow', String(ends ? edge.end - edge.start : edge.start + 1));
      handle.setAttribute('aria-valuetext', ends ? lasting(edge.end - edge.start, per) : placeIn(edge.start, per));
    }
  }

  /** Says at the place for the next chord, or at this box, that there is no room for another bar. */
  tellFull(at: DOMRect = this.page.chart.plus!.getBoundingClientRect()): void {
    this.grip.say(FULL, at.left + at.width / 2, at.top - 6, 2600);
    this.page.say(`${FULL.join(' ')}.`);
  }

  /** While someone drags, the rows stay as high as they are and where they are. */
  private still(on: boolean): void {
    const { el, sheet } = this.page.chart;
    if (on) {
      const one = el.querySelector('.one')!.getBoundingClientRect();
      el.style.setProperty('--held-row', `${one.height}px`);
      el.style.setProperty('--held-top', `${one.top - sheet.getBoundingClientRect().top + sheet.scrollTop - parseFloat(getComputedStyle(sheet).paddingTop)}px`);
    }
    el.classList.toggle('is-held', on);
  }
  private take(box: HTMLElement | null, side: Side): Hold | null {
    const { page } = this;
    const { jam, chart, cards } = page;
    const i = box ? jam.tileAt(spotOf(box)) : jam.handled(side);
    const edge = jam.edgeAt(i, side);
    if (!edge) return null;
    const { chord, moves, start, end } = edge;
    const { bars, per } = jam.s.jam;
    /** A rest that someone takes by its side stays chosen as long as there is some of it. */
    const rest = !jam.tiles[i].chord;
    const after = moves === 'end' ? bars.length - 1 - Math.floor((end - 1) / per) : undefined;
    const was = jam.chosen;
    let now = { start, end };
    /** What is empty next to the edge. */
    const empty = (): Spot | null => {
      const t = jam.tiles.find((t) => (moves === 'end' ? t.at === now.end : t.at + t.beats === now.start));
      return t && !t.chord ? { bar: t.bar, from: t.from } : null;
    };
    this.still(true);
    return {
      at: moves === 'end' ? end : start,
      moves,
      to: (beat) => {
        if (this.isHandle(cards.opener)) cards.close();
        const next = edge.move(beat);
        if (next.start !== now.start || next.end !== now.end) {
          now = next;
          jam.tryOut(next.bars, moves === 'end' ? movedTo(bars, next.bars, after) : (bar) => bar);
          jam.chosen = (rest && empty()) || jam.spotOf(now.start);
          chart.draw(moves);
          this.keepInSight(moves === 'end' ? now.end - 1 : now.start);
        }
        return next.full ? FULL : [symbolOf(chord), lasting(now.end - now.start, per)];
      },
      done: (keep, stay = false) => {
        this.still(false);
        const made = jam.draft;
        jam.draft = null;
        if (!made) return;
        if (!keep || (now.start === start && now.end === end)) {
          jam.chosen = was;
          return page.refresh();
        }
        // what the chord has left empty is chosen, and the next press fills it
        const left = moves === 'end' ? now.end % per : now.start > start || now.start % per;
        const spot = ((rest || (left && !stay)) && empty()) || jam.spotOf(now.start);
        jam.settle(made.bars, start, after, spot);
        page.changed({ moving: moves });
        // the same edge can be at the other side of what is chosen now
        if (this.isHandle(document.activeElement)) this.handles[jam.tiles[jam.tileAt(jam.chosen)]?.chord ? moves : moves === 'end' ? 'start' : 'end'].focus({ preventScroll: true });
      },
    };
  }
  private keepInSight(beat: number): void {
    const { jam, chart } = this.page;
    const box = chart.cellAt(jam.tiles[jam.during(beat)])?.getBoundingClientRect();
    const all = chart.sheet.getBoundingClientRect();
    if (box) chart.sheet.scrollTop += box.bottom > all.bottom ? box.bottom - all.bottom + 6 : box.top < all.top ? box.top - all.top - 6 : 0;
  }

  /** The same without dragging. */
  private open(side: Side, byKey: boolean): void {
    const { jam, cards } = this.page;
    const edge = jam.edgeAt(jam.handled(side), side);
    if (!edge) return;
    const { chord, moves, start, end, move } = edge;
    const { per } = jam.s.jam;
    const bar = Math.floor(start / per) * per;
    // a chord can begin on another beat of its bar, and last some beats or bars
    const all = moves === 'end'
      ? [...new Set([...Array.from({ length: per }, (_, n) => n + 1), 2 * per, 4 * per, end - start])].sort((a, b) => a - b).map((n) => start + n).filter((to) => to === end || move(to).end === to)
      : Array.from({ length: per }, (_, n) => bar + n).filter((to) => to === start || move(to).start === to);
    if (all.length < 2) return this.grip.tell([symbolOf(chord), lasting(end - start, per)], side);
    $('how-long').hidden = true;
    this.pressed = side;
    const now = moves === 'end' ? end : start;
    const columns = all.length < 5 ? all.length : Math.ceil(all.length / 2);
    const choice = (to: number) => `<button type="button" data-to="${to}" aria-pressed="${to === now}">${moves === 'end' ? lasting(to - start, per) : to - bar + 1}</button>`;
    this.card.setAttribute('aria-label', moves === 'end' ? 'How long it lasts' : 'Where it begins');
    this.card.innerHTML = `<fieldset><legend>${symbolOf(chord)} ${moves === 'end' ? 'lasts' : 'starts on beat'}</legend><div class="modes" style="--columns:${columns}">${all.map(choice).join('')}</div></fieldset>`;
    cards.open(this.card, this.handles[side], { focus: byKey });
  }
}
