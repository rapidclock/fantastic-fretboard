/** Pick a root, a kind of chord and maybe another bass, and step through the shapes that play it. The chord chart has the full shapes, and Inversions shows where each note of the chord can be the lowest. */
import { markPair, mountBrackets, tonesOf } from './brackets';
import { gridOf, isOutside, isPlayable, turnOf, type Stop } from './inversions';
import { mountInversions, type Wish } from './inversions-view';
import { $, choose, chosen, write } from './parts';
import { mountRungs } from './rungs';
import type { Preferences } from '../account/preferences';
import { play, preload, wakeAudio } from '../audio';
import { drawBox, spokenBox, type BoxLabels, type BoxOptions } from '../chord-box';
import { fretsOf, groupOf, mountChordCard, slashOf, without } from '../chord-card';
import { chord, chordOn, degreeOf, nameOf, otherSpelling, over, spokenChord, symbolOf, type Chord } from '../harmony/chords';
import { clearFavorite, favoriteLabel, favoriteOf, setFavorite } from '../harmony/favorites';
import { alsoCalled } from '../harmony/identify';
import { tintAt } from '../harmony/intervals';
import { chordHash } from '../harmony/links';
import { noteAt, pitchOf, spoken } from '../harmony/notes';
import { barresOf, SHAPE_FRETS, shapesFor, voicesOf, type Shape } from '../harmony/shapes';
import { drop, hush, type Pair, type Spot } from '../intervals/hear';
import type { Mark } from '../neck';
import { mountNeck } from '../neck-view';
import { pitchClassAt, placeName } from '../theory';

const lower = (text: string) => text[0].toLowerCase() + text.slice(1);
const STAR = '<svg class="star" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 1.8l2.5 5.3 5.7.7-4.2 4 1.1 5.7L10 14.7 4.9 17.5 6 11.8l-4.2-4 5.7-.7z"/></svg>';

export type View = 'chart' | 'inversions';
export interface Chart {
  /** Shows a chord from outside, such as an address or the reverse lookup. */
  open(c: Chord, view: View): void;
  /** Shows the same chord in the other view. */
  view(next: View): void;
  /** Stops what plays by itself. */
  quiet(): void;
  hash(): string;
}
/** How long an inversion sounds before the next one, and the last one of all, in milliseconds. */
const BETWEEN = 1150;
const AFTER = 1700;
const pause = (time: number) => new Promise((done) => setTimeout(done, time));

