/** The reverse lookup: put notes on the neck and see what they are called. */
import { markPair, mountBrackets, tonesOf } from './brackets';
import { $, choose, chosen, write } from './parts';
import type { Preferences } from '../account/preferences';
import { play, preload, wakeAudio } from '../audio';
import { strumFrets, without } from '../chord-card';
import { degreeOf, nameOf, type Chord } from '../harmony/chords';
import { identify, midisOf, type Guess } from '../harmony/identify';
import { distance, ofDegree, TRITONE, TWELVE, withArticle } from '../harmony/intervals';
import { notesHash } from '../harmony/links';
import { noteAt, pitchOf, spoken } from '../harmony/notes';
import { SHAPE_FRETS, type Frets } from '../harmony/shapes';
import { drop, type Pair, type Spot } from '../intervals/hear';
import type { Mark } from '../neck';
import { mountNeck } from '../neck-view';
import { fullName, pitchClassAt, spokenName } from '../theory';

type Labels = 'notes' | 'degrees';

export interface Reverse {
  open(frets: Frets): void;
  hash(): string;
}

/** "a major 2nd", "a major 9th", "2 octaves and a minor 3rd": how far two different notes are apart, where they are nearest to each other. */
function apart(midis: readonly number[]): string {
  const semis = Math.min(...midis.flatMap((a) => midis.filter((b) => b > a && (b - a) % 12).map((b) => b - a)));
  const { name } = distance(semis % 12 === TRITONE ? null : ofDegree(TWELVE[semis % 12][0]), Math.floor(semis / 12));
  return /^\d/.test(name) ? name : withArticle(name);
}

export function mountReverse(kept: Preferences, onChange: () => void, openChart: (c: Chord) => void): Reverse {
  let frets: (number | null)[] = Array(6).fill(null);
  let guesses: Guess[] = [];
  let at = 0;
  let labels = kept.get<Labels>('chords.lookup-labels', 'notes', ['notes', 'degrees']);
  const guess = (): Guess | undefined => guesses[at];

  /** The interval that was chosen, where it is heard. Its notes may not be among the ones on the neck. */
  let pair: Pair | null = null;
  const wood = $<SVGSVGElement>('lookup-neck');
  const neck = mountNeck(wood, { marks: [], press: 'spots', pressed: [], lastFret: SHAPE_FRETS }, {
    onPress(s, f) {
      const off = frets[s] === f;
      frets[s] = off ? null : f;
      drop();
      wakeAudio();
      if (!off) void play(s, f);
      update();
      if (!off) neck.swing(s, f);
    },
    onReach: preload,
    onDraw: () => markPair(wood, pair),
    tallLength: () => 760,
  });
  const brackets = mountBrackets($('guess-spelled'), { area: $('reverse'), text: $('guess').closest<HTMLElement>('.answer')!, name: $('guess'), words: $('guess-words'), frets: () => frets, onPair: paintPair });

  /** A note's name: as the chord spells it, or both names while there is no chord. */
  function nameAt(s: number, f: number): string {
    const g = guess();
    const pitch = pitchClassAt(s, f);
    const degree = g && degreeOf(g.chord, pitch);
    if (degree) return noteAt(g.chord.root, degree);
    return g?.chord.bass && pitchOf(g.chord.bass.note) === pitch ? g.chord.bass.note : fullName(pitch);
  }
  function marks(): Mark[] {
    const g = guess();
    const placed = frets.flatMap((f, s): Spot[] => (f == null ? [] : [[s, f]]));
    const more = pair?.filter(([s, f]) => frets[s] !== f) ?? [];
    return [...placed, ...more].map(([s, f], i): Mark => {
      const degree = g ? degreeOf(g.chord, pitchClassAt(s, f)) : null;
      const name = nameAt(s, f);
      const both = name.split(' / ');
      const label = labels === 'degrees' && g ? (degree ?? g.chord.bass?.degree ?? name) : both.length > 1 ? (both as [string, string]) : name;
      const kind = i < placed.length ? (degree === '1' ? 'root' : 'tone') : degree === '1' ? 'ghost-root' : 'ghost';
      return { string: s, fret: f, kind, label };
    });
  }
  /** Marks an interval. A note of it that nobody put on the neck is drawn as well. */
  function paintPair(next: Pair | null) {
    pair = next;
    neck.show({ marks: marks(), press: 'spots', pressed: frets.flatMap((f, s) => (f == null ? [] : [`${s}-${f}`])), lastFret: SHAPE_FRETS });
  }

  function paint() {
    const placed = frets.filter((f) => f != null).length;
    const pitches = [...new Set(midisOf(frets).sort((a, b) => a - b).map((m) => m % 12))];
    const g = guess();
    const title = $('guess');
    const words = $('guess-words');
    if (g) write(title, g.symbol, spoken(g.name));
    else if (pitches.length) write(title, pitches.map(fullName).join(', '), pitches.map(spokenName).join(', '));
    else title.textContent = 'What chord is this?';
    title.className = g || !placed ? '' : 'plain';
    if (g) words.textContent = [nameOf(g.chord), without(g.missing)].filter(Boolean).join(', ');
    else if (!placed) words.textContent = 'Press the frets you are playing. Fret 0 is the open string.';
    else if (pitches.length < 2) words.textContent = 'Add another note.';
    else if (pitches.length === 2) words.textContent = `Two notes, ${apart(midisOf(frets))} apart. Add another to make a chord.`;
    else words.textContent = 'This page knows no chord with exactly these notes.';

    const others = $('others');
    others.hidden = guesses.length < 2;
    others.innerHTML = guesses.map((o, i) => i === at ? '' : `<button type="button" class="name" data-i="${i}"><span class="sr-only">${spoken(o.name)}</span><span aria-hidden="true">${o.symbol}</span></button>`).join('');
    for (const id of ['lookup-strum', 'lookup-clear']) $<HTMLButtonElement>(id).disabled = !placed;
    $<HTMLButtonElement>('lookup-chart').disabled = !g;
    brackets.show(g ? tonesOf(g.chord, g.missing) : []); // this draws the neck as well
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
    drop();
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
