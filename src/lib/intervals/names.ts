/** The names of every sound from a unison to a double octave, and the words around them. */
import { degreeOf, halfSteps, interval, isEveryday, isPerfect, LETTERS, noteAbove, ordinal, tintOf, withArticle, type Interval } from '../harmony/intervals';
import type { NoteName } from '../harmony/notes';
import { levelOf, MEET } from './facts';

/** Every sound has two names: the everyday one, and one with the letter before or after. The tritone's are both everyday. */
const NUMBERS: readonly (readonly [number, number])[] = [[1, 2], [2, 1], [2, 3], [3, 2], [3, 4], [4, 3], [4, 5], [5, 6], [6, 5], [6, 7], [7, 6], [7, 8], [8, 7]];
export type Names = readonly [Interval, Interval];
/** By octaves, 0 or 1, and then by the half steps above them, 0 to 12. */
export const NAMES: readonly (readonly Names[])[] = [0, 1].map((octave) => NUMBERS.map((two, i) => two.map((n) => interval(n + 7 * octave, i + 12 * octave)!) as unknown as Names));

export const either = (words: readonly string[]): string => words.join(' or ');
/** The note at the top, which can take three signs: C𝄪 up to a doubly augmented 4th. */
export const topOf = (root: string, n: Interval): string => noteAbove(root, n, 3)!;
export const upTo = (from: string, n: Interval, to: string): string => `${from} ${n.semis ? 'up to' : 'and'} ${to}`;

/** In theory every augmented or diminished interval is dissonant, also where it sounds like a smooth one. Empty if its level says so already. */
export const inTheory = (n: Interval): string => (!/^(major|minor|perfect)$/.test(n.quality) && !/dissonance/.test(levelOf(n.semis).name) ? 'In theory it counts as dissonant.' : '');

const usage = (n: Interval): string => {
  const second = NAMES.some((all) => all.some(([, other]) => other.short === n.short));
  return isEveryday(n) ? 'Everyday name' : second ? 'Second name' : 'Very rare name';
};
const PERFECT = ['diminished', 'perfect', 'augmented'];
const OTHER = ['diminished', 'minor', 'major', 'augmented'];

/** One of the names of a sound, and why it is right: its letters give the number, and its half steps the word in front. */
export function nameCard(n: Interval, from: NoteName, to: string): string {
  const kind = usage(n);
  const tint = tintOf(n);
  const start = LETTERS.indexOf(from[0]);
  const root = `<span class="iv i1">${from}<small>root</small></span>`;
  const top = `<span class="iv ${tint}">${to}</span>`;
  const between = Array.from({ length: Math.max(0, n.number - 2) }, (_, i) => `<span>${LETTERS[(start + i + 1) % 7]}</span>`).join('');
  const letters = n.number > 1 ? root + between + top : to === from ? root : `<span class="one">${root}${top}</span>`;

  const usual = isPerfect(n.number) ? PERFECT : OTHER;
  const all = ['triply diminished', 'doubly diminished', ...usual, 'doubly augmented', 'triply augmented'];
  const here = all.indexOf(n.quality);
  // the usual ones, and the rare ones as far as this name goes
  const ladder = all.slice(Math.min(2, here), Math.max(usual.length + 2, here + 1)).map((quality) => ({ quality, semis: n.semis + all.indexOf(quality) - here })).filter(({ semis }) => semis >= 0);

  const smaller = n.semis > 12 || n.number > 8 ? interval(n.number - 7, n.semis - 12) : null;
  const meet = MEET[n.short] ?? (/ly /.test(n.quality) ? 'Almost never.' : smaller ? `An octave wider than the ${smaller.name}.` : `${upTo(from, n, to)}. Rare.`);
  return `<article class="name iv-name ${tint}${kind === 'Everyday name' ? '' : ' second'}">
    <header><b class="chip iv ${tint}">${n.short}</b><div><h3>${n.name}</h3><p>${kind}</p></div><dl><div><dt>Degree</dt><dd>${degreeOf(n)}</dd></div><div><dt>From ${from}</dt><dd>${to}</dd></div></dl></header>
    <div class="letters${n.number > 8 ? ' many' : ''}">${letters}</div>
    <p>${n.number} letter${n.number > 1 ? 's' : ''}, so it is ${withArticle(ordinal(n.number))}.</p>
    <div class="ladder">${ladder.map(({ quality, semis }) => `<span${quality === n.quality ? ` class="iv ${tint}"` : ''}><b>${semis}</b>${quality}</span>`).join('')}</div>
    <p>${halfSteps(n.semis)}, so it is ${n.quality}.</p>
    <p class="meet"><b>Where you meet it</b>${[meet, inTheory(n)].join(' ').trim()}</p>
  </article>`;
}
