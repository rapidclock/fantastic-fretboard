/** "Pick chords": what goes with them, and what can take the place of one, as lists. */
import { forBoth } from '../chord-lookup/parts';
import { spokenChord, symbolOf, type Chord } from '../harmony/chords';
import type { Key } from '../harmony/keys';
import { spoken } from '../harmony/notes';
import { countedAs, kindOf } from '../harmony/songs';
import { companionsOf, swapsFor, type Closeness, type Idea } from '../harmony/suggest';
import { listed } from '../harmony/why';

export type Offer = Idea & { /** What pressing the button does. */ act: 'add' | 'swap'; more: string };

const USUAL: [number, string][] = [
  [50, 'Most common'],
  [20, 'Common'],
  [5, 'Less common'],
  [0, 'Adventurous'],
];
const CLOSE: [Closeness, string, number][] = [
  ['color', 'Same chord, other colors', 5],
  ['shares', 'Shares most of its notes', 3],
  ['plain', 'Plainer', 1],
  ['borrowed', 'Darker or brighter', 3],
  ['bold', 'Bolder', 4],
];

function row(o: Offer, i: number, full: boolean, percent = ''): string {
  const name = spokenChord(o.chord);
  return `<li><button type="button" class="tile" style="--long:${[...symbolOf(o.chord)].length}" data-i="${i}" aria-pressed="false">${forBoth(`${name}${o.roman ? `, ${spoken(o.roman)}` : ''}`, `<i>${o.roman || '&nbsp;'}</i><b>${symbolOf(o.chord)}</b>`)}</button><p>${percent ? `<b>${percent}</b> ` : ''}${o.why}</p><button type="button" class="btn act" data-i="${i}" aria-label="${o.act === 'add' ? 'Add' : 'Swap in'} ${name}"${o.act === 'add' && full ? ' disabled' : ''}>${o.act === 'add' ? 'Add' : 'Swap'}</button></li>`;
}
const section = (title: string, rows: string) => (rows ? `<section><h3>${title}</h3><ul>${rows}</ul></section>` : '');

export interface Lists {
  goes: string;
  swaps: string;
  /** What the percentages count. */
  counted: string;
  offers: Offer[];
}
/** `full` says that there is no room for another chord. */
export function drawLists(key: Key, chords: readonly Chord[], at: number, full: boolean): Lists {
  const offers: Offer[] = [];
  const { ideas, having } = companionsOf(key, chords);
  const goes = USUAL.map(([least, title], n) => {
    const most = n ? USUAL[n - 1][0] : 101;
    return section(
      title,
      ideas
        .filter((c) => Math.round(c.share) >= least && Math.round(c.share) < most)
        .map((c) => {
          const percent = c.share < 1 ? 'under 1%' : `${Math.round(c.share)}%`;
          return row(offers[offers.push({ ...c, act: 'add', more: '' }) - 1], offers.length - 1, full, percent);
        })
        .join(''),
    );
  }).join('');
  const all = swapsFor(key, chords[at]);
  const swaps = CLOSE.map(([closeness, title, most]) =>
    section(
      title,
      all
        .filter((s) => s.closeness === closeness)
        .slice(0, most)
        .map((s) => row(offers[offers.push({ ...s, act: 'swap', more: '' }) - 1], offers.length - 1, full))
        .join(''),
    ),
  ).join('');
  const names = [...new Set(having.map((c) => symbolOf(countedAs(c))))];
  const inKey = `songs in a ${key.mode} key`;
  const moved = `with every song moved to ${key.tonic}`;
  const counted = names.length
    ? `The % says how many ${inKey} that have ${listed(names)} also have the chord, ${moved}.`
    : `${chords.some(kindOf) ? `Too few songs have all of these. The % says how many of all ${inKey}` : `The % says how many ${inKey}`} have the chord, ${moved}.`;
  return { goes, swaps, counted, offers };
}
