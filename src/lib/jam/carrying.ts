/** Taking a chord to another place in the chart, or one from the list into it. */
import type { Chord } from '../harmony/chords';
import { chartHtml, nameHtml } from './chart';
import { spotOf, type Stand } from './chart-view';
import { Carrier, type Carried } from './carrier';
import { $, calm } from './dom';
import { FULL } from './ends';
import { slotOf, tilesOf, toneOf, type Tile } from './jam';
import { goalAt, nextGoal, preview, type Goal, type Load } from './move';
import type { JamPage } from './page';
import type { Spot } from './session';

/** What the chart shows while a chord would go onto some beats: some of its bars are drawn anew, over those that are there. */
interface Trial {
  cells: HTMLElement[];
  tiles: readonly Tile[];
}

export class Carrying {
  readonly carrier: Carrier;
  /** Where the chord goes in between two bars. */
  private readonly line = $('line');
  private readonly block = $('carried');
  /** Marks the boxes while a chord is on its way. */
  private aim: (() => void) | null = null;

  constructor(private readonly page: JamPage) {
    const { chart, builder } = page;
    this.carrier = new Carrier([[chart.el, '.one .cell'], [builder.el, '[data-put], [data-rest]']], chart.sheet, this.block, {
      lift: (el, x, y) => this.lift(el, x, y),
      free: (el) => (!chart.el.contains(el) ? null : chart.el.classList.contains('is-whole') ? 'any' : 'side'),
      press: (el) => (chart.el.contains(el) ? page.press(spotOf(el)) : builder.put(builder.offerOf(el))),
    });
    document.addEventListener('keydown', (e) => this.key(e));
  }

  mark(): void {
    this.aim?.();
  }

  /** The bar under a pointer, and how far into it, from 0 to 1. Null away from the chart. */
  private under(x: number, y: number): { bar: number; part: number } | null {
    const { jam, chart } = this.page;
    const room = chart.sheet.getBoundingClientRect();
    if (y < room.top - 12 || y > room.bottom + 8 || x < room.left - 60 || x > room.right + 60) return null;
    const { length } = jam.s.jam.bars;
    const one = chart.el.querySelector('.one')?.getBoundingClientRect();
    if (!one) return { bar: 0, part: 0 };
    const { columnGap, rowGap } = getComputedStyle(chart.el);
    const { perRow } = chart.layout;
    const wide = one.width + parseFloat(columnGap);
    const down = Math.floor((y - one.top + parseFloat(rowGap) / 2) / (one.height + parseFloat(rowGap)));
    const column = Math.max(0, Math.min(perRow - 1, Math.floor((x - one.left) / wide)));
    const bar = Math.max(0, Math.min(Math.ceil(length / perRow) - 1, down)) * perRow + column;
    return bar >= length ? { bar: length, part: 0 } : { bar, part: Math.max(0, Math.min(1, (x - one.left - column * wide) / one.width)) };
  }

  /** `from` is where the boxes were before. */
  private put(load: Load, goal: Goal, was: Spot, from?: Stand[]): void {
    const { page } = this;
    page.jam.carry(load, goal, was);
    page.changed({ moving: from });
    page.chart.reveal(true);
    page.sayWhere(page.jam.chosen);
  }

