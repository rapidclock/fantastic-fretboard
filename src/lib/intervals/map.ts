/**
 * The Interval Map: every note of the neck in the color of its interval to a
 * root, and the interval between any two of them.
 */
import { PRESETS } from './facts';
import { hear, hush, type Spot } from './hear';
import { distanceUp, measure } from './measure';
import { keepInAddress } from '../address';
import { openGate } from '../account/gate';
import { Preferences } from '../account/preferences';
import { preload } from '../audio';
import { $, choose, chosen } from '../chord-lookup/parts';
import { halfSteps, ofDegree, soundsLike, tintAt, TRITONE, TWELVE, withArticle } from '../harmony/intervals';
import { mapFromHash, mapHash } from '../harmony/links';
import { bestRoot, noteAt, pitchOf, rootNames, spoken, type Degree, type NoteName } from '../harmony/notes';
import { geometry, wideHalf, type Mark } from '../neck';
import { arrowBetween, drawPair, outlineOf } from '../neck-pair';
import { mountNeck, type NeckContent } from '../neck-view';
import { isShort, isTall, scrollGently } from '../screen';
import { LAST_FRET, midiAt, pitchClassAt, placeName, STRING_NAMES } from '../theory';

const ALL = TWELVE.map((_, i) => i);
/** Without a key, the root is drawn and heard as if it were at this fret, with six frets on each side. */
const HOME = 8;
const AROUND = 6;
/** Every fret as wide as the next. */
const EVEN = 1e6;
const DOTS = ['both', 'notes', 'intervals'] as const;
type Dots = (typeof DOTS)[number];

const ARROW = '<svg viewBox="0 0 34 20" width="34" height="20" aria-hidden="true"><path d="M2 10h26M20 3l9 7-9 7" /></svg>';
const plainest = TWELVE.map(([degree]) => degree);
const same = (a: Spot | null, b: Spot | null) => !!a && !!b && a[0] === b[0] && a[1] === b[1];

/** The two notes of a root's tritone, the ♯4 and the ♭5. */
const tritoneNotes = (key: NoteName): [sharp: NoteName, flat: NoteName] => [noteAt(key, '♯4'), noteAt(key, '♭5')];

