/** The reverse lookup: put notes on the neck and see what they are called. */
import { $, choose, chosen, formulaCells } from './parts';
import type { Preferences } from '../account/preferences';
import { play, preload, wakeAudio } from '../audio';
import { strumFrets, without } from '../chord-card';
import { degreeOf, nameOf, type Chord } from '../harmony/chords';
import { identify, midisOf, type Guess } from '../harmony/identify';
import { notesHash } from '../harmony/links';
import { noteAt, spoken } from '../harmony/notes';
import { SHAPE_FRETS, type Frets } from '../harmony/shapes';
import type { Mark } from '../neck';
import { mountNeck } from '../neck-view';
import { fullName, pitchClassAt, spokenName } from '../theory';

/** Distances up to an octave, by semitones. */
const DISTANCES = ['the same note', 'minor second', 'major second', 'minor third', 'major third', 'perfect fourth', 'tritone', 'perfect fifth', 'minor sixth', 'major sixth', 'minor seventh', 'major seventh'];
type Labels = 'notes' | 'degrees';

export interface Reverse {
  open(frets: Frets): void;
  hash(): string;
}

export function mountReverse(kept: Preferences, onChange: () => void, openChart: (c: Chord) => void): Reverse {
  let frets: (number | null)[] = Array(6).fill(null);
  let guesses: Guess[] = [];
  let at = 0;
  let labels = kept.get<Labels>('chords.lookup-labels', 'notes', ['notes', 'degrees']);
  const guess = (): Guess | undefined => guesses[at];

  const neck = mountNeck($<SVGSVGElement>('lookup-neck'), { marks: [], press: 'spots', pressed: [], lastFret: SHAPE_FRETS }, {
    onPress(s, f) {
      const off = frets[s] === f;
      frets[s] = off ? null : f;
      wakeAudio();
      if (!off) void play(s, f);
      update();
      if (!off) neck.swing(s, f);
    },
    onReach: preload,
    tallLength: () => 760,
  });

  /** A note's name: as the chord spells it, or both names while there is no chord. */
  function nameAt(s: number, f: number): string {
    const g = guess();
    const pitch = pitchClassAt(s, f);
    const degree = g && degreeOf(g.chord, pitch);
    if (degree) return noteAt(g.chord.root, degree);
    return g?.outside && g.bass ? g.bass : fullName(pitch);
  }
  function marks(): Mark[] {
    return frets.flatMap((f, s): Mark[] => {
      if (f == null) return [];
      const g = guess();
      const degree = g ? degreeOf(g.chord, pitchClassAt(s, f)) : null;
      const name = nameAt(s, f);
      const both = name.split(' / ');
      const label = labels === 'degrees' && g ? (degree ?? name) : both.length > 1 ? (both as [string, string]) : name;
      return [{ string: s, fret: f, kind: degree === '1' ? 'root' : 'tone', label }];
    });
  }

  function paint() {
    const placed = frets.filter((f) => f != null).length;
    const pitches = [...new Set(midisOf(frets).sort((a, b) => a - b).map((m) => m % 12))];
    const g = guess();
    const title = $('guess');
    const words = $('guess-words');
    title.textContent = g ? g.symbol : pitches.length ? pitches.map(fullName).join(', ') : 'What chord is this?';
    title.className = g || !placed ? '' : 'plain';
    if (g) title.setAttribute('aria-label', spoken(g.name));
    else title.setAttribute('aria-label', pitches.length ? pitches.map(spokenName).join(', ') : title.textContent);
    if (g) words.textContent = [nameOf(g.chord) + (g.bass ? ` over ${g.bass}` : ''), without(g.missing)].filter(Boolean).join(', ');
    else if (!placed) words.textContent = 'Press the frets you are playing. Fret 0 is the open string.';
    else if (pitches.length < 2) words.textContent = 'Add another note.';
    else if (pitches.length === 2) words.textContent = `Two notes, a ${DISTANCES[(pitches[1] - pitches[0] + 12) % 12]} apart. Add another to make a chord.`;
    else words.textContent = 'No common chord has exactly these notes.';

    $('guess-formula').innerHTML = g ? formulaCells(g.chord.type.formula, g.chord.notes, g.missing) : '';
    const others = $('others');
    others.hidden = guesses.length < 2;
    others.innerHTML = guesses.map((o, i) => i === at ? '' : `<button type="button" class="name" data-i="${i}"><span class="sr-only">${spoken(o.name)}</span><span aria-hidden="true">${o.symbol}</span></button>`).join('');
    for (const id of ['lookup-strum', 'lookup-clear']) $<HTMLButtonElement>(id).disabled = !placed;
    $<HTMLButtonElement>('lookup-chart').disabled = !g;
    neck.show({ marks: marks(), press: 'spots', pressed: frets.flatMap((f, s) => (f == null ? [] : [`${s}-${f}`])), lastFret: SHAPE_FRETS });
  }
  function update() {
    guesses = identify(midisOf(frets));
    at = 0;
    paint();
    onChange();
  }

  $('others').addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('.name');
    if (!b) return;
    at = Number(b.dataset.i);
    paint();
    $('others').querySelector<HTMLElement>('.name')?.focus({ preventScroll: true });
  });
  $('lookup-strum').addEventListener('click', () => {
    strumFrets(frets);
    frets.forEach((f, string) => f != null && neck.swing(string, f));
  });
  $('lookup-clear').addEventListener('click', () => {
    frets = Array(6).fill(null);
    update();
  });
  $('lookup-chart').addEventListener('click', () => {
    const g = guess();
    if (g) openChart(g.chord);
  });
  choose($('lookup-labels'), labels);
  $('lookup-labels').addEventListener('change', () => {
    labels = chosen($('lookup-labels')) as Labels;
    kept.set('chords.lookup-labels', labels);
    paint();
  });

  paint();
  return {
    open(next) {
      frets = [...next];
      update();
    },
    hash: () => (frets.some((f) => f != null) ? notesHash(frets) : '#notes'),
  };
}
