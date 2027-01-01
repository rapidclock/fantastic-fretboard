/**
 * The notes of a chord, as far apart as their half steps, with a square
 * bracket from one of them to each of the others that names the interval. At
 * first they start at the root. Pressing another note shows its intervals, and
 * pressing a bracket plays its two notes. A card says more about each bracket.
 */
import { $ } from './parts';
import { placeNear, placesOf, soundOf } from './places';
import type { Chord } from '../harmony/chords';
import { halfSteps, interval, LETTERS, numberOf, soundsLike, tintAt, tintOf, withArticle, type Interval } from '../harmony/intervals';
import { pitchOf, semitonesOf, spoken, type Degree, type NoteName } from '../harmony/notes';
import type { Frets } from '../harmony/shapes';
import { aboutCard, mountAbout, spokenFeel } from '../intervals/about';
import { drop, hear, hush, type Pair, type Spot } from '../intervals/hear';
import { arrowBetween, drawPair, outlineOf } from '../neck-pair';
import { midiAt } from '../theory';

export interface Tone {
  degree: Degree;
  note: NoteName;
  /** Nobody plays it in this shape. */
  missing: boolean;
  /** The lowest note, if that isn't the root. */
  bass: boolean;
  /** A bass from outside the chord. It sounds below all of it. */
  apart: boolean;
}
export function tonesOf({ type, notes, bass }: Chord, missing: readonly Degree[]): Tone[] {
  const tones = type.formula.map((degree, i): Tone => ({ degree, note: notes[i], missing: missing.includes(degree), bass: degree === bass?.degree, apart: false }));
  if (bass && !type.formula.includes(bass.degree)) tones.push({ ...bass, missing: false, bass: true, apart: true });
  return tones;
}

const mod = (n: number, m: number) => ((n % m) + m) % m;
/** The interval from the lower note up to the higher one. */
export function upTo(low: Tone, high: Tone): Interval {
  let number = numberOf(high.degree) - numberOf(low.degree) + 1;
  let semis = semitonesOf(high.degree) - semitonesOf(low.degree);
  if (low.apart) {
    // by its written note, because a bass can have a plainer name than its step in the chord: G in G♯m/G
    number = mod(LETTERS.indexOf(high.note[0]) - LETTERS.indexOf(low.note[0]), 7) + 1;
    semis = mod(pitchOf(high.note) - pitchOf(low.note), 12);
    if (number === 1 && semis > 6) number = 8; // D up to D♭: a diminished octave
  }
  return interval(number, semis)!;
}
/** "min 3rd" for a minor 3rd. */
export const brief = (n: Interval): string => n.name.replace('major', 'maj').replace('minor', 'min').replace('perfect ', '').replace('augmented', 'aug').replace('diminished', 'dim');

/**
 * Where the two notes of a bracket are heard, the low one first. `from` is the
 * note whose intervals show. It stays at its place for all of them.
 */
export function pairsIn(tones: readonly Tone[], frets: Frets): (from: number, to: number) => Pair {
  const places = placesOf(tones.map((t) => (t.apart ? -upTo(t, tones[0]).semis : semitonesOf(t.degree))), pitchOf(tones[0].note), frets);
  const lowest = frets.flatMap((fret, string): Spot[] => (fret == null ? [] : [[string, fret]])).reduce((a, b) => (midiAt(...b) < midiAt(...a) ? b : a));
  return (from, to) => {
    // a bass from outside the chord is less than an octave below each of its notes, so it can't have one place for all of them
    if (tones[from].apart) return [lowest, placeNear(midiAt(...lowest) + upTo(tones[from], tones[to]).semis, lowest, frets)];
    if (tones[to].apart) return [placeNear(midiAt(...places[from]) - upTo(tones[to], tones[from]).semis, places[from], frets), places[from]];
    return [places[Math.min(from, to)], places[Math.max(from, to)]];
  };
}

