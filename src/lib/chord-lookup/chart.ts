/** The chord chart: pick a root and a kind of chord, and step through the shapes that play it. */
import { $, choose, chosen, formulaCells } from './parts';
import type { Preferences } from '../account/preferences';
import { play, preload, wakeAudio } from '../audio';
import { drawBox, spokenBox, type BoxLabels } from '../chord-box';
import { fretsOf, groupOf, mountChordCard, slashOf, without } from '../chord-card';
import { chord, chordOn, degreeOf, nameOf, otherSpelling, spokenChord, symbolOf, type Chord } from '../harmony/chords';
import { clearFavorite, favoriteOf, isMoveable, setFavorite } from '../harmony/favorites';
import { chordHash } from '../harmony/links';
import { noteAt, pitchOf, spoken } from '../harmony/notes';
import { barresOf, SHAPE_FRETS, voicesOf, type Shape } from '../harmony/shapes';
import type { Mark } from '../neck';
import { mountNeck } from '../neck-view';
import { pitchClassAt, placeName } from '../theory';

const STAR = '<svg class="star" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 1.8l2.5 5.3 5.7.7-4.2 4 1.1 5.7L10 14.7 4.9 17.5 6 11.8l-4.2-4 5.7-.7z"/></svg>';

export interface Chart {
  /** Shows a chord from outside, such as an address or the reverse lookup. */
  open(c: Chord): void;
  hash(): string;
}

