/** Small things that Chord Lookup and the pages with patterns share. */
import type { Degree, NoteName } from '../harmony/notes';
import { spoken } from '../harmony/notes';

export const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;

/** The chord's formula, with the note of each step below it. `out` are steps that nobody plays here. */
export function formulaCells(degrees: readonly Degree[], notes: readonly NoteName[], out: readonly Degree[] = []): string {
  return degrees
    .map((d, i) => {
      const missing = out.includes(d);
      const kind = d === '1' ? ' class="root"' : missing ? ' class="out"' : '';
      return `<div${kind}><dt aria-label="${spoken(d)}">${d}</dt><dd aria-label="${spoken(notes[i])}${missing ? ', not played' : ''}">${notes[i]}</dd></div>`;
    })
    .join('');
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
  at.children[1].textContent = symbol;
}