function start(kept: Preferences): void {
  const asked = mapFromHash(location.hash);
  const last = kept.get<string>('map.root', '');
  const [keys, strings, strip, presets, startAt, dotsAre, says] = ['map-keys', 'map-strings', 'map-strip', 'map-presets', 'map-start', 'map-dots', 'map-says'].map((id) => $(id));
  const respell = $<HTMLButtonElement>('map-respell');
  const svg = $<SVGSVGElement>('map-neck');

  let key: NoteName | null = asked ? asked.key : ALL.some((pitch) => rootNames(pitch).includes(last)) ? last : null;
  let shown = new Set(asked?.shown ?? ALL);
  let dots = kept.get<Dots>('map.dots', 'both', DOTS);
  let rootString = Number(chosen(strings));
  choose(startAt, kept.get('map.start', 'root', ['root', 'any']));
  let fromRoot = chosen(startAt) === 'root';
  /** The two ends of the interval. With `fromRoot` the first is a root, the one on the low E string until another is pressed. */
  let from: Spot | null = null;
  let to: Spot | null = null;

  const rootPitch = () => (key ? pitchOf(key) : pitchClassAt(rootString, HOME));
  const stepOf = (s: Spot) => (midiAt(...s) - rootPitch() + 120) % 12;
  const isShown = (s: Spot | null) => !s || shown.has(stepOf(s));
  /** The tritone as one degree, for the few places where only one fits: the one that is easier to read. */
  const degreeAt = (step: number): Degree => {
    if (step !== TRITONE || !key) return TWELVE[step][0];
    const [sharp, flat] = tritoneNotes(key).map((n) => n.length + Number(/^(C♭|F♭|E♯|B♯)$/.test(n)) / 2);
    return TWELVE[TRITONE][flat < sharp ? 1 : 0];
  };
  const firstRoot = (): Spot => (key ? [0, (rootPitch() - pitchClassAt(0, 0) + 12) % 12] : [rootString, HOME]);
  const begin = () => from ?? (fromRoot && shown.size ? firstRoot() : null);
  /** Without the roots, the one that intervals start from still has to be somewhere. */
  const isOnlyStart = (s: Spot) => fromRoot && shown.size > 0 && !shown.has(0) && same(s, firstRoot());

  /* The neck */

  function markOf(string: number, fret: number): Mark {
    const step = stepOf([string, fret]);
    const degree = degreeAt(step);
    const both = step === TRITONE;
    const notes = !key ? null : both ? tritoneNotes(key) : noteAt(key, degree);
    const label = (): Mark['label'] => {
      if (!both) return !notes || dots === 'intervals' ? degree : dots === 'notes' ? (notes as string) : [notes as string, degree];
      const [sharp, flat] = TWELVE[TRITONE] as [string, string];
      return !notes || dots === 'intervals' ? [sharp, flat] : dots === 'notes' ? (notes as [string, string]) : [[notes[0], sharp], [notes[1], flat]];
    };
    return {
      string,
      fret,
      kind: 'interval',
      tint: (both ? 'half' : tintAt(degree)) + (isOnlyStart([string, fret]) ? ' is-start' : !key && string === rootString && fret === HOME ? ' is-chosen' : ''),
      label: label(),
      spoken: `${both ? TWELVE[TRITONE].map((d, i) => sayDot(notes?.[i], d)).join(' or ') : sayDot(notes as string, degree)}, ${both ? 'tritone' : step ? ofDegree(degree).name : 'the root'}, ${placeOf(string, fret)}`,
    };
  }
  const sayDot = (note: string | null | undefined, degree: Degree) => (note ? `${spoken(note)}, ` : '') + spoken(degree);
  function placeOf(string: number, fret: number): string {
    if (key) return placeName(string, fret);
    const away = fret - HOME;
    return `${STRING_NAMES[string]} string, ${away ? `${Math.abs(away)} ${Math.abs(away) > 1 ? 'frets' : 'fret'} ${away < 0 ? 'lower' : 'higher'}` : "on the root’s fret"}`;
  }
  /** Frets get narrower up the neck as on a guitar, but not narrower than the tritone with two notes. */
  function taperFor(width: number, across: number): number {
    for (const taper of [12, 15, 19, 25, 34, 50, 90]) {
      const g = geometry({ id: '', width, across, taper });
      if (g.edges[LAST_FRET + 1] - g.edges[LAST_FRET] >= wideHalf(g.radius, false) * 2 + 14) return taper;
    }
    return EVEN;
  }
  function content(): NeckContent {
    const across = Math.min(300, Math.max(228, innerWidth * 0.215));
    const [first, last] = key ? [0, LAST_FRET] : [HOME - AROUND, HOME + AROUND];
    const marks: Mark[] = [];
    for (let s = 5; s >= 0; s--) for (let f = first; f <= last; f++) if (shown.has(stepOf([s, f])) || isOnlyStart([s, f])) marks.push(markOf(s, f));
    if (key) return { marks, press: 'marks', lastFret: last, across, taper: isTall() ? 12 : taperFor(svg.getBoundingClientRect().width || 1200, across) };
    return { marks, press: 'marks', firstFret: first, lastFret: last, across, taper: EVEN, inlays: false, columns: [HOME], captions: { [HOME]: 'Root' } };
  }
  const neck = mountNeck(svg, content, { onPress, onReach: preload, onDraw: joinPair, tallLength: () => (key ? 800 : 780) });

  /** Rings around the two ends, and an arrow from one to the other. */
  function joinPair(): void {
    const ends = [begin(), to].map((spot) => spot && outlineOf(svg, spot));
    const rings = ends.map((e) => (!e ? '' : e.round ? `<circle cx="${e.x}" cy="${e.y}" r="${e.w + 4}"/>` : `<rect x="${e.x - e.w - 4}" y="${e.y - e.h - 4}" width="${e.w * 2 + 8}" height="${e.h * 2 + 8}" rx="${e.corner + 4}"/>`));
    drawPair(svg, rings.join('') + (ends[0] && ends[1] ? arrowBetween(ends[0], ends[1], 6) : ''));
  }

  /** The first press is the start and the second the end. From the root, a red box moves the start and every other note is an end. */
  function onPress(string: number, fret: number): void {
    const spot: Spot = [string, fret];
    press(spot);
    uncover(svg.querySelector(`.nk-mark[data-at="${string}-${fret}"]`));
  }
  function press(spot: Spot): void {
    if (fromRoot) {
      if (stepOf(spot)) to = spot;
      else [from, to] = [spot, null];
    } else if (!from || to) [from, to] = [spot, null];
    else if (same(from, spot)) return clear();
    else to = spot;
    tell();
    if (to) sound();
    else hush(); // silent until both are chosen
  }
  /** On a phone the words lie over the lower end of the neck. They stay in view, and so does the note that was pressed. */
  function uncover(note: Element | null): void {
    if (!note) return;
    if (getComputedStyle(says).position !== 'sticky') {
      // on a phone on its side the name of the interval comes into view, as far as the neck can move up for it
      const name = says.querySelector('h2')?.getBoundingClientRect();
      if (isShort() && name) scrollGently(Math.max(0, Math.min(name.bottom + 8 - innerHeight, svg.getBoundingClientRect().top)));
      return;
    }
    // the words are never above their box. Where they are now can't be measured: with a new height, they stick in another place only after this
    const [lowest, highest] = [note.getBoundingClientRect().bottom + 12, says.parentElement!.getBoundingClientRect().top];
    scrollGently(Math.max(0, Math.max(lowest, highest) + says.offsetHeight - innerHeight));
  }
  const sound = () => {
    const first = begin();
    if (first && to) hear([first, to], 0.55, (s) => neck.swing(...s));
  };
  function clear(): void {
    hush();
    from = to = null;
    tell();
  }

  /* What it says below the neck */

  function badge(spot: Spot): string {
    const step = stepOf(spot);
    if (step === TRITONE) {
      const [sharp, flat] = TWELVE[TRITONE];
      return key ? `<b class="badge iv half two">${tritoneNotes(key).map((n, i) => `<span>${n}<small>${[sharp, flat][i]}</small></span>`).join('')}</b>` : `<b class="badge iv half">${sharp}/${flat}</b>`;
    }
    const degree = TWELVE[step][0];
    return `<b class="badge iv ${tintAt(degree)}">${key ? `${noteAt(key, degree)}<small>${degree}</small>` : degree}</b>`;
  }
  function tell(): void {
    // a note that was just hidden can't stay chosen
    if (!isShown(from)) from = to = null;
    if (!isShown(to)) to = null;
    joinPair();
    const held = says.querySelector<HTMLElement>(':focus-visible')?.dataset.act;
    says.innerHTML = wordsNow();
    // the button that was pressed can be gone, and then the focus goes back to the neck
    if (held) (says.querySelector<HTMLElement>(`[data-act="${held}"]`) ?? svg.querySelector<SVGElement>('[tabindex="0"]'))?.focus({ preventScroll: true });
  }
  function wordsNow(): string {
    if (!shown.size) return '<p class="hint">Nothing is shown.</p>';
    const first = begin();
    if (!first) return '<p class="hint">Press the start, then the end.</p>';
    const button = (act: string, text: string) => `<button type="button" class="btn" data-act="${act}">${text}</button>`;
    if (!to) {
      const name = fromRoot && !key ? 'the root' : measure(key, rootPitch(), first, first).say(first);
      const next = !fromRoot ? ['Now press the end.'] : [shown.size > 1 || !shown.has(0) ? 'Press any note.' : '', shown.has(0) ? 'Another red square moves the start.' : ''];
      return `<div class="ends">${badge(first)}${ARROW}<b class="badge empty"></b></div><div class="words"><h2>Start: ${name}</h2><p>${next.join(' ').trim()}</p></div>${fromRoot ? '' : `<div class="acts">${button('clear', 'Clear')}</div>`}`;
    }
    const { up, simple, as, say, name, parts } = measure(key, rootPitch(), first, to);
    const upward = distanceUp(first, to) >= 0;
    const degree = degreeAt(stepOf(to));
    const lines = up ? [`${as.get(first)} ${upward ? 'up' : 'down'} to ${as.get(to)}, ${halfSteps(up)}.`] : ['The same pitch in another place.'];
    if (fromRoot && stepOf(to) === TRITONE) {
      // in the order of the two notes: going down, the ♯4 is a diminished 5th below the root
      if (up === TRITONE) lines.push(upward ? 'An augmented 4th or a diminished 5th.' : 'A diminished 5th or an augmented 4th.');
    } else if (up) {
      if (parts) lines.push(`That is ${parts}.`);
      const like = simple && soundsLike(simple);
      if (like) lines.push(`It sounds like ${withArticle(like.name)}${up > 12 ? ' with the extra octave' : ''}.`);
      // below the root, the number in the dot and the distance to it are two different things
      if (fromRoot && !upward && up % 12) lines.push(`Counted up, ${key ? `${say(to)} is the ${ofDegree(degree).name} of ${key}` : `it is the ${ofDegree(degree).name}`}.`);
    }
    const next = key && fromRoot && up % 12 ? rootAt(to) : null;
    return `<div class="ends">${badge(first)}${ARROW}${badge(to)}</div><div class="words"><h2>${name}</h2><p>${lines.join(' ')}</p></div><div class="acts">${next ? button('root', `Make ${next} the root`) : ''}${button('again', 'Play again')}${button('clear', 'Clear')}</div>`;
  }
  /** The name for a root there: the one on the neck, if it is one of the 17 roots. A tritone has two names there, so it gets the one that is easier to read as a root. */
  function rootAt(spot: Spot): NoteName {
    const pitch = pitchClassAt(...spot);
    if (stepOf(spot) === TRITONE) return bestRoot(pitch, plainest);
    const here = noteAt(key!, degreeAt(stepOf(spot)));
    return rootNames(pitch).includes(here) ? here : bestRoot(pitch, plainest);
  }
  says.addEventListener('click', (e) => {
    const act = (e.target as Element).closest<HTMLElement>('[data-act]')?.dataset.act;
    if (act === 'again') sound();
    else if (act === 'clear') clear();
    else if (act === 'root' && to) setRoot(rootAt(to));
  });
  svg.addEventListener('focusin', (e) => uncover((e.target as Element).closest('.nk-mark:focus-visible')));
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && (from || to)) clear();
  });

  /* What is chosen */

  /** The colors and what they mean. Each is also a switch for its notes. */
  function paintStrip(): void {
    strip.innerHTML = TWELVE.map((names, step) => {
      const both = step === TRITONE;
      const { name } = ofDegree(names[0]);
      const notes = key && (both ? tritoneNotes(key) : [noteAt(key, names[0])]);
      const short = both ? 'tritone' : step ? name.replace('major', 'maj').replace('minor', 'min').replace('perfect ', '<i class="full">perfect </i>') : 'root';
      return `<button type="button" class="cell ${both ? 'half' : tintAt(names[0])}" data-step="${step}" aria-pressed="${shown.has(step)}"><small class="sr-only">${both ? 'tritone' : step ? name : 'root'}${notes ? `, ${spoken(notes.join(' or '))}` : ''}</small><b aria-hidden="true">${names.join('<i>/</i>')}</b><span aria-hidden="true">${short}</span>${notes ? `<em aria-hidden="true">${notes.join('<i>/</i>')}</em>` : ''}</button>`;
    }).join('');
  }
  function paint(): void {
    choose(keys, key ? String(pitchOf(key)) : '');
    choose(dotsAre, dots);
    $('map-string-pick').hidden = !!key;
    dotsAre.hidden = !key;
    const other = key && rootNames(pitchOf(key)).find((n) => n !== key);
    respell.classList.toggle('none', !other); // its place stays, so that nothing moves
    respell.textContent = other ? `Write it as ${other}` : '';
    paintStrip();
    for (const [i, b] of [...presets.children].entries()) b.setAttribute('aria-pressed', String(PRESETS[i][1].length === shown.size && PRESETS[i][1].every((s) => shown.has(s))));
    neck.show(content);
    tell();
    keepInAddress(() => mapHash(key, ALL.filter((i) => shown.has(i))));
  }
  function setRoot(note: NoteName | null): void {
    hush();
    // written in the other way, it is still the same root
    if (!key || !note || pitchOf(key) !== pitchOf(note)) from = to = null;
    key = note;
    kept.set('map.root', key ?? '');
    paint();
  }

  keys.addEventListener('change', () => setRoot(chosen(keys) ? bestRoot(Number(chosen(keys)), plainest) : null));
  respell.addEventListener('click', () => setRoot(rootNames(rootPitch()).find((n) => n !== key)!));
  strings.addEventListener('change', () => {
    rootString = Number(chosen(strings));
    clear();
    paint();
  });
  startAt.addEventListener('change', () => {
    fromRoot = chosen(startAt) === 'root';
    kept.set('map.start', chosen(startAt));
    clear();
    neck.show(content);
  });
  dotsAre.addEventListener('change', () => {
    dots = chosen(dotsAre) as Dots;
    kept.set('map.dots', dots);
    paint();
  });
  strip.addEventListener('click', (e) => {
    const cell = (e.target as Element).closest<HTMLElement>('[data-step]');
    if (!cell) return;
    const step = Number(cell.dataset.step);
    const hadFocus = cell === document.activeElement;
    if (!shown.delete(step)) shown.add(step);
    paint();
    if (hadFocus) strip.querySelector<HTMLElement>(`[data-step="${step}"]`)!.focus({ preventScroll: true });
  });
  presets.addEventListener('click', (e) => {
    const i = [...presets.children].indexOf((e.target as Element).closest('button')!);
    if (i < 0) return;
    shown = new Set(PRESETS[i][1]);
    paint();
  });
  addEventListener('hashchange', () => {
    const next = mapFromHash(location.hash);
    if (!next) return;
    shown = new Set(next.shown);
    setRoot(next.key);
  });
  paint();
}

export function openIntervalMap(): void {
  openGate({
    async load(account) {
      const kept = await Preferences.of(account);
      return () => start(kept);
    },
  });
}
