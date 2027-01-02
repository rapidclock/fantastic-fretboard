/**
 * The page. Each skill is by itself, and has two ways to go:
 *
 * Learn leads. It brings a new sound, asks about it and about what is due, and
 * says when it is enough for today.
 * Practice follows. They pick from what they have learned, and how much of it.
 *
 * Both have the same screen: a line that says what comes, Start, and the list
 * of all sounds. Only what is in them changes.
 */
import { keepInAddress } from '../address';
import { preloadAll } from '../audio';
import type { Saved } from '../trainer/engine';
import type { Kept, KeptOptions } from '../trainer/keep';
import { isSame, load, mergeDevices, placesOf, save } from '../trainer/storage';
import type { SyncResult } from '../trainer/sync';
import { ByEar } from './by-ear';
import { Chords } from './chords';
import type { Drill, Page, Part, Stand, Verdict } from './drill';
import { facts } from './facts';
import { Intervals } from './intervals';
import { degreeOfNumeral, itemOf, MINOR, SKILLS, skillOf, type Item, type Skill } from './items';
import { List } from './list';
import { Memory, type Course, type Run } from './memory';
import { Microphone } from './microphone';
import { Progressions } from './progressions';
import { eachSkill, type SkillId } from './saved';
import { Scales } from './scales';
import { aroundSound, hush, isPlaying } from './sound';
import { Strip } from './strip';

type Way = 'learn' | 'practice';
type View = 'start' | 'intro' | 'step' | 'question' | 'right' | 'miss' | 'end' | 'done';
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const html = document.documentElement;
const plural = (n: number, { one, many }: Skill) => `${n} ${n === 1 ? one : many}`;
const list = (all: readonly string[]) => (all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)}` : all[0]);
/** "Jan 12" */
const onDay = (day: string) => new Date(`${day}T12:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

/** An exercise in the address: "chord-types". */
const wordOf = ({ name }: Skill): string => name.toLowerCase().replaceAll(' ', '-');

const TURNING_ON = 'Turning the microphone on.';

