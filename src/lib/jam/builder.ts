/** Changing the chords: what the key offers, other kinds of the chosen chord, and what the Harmonizer would put there. */
import { chord, spokenChord, symbolOf, type Chord } from '../harmony/chords';
import { keyName, keyNotes } from '../harmony/keys';
import { pitchOf, spoken } from '../harmony/notes';
import { companionsOf, swapsFor, usualOn } from '../harmony/suggest';
import { nameHtml } from './chart';
import { $, redraw } from './dom';
import { chordOf, romanFor, slotOf, toneOf } from './jam';
import type { JamPage } from './page';
import type { Session } from './session';

const KINDS = ['maj', 'm', '7', 'maj7', 'm7', 'sus4', 'sus2', 'add9', '6', '9', 'm9', 'dim', 'm7b5', '5'];
/** So many ideas at a time. */
const IDEAS = 4;
const isSame = (a: Chord, b: Chord) => pitchOf(a.root) === pitchOf(b.root) && a.type.id === b.type.id;

/** The HTML, and the chord behind each button with data-put. */
function builderHtml(jam: Session): { html: string; offers: Chord[] } {
  const { key } = jam;
  const t = jam.tiles[jam.tileAt(jam.chosen)];
  const offers: Chord[] = [];
  /** As it will be called in the chart. */
  const named = (c: Chord) => chordOf(key, slotOf(key, c));
  /** `where` is the part of the page that it is in, because one chord can be in all of them. */
  const put = (c: Chord, where: string) => `data-put="${offers.push(c) - 1}" data-key="${where} ${symbolOf(c)}"`;
  const chosen = t?.chord && { root: t.chord.root, type: t.chord.type, notes: t.chord.notes };
  const look = (c: Chord) => `tile ${toneOf(key, {}, slotOf(key, c))}`;
  const tile = (c: Chord) => {
    const roman = romanFor(key, slotOf(key, c));
    const isOn = !!chosen && pitchOf(chosen.root) === pitchOf(c.root);
    return `<button type="button" class="${look(c)}" ${put(c, 'key')} aria-pressed="${isOn}"><span class="sr-only">${spokenChord(c)}, ${spoken(roman)}</span><b aria-hidden="true">${nameHtml(c)}</b><em aria-hidden="true">${roman}</em></button>`;
  };
  const steps = keyNotes(key).map(pitchOf);
  const others = Array.from({ length: 12 }, (_, i) => (pitchOf(key.tonic) + i) % 12).filter((pitch) => !steps.includes(pitch));
  const chords = (pitches: readonly number[]) => pitches.map((pitch) => tile(named(usualOn(key, pitch)))).join('');
  const rest = `<button type="button" class="tile rest" data-rest data-key="rest" aria-pressed="${!!t && !t.chord}"><b>Rest</b></button>`;
  let html = `<div class="offer"><h2>Chords of ${keyName(key)}</h2><div class="tiles">${chords(steps)}</div><div class="tiles few"><span>Others</span>${chords(others)}${rest}</div>`;
  if (chosen) {
    const kinds = KINDS.flatMap((id) => {
      try {
        return [named(chord(chosen.root, id))];
      } catch {
        return []; // it would need a note with three signs
      }
    });
    if (!kinds.some((kind) => isSame(chosen, kind))) kinds.unshift(chosen);
    html += `<h2 class="sr-only">Kinds of ${chosen.root}</h2><div class="kinds">${kinds.map((kind) => `<button type="button" ${put(kind, 'kind')} aria-pressed="${isSame(chosen, kind)}"><span class="sr-only">${spokenChord(kind)}</span><span aria-hidden="true">${symbolOf(kind)}</span></button>`).join('')}</div>`;
  }
  html += '</div>';
  const ideas = chosen ? swapsFor(key, chosen).filter((swap) => swap.closeness !== 'color') : jam.isEmpty ? [] : companionsOf(key, jam.chords).ideas;
  const title = chosen ? `In place of ${symbolOf(chosen)}` : 'Goes with them';
  html += ideas.length
    ? `<div class="ideas"><h2>${title}</h2><ul>${ideas.slice(0, IDEAS).map(({ chord, why }) => ({ c: named(chord), why })).map(({ c, why }) => `<li><button type="button" class="${look(c)}" ${put(c, 'idea')}><b>${symbolOf(c)}</b></button><p>${why}</p></li>`).join('')}</ul></div>`
    : `<div class="ideas">${jam.isEmpty ? '<p class="hint">Pick the first chord.</p>' : ''}</div>`;
  return { html, offers };
}

export class Builder {
  readonly el = $('builder');
  private offers: Chord[] = [];

  constructor(private readonly page: JamPage) {
    this.el.addEventListener('click', (e) => {
      const el = (e.target as Element).closest<HTMLElement>('[data-put], [data-rest]');
      if (el && !page.carrying.carrier.moved) this.put(this.offerOf(el));
    });
    // the kinds can be a row that scrolls to the side, and there Chrome leaves one half hidden when the Tab key gets to it
    this.el.addEventListener('focusin', ({ target }) => (target as Element).matches('.kinds :focus-visible') && (target as Element).scrollIntoView({ block: 'nearest', inline: 'nearest' }));
  }
  /** The chord of one of its buttons. Null for the rest. */
  offerOf({ dataset }: HTMLElement): Chord | null {
    return dataset.put ? this.offers[Number(dataset.put)] : null;
  }
  /** Puts a chord or a rest on what is chosen. */
  put(c: Chord | null): void {
    const { page } = this;
    const { jam } = page;
    const at = jam.chosen;
    if (!jam.picked().length && jam.isFull) {
      page.chart.reveal();
      return page.ends.tellFull();
    }
    jam.replace(c && slotOf(jam.key, c));
    if (!page.band.playing) page.strum(c);
    page.changed();
    page.chart.reveal();
    page.sayWhere(at);
  }
  show(): void {
    const { jam } = this.page;
    const { html, offers } = builderHtml(jam);
    this.offers = offers;
    const scrolled = this.el.querySelector('.kinds')?.scrollLeft ?? 0;
    redraw(this.el, html, () => this.el.querySelector('[aria-pressed="true"]') ?? this.el.querySelector('button'));
    const kinds = this.el.querySelector('.kinds');
    if (kinds) kinds.scrollLeft = scrolled;
  }
}