export function mountChart(kept: Preferences, onChange: () => void): Chart {
  let current: Chord = chord('C', 'maj');
  let view: View = 'chart';
  const isTurned = () => view === 'inversions';
  let labels = kept.get<BoxLabels>('chords.labels', 'fingers', ['fingers', 'degrees', 'notes']);
  let everywhere = kept.get<boolean>('chords.everywhere', false);
  const isEverywhere = () => everywhere && !isTurned();
  const roots = $('roots');
  const kinds = $('kinds');
  const basses = $('bass');
  const list = $('shapes');
  const turns = mountInversions($('inversions'), () => {
    card.show(turns.grid.chord, turns.at);
    void card.play();
  });
  /** The large drawing, which a phone shows in place of the neck. */
  const draw = (options: BoxOptions) => drawBox({ ...options, isInversion: isTurned(), isLevel: isTurned() });

  /** The interval that was chosen, where it is heard. The shape may not have both of its notes there. */
  let pair: Pair | null = null;
  let lastFret = SHAPE_FRETS;
  let shown: Shape;
  const wood = $<SVGSVGElement>('chart-neck');
  /** The inversions that share the neck. A marked interval has it to itself. */
  const ladder = (): readonly Stop[] => (isTurned() && turns.grid.isLadder && !pair ? turns.stops : []);
  function pick(stop: number) {
    quiet();
    card.go(stop);
    void card.play();
  }
  const drawRungs = mountRungs(wood, pick);
  const neck = mountNeck(wood, { marks: [], lastFret: SHAPE_FRETS }, {
    onPress(s, f) {
      // a note of another inversion picks that one
      const other = shown.frets[s] === f ? -1 : ladder().findIndex((o) => o.frets[s] === f);
      if (other >= 0) return pick(other);
      quiet();
      drop();
      wakeAudio();
      void play(s, f);
      neck.swing(s, f);
    },
    onReach: preload,
    onDraw() {
      markPair(wood, pair);
      drawRungs(isTurned() && !pair ? turns.rungs() : []);
    },
  });
  const brackets = mountBrackets($('chart-spelled'), { area: $('chart-spelled').parentElement!, text: $('chord-name').parentElement!, name: $('chord-name'), words: $('chord-says'), frets: () => shown.frets, onPair: paintPair });
  const card = mountChordCard($('stepper'), current, {
    kept,
    labels,
    // the small shapes are among the inversions. One that someone prefers has its star here
    shapesOf: (c) => (isTurned() ? turns.stops : shapesFor(c).filter((s) => s.group !== 'inversion' || s.id === favoriteOf(kept, c))),
    wordsFor: (_, index) => (isTurned() ? turns.wordsFor(index) : undefined),
    draw,
    onShow: paintShape,
    onPlay(s) {
      drop();
      s.frets.forEach((f, string) => f != null && neck.swing(string, f));
    },
  });

  function marks(s: Shape): Mark[] {
    const all: Mark[] = [];
    const voices = voicesOf(current, s.frets);
    const others = ladder();
    // the lowest note makes the inversion, so it has its own color
    const low = isTurned() ? s.frets.findIndex((f) => f != null) : -1;
    for (let string = 5; string >= 0; string--)
      for (let fret = 0; fret <= lastFret; fret++) {
        const played = s.frets[string] === fret;
        const isHeard = !!pair?.some(([s2, f2]) => s2 === string && f2 === fret);
        const other = played ? undefined : others.find((o) => o.frets[string] === fret);
        if (!played && !isEverywhere() && !isHeard && !other) continue;
        const voice = played ? voices[string] : voiceAt(string, fret, isHeard);
        if (!voice) continue;
        const { degree, note } = voice;
        const finger = labels === 'fingers' ? (played ? s : other)?.fingers[string] : null;
        const label = labels === 'degrees' ? degree : finger != null ? String(finger) : note;
        const kind = degree === '1' ? (played ? 'root' : 'ghost-root') : !played ? 'ghost' : string === low ? 'interval' : 'tone';
        const where = played ? '' : other ? turns.grid.rows[other.row].name : 'not in this shape';
        all.push({ string, fret, kind, label, ...(kind === 'interval' && { tint: tintAt(degree) }), spoken: [spoken(note), spoken(degree), finger != null && (finger ? `finger ${finger}` : '0, no finger'), where, placeName(string, fret)].filter(Boolean).join(', ') });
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
    const isMute = (string: number) => s.frets[string] == null && !isEverywhere() && !ladder().length && !pair?.some((spot) => spot.join() === `${string},0`);
    neck.show({ marks: marks(s), press: 'marks', lastFret, barres, mutes: s.frets.flatMap((_, string) => (isMute(string) ? [string] : [])) });
  }

  /** Marks an interval. A note of it that isn't in the shape is drawn as well. */
  function paintPair(next: Pair | null, around: readonly Spot[]) {
    pair = next;
    if (pair) quiet();
    lastFret = Math.max(SHAPE_FRETS, ...around.map(([, fret]) => fret));
    drawOnNeck(shown);
    const more = next?.filter(([string, fret]) => shown.frets[string] !== fret).map(([string, fret]) => ({ string, fret, ...voiceAt(string, fret, true)! })) ?? [];
    const box = $('stepper').querySelector<SVGSVGElement>('.box')!;
    box.outerHTML = draw({ ...shown, voices: voicesOf(current, shown.frets), labels, more, room: around.map(([, fret]) => fret) });
    markPair($('stepper').querySelector<SVGSVGElement>('.box')!, next);
  }
  /** What changes when another shape of the same chord is chosen. */
  function paintShape(s: Shape, index: number) {
    const isOther = s !== shown;
    shown = s;
    if (isTurned()) {
      turns.go(index, labels);
      current = turns.chord;
      paintName();
      if (pair && isOther) brackets.show([]); // or the other inversions would stay hidden
    } else {
      for (const b of list.querySelectorAll<HTMLElement>('.shape')) b.setAttribute('aria-pressed', String(Number(b.dataset.i) === index));
      const star = $<HTMLButtonElement>('favorite');
      star.setAttribute('aria-pressed', String(favoriteOf(kept, current) === s.id));
      star.querySelector('span')!.textContent = favoriteLabel(kept, current, s);
    }
    // over a bass from outside, a big chord has a note less in the inversions of its own
    brackets.show(tonesOf(current, s.missing), isTurned() ? Math.max(...turns.grid.rows.map((r) => tonesOf(r.chord, []).length)) : undefined); // this draws the neck as well
    if (isTurned()) onChange();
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

  /** The twelve notes that can be below the chord, by the names they have there. Among the inversions, the chord's own notes say which one they make. */
  function paintBasses() {
    const low = current.bass?.note ?? current.root;
    for (const input of basses.querySelectorAll('input')) {
      const c = over(current, Number(input.value));
      const note = c.bass?.note ?? c.root;
      const inside = degreeOf(c, Number(input.value));
      const turn = isTurned() && inside ? turnOf(c.type, inside) : null;
      input.disabled = !(isTurned() ? isPlayable(c) : shapesFor(c).length);
      input.ariaLabel = `${spoken(note)}, ${turn ? spoken(lower(turn.name)) : inside === '1' ? 'the root' : inside ? `${spoken(inside)} of the chord` : 'not in the chord'}${input.disabled ? ', no shape reaches it' : ''}`;
      const label = input.closest('label')!;
      label.className = inside ? 'in' : '';
      label.title = input.disabled ? `No shape of ${symbolOf(current.bass ? over(current, pitchOf(current.root)) : current)} reaches ${note} in the bass` : '';
      input.nextElementSibling!.innerHTML = `${note}${turn?.short ? `<small>${turn.short}</small>` : ''}`;
    }
    choose(basses, String(pitchOf(low)));
    $('bass-now').textContent = low;
  }
  /** "1st inversion", or another name for the same notes. A symbol stays on one line. */
  function alias(): string {
    const { type, root, bass } = current;
    const whole = (symbol: string) => `<span>${symbol}</span>`;
    if (!bass && !isTurned()) return type.also.length ? `also ${type.also.slice(0, 2).map((a) => whole(root + a)).join(' or ')}` : '';
    if (isOutside(current) && isTurned()) {
      // a long name needs the room of the reason
      const flip = otherSpelling(current);
      const isLong = nameOf(current).length + (flip ? symbolOf(flip).length + 12 : 0) > 26;
      return `not an inversion${isLong ? '' : `: ${bass!.note} isn’t in the chord`}`;
    }
    const turn = isOutside(current) ? null : turnOf(type, bass?.degree ?? '1');
    const other = alsoCalled(current);
    return [turn && (turn.short || isTurned()) && lower(turn.name), other && `also ${whole(other)}`].filter(Boolean).join(', ');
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

  /** The same among the inversions, which take the chord over its bass, or the one that is wished for. */
  function setTurn(c: Chord, wish?: Wish) {
    turns.show(c, wish);
    card.show(turns.grid.chord, turns.at);
    choose(roots, String(pitchOf(c.root)));
    choose(kinds, c.type.id);
  }

  const picked = () => chordOn(Number(chosen(roots)), chosen(kinds));
  /** Another chord in the same inversion, if it has that one. */
  function turnLike(c: Chord) {
    const { name } = turns.grid.rows[turns.stop.row];
    setTurn(c, { row: isOutside(current) ? 0 : Math.max(0, gridOf(c).rows.findIndex((r) => r.name === name)) });
  }
  roots.addEventListener('change', () => (isTurned() ? turnLike(picked()) : setChord(picked())));
  kinds.addEventListener('change', () => {
    if (isTurned() && !isOutside(current)) return turnLike(picked());
    // another kind of chord keeps its bass, if there is a way to play that
    const c = over(picked(), Number(chosen(basses)));
    if (!isTurned()) return setChord(c);
    const { rows, size } = gridOf(c);
    const row = isOutside(c) && size ? rows.findIndex((r) => r.name === turns.grid.rows[turns.stop.row].name) : -1;
    setTurn(c, row < 0 ? undefined : { row });
  });
  basses.addEventListener('change', () => {
    const c = over(current, Number(chosen(basses)));
    if (!isTurned()) return setChord(c);
    // a bass from outside goes below the inversion that is chosen
    setTurn(c, isOutside(c) && turns.grid.size ? { row: turns.stop.row } : undefined);
    void card.play();
  });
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
    const other = otherSpelling(isTurned() ? turns.grid.chord : current);
    if (!other) return;
    if (!isTurned()) return setChord(other, card.index);
    setTurn(other, turns.stop);
  });
  list.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('.shape');
    if (!b) return;
    card.go(Number(b.dataset.i));
    void card.play();
  });
  $('strum').addEventListener('click', () => void card.play());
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
    if (!isTurned()) paint();
  });
  const all = $<HTMLInputElement>('everywhere');
  all.checked = everywhere;
  all.addEventListener('change', () => {
    everywhere = all.checked;
    kept.set('chords.everywhere', everywhere);
    paintShape(card.shape, card.index);
  });

  /* all inversions, one after the other */
  const allButton = $('play-all');
  /** What plays by itself now. */
  let round: object | null = null;
  function setRound(next: object | null) {
    round = next;
    allButton.classList.toggle('is-playing', !!round);
    allButton.querySelector('span')!.textContent = round ? 'Stop' : 'Play all';
    // the names would be read out over the sound
    for (const names of [$('chord-name').parentElement!, $('stepper').querySelector<HTMLElement>('.cc-place')!]) names.ariaLive = round ? 'off' : 'polite';
  }
  /** Whatever someone does next comes before the rest of them. */
  function quiet() {
    if (round) setRound(null);
  }
  async function playAll() {
    const mine = {};
    const start = turns.at;
    const way = turns.round();
    setRound(mine);
    if (pair) brackets.show([]);
    for (const [i, stop] of way.entries()) {
      card.go(stop);
      await card.play();
      await pause(i < way.length - 1 ? BETWEEN : AFTER);
      if (round !== mine) return;
    }
    card.go(start);
    setRound(null);
  }
  allButton.addEventListener('click', () => {
    if (!round) return void playAll();
    setRound(null);
    hush();
  });
  for (const id of ['roots', 'kinds', 'bass', 'respell', 'chart-spelled', 'stepper', 'strum', 'inversions']) $(id).addEventListener('click', quiet, true);
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !round) return;
    quiet();
    hush();
  });

  /** The shape that the chart was left at. */
  let left: { chord: Chord; index: number } | undefined;
  function open(c: Chord, next: View) {
    quiet();
    if (!isTurned()) left = { chord: current, index: card.index };
    view = next;
    $('chart').dataset.view = view;
    for (const el of [list, $('favorite'), all.closest('label')!]) el.hidden = isTurned();
    for (const el of [$('inversions'), allButton]) el.hidden = !isTurned();
    if (isTurned()) setTurn(c);
    else setChord(c, left && symbolOf(left.chord) === symbolOf(c) ? left.index : undefined);
  }

  choose(roots, String(pitchOf(current.root)));
  choose(kinds, current.type.id);
  paintName();
  paint();
  return {
    open,
    view: (next) => next !== view && open(current, next),
    quiet,
    hash: () => chordHash(current, isTurned() ? 'inversions' : 'chord'),
  };
}
