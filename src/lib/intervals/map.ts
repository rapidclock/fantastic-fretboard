/**
 * The Interval Map: every note of the neck in the color of its interval to a
 * root, and the interval between any two of them.
 */
import { PRESETS } from './facts';
import { hear, hush, type Spot } from './hear';
import { openGate } from '../account/gate';
import { Preferences } from '../account/preferences';
import { preload } from '../audio';
import { $, choose, chosen } from '../chord-lookup/parts';
import { distance, halfSteps, interval, noteOr, ofDegree, soundsLike, tintAt, TRITONE, TWELVE, upFrom, withArticle, type Interval } from '../harmony/intervals';
import { mapFromHash, mapHash } from '../harmony/links';
import { bestRoot, noteAt, pitchOf, rootNames, spoken, type Degree, type NoteName } from '../harmony/notes';
import { geometry, wideHalf, type Mark } from '../neck';
import { mountNeck, type NeckContent } from '../neck-view';
import { isTall } from '../screen';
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
const distanceUp = (from: Spot, to: Spot) => midiAt(...to) - midiAt(...from);

/** The two notes of a root's tritone, the ♯4 and the ♭5. One of them is missing where it would need three signs. */
const tritoneNotes = (key: NoteName): (NoteName | null)[] => TWELVE[TRITONE].map((d) => noteOr(key, d));
/** Whether all twelve can be written from this root. */
const canWrite = (root: NoteName) => TWELVE.every((names) => names.some((d) => noteOr(root, d)));

/**
 * The interval from one spot to another, whichever is lower. `as` is the name
 * that each note has in it: from B, the tritone of A is a D♯, a major 3rd. So
 * the tritone takes whichever of its two names gives the plainer interval.
 */
