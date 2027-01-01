/** "Pick a key": every chord of the key, by step, from the main ones to the adventurous. */
import { forBoth } from '../chord-lookup/parts';
import { spokenChord, symbolOf, type Chord } from '../harmony/chords';
import { keyName, parallelOf, type Key } from '../harmony/keys';
import { noteAt, spoken } from '../harmony/notes';
import { entriesIn, entryChord, type Entry, type Group } from '../harmony/palette';
import { kindOf, songsWith } from '../harmony/songs';
import { targetOf, whyInKey } from '../harmony/why';

export interface Told {
  chord: Chord;
  roman: string;
  why: string;
  more: string;
}
const ORDER: Record<Key['mode'], readonly Group[]> = {
  major: ['main', 'seventh', 'color', 'blues', 'leads', 'borrowed', 'further'],
  minor: ['main', 'raised', 'seventh', 'color', 'leads', 'borrowed', 'further'],
};
const titleOf = (key: Key, group: Group): string =>
  ({
    main: 'Main chords',
    raised: `With the raised 7, ${noteAt(key.tonic, '7')}`,
    seventh: 'With a 7th',
    color: 'More color',
    blues: 'Blues',
    leads: 'Dominants that lead to the main chords',
    borrowed: key.mode === 'major' ? `Borrowed from ${keyName(parallelOf(key))}` : `Borrowed from other scales on ${key.tonic}`,
    further: 'Further out',
  })[group];

/** A long name may break in two where a tile is very narrow: "Am" and "(add9)", "Fmaj7" and "♯11". */
const breakable = (symbol: string) => symbol.replace(/(..)(\()|(maj7)([♭♯])/, (_, a, b, c, d) => `${a ?? c}<wbr>${b ?? d}`);

/** The color of a chord, here and on the Circle of Fifths: home, or its kind. */
export const toneOf = (c: Chord, degree: string): string => {
  if (degree === '1') return 'home';
  const kind = kindOf(c);
  return kind === 'minor' ? 'minor' : kind === 'diminished' ? 'dim' : 'major';
};

/** How usual a chord is, where the songs were counted by exactly this kind of chord. Their keys differ, so the home note stands for all of them. */
function usual(key: Key, e: Entry, c: Chord): string {
  if (!['maj', 'm', 'dim', '7'].includes(e.type) || (e.group === 'main' && e.degree === '1')) return '';
  const share = songsWith(key).share(c);
  return `Moved to ${key.tonic}, ${share < 1 ? 'fewer than 1' : Math.round(share)} of 100 songs in a ${key.mode} key ${Math.round(share) > 1 ? 'have' : 'has'} it.`;
}
export const tell = (key: Key, e: Entry): Told => {
  const c = entryChord(key, e);
  return { chord: c, roman: e.roman, why: whyInKey(key, e), more: usual(key, e, c) };
};

/** The rows of the key as HTML. `at(i)` gives back the entry behind tile i. */
export function drawPalette(key: Key): { html: string; entries: Entry[] } {
  const entries: Entry[] = [];
  const tile = (e: Entry) => {
    const c = entryChord(key, e);
    const to = e.target && targetOf(key, e);
    const i = entries.push(e) - 1;
    const above = to ? `to ${symbolOf(to)}` : e.group === 'color' ? '' : e.roman;
    return `<button type="button" class="tile${e.group === 'main' ? ` is-${toneOf(c, e.degree)}` : ''}" style="--long:${[...symbolOf(c)].length}" data-i="${i}" tabindex="-1" aria-pressed="false">${forBoth(`${spokenChord(c)}, ${to ? `to ${spokenChord(to)}` : spoken(e.roman)}`, `${above && `<i>${above}</i>`}<b>${breakable(symbolOf(c))}</b>`)}</button>`;
  };
  const html = ORDER[key.mode]
    .map((group) => {
      const list = entriesIn(key.mode, group);
      const steps = [1, 2, 3, 4, 5, 6, 7].map((step) => `<div class="step">${list.filter((e) => e.step === step).map(tile).join('')}</div>`).join('');
      return `<section><h2 id="row-${group}">${titleOf(key, group)}</h2><div class="steps" role="toolbar" aria-labelledby="row-${group}">${steps}</div></section>`;
    })
    .join('');
  return { html, entries };
}
