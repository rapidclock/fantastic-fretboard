/**
 * What the levels from consonant to dissonant mean: a card for each, with
 * short examples to hear in the chosen key. It opens on hover, on a press and
 * from the keyboard.
 */
import { LEVELS, type Case, type Row } from './facts';
import { inTime, lowOf, stringsFor } from './hear';
import { play, preload } from '../audio';
import { tintAt } from '../harmony/intervals';
import { noteAt, type NoteName } from '../harmony/notes';

const PLAY = '<svg viewBox="0 0 12 14" width="10" height="12" aria-hidden="true"><path d="M1 1v12l10-6z" fill="currentColor"/></svg>';
const THEN = '<svg viewBox="0 0 20 14" width="20" height="14" role="img" aria-label="then"><path d="M1 7h16M12 2l5.5 5-5.5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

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
function playCase(tip: HTMLElement, c: Case, chips: HTMLElement[], root: NoteName): void {
  const times = timesOf(c);
  const low = lowOf(root);
  const spots = c.rows.flatMap(({ notes }) => stringsFor(notes.map(([, semis]) => low + semis)));
  for (const spot of spots) preload(...spot);
  const quiet = () => tip.querySelectorAll('.now').forEach((chip) => chip.classList.remove('now'));
  quiet();
  const steps = times.map(({ at, row }, i): [number, () => void] => [
    at,
    () => {
      if (i && row !== times[i - 1].row) quiet();
      void play(...spots[i]);
      chips[i].classList.add('now');
    },
  ]);
  inTime([...steps, [times[times.length - 1].at + 1700, quiet]]);
}

/** Opens and closes the cards in this part of the page. */
export function mountCards(part: HTMLElement, rootNow: () => NoteName): void {
  const holder = (e: Event | FocusEvent, at: EventTarget | null = e.target) => (at instanceof Element ? at.closest<HTMLElement>('.tipped') : null);
  function open(of: HTMLElement | null): void {
    for (const tipped of part.querySelectorAll<HTMLElement>('.tipped')) {
      const tip = tipped.querySelector<HTMLElement>('.tip')!;
      const show = tipped === of;
      if (tip.hidden === !show) continue;
      tip.hidden = !show;
      tipped.querySelector('.ask')!.setAttribute('aria-expanded', String(show));
      if (!show) continue;
      // in the middle under its name, but inside the page, and above the name where only that has room
      tip.style.translate = '';
      tip.classList.remove('up');
      const { left, right, bottom, height } = tip.getBoundingClientRect();
      const edge = 12;
      tip.classList.toggle('up', bottom > innerHeight - edge && tipped.getBoundingClientRect().top - height > edge);
      const over = Math.min(0, document.documentElement.clientWidth - edge - right) + Math.max(0, edge - left);
      if (over) tip.style.translate = `${over}px`;
    }
  }
  const isMouse = (e: PointerEvent) => e.pointerType === 'mouse';
  part.addEventListener('pointerover', (e) => {
    const of = isMouse(e) && holder(e);
    if (of) open(of);
  });
  part.addEventListener('pointerout', (e) => {
    const of = isMouse(e) && holder(e);
    if (of && holder(e, e.relatedTarget) !== of) open(null);
  });
  part.addEventListener('focusin', (e) => {
    if ((e.target as Element).matches(':focus-visible')) open(holder(e));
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
      const own = button.closest('.case')!;
      playCase(tip, LEVELS[level].cases[index], [...own.querySelectorAll<HTMLElement>('[data-n]')], rootNow());
    } else if ((e.target as Element).closest('.ask') && (e as PointerEvent).pointerType !== 'mouse') open(tip.hidden ? of : null);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const of = document.activeElement?.closest<HTMLElement>('.tipped');
    if (of && document.activeElement!.closest('.tip')) of.querySelector<HTMLElement>('.ask')!.focus();
    open(null);
  });
}
