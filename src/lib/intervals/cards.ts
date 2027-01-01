/**
 * What the levels from consonant to dissonant mean: a card for each, with
 * short examples to hear in the chosen key. It opens on hover, on a press and
 * from the keyboard.
 */
import { LEVELS, type Case, type Row } from './facts';
import { hush, lowOf, playNotes, stringsFor } from './hear';
import { tintAt } from '../harmony/intervals';
import { noteAt, type NoteName } from '../harmony/notes';
import { scrollGently } from '../screen';

const PLAY = '<svg viewBox="0 0 12 14" width="10" height="12" aria-hidden="true"><path d="M1 1v12l10-6z" fill="currentColor"/></svg>';
const THEN = '<svg viewBox="0 0 20 14" width="20" height="14" role="img" aria-label="then"><path d="M1 7h16M12 2l5.5 5-5.5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/** How far a card stays away from the edge of the window. */
const EDGE = 12;
/** "{5}7" is G7 from the root C. */
const inKey = (words: string, root: NoteName) => words.replace(/\{(.+?)\}/g, (_, degree: string) => noteAt(root, degree));

/** The notes from low to high, with a bracket under the two that matter. */
function rowOf(row: Row, root: NoteName, from: number): string {
  const { notes } = row;
  const chips = notes.map(([degree], i) => `<span class="${i === row.from || i === row.to ? `iv ${tintAt(degree)}` : ''}" data-n="${from + i}">${noteAt(root, degree)}</span>`).join('');
  return `<span class="notes" style="--n:${notes.length}">${chips}${row.name ? `<i style="grid-column:${row.from + 1} / ${row.to + 2}">${row.name}</i>` : ''}</span>`;
}
function caseOf(c: Case, root: NoteName, level: number, index: number): string {
  let from = 0;
  const rows = c.rows.map((row) => {
    const html = rowOf(row, root, from);
    from += row.notes.length;
    return html;
  });
  return `<span class="case"><span class="top"><b>${c.title}</b><button type="button" data-play="${level}-${index}" aria-label="Play ${c.title.toLowerCase()}">${PLAY}Play</button></span><span>${inKey(c.words, root)}</span><span class="rows" style="--rows:${rows.length}">${rows.join(THEN)}</span></span>`;
}
/** The name of a level, which opens its card. */
export function levelName(index: number, root: NoteName): string {
  const { name, title, words, cases } = LEVELS[index];
  // the question mark stays with the last word
  const label = name.replace(/ (\S+)$/, ' <span>$1<i aria-hidden="true">?</i></span>');
  return `<span class="tipped"><button type="button" class="ask" aria-expanded="false" aria-controls="tip-${index}">${label}</button><span id="tip-${index}" class="tip" role="group" aria-label="${name}" hidden><b class="title">${title}</b><span>${words}</span>${cases.map((c, i) => caseOf(c, root, index, i)).join('')}</span></span>`;
}

/** Every note of an example with the moment it sounds, in milliseconds. */
export function timesOf({ rows, apart }: Case): { at: number; semis: number; row: number }[] {
  let start = 0;
  return rows.flatMap(({ notes }, row) => {
    const step = apart && !row ? 450 : 30;
    const first = start;
    // the last note rings a little before the next chord
    start += step * (notes.length - 1) + (apart ? 1400 : 1100);
    return notes.map(([, semis], i) => ({ at: first + i * step, semis, row }));
  });
}
/** Plays an example and lights up each note with its sound. */
function playCase(c: Case, chips: readonly HTMLElement[], root: NoteName, end: () => void): void {
  const times = timesOf(c);
  const low = lowOf(root);
  const spots = c.rows.flatMap(({ notes }) => stringsFor(notes.map(([, semis]) => low + semis)));
  const quiet = () => chips.forEach((chip) => chip.classList.remove('now'));
  const each = (i: number) => {
    if (i && times[i].row !== times[i - 1].row) quiet();
    chips[i].classList.add('now');
  };
  void playNotes(spots.map((spot, i) => ({ spot, at: times[i].at })), each, () => (quiet(), end()));
}