export function measure(key: NoteName | null, rootPitch: number, one: Spot, two: Spot) {
  const step = (s: Spot) => (midiAt(...s) - rootPitch + 120) % 12;
  const names = (s: Spot): readonly Degree[] => TWELVE[step(s)];
  const say = (s: Spot) => names(s).map((d) => (key ? noteOr(key, d) : d)).filter(Boolean).join(' or ');
  const [low, high] = distanceUp(one, two) >= 0 ? [one, two] : [two, one];
  const up = distanceUp(low, high);
  const as = new Map<Spot, string>([[one, say(one)], [two, say(two)]]);
  let simple: Interval | null = null;
  if (up % 12 === 0) simple = interval(1, 0);
  else if (!(up % 12 === TRITONE && [low, high].some((s) => step(s) === TRITONE))) {
    const ways = names(low).flatMap((a) => names(high).map((b) => ({ a, b, n: upFrom(a, b) }))).filter(({ a, b, n }) => n && (!key || (noteOr(key, a) && noteOr(key, b))));
    const best = ways.find(({ n }) => !soundsLike(n!)) ?? ways[0];
    simple = best.n;
    for (const [s, d] of [[low, best.a], [high, best.b]] as const) as.set(s, key ? noteAt(key, d) : d);
  }
  return { up, simple, as, say, ...distance(simple, Math.floor(up / 12)) };
}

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
  let fromRoot = chosen(startAt) === 'root';
  /** The two ends of the interval. With `fromRoot` the first is a root, the lowest one until another is pressed. */
  let from: Spot | null = null;
  let to: Spot | null = null;

  const rootPitch = () => (key ? pitchOf(key) : pitchClassAt(rootString, HOME));
  const stepOf = (s: Spot) => (midiAt(...s) - rootPitch() + 120) % 12;
  const isShown = (s: Spot | null) => !s || shown.has(stepOf(s));
  /** The tritone as one degree, for the few places where only one fits: the one that is easier to read. */
  const degreeAt = (step: number): Degree => {
    if (step !== TRITONE || !key) return TWELVE[step][0];
    const [sharp, flat] = tritoneNotes(key).map((n) => (n ? n.length + Number(/^(C♭|F♭|E♯|B♯)$/.test(n)) / 2 : 9));
    return TWELVE[TRITONE][flat < sharp ? 1 : 0];
  };
  function firstRoot(): Spot {
    if (!key) return [rootString, HOME];
    const roots = STRING_NAMES.flatMap((_, s) => Array.from({ length: LAST_FRET + 1 }, (_, f): Spot => [s, f])).filter((s) => !stepOf(s));
    return roots.sort((a, b) => distanceUp(b, a) || a[1] - b[1])[0];
  }
  const begin = () => from ?? (fromRoot ? firstRoot() : null);

  /* The neck */

  function markOf(string: number, fret: number): Mark {
    const step = stepOf([string, fret]);
    const degree = degreeAt(step);
    const both = step === TRITONE;
    const notes = !key ? null : both ? (tritoneNotes(key) as [string, string]) : noteAt(key, degree);
    const label = (): Mark['label'] => {
      if (!both) return !notes || dots === 'intervals' ? degree : dots === 'notes' ? (notes as string) : [notes as string, degree];
      const [sharp, flat] = TWELVE[TRITONE] as [string, string];
      return !notes || dots === 'intervals' ? [sharp, flat] : dots === 'notes' ? (notes as [string, string]) : [[notes[0], sharp], [notes[1], flat]];
    };
    return {
      string,
      fret,
      kind: 'interval',
      tint: (both ? 'half' : tintAt(degree)) + (!key && string === rootString && fret === HOME ? ' is-chosen' : ''),
      label: label(),
      spoken: [notes && spoken(both ? (notes as string[]).join(' or ') : (notes as string)), both ? 'tritone' : step ? ofDegree(degree).name : 'root', placeOf(string, fret)].filter(Boolean).join(', '),
    };
  }
  function placeOf(string: number, fret: number): string {
    if (key) return placeName(string, fret);
    const away = fret - HOME;
    return `${STRING_NAMES[string]} string, ${away ? `${Math.abs(away)} ${Math.abs(away) > 1 ? 'frets' : 'fret'} ${away < 0 ? 'lower' : 'higher'}` : 'at the root'}`;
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
    for (let s = 5; s >= 0; s--) for (let f = first; f <= last; f++) if (shown.has(stepOf([s, f]))) marks.push(markOf(s, f));
    if (key) return { marks, press: 'marks', lastFret: last, across, taper: isTall() ? 12 : taperFor(svg.getBoundingClientRect().width || 1200, across) };
    return { marks, press: 'marks', firstFret: first, lastFret: last, across, taper: EVEN, inlays: false, columns: [HOME], captions: { [HOME]: 'Root' } };
  }
  const neck = mountNeck(svg, content, { onPress, onReach: preload, onDraw: joinPair, tallLength: () => (key ? 800 : 780) });

  /** Rings around the two ends, and an arrow from one to the other. */
  function joinPair(): void {
    svg.querySelector('.pair')?.remove();
    const outline = (spot: Spot | null) => {
      const dot = spot && svg.querySelector<SVGGraphicsElement>(`.nk-mark[data-s="${spot[0]}"][data-f="${spot[1]}"] .nk-dot`);
      if (!dot) return null;
      const b = dot.getBBox();
      const round = dot.tagName === 'circle';
      return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width / 2, h: b.height / 2, round, corner: b.width > b.height * 1.1 ? b.height / 2 : b.height * 0.17 };
    };
    type End = NonNullable<ReturnType<typeof outline>>;
    const [a, b] = [outline(begin()), outline(to)];
    let h = '';
    for (const e of [a, b]) if (e) h += e.round ? `<circle cx="${e.x}" cy="${e.y}" r="${e.w + 4}"/>` : `<rect x="${e.x - e.w - 4}" y="${e.y - e.h - 4}" width="${e.w * 2 + 8}" height="${e.h * 2 + 8}" rx="${e.corner + 4}"/>`;
    if (a && b) {
      const long = Math.hypot(b.x - a.x, b.y - a.y);
      const [ux, uy] = [(b.x - a.x) / long, (b.y - a.y) / long];
      // how far the ring of each end reaches along the arrow: a box more at its corners
      const edge = (e: End) => (e.round ? e.w + 6 : Math.min((e.w + 6) / Math.abs(ux || 1e-9), (e.h + 6) / Math.abs(uy || 1e-9), (e.w + 6) * (e.w > e.h * 1.1 ? 1 : 1.25)));
      const [first, last] = [edge(a), long - edge(b) - 1];
      const at = (along: number, side = 0) => `${a.x + ux * along - uy * side} ${a.y + uy * along + ux * side}`;
      if (last - first > 14) h += `<path d="M${at(first)}L${at(last - 11)}"/><path class="tip" d="M${at(last)}L${at(last - 15, 9)}L${at(last - 15, -9)}z"/>`;
    }
    if (!h) return;
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.setAttribute('class', 'pair');
    g.innerHTML = h;
    svg.querySelector('.nk-marks')!.before(g);
  }

  /** The first press is the start and the second the end. From the root, a red box moves the start and every other note is an end. */
  function onPress(string: number, fret: number): void {
    const spot: Spot = [string, fret];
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
    if (!isShown(from) || !isShown(to)) from = to = null;
    joinPair();
    const first = begin();
    if (!first) {
      says.innerHTML = '<p class="hint">Press the start, then the end.</p>';
      return;
    }
    const button = (act: string, text: string) => `<button type="button" class="btn" data-act="${act}">${text}</button>`;
    if (!to) {
      const name = fromRoot && !key ? 'the root' : measure(key, rootPitch(), first, first).say(first);
      says.innerHTML = `<div class="ends">${badge(first)}${ARROW}<b class="badge empty"></b></div><div class="words"><h2>Start: ${name}</h2><p>${fromRoot ? 'Press any note. Another red square moves the start.' : 'Now press the end.'}</p></div>${fromRoot ? '' : `<div class="acts">${button('clear', 'Clear')}</div>`}`;
      return;
    }
    const { up, simple, as, say, name, parts } = measure(key, rootPitch(), first, to);
    const upward = distanceUp(first, to) >= 0;
    const degree = degreeAt(stepOf(to));
    const lines = up ? [`${as.get(first)} ${upward ? 'up' : 'down'} to ${as.get(to)}, ${halfSteps(up)}.`] : ['The same pitch in another place.'];
    if (fromRoot && stepOf(to) === TRITONE) {
      if (up === TRITONE) lines.push('An augmented 4th or a diminished 5th.');
    } else if (up) {
      if (parts) lines.push(`That is ${parts}.`);
      const like = simple && soundsLike(simple);
      if (like) lines.push(`It sounds like ${withArticle(like.name)}${up > 12 ? ' with the extra octave' : ''}.`);
      // below the root, the number in the dot and the distance to it are two different things
      if (fromRoot && !upward && up % 12) lines.push(`Counted up, ${key ? `${say(to)} is the ${ofDegree(degree).name} of ${key}` : `it is the ${ofDegree(degree).name}`}.`);
    }
    const next = key && fromRoot && up % 12 ? bestRoot(pitchClassAt(...to), plainest) : null;
    says.innerHTML = `<div class="ends">${badge(first)}${ARROW}${badge(to)}</div><div class="words"><h2>${name}</h2><p>${lines.join(' ')}</p></div><div class="acts">${next ? button('root', `Make ${next} the root`) : ''}${button('again', 'Play again')}${button('clear', 'Clear')}</div>`;
  }
  says.addEventListener('click', (e) => {
    const act = (e.target as Element).closest<HTMLElement>('[data-act]')?.dataset.act;
    if (act === 'again') sound();
    else if (act === 'clear') clear();
    else if (act === 'root' && to) setRoot(bestRoot(pitchClassAt(...to), plainest));
  });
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
      const short = both ? 'tritone' : step ? name.replace('major', 'maj').replace('minor', 'min') : 'root';
      return `<button type="button" class="cell ${both ? 'half' : tintAt(names[0])}" data-step="${step}" aria-pressed="${shown.has(step)}" aria-label="${both ? 'tritone' : step ? name : 'root'}${notes ? `, ${spoken(notes.join(' or '))}` : ''}"><b>${names.join('<i>/</i>')}</b><span>${short}</span>${notes ? `<em>${notes.join('<i>/</i>')}</em>` : ''}</button>`;
    }).join('');
  }
  function paint(): void {
    choose(keys, key ? String(pitchOf(key)) : '');
    choose(dotsAre, dots);
    $('map-string-pick').hidden = !!key;
    dotsAre.hidden = !key;
    const other = key && rootNames(pitchOf(key)).find((n) => n !== key && canWrite(n));
    respell.hidden = !other;
    if (other) respell.textContent = `Write it as ${other}`;
    paintStrip();
    for (const [i, b] of [...presets.children].entries()) b.setAttribute('aria-pressed', String(PRESETS[i][1].length === shown.size && PRESETS[i][1].every((s) => shown.has(s))));
    neck.show(content);
    tell();
    history.replaceState(history.state, '', mapHash(key, ALL.filter((i) => shown.has(i))));
  }
  function setRoot(note: NoteName | null): void {
    hush();
    key = note;
    from = to = null;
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
    clear();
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
    if (!shown.delete(step)) shown.add(step);
    paint();
    strip.querySelector<HTMLElement>(`[data-step="${step}"]`)!.focus({ preventScroll: true });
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
