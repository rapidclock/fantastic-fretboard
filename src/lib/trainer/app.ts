/**
 * The trainer's page: questions, answers, the progress map and settings. It
 * shows the notes or the intervals. What is different about them is in their
 * courses, and each has an engine with a memory of its own.
 */
import { downloadBackup } from './backup';
import { listOf, type Board, type Choice, type Course, type Headline, type Known, type MapItem, type Place, type Question, type Said, type Side } from './course';
import { Engine, PLAY_GOAL_MS, realWorld, type Kind, type Run, type Saved, type Settings, type SpotId } from './engine';
import { intervals } from './intervals';
import { mapOfNotes, notes } from './notes';
import { listen, type Heard, type Listener } from './pitch';
import { drawPlank, marksOn, PLANKS } from './planks';
import { capital } from './shapes';
import { inWords, isSame, load, mergeBackup, mergeDevices, parseState, placesOf, rememberMicrophone, save, wantsMicrophone } from './storage';
import type { SyncResult } from './sync';
import { isSounding, play, preload, silence, wakeAudio, whenAudible, type Voice } from '../audio';
import { voiceFor, type Spot } from '../intervals/hear';
import { drawNeck, geometry, type NeckOptions } from '../neck';
import { arrowBetween, drawPair, outlineOf } from '../neck-pair';
import { swing } from '../pluck-motion';
import { isShort, isTall } from '../screen';
import { midiAt } from '../theory';

type View = 'start' | 'intro' | 'question' | 'right' | 'miss' | 'self' | 'end' | 'done';
/** Learn leads through what is new and what comes back today. Practice asks what they have learned, or what they pick from it. */
type Way = 'learn' | 'practice';