/** Opens and closes the cards in this part of the page. */
export function mountCards(part: HTMLElement, rootNow: () => NoteName): void {
  const holder = (e: Event | FocusEvent, at: EventTarget | null = e.target) => (at instanceof Element ? at.closest<HTMLElement>('.tipped') : null);
  /** The card whose example plays. */
  let playing: HTMLElement | null = null;
  /**
   * The name that a mouse rests on, which keeps its card open. A press can't
   * tell by itself: on an iPhone it says that it came from a mouse (WebKit bug
   * 282988), and older versions of Safari don't say.
   */
  let hovered: HTMLElement | null = null;
  function open(of: HTMLElement | null): void {
    for (const tipped of part.querySelectorAll<HTMLElement>('.tipped')) {
      const tip = tipped.querySelector<HTMLElement>('.tip')!;
      const show = tipped === of;
      if (tip.hidden === !show) continue;
      tip.hidden = !show;
      tipped.querySelector('.ask')!.setAttribute('aria-expanded', String(show));
      if (!show) {
        if (playing === tip) hush();
        continue;
      }
      // in the middle under its name, but inside the page, and above the name where only that has room
      tip.style.translate = '';
      tip.classList.remove('up');
      const { left, right, bottom, height } = tip.getBoundingClientRect();
      tip.classList.toggle('up', bottom > innerHeight - EDGE && tipped.getBoundingClientRect().top - height > EDGE);
      const over = Math.min(0, document.documentElement.clientWidth - EDGE - right) + Math.max(0, EDGE - left);
      if (over) tip.style.translate = `${over}px`;
    }
  }
  /** Where neither side has room for all of a card, the page moves. Not for a mouse that only passes by. */
  function reveal(of: HTMLElement | null): void {
    const tip = of?.querySelector<HTMLElement>('.tip:not([hidden])');
    if (tip) scrollGently(Math.max(0, Math.min(tip.getBoundingClientRect().bottom + EDGE - innerHeight, of!.getBoundingClientRect().top - EDGE)));
  }
  const isMouse = (e: PointerEvent) => e.pointerType === 'mouse';
  part.addEventListener('pointerover', (e) => {
    hovered = isMouse(e) ? holder(e) : null;
    if (hovered) open(hovered);
  });
  part.addEventListener('pointerout', (e) => {
    const of = isMouse(e) && holder(e);
    if (!of || holder(e, e.relatedTarget) === of) return;
    hovered = null;
    open(null);
  });
  part.addEventListener('focusin', (e) => {
    if (!(e.target as Element).matches(':focus-visible')) return;
    open(holder(e));
    reveal(holder(e));
  });
  part.addEventListener('focusout', (e) => {
    const of = holder(e);
    if (of && holder(e, e.relatedTarget) !== of && !of.matches(':hover')) open(null);
  });
  document.addEventListener('click', (e) => {
    const of = holder(e);
    if (!of) return open(null);
    const tip = of.querySelector<HTMLElement>('.tip')!;
    const button = (e.target as Element).closest<HTMLElement>('[data-play]');
    if (button) {
      const [level, index] = button.dataset.play!.split('-').map(Number);
      playCase(LEVELS[level].cases[index], [...button.closest('.case')!.querySelectorAll<HTMLElement>('[data-n]')], rootNow(), () => (playing = null));
      playing = tip;
    } else if ((e.target as Element).closest('.ask')) {
      open(tip.hidden || of === hovered ? of : null);
      reveal(of);
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const of = document.activeElement?.closest<HTMLElement>('.tipped');
    if (of && document.activeElement!.closest('.tip')) of.querySelector<HTMLElement>('.ask')!.focus();
    open(null);
  });
}
