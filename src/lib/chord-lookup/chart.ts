/** The chord chart: pick a root, a kind of chord and maybe another bass, and step through the shapes that play it. */
import { markPair, mountBrackets, tonesOf } from './brackets';
import { $, choose, chosen, write } from './parts';
import type { Preferences } from '../account/preferences';
import { play, preload, wakeAudio } from '../audio';
import { drawBox, spokenBox, type BoxLabels } from '../chord-box';
import { fretsOf, groupOf, mountChordCard, slashOf, without } from '../chord-card';
import { chord, chordOn, degreeOf, nameOf, otherSpelling, over, spokenChord, symbolOf, type Chord } from '../harmony/chords';
import { clearFavorite, favoriteLabel, favoriteOf, setFavorite } from '../harmony/favorites';
import { alsoCalled } from '../harmony/identify';
import { chordHash } from '../harmony/links';
import { noteAt, pitchOf, spoken } from '../harmony/notes';
import { barresOf, SHAPE_FRETS, shapesFor, voicesOf, type Shape } from '../harmony/shapes';
import { drop, type Pair, type Spot } from '../intervals/hear';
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
  const basses = $('bass');
  const list = $('shapes');

  /** The interval that was chosen, where it is heard. The shape may not have both of its notes there. */
  let pair: Pair | null = null;
  let lastFret = SHAPE_FRETS;
  let shown: Shape;
  const wood = $<SVGSVGElement>('chart-neck');
  const neck = mountNeck(wood, { marks: [], lastFret: SHAPE_FRETS }, {
    onPress(s, f) {
      drop();
      wakeAudio();
      void play(s, f);
      neck.swing(s, f);
    },
    onReach: preload,
    onDraw: () => markPair(wood, pair),
  });
  const brackets = mountBrackets($('chart-spelled'), { area: $('chart-spelled').parentElement!, text: $('chord-name').parentElement!, name: $('chord-name'), words: $('chord-says'), frets: () => shown.frets, onPair: paintPair });
  const card = mountChordCard($('stepper'), current, {
    kept,
    labels,
    onShow: paintShape,
    onPlay(s) {
      drop();
      s.frets.forEach((f, string) => f != null && neck.swing(string, f));
    },
  });

  function marks(s: Shape): Mark[] {
    const all: Mark[] = [];
    const voices = voicesOf(current, s.frets);
    for (let string = 5; string >= 0; string--)
      for (let fret = 0; fret <= lastFret; fret++) {
        const played = s.frets[string] === fret;
        const isHeard = !!pair?.some(([s2, f2]) => s2 === string && f2 === fret);
        if (!played && !everywhere && !isHeard) continue;
        const voice = played ? voices[string] : voiceAt(string, fret, isHeard);
        if (!voice) continue;
        const { degree, note } = voice;
        const finger = played && labels === 'fingers' ? s.fingers[string] : null;
        const label = labels === 'degrees' ? degree : finger != null ? String(finger) : note;
        all.push({ string, fret, kind: degree === '1' ? (played ? 'root' : 'ghost-root') : played ? 'tone' : 'ghost', label, spoken: [spoken(note), spoken(degree), finger != null && (finger ? `finger ${finger}` : '0, no finger'), !played && 'not in this shape', placeName(string, fret)].filter(Boolean).join(', ') });
      }
    return all;
  }

  /** A note of the chord, or its bass from outside. */
  function voiceAt(string: number, fret: number, orBass: boolean) {
    const degree = degreeOf(current, pitchClassAt(string, fret));
    return degree ? { degree, note: noteAt(current.root, degree) } : orBass ? current.bass : null;
  }
  function drawOnNeck(s: Shape) {
    const barres = barresOf(s).filter(([, fret]) => fret).map(([, fret, from, to]): [number, number, number] => [fret, from, to]);
    const isMute = (string: number) => s.frets[string] == null && !everywhere && !pair?.some((spot) => spot.join() === `${string},0`);
    neck.show({ marks: marks(s), press: 'marks', lastFret, barres, mutes: s.frets.flatMap((_, string) => (isMute(string) ? [string] : [])) });
  }

  /** Marks an interval. A note of it that isn't in the shape is drawn as well. */
  function paintPair(next: Pair | null, around: readonly Spot[]) {
    pair = next;
    lastFret = Math.max(SHAPE_FRETS, ...around.map(([, fret]) => fret));
    drawOnNeck(shown);
    const more = next?.filter(([string, fret]) => shown.frets[string] !== fret).map(([string, fret]) => ({ string, fret, ...voiceAt(string, fret, true)! })) ?? [];
    const box = $('stepper').querySelector<SVGSVGElement>('.box')!;
    box.outerHTML = drawBox({ ...shown, voices: voicesOf(current, shown.frets), labels, more, room: around.map(([, fret]) => fret), steady: true });
    markPair($('stepper').querySelector<SVGSVGElement>('.box')!, next);
  }
  /** What changes when another shape of the same chord is chosen. */
  function paintShape(s: Shape, index: number) {
    shown = s;
    for (const b of list.querySelectorAll<HTMLElement>('.shape')) b.setAttribute('aria-pressed', String(Number(b.dataset.i) === index));
    brackets.show(tonesOf(current, s.missing)); // this draws the neck as well
    const star = $<HTMLButtonElement>('favorite');
    star.setAttribute('aria-pressed', String(favoriteOf(kept, current) === s.id));
    star.querySelector('span')!.textContent = favoriteLabel(kept, current, s);
  }

  function small(s: Shape, i: number): string {
    const slash = s.bass === '1' || current.bass ? '' : slashOf(current, s); // over a bass of their own, all have it
    const mine = favoriteOf(kept, current) === s.id;
    const frets = fretsOf(s);
    const where = frets[0].toUpperCase() + frets.slice(1);
    const words = [slash ? spoken(slash) : spokenChord(current), groupOf(s), where, without(s.missing), mine ? 'your preferred shape' : '', spokenBox(s.frets)].filter(Boolean).join('. ');
    const missing = s.missing.length ? `<i>no ${s.missing.join(', ')}</i>` : '';
    return `<button type="button" class="shape" data-i="${i}" aria-pressed="${i === card.index}"><span class="sr-only">${words}</span>${drawBox({ ...s, voices: voicesOf(current, s.frets), labels })}<span class="cap" aria-hidden="true"><b>${mine ? STAR : ''}${slash || where}</b>${slash && `<i>${where}</i>`}${missing}</span></button>`;
  }

  /** The twelve notes that can be below the chord, by the names they have there. */
  function paintBasses() {
    const low = current.bass?.note ?? current.root;
    for (const input of basses.querySelectorAll('input')) {
      const c = over(current, Number(input.value));
      const note = c.bass?.note ?? c.root;
      const inside = degreeOf(c, Number(input.value));
      input.disabled = !shapesFor(c).length;
      input.ariaLabel = `${spoken(note)}, ${inside === '1' ? 'the root' : inside ? `${spoken(inside)} of the chord` : 'not in the chord'}${input.disabled ? ', no shape reaches it' : ''}`;
      const label = input.closest('label')!;
      label.className = inside ? 'in' : '';
      label.title = input.disabled ? `No shape of ${symbolOf(current.bass ? over(current, pitchOf(current.root)) : current)} reaches ${note} in the bass` : '';
      input.nextElementSibling!.textContent = note;
    }
    choose(basses, String(pitchOf(low)));
    $('bass-now').textContent = low;
  }
  /** "first inversion", or another name for the same notes. A symbol stays on one line. */
  function alias(): string {
    const { type, root, bass } = current;
    const whole = (symbol: string) => `<span>${symbol}</span>`;
    if (!bass) return type.also.length ? `also ${type.also.slice(0, 2).map((a) => whole(root + a)).join(' or ')}` : '';
    const third = type.formula.some((d) => /^♭?3$/.test(d));
    const turn = third && degreeOf(current, pitchOf(bass.note)) ? { 3: 'first', 5: 'second', 7: 'third' }[bass.degree.replace(/[♭♯]/g, '')] : null;
    const other = alsoCalled(current);
    return [turn && `${turn} inversion`, other && `also ${whole(other)}`].filter(Boolean).join(', ');
  }

  /** The name and the words below it. The brackets beside them are drawn after this, because they share the room. */
  function paintName() {
    const { type } = current;
    write($('chord-name'), symbolOf(current), spokenChord(current));
    $('chord-words').innerHTML = [nameOf(current), alias()].filter(Boolean).join(', ');
    const other = otherSpelling(current);
    const flip = $<HTMLButtonElement>('respell');
    flip.hidden = !other;
    if (other) flip.textContent = `Write it as ${symbolOf(other)}`;
    $('kinds-now').textContent = type.name[0].toUpperCase() + type.name.slice(1);
    paintBasses();
  }
  /** The list of shapes. It changes with the chord, or with what the dots say. */
  function paint() {
    const groups = new Map<string, string[]>();
    card.shapes.forEach((s, i) => groups.set(groupOf(s), [...(groups.get(groupOf(s)) ?? []), small(s, i)]));
    list.innerHTML = [...groups].map(([title, boxes]) => `<section class="set"><h3>${title}</h3><div class="row">${boxes.join('')}</div></section>`).join('');
  }

  function setChord(wanted: Chord, index?: number) {
    // an address can ask for a bass that no hand can reach
    const c = shapesFor(wanted).length ? wanted : over(wanted, pitchOf(wanted.root));
    current = c;
    paintName();
    card.show(c, index);
    choose(roots, String(pitchOf(c.root)));
    choose(kinds, c.type.id);
    paint();
    onChange();
  }

  const pick = () => chordOn(Number(chosen(roots)), chosen(kinds));
  roots.addEventListener('change', () => setChord(pick()));
  // another kind of chord keeps its bass, if there is a way to play that
  kinds.addEventListener('change', () => setChord(over(pick(), Number(chosen(basses)))));
  basses.addEventListener('change', () => setChord(over(current, Number(chosen(basses)))));
  // on a phone the kinds and basses fold away once one is pressed. Arrow keys also change the choice, but aren't a press
  for (const [group, fold] of [[kinds, 'kinds-fold'], [basses, 'bass-fold']] as const)
    group.addEventListener('click', (e) => {
      const folding = $<HTMLDetailsElement>(fold);
      const summary = folding.querySelector('summary')!;
      if (!(e.target as Element).matches('input') || !(e as MouseEvent).detail || !summary.checkVisibility()) return;
      folding.open = false;
      summary.focus({ preventScroll: true });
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
  paintName();
  paint();
  return { open: setChord, hash: () => chordHash(current) };
}
