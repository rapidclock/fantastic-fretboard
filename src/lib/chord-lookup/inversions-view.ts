/** The list of a chord's inversions: a section for each, with a small drawing for every string that can have the lowest note. It knows which one is chosen. */
import { canHold, gridOf, rowFor, stopsOf, type Grid, type Stop } from './inversions';
import type { Rung } from './rungs';
import { drawBox, spokenBox, type BoxLabels } from '../chord-box';
import { fretsOf, groupOf, without } from '../chord-card';
import { chord, spokenChord, symbolOf, type Chord } from '../harmony/chords';
import { spoken } from '../harmony/notes';
import { voicesOf } from '../harmony/shapes';

/** An inversion to choose. What is left out goes by the chord's bass, and by the strings that were chosen last. */
export interface Wish {
  row?: number;
  column?: number;
  place?: number;
}
export interface Inversions {
  /** Shows the inversions of a chord and chooses one. Where no hand can hold that, it takes the nearest. */
  show(c: Chord, wish?: Wish): void;
  /** Goes to one of `stops` and marks it in the list, whose dots say what `labels` asks for. */
  go(index: number, labels: BoxLabels): void;
  readonly grid: Grid;
  /** What the arrows step through. */
  readonly stops: readonly Stop[];
  /** The one that is chosen, and its place among them. */
  readonly stop: Stop;
  readonly at: number;
  /** The chord with the bass that it has in this inversion. */
  readonly chord: Chord;
  /** What to say about one of `stops`: its name, and where it is. */
  wordsFor(index: number): [name: string, where: string];
  /** What belongs together on the neck. */
  rungs(): Rung[];
  /** One after the other for the ear: all on the same strings, or else each inversion once. */
  round(): number[];
}

const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

/** `onPick` runs when one of the drawings was pressed. */
export function mountInversions(list: HTMLElement, onPick: () => void): Inversions {
  let grid = gridOf(chord('C', 'maj'));
  let stops = stopsOf(grid, 3);
  let at = 0;
  /** The string of the lowest note that was chosen last, for each way to lay out a chord. As far up as it goes is 3. */
  const wanted = { pair: 0, small: 3, big: 1 };
  const layout = () => (grid.size === 2 ? 'pair' : grid.size ? 'small' : 'big');

  function choose(row: number, column: number, place = 0) {
    const near = (cell: Stop[]) => Math.abs(cell[0].column - column);
    const [cell] = grid.rows[row].cells.filter((all) => all.length).sort((a, b) => near(a) - near(b) || b[0].column - a[0].column);
    const stop = cell[Math.min(place, cell.length - 1)];
    stops = stopsOf(grid, stop.column);
    at = stops.indexOf(stop);
  }
  /** The same strings again for the next chord, or the highest ones if it has fewer to choose from. */
  function pick(row: number, column: number, place?: number) {
    wanted[layout()] = layout() === 'small' && column === grid.rows[row].cells.length - 1 ? 3 : column;
    choose(row, column, place);
  }

  /** The sections, still empty: go() fills them. */
  function paint() {
    const { chord: whole, rows, size, isOutside } = grid;
    list.dataset.notes = String(Math.min(5, whole.type.formula.length));
    list.innerHTML = rows.map((r, row) => {
      if (!canHold(r)) return '';
      const symbol = size && isOutside ? '' : ` <span>${symbolOf(r.chord)}</span>`;
      const boxes = r.cells.map((cell, column) => (cell.length ? `<button type="button" class="mini" data-column="${column}"></button>` : ''));
      return `<section class="turn" data-row="${row}"><h3>${r.title}${symbol}</h3><div class="minis">${boxes.join('')}</div></section>`;
    }).join('');
  }
  function small(s: Stop, labels: BoxLabels): string {
    const { chord: c, name } = grid.rows[s.row];
    const words = [spokenChord(c), spoken(name), groupOf(s), capital(fretsOf(s)), without(s.missing), spokenBox(s.frets)].filter(Boolean).join('. ');
    return `<span class="sr-only">${words}</span>${drawBox({ ...s, voices: voicesOf(c, s.frets), labels, isInversion: true })}`;
  }

  list.addEventListener('click', (e) => {
    const box = (e.target as Element).closest<HTMLElement>('.mini');
    if (!box) return;
    const [row, column] = [box.closest<HTMLElement>('.turn')!.dataset.row, box.dataset.column].map(Number);
    if (stops[at].row !== row || stops[at].column !== column) pick(row, column); // it may be an octave up already
    onPick();
  });

  return {
    show(c, { row, column, place } = {}) {
      const before = grid;
      grid = gridOf(c);
      if (grid !== before || !list.hasChildNodes()) paint();
      // a bass from outside goes below any inversion
      let to = row ?? rowFor(grid, c);
      if (to < 0) to = grid === before ? stops[at].row : 0;
      if (!canHold(grid.rows[to])) to = grid.rows.findIndex(canHold);
      if (column !== undefined) pick(to, column, place);
      else if (grid !== before || stops[at].row !== to) choose(to, Math.min(grid.rows[to].cells.length - 1, wanted[layout()]), place);
    },
    go(index, labels) {
      at = index;
      const { row, column, place } = stops[at];
      for (const section of list.querySelectorAll<HTMLElement>('.turn')) {
        const isRow = Number(section.dataset.row) === row;
        section.classList.toggle('on', isRow);
        for (const box of section.querySelectorAll<HTMLElement>('.mini')) {
          const isOn = isRow && Number(box.dataset.column) === column;
          box.setAttribute('aria-pressed', String(isOn));
          // the one on the neck may be an octave up
          const shows = `${isOn ? place : 0} ${labels}`;
          if (box.dataset.shows === shows) continue;
          box.dataset.shows = shows;
          box.innerHTML = small(grid.rows[Number(section.dataset.row)].cells[Number(box.dataset.column)][isOn ? place : 0], labels);
        }
      }
    },
    get grid() {
      return grid;
    },
    get stops() {
      return stops;
    },
    get stop() {
      return stops[at];
    },
    get at() {
      return at;
    },
    get chord() {
      return grid.rows[stops[at].row].chord;
    },
    wordsFor(index) {
      const s = stops[index];
      const gone = s.missing.length ? `no ${s.missing.join(', ').replace(/, ([^,]*)$/, ' or $1')}` : '';
      return [grid.rows[s.row].title, [capital(fretsOf(s)), gone].filter(Boolean).join(', ')];
    },
    rungs() {
      if (!grid.size) return [];
      return stops.flatMap((s, stop): Rung[] => {
        const isOn = stop === at;
        if (!isOn && !grid.isLadder) return [];
        const { name, short } = grid.rows[s.row];
        // a bass from outside isn't part of the inversion above it
        const bass = grid.isOutside ? s.column : undefined;
        return [{ stop, frets: s.frets.map((f, string) => (string === bass ? null : f)), bass, name, short, isOn }];
      });
    },
    round() {
      if (grid.isLadder) return [...stops.keys()];
      return grid.rows.filter(canHold).map(({ cells }) => stops.indexOf((cells[stops[at].column]?.[0] ?? cells.find((cell) => cell.length))!));
    },
  };
}
