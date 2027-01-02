/** What there is to know about a chord type: its other names, its formula, how it sounds, and the note that makes it. */
import { itemOf, skillOf, tintOfDegree, type Item } from './items';

/** A number of a formula in its color. A ♯5 and a ♭♭7 have the color of their sound. */
export const number = (degree: string): string => `<span class="chip iv ${tintOfDegree(degree)}">${degree}</span>`;
export function facts({ id, small, hint }: Item): string {
  const { also, sounds } = itemOf(skillOf('chords'), id).facts!;
  const row = (what: string, text: string) => `<div><dt>${what}</dt><dd>${text}</dd></div>`;
  return `<dl class="facts">${row('Also called', also)}${row('Formula', `<span class="formula">${small!.split(' ').map(number).join('')}</span>`)}${row('Sounds', `${sounds}.`)}${row('Listen for', hint)}</dl>`;
}
