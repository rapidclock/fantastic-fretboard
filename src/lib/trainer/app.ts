/** The trainer's page: questions, answers, the progress map and settings. */
import { downloadBackup } from './backup';
import { Engine, ORDER, parse, PLAY_GOAL_MS, STEPS, type Kind, type Saved, type Settings, type SpotId } from './engine';
import { hints } from './hints';
import { listen, type Heard, type Listener } from './pitch';
import { isSame, load, mergeBackup, mergeDevices, parseState, rememberMicrophone, save, wantsMicrophone } from './storage';
import type { SyncResult } from './sync';
import { isSounding, play, preload, silence, wakeAudio } from '../audio';
import { drawNeck, geometry, type Mark, type MarkKind, type NeckOptions } from '../neck';
import { swing } from '../pluck-motion';
import { isShort, isTall } from '../screen';
import { fullName, isNatural, midiAt, pitchClassAt, placeName, spokenName, STRING_NAMES } from '../theory';

type View = 'start' | 'intro' | 'question' | 'right' | 'miss' | 'self' | 'length' | 'end' | 'done';
type Board = Pick<NeckOptions, 'marks' | 'litString' | 'press'>;
/** What a wrong or unusual answer was, to show it beside the right one. */
interface Said {
  fret?: number;
  name?: string;
  twelfth?: boolean;
  self?: boolean;
  /** Played on their own guitar, and heard by the microphone. */
  heard?: boolean;
}

