/** Small things that Chord Lookup and the pages with patterns share. */
import type { Chord } from '../harmony/chords';
import type { Degree, NoteName } from '../harmony/notes';
import { spoken } from '../harmony/notes';

export const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;

/** The chord's formula, with the note of each step below it. `out` are steps that nobody plays here. A bass other than the root is marked, and gets a cell of its own only if it isn't part of the chord. */
export function formulaCells(degrees: readonly Degree[], notes: readonly NoteName[], out: readonly Degree[] = [], bass?: Chord['bass']): string {
  const cell = (kind: string, d: Degree, note: NoteName, more = '') => `<div class="${kind}"><dt aria-label="${spoken(d)}">${d}</dt><dd aria-label="${spoken(note)}${more}">${note}</dd></div>`;
  const cells = degrees.map((d, i) => {
    if (d === bass?.degree) return cell('bass', d, notes[i], ', in the bass');
    const missing = out.includes(d);
    return cell(d === '1' ? 'root' : missing ? 'out' : '', d, notes[i], missing ? ', not played' : '');
  });
  if (bass && !degrees.includes(bass.degree)) cells.push(cell('bass apart', bass.degree, bass.note, ', in the bass'));
  return cells.join('');
}

/** The one that is chosen in a group of radio buttons. */
export const chosen = (group: HTMLElement): string => group.querySelector<HTMLInputElement>('input:checked')!.value;
export function choose(group: HTMLElement, value: string): void {
  const input = [...group.querySelectorAll<HTMLInputElement>('input')].find((i) => i.value === value);
  if (input) input.checked = true;
}

/** What a button holds: words for screen readers, and a symbol or drawing for the eyes. */
export const forBoth = (words: string, eyes: string): string => `<span class="sr-only">${words}</span><span class="eyes" aria-hidden="true">${eyes}</span>`;
/** Writes a symbol for the eyes and its name for screen readers. */
export function write(at: HTMLElement, symbol: string, words: string): void {
  at.innerHTML = '<span class="sr-only"></span><span aria-hidden="true"></span>';
  at.children[0].textContent = words;
  // on a narrow screen a long name breaks before its bass
  const slash = symbol.lastIndexOf('/');
  if (slash > 0 && /[A-G]/.test(symbol[slash + 1])) at.children[1].append(symbol.slice(0, slash), document.createElement('wbr'), symbol.slice(slash));
  else at.children[1].textContent = symbol;
}
