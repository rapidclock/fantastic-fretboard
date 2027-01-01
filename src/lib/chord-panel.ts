/** Runs a ChordPanel: shows a chord, its shapes and the reason it is there. */
import type { Preferences } from './account/preferences';
import type { BoxLabels } from './chord-box';
import { mountChordCard } from './chord-card';
import { formulaCells, write } from './chord-lookup/parts';
import { nameOf, spokenChord, symbolOf, type Chord } from './harmony/chords';
import { clearFavorite, favoriteLabel, favoriteOf, isMoveable, setFavorite } from './harmony/favorites';
import { chordLink } from './harmony/links';
import { shapesFor, type Shape } from './harmony/shapes';

export interface ChordPanel {
  /** `roman` is what it is in the key, `why` the reason that it is there, and `more` a second line. */
  show(c: Chord, about: { roman?: string; why?: string; more?: string }): void;
  play(): void;
  readonly chord: Chord;
}

/**
 * Where to start: at the favorite, or else at the barre chord with its root on
 * the low E or A string, whichever is nearer to the nut without open strings.
 */
export function startingShape(kept: Preferences, c: Chord): number {
  const shapes = shapesFor(c);
  const favorite = shapes.findIndex((s) => s.id === favoriteOf(kept, c));
  if (favorite >= 0) return favorite;
  const low = (s: Shape) => Math.min(...s.frets.filter((f) => f !== null));
  const usual = (groups: string) => shapes.filter((s) => s.group !== 'open' && new RegExp(`:[${groups}]1$`).test(s.id)).sort((a, b) => low(a) - low(b))[0];
  return Math.max(0, shapes.indexOf(usual('EA') ?? usual('D') ?? shapes.find(isMoveable)!));
}

export function mountChordPanel(host: HTMLElement, first: Chord, kept: Preferences): ChordPanel {
  let chord = first;
  const part = <T extends HTMLElement = HTMLElement>(name: string) => host.querySelector<T>(`.cp-${name}`)!;
  const star = part('favorite');

  /** The shape that each chord was left at, so that looking at another one doesn't lose the place. */
  const left = new Map<string, number>();
  const placeOf = () => symbolOf(chord);

  function paintShape(s: Shape, i: number) {
    left.set(placeOf(), i);
    part('notes').innerHTML = formulaCells(chord.type.formula, chord.notes, s.missing);
    star.setAttribute('aria-pressed', String(favoriteOf(kept, chord) === s.id));
    star.ariaLabel = star.title = star.querySelector('span')!.textContent = favoriteLabel(kept, chord, s);
  }
  const card = mountChordCard(part('card'), first, { kept, labels: kept.get<BoxLabels>('chords.labels', 'fingers', ['fingers', 'degrees', 'notes']), onShow: paintShape });
  left.clear(); // the card starts anywhere: the first chord gets its usual shape like any other

  part('strum').addEventListener('click', () => card.play());
  star.addEventListener('click', () => {
    if (favoriteOf(kept, chord) === card.shape.id) clearFavorite(kept, chord);
    else setFavorite(kept, chord, card.shape);
    left.clear(); // it can be the favorite of other chords too
    paintShape(card.shape, card.index);
  });
  // a new chord reads its reason aloud, and the arrows read the shape
  const place = part('card').querySelector<HTMLElement>('.cc-place')!;
  place.ariaLive = 'off';
  part('card').addEventListener('focusin', () => (place.ariaLive = 'polite'));
  part('card').addEventListener('focusout', () => (place.ariaLive = 'off'));

  const panel: ChordPanel = {
    show(c, { roman = '', why = '', more = '' }) {
      chord = c;
      write(part('name'), symbolOf(c), spokenChord(c));
      part('name').style.setProperty('--long', String([...symbolOf(c)].length));
      part('words').textContent = nameOf(c) + (roman ? ` · ${roman}` : '');
      part('why').textContent = why;
      part('more').textContent = more;
      part<HTMLAnchorElement>('all').href = chordLink(c);
      card.show(c, left.get(placeOf()) ?? startingShape(kept, c));
    },
    play: () => card.play(),
    get chord() {
      return chord;
    },
  };
  return panel;
}
