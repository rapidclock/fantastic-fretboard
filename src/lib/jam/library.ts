/** What there is to pick from: the site's progressions, the jams that someone saved, and whatever chords they type. */
import { SONGS } from '../../data/progressions';
import { spokenChord, symbolOf } from '../harmony/chords';
import { keyName } from '../harmony/keys';
import { homeName, wholeIn } from '../progressions/keys';
import { find, readChords, usesFor, type Found } from '../progressions/related';
import { escape, faceHtml, sayStrip, stripHtml } from '../progressions/strip';
import { partsOf } from './chart';
import { MOST_BARS, alike, barsIn, chordOf, keyOf, piecesOf, slotsOf, toneOf, type Jam, type Slot } from './jam';
import type { SavedJam } from './saved';
import { styleOf } from './styles';
import { isTooLong, readLine } from './typed';

/** The tabs: all of the site's progressions, those of one sound, and what someone saved. */
export type Tab = '' | 'major' | 'minor' | 'blues' | 'custom';
export const TABS: readonly (readonly [Tab, string])[] = [['', 'All'], ['major', 'Major'], ['minor', 'Minor'], ['blues', 'Blues'], ['custom', 'Custom']];
export interface Look {
  words: string;
  tab: Tab;
  /** One of their own that gets another name, or that they are asked about before it goes. */
  doing: { id: string; what: 'rename' | 'delete' } | null;
}

/** So many bars of a long one are enough to know it by. */
const SEEN = 16;
/** The songs that say most about a progression. */
const SONGS_SEEN = 3;
/** Like the site's strips, which have twelve units to a bar and four bars to a row. */
const [BAR, ROW] = [12, 48];

/** A jam as a strip. A chord that goes on keeps its cell, up to the end of the row. */
function stripOf(jam: Jam, home: number): string {
  const key = keyOf(jam, home);
  const bars = jam.bars.slice(0, SEEN);
  // a chord of one beat needs twice the room
  const isFine = bars.some((bar) => piecesOf(bar).some(({ slot, len }) => slot && len * 2 < jam.per));
  const spans: { slot: Slot | null; units: number }[] = [];
  let at = 0;
  for (const { slot, len } of bars.flatMap(piecesOf)) {
    const last = spans.at(-1);
    const units = (BAR * (isFine ? 2 : 1) * len) / jam.per;
    if (last?.slot && alike(last.slot, slot) && at % ROW) last.units += units;
    else spans.push({ slot, units });
    at += units;
  }
  const cells = spans.map(({ slot, units }) => {
    const look = slot ? `${toneOf(key, jam, slot)}${units < BAR ? ' part' : ''}` : 'rest';
    return `<span class="cell ${look}" style="--u:${units};--bars:${Math.max(1, units / BAR)}">${slot ? faceHtml(partsOf(chordOf(key, slot))) : ''}</span>`;
  });
  return `<span class="strip${bars.length < jam.bars.length ? ' more' : ''}" aria-hidden="true">${cells.join('')}</span>`;
}
/** The same in words. */
const sayChords = (jam: Jam, home: number) => slotsOf(jam.bars.slice(0, SEEN)).map((slot) => spokenChord(chordOf(keyOf(jam, home), slot))).join(', ');
/** How many bars there are, if the strip doesn't show all of them. */
const sizeOf = (jam: Jam) => (jam.bars.length > SEEN ? `${barsIn(jam)} bars` : '');

const PENCIL = '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M3 15l.9-3.6L12 3.3a1.6 1.6 0 0 1 2.3 0l.4.4a1.6 1.6 0 0 1 0 2.3L6.6 14.1z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>';
const BIN = '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M3 4.8h12M7 4.6V2.9h4v1.7M4.6 4.8l.7 10.3h7.4l.7-10.3M7.6 7.8v4.4M10.4 7.8v4.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

interface Entry {
  /** What the button stands for. */
  data: string;
  strip: string;
  name?: string;
  more: string;
  /** The strip in words. */
  said: string;
  isOn: boolean;
}
const entry = ({ data, strip, name = '', more, said, isOn }: Entry): string =>
  `<button type="button" class="take" ${data}${isOn ? ' aria-current="true"' : ''}>${strip}<span class="about">${name && `<b>${escape(name)}</b>`}${more && `<small>${escape(more)}</small>`}<span class="sr-only">${escape(said)}</span></span></button>`;