const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const labelAt = (s: number, f: number): string | [string, string] => {
  const name = fullName(pitchClassAt(s, f));
  return name.length === 1 ? name : (name.split(' / ') as [string, string]);
};
const nameAt = (s: number, f: number) => fullName(pitchClassAt(s, f));
/** "Jan 30", for a day written as 2027-01-30. */
const dayName = (day: string) => new Date(`${day}T12:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
/** What the map says about a spot that was met, missed and so on. */
const STATES = { unmet: 'not met yet', met: 'coming back', locked: 'locked in' } as const;

const BY_HAND = 'Say it, play it, then check.';
const TURNING_ON = 'Turning the microphone on.';
/** Steps from a note up to its overtones, the second to the sixth. */
const UNDERTONES = [12, 19, 24, 28, 31];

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
  const engine = new Engine(state);
  let view: View = 'start';
  let current: SpotId | null = null;
  let kind: Kind = 'name';
  let askedAt = 0;
  /** False when the page was hidden during a question, so its time means nothing. */
  let timed = true;
  let selfTime: number | null = null;
  let slips = 0;
  let paused = false;
  let title = '';
  let advance: ReturnType<typeof setTimeout> | undefined;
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

  const settings = () => engine.state.set;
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
        : `${online === 'refused' ? "This account can't save online anymore." : "Your account can't be reached right now."} ${
            !kept ? 'This browser is not keeping your progress either, so save a backup file before you close it.'
            : online === 'refused' ? 'Your progress is still in this browser. Save a backup file to keep it.'
            : 'Your progress is kept in this browser, and goes to your account once the connection is back.'
          }`,
    );
  const keepHere = () => {
    kept = save(place, engine.state);
    sayHowSaved();
  };
  const keep = () => {
    keepHere();
    onChange();
  };

  /* ---------- drawing ---------- */
  const practice = $('practice');
  const boardSvg = $<SVGSVGElement>('board');
  const mapSvg = $<SVGSVGElement>('map');
  let room = 0;
  /** True once the learner has started, until they stop: phones then hide the site header to make room. */
  let started = false;

  function sizeFor(svg: SVGSVGElement): Partial<NeckOptions> {
    const width = Math.round(svg.getBoundingClientRect().width) || 1100;
    const forBoard = svg === boardSvg;
    if (!isTall()) return { width, across: forBoard && isShort() ? Math.max(120, room - 28) : undefined };
    const length = forBoard ? Math.max(board.press ? 300 : 200, Math.min(600, room)) : 560;
    // on a short screen, even the frets out so that the last ones can still be tapped
    const taper = [12, 18, 30, 60].find((t) => {
      const widths = Array.from({ length: 13 }, (_, i) => 2 ** (-i / t));
      return (widths[12] / widths.reduce((a, b) => a + b, 0)) * length >= (forBoard ? 30 : 25);
    });
    return { width, tall: true, length, taper: taper ?? 1000 };
  }
  function draw(svg: SVGSVGElement, o: Board): NeckOptions {
    const options: NeckOptions = { id: svg.id, width: 1100, lefty: settings().hand === 'l', ...sizeFor(svg), ...o };
    const { inner, width, height } = drawNeck(options);
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.style.height = `${height}px`;
    noteFocus();
    svg.innerHTML = inner;
    return options;
  }
  let drawn: NeckOptions = { id: 'board', width: 1100 };
  let mapDrawn = drawn;
  const showMap = () => {
    mapDrawn = draw(mapSvg, { marks: allMarks(), press: 'spots' });
  };
  const show = (o: Board) => {
    board = o;
    drawn = draw(boardSvg, o);
  };
  /** On a phone, give the neck whatever height the question and answers leave. */
  function fit() {
    fitAsk();
    if (practice.classList.contains('resting')) return;
    const small = isTall() || isShort();
    const around = practice.offsetHeight - boardSvg.getBoundingClientRect().height + (practice.getBoundingClientRect().top + scrollY);
    const next = small ? innerHeight - around - 4 : 0;
    if (Math.abs(next - room) > 2) {
      room = next;
      show(board);
    }
  }
  /** Between rounds the map below is the neck to look at, so the practice neck is put away. */
  function rest(on: boolean) {
    practice.classList.toggle('resting', on);
    if (on) onPause();
  }
  const markFor: Record<ReturnType<Engine['stateOf']>, MarkKind> = { unmet: 'unmet', met: 'met', locked: 'locked' };
  const allMarks = (): Mark[] => {
    const marks: Mark[] = [];
    for (let s = 0; s < 6; s++)
      for (let f = 0; f < 13; f++) {
        const state = engine.stateOf(`${s}-${f % 12}`);
        marks.push({ string: s, fret: f, kind: markFor[state], label: labelAt(s, f), spoken: `${spokenName(pitchClassAt(s, f))}, ${placeName(s, f)}, ${STATES[state]}` });
      }
    return marks;
  };

  /* ---------- words ---------- */
  const ask = (t: string) => {
    $('ask').className = '';
    $('ask').textContent = t;
    fitAsk();
  };
  /** "Play F on the A string". Notes and strings share their letters, so each has a look of its own. */
  const askAbout = (what: string, note: string, string: number) => {
    const part = (className: string, textContent: string) => Object.assign(document.createElement('span'), { className, textContent });
    $('ask').className = 'about';
    $('ask').replaceChildren(what, ...(note ? [' ', part('the-note', note)] : []), ' on the ', part('the-string', `${STRING_NAMES[string]} string`));
    fitAsk();
  };
  /** Keeps the question on one line: a glance has to be enough. */
  function fitAsk() {
    const line = $('ask');
    line.style.removeProperty('--fit');
    if (!line.classList.contains('about')) return;
    const fits = line.clientWidth / line.scrollWidth;
    if (fits < 1) line.style.setProperty('--fit', String(Math.max(0.6, fits * 0.99)));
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
  }

  /* Redrawing removes the button or fret that had the focus. This puts it on the one that takes its place. */
  let lost: DOMStringMap | null = null;
  function noteFocus() {
    const on = document.activeElement as HTMLElement | null;
    if (on && ($('low').contains(on) || boardSvg.contains(on))) lost = { ...on.dataset };
  }
  function giveFocus() {
    const free = !document.activeElement || document.activeElement === document.body;
    if (lost && free) {
      const find = (q: string) => practice.querySelector<HTMLElement>(q);
      const next =
        view === 'question' && kind === 'find' ? find(`.nk-press[data-f="${lost.f ?? 0}"]`)
        : view === 'question' && kind === 'name' ? (find(`#answers [data-pc="${lost.pc}"]`) ?? find('#answers button'))
        : (find('#actions .go') ?? find('#actions button'));
      if (next?.matches('.nk-press')) {
        find('.nk-press[tabindex="0"]')?.setAttribute('tabindex', '-1');
        next.setAttribute('tabindex', '0');
      }
      next?.focus({ preventScroll: true });
    }
    lost = null;
  }

  function controls(buttons: Button[], notes: number[] = []) {
    noteFocus();
    const answers = $('answers');
    const all = engine.hasSharpsOrFlats();
    practice.classList.toggle('all', all);
    answers.replaceChildren(
      ...notes.map((pc) => {
        const b = document.createElement('button');
        b.className = 'btn note';
        b.dataset.pc = String(pc);
        b.setAttribute('aria-label', spokenName(pc));
        if (isNatural(pc)) b.setAttribute('aria-keyshortcuts', fullName(pc));
        for (const part of fullName(pc).split(' / ')) b.append(Object.assign(document.createElement('span'), { textContent: part }));
        return b;
      }),
    );
    answers.hidden = !notes.length;
    $('actions').replaceChildren(
      ...buttons.map(({ text, act, go }) => {
        const b = document.createElement('button');
        b.className = `btn${go ? ' go' : ''}`;
        b.dataset.act = act;
        b.textContent = text;
        return b;
      }),
    );
    status();
    giveFocus();
  }
  const learnButton = (go = false): Button[] => {
    const { size, isExtra } = engine.lessonSize();
    return size ? [{ text: `Learn ${size} ${isExtra ? 'more' : 'new'}`, act: 'learn', go }] : [];
  };
  const mixButton = (): Button[] => (engine.met().length ? [{ text: 'Keep mixing', act: 'mix' }] : []);

  function buttons() {
    switch (view) {
      case 'intro':
        return controls([{ text: 'Got it, test me', act: 'try', go: true }, { text: 'I know this one', act: 'know' }]);
      case 'start': {
        const text = paused ? 'Continue' : title ? 'Finish today' : 'Start today';
        return controls([{ text, act: 'next', go: true }, ...(engine.owed() ? learnButton() : []), ...mixButton()]);
      }
      case 'length':
        return controls([{ text: '10', act: 'run-10', go: true }, { text: '20', act: 'run-20' }, { text: 'No limit', act: 'run-0' }]);
      case 'end':
        if (engine.owed()) return controls([{ text: 'Finish today', act: 'next', go: true }, ...learnButton(), ...mixButton()]);
        return controls([...learnButton(true), ...mixButton()]);
      case 'done':
        return controls([...learnButton(true), ...mixButton()]);
      case 'miss':
        return controls([{ text: 'Next', act: 'next', go: true }]);
      case 'self':
        return controls([{ text: 'I had it', act: 'had', go: true }, { text: 'I missed it', act: 'missed' }]);
      case 'question': {
        const unsure = { text: "I don't know", act: 'unsure' };
        if (kind === 'find') return controls([unsure]);
        if (kind === 'name') {
          const all = engine.hasSharpsOrFlats();
          return controls([unsure], [9, 10, 11, 0, 1, 2, 3, 4, 5, 6, 7, 8].filter((pc) => all || isNatural(pc)));
        }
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
    const active = ['question', 'right', 'miss', 'self', 'intro', 'length'].includes(view);
    const stop = $<HTMLButtonElement>('stop');
    stop.hidden = !active;
    stop.textContent = view === 'length' ? 'Back' : 'Stop';
    const { classList } = document.documentElement;
    const before = classList.contains('practicing');
    const begins = classList.toggle('practicing', active && started && view !== 'length') && !before;
    const n = engine.spotsLeft();
    const { run } = engine;
    $('left').textContent = run
      ? view === 'question' || view === 'self'
        ? `Question ${run.done + 1}${run.n ? ` of ${run.n}` : ''}`
        : `${run.done}${run.n ? ` of ${run.n}` : ''} done, ${run.ok} right`
      : ['done', 'end', 'length'].includes(view) || !n
        ? ''
        : `${plural(n, 'spot')} to go${engine.lesson ? '' : ' today'}`;
    fit();
    // on a phone the top bar has just gone, and the question with it if the page was scrolled
    if (begins && $('ask').getBoundingClientRect().top < 0) practice.scrollIntoView({ behavior: 'instant' });
    // on one that lies on its side, the button of the very first spot would be below the screen
    if (view === 'intro' && !started && !scrollY && $('low').getBoundingClientRect().bottom > innerHeight && practice.offsetHeight <= innerHeight) practice.scrollIntoView({ behavior: 'instant' });
  }

  /* ---------- a round ---------- */
  /**
   * Sounds a note. If the microphone was on, it goes off for it: the note is
   * kept short, and listening goes on after it.
   */
  const sound = (s: number, f: number) => {
    const { snd } = settings();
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
  const pluck = (s: number, f: number) => {
    sound(s, f);
    swing(boardSvg, geometry(drawn), s, f);
  };

  function next(): void {
    const { run } = engine;
    if (run && run.n && run.done >= run.n) return finish();
    paused = false;
    title = '';
    clearTimeout(advance);
    hush();
    slips = 0;
    tip('');
    const chosen = engine.next();
    if (chosen.view === 'done') {
      if (engine.lesson) {
        engine.lesson = null;
        title = 'New spots learned';
      }
      return home();
    }
    view = chosen.view;
    current = chosen.id;
    const [s, f] = parse(current);
    kind = view === 'question' ? engine.kindFor(current) : 'find';
    practice.classList.toggle('naming', kind === 'name');
    practice.classList.toggle('pressing', view === 'question' && kind === 'find');
    rest(false);
    if (settings().snd === 'acoustic') preload(s, f);
    if (view === 'intro') {
      askAbout('New spot:', nameAt(s, f), s);
      sub(f ? `Fret ${f}.` : 'Played open.');
      tip(...hints(s, f));
      show({ marks: [{ string: s, fret: f, kind: 'hit', label: labelAt(s, f) }] });
      pluck(s, f);
    } else {
      if (kind === 'name') {
        askAbout('Name this note', '', s);
        sub('Pick its name below.', f ? `It is at fret ${f}.` : 'It is the open string.');
      } else {
        askAbout(kind === 'find' ? 'Find' : 'Play', nameAt(s, f), s);
        sub(kind === 'find' ? 'Press its fret.' : earWanted ? '' : BY_HAND);
      }
      show(kind === 'name' ? { marks: [{ string: s, fret: f, kind: 'hit', label: '?' }] } : { litString: s, press: kind === 'find' ? 'frets' : null });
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
    const [s, f] = parse(current);
    const slow = engine.grade(current, ok, ms, kind, slips);
    keep();
    const marks: Mark[] = [{ string: s, fret: f, kind: 'hit', label: labelAt(s, f) }];
    if (said?.twelfth) marks.push({ string: s, fret: 12, kind: 'hit', label: labelAt(s, f) });
    if (!ok && said?.fret != null) marks.push({ string: s, fret: said.fret, kind: 'bad', label: labelAt(s, said.fret) });
    show({ marks, litString: kind === 'name' ? null : s });
    if (said?.heard) swing(boardSvg, geometry(drawn), s, f); // their own guitar is still ringing
    else pluck(s, f);
    paint();
    if (ok) {
      view = 'right';
      const goal = kind === 'play' ? PLAY_GOAL_MS / 1000 : 3;
      sub(slips ? `Right, ${nameAt(s, f)}, after ${plural(slips, 'wrong note')}.` : `Right, ${nameAt(s, f)}${ms != null ? ` in ${seconds(ms)}` : ''}.${slow ? ` Aim for under ${goal} s.` : ''}`);
      noteFocus();
      for (const b of $('low').querySelectorAll('button')) b.disabled = true;
      status();
      advance = setTimeout(next, kind === 'play' || slow ? 1500 : 950);
    } else {
      view = 'miss';
      practice.classList.remove('pressing'); // what comes below the neck now needs its room
      const place = f ? `fret ${f}` : 'the open string';
      if (kind === 'name') sub(`${said?.name ? `Not ${said.name}. ` : ''}This is ${nameAt(s, f)}, ${place}.`);
      else sub(`${said?.name ? `That was ${said.name}. ` : ''}${nameAt(s, f)} is ${place}.`);
      tip(...hints(s, f));
      buttons();
      $('actions').querySelector('button')?.focus({ preventScroll: true });
    }
  }

  function choose() {
    view = 'length';
    ask('How many?');
    sub("Extra practice on the spots you've met.");
    tip('You can stop at any time. A spot you miss comes back until you get it right.');
    rest(true);
    buttons();
  }

  function finish(): void {
    const run = engine.run!;
    engine.run = null;
    clearTimeout(advance);
    hush();
    if (!run.done) return home();
    view = 'end';
    const n = engine.owed();
    const missed = run.miss.map((id) => {
      const [s, f] = parse(id);
      return `${nameAt(s, f)} on the ${STRING_NAMES[s]} string`;
    });
    ask(`${run.ok} of ${run.done} right`);
    sub(n ? `${plural(n, 'spot')} still to do today.` : missed.length ? 'You got back every spot you missed.' : 'Nothing missed.');
    tip(missed.length ? `To look over: ${missed.slice(0, 3).join(', ')}${missed.length > 3 ? `, and ${missed.length - 3} more` : ''}.` : '');
    started = false;
    rest(true);
    buttons();
  }

  function stop() {
    if (document.activeElement === $('stop')) {
      lost = {}; // the button is about to disappear
      $('stop').blur();
    }
    if (view === 'length') return home();
    if (engine.run) return finish();
    clearTimeout(advance);
    hush();
    engine.lesson = null;
    title = '';
    paused = true;
    home();
  }

  function done() {
    hush();
    view = 'done';
    const n = engine.dueTomorrow();
    ask('Done for today');
    sub(n ? `${plural(n, 'spot')} come${n === 1 ? 's' : ''} back tomorrow.` : 'Nothing is due tomorrow.');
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
    engine.run = null;
    started = false;
    if (!engine.met().length && !paused) return next();
    const due = engine.owed();
    const fresh = engine.newLeft();
    if (!due && !fresh) return done();
    view = 'start';
    tip('');
    ask(title || (paused ? 'Stopped for now' : 'Ready for today?'));
    const line = [due ? `${plural(due, 'spot')} to bring back` : '', fresh ? `${fresh} new` : ''].filter(Boolean).join(' and ');
    sub(`${line}.`);
    rest(true);
    buttons();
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
      const listener = await listen(context, heard, () => {
        // the browser or the device turned the microphone off
        if (mine !== earRequest) return;
        wantEar(false);
        hush();
        sub('The microphone was turned off.');
        buttons();
      });
      // the browser's question can stay open for a while: the learner may have stopped or moved on since
      if (mine !== earRequest) return listener.stop();
      asking = false;
      ear = listener;
      failures = 0;
      $('ear-on').hidden = false;
      askedAt += performance.now() - from; // nobody could answer before this
      sub('Listening. Let the note ring.');
      if (!byItself) tip("It hears which note you play, but can't tell on which string.");
      buttons();
    } catch (e) {
      if (mine !== earRequest) return;
      asking = false;
      askedAt += performance.now() - from;
      soundSession('playback');
      sub(BY_HAND);
      const refused = e instanceof DOMException && e.name === 'NotAllowedError';
      if (refused || ++failures > 1) wantEar(false); // one that was only busy is tried again at the next question
      tip(refused ? 'The microphone is not available. Allow it in your browser to use it. For now, press Show me and mark yourself.' : "The microphone can't be used right now. Press Show me and mark yourself.");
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
  function heard({ midi, sure, alone }: Heard): boolean {
    if (view !== 'question' || kind !== 'play' || !current) return false;
    const [s, f] = parse(current);
    const above = midiAt(s, f) - midi;
    if (!above) {
      answer(true, { heard: true });
      return true;
    }
    if (!sure || performance.now() - askedAt <= 500) return false;
    // the right note over a string that still rings can sound like one much lower note
    if (!alone && UNDERTONES.includes(above)) return false;
    slips++;
    const octaves = ['', 'an octave', 'two octaves', 'three octaves'][Math.abs(above) / 12];
    sub(octaves ? `That ${nameAt(s, f)} is ${octaves} too ${above > 0 ? 'low' : 'high'}.` : `Heard ${fullName(midi % 12)}. Try again.`);
    return true;
  }

  /* ---------- progress and settings ---------- */
  function paint() {
    const count = { unmet: 0, met: 0, locked: 0 };
    for (const id of ORDER) count[engine.stateOf(id)]++;
    $('count-unmet').textContent = String(count.unmet);
    $('count-met').textContent = String(count.met);
    $('count-locked').textContent = String(count.locked);
    const times = Object.values(engine.state.it)
      .map((r) => r.rt)
      .filter(Boolean)
      .sort((a, b) => a - b);
    $('count-time').textContent = times.length ? seconds(times[times.length >> 1]) : '–';
    showMap();
    STEPS.forEach((ids, i) => {
      const li = $('steps').children[i];
      const met = ids.filter((id) => engine.stateOf(id) !== 'unmet').length;
      const locked = ids.filter((id) => engine.stateOf(id) === 'locked').length;
      li.querySelector('.tally')!.textContent = locked ? `${met} of ${ids.length} met, ${locked} locked in` : `${met} of ${ids.length}`;
      li.querySelector<HTMLElement>('.bar-met')!.style.width = `${(met / ids.length) * 100}%`;
      li.querySelector<HTMLElement>('.bar-locked')!.style.width = `${(locked / ids.length) * 100}%`;
    });
    const days = Math.ceil(count.unmet / settings().per);
    $('pace').textContent = count.unmet
      ? `At ${settings().per} new spots a day, you'll have met ${count.unmet === 72 ? 'all 72' : count.unmet === 1 ? 'the last one' : `the other ${count.unmet}`} in ${plural(days, 'practice day')}.`
      : 'You have met all 72.';
  }
  function fields() {
    $<HTMLSelectElement>('per').value = String(settings().per);
    $<HTMLSelectElement>('snd').value = settings().snd;
    $<HTMLSelectElement>('hand').value = settings().hand;
    for (const r of document.querySelectorAll<HTMLInputElement>('input[name="mode"]')) r.checked = r.value === settings().mode;
  }
  const change = (s: Partial<Settings>) => {
    Object.assign(settings(), s, { u: Math.max(Date.now(), settings().u + 1) });
    keep();
  };

  /* ---------- events ---------- */
  $('stop').addEventListener('click', stop);
  $('modes').addEventListener('change', (e) => {
    wakeAudio();
    change({ mode: (e.target as HTMLInputElement).value as Settings['mode'] });
    if (settings().mode !== 'play') hush();
    if (['question', 'self', 'right', 'miss'].includes(view)) next();
  });
  /*
   * What is pressed gives its place to something else at once: another button, or
   * the neck. The second half of a double click or double tap would press that,
   * and so would a key that is held down.
   */
  let pressed = { at: -1e4, x: 0, y: 0 };
  practice.addEventListener(
    'click',
    (e) => {
      const on = e.target as Element;
      if (!e.detail || !on.closest('#low, #board, #stop')) return; // 0 is a key
      const at = performance.now();
      if (at - pressed.at < 500 && Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) < 30) return e.stopPropagation();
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
    if (!b.dataset.act?.match(/^(mix|listen|hush)$/)) started = true;
    if (b.dataset.pc) return answerName(Number(b.dataset.pc));
    act(b.dataset.act ?? '');
  });
  function answerName(pc: number) {
    if (view !== 'question' || kind !== 'name') return;
    const [s, f] = parse(current!);
    answer(pc === pitchClassAt(s, f), { name: fullName(pc) });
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
    if (what === 'mix') return choose();
    if (what.startsWith('run-')) {
      engine.run = { n: Number(what.slice(4)), done: 0, ok: 0, miss: [] };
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
      const [s, f] = parse(current!);
      view = 'self';
      sub(`${f ? `Fret ${f}` : 'The open string'}. Did you play that one?`);
      show({ litString: s, marks: [{ string: s, fret: f, kind: 'hit', label: labelAt(s, f) }] });
      return buttons();
    }
    if (what === 'had') return answer(true, { self: true }, selfTime);
    if (what === 'missed') return answer(false, null, selfTime);
  }

  function onPress(svg: SVGSVGElement, fn: (el: SVGElement) => void) {
    const target = (e: Event) => (e.target as Element).closest<SVGElement>('.nk-press');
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
      const to = svg.querySelector<SVGElement>(el.dataset.s == null ? `.nk-press[data-f="${f}"]` : `.nk-press[data-s="${Number(el.dataset.s) + ds}"][data-f="${f}"]`);
      if (!to) return;
      e.preventDefault();
      el.setAttribute('tabindex', '-1');
      to.setAttribute('tabindex', '0');
      to.focus();
    });
  }
  onPress(boardSvg, (el) => {
    if (view !== 'question' || kind !== 'find') return;
    wakeAudio();
    started = true;
    const tapped = Number(el.dataset.f);
    const [s, f] = parse(current!);
    answer(tapped % 12 === f, tapped === 12 && f === 0 ? { twelfth: true } : { fret: tapped, name: nameAt(s, tapped) });
  });
  onPress(mapSvg, (el) => {
    wakeAudio();
    const s = Number(el.dataset.s);
    const f = Number(el.dataset.f);
    const r = engine.state.it[`${s}-${f % 12}`];
    sound(s, f);
    swing(mapSvg, geometry(mapDrawn), s, f);
    const history = !r
      ? "You haven't met this one yet."
      : `Right ${r.k} of ${plural(r.n, 'time')}${r.rt ? `, typically in ${seconds(r.rt)}` : ''}. ${engine.pending(`${s}-${f % 12}`) ? "It's in today's round." : `It comes back on ${dayName(r.due)}.`}`;
    $('map-say').textContent = `${nameAt(s, f)}, ${placeName(s, f)}. ${history}`;
  });

  addEventListener('keydown', (e) => {
    const on = e.target as HTMLElement;
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    // only for somebody who is at the question, not further down the page. Safari gives a button that was clicked no focus
    const { top, bottom } = $('low').getBoundingClientRect();
    if (!practice.contains(on) && !(on === document.body && bottom > 0 && top < innerHeight)) return;
    if (view === 'question' && kind === 'name' && /^[a-g]$/i.test(e.key)) {
      wakeAudio();
      const pc = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }[e.key.toLowerCase()]!;
      answerName(e.shiftKey ? (pc + 1) % 12 : pc);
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
    sound(1, 0);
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
    title = '';
    paused = false;
    hush();
    askReset(false);
    reset.focus();
    keep();
    onPause();
    paint();
    home();
  });

  $('backup').addEventListener('click', () => {
    const name = downloadBackup(engine.state, engine.today);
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
      say("That file isn't a trainer backup. Choose the .json file that Save a backup made.");
      return;
    }
    const { state, restored } = mergeBackup(engine.state, backup);
    engine.state = state;
    keep();
    engine.run = null;
    engine.lesson = null;
    hush();
    fields();
    paint();
    say(restored ? `Restored ${plural(restored, 'spot')} from the backup.` : 'Everything in that backup is already here, or older than what is here.');
    paused = false;
    title = '';
    home();
  });

  // a page left open overnight moves on to the new day
  const checkDay = () => {
    if (engine.world.day() !== engine.today && ['done', 'start'].includes(view)) {
      title = '';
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
  /** Takes over progress from another tab or device, and keeps the question on screen here if it still makes sense. */
  function takeOver(state: Saved) {
    const turned = state.set.hand !== settings().hand;
    engine.state = state;
    fields();
    if (turned) show(board);
    paint();
    const known = !!current && !!engine.state.it[current];
    const erased = !engine.met().length;
    if (erased) {
      hush();
      engine.lesson = null;
      title = '';
      paused = false;
    }
    const outOfDate = view === 'intro' ? known : ['question', 'self', 'right', 'miss'].includes(view) ? !known : view === 'start' || view === 'done' || erased;
    if (outOfDate) home();
    else status();
  }
  addEventListener('storage', (e) => {
    if (e.key !== place || !e.newValue) return;
    takeOver(load(place));
    onChange(); // the other tab may be closed before it saves
  });

  let width = 0; // of #practice: the necks' own boxes won't do, because one of them is put away between rounds
  new ResizeObserver(() => {
    if (practice.clientWidth === width) return;
    const first = !width;
    width = practice.clientWidth;
    if (first) return; // already drawn at this width
    showMap();
    fitAsk();
    if (practice.classList.contains('resting')) return;
    show(board);
    fit();
    giveFocus();
  }).observe(practice);
  let height = innerHeight;
  addEventListener('resize', () => {
    // a phone browser's bars sliding in and out don't count
    if (Math.abs(innerHeight - height) > 100) {
      height = innerHeight;
      fit();
    }
  });
  void document.fonts?.ready.then(fit);

  fields();
  paint();
  keepHere();
  home();

  return {
    state: () => engine.state,
    adopt(theirs) {
      // answers given while it was on its way count too
      const merged = mergeDevices(engine.state, theirs);
      if (isSame(merged, engine.state)) return;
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