export function startEarTraining({ state, place, onChange, onPause }: KeptOptions): Kept {
  /* ---- what this person knows ---- */
  let all = state;
  const drills: Record<SkillId, Drill> = { intervals: new Intervals(), chords: new Chords(), progressions: new Progressions(), scales: new Scales(), play: new ByEar() };
  const courses = eachSkill((id): Course => ({ order: skillOf(id).items.map((item) => item.id), first: skillOf(id).first, askable: drills[id].askable ?? (() => true) }));
  const memories = eachSkill((id) => new Memory(all.ear[id], courses[id]));
  /** How often two sounds were taken for each other, since the page was opened. */
  const mixed = new Map<string, number>();

  let skill = SKILLS[0];
  let drill = drills.intervals;
  let memory = memories.intervals;
  let way: Way = 'learn';
  let view: View = 'start';
  let current = '';
  /** Goes up with every step, so that what was waited for before it no longer counts. */
  let turn = 0;
  /** Answers count once the sound in question has been heard. */
  let armed = false;
  /** They stopped in the middle of today's part of Learn. */
  let paused = false;
  /** The stage is put away between rounds. */
  let resting = true;

  /** A sound in the middle of a line: "3", "perfect 4th", "Minor 7", "Dorian". */
  const inWords = ({ small, name }: Item): string => (skill.id === 'intervals' ? small! : name.replace(/^an? /, ''));

  /* ---- what they picked for Practice ---- */
  /** The sounds of each skill. Nothing here means all that they have learned, and what they still learn joins in. */
  const picked: Partial<Record<SkillId, string[]>> = {};
  /** Questions in a round, 0 for no limit. */
  let amount = 10;
  /** Chords in a row. */
  let row = 2;
  /** What there is to pick from: all that was learned, unless it would stand alone. */
  function ready(): string[] {
    const met = skill.order.filter((id) => memory.it[id]);
    return met.filter((id) => memory.course.askable(id, met));
  }
  const picks = (): string[] => ready().filter((id) => picked[skill.id]?.includes(id) ?? true);
  /** One that has no other to be told from. */
  const alone = (all: readonly string[]): string | undefined => all.find((id) => !memory.course.askable(id, all));

  /* ---- words ---- */
  /** A question stays on one line: a glance has to be enough. */
  function fit(): void {
    const line = $('ask');
    line.style.removeProperty('--fit');
    if (!line.classList.contains('about')) return;
    const fits = line.clientWidth / line.scrollWidth;
    if (fits < 1) line.style.setProperty('--fit', String(Math.max(0.55, fits * 0.99)));
  }
  function ask(what: string | Part[]): void {
    const about = typeof what !== 'string';
    $('ask').className = about ? 'about' : '';
    $('ask').replaceChildren(
      ...(about ? what : [{ text: what } as Part]).flatMap(({ text, look, tight }, i) => {
        const space = i && !tight ? ' ' : '';
        if (!look) return [space, text];
        const el = document.createElement('span');
        el.className = look === 'key' ? 'the-key' : look === 'name' ? 'the-name' : `the-sound iv ${look.tint}`;
        el.textContent = text;
        return [space, el];
      }),
    );
    fit();
  }
  /** Where things stand: whether there is something to listen to, or it is their turn, or how it went. */
  const TAGS: Record<Stand, string> = { listen: 'Listen', turn: 'Your turn', right: 'Right', wrong: 'Not quite', shown: 'Here it is' };
  function stand(what: Stand | null, text = what ? TAGS[what] : ''): void {
    $('stand').hidden = !what;
    if (!what) return;
    $('stand').className = `is-${what}`;
    $('stand').lastElementChild!.textContent = text;
  }
  const sub = (text: string, told = false): void => {
    $('sub').textContent = text;
    $('sub').classList.toggle('is-told', told);
  };
  const tip = (text: string): void => {
    $('tip').innerHTML = text;
  };

  /* ---- buttons ---- */
  interface Button {
    text: string;
    act: () => void;
    go?: boolean;
    off?: boolean;
  }
  /** The same buttons are used again, so that one that has the focus keeps it. */
  function controls(...all: Button[]): void {
    const host = $('actions');
    const lost = host.contains(document.activeElement) && [...host.children].indexOf(document.activeElement!) >= all.length;
    while (host.children.length > all.length) host.lastElementChild!.remove();
    all.forEach(({ text, act, go, off }, i) => {
      const button = (host.children[i] as HTMLButtonElement | undefined) ?? host.appendChild(Object.assign(document.createElement('button'), { type: 'button' }));
      button.className = `btn${go ? ' go' : ''}`;
      button.textContent = text;
      button.onclick = act;
      button.disabled = !!off;
    });
    if (lost) (host.firstElementChild as HTMLElement | null)?.focus({ preventScroll: true });
    status();
  }
  /** One more day's worth of new ones. */
  function more(): Button[] {
    const size = memory.lessonSize();
    return size ? [{ text: `Learn ${size} more`, act: () => (memory.startLesson(), keep(), next()) }] : [];
  }
  /** Two that were taken for each other more than once. */
  function apart(): Button[] {
    const [pair, times] = [...mixed].filter(([key]) => key.startsWith(`${skill.id}|`)).sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
    const only = pair.split('|').slice(1);
    // no second button for what Go again does
    if (times < 2 || (way === 'practice' && only.join() === picks().join())) return [];
    return [{ text: `Practice ${list(only.map((id) => inWords(itemOf(skill, id))))}`, act: () => (mixed.delete(pair), setWay('practice'), (picked[skill.id] = only), run()) }];
  }
  function buttons(): void {
    const go = true;
    switch (view) {
      case 'start':
      case 'end':
        if (way === 'learn') return controls({ text: paused ? 'Continue' : 'Start', go, act: next });
        if (!ready().length) return controls({ text: 'Go to Learn', go, act: () => turnTo('learn') });
        return controls({ text: view === 'end' ? 'Go again' : 'Start', go, act: () => run(), off: !picks().length || !!alone(picks()) }, ...(view === 'end' ? apart() : []));
      case 'intro': {
        // one alone can't be asked about: the next one comes first
        const alone = !memory.course.askable(current, [...memory.met(), current]);
        return controls({ text: alone ? 'Next' : drill.lesson?.(current).go ?? 'Got it, test me', go, act: () => meet(false) }, { text: skill.id === 'play' ? 'I can do this' : 'I know this one', act: () => meet(true) });
      }
      case 'step':
        return controls({ text: 'Try it', go, act: next });
      case 'question':
        return controls({ text: 'I don’t know', act: () => answer(null) }, ...(!drill.hear ? [] : microphone.wanted ? [{ text: 'Stop listening', act: () => microphone.stop() }] : microphone.canHear ? [{ text: 'Use microphone', act: () => microphone.start() }] : []));
      case 'miss':
        return controls({ text: 'Next', go, act: next });
      case 'right':
        return drill.byHand ? controls({ text: 'Next', go, act: next }) : status();
      case 'done': {
        const [two] = apart();
        return controls({ ...(two ?? { text: 'Practice', act: () => turnTo('practice') }), go }, ...more());
      }
    }
  }
  /** The Stop button, and the counter beside the buttons. */
  function status(): void {
    html.dataset.view = view;
    $('stop').hidden = resting;
    $('choices').hidden = !resting || way === 'learn' || !ready().length;
    const n = memory.left();
    const { run } = memory;
    // on a phone only "3 of 10"
    $('left').className = `small soft${run ? ' is-run' : ''}`;
    $('left').innerHTML = resting
      ? ''
      : run
        ? view === 'question' || view === 'step' ? `<span>Question </span>${run.done + 1}${run.n ? ` of ${run.n}` : ''}` : `${run.done}${run.n ? ` of ${run.n}` : ''}<span> done, ${run.ok} right</span>`
        : n ? `${plural(n, skill)} to go${memory.lesson ? '' : ' today'}` : '';
    // the line has another width now
    fit();
  }

  /* ---- the answers ---- */
  const answers = (): string[] => drill.answers?.() ?? skill.order.filter((id) => page.known().includes(id));
  function keys(): void {
    const host = $('keys');
    const on = !!drill.keys && view !== 'intro' && view !== 'step';
    const ids = on ? answers() : [];
    const more = view === 'intro' ? itemOf(skill, current).facts : undefined;
    $('facts').hidden = !more;
    $('facts').innerHTML = more ? facts(itemOf(skill, current)) : '';
    $('board').className = on ? drill.keys! : more ? 'beside' : '';
    host.hidden = !on;
    host.dataset.skill = skill.id;
    host.style.setProperty('--count', String(ids.length));
    host.dataset.count = String(ids.length);
    host.dataset.size = ['s', 'm', 'l', 'xl'][Math.ceil(ids.length / 3) - 1];
    host.replaceChildren(...ids.map((id) => {
      const { label, small, tint, feel } = itemOf(skill, id);
      const second = drill.small?.(id) ?? small;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `key${tint ? ` iv ${tint}` : ''}`;
      button.dataset.id = id;
      button.innerHTML = `<b>${label}</b>${second ? `<small>${second}</small>` : ''}${feel ? `<em>${feel}</em>` : ''}`;
      button.onclick = () => press(id);
      return button;
    }));
  }
  let marked = 0;
  const keyOf = (id: string) => $('keys').querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`);
  function mark(wanted: string, chosen: string | null): void {
    for (const key of $('keys').querySelectorAll('.is-right, .is-wrong')) key.classList.remove('is-right', 'is-wrong');
    keyOf(wanted)?.classList.add('is-right');
    if (chosen && chosen !== wanted) keyOf(chosen)?.classList.add('is-wrong');
  }
  /** A press on a key or a step: an answer while a question waits, and a sound to compare once it has been answered. */
  function press(id: string, at?: number): void {
    if (view === 'question') return answer(id, at);
    if (view === 'intro') return void drill.teach(current);
    if (view === 'miss' || (view === 'right' && drill.byHand)) void drill.compare(id, at);
  }

  /* ---- a round ---- */
  const rights = (one: Memory): number => Object.values(one.it).reduce((sum, { k }) => sum + k, 0);
  const strip = new Strip($('strip'));
  const page: Page = {
    press,
    strip,
    known: () => memory.run?.only ?? memory.met(),
    right: () => rights(memory),
    row: () => (memory.run ? row : null),
    heard: () => arm(true),
    done: (right) => view === 'question' && skill.id === 'play' && judged(right ? 'right' : 'wrong', null),
    say: (text) => sub(text, true),
    isLefty: () => all.set.hand === 'l',
  };

  /* ---- their own guitar ---- */
  const microphone = new Microphone(place, {
    plays: () => isPlaying() || !armed,
    rings: () => (view === 'question' && armed ? drill.rings?.() ?? null : null),
    heard: (note, early) => drill.hear!(note, early),
    say(what, own) {
      if (view !== 'question') return;
      const how = drill.how(microphone.wanted);
      // by itself it says nothing over an answer
      if (!own && $('sub').classList.contains('is-told')) return;
      sub({
        'turning-on': TURNING_ON,
        later: 'The microphone comes on when the sound is over.',
        on: own ? `Listening. ${how} Any string is fine.` : how,
        off: `Stopped listening. ${how}`,
        refused: 'The microphone is not available. Allow it in your browser to use it. You can still press the frets here.',
        busy: 'The microphone can’t be used right now. You can still press the frets here.',
        'turned-off': 'The microphone was turned off. You can still press the frets here.',
      }[what]);
    },
    changed() {
      $('ear-on').hidden = !microphone.isOn;
      if (view === 'question') buttons();
    },
  });
  // never on while the page plays, or it would hear the page
  aroundSound(() => microphone.rest(), () => microphone.back());
  function arm(on: boolean): void {
    armed = on;
    html.classList.toggle('waiting', !on && view === 'question');
    if (view === 'question') stand(on ? 'turn' : 'listen');
  }
  function rest(on: boolean): void {
    const wasOn = !resting;
    $('practice').classList.toggle('resting', on);
    // before a picture is drawn, as it fills the window
    html.classList.toggle('practicing', !on);
    resting = on;
    if (on) {
      onPause();
      microphone.rest();
      hush();
      arm(false);
      strip.show([]);
      $('stage').replaceChildren();
      $('keys').replaceChildren();
      $('facts').hidden = true;
      $('board').className = '';
      stand(null);
      memory.rest();
      listAll();
    } else if (!wasOn) {
      $('so-far').hidden = true;
      $('stage').className = `is-${skill.id}`;
      drill.open($('stage'), page);
      scrollTo(0, 0);
    }
  }
  function next(): void {
    const { run } = memory;
    if (run?.n && run.done >= run.n) return finish();
    turn++;
    paused = false;
    const hadFocus = $('keys').contains(document.activeElement); // the keys are made anew
    const chosen = memory.next();
    if (chosen.view === 'done') {
      memory.lesson = null;
      return home();
    }
    view = chosen.view;
    current = chosen.id;
    rest(false);
    arm(false);
    tip('');
    const step = view === 'question' ? drill.step?.() : null;
    if (step) {
      view = 'step';
      keys();
      stand('listen', step.tag);
      ask(step.line!);
      sub(step.more!);
    } else if (view === 'intro') {
      const { label, small, tint } = itemOf(skill, current);
      keys();
      void drill.teach(current);
      const words = drill.lesson?.(current);
      stand('listen', words?.tag ?? 'Just listen');
      ask(words?.line ?? [{ text: `New ${skill.one}:` }, ...(tint ? [{ text: label, look: { tint } }, ...(skill.id === 'intervals' ? [{ text: small! }] : [])] : [{ text: label, look: 'name' } as Part])]);
      $('sub').innerHTML = words?.more ?? drill.hint?.(current) ?? itemOf(skill, current).hint;
    } else {
      void drill.ask(current);
      keys();
      ask(drill.question());
      sub(drill.how(microphone.wanted));
    }
    // off the button that was pressed: it says something else now, and the space bar is for hearing it again
    if (hadFocus || $('actions').contains(document.activeElement)) $('ask').focus({ preventScroll: true });
    buttons();
  }
  function meet(known: boolean): void {
    memory.meet(current, known);
    keep();
    next();
  }
  function again(): void {
    if (['intro', 'step', 'question', 'miss'].includes(view) || (view === 'right' && drill.byHand)) void drill.again();
  }
  function answer(id: string | null, at?: number): void {
    if (view !== 'question' || !armed) return;
    const { verdict, wanted } = drill.judge(id);
    mark(wanted, id);
    if (verdict !== 'part-right' && verdict !== 'part-wrong') judged(verdict, id, at);
    else {
      ask(drill.question());
      sub(drill.how(), true);
    }
    if (!drill.slips) return;
    // the mark of one bar is gone after a moment
    const mine = ++marked;
    setTimeout(() => mine === marked && mark('', null), 600);
  }
  /** "It's minor, not major." */
  function itIs(id: string, not: string | null): Part[] {
    const [, article, rest] = /^(an? )?(.+)$/.exec(itemOf(skill, id).name)!;
    return [{ text: `It’s ${article ?? ''}`.trim() }, { text: rest, look: 'name' }, { text: `${not ? `, not ${itemOf(skill, not).name}` : ''}.`, tight: true }];
  }
  function judged(verdict: Verdict, chosen: string | null, at?: number): void {
    const mine = ++turn;
    microphone.rest();
    const ok = verdict === 'right';
    const { right, wrong } = drill.slips?.() ?? { right: ok ? [current] : [], wrong: ok ? [] : [{ asked: current, chosen }] };
    // what is always given isn't learned
    const isLearned = (id: string | null): id is string => !!id && !!memory.it[id];
    for (const id of right.filter(isLearned)) memory.grade(id, true);
    for (const slip of wrong) {
      if (!isLearned(slip.asked)) continue;
      memory.grade(slip.asked, false);
      if (!isLearned(slip.chosen)) continue;
      const pair = [skill.id, ...skill.order.filter((id) => id === slip.asked || id === slip.chosen)].join('|');
      mixed.set(pair, (mixed.get(pair) ?? 0) + 1);
    }
    memory.count(ok, wrong.map(({ asked }) => asked));
    keep();
    view = ok ? 'right' : 'miss';
    arm(true);
    const played = ok ? drill.right() : drill.wrong(chosen, at);
    const words = drill.told?.();
    stand(words?.stand ?? (ok ? 'right' : chosen ? 'wrong' : 'shown'), words?.tag);
    ask(words?.line ?? itIs(current, chosen === current ? null : chosen));
    $('sub').innerHTML = words?.more ?? (ok ? '' : drill.hint?.(current) ?? itemOf(skill, current).hint);
    $('sub').classList.remove('is-told');
    if (ok && !drill.byHand) {
      for (const button of $('actions').querySelectorAll('button')) button.disabled = true;
      void played.then(() => mine === turn && next());
    }
    buttons();
  }

  /* ---- between rounds ---- */
  function home(): void {
    turn++;
    memory.refreshDay();
    memory.run = null;
    tip('');
    return way === 'learn' ? learn() : practice();
  }
  function learn(): void {
    const due = memory.owed().length;
    const fresh = memory.newLeft();
    if (!due && !fresh) return done();
    view = 'start';
    if (!memory.met().length && !paused) {
      ask(skill.promise);
      sub(skill.start);
    } else {
      ask(paused ? 'Stopped for now' : 'Ready for today?');
      sub(`${[due ? `${plural(due, skill)} to bring back` : '', fresh ? `${fresh} new` : ''].filter(Boolean).join(' and ')}.`);
    }
    rest(true);
    buttons();
  }
  function done(): void {
    view = 'done';
    const n = memory.dueTomorrow();
    ask('Done for today');
    // or the day on which the next ones do
    const days = memory.met().map((id) => memory.back(id)).sort();
    const many = n || days.filter((day) => day === days[0]).length;
    sub(`${plural(many, skill)} come${many === 1 ? 's' : ''} back ${n ? 'tomorrow' : `on ${onDay(days[0])}`}.`);
    tip(n ? `Sleep on it, and let ${n === 1 ? 'that' : 'those'} be the first thing you ${skill.id === 'play' ? 'play' : 'hear'}.` : '');
    rest(true);
    buttons();
  }
  /** What was picked, or how the round went that is over. */
  function practice(over?: Run): void {
    view = over ? 'end' : 'start';
    const free = ready();
    const own = picks();
    const single = alone(own);
    if (!free.length) {
      ask('Nothing to practice yet');
      sub(`Learn a few ${skill.many} first. Then you practice them here.`);
    } else if (over) {
      ask(`${over.ok} of ${over.done} right`);
      sub(wentWrong(over.miss));
    } else if (own.length < 2 && (single || !own.length)) {
      ask(`Pick at least ${skill.id === 'play' ? 'one' : 'two'}`);
      sub(skill.id === 'play' ? '' : 'It takes two to tell them apart.');
    } else if (single) {
      ask('Pick one more');
      sub(`${itemOf(skill, single).label} is the only one in a ${MINOR.includes(single) ? 'minor' : 'major'} key. Pick another one there, or take it out.`);
    } else {
      ask(`Practice ${plural(own.length, skill)}`);
      const left = memory.met().find((id) => !free.includes(id));
      sub(own.length < free.length ? 'Only what you picked comes up.' : left ? `${itemOf(skill, left).label} joins in once you know another chord in a ${MINOR.includes(left) ? 'minor' : 'major'} key.` : 'All you’ve learned so far, nothing new.');
    }
    rest(true);
    buttons();
  }
  /** What was missed, and when Learn asks for it. */
  function wentWrong(miss: readonly string[]): string {
    if (!miss.length) return 'Nothing missed.';
    // the home chord is always given, so it isn't learned, and Learn has nothing to bring back there
    const own = miss.filter((id) => memory.it[id]);
    const hasHome = own.length < miss.length;
    const names = own.slice(0, 3).map((id) => inWords(itemOf(skill, id)));
    const what = `Missed: ${list([...names, ...(own.length > 3 ? [`${own.length - 3} more`] : []), ...(hasHome ? ['the home chord'] : [])])}.`;
    if (!own.length) return what;
    // one that was due and that they got right after all comes back later, as in Learn
    const days = [...new Set(own.map((id) => memory.back(id)))];
    const when = days.length > 1 ? '' : days[0] === memory.today ? ' today' : days[0] === memory.world.day(1) ? ' tomorrow' : '';
    const [it, they] = skill.id === 'play' ? ['That level', 'Those levels'] : ['It', 'They'];
    const who = !hasHome ? (own.length > 1 ? they : it) : own.length > 3 ? 'All but the home chord' : list(names);
    return `${what} ${who} ${own.length > 1 ? 'come' : 'comes'} back in Learn${when}.`;
  }
  function run(n = amount, only: readonly string[] = picks()): void {
    memory.start(n, only);
    next();
  }
  function stop(): void {
    if (!memory.run) {
      memory.lesson = null;
      paused = true;
      return home();
    }
    finish();
  }
  function finish(): void {
    const over = memory.run!;
    memory.run = null;
    turn++;
    practice(over.done ? over : undefined);
  }

  /* ---- the list of all sounds ---- */
  const far = new List($('gallery'), (id) => (way === 'learn' ? hear(id) : pickOnly(picks().includes(id) ? picks().filter((one) => one !== id) : [...picks(), id])));
  function hear(id: string): void {
    const mine = ++turn;
    const item = itemOf(skill, id);
    const r = memory.it[id];
    far.light(id);
    void drill.sample(id).then(() => mine === turn && far.light(null));
    const back = r && memory.back(id);
    const history = !r ? 'You haven’t met this one yet.' : `${r.n ? `Right ${r.k} of ${r.n} time${r.n === 1 ? '' : 's'}.` : 'Not asked yet.'} ${back > memory.today ? `It comes back on ${onDay(back)}.` : 'It comes back today.'}`;
    $('far-say').innerHTML = item.facts ? `<b>${item.label}.</b> ${facts(item)} <span>${history}</span>` : `<b>${skill.id === 'progressions' ? item.label : capital(inWords(item))}.</b> ${item.hint} <span>${history}</span>`;
  }
  function pickOnly(only: string[]): void {
    if (only.length === ready().length) delete picked[skill.id];
    else picked[skill.id] = only;
    practice();
  }
  $('pick-all').onclick = () => pickOnly(ready());
  $('pick-none').onclick = () => pickOnly([]);
  function listAll(): void {
    const isPractice = way === 'practice';
    const free = ready();
    const own = picks();
    $('so-far').hidden = isPractice && !free.length;
    $('far-title').textContent = isPractice ? 'Pick what to practice' : `Your ${skill.many} so far`;
    $('legend').hidden = isPractice;
    $('pick').hidden = !isPractice;
    $('per').parentElement!.hidden = isPractice;
    far.show(skill, (id) => (!isPractice ? memory.stateOf(id) : own.includes(id) ? 'picked' : free.includes(id) ? 'free' : memory.it[id] ? 'alone' : 'later'));
    const unmet = skill.items.length - memory.met().length;
    $('far-say').textContent = !isPractice ? `Press ${/^[aeiou]/.test(skill.one) ? 'an' : 'a'} ${skill.one} to hear it.` : unmet ? `The ${unmet === 1 ? 'dashed one comes' : 'dashed ones come'} in Learn.` : '';
    const count = { unmet: 0, met: 0, locked: 0 };
    for (const { id } of skill.items) count[memory.stateOf(id)]++;
    for (const [state, n] of Object.entries(count)) $(`count-${state}`).textContent = String(n);
    $('per-what').textContent = `New ${skill.many} a day`;
    $<HTMLSelectElement>('per').value = String(memory.per);
    $('rows').hidden = skill.id !== 'progressions';
  }

  /* ---- saving ---- */
  let online: SyncResult = 'saved';
  /** False when the browser refuses to keep a copy, as in some private windows. */
  let kept = true;
  /** Saving is only worth a word when something is wrong with it. */
  function sayHowSaved(): void {
    const isRefused = online === 'refused';
    const words = online === 'saved' ? '' : `${isRefused ? 'This account can’t save online anymore.' : 'Your account can’t be reached right now.'} ${
      !kept ? 'This browser is not keeping your progress either, so it will be gone when you close this page.'
      : isRefused ? 'Your progress is still in this browser. To keep it, save a backup in the Fretboard Trainer.'
      : 'Your progress is kept in this browser, and goes to your account once the connection is back.'
    }`;
    // read aloud when it changes, so leave it alone when it doesn't
    if ($('save-note').textContent !== words) $('save-note').textContent = words;
  }
  function keep(): void {
    kept = save(place, all);
    sayHowSaved();
    onChange();
  }
  /** Takes over progress from another tab or device. What is on the screen stays, where it still makes sense. */
  function takeOver(state: Saved): void {
    all = state;
    for (const { id } of SKILLS) memories[id].state = all.ear[id];
    const isKnown = !!memory.it[current];
    if (resting ? view !== 'end' : view === 'intro' ? isKnown : !isKnown && view !== 'step') return home();
    if (resting) listAll();
    buttons();
  }
  addEventListener('storage', (e) => {
    if (!e.key || !e.newValue || !placesOf(place).includes(e.key)) return;
    takeOver(load(place));
    onChange(); // the other tab may be closed before it saves
  });

  /* ---- the switches and the keyboard ---- */
  const checked = (name: string, value: string): void => {
    for (const input of document.querySelectorAll<HTMLInputElement>(`[name="${name}"]`)) input.checked = input.value === value;
  };
  const onSwitch = (name: string, act: (value: string) => void): void => {
    for (const input of document.querySelectorAll<HTMLInputElement>(`[name="${name}"]`)) input.onchange = () => act(input.value);
  };
  function enter(id: SkillId): void {
    memory.run = null;
    memory.lesson = null;
    skill = skillOf(id);
    drill = drills[id];
    memory = memories[id];
    paused = false;
    checked('skill', id);
    html.dataset.skill = id;
    home();
  }
  /** Sets the switch. */
  function setWay(to: Way): void {
    way = to;
    paused = false;
    checked('way', to);
    html.dataset.way = to;
  }
  function turnTo(to: Way): void {
    setWay(to);
    home();
  }
  const inAddress = (): Skill | undefined => SKILLS.find((one) => `#${wordOf(one)}` === location.hash);
  onSwitch('skill', (value) => {
    enter(value as SkillId);
    keepInAddress(() => `#${wordOf(skill)}`);
  });
  addEventListener('hashchange', () => {
    const to = inAddress(); // the link that skips to the content has its own
    if (to && to !== skill) enter(to.id);
  });
  // the Back button can bring the page back as it was, without what was learned on another one since
  addEventListener('pageshow', (e) => {
    if (!e.persisted) return;
    takeOver(mergeDevices(all, load(place)));
    onChange();
  });
  onSwitch('way', (value) => turnTo(value as Way));
  onSwitch('amount', (value) => (amount = Number(value)));
  onSwitch('row', (value) => (row = Number(value)));
  $('again').onclick = $('again-low').onclick = again;
  $('stop').onclick = stop;
  $('per').onchange = () => {
    memory.per = Number($<HTMLSelectElement>('per').value);
    keep();
    home();
  };
  /*
   * What is pressed gives its place to something else at once. The second half of
   * a double click or double tap would press that, and so would a key that is
   * held down.
   */
  const practicing = $('practice');
  let pressed = { at: -1e4, x: 0, y: 0 };
  practicing.addEventListener('click', (e) => {
    const on = e.target as Element;
    if (!e.detail || on.closest('#again, #again-low')) return; // 0 is a key
    const at = performance.now();
    if (at - pressed.at < 500 && Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) < 30) {
      e.preventDefault(); // a switch is a label, which passes a click on by itself
      return e.stopPropagation();
    }
    if (on.closest('button, .nk-press')) pressed = { at, x: e.clientX, y: e.clientY }; // one that just misses may be made good at once
  }, true);
  practicing.addEventListener('keydown', (e) => {
    if (!e.repeat || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    e.stopPropagation();
  }, true);
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    const on = e.target as HTMLElement;
    // only for somebody who is at the question, not in the menu or further down the page. Safari gives a button that was clicked no focus
    if (!practicing.contains(on) && (on !== document.body || practicing.getBoundingClientRect().bottom < 0)) return;
    const busy = on.matches('button:focus-visible, svg :focus');
    if (e.code === 'Space' && !busy && !on.matches('input:focus-visible') && !resting) {
      e.preventDefault();
      return again();
    }
    if (e.key === 'Enter' && !$('actions').contains(on) && (!busy || (on.closest('#board') && view !== 'question'))) {
      const go = $('actions').querySelector<HTMLElement>('.go:enabled');
      if (!go) return;
      e.preventDefault();
      return go.click();
    }
    if (e.key === 'Escape' && !$('stop').hidden) return stop();
    const digit = /^(?:Digit|Numpad)(\d)$/.exec(e.code)?.[1];
    if (!digit || resting || skill.id === 'play') return;
    const ids = answers();
    const id = skill.id === 'progressions'
      ? ids.find((one) => degreeOfNumeral(one).replace('♭', '') === digit)
      : skill.id === 'intervals'
        ? ids.find((one) => (e.shiftKey ? one === `m${digit}` || (digit === '4' && one === 'TT') : one === `M${digit}` || one === `P${digit}`))
        : ids[Number(digit) - 1];
    if (id) press(id);
  });
  let wide = innerWidth;
  addEventListener('resize', () => {
    if (wide !== innerWidth) fit();
    wide = innerWidth;
  });
  void document.fonts?.ready.then(fit);

  // a page left open overnight moves on to the new day
  const checkDay = (): void => {
    if (memory.world.day() === memory.today || !resting || view === 'end') return;
    paused = false;
    home();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return microphone.rest(); // it is never on while nobody sees the page
    checkDay();
    if (!isPlaying()) microphone.back();
  });
  addEventListener('focus', checkDay);
  setInterval(checkDay, 30_000);

  for (const { id } of SKILLS) drills[id].resume?.(rights(memories[id]));
  kept = save(place, all);
  enter((inAddress() ?? SKILLS[0]).id);
  void preloadAll();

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
      online = result;
      sayHowSaved();
    },
  };
}