interface Bracket {
  /** The places of its two notes in the formula. */
  a: number;
  b: number;
  /** How many others are nearer to the notes. */
  level: number;
  above: boolean;
  /** How far from the middle of the note it starts, so that several can start at one. */
  shift: number;
}
/** From one note to each of the others: the next ones below the notes, the others above them if there is room, or else further below. */
export function bracketsFrom(from: number, tones: readonly Tone[], hasRoof: boolean): Bracket[] {
  // a bass outside the chord stands apart, so its bracket goes with the far ones, unless those would need a sixth line
  const near = (i: number) => Math.abs(i - from) === 1 && (tones.length > 6 || (!tones[i].apart && !tones[from].apart));
  const all = tones.flatMap((_, i): Bracket[] => (near(i) ? [{ a: Math.min(i, from), b: Math.max(i, from), level: 0, above: false, shift: 0 }] : []));
  const far = tones.map((_, i) => i).filter((i) => i !== from && !near(i));
  const right = far.filter((i) => i > from);
  const left = far.filter((i) => i < from).reverse();
  // side by side where they start, the longest one outside
  const first = hasRoof || !all.length ? 0 : 1;
  const step = hasRoof ? 6 : from ? 0 : 4;
  const middle = left.length && right.length ? (step ? 4 : 0) : (-(far.length - 1) * step) / (hasRoof ? 2 : 1);
  right.forEach((b, i) => all.push({ a: from, b, level: i + first, above: hasRoof, shift: middle + (right.length - 1 - i) * step }));
  left.forEach((a, i) => all.push({ a, b: from, level: i + first, above: hasRoof, shift: -middle - (left.length - 1 - i) * step }));
  return all;
}

/* Heights in pixels. They are the same for every chord, so that nothing moves from one to the next. */
/** From the top of the page's switch down to the notes, where the brackets above them have room beside the page's title. */
const ROOF = 100;
const NOTES = 76;
const NOTES_PHONE = 69;
/** Below the notes: one line of brackets, or all of them. */
const LINE = 33;
const BELOW = 123;
/** The words below the name, where the notes come under them: two lines in small letters, or one. */
const WORDS = 40;
/** Where a line of brackets starts, and how high it is: never less than the 24 that a finger needs. */
function lineOf(level: number, count: number): { at: number; high: number } {
  const high = count > 3 ? 24 : 27;
  return { at: level * high, high };
}
/** How high so many lines are together. */
function highOf(count: number): number {
  const { at, high } = lineOf(count - 1, count);
  return count ? at + high + 3 : 0;
}

export interface BracketSettings {
  /** What the brackets share with the name of the chord. */
  area: HTMLElement;
  /** The name of the chord and the words below it, and what holds them. */
  text: HTMLElement;
  name: HTMLElement;
  words: HTMLElement;
  /** What is being played. */
  frets(): Frets;
  /** Two notes were chosen, or none. The shape may not play them where they are heard. `around` has the places of all intervals from the same note. */
  onPair(pair: Pair | null, around: readonly Spot[]): void;
}
export interface Brackets {
  /** Shows a chord. While it stays the same, so does what was chosen. No tones: there is no chord. `most` is how many a step to another shape can bring: there is room for that many. */
  show(tones: readonly Tone[], most?: number): void;
}

