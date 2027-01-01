/**
 * A scale or an arpeggio on the neck, for Scales and Arpeggios. Without a key
 * it is a pattern around a root in the middle. In a key it is wherever that
 * pattern falls on a real neck.
 */
import { $, choose, chosen } from '../chord-lookup/parts';
import type { Preferences } from '../account/preferences';
import { play, preload, silence, wakeAudio } from '../audio';
import { noteAt, pitchOf, semitonesOf, spoken, type Degree, type NoteName } from '../harmony/notes';
import { patternOf, REACH, ROOT_STRINGS, routeOf, SIDES, spotsAround, type RootString, type Side } from '../harmony/patterns';
import { drop, playNotes, type Spot } from '../intervals/hear';
import { drawNeck, type Mark, type MarkKind } from '../neck';
import { mountNeck, type NeckContent } from '../neck-view';
import { isTall, scrollGently } from '../screen';
import { pitchClassAt, placeName, STRING_NAMES } from '../theory';
import type { mountSteps, Steps } from './steps';

export interface Subject {
  formula: readonly Degree[];
  /** Null for the pattern alone. */
  key: NoteName | null;
  /** The note that makes a pentatonic a blues scale. */
  blue?: Degree;
}
export interface PatternView {
  show(subject: Subject): void;
  /** Stops playing, when something else is about to sound. */
  stop(): void;
}
interface Settings {
  kept: Preferences;
  /** An arpeggio leaves out what sounds lower than the root, and plays up to the highest note of the shape. */
  arpeggio?: boolean;
  /** Seconds from one note to the next when it plays fast. */
  fast: number;
  /** Puts brackets from note to note below the formula, on a page that has room for them. */
  steps?: typeof mountSteps;
}

type Shown = Side | 'both';
type Labels = 'degrees' | 'notes';
type Speed = 'slow' | 'fast';

/** Seconds from one note to the next when it plays slowly: 50 beats a minute, a note on each. */
const SLOW = 60 / 50;
/** Milliseconds between the two notes of a step. */
const STEP = 550;
/** Room between a note that plays and the edge of the screen. */
const AIR = 14;

/** A pattern without a key is drawn, and heard, as if its root were at this fret. It shows an octave of neck: six frets to each side. */
const HOME = 8;
const AROUND = 6;
const LAST = 15;
/** Every fret as wide as the next, because the pattern can start at any of them. */
const EVEN = 1e6;

/** The frets on this neck where a root is on a string. */
const rootFrets = (key: NoteName, root: RootString): number[] => {
  const first = (pitchOf(key) - pitchClassAt(root, 0) + 12) % 12;
  return first + 12 <= LAST ? [first, first + 12] : [first];
};
/** "2 frets below the root" on the neck, where below means toward the nut. */
const distance = (away: number): string => (away ? `${Math.abs(away)} ${Math.abs(away) > 1 ? 'frets' : 'fret'} ${away < 0 ? 'lower' : 'higher'}` : "on the root's fret");

/**
 * The formula laid out as twelve frets of one string, from the root up. What
 * the scale changes stands out, and the notes of the major scale that it
 * doesn't use are hinted at, so that a ♭3 is seen to be one fret below the 3.
 * `octave` adds the root again at the end, for the step that leads to it.
 */
export function formulaStrip({ formula, key, blue }: Subject, octave = false): string {
  const major = ['1', '2', '3', '4', '5', '6', '7'];
  const cells = Array.from({ length: 12 }, (_, i) => {
    const degree = formula.find((d) => semitonesOf(d) === i);
    if (degree) {
      const kind = degree === '1' ? 'root' : degree === blue ? 'blue' : major.includes(degree) ? 'same' : 'changed';
      return `<span class="fs-on fs-${kind}${degree.length > 2 ? ' fs-long' : ''}"><b>${degree}</b>${key ? `<i>${noteAt(key, degree)}</i>` : ''}</span>`;
    }
    const left = major.find((d) => semitonesOf(d) === i);
    return left ? `<span class="fs-left"><b>${left}</b></span>` : '<span></span>';
  });
  if (octave) cells.push(`<span class="fs-on fs-again"><b>1</b>${key ? `<i>${key}</i>` : ''}</span>`);
  const words = formula.map((d) => (key ? `${spoken(d)} is ${spoken(noteAt(key, d))}` : spoken(d))).join(', ');
  return `<p class="sr-only">Formula: ${words}</p><div class="strip${octave ? ' octave' : ''}" aria-hidden="true">${cells.join('')}</div>`;
}