  private lift(el: HTMLElement, x: number, y: number): Carried | null {
    const { page, line } = this;
    const { jam, chart, ends, builder, cards } = page;
    if (!jam.editing) return null;
    cards.close();
    const { bars, per } = jam.s.jam;
    /** Out of the chart, and not from the list. */
    const mine = chart.el.contains(el);
    const i = mine ? jam.tileAt(spotOf(el)) : -1;
    const offer: Chord | null = mine ? null : builder.offerOf(el);
    const load: Load = mine ? jam.loadAt(i) : { slot: offer && slotOf(jam.key, offer), start: 0, end: 0 };
    const sounds = mine ? jam.tiles[i].chord : offer;
    const was = jam.chosen;
    if (mine) jam.chosen = jam.spotOf(load.start);
    const beatAt = (spot: { bar: number; part: number } | null) => (spot ? (spot.bar + spot.part) * per : 0);
    const taken = beatAt(this.under(x, y));
    let goal: Goal | null = null;
    let full = false;
    let trial: Trial | null = null;
    const isIn = (t: Tile, start: number, end: number) => t.at >= start && t.at < end;

    const clear = () => {
      for (const one of chart.el.querySelectorAll('.trial')) one.remove();
      for (const one of chart.el.querySelectorAll('.is-away')) one.classList.remove('is-away');
      for (const box of chart.el.querySelectorAll('.is-lifted')) box.classList.remove('is-lifted');
      line.hidden = true;
      trial = null;
    };
    /** The boxes of everything but this chord, as the page shows them. */
    const others = (): { stands: Stand[]; tiles: Tile[] } => {
      const { cells, tiles } = trial ?? { cells: chart.boxes, tiles: jam.tiles };
      const isOther = (t: Tile) => !load.slot || t.slot !== load.slot;
      const rest = tiles.filter(isOther);
      return { stands: chart.stands('start', cells.filter((_, n) => isOther(tiles[n])), rest), tiles: rest };
    };
    const showLine = (at: Goal & { how: 'between' }) => {
      const one = chart.el.querySelectorAll('.one')[at.after ? at.bar - 1 : at.bar]?.getBoundingClientRect();
      if (!one) return;
      const paper = chart.sheet.getBoundingClientRect();
      const gap = parseFloat(getComputedStyle(chart.el).columnGap) / 2;
      line.hidden = false;
      Object.assign(line.style, { left: `${(at.after ? one.right + gap : one.left - gap) - paper.left}px`, top: `${one.top - paper.top + chart.sheet.scrollTop}px`, height: `${one.height}px` });
    };
    const showTrial = (at: Goal) => {
      const draw = (tiles: readonly Tile[]) => {
        const box = document.createElement('div');
        box.innerHTML = chartHtml(jam, chart.layout, tiles);
        return [...box.querySelectorAll<HTMLElement>('.one')];
      };
      const tiles = tilesOf(jam.key, { ...jam.s.jam, bars: preview(bars, per, load, at).bars });
      const [now, then] = [draw(jam.tiles), draw(tiles)];
      const ones = [...chart.el.querySelectorAll<HTMLElement>('.one')].map((one, b) => {
        if (now[b].innerHTML === then[b].innerHTML) return one;
        then[b].classList.add('trial');
        one.classList.add('is-away');
        one.after(then[b]);
        return then[b];
      });
      trial = { cells: ones.flatMap((one) => [...one.querySelectorAll<HTMLElement>('.cell')]), tiles };
    };
    const show = () => {
      const before = calm.matches ? null : others().stands;
      clear();
      if (goal?.how === 'between') showLine(goal);
      else if (goal) showTrial(goal);
      chart.mark();
      if (!before) return;
      // one that gives up its place can be seen on its way
      const { stands, tiles } = others();
      chart.glide(before, 'start', stands, tiles);
    };
    this.aim = () => {
      if (!goal && mine) return;
      for (const box of chart.el.querySelectorAll('.is-chosen')) box.classList.remove('is-chosen', 'alone');
      if (!goal) return;
      if (!bars.length) chart.plus?.classList.add('is-chosen');
      // what it leaves behind can still be seen
      if (preview(bars, per, load, goal).leaves)
        for (const t of jam.tiles) if (isIn(t, load.start, load.end)) for (const box of chart.el.querySelectorAll(`[data-bar="${t.bar}"][data-from="${t.from}"]`)) box.classList.add('is-lifted');
      if (goal.how === 'between' || !trial) return;
      const { start, end } = goal;
      const { cells, tiles } = trial;
      const there = cells.filter((_, n) => isIn(tiles[n], start, end));
      for (const box of there) box.classList.add('is-chosen');
      if (there.length === 1) there[0].classList.add('alone');
      // the box that sounds may be under one that is drawn over it
      if (chart.el.querySelector('.is-away .is-on')) cells[tiles.findLastIndex((t) => t.at <= jam.tiles[jam.at].at)]?.classList.add('is-on');
    };
    chart.mark();
    ends.hide();

    return {
      html: sounds ? `<b>${nameHtml(sounds)}</b>` : 'Rest',
      look: load.slot ? toneOf(jam.key, jam.s.jam, load.slot) : 'rest',
      over: (x, y) => {
        const spot = this.under(x, y);
        const at = spot && goalAt(bars, per, load, spot.bar, spot.part, beatAt(spot) - taken);
        if (at === 'full') {
          const box = this.block.getBoundingClientRect();
          ends.grip.say(FULL, box.left + box.width / 2, box.top - 8);
        } else if (full) ends.grip.hush();
        full = at === 'full';
        const next = at === 'full' ? null : at;
        if (JSON.stringify(next) === JSON.stringify(goal)) return;
        goal = next;
        show();
      },
      done: (keep, block) => {
        const aims = goal;
        let from: Stand[] | undefined;
        if (keep && aims && !calm.matches) {
          // the other boxes start where they are, and this one where it has been put down
          if (trial) {
            const { cells, tiles } = trial as Trial;
            const stays = preview(bars, per, load, aims).leaves ? (t: Tile) => !isIn(t, load.start, load.end) : () => true;
            from = chart.stands('start', cells.filter((_, n) => stays(tiles[n])), tiles.filter(stays));
          } else from = chart.stands('start').map((stand, n) => (mine && isIn(jam.tiles[n], load.start, load.end) ? { ...stand, box: block } : stand));
          if (!mine && !trial && load.slot) from.push({ el: chart.el, name: chart.nameNew(load.slot), box: block, bar: -1 });
        }
        clear();
        this.aim = null;
        if (full) {
          if (keep) ends.tellFull(block);
          else ends.grip.hush();
        }
        if (!keep || !aims) {
          if (!mine) jam.chosen = was;
          page.choose(jam.chosen);
          return false;
        }
        this.put(load, aims, mine ? jam.chosen : was, from);
        if (!mine && !page.band.playing) page.strum(sounds);
        return true;
      },
    };
  }

  /** With the keyboard: one place further. */
  private key(e: KeyboardEvent): void {
    const { jam, chart, cards } = this.page;
    const by = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    const target = e.target as HTMLElement;
    if (!jam.editing || !by || !e.shiftKey || e.altKey || e.metaKey || e.ctrlKey || cards.opener || this.page.isHeld || target.closest('input, [role="slider"]')) return;
    e.preventDefault();
    const inChart = chart.el.contains(target);
    if (inChart && target.classList.contains('cell') && !target.classList.contains('is-chosen')) jam.chosen = spotOf(target);
    const i = jam.tileAt(jam.chosen);
    if (i < 0) return;
    const load = jam.loadAt(i);
    const goal = nextGoal(jam.s.jam.bars, jam.s.jam.per, load, by);
    if (!goal) return this.page.choose(jam.chosen);
    this.put(load, goal, jam.chosen, calm.matches ? undefined : chart.stands('start'));
    if (inChart) chart.chosen?.focus({ preventScroll: true });
  }
}