export function mountBrackets(box: HTMLElement, { area, text, name, words, frets, onPair }: BracketSettings): Brackets {
  const [above, notes, below] = ['.above', '.tones', '.below'].map((part) => box.querySelector<HTMLElement>(part)!);
  const inChart = area.id !== 'reverse';
  let tones: readonly Tone[] = [];
  /** As many notes as another shape can bring. */
  let most = 0;
  let from = 0;
  let pair: readonly [number, number] | null = null;
  let placesFor: ReturnType<typeof pairsIn>;
  /** Whether the brackets that skip notes go above. */
  let hasRoof = false;
  const isPhone = () => innerWidth <= 760;
  const cells = () => [...notes.children] as HTMLElement[];

  /** Low note first. A bass from outside the chord sounds below the others. */
  const upward = (a: number, b: number): [Tone, Tone] => (tones[b].apart ? [tones[b], tones[a]] : [tones[a], tones[b]]);

  /** Where everything goes depends on the window alone, never on the chord. */
  function place() {
    const side = inChart ? 0 : parseFloat(getComputedStyle(text).paddingLeft);
    const inner = area.clientWidth - 2 * side;
    const beside = !isPhone() && inner >= 780;
    const modes = $('modes').getBoundingClientRect();
    const here = area.getBoundingClientRect();
    const down = here.top - modes.top;
    // beside the page's switch, with a little air between them
    const free = here.right - side - modes.right - 21;
    let width = isPhone() ? inner : beside ? Math.max(440, Math.min(540, inner - 340)) : Math.min(inner, 540);
    if (beside && !inChart && free >= 425) width = Math.min(width, free);
    hasRoof = beside && width <= free && (!inChart || innerWidth > 980);
    area.classList.toggle('beside', beside);
    area.classList.toggle('tight', beside && inner - width < 510); // the other names don't fit beside the chord's own
    box.style.width = `${width}px`;
    if (inChart) area.style.minHeight = hasRoof ? `${ROOF + NOTES + LINE - down}px` : '';
    else text.style.minHeight = beside ? `${hasRoof ? ROOF + NOTES + LINE - down + 12 : NOTES + BELOW + 24}px` : '';
    text.style.maxWidth = beside ? `${inner - width - 40}px` : '';
    return { beside, width, room: beside ? inner - width - 40 : inner, down };
  }
  /** One dot for every half step, and the notes on theirs. */
  function space(room: number): void {
    const steps = tones.filter((t) => !t.apart).map((t) => semitonesOf(t.degree));
    const end = steps[steps.length - 1];
    const aside = isPhone() ? 14 : 52; // a bass from outside the chord isn't to scale
    const step = Math.min(34, (room - 44 - (tones.length > steps.length ? 44 + aside : 0)) / end);
    const wide = Math.min(44, Math.min(...steps.slice(1).map((s, i) => s - steps[i])) * step - 2);
    for (const [what, value] of [['--step', `${step}px`], ['--end', String(end)], ['--wide', `${wide}px`]]) notes.style.setProperty(what, value);
    cells().forEach((c, i) => (c.style.marginLeft = !i ? '0' : i < steps.length ? `${(steps[i] - steps[i - 1]) * step - wide}px` : `${aside}px`));
    // two notes a whole step apart leave little room on a phone: letters that are wider than their tile get smaller, in all tiles alike
    for (const [what, part] of [['--degree', 'b'], ['--note', 'b + span']]) {
      notes.style.removeProperty(what);
      const widest = Math.max(...cells().map((c) => c.querySelector<HTMLElement>(part)!.offsetWidth));
      if (widest > wide - 3) notes.style.setProperty(what, String(Math.max(0.6, (wide - 3) / widest)));
    }
  }
  /** A long name gets smaller letters, and so do the words below it, so that they stay within this height. */
  function fit(room: number, high: number): void {
    name.style.fontSize = words.style.fontSize = '';
    if (name.classList.contains('plain')) return; // a list of notes may break
    const range = document.createRange();
    range.selectNodeContents(name.querySelector('[aria-hidden]') ?? name);
    const wide = range.getBoundingClientRect().width;
    if (wide > room) name.style.fontSize = `${parseFloat(getComputedStyle(name).fontSize) * Math.max(0.5, room / wide)}px`;
    if (!inChart) return;
    const kind = $('kinds-now');
    const fold = kind.parentElement!;
    const least = parseFloat(getComputedStyle(fold).minHeight);
    kind.style.fontSize = '';
    for (const size of ['0.9375rem', '0.875rem', '0.8125rem', '0.75rem']) if (isPhone() && fold.offsetHeight > least + 0.5) kind.style.fontSize = size;
    for (const size of ['1rem', '0.9375rem', '0.875rem', '0.8125rem', '0.75rem']) if (text.offsetHeight > high) words.style.fontSize = size;
  }

  function draw(): void {
    if (!area.clientWidth) return about.forget(); // hidden: it is drawn once it shows
    const onUndo = !!below.querySelector('.undo:focus');
    const { beside, width, room, down } = place();
    name.style.fontSize = ''; // a long name before this one may have made it smaller
    const title = parseFloat(getComputedStyle(name).fontSize);
    if (inChart && !beside) text.style.minHeight = '';
    fit(room, hasRoof ? ROOF + NOTES + LINE - down : beside ? NOTES + BELOW : title + WORDS);
    if (inChart && !beside) text.style.minHeight = `${title + WORDS}px`; // the longest names need two lines
    box.classList.toggle('empty', !tones.length);
    box.classList.toggle('many', tones.length > 5);
    notes.style.minHeight = `${isPhone() ? NOTES_PHONE : NOTES}px`;
    if (!tones.length) {
      above.hidden = true;
      above.innerHTML = below.innerHTML = '';
      below.style.height = `${hasRoof ? LINE : BELOW}px`;
      box.style.marginTop = hasRoof ? `${ROOF - down}px` : beside ? '18px' : '';
      return;
    }
    space(width);
    const left = box.getBoundingClientRect().left;
    const middle = cells().map((c) => c.getBoundingClientRect()).map((r) => r.left + r.width / 2 - left);
    const all = bracketsFrom(from, tones, hasRoof);
    // "maj 3rd" where every two neighbors have room for words, or else "M3" in all of them
    const isWordy = middle.slice(1).every((x, a) => x - middle[a] >= brief(upTo(...upward(a, a + 1))).length * (isPhone() ? 7.2 : 7.8) + 34);
    for (const rail of [above, below]) {
      const mine = all.filter((x) => x.above === (rail === above));
      const count = Math.max(0, ...mine.map((x) => x.level + 1));
      const need = highOf(count);
      rail.hidden = rail === above && !count;
      rail.style.height = `${rail === above ? need : Math.max(need, hasRoof ? LINE : Math.max(BELOW, highOf(most - 1)))}px`;
      const had = rail.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset : null;
      rail.innerHTML = mine.map(({ a, b, level, shift, above: up }) => {
        const [low, high] = upward(a, b);
        const n = upTo(low, high);
        const line = lineOf(level, count);
        // neighbors leave a gap at the note they share
        const near = !up && !level && b - a === 1 ? 6 : 0;
        const start = middle[a] + near + (from === b ? 0 : shift);
        const end = middle[b] - near + (from === b ? shift : 0);
        const like = soundsLike(n);
        const says = `${n.name}, ${halfSteps(n.semis)}${like ? `, sounds like ${withArticle(like.name)}` : ''}`;
        return `<button type="button" class="bracket ${tintOf(n)}${pair?.[0] === a && pair[1] === b ? ' lit' : ''}" data-key="${a}-${b}" aria-describedby="${box.id}-${a}-${b}" style="left:${start}px;width:${end - start}px;${up ? 'bottom' : 'top'}:${line.at + 5}px;--line:${line.high}px;--leg:${line.at + line.high / 2}px"><small class="sr-only">${spoken(low.note)} up to ${spoken(high.note)}, ${says}</small><span aria-hidden="true">${isWordy ? brief(n) : n.short}</span><small id="${box.id}-${a}-${b}" hidden>${spokenFeel(n, spoken(low.note))}</small></button>`;
      }).join('');
      if (had?.key) rail.querySelector<HTMLElement>(`[data-key="${had.key}"]`)?.focus({ preventScroll: true });
    }
    if (pair || from) below.insertAdjacentHTML('beforeend', `<button type="button" class="undo" aria-label="Back to the root" title="Back to the root" style="left:${middle[middle.length - 1] + (isPhone() ? 6 : 9)}px"><svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M1.5 1.5l9 9m0-9l-9 9" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button>`);
    if (onUndo) below.querySelector<HTMLElement>('.undo')?.focus({ preventScroll: true });
    box.style.marginTop = hasRoof ? `${ROOF - down - above.offsetHeight}px` : !inChart && beside ? '18px' : '';
    cells().forEach((c, i) => {
      c.classList.toggle('chosen', i === from || !!pair?.includes(i));
      c.setAttribute('aria-pressed', String(i === from));
    });
    about.follow();
  }

  /** The card about a bracket lies on the name of the chord: beside the notes, or else above them, near the bracket. It stays inside the window. */
  const about = mountAbout(box, (a, b) => {
    const [low, high] = upward(a, b);
    return aboutCard(upTo(low, high), `${low.note} up to ${high.note}`, low.note);
  }, (card, bracket) => {
    const gap = 12;
    const edge = 6;
    const [whole, tiles] = [box, notes].map((part) => part.getBoundingClientRect());
    card.style.maxWidth = area.classList.contains('beside') ? `${whole.left - gap - edge}px` : '';
    const { offsetWidth: wide, offsetHeight: high } = card;
    let left = -wide - gap;
    // down to the lowest bracket, but clear of the page's switch
    let top = Math.max($('modes').getBoundingClientRect().bottom + edge, whole.bottom + (inChart ? edge : -2) - high);
    if (!area.classList.contains('beside')) {
      const { left: start, width } = bracket.getBoundingClientRect();
      left = Math.max(0, Math.min(whole.width - wide, start + width / 2 - whole.left - wide / 2));
      top = tiles.top - gap - high;
      // on a scrolled page there may only be room below the brackets
      if (top < edge) top = Math.max(...[...below.children].map((b) => b.getBoundingClientRect().bottom)) + edge;
    }
    top = Math.max(edge, Math.min(top, innerHeight - edge - high));
    Object.assign(card.style, { left: `${left}px`, top: `${top - whole.top}px` });
  });

  function choose(next: readonly [number, number] | null, sound: boolean): void {
    pair = next;
    draw();
    if (!pair) return onPair(null, []);
    const places = placesFor(from, pair[0] === from ? pair[1] : pair[0]);
    onPair(places, tones.flatMap((_, i) => (i === from ? [] : placesFor(from, i))));
    if (sound) hear(soundOf(places, tones[from].apart || (pair[0] === from && !tones[pair[1]].apart) ? 0 : 1), 0.55);
  }
  /** Shows the intervals of one note. It makes no sound until one of them is pressed. */
  function start(at: number): void {
    hush();
    about.close();
    from = at;
    choose(null, false);
  }
  /** Back to the root, with the focus on it if the button that had it is gone. */
  function undo(): void {
    const hadFocus = box.contains(document.activeElement);
    start(0);
    if (hadFocus && !box.contains(document.activeElement)) cells()[0].focus({ preventScroll: true });
  }
  for (const rail of [above, below])
    rail.addEventListener('click', (e) => {
      const button = (e.target as Element).closest<HTMLElement>('button');
      if (button?.classList.contains('undo')) undo();
      else if (button) choose(button.dataset.key!.split('-').map(Number) as [number, number], true);
    });
  notes.addEventListener('click', (e) => {
    const at = cells().indexOf((e.target as Element).closest<HTMLElement>('.tone')!);
    if (at >= 0) start(at === from ? 0 : at);
  });
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && (pair || from)) undo();
  });
  // only a new width asks for a new drawing: a phone's toolbar that hides while scrolling changes the height
  let widths = '';
  const follow = () => {
    const now = `${innerWidth} ${area.clientWidth}`;
    if (now !== widths) draw();
    widths = now;
  };
  new ResizeObserver(follow).observe(area);
  addEventListener('resize', follow);
  void document.fonts.ready.then(draw);

  return {
    show(next, room = next.length) {
      const isSame = next.length === tones.length && next.every((t, i) => t.note === tones[i].note && t.degree === tones[i].degree && t.apart === tones[i].apart);
      [tones, most] = [next, room];
      if (tones.length) placesFor = pairsIn(tones, frets());
      if (!isSame) {
        [from, pair] = [0, null];
        about.forget();
        drop(); // the second note of an interval would belong to the chord before
      }
      notes.innerHTML = tones.map((t) => {
        const kind = t.bass ? 'bass' : t.missing ? 'out' : t.degree === '1' ? 'root' : '';
        const more = t.bass ? ', in the bass' : t.missing ? ', not played' : '';
        return `<button type="button" class="tone ${tintAt(t.degree)} ${kind}${t.degree.length > 2 ? ' long' : ''}" title="Show its intervals"><small class="sr-only">${spoken(t.degree)}, ${spoken(t.note)}${more}</small><b aria-hidden="true">${t.degree}</b><span aria-hidden="true">${t.note}</span>${t.bass ? '<i aria-hidden="true">BASS</i>' : ''}</button>`;
      }).join('');
      // another shape of the same chord keeps the two notes, without playing them
      choose(pair, false);
    },
  };
}

/** Marks the two notes of an interval on a neck with an arrow between them, or only marks them in the songbook drawing that a phone shows instead. */
export function markPair(drawing: SVGSVGElement, pair: Pair | null): void {
  drawing.classList.toggle('picking', !!pair);
  for (const dot of drawing.querySelectorAll<SVGElement>('[data-at]')) dot.classList.toggle('chosen', !!pair?.some((spot) => spot.join('-') === dot.dataset.at));
  if (!drawing.querySelector('.nk-marks')) return;
  const [a, b] = pair?.map((spot) => outlineOf(drawing, spot)) ?? [];
  drawPair(drawing, a && b ? arrowBetween(a, b, 5) : '');
}