/** On a small screen a list folds away once something in it is pressed. Arrow keys also change the choice, but aren't a press. */
export function foldAfterPress(picks: HTMLElement, fold: HTMLDetailsElement): void {
  const summary = fold.querySelector('summary')!;
  picks.addEventListener('click', (e) => {
    if (!(e.target as Element).matches('input') || !(e as MouseEvent).detail || !summary.offsetParent) return;
    fold.open = false;
    summary.focus({ preventScroll: true }); // what had the focus is hidden now
  });
}

export function mountPatternView({ kept, arpeggio = false, fast, steps: withSteps }: Settings): PatternView {
  let subject: Subject = { formula: ['1'], key: null };
  let labels = kept.get<Labels>('patterns.labels', 'notes', ['degrees', 'notes']);
  let speed = kept.get<Speed>('patterns.speed', 'slow', ['slow', 'fast']);
  /** What sounds, or sounded last. */
  let on: readonly Spot[] = [];
  /** While it plays: when the last note sounded, unless one is still waiting for its sound, and the timer of the next. */
  let playing: { since?: number; next?: ReturnType<typeof setTimeout> } | undefined;
  /** The notes that are still to come. */
  let left: Spot[] = [];
  /** Keeps a phone's screen on while it plays, where the browser can. A slow scale takes longer than a phone waits. */
  let lit: Promise<WakeLockSentinel | void> | undefined;
  /** Nobody has scrolled the page since it began to play. */
  let follows = false;
  /** Until when a scrolling page is its own doing. */
  let moving = 0;
  let steps: Steps | undefined;

  const svg = $<SVGSVGElement>('pattern-neck');
  const button = $<HTMLButtonElement>('pattern-play');
  const cards = $('pattern-roots');
  // a browser may bring back what was chosen before the page was loaded again
  let root = Number(chosen(cards)) as RootString;
  let side = chosen($('pattern-sides')) as Shown;

  const says = (text: 'Play' | 'Stop') => {
    $('pattern-play-says').textContent = text;
    button.classList.toggle('is-playing', text === 'Stop');
  };
  const markAt = ([string, fret]: Spot) => svg.querySelector(`.nk-mark[data-s="${string}"][data-f="${fret}"]`);
  const light = () => {
    for (const mark of svg.querySelectorAll('.is-on')) mark.classList.remove('is-on');
    for (const spot of on) markAt(spot)?.classList.add('is-on');
  };
  /** A phone's neck reaches below the screen. Brings the first of some notes into view, with as many of the next ones as fit. */
  function reveal(notes: readonly Spot[]) {
    let [top, bottom] = [Infinity, -Infinity];
    for (const note of notes) {
      const box = markAt(note)?.getBoundingClientRect();
      if (!box) continue;
      const [up, down] = [Math.min(top, box.top - AIR), Math.max(bottom, box.bottom + AIR)];
      if (down - up > innerHeight) break;
      [top, bottom] = [up, down];
    }
    const by = Number.isFinite(top) ? Math.max(0, bottom - innerHeight) + Math.min(0, top) : 0;
    if (!by) return;
    moving = performance.now() + 1000;
    scrollGently(by);
  }
  function sound(string: number, fret: number) {
    silence(); // one note at a time, as in a solo
    const heard = play(string, fret);
    on = [[string, fret]];
    light();
    neck.swing(string, fret);
    return heard;
  }
  const neck = mountNeck(svg, { marks: [] }, {
    onPress(string, fret) {
      stop();
      wakeAudio();
      void sound(string, fret);
    },
    onReach: preload,
    onDraw() {
      light();
      steps?.mark();
    },
    tallLength: () => (subject.key ? 760 : 620),
  });

  const sides = (): readonly Side[] => (side === 'both' ? SIDES : [side]);
  const kindOf = (degree: Degree, inPattern: boolean): MarkKind => (degree === '1' ? (inPattern ? 'root' : 'ghost-root') : degree === subject.blue ? (inPattern ? 'blue' : 'ghost-blue') : inPattern ? 'tone' : 'ghost');
  const label = (degree: Degree) => (subject.key && labels === 'notes' ? noteAt(subject.key, degree) : degree);

  /** Where the roots of the pattern are, and every note between two frets, in or out of the pattern. */
  function marks(on: RootString, homes: readonly number[], first: number, last: number, say?: (string: number, fret: number) => string): Mark[] {
    const inPattern = new Set(homes.flatMap((home) => sides().flatMap((s) => patternOf(subject.formula, on, s, arpeggio).map((spot) => `${spot.string}-${home + spot.away}`))));
    return spotsAround(subject.formula, on, first - homes[0], last - homes[0])
      .map(({ string, away, degree }): Mark => {
        const fret = homes[0] + away;
        const note = subject.key ? noteAt(subject.key, degree) : null;
        const inside = inPattern.has(`${string}-${fret}`);
        return { string, fret, kind: kindOf(degree, inside), label: label(degree), spoken: [note && spoken(note), spoken(degree), say?.(string, fret), !inside && 'outside the pattern'].filter(Boolean).join(', ') };
      })
      .sort((a, b) => b.string - a.string || a.fret - b.fret);
  }

  function content(): NeckContent {
    if (!subject.key) {
      const [first, last] = [HOME - AROUND, HOME + AROUND];
      return { marks: marks(root, [HOME], first, last, (s, f) => `${STRING_NAMES[s]} string, ${distance(f - HOME)}`), press: 'marks', firstFret: first, lastFret: last, taper: EVEN, inlays: false, columns: [HOME], captions: { [HOME]: 'Root' } };
    }
    const homes = rootFrets(subject.key, root);
    return { marks: marks(root, homes, 0, LAST, placeName), press: 'marks', lastFret: LAST, columns: homes };
  }

  /** Where the root of each string is, and its pattern on a small neck if the page has those. */
  function paintCards() {
    const tall = isTall();
    for (const string of ROOT_STRINGS) {
      const at = subject.key ? rootFrets(subject.key, string) : [];
      cards.querySelector(`[data-at="${string}"]`)!.textContent = at.length ? `${at.length > 1 ? 'frets' : 'fret'} ${at.join(' and ')}` : '';
      const small = cards.querySelector<SVGSVGElement>(`#root-${string}`);
      const width = small && Math.round(small.getBoundingClientRect().width);
      if (!width) continue; // hidden: it is drawn again once it shows
      const size = tall ? { tall, width, across: width, length: 236 } : { width, across: 146 };
      const { inner, height } = drawNeck({ id: small.id, ...size, marks: marks(string, [HOME], HOME - REACH, HOME + REACH), firstFret: HOME - REACH, lastFret: HOME + REACH, taper: EVEN, inlays: false, numbers: false, columns: [HOME] });
      small.setAttribute('viewBox', `0 0 ${width} ${height}`);
      small.style.height = `${height}px`;
      small.innerHTML = inner;
    }
  }

  function stop() {
    drop(); // the second note of a step may still be to come
    if (playing === undefined) return;
    clearTimeout(playing.next);
    playing = undefined;
    void lit?.then((lock) => lock?.release()).catch(() => {});
    lit = undefined;
    says('Play');
    on = [];
    light();
  }
  /** The notes that Play goes through. */
  function route(): Spot[] {
    const homes = subject.key ? rootFrets(subject.key, root) : [HOME];
    // the lower side of a root near the nut is cut off there, but whole twelve frets up
    const cut = homes[0] < REACH;
    return routeOf(subject.formula, root, side === 'both' && cut ? 'higher' : side, arpeggio).map((n) => [n.spot.string, (n.side === 'lower' && cut ? homes[1] : homes[0]) + n.spot.away]);
  }
  function start() {
    stop();
    wakeAudio();
    left = route();
    for (const spot of left) preload(...spot);
    says('Stop');
    lit = navigator.wakeLock?.request('screen').catch(() => {}); // it plays without
    playing = {};
    follows = true;
    reveal(left);
    void next();
  }
  async function next() {
    const mine = playing;
    const note = left.shift();
    if (!mine || !note) return stop();
    mine.since = undefined;
    const box = markAt(note)?.getBoundingClientRect();
    if (follows && box && (box.top < 0 || box.bottom > innerHeight)) reveal([note, ...left]);
    await sound(...note); // the first may have to wait for its sound, and the next one would cut it off
    if (playing !== mine) return;
    mine.since = performance.now();
    wait();
  }
  /** Sets the time of the next note, also when the speed changes in the middle of one. The last note rings a little longer. */
  function wait() {
    if (playing?.since === undefined) return;
    const pace = speed === 'slow' ? SLOW : fast;
    clearTimeout(playing.next);
    playing.next = setTimeout(next, playing.since + (left.length ? pace : Math.max(pace, fast * 3)) * 1000 - performance.now());
  }
  button.addEventListener('click', () => {
    if (playing === undefined) return start();
    stop();
    silence();
  });
  document.addEventListener('visibilitychange', () => document.hidden && stop());
  // someone who moves the page, or goes to another part of it by keyboard, is left alone there
  for (const type of ['wheel', 'touchmove']) addEventListener(type, () => (follows = false), { passive: true });
  addEventListener('keydown', (e) => /^(Page(Up|Down)|Home|End)$/.test(e.key) && (follows = false));
  addEventListener('scroll', () => performance.now() > moving && (follows = false), { passive: true });
  document.addEventListener('focusin', (e) => e.target !== button && (e.target as Element).matches(':focus-visible') && (follows = false));

  /** Both notes of a step, where Play has them on its way up from the lowest root. */
  const spotsOf = (step: number): Spot[] => route().slice(step, step + 2);
  steps = withSteps?.($('pattern-steps'), {
    above: $('pattern-formula'),
    neck: svg,
    spotsOf,
    onPoint() {
      if (playing !== undefined) return;
      on = []; // a note that was pressed before would look like one of the two
      light();
    },
    onPress(step) {
      stop();
      const spots = spotsOf(step);
      /** Leaves the neck alone once another step is pointed at. */
      const ring = (now: readonly Spot[]) => {
        if (![step, null].includes(steps!.at())) return;
        on = now;
        light();
      };
      void playNotes(spots.map((spot, i) => ({ spot, at: i * STEP })), (i) => {
        ring(spots.slice(0, i + 1));
        neck.swing(...spots[i]);
      }, () => ring([]), true); // one after the other, like Play
    },
  });

  function paint() {
    if (playing !== undefined) silence();
    stop();
    on = [];
    $('pattern-formula').innerHTML = formulaStrip(subject, !!steps);
    steps?.show(subject);
    $('pattern-labels').hidden = !subject.key;
    neck.show(content());
    paintCards();
  }

  cards.addEventListener('change', () => {
    root = Number(chosen(cards)) as RootString;
    paint();
  });
  $('pattern-sides').addEventListener('change', () => {
    side = chosen($('pattern-sides')) as Shown;
    paint();
  });
  choose($('pattern-speed'), speed);
  $('pattern-speed').addEventListener('change', () => {
    speed = chosen($('pattern-speed')) as Speed;
    kept.set('patterns.speed', speed);
    wait();
  });
  choose($('pattern-labels'), labels);
  $('pattern-labels').addEventListener('change', () => {
    labels = chosen($('pattern-labels')) as Labels;
    kept.set('patterns.labels', labels);
    neck.show(content()); // it plays on
    paintCards();
  });
  let width = 0;
  new ResizeObserver(() => {
    if (cards.offsetWidth === width) return;
    width = cards.offsetWidth;
    paintCards();
  }).observe(cards);

  return {
    show(next) {
      subject = next;
      paint();
    },
    stop,
  };
}