const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** "Jan 30", for a day written as 2027-01-30. */
const dayName = (day: string) => new Date(`${day}T12:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
/** What the map says about one that was met, missed and so on. */
const STATES = { unmet: 'not met yet', met: 'coming back', locked: 'locked in' } as const;

/** Room that the boxes at the ends of the strings need in front of the open ones, in pixels. */
const BOXES = 40;
const BY_HAND = 'Say it, play it, then check.';
const TURNING_ON = 'Turning the microphone on.';
const COURSES: Record<Side, Course> = { notes, intervals };
/** How long after its root an interval's note sounds, in milliseconds. */
const GAP = 360;
/** How long something new stays in one place before it moves on to the next. */
const STAY = 2300;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export interface TrainerOptions {
  state: Saved;
  /** Name of this account's copy in the browser. */
  place: string;
  /** Something changed, to be saved to the account soon. */
  onChange(): void;
  /** A round ended or something big changed: a good moment to save at once. */
  onPause(): void;
}
export interface Trainer {
  state(): Saved;
  /** Takes over progress from another device. */
  adopt(state: Saved): void;
  /** Shows how saving to the account went. */
  report(result: SyncResult): void;
  say(note: string): void;
}

export function startTrainer({ state, place, onChange, onPause }: TrainerOptions): Trainer {
  let all = state;
  const engines: Record<Side, Engine> = { notes: new Engine(all), intervals: new Engine(all.iv, realWorld, intervals) };
  /** What is practiced. It always opens with the notes. */
  let side: Side = 'notes';
  let engine = engines[side];
  let course = COURSES[side];
  /** It always opens with Learn. */
  let way: Way = 'learn';
  /** What they picked for Practice, for each side. Without an entry it is all they have learned, with what they still learn. */
  let picked: Partial<Record<Side, readonly SpotId[]>> = {};
  /** How many questions a round of Practice has, 0 for no limit. */
  let amount = 10;
  let view: View = 'start';
  let current: SpotId | null = null;
  let kind: Kind = 'name';
  /** Where the current one is asked for, or shown. */
  let where: Place = [];
  let askedAt = 0;
  /** False when the page was hidden during a question, so its time means nothing. */
  let timed = true;
  let selfTime: number | null = null;
  let slips = 0;
  let paused = false;
  let advance: ReturnType<typeof setTimeout> | undefined;
  /** The next place of something new. */
  let touring: ReturnType<typeof setTimeout> | undefined;
  /** The note that follows its root. */
  let second: ReturnType<typeof setTimeout> | undefined;
  /** Counts presses, so that a pair that had to wait for its recordings stays silent after a newer one. */
  let plucks = 0;
  let ear: Listener | null = null;
  /** Counts requests for the microphone, so that one answered too late is turned off again. */
  let earRequest = 0;
  let asking = false;
  /** Times in a row that the microphone couldn't be turned on. */
  let failures = 0;
  /** They turned the microphone on, so it comes back by itself with every question that needs it. */
  let earWanted = false;
  /** Set while the microphone is off for a note that the page plays in the middle of a question. */
  let pause: ReturnType<typeof setTimeout> | undefined;
  let board: Board = {};

  const asked = (): Question => ({ id: current!, kind, place: where });
  /** What is set for this side, with the sound and the hand that both share. */
  const settings = (): Settings => ({ ...all.set, ...engine.state.set });
  let online: SyncResult = 'saved';
  /** False when the browser refuses to keep a copy, as in some private windows. */
  let kept = true;
  const say = (note: string) => {
    // read aloud when it changes, so leave it alone when it doesn't
    if ($('save-note').textContent !== note) $('save-note').textContent = note;
  };
  const sayHowSaved = () =>
    say(
      online === 'saved'
        ? 'Your progress is saved to your account as you practice, so it is there on any device you log in on.'
        : `${online === 'refused' ? "This account can’t save online anymore." : "Your account can’t be reached right now."} ${
            !kept ? 'This browser is not keeping your progress either, so save a backup file before you close it.'
            : online === 'refused' ? 'Your progress is still in this browser. Save a backup file to keep it.'
            : 'Your progress is kept in this browser, and goes to your account once the connection is back.'
          }`,
    );
  const keepHere = () => {
    kept = save(place, all);
    sayHowSaved();
  };
  const keep = () => {
    keepHere();
    onChange();
  };

  /* ---------- drawing ---------- */
  const tool = $('tool');
  const practice = $('practice');
  const boardSvg = $<SVGSVGElement>('board');
  const mapSvg = $<SVGSVGElement>('map');
  const soFar = $('so-far');
  let room = 0;
  /** True once the learner has started, until they stop: phones then hide the site header to make room. */
  let started = false;
  /** False until the page has shown where they are. */
  let isOpen = false;
  /** True while the page is scrolled past the site header, because the very first one has no room below it. */
  let isPast = false;

  function sizeFor(svg: SVGSVGElement): Partial<NeckOptions> {
    const width = Math.round(svg.getBoundingClientRect().width) || 1100;
    const forBoard = svg === boardSvg;
    // on its side, a phone gets a neck that is hard to read only where everything then fits
    if (!isTall()) return { width, across: forBoard && isShort() ? (room - 28 < 104 ? 120 : room - 28) : undefined };
    const length = forBoard ? Math.max(board.press === 'frets' ? 300 : 200, Math.min(600, room)) : 560 + (isPicking() ? BOXES : 0);
    // on a short screen, even the frets out so that the last ones can still be tapped
    const taper = [12, 18, 30, 60].find((t) => {
      const widths = Array.from({ length: 13 }, (_, i) => 2 ** (-i / t));
      return (widths[12] / widths.reduce((a, b) => a + b, 0)) * length >= (forBoard ? 30 : 25);
    });
    return { width, tall: true, length, taper: taper ?? 1000 };
  }
  /** What each neck was drawn with, for the strings to swing. */
  const drawn = new Map<SVGSVGElement, NeckOptions>();
  function draw(svg: SVGSVGElement, { pair, ...o }: Board & Pick<NeckOptions, 'lead'>): void {
    const options: NeckOptions = { id: svg.id, width: 1100, lefty: settings().hand === 'l', ...sizeFor(svg), ...o };
    const { inner, width, height } = drawNeck(options);
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.style.height = `${height}px`;
    noteFocus();
    svg.innerHTML = inner;
    drawn.set(svg, options);
    const [from, to] = pair?.map((spot) => outlineOf(svg, spot)) ?? [];
    if (from && to) drawPair(svg, arrowBetween(from, to, 6));
  }
  const planks = PLANKS.map((_, i) => $<SVGSVGElement>(`plank-${i}`));
  /** Between two rounds of Practice, the map is there to pick from. */
  const isPicking = () => way === 'practice' && practice.classList.contains('resting');
  /** What Practice asks. */
  const picks = (): readonly SpotId[] => (picked[side] ?? engine.met()).filter((id) => engine.state.it[id]);
  const boxes = [...soFar.querySelectorAll<HTMLInputElement>('[data-group]')];
  /** The boxes that take a whole string, or all of a kind: what was learned of it, and what is picked of that. */
  function showBoxes() {
    const own = new Set(picks());
    for (const box of boxes) {
      const learned = (course.groups[box.dataset.group!] ?? []).filter((id) => engine.state.it[id]);
      const on = learned.filter((id) => own.has(id)).length;
      box.disabled = !isPicking() || !learned.length;
      box.checked = !!on && on === learned.length;
      box.indeterminate = !!on && on < learned.length;
    }
  }
  /** Puts the boxes for the strings at their ends, in front of the open strings. */
  function placeBoxes() {
    const g = geometry(drawn.get(mapSvg)!);
    const room = g.cellCenter(0) - g.radius;
    const gap = Math.abs(g.strings[1] - g.strings[0]);
    for (const box of boxes) {
      const string = /^string-(\d)$/.exec(box.dataset.group!)?.[1];
      if (!string) continue;
      const [x, y] = g.toPoint(room / 2, g.strings[Number(string)]);
      const [width, height] = isTall() ? [gap, room] : [room, gap];
      Object.assign(box.parentElement!.style, { left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px` });
    }
  }
  function showMap() {
    const picking = isPicking();
    const own = new Set(picks());
    const known: Known = !picking
      ? (id) => ({ kind: engine.stateOf(id), how: STATES[engine.stateOf(id)] })
      : (id) => (own.has(id) ? { kind: 'hit', how: 'picked' } : engine.state.it[id] ? { kind: 'free', how: 'left out' } : { kind: 'later', how: 'not learned yet' });
    if (side === 'notes') {
      const marks = mapOfNotes(known);
      draw(mapSvg, { marks, press: 'spots' });
      if (!picking) return;
      // on a small neck there is no room for the boxes yet
      const g = geometry(drawn.get(mapSvg)!);
      if (g.cellCenter(0) - g.radius < BOXES) draw(mapSvg, { marks, press: 'spots', lead: BOXES });
      return placeBoxes();
    }
    const tall = isTall();
    const lefty = settings().hand === 'l';
    const { paddingLeft, paddingRight, columnGap } = getComputedStyle($('planks'));
    const room = $('planks').clientWidth - [paddingLeft, paddingRight, columnGap].reduce((sum, px) => sum + (parseFloat(px) || 0), 0);
    for (const [i, plank] of PLANKS.entries()) {
      const worded = tall && i % 2 === (lefty ? 1 : 0);
      planks[i].parentElement!.classList.toggle('worded', worded);
      drawn.set(planks[i], drawPlank(planks[i], plank, marksOn(plank, known, picking), { room, tall, lefty, worded }));
    }
  }
  const show = (o: Board) => {
    board = o;
    draw(boardSvg, o);
  };
  /** On a phone, give the neck whatever height the question and answers leave. */
  function fit() {
    fitAsk();
    if (practice.classList.contains('resting')) return;
    const small = isTall() || isShort();
    const { top } = practice.getBoundingClientRect();
    const above = isPast || Math.abs(top) < 1 ? 0 : top + scrollY; // the site's own header, unless it has been scrolled away
    const around = practice.offsetHeight - boardSvg.getBoundingClientRect().height + above;
    const next = small ? innerHeight - around - 4 : 0;
    if (Math.abs(next - room) > 2) {
      room = next;
      show(board);
    }
  }
  /** Between rounds the map below is the neck to look at, so the practice neck is put away. The kinds of question stand beside Start then, and at the top during a round. */
  function rest(on: boolean) {
    noteFocus();
    practice.classList.toggle('resting', on);
    const before = $(on ? 'actions' : 'trainer-title');
    if (before.nextElementSibling !== $('modes')) before.after($('modes'));
    if (isPicking() || soFar.classList.contains('picking')) showSoFar();
    if (on) onPause();
  }
  /** What is below: how well everything is known, or what to practice. */
  function showSoFar() {
    const picking = isPicking();
    soFar.classList.toggle('picking', picking);
    soFar.hidden = picking && !engine.met().length;
    if (picking) {
      const words = pickWords.slice(0, engine.unmetCount() ? undefined : -1);
      const line = $('pick-say');
      // read aloud when it changes, so leave it alone when it doesn't
      if (line.firstChild !== words[0] || line.childNodes.length !== words.length) line.replaceChildren(...words);
    }
    showBoxes();
    showMap();
  }

  /* ---------- words ---------- */
  const ask = (t: string) => {
    $('ask').className = '';
    $('ask').textContent = t;
    fitAsk();
  };
  /** "Play F on the A string". Notes and strings share their letters, so each has a look of its own. */
  const askAbout = ({ text, what, look = 'the-note', before, strings }: Headline) => {
    const part = (className: string, textContent?: string) => (textContent ? [' ', Object.assign(document.createElement('span'), { className, textContent })] : []);
    $('ask').className = 'about';
    $('ask').replaceChildren(text, ...part(look, what), before ? ` ${before}` : '', ...part('the-string', strings));
    fitAsk();
  };
  /** Keeps the question on one line: a glance has to be enough. */
  function fitAsk() {
    const line = $('ask');
    line.style.removeProperty('--fit');
    if (!line.classList.contains('about')) return;
    // more than once where needed: some systems round every letter to whole pixels, so smaller ones don't shrink evenly
    for (let fit = 1, again = 3; again && fit > 0.6 && line.scrollWidth > line.clientWidth; again--) {
      fit = Math.max(0.6, ((fit * line.clientWidth) / line.scrollWidth) * 0.99);
      line.style.setProperty('--fit', String(fit));
    }
  }
  const sub = (t: string, aside = '') => {
    $('sub').textContent = t;
    if (aside) $('sub').append(Object.assign(document.createElement('span'), { className: 'sr-only', textContent: ` ${aside}` }));
  };
  /** Each idea gets a line of its own. Where that is too long, it breaks between sentences first, and never inside "C♯ / D♭". */
  const tip = (...ideas: string[]) => {
    const span = (...inside: (string | Node)[]) => {
      const el = document.createElement('span');
      el.append(...inside);
      return el;
    };
    const sentences = (idea: string) =>
      idea
        .replaceAll(' / ', '\u00a0/\u00a0')
        .split('. ')
        .flatMap((t, i, all) => [span(i < all.length - 1 ? `${t}.` : t), ' ']);
    $('tip').replaceChildren(...ideas.filter(Boolean).flatMap((idea) => [span(...sentences(idea)), ' ']));
    $('tip').hidden = !$('tip').firstChild;
  };

  interface Button {
    text: string;
    act: string;
    go?: boolean;
    off?: boolean;
  }

  /* Redrawing removes the button or fret that had the focus. This puts it on the one that takes its place. */
  let lost: DOMStringMap | null = null;
  function noteFocus() {
    const on = document.activeElement as HTMLElement | null;
    if (on && ['low', 'board', 'ways', 'modes'].some((id) => $(id).contains(on))) lost = { ...on.dataset };
  }
  function giveFocus() {
    const on = document.activeElement;
    const free = !on || on === document.body || !on.getClientRects().length; // what was put away can keep it for a moment
    if (lost && free) {
      const find = (q: string) => practice.querySelector<HTMLElement>(q);
      const next =
        view === 'question' && kind === 'find' ? find(`.nk-press[data-f="${lost.f ?? 0}"]`)
        : view === 'question' && kind === 'name' ? (find(`#answers [data-key="${lost.key}"]`) ?? find('#answers button'))
        : ((view === 'intro' && lost.s ? find(`.nk-press[data-s="${lost.s}"][data-f="${lost.f}"]`) : null) ?? find('#actions .go:enabled') ?? find('#actions button:enabled') ?? find('#ways :checked'));
      if (next?.matches('.nk-press')) {
        find('.nk-press[tabindex="0"]')?.setAttribute('tabindex', '-1');
        next.setAttribute('tabindex', '0');
      }
      next?.focus({ preventScroll: true });
    }
    lost = null;
  }

  function controls(buttons: Button[], choices: Choice[] = []) {
    noteFocus();
    const answers = $('answers');
    practice.classList.toggle('all', course.choices(engine.met()).length > 7);
    answers.replaceChildren(
      ...choices.map(({ key, html, spoken, look, shortcut }) => {
        const b = document.createElement('button');
        b.className = `btn note${look ? ` ${look}` : ''}`;
        b.dataset.key = String(key);
        b.setAttribute('aria-label', spoken);
        if (shortcut) b.setAttribute('aria-keyshortcuts', shortcut);
        b.innerHTML = html;
        return b;
      }),
    );
    answers.hidden = !choices.length;
    $('actions').replaceChildren(
      ...buttons.map(({ text, act, go, off = false }) => {
        const b = document.createElement('button');
        b.className = `btn${go ? ' go' : ''}`;
        b.dataset.act = act;
        b.disabled = off;
        b.textContent = text;
        return b;
      }),
    );
    status();
    giveFocus();
  }

  function buttons() {
    const isReady = view === 'start' || view === 'end';
    const canPick = isPicking() && !!engine.met().length;
    $('amounts').hidden = !canPick;
    $('modes').hidden = practice.classList.contains('resting') && !(isReady && (way === 'learn' || canPick));
    switch (view) {
      case 'intro':
        return controls([{ text: 'Got it, test me', act: 'try', go: true }, { text: 'I know this one', act: 'know' }]);
      case 'start':
        if (way === 'learn') return controls([{ text: paused ? 'Continue' : 'Start', act: 'next', go: true }]);
        return controls([canPick ? { text: 'Start', act: 'run', go: true, off: !picks().length } : { text: 'Go to Learn', act: 'to-learn', go: true }]);
      case 'end':
        return controls([{ text: 'Go again', act: 'run', go: true }]);
      case 'done': {
        const more = engine.lessonSize();
        return controls([{ text: 'Practice', act: 'to-practice', go: true }, ...(more ? [{ text: `Learn ${more} more`, act: 'learn' }] : [])]);
      }
      case 'miss':
        return controls([{ text: 'Next', act: 'next', go: true }]);
      case 'self':
        return controls([{ text: 'I had it', act: 'had', go: true }, { text: 'I missed it', act: 'missed' }]);
      case 'question': {
        const unsure = { text: "I don’t know", act: 'unsure' };
        if (kind === 'find') return controls([unsure]);
        if (kind === 'name') return controls([unsure], course.choices(engine.met()));
        const on = ear || pause !== undefined || (asking && earWanted);
        const canHear = !asking && !!navigator.mediaDevices?.getUserMedia;
        return controls([
          { text: 'Show me', act: 'show', go: true },
          ...(on ? [{ text: 'Stop listening', act: 'hush' }] : canHear ? [{ text: 'Use microphone', act: 'listen' }] : []),
        ]);
      }
    }
  }

  /** The Stop button and the counter under the neck. */
  function status() {
    const active = ['question', 'right', 'miss', 'self', 'intro'].includes(view);
    $('stop').hidden = !active;
    const { classList } = document.documentElement;
    const before = classList.contains('practicing');
    const begins = classList.toggle('practicing', active && started) && !before;
    classList.toggle('opening', view === 'intro' && !started); // phones have no room yet for the kinds of question
    const n = engine.spotsLeft();
    const { run } = engine;
    $('left').textContent = run
      ? view === 'question' || view === 'self'
        ? `Question ${run.done + 1}${run.n ? ` of ${run.n}` : ''}`
        : `${run.done}${run.n ? ` of ${run.n}` : ''} done, ${run.ok} right`
      : !active || !n
        ? ''
        : `${plural(n, course.one)} to go${engine.lesson ? '' : ' today'}`;
    isPast &&= view === 'intro' && !started;
    fit();
    // on a phone the top bar has just gone and everything fits, but whoever had scrolled down to the button would miss the question
    if (begins && (isTall() || isShort() || $('ask').getBoundingClientRect().top < 0)) practice.scrollIntoView({ behavior: 'instant' });
    passHeader();
  }
  /** After the screen has changed its shape, as a phone's does when it is turned. */
  function fitAgain() {
    if (isPast) {
      isPast = false;
      if (practice.getBoundingClientRect().bottom > innerHeight / 2) scrollTo({ top: 0, behavior: 'instant' });
    }
    fit();
    passHeader();
  }
  /** Where the button of the very first one would be below the screen, as on a phone that lies on its side, all of it fits without the site's header. */
  function passHeader() {
    if (view !== 'intro' || started) return;
    const { top } = practice.getBoundingClientRect();
    const endOf = (id: string) => $(id).getBoundingClientRect().bottom;
    // the header is gone already, or they are reading further down; or everything is in view; or the button wouldn't be without the header either
    if (top < 1 || endOf('low') <= innerHeight || endOf('actions') - top > innerHeight) return;
    isPast = true;
    fit();
    practice.scrollIntoView({ behavior: isOpen && !calm() ? 'smooth' : 'instant' });
  }

  /* ---------- a round ---------- */
  /**
   * Sounds a note. If the microphone was on, it goes off for it: the note is
   * kept short, and listening goes on after it.
   */
  const sound = ([s, f]: Spot, snd: Voice = settings().snd) => {
    const listening = !!ear || pause !== undefined;
    if (listening && snd !== 'off') hush();
    let started = false;
    void play(s, f, snd, listening || asking).then(() => (started = true));
    if (!listening || snd === 'off') return;
    sub('Listening again in a moment.');
    const wait = () => {
      pause = setTimeout(() => {
        if (!started || isSounding()) return wait();
        pause = undefined;
        void hear(true);
      }, 60);
    };
    wait();
  };
  const swingOn = (svg: SVGSVGElement, [s, f]: Spot) => {
    const o = drawn.get(svg)!;
    swing(svg, geometry(o), s, f, o.firstFret);
  };
  /** Sounds what is in a place: a note, or a root and then its interval. */
  function pluck([first, then]: Place, svg = boardSvg) {
    const mine = ++plucks;
    clearTimeout(second);
    const one = (spot: Spot, snd?: Voice) => {
      sound(spot, snd);
      swingOn(svg, spot);
    };
    if (!then) return one(first);
    const { snd } = settings();
    // both recordings first, and the speakers awake: otherwise the two could sound in the wrong order, or together
    void (snd === 'acoustic' ? voiceFor([first, then]) : whenAudible()).then((voice) => {
      if (mine !== plucks) return;
      one(first, voice ?? snd);
      second = setTimeout(one, GAP, then, voice ?? snd);
    });
  }
  /** Stays where it is, and leaves out the note that was still to come. */
  const stopTour = () => {
    plucks++;
    clearTimeout(touring);
    clearTimeout(second);
  };
  /** Moves the marks from where they were to where they are now, and gives how long that takes. */
  function slide(from: Place): number {
    if (calm()) return 0;
    const g = geometry(drawn.get(boardSvg)!);
    const point = ([s, f]: Spot) => g.toPoint(g.cellCenter(f), g.strings[s]);
    where.forEach((spot, i) => {
      const [[x, y], [x0, y0]] = [point(spot), point(from[i])];
      boardSvg
        .querySelector(`.nk-mark[data-at="${spot.join('-')}"]`)
        ?.animate([{ transform: `translate(${x0 - x}px, ${y0 - y}px)` }, { transform: 'none' }], { duration: 460, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' });
    });
    boardSvg.querySelector('.pair')?.animate([{ opacity: 0 }, { opacity: 0, offset: 0.8 }, { opacity: 1 }], { duration: 580 });
    return 460;
  }
  /** Shows something new in a place, coming from another. */
  function present(to: Place, from?: Place) {
    where = to;
    show(course.present(current!, to));
    plucks++;
    clearTimeout(second);
    const wait = from ? slide(from) : 0;
    if (wait) second = setTimeout(pluck, wait, to);
    else pluck(to);
  }

  function next(): void {
    const { run } = engine;
    if (run && run.n && run.done >= run.n) return finish();
    paused = false;
    clearTimeout(advance);
    stopTour();
    hush();
    slips = 0;
    tip('');
    const chosen = engine.next();
    if (chosen.view === 'done') {
      engine.lesson = null;
      return home();
    }
    view = chosen.view;
    current = chosen.id;
    kind = view === 'question' ? engine.kindFor(current) : 'find';
    practice.classList.toggle('naming', kind === 'name');
    practice.classList.toggle('pressing', view === 'question' && kind === 'find');
    rest(false);
    const ready = (places: readonly Place[]) => settings().snd === 'acoustic' && places.flat().forEach((spot) => void preload(...spot));
    if (view === 'intro') {
      const { ask, sub: line, tips } = course.introduce(current, engine.met());
      const places = course.tour(current);
      ready(places);
      askAbout(ask);
      sub(line);
      tip(...tips);
      const visit = (i: number) => {
        present(places[i], places[i - 1]);
        if (i) giveFocus();
        if (i + 1 < places.length && !calm()) touring = setTimeout(visit, STAY, i + 1);
      };
      visit(0);
    } else {
      where = course.placeFor(current, engine.state.it[current].n, where);
      ready([where]);
      const { ask, sub: line, aside, board } = course.ask(asked(), earWanted ? '' : BY_HAND);
      askAbout(ask);
      sub(line, aside);
      show(board);
      askedAt = performance.now();
      timed = !document.hidden;
    }
    buttons();
    if (earWanted && waitingToHear()) void hear(true);
  }

  const elapsed = () => (timed ? performance.now() - askedAt : null);

  function answer(ok: boolean, said: Said | null, ms: number | null = elapsed()) {
    if ((view !== 'question' && view !== 'self') || !current) return;
    hush();
    const slow = engine.grade(current, ok, ms, kind, slips);
    keep();
    show(course.answered(asked(), ok, said));
    if (said?.heard) swingOn(boardSvg, where.at(-1)!); // their own guitar is still ringing
    else pluck(where);
    paint();
    const words = course.verdict(asked(), ok, said);
    if (ok) {
      view = 'right';
      const goal = kind === 'play' ? PLAY_GOAL_MS / 1000 : 3;
      sub(slips ? `Right, ${words}, after ${plural(slips, 'wrong note')}.` : `Right, ${words}${ms != null ? ` in ${seconds(ms)}` : ''}.${slow ? ` Aim for under ${goal} s.` : ''}`);
      noteFocus();
      for (const b of $('low').querySelectorAll('button')) b.disabled = true;
      status();
      advance = setTimeout(next, (kind === 'play' || slow ? 1500 : 950) + (said?.heard ? 0 : GAP * (where.length - 1)));
    } else {
      view = 'miss';
      practice.classList.remove('pressing'); // what comes below the neck now needs its room
      sub(words);
      tip(...course.tips(current));
      buttons();
      $('actions').querySelector('button')?.focus({ preventScroll: true });
    }
  }

  /** Before a round of Practice, or after one. */
  function choose(over?: Run) {
    view = over ? 'end' : 'start';
    const all = engine.met().length;
    const n = picks().length;
    tip('');
    if (!all) {
      ask('Nothing to practice yet');
      sub(`Learn a few ${course.one}s first. Then you practice them here.`);
    } else if (over) {
      ask(`${over.ok} of ${over.done} right`);
      sub(wentWrong(over.miss));
    } else {
      ask(n ? `Practice ${plural(n, course.one)}` : `Pick at least one ${course.one}`);
      sub(n === all ? 'All you’ve learned so far, nothing new.' : n ? 'Only what you picked comes up.' : '');
    }
    rest(true);
    buttons();
  }
  /** What was missed in a round, and when Learn asks for it. */
  function wentWrong(miss: readonly SpotId[]): string {
    miss = miss.filter((id) => engine.state.it[id]); // one can be gone after a new start on another device
    if (!miss.length) return 'Nothing missed.';
    const names = miss.slice(0, 3).map(course.titleOf);
    const days = new Set(miss.map((id) => engine.back(id)));
    const when = days.size > 1 ? '' : days.has(engine.today) ? ' today' : days.has(engine.world.day(1)) ? ' tomorrow' : '';
    return `Missed: ${listOf([...names, ...(miss.length > 3 ? [`${miss.length - 3} more`] : [])])}. ${miss.length > 1 ? 'They come' : 'It comes'} back in Learn${when}.`;
  }
  function pickOnly(only: readonly SpotId[]) {
    if (only.length === engine.met().length) delete picked[side];
    else picked[side] = only;
    choose();
  }

  function finish(): void {
    const run = engine.run!;
    engine.run = null;
    clearTimeout(advance);
    stopTour();
    hush();
    started = false;
    choose(run.done ? run : undefined);
  }

  function stop() {
    if (document.activeElement === $('stop')) {
      lost = {}; // the button is about to disappear
      $('stop').blur();
    }
    stopTour();
    if (engine.run) return finish();
    clearTimeout(advance);
    hush();
    engine.lesson = null;
    paused = true;
    home();
  }

  function done() {
    hush();
    view = 'done';
    const n = engine.dueTomorrow();
    ask('Done for today');
    sub(n ? `${plural(n, course.one)} come${n === 1 ? 's' : ''} back tomorrow.` : 'Nothing is due tomorrow.');
    const day = engine.nextDue();
    tip(n ? 'Sleep on it, and let those be the first thing you play.' : day ? `The next ones come back on ${dayName(day)}.` : '');
    started = false;
    rest(true);
    buttons();
  }

  function home(): void {
    hush();
    engine.refreshDay();
    clearTimeout(advance);
    stopTour();
    engine.run = null;
    started = false;
    if (way === 'practice') return choose();
    if (!engine.met().length && !paused) return next();
    const due = engine.owed();
    const fresh = engine.newLeft();
    if (!due && !fresh) return done();
    view = 'start';
    tip('');
    ask(paused ? 'Stopped for now' : 'Ready for today?');
    const line = [due ? `${plural(due, course.one)} to bring back` : '', fresh ? `${fresh} new` : ''].filter(Boolean).join(' and ');
    sub(`${line}.`);
    rest(true);
    buttons();
  }

  /** Changes between Learn and Practice, between two rounds. */
  function turnTo(to: Way): void {
    way = to;
    paused = false;
    fields();
    home();
  }
  /** Changes between the notes and the intervals. Each goes on where it was, and a round that is going ends. */
  function turn(to: Side): void {
    clearTimeout(advance);
    stopTour();
    hush();
    silence();
    engine.run = null;
    engine.lesson = null;
    side = to;
    engine = engines[side];
    course = COURSES[side];
    current = null;
    paused = false;
    document.documentElement.dataset.side = side;
    pressedThere = null;
    $('map-say').replaceChildren(...mapWords);
    askReset(false);
    fields();
    paint();
    home();
  }

  /* ---------- hearing the guitar ---------- */
  const soundSession = (type: 'playback' | 'play-and-record') => {
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session) session.type = type;
  };
  const waitingToHear = () => view === 'question' && kind === 'play';
  // On a new visit it comes back only where the browser has the permission on record: a page shouldn't open with a question.
  if (wantsMicrophone(place))
    void navigator.permissions
      ?.query({ name: 'microphone' as PermissionName })
      .then(({ state }) => {
        if (state !== 'granted' || !wantsMicrophone(place)) return;
        earWanted = true;
        if (waitingToHear()) void hear(true);
      })
      .catch(() => {}); // a browser that can't say
  const wantEar = (on: boolean) => {
    earWanted = on;
    rememberMicrophone(place, on);
  };
  /** Turns the microphone on. When it comes back by itself, that is only worth a word if it takes long. */
  async function hear(byItself = false) {
    if (ear || asking || document.hidden) return; // once the page is looked at again, it is asked for again
    const context = wakeAudio();
    const mine = ++earRequest;
    const from = performance.now();
    asking = true;
    if (byItself) setTimeout(() => mine === earRequest && asking && sub(TURNING_ON), 300);
    else sub(TURNING_ON);
    tip('');
    buttons();
    try {
      if (!context) throw new Error('no audio');
      silence(); // or it would hear the page's own guitar
      soundSession('play-and-record');
      const turnedOff = () => {
        // by the browser or the device
        if (mine !== earRequest) return;
        wantEar(false);
        hush();
        sub('The microphone was turned off.');
        buttons();
      };
      const [first, then] = where;
      const listener = await listen(context, heard, turnedOff, then && midiAt(...first)); // a root may ring on under its interval
      // the browser's question can stay open for a while: the learner may have stopped or moved on since
      if (mine !== earRequest) return listener.stop();
      asking = false;
      ear = listener;
      failures = 0;
      $('ear-on').hidden = false;
      askedAt += performance.now() - from; // nobody could answer before this
      sub('Listening. Let the note ring.');
      if (!byItself) tip("It hears which note you play, but can’t tell on which string.");
      buttons();
    } catch (e) {
      if (mine !== earRequest) return;
      asking = false;
      askedAt += performance.now() - from;
      soundSession('playback');
      sub(BY_HAND);
      const refused = e instanceof DOMException && e.name === 'NotAllowedError';
      if (refused || ++failures > 1) wantEar(false); // one that was only busy is tried again at the next question
      tip(refused ? 'The microphone is not available. Allow it in your browser to use it. For now, press Show me and mark yourself.' : "The microphone can’t be used right now. Press Show me and mark yourself.");
      buttons();
    }
  }
  /**
   * Turns the microphone off, and calls off a request that hasn't been answered
   * yet. Whatever ends a question calls this: it is on only while one waits for
   * their guitar.
   */
  function hush() {
    earRequest++;
    clearTimeout(pause);
    pause = undefined;
    if (!ear && !asking) return;
    ear?.stop();
    ear = null;
    $('ear-on').hidden = true;
    asking = false;
    soundSession('playback');
  }
  /** Returns true once the note has been dealt with. */
  function heard(note: Heard): boolean {
    if (view !== 'question' || kind !== 'play' || !current) return false;
    const what = course.hear(asked(), note);
    if (what === 'right') {
      answer(true, { heard: true });
      return true;
    }
    if (what === 'unsure' || performance.now() - askedAt <= 500) return false;
    if (what === 'wrong') slips++;
    sub(course.reply(asked(), note));
    return true;
  }

  /* ---------- progress and settings ---------- */
  /** What to do with the map, until a spot on it is pressed. */
  const mapWords = [...$('map-say').childNodes];
  /** The same for Practice, and at the end a word about what isn't learned yet. */
  const pickWords = [...$('pick-say').childNodes];
  /** The steps of each course, as they stand in the page. */
  const lines: Record<Side, NodeListOf<HTMLLIElement>> = { notes: document.querySelectorAll('#steps li'), intervals: document.querySelectorAll('#shape-steps li') };
  /** What was last pressed on the map: the line below it tells how that goes. */
  let pressedThere: MapItem | null = null;
  function historyOf({ id, words }: MapItem): string {
    const r = engine.state.it[id];
    if (!r) return `${words} You haven’t met this one yet.`;
    return `${words} Right ${r.k} of ${plural(r.n, 'time')}${r.rt ? `, typically in ${seconds(r.rt)}` : ''}. ${engine.pending(id) ? "It’s in today’s round." : `It comes back on ${dayName(engine.back(id))}.`}`;
  }
  function paint() {
    const count = { unmet: 0, met: 0, locked: 0 };
    for (const id of course.order) count[engine.stateOf(id)]++;
    $('count-unmet').textContent = String(count.unmet);
    $('count-met').textContent = String(count.met);
    $('count-locked').textContent = String(count.locked);
    const times = Object.values(engine.state.it)
      .map((r) => r.rt)
      .filter(Boolean)
      .sort((a, b) => a - b);
    $('count-time').textContent = times.length ? seconds(times[times.length >> 1]) : '–';
    showSoFar();
    const line = pressedThere && historyOf(pressedThere);
    if (line && $('map-say').textContent !== line) $('map-say').textContent = line;
    course.steps.forEach((ids, i) => {
      const li = lines[side][i];
      const met = ids.filter((id) => engine.stateOf(id) !== 'unmet').length;
      const locked = ids.filter((id) => engine.stateOf(id) === 'locked').length;
      li.querySelector('.tally')!.textContent = locked ? `${met} of ${ids.length} met, ${locked} locked in` : `${met} of ${ids.length}`;
      li.querySelector<HTMLElement>('.bar-met')!.style.width = `${(met / ids.length) * 100}%`;
      li.querySelector<HTMLElement>('.bar-locked')!.style.width = `${(locked / ids.length) * 100}%`;
    });
    const every = course.order.length;
    const days = Math.ceil(count.unmet / settings().per);
    $('pace').textContent = count.unmet
      ? `At ${settings().per} new ${course.one}s a day, you’ll have met ${count.unmet === every ? `all ${every}` : count.unmet === 1 ? 'the last one' : `the other ${count.unmet}`} in ${plural(days, 'practice day')}.`
      : `You have met all ${every}.`;
  }
  function fields() {
    $<HTMLSelectElement>('per').value = String(settings().per);
    $<HTMLSelectElement>('snd').value = settings().snd;
    $<HTMLSelectElement>('hand').value = settings().hand;
    for (const r of document.querySelectorAll<HTMLInputElement>('input[name="mode"]')) r.checked = r.value === settings().mode;
    for (const r of document.querySelectorAll<HTMLInputElement>('input[name="side"]')) r.checked = r.value === side;
    for (const r of document.querySelectorAll<HTMLInputElement>('input[name="way"]')) r.checked = r.value === way;
    for (const r of document.querySelectorAll<HTMLInputElement>('input[name="amount"]')) r.checked = r.value === String(amount);
  }
  const change = (s: Partial<Settings>) => {
    const set = 'snd' in s || 'hand' in s ? all.set : engine.state.set;
    Object.assign(set, s, { u: Math.max(Date.now(), set.u + 1) });
    keep();
  };

  /* ---------- events ---------- */
  $('stop').addEventListener('click', stop);
  $('sides').addEventListener('change', (e) => {
    wakeAudio();
    turn((e.target as HTMLInputElement).value as Side);
  });
  $('ways').addEventListener('change', (e) => {
    wakeAudio();
    turnTo((e.target as HTMLInputElement).value as Way);
  });
  $('amounts').addEventListener('change', (e) => (amount = Number((e.target as HTMLInputElement).value)));
  $('modes').addEventListener('change', (e) => {
    wakeAudio();
    change({ mode: (e.target as HTMLInputElement).value as Settings['mode'] });
    if (settings().mode !== 'play') hush();
    if (['question', 'self', 'right', 'miss'].includes(view)) next();
  });
  /*
   * What is pressed gives its place to something else at once: another button, the
   * neck, or the switch at the top. The second half of a double click or double
   * tap would press that, and so would a key that is held down.
   */
  let pressed = { at: -1e4, x: 0, y: 0 };
  practice.addEventListener(
    'click',
    (e) => {
      const on = e.target as Element;
      if (!e.detail || !on.closest('#low, #board, #stop, .bar, #ways')) return; // 0 is a key
      const at = performance.now();
      if (at - pressed.at < 500 && Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) < 30) {
        e.preventDefault(); // the switch is a label, which passes a click on by itself
        return e.stopPropagation();
      }
      if (on.closest('#low button, #board .nk-press, #stop')) pressed = { at, x: e.clientX, y: e.clientY }; // one that just misses may be made good at once
    },
    true,
  );
  practice.addEventListener(
    'keydown',
    (e) => {
      if (!e.repeat || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault();
      e.stopPropagation();
    },
    true,
  );
  $('low').addEventListener('click', (e) => {
    const b = (e.target as Element).closest('button');
    if (!b || b.disabled) return;
    wakeAudio();
    if (!b.dataset.act?.match(/^(to-|listen$|hush$)/)) started = true;
    if (b.dataset.key) return answerName(Number(b.dataset.key));
    act(b.dataset.act ?? '');
  });
  function answerName(key: number) {
    if (view !== 'question' || kind !== 'name') return;
    answer(...course.judge(asked(), key));
  }
  function act(what: string) {
    if (what === 'next') return next();
    if (what === 'try' || what === 'know') {
      engine.meet(current!, what === 'know');
      keep();
      paint();
      return next();
    }
    if (what === 'learn') {
      engine.startLesson();
      keep();
      return next();
    }
    if (what === 'to-learn' || what === 'to-practice') return turnTo(what === 'to-learn' ? 'learn' : 'practice');
    if (what === 'run') {
      if (!picks().length) return;
      engine.startRun(amount, picks());
      return next();
    }
    if (what === 'unsure') return answer(false, null);
    if (what === 'listen') {
      wantEar(true);
      return void hear();
    }
    if (what === 'hush') {
      wantEar(false);
      hush();
      sub('Stopped listening.');
      return buttons();
    }
    if (what === 'show') {
      hush();
      selfTime = elapsed();
      view = 'self';
      const { sub: line, board } = course.uncover(asked());
      sub(line);
      show(board);
      return buttons();
    }
    if (what === 'had') return answer(true, { self: true }, selfTime);
    if (what === 'missed') return answer(false, null, selfTime);
  }

  function onPress(svg: SVGSVGElement, fn: (el: SVGElement) => void) {
    const some = '.nk-press, .nk-mark[role="button"]';
    const target = (e: Event) => (e.target as Element).closest<SVGElement>(some);
    svg.addEventListener('click', (e) => {
      const el = target(e);
      if (el) fn(el);
    });
    svg.addEventListener('keydown', (e) => {
      const el = target(e);
      if (!el || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        return fn(el);
      }
      const along = { ArrowRight: 1, ArrowLeft: -1 }[e.key] ?? 0;
      const across = { ArrowUp: 1, ArrowDown: -1 }[e.key] ?? 0;
      if (!along && !across) return;
      const left = settings().hand === 'l' ? -1 : 1;
      const [ds, df] = isTall() ? [along * left, -across] : [across, along * left];
      const f = Number(el.dataset.f) + df;
      const s = Number(el.dataset.s) + ds;
      const at = (f: number) => svg.querySelector<SVGElement>(el.dataset.s == null ? `.nk-press[data-f="${f}"]` : `:is(${some})[data-s="${s}"][data-f="${f}"]`);
      let to = at(f);
      // where only the marks can be pressed, there are gaps between them: on to the nearest one
      if (el.matches('.nk-mark')) for (let far = 1; far < 8 && !to; far++) to = df ? at(f + df * far) : (at(f - far) ?? at(f + far));
      if (!to) return;
      e.preventDefault();
      el.setAttribute('tabindex', '-1');
      to.setAttribute('tabindex', '0');
      to.focus();
    });
  }
  const spotOf = ({ dataset: { s, f } }: SVGElement): Spot => [Number(s), Number(f)];
  onPress(boardSvg, (el) => {
    if (view === 'intro') return move(spotOf(el));
    if (view !== 'question' || kind !== 'find') return;
    wakeAudio();
    started = true;
    answer(...course.tap(asked(), Number(el.dataset.f)));
  });
  /** A press on the neck moves something new there. */
  function move(spot: Spot) {
    const to = course.moveTo(current!, spot);
    if (!to) return;
    wakeAudio();
    stopTour();
    const from = where;
    present(to, String(to) === String(from) ? undefined : from);
    giveFocus();
  }
  for (const [part, svg] of [mapSvg, ...planks].entries())
    onPress(svg, (el) => {
      const { place, item } = course.onMap(spotOf(el), part - 1);
      if (isPicking()) return item && pick(item, svg, el);
      wakeAudio();
      pluck(place, svg);
      if (!item) return;
      pressedThere = item;
      $('map-say').textContent = historyOf(item);
    });

  /** Takes one into Practice or leaves it out, in silence. */
  function pick({ id }: MapItem, svg: SVGSVGElement, { dataset: { s, f } }: SVGElement) {
    if (!engine.state.it[id]) {
      $('pick-say').textContent = `${capital(course.titleOf(id))} comes later, in Learn.`;
      return;
    }
    const hadFocus = svg.contains(document.activeElement);
    const own = picks();
    pickOnly(own.includes(id) ? own.filter((one) => one !== id) : [...own, id]);
    if (!hadFocus) return;
    // all of it was drawn again
    for (const other of svg.querySelectorAll('[tabindex="0"]')) other.setAttribute('tabindex', '-1');
    const same = svg.querySelector<SVGElement>(`:is(.nk-press, .nk-mark[role="button"])[data-s="${s}"][data-f="${f}"]`);
    same?.setAttribute('tabindex', '0');
    same?.focus({ preventScroll: true });
  }
  for (const box of boxes)
    box.addEventListener('change', () => {
      const learned = course.groups[box.dataset.group!].filter((id) => engine.state.it[id]);
      const own = picks();
      const others = own.filter((id) => !learned.includes(id));
      pickOnly(learned.every((id) => own.includes(id)) ? others : [...others, ...learned]);
    });
  $('pick-all').addEventListener('click', () => pickOnly(engine.met()));
  $('pick-none').addEventListener('click', () => pickOnly([]));

  addEventListener('keydown', (e) => {
    const on = e.target as HTMLElement;
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    // only for somebody who is at the question, not further down the page. Safari gives a button that was clicked no focus
    const { top, bottom } = $(practice.classList.contains('resting') ? 'actions' : 'low').getBoundingClientRect();
    if (!practice.contains(on) && !(on === document.body && bottom > 0 && top < innerHeight)) return;
    const key = view === 'question' && kind === 'name' ? course.keyOf(e) : null;
    if (key != null) {
      wakeAudio();
      answerName(key);
    } else if (e.key === 'Enter' && !['BUTTON', 'A', 'SUMMARY'].includes(on.tagName)) {
      const go = $('actions').querySelector<HTMLButtonElement>('.go');
      if (go) {
        e.preventDefault();
        go.click();
      }
    }
  });

  $('per').addEventListener('change', (e) => {
    change({ per: Number((e.target as HTMLSelectElement).value) });
    paint();
    status();
    if (view === 'done' || view === 'start') home();
  });
  $('snd').addEventListener('change', (e) => {
    change({ snd: (e.target as HTMLSelectElement).value as Settings['snd'] });
    wakeAudio();
    sound([1, 0]);
  });
  $('hand').addEventListener('change', (e) => {
    change({ hand: (e.target as HTMLSelectElement).value as Settings['hand'] });
    show(board);
    paint();
  });

  const reset = $<HTMLButtonElement>('reset');
  const sure = $<HTMLButtonElement>('sure');
  const askReset = (open: boolean) => {
    sure.hidden = !open;
    reset.textContent = open ? 'Keep my progress' : 'Start over';
  };
  reset.addEventListener('click', () => askReset(sure.hidden !== false));
  sure.addEventListener('click', () => {
    engine.erase();
    delete picked[side];
    way = 'learn';
    paused = false;
    hush();
    askReset(false);
    reset.focus();
    keep();
    onPause();
    fields();
    paint();
    home();
  });

  $('backup').addEventListener('click', () => {
    const name = downloadBackup(all, engine.today);
    say(`Saving your backup as ${name}. To bring it back later, choose Restore a backup.`);
  });
  const file = $<HTMLInputElement>('restore-file');
  $('restore').addEventListener('click', () => file.click());
  file.addEventListener('change', async () => {
    const chosen = file.files?.[0];
    file.value = '';
    if (!chosen) return;
    let backup = null;
    try {
      if (chosen.size < 1_000_000) backup = parseState(await chosen.text(), true);
    } catch {}
    if (!backup) {
      say("That file isn’t a trainer backup. Choose the .json file that Save a backup made.");
      return;
    }
    const { state, ...restored } = mergeBackup(all, backup);
    use(state);
    keep();
    engine.run = null;
    engine.lesson = null;
    hush();
    fields();
    paint();
    say(inWords(restored) ? `Restored ${inWords(restored)} from the backup.` : 'Everything in that backup is already here, or older than what is here.');
    paused = false;
    home();
  });

  // a page left open overnight moves on to the new day
  const checkDay = () => {
    if (engine.world.day() !== engine.today && ['done', 'start', 'end'].includes(view)) {
      paused = false;
      home();
      paint();
    }
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      timed = false;
      hush(); // the microphone is never on while nobody sees the page
    } else {
      checkDay();
      if (earWanted && waitingToHear()) void hear(true);
    }
  });
  addEventListener('focus', checkDay);
  setInterval(checkDay, 30_000);
  function use(state: Saved) {
    // what was picked before a new start means nothing after it
    if (state.rs !== all.rs) delete picked.notes;
    if (state.iv.rs !== all.iv.rs) delete picked.intervals;
    all = state;
    engines.notes.state = all;
    engines.intervals.state = all.iv;
  }
  /** Takes over progress from another tab or device, and keeps the question on screen here if it still makes sense. */
  function takeOver(state: Saved) {
    const turned = state.set.hand !== settings().hand;
    const before = engine.met().length;
    use(state);
    fields();
    if (turned) show(board);
    paint();
    const known = !!current && !!engine.state.it[current];
    const erased = !!before && !engine.met().length;
    if (erased) {
      hush();
      engine.lesson = null;
      way = 'learn';
      paused = false;
      fields();
    }
    const gone = !known || engine.run?.only.some((id) => !engine.state.it[id]);
    const outOfDate = view === 'intro' ? known : ['question', 'self', 'right', 'miss'].includes(view) ? gone : view === 'start' || view === 'done' || erased;
    if (outOfDate) home();
    else status();
  }
  addEventListener('storage', (e) => {
    if (!e.key || !e.newValue || !placesOf(place).includes(e.key)) return;
    takeOver(load(place));
    onChange(); // the other tab may be closed before it saves
  });

  let width = 0; // of #tool: the necks' own boxes won't do, because one of them is put away between rounds
  new ResizeObserver(() => {
    if (tool.clientWidth === width) return;
    const first = !width;
    width = tool.clientWidth;
    if (first) return; // already drawn at this width
    showMap();
    fitAsk();
    if (practice.classList.contains('resting')) return;
    show(board);
    fitAgain();
    giveFocus();
  }).observe(tool);
  let height = innerHeight;
  addEventListener('resize', () => {
    // a phone browser's bars sliding in and out don't count
    if (Math.abs(innerHeight - height) > 100) {
      height = innerHeight;
      fitAgain();
    }
  });
  const settle = () => {
    fit();
    passHeader();
  };
  void document.fonts?.ready.then(settle);
  // a page that is loaded again is put back where it stood once all of it is there
  if (document.readyState !== 'complete') addEventListener('load', () => setTimeout(settle), { once: true });

  fields();
  paint();
  keepHere();
  home();
  isOpen = true;

  return {
    state: () => all,
    adopt(theirs) {
      // answers given while it was on its way count too
      const merged = mergeDevices(all, theirs);
      if (isSame(merged, all)) return;
      save(place, merged);
      takeOver(merged);
    },
    report(result) {
      if (result === online) return;
      online = result;
      sayHowSaved();
    },
    say,
  };
}
