/** What the Harmonizer draws: the song, where it can go from here, and the ways to play a chord. Each button has a data-id, so that the focus finds it again once it is drawn anew. */
import { drawBox, spokenBox } from '../chord-box';
import { forBoth } from '../chord-lookup/parts';
import { over, spokenChord, symbolOf, type Chord } from '../harmony/chords';
import { pitchOf, spoken, type NoteName } from '../harmony/notes';
import { voicesOf } from '../harmony/shapes';
import { pitchClassAt, type PitchClass } from '../theory';
import { MOST_CHORDS } from './address';
import type { Column, Option } from './options';
import { isEmpty, type Song } from './song';
import { canPlay, type Turn, type Way } from './ways';

/** A note's name in this song, and as part of this chord. */
type NameOf = (pitch: PitchClass, c?: Chord | null) => NoteName;

export const sameChord = (a: Chord, b: Chord | null): boolean => !!b && pitchOf(a.root) === pitchOf(b.root) && a.type.id === b.type.id;
export const listed = (names: readonly string[], word = 'and'): string => (names.length > 1 ? `${names.slice(0, -1).join(', ')} ${word} ${names[names.length - 1]}` : (names[0] ?? ''));
/** Long names get smaller letters, so that they stay in their place: from 1 for C to 6 for C♯maj7♯11. */
export const sizeOf = (name: string): number => [3, 4, 6, 8, 10, Infinity].findIndex((end) => name.length < end) + 1;

const box = ({ chord: c, shape }: Way) => drawBox({ ...shape, voices: voicesOf(c, shape.frets), labels: 'fingers', steady: true });
const CROSS = '<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2 2l8 8m0-8l-8 8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

/** The places of the song in rows: the tune above, the chords below. Few places are large, and more are small. */
export function sheetHtml({ places, open }: Song, playing: number, isPhone: boolean, nameOf: NameOf): string {
  const last = places[places.length - 1];
  const isFull = places.length >= MOST_CHORDS;
  /** After the last place comes a button for one more. */
  const goesOn = !isFull && !isEmpty(last);
  const slots = places.length + Number(goesOn);
  const isLarge = slots <= 4;
  const each = isLarge || isPhone ? 4 : 8;

  function tune(i: number): string {
    const p = places[i];
    if (!p) return `<div class="place is-tune${goesOn && i === places.length ? '' : ' is-none'}"></div>`;
    const isOpen = i === open;
    const notes = p.notes.map(([s, f], n) => {
      const name = nameOf(pitchClassAt(s, f), p.way?.chord);
      return isOpen ? `<button type="button" class="note" data-id="note-${n}" data-off-note="${n}">${forBoth(`Take ${spoken(name)} away`, name)}</button>` : `<span class="note">${forBoth(spoken(name), name)}</span>`;
    });
    const off = isOpen && !isEmpty(p) ? `<button type="button" class="off${i === playing ? ' is-playing' : ''}" data-id="off" data-off="${i}"><span class="sr-only">Remove ${p.way ? spokenChord(p.way.chord) : 'this place'}</span>${CROSS}</button>` : '';
    return `<div class="place is-tune${isOpen ? ' is-open' : ''}" data-open="${i}"><div class="notes${p.notes.length > 4 ? ' has-many' : ''}">${notes.join('')}</div>${off}</div>`;
  }
  function chord(i: number): string {
    const p = places[i];
    if (!p) {
      if (!goesOn || i !== places.length) return '<div class="place is-chord is-none"></div>';
      return `<div class="place is-chord is-free"><button type="button" class="next${places[open].way || open < places.length - 1 ? ' is-ready' : ''}" data-id="next" data-next>${forBoth('Add the next chord', '+')}</button></div>`;
    }
    const isOpen = i === open;
    const c = p.way?.chord;
    const name = c ? symbolOf(c) : '';
    const inside = c ? `${box(p.way!)}<b data-size="${sizeOf(name)}">${forBoth(spokenChord(c), name.replace(/\/(?=[A-G])/, '<wbr>/'))}</b>` : `<i class="what">${forBoth('No chord yet', '?')}</i>`;
    const gap = isFull || (isOpen && !c) ? '' : `<button type="button" class="gap" data-id="gap-${i}" data-gap="${i}">${forBoth(`Add a chord before ${c ? spokenChord(c) : 'this place'}`, '+')}</button>`;
    const isLastRow = i - (i % each) + each >= slots;
    const states = [i % each ? '' : 'is-left', isOpen && 'is-open', isOpen && !isLastRow && 'is-closed', i === playing && 'is-playing'].filter(Boolean);
    return `<div class="place is-chord ${states.join(' ')}">${gap}<button type="button" class="chord" data-id="chord-${i}" data-open="${i}" aria-pressed="${isOpen}">${inside}</button></div>`;
  }
  const side = (kind: string, name: string) => `<div class="side ${kind}">${name && `<h2>${name}</h2>`}</div>`;
  const rows = Array.from({ length: Math.ceil(slots / each) }, (_, row) => {
    const cells = Array.from({ length: each }, (_, n) => row * each + n);
    return `<div class="sheet${isLarge ? '' : ' is-small'}">${side('is-tune', row ? '' : 'Your tune')}${cells.map(tune).join('')}${side('is-chords', row ? '' : 'Your chords')}${cells.map(chord).join('')}</div>`;
  });
  return rows.join('');
}