/** One that someone saved. It can get another name, and it can go. */
function ownRow(one: SavedJam, { doing }: Look, current: string | undefined): string {
  const { id, jam, home, time, bpm, style } = one;
  const name = escape(one.name);
  const what = doing?.id === id ? doing.what : '';
  if (what === 'rename')
    return `<li class="own"><form class="naming"><input class="field" value="${name}" maxlength="40" autocomplete="off" enterkeyhint="done" aria-label="Name" /><button class="btn go">Save</button><button type="button" class="btn" data-stop>Cancel</button><p class="taken" role="alert" hidden></p></form></li>`;
  if (what === 'delete')
    return `<li class="own"><div class="naming"><p>Delete “${name}”?</p><button type="button" class="btn danger" data-gone="${id}">Delete</button><button type="button" class="btn" data-stop>Cancel</button></div></li>`;
  const how = [keyName(keyOf(jam, home)), sizeOf(jam), time, `${bpm} bpm`, styleOf(style).name].filter(Boolean).join(', ');
  return `<li class="own">${entry({ data: `data-own="${id}"`, strip: stripOf(jam, home), name: one.name, more: how, said: sayChords(jam, home), isOn: id === current })}<button type="button" class="round" data-rename="${id}" aria-label="Rename ${name}">${PENCIL}</button><button type="button" class="round" data-delete="${id}" aria-label="Delete ${name}">${BIN}</button></li>`;
}
function siteRow({ progression: p, home: typedIn }: Found, home: number, words: string, current: string | undefined): string {
  const at = typedIn ?? home;
  const key = homeName(p, at);
  const songs = usesFor(p, { words }).slice(0, SONGS_SEEN).map(({ song }) => SONGS[song].title).join(', ');
  return `<li>${entry({ data: `data-from="${p.id}" data-home="${at}"`, strip: stripHtml(p, { face: (chord) => partsOf(wholeIn(key, chord)) }), name: p.name, more: songs, said: sayStrip(p, (chord) => spokenChord(wholeIn(key, chord))), isOn: p.id === current })}</li>`;
}

/** The chords one after another, to find some of them in a longer progression. */
const signsOf = (jam: Jam, home: number) => slotsOf(jam.bars).map((slot) => `${symbolOf(chordOf(keyOf(jam, home), slot))}|`).join('');

/** `home` is the key that someone plays in, and `current` the one that is on the page. */
export function listHtml(look: Look, own: readonly SavedJam[], home: number, current: string | undefined): string {
  const words = look.words.trim();
  if (isTooLong(words)) return `<p class="none">${MOST_BARS} bars is the limit.</p>`;
  const typed = readLine(words);
  const { tab } = look;
  const isCustom = tab === 'custom';
  let html = '';
  if (typed) {
    const { jam, home } = typed;
    html += `<h2>Your chords</h2><ul><li>${entry({ data: 'data-typed', strip: stripOf(jam, home), name: 'Jam on these', more: [keyName(keyOf(jam, home)), sizeOf(jam)].filter(Boolean).join(', '), said: sayChords(jam, home), isOn: false })}</li></ul>`;
  }
  // theirs have a tab of their own, and a search finds them everywhere
  const has = ({ name, jam, home }: SavedJam) => !words || name.toLowerCase().includes(words.toLowerCase()) || (!!typed && signsOf(jam, home).includes(signsOf(typed.jam, typed.home)));
  const sounds = ({ jam }: SavedJam) => isCustom || !tab || (tab === 'blues' ? !!jam.blues : jam.mode === tab && !jam.blues);
  const mine = isCustom || words ? own.filter((one) => has(one) && sounds(one)) : [];
  if (mine.length) html += `${typed || !isCustom ? '<h2>Custom</h2>' : ''}<ul>${mine.map((one) => ownRow(one, look, current)).join('')}</ul>`;
  if (isCustom) return html || `<p class="none">${own.length ? 'Nothing found.' : 'The jams you save are kept here.'}</p>`;

  const found = find({ sound: tab || undefined, words });
  // those with the most songs first: they are the ones that people know
  const sorted = words ? found : [...found].sort((a, b) => b.progression.uses.length - a.progression.uses.length);
  if (found.length) html += `${mine.length || typed ? `<h2>${typed ? 'Like these' : 'All'}</h2>` : ''}<ul>${sorted.map((one) => siteRow(one, home, words, current)).join('')}</ul>`;
  return html || `<p class="none">${readChords(words) ? 'No progression goes like this.' : 'Nothing found.'}</p>`;
}