export function mountChart(kept: Preferences, onChange: () => void): Chart {
  let current: Chord = chord('C', 'maj');
  let labels = kept.get<BoxLabels>('chords.labels', 'fingers', ['fingers', 'degrees', 'notes']);
  let everywhere = kept.get<boolean>('chords.everywhere', false);
  const roots = $('roots');
  const kinds = $('kinds');
  const list = $('shapes');

  const neck = mountNeck($<SVGSVGElement>('chart-neck'), { marks: [], lastFret: SHAPE_FRETS }, {
    onPress(s, f) {
      wakeAudio();
      void play(s, f);
      neck.swing(s, f);
    },
    onReach: preload,
  });
  const card = mountChordCard($('stepper'), current, {
    kept,
    labels,
    onShow: paintShape,
    onPlay: (s) => s.frets.forEach((f, string) => f != null && neck.swing(string, f)),
  });

  function marks(s: Shape): Mark[] {
    const all: Mark[] = [];
    for (let string = 5; string >= 0; string--)
      for (let fret = 0; fret <= SHAPE_FRETS; fret++) {
        const played = s.frets[string] === fret;
        if (!played && !everywhere) continue;
        const degree = degreeOf(current, pitchClassAt(string, fret));
        if (!degree) continue;
        const note = noteAt(current.root, degree);
        const finger = played && labels === 'fingers' ? s.fingers[string] : null;
        const label = labels === 'degrees' ? degree : finger != null ? String(finger) : note;
        all.push({ string, fret, kind: played ? (degree === '1' ? 'root' : 'tone') : 'ghost', label, spoken: [spoken(note), spoken(degree), finger != null && `finger ${finger}`, placeName(string, fret)].filter(Boolean).join(', ') });
      }
    return all;
  }

  /** What changes when another shape of the same chord is chosen. */
  function paintShape(s: Shape, index: number) {
    for (const b of list.querySelectorAll<HTMLElement>('.shape')) b.setAttribute('aria-pressed', String(Number(b.dataset.i) === index));
    $('formula').innerHTML = formulaCells(current.type.formula, current.notes, s.missing);
    neck.show({ marks: marks(s), press: 'marks', lastFret: SHAPE_FRETS, barres: barresOf(s).filter(([, fret]) => fret).map(([, fret, from, to]) => [fret, from, to]), mutes: everywhere ? [] : s.frets.flatMap((f, string) => (f == null ? [string] : [])) });
    const star = $<HTMLButtonElement>('favorite');
    const mine = favoriteOf(kept, current) === s.id;
    star.setAttribute('aria-pressed', String(mine));
    star.querySelector('span')!.textContent = mine ? `Favorite for ${isMoveable(s) ? current.type.symbol || 'major' : symbolOf(current)}` : 'Favorite';
  }

  function small(s: Shape, i: number): string {
    const slash = s.bass === '1' ? '' : slashOf(current, s);
    const mine = favoriteOf(kept, current) === s.id;
    const frets = fretsOf(s);
    const where = frets[0].toUpperCase() + frets.slice(1);
    const words = [slash ? spoken(slash) : spokenChord(current), groupOf(s), where, without(s.missing), mine ? 'your favorite' : '', spokenBox(s.frets)].filter(Boolean).join('. ');
    const missing = s.missing.length ? `<i>no ${s.missing.join(', ')}</i>` : '';
    return `<button type="button" class="shape" data-i="${i}" aria-pressed="${i === card.index}"><span class="sr-only">${words}</span>${mine ? STAR : ''}${drawBox({ ...s, voices: voicesOf(current, s.frets), labels })}<span class="cap" aria-hidden="true">${slash ? `<b>${slash}</b><i>${where}</i>` : `<b>${where}</b>`}${missing}</span></button>`;
  }

  /** What changes with the chord, or with what the dots say. */
  function paint() {
    const { type, root } = current;
    $('chord-name').textContent = symbolOf(current);
    $('chord-name').setAttribute('aria-label', spokenChord(current));
    $('chord-words').textContent = nameOf(current) + (type.also.length ? `, also ${type.also.slice(0, 2).map((a) => root + a).join(' or ')}` : '');
    const other = otherSpelling(current);
    const flip = $<HTMLButtonElement>('respell');
    flip.hidden = !other;
    if (other) flip.textContent = `Write it as ${symbolOf(other)}`;
    $('kinds-now').textContent = type.name[0].toUpperCase() + type.name.slice(1);

    const groups = new Map<string, string[]>();
    card.shapes.forEach((s, i) => groups.set(groupOf(s), [...(groups.get(groupOf(s)) ?? []), small(s, i)]));
    list.innerHTML = [...groups].map(([title, boxes]) => `<section class="set"><h3>${title}</h3><div class="row">${boxes.join('')}</div></section>`).join('');
  }

  function setChord(c: Chord, index?: number) {
    current = c;
    card.show(c, index);
    choose(roots, String(pitchOf(c.root)));
    choose(kinds, c.type.id);
    paint();
    onChange();
  }

  const pick = () => setChord(chordOn(Number(chosen(roots)), chosen(kinds)));
  roots.addEventListener('change', pick);
  kinds.addEventListener('change', pick);
  // on a phone the kinds fold away once one is pressed. Arrow keys also change the choice, but aren't a press
  kinds.addEventListener('click', (e) => {
    const folding = $<HTMLDetailsElement>('kinds-fold');
    if ((e.target as Element).matches('input') && (e as MouseEvent).detail > 0 && getComputedStyle(folding.querySelector('summary')!).display !== 'none') folding.open = false;
  });
  $('respell').addEventListener('click', () => {
    const other = otherSpelling(current);
    if (other) setChord(other, card.index);
  });
  list.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('.shape');
    if (!b) return;
    card.go(Number(b.dataset.i));
    card.play();
  });
  $('strum').addEventListener('click', () => card.play());
  $('favorite').addEventListener('click', () => {
    if (favoriteOf(kept, current) === card.shape.id) clearFavorite(kept, current);
    else setFavorite(kept, current, card.shape);
    paint();
    paintShape(card.shape, card.index);
  });
  choose($('labels'), labels);
  $('labels').addEventListener('change', () => {
    labels = chosen($('labels')) as BoxLabels;
    kept.set('chords.labels', labels);
    card.labels(labels);
    paint();
  });
  const all = $<HTMLInputElement>('everywhere');
  all.checked = everywhere;
  all.addEventListener('change', () => {
    everywhere = all.checked;
    kept.set('chords.everywhere', everywhere);
    paintShape(card.shape, card.index);
  });

  choose(roots, String(pitchOf(current.root)));
  choose(kinds, current.type.id);
  paint();
  return { open: setChord, hash: () => chordHash(current) };
}