/** The cards with the chords to go on with, by what they do. */
export function columnsHtml(columns: readonly Column[], isShown: (o: Option, at: number, c: Column) => boolean, chosen: Chord | null, tune: readonly PitchClass[], nameOf: NameOf): string {
  const held = (o: Option) => {
    if (!tune.length) return '';
    // G♯ in E, although the tune may have it as A♭ so far
    const dots = tune.map((p) => `<u${o.held.includes(p) ? '' : ' class="is-out"'}>${nameOf(p, o.chord)}</u>`).join('');
    return `<i class="dots" aria-hidden="true">${dots}</i><span class="sr-only">${o.held.length ? `Holds ${listed(o.held.map((p) => spoken(nameOf(p, o.chord))))}.` : 'Holds none of your notes.'}</span>`;
  };
  const card = (o: Option, k: number, i: number) => {
    const name = symbolOf(o.chord);
    return `<button type="button" class="card${tune.length && !o.held.length ? ' is-out' : ''}" data-id="card-${k}-${i}" data-card="${k}-${i}" aria-pressed="${sameChord(o.chord, chosen)}"><b data-size="${sizeOf(name)}">${forBoth(spokenChord(o.chord), name)}</b><span class="says">${o.says}</span>${held(o)}</button>`;
  };
  return columns
    .map((c, k) => `<div class="column"><h3>${c.title}</h3><p>${c.feels}</p>${c.options.map((o, i) => (isShown(o, i, c) ? card(o, k, i) : '')).join('') || '<p class="none">None that fit here.</p>'}</div>`)
    .join('');
}

/** What the chord can stand on. Its own notes make the inversions, and the others are fainter. */
export const bassesHtml = (c: Chord | null, names: readonly NoteName[]): string =>
  names
    .map((plain, p) => {
      const o = c && over(c, p);
      const name = o ? (o.bass?.note ?? o.root) : plain;
      const isOwn = !!c?.notes.some((n) => pitchOf(n) === p);
      return `<button type="button" data-id="bass-${p}" data-bass="${p}"${isOwn ? '' : ' class="is-other"'} aria-pressed="${!!c && pitchOf(c.bass?.note ?? c.root) === p}"${o && canPlay(o) ? '' : ' disabled'}>${forBoth(`${spoken(name)} in the bass`, name)}</button>`;
    })
    .join('');

/** Each way to turn the chord, with its shapes. `near` is the one that is nearest to the chord before. */
export function waysHtml(turns: readonly Turn[], chosen: Way, near: { way: Way | null; to: Chord } | null): string {
  const way = (w: Way, id: string) =>
    `<button type="button" class="way" data-id="way-${id}" data-way="${id}" aria-pressed="${w.shape.frets.join() === chosen.shape.frets.join()}"><span class="sr-only">${spokenBox(w.shape.frets)}</span>${box(w)}${near?.way?.shape === w.shape ? `<em>nearest to your ${symbolOf(near.to)}</em>` : ''}</button>`;
  return turns.map(({ chord, says, ways }, k) => `<div><h3>${symbolOf(chord)} <span>${says}</span></h3><div class="boxes">${ways.map((w, i) => way(w, `${k}-${i}`)).join('')}</div></div>`).join('');
}
