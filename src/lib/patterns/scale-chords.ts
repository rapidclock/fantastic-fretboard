/** The chords that belong to a scale. Pointing at one shows it on a small neck, and pressing it keeps it there and strums it. */
import { $, formulaCells } from '../chord-lookup/parts';
import type { Preferences } from '../account/preferences';
import type { BoxLabels } from '../chord-box';
import { mountChordCard } from '../chord-card';
import { chord, chordType, SCALE_ONLY, soundsLike, spokenChord, symbolOf, type Chord } from '../harmony/chords';
import { chordLink, patternLink } from '../harmony/links';
import { spoken, type NoteName } from '../harmony/notes';
import { basicChords, chordIn, unitOf, type BasicChord, type Scale } from '../harmony/scales';
import { ARPEGGIOS } from './arpeggio-kinds';

export interface ScaleChords {
  show(scale: Scale, key: NoteName | null): void;
}

/** What a chord is called without a key: "m7", or in words where the symbol says too little. */
const WORDS: Record<string, string> = { maj: 'major', m: 'minor', majb5: 'major ♭5' };
/** A long symbol breaks before the part that changes the chord. */
const breakable = (symbol: string) => symbol.replace(/(.)(\(|sus)/, '$1<wbr>$2');
const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

/** `onPlay` runs whenever a chord sounds. */
export function mountScaleChords(kept: Preferences, onPlay: () => void): ScaleChords {
  const lists = $('chord-lists');
  const detail = $('chord-detail');
  let chords: (BasicChord & { is: Chord })[] = [];
  let current: Scale | null = null;
  let key: NoteName | null = null;
  /** The one that was pressed, with the shape it was left at, and the one on the small neck. */
  let at = 0;
  let shape: number | undefined;
  let seen = -1;
  let pressed: { x: number; y: number } | null = null;
  const card = mountChordCard($('chord-card'), chord('C', 'maj'), {
    kept,
    labels: kept.get<BoxLabels>('chords.labels', 'fingers', ['fingers', 'degrees', 'notes']),
    onShow: (_, index) => seen === at && (shape = index),
    onPlay,
  });

  function tile(i: number): string {
    const { is, ...c } = chords[i];
    const formula = c.type.formula.join(' ');
    const words = [key ? spokenChord(is) : spoken(c.type.name), `on ${spoken(c.degree)}`, spoken(formula)].join(', ');
    return `<li><button type="button" data-i="${i}" aria-pressed="${i === at}"><span class="sr-only">${words}</span><span class="step" aria-hidden="true">${c.roman}</span><b aria-hidden="true">${breakable(key ? symbolOf(is) : (WORDS[c.type.id] ?? c.type.symbol))}</b><small aria-hidden="true">${formula}</small></button></li>`;
  }

  /** Shows a chord. It stays when it is pressed, and otherwise until the pointer or the focus leaves the list. */
  function look(i: number) {
    if (i === seen) return;
    seen = i;
    const { type, is } = chords[i];
    card.show(is, i === at ? shape : undefined, !key);
    $('chord-title').textContent = key ? symbolOf(is) : capital(type.name);
    $('chord-notes').innerHTML = key ? formulaCells(type.formula, is.notes) : '';
    $('chord-plain').innerHTML = [key ? '' : `<b>${type.formula.join(' ')}</b>`, soundsLike(type)].filter(Boolean).join('<br>');
    const arpeggio = $<HTMLAnchorElement>('chord-arpeggio');
    arpeggio.hidden = !ARPEGGIOS.includes(type.id);
    arpeggio.href = patternLink('arpeggio', key && is.root, type.id);
    // the page with every shape, under the name that the chord has there
    const known = type.like ?? type.id;
    const all = $<HTMLAnchorElement>('chord-all');
    all.hidden = SCALE_ONLY.some((t) => t.id === known);
    if (!all.hidden) all.href = key ? chordLink({ root: is.root, type: chordType(known) }) : patternLink('chart', null, known);
  }

  const tileAt = (e: Event) => (e.target as Element).closest<HTMLElement>('button');
  lists.addEventListener('pointerover', (e) => {
    const b = tileAt(e);
    const { pointerType, clientX, clientY } = e as PointerEvent;
    if (pointerType !== 'mouse' || (clientX === pressed?.x && clientY === pressed.y)) return; // the page moved, not the mouse
    if (b) look(Number(b.dataset.i));
  });
  lists.addEventListener('pointerleave', () => look(at));
  lists.addEventListener('focusin', (e) => {
    const b = tileAt(e);
    if (b?.matches(':focus-visible')) look(Number(b.dataset.i));
  });
  lists.addEventListener('focusout', (e) => !lists.contains((e as FocusEvent).relatedTarget as Node | null) && look(at));
  lists.addEventListener('click', (e) => {
    const b = tileAt(e);
    if (!b) return;
    pressed = { x: (e as MouseEvent).clientX, y: (e as MouseEvent).clientY };
    if (at !== Number(b.dataset.i)) shape = undefined;
    at = Number(b.dataset.i);
    for (const other of lists.querySelectorAll('button')) other.setAttribute('aria-pressed', String(other === b));
    look(at);
    card.play();
    detail.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });

  return {
    show(scale, inThis) {
      key = inThis;
      const { triads, sevenths } = basicChords(scale);
      chords = [...triads, ...sevenths].map((c) => ({ ...c, is: key ? chordIn(key, scale, c) : chord('C', c.type) }));
      // a symmetrical scale has the same chords again on each repeat: one below the other in the same column
      const unit = unitOf(scale);
      const repeats = unit && scale.formula.length / unit;
      const columns = repeats ? ` class="repeats" style="--repeats: ${repeats}; --narrow: ${repeats > 4 ? repeats / 2 : repeats}"` : '';
      if (scale !== current) at = 0; // the same step stays chosen from key to key
      shape = undefined;
      current = scale;
      lists.innerHTML = [
        { title: 'Triads', list: triads, from: 0 },
        { title: 'Seventh chords', list: sevenths, from: triads.length },
      ]
        .map(({ title, list, from }) => `<section><h3>${title}</h3><ul${columns}>${list.map((_, i) => tile(from + i)).join('')}</ul></section>`)
        .join('');
      seen = -1;
      look(at);
    },
  };
}
