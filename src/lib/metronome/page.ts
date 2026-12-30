/** The Metronome page. */
import { openGate } from '../account/gate';
import { Preferences } from '../account/preferences';
import { BarView } from './bar-view';
import { degreesOf, turnable } from './dial';
import { clampTempo, countedNotes, groupings, meterOf, spokenNote, TEMPO, tempoName, type Bottom } from './meter';
import { drawCounted, drawFigure } from './notes';
import * as pattern from './pattern';
import { canSwing, figuresFor, fromText, grooveOf, GROOVES, isEdited, SWING, toText, usual, type Kind, type State } from './pattern';
import { Player } from './player';
import type { Program } from './sequencer';
import { clickSounds, drumSounds, type ClickSound } from './sounds';
import { Taps } from './tap';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const NOW = 'metronome.now';
const SAVED = 'metronome.saved';
const VOLUME = 'metronome.volume';
const PRACTICE = 'metronome.practice';
/** An account holds 9,000 characters for all pages together, so saved ones may take up this much. */
const MOST_SAVED = 3000;
const KEEP_AFTER = 1500;

type Saved = [name: string, text: string][];
export function readSaved(text: string): Saved {
  try {
    const all = JSON.parse(text) as unknown;
    return Array.isArray(all) ? (all as unknown[]).filter((one): one is [string, string] => Array.isArray(one) && one.length === 2 && one.every((x) => typeof x === 'string') && !!fromText(one[1])) : [];
  } catch {
    return [];
  }
}

const TABS = ['tempo', 'sign', 'pattern', 'practice', 'saved'] as const;
type Tab = (typeof TABS)[number];

function start(kept: Preferences): void {
  let state: State = fromText(kept.get(NOW, '')) ?? usual();
  let saved = readSaved(kept.get(SAVED, '[]'));
  const tapped = new Taps();
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  // the layouts, with the same widths and heights as in the styles
  const phone = matchMedia('(max-width: 43.75em) and (min-height: 31.26em), (max-width: 34.99em)');
  const onSide = matchMedia('(min-width: 35em) and (max-height: 31.25em)');
  const roomy = matchMedia('(min-width: 100em) and (min-height: 57.5em)');
  const low = matchMedia('(max-height: 46em)');
  const volume = $<HTMLInputElement>('volume');
  volume.value = String(kept.get(VOLUME, 80));
  /** A phone has no slider here, only its own buttons, so what was set on a computer must not keep it silent. */
  const loudness = () => (volume.getClientRects().length ? Number(volume.value) / 100 : 1);
  const player = new Player(
    loudness(),
    (rate, clips) => {
      if (state.kind === 'drums' || state.kind === 'clave') return drumSounds(grooveOf(state.from)!.drums, rate, clips);
      const [loud, medium, soft] = clickSounds(state.sound, rate, clips);
      return state.kind === 'poly' ? [medium, loud] : [loud, medium, soft];
    },
    (silent) => {
      stop();
      $('trouble').hidden = !silent;
    },
  );
  const view = new BarView($('bar'), (beat, step, lane) => set(pattern.withStep(state, beat, step, lane)), () => calm.matches, () => low.matches);

  /* Practice */

  const number = (id: string) => {
    const input = $<HTMLInputElement>(id);
    return Math.min(Number(input.max), Math.max(Number(input.min), Math.round(Number(input.value)) || Number(input.min)));
  };
  const isOn = (id: string) => $<HTMLInputElement>(id).checked;
  const FIELDS = ['faster-from', 'faster-to', 'faster-add', 'faster-every', 'gap-play', 'gap-rest', 'timer-minutes', 'timer-bars'];
  const DRILLS = ['faster', 'gap', 'timer'];
  /** In this order in the account. The last two came later, so older ones end before them. */
  const SWITCHES = [...DRILLS, ...FIELDS.slice(0, 7), 'by-bars', 'timer-bars'];
  function keepPractice() {
    kept.set(PRACTICE, SWITCHES.map((id) => (FIELDS.includes(id) ? number(id) : Number(isOn(id)))).join(' '));
  }
  function readPractice() {
    const values = kept.get(PRACTICE, '').split(' ').map(Number);
    if ([SWITCHES.length - 2, SWITCHES.length].includes(values.length) && values.every(Number.isFinite))
      values.forEach((value, i) => {
        const input = $<HTMLInputElement>(SWITCHES[i]);
        if (!FIELDS.includes(input.id)) return void (input.checked = !!value);
        input.value = String(value);
        input.value = String(number(input.id));
      });
    paintPractice();
  }
  const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
  function paintPractice() {
    const byBars = isOn('by-bars');
    $('timer-minutes').hidden = byBars;
    $('timer-bars').hidden = !byBars;
    const about: Record<string, string> = {
      faster: `${number('faster-from')} to ${number('faster-to')}, up ${number('faster-add')} every ${number('faster-every') === 1 ? 'bar' : `${number('faster-every')} bars`}`,
      gap: `Play ${number('gap-play')}, then ${number('gap-rest')} silent`,
      timer: `Stop after ${byBars ? many(number('timer-bars'), 'bar') : many(number('timer-minutes'), 'minute')}`,
    };
    for (const id of DRILLS) {
      $(`${id}-how`).hidden = !isOn(id);
      $(`${id}-about`).hidden = isOn(id);
      $(`${id}-about`).textContent = about[id];
    }
    const on = DRILLS.filter(isOn);
    $('practice-is').textContent = on.length ? 'On' : 'Off';
    $('practice-is').classList.toggle('is-on', on.length > 0);
    // what is on stays in sight, also when another tab is open
    resting = on.map((id) => (id === 'faster' ? `${number('faster-from')} to ${number('faster-to')}` : id === 'gap' ? 'Silent bars' : about.timer)).join(' · ');
    if (!player.playing) $('passed').textContent = resting;
  }
  /** What stands under the bar while nothing plays. */
  let resting = '';

  const program = (): Program => ({
    beats: pattern.beatsToPlay(state),
    ...(isOn('faster') && { faster: { add: number('faster-add'), every: number('faster-every'), to: number('faster-to') } }),
    ...(isOn('gap') && { gaps: { play: number('gap-play'), rest: number('gap-rest') } }),
    ...(isOn('timer') && (isOn('by-bars') ? { bars: number('timer-bars') } : { seconds: number('timer-minutes') * 60 })),
  });

  /* Playing */

  let began = 0;
  let frame = 0;
  /** When the timer was switched on, if that was later. */
  let timed = 0;
  async function go() {
    commit();
    if (isOn('faster')) setTempo(number('faster-from'));
    paintPlaying(true);
    began = timed = 0;
    $('trouble').hidden = true;
    if (!(await player.start(() => [program(), state.bpm]))) {
      paintPlaying(false);
      $('trouble').hidden = false;
      return;
    }
    cancelAnimationFrame(frame);
    if (!player.playing) return;
    frame = requestAnimationFrame(tick);
    // on a phone that lies on its side the bar goes away with the page
    if (onSide.matches) $('bar').scrollIntoView({ block: 'start', behavior: calm.matches ? 'auto' : 'smooth' });
  }
  function stop() {
    player.stop();
    cancelAnimationFrame(frame);
    view.rest();
    paintPlaying(false);
    keepSoon();
  }
  const toggle = () => (player.playing ? stop() : void go());
  function tick(now: number) {
    if (!player.playing) return;
    frame = requestAnimationFrame(tick);
    const heard = player.heard();
    if (!heard) return;
    const { place, phase } = heard;
    began ||= now;
    // the tempo that is heard, which a drill may have changed
    if (isOn('faster') && Math.round(place.bpm) !== state.bpm && now - touched > 400) {
      state = { ...state, bpm: Math.round(place.bpm) };
      paintTempo();
    }
    view.move(place.bar, place.beat, phase, place.silent, now);
    const timer = isOn('timer') && !isOn('by-bars');
    const seconds = timer ? Math.max(0, Math.ceil(number('timer-minutes') * 60 - (now - Math.max(began, timed)) / 1000)) : Math.floor((now - began) / 1000);
    const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}${timer ? ' left' : ''}`;
    const words = [time, `Bar ${place.bar + 1}`, place.left && `${many(place.left, 'bar')} left`, place.silent && 'Silent'].filter(Boolean).join(' · ');
    if ($('passed').textContent !== words) $('passed').textContent = words;
  }
  function paintPlaying(on: boolean) {
    $('start-word').textContent = on ? 'Stop' : 'Start';
    $('metronome').classList.toggle('is-playing', on);
    if (!on) $('passed').textContent = resting;
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = on ? 'playing' : 'paused';
  }

  /* Changing what is played */

  let keeping: ReturnType<typeof setTimeout> | undefined;
  /** Not at every step of a slider, because each time goes to the account. */
  function keepSoon() {
    clearTimeout(keeping);
    keeping = setTimeout(keep, KEEP_AFTER);
  }
  function keep() {
    clearTimeout(keeping);
    keeping = undefined;
    kept.set(NOW, toText(state));
  }
  // someone who leaves right after a change still finds it next time. Before Preferences hears of it, which then saves it online
  addEventListener('visibilitychange', () => document.hidden && keeping && keep(), true);
  addEventListener('pagehide', () => keeping && keep(), true);
  /** When the tempo was last changed by hand. */
  let touched = 0;
  function setTempo(bpm: number) {
    touched = performance.now();
    const next = clampTempo(bpm);
    if (next !== state.bpm) {
      state = { ...state, bpm: next };
      player.tempo(next);
      keepSoon();
    }
    paintTempo();
  }
  /** What each kind of pattern looked like when another one was chosen. */
  const left = new Map<Kind, State>();
  function set(next: State) {
    const before = state;
    if (next.kind !== before.kind) left.set(before.kind, before);
    state = next;
    if (next.bpm !== before.bpm) player.tempo(next.bpm);
    if (next.kind !== before.kind || next.sound !== before.sound || next.from !== before.from) player.refresh();
    player.change(program());
    paint();
    keepSoon();
  }

  /* Showing it */

  const ring = $('ring');
  const big = $<HTMLInputElement>('bpm');
  const steps = [...document.querySelectorAll<HTMLButtonElement>('#metronome .step')];
  function paintTempo() {
    const { bpm } = state;
    if (document.activeElement !== big || Number(big.value) !== bpm) big.value = String(bpm);
    ring.setAttribute('aria-valuenow', String(bpm));
    ring.setAttribute('aria-valuetext', `${bpm} beats a minute`);
    ring.style.setProperty('--turned', `${degreesOf(bpm)}deg`);
    $('tempo-is').textContent = String(bpm);
    // the name goes by the beat, also while smaller notes are counted
    $('tempo-name').textContent = tempoName(pattern.tempoIn(state, countedNotes(state.meter)[0]));
    for (const input of document.querySelectorAll<HTMLInputElement>('#counted input')) {
      const as = pattern.tempoIn(state, Number(input.value));
      input.disabled = !input.checked && (as < TEMPO.least || as > TEMPO.most);
    }
    // not really disabled, or one that is held or has the focus would lose it there
    for (const b of steps) b.setAttribute('aria-disabled', String(bpm === (Number(b.dataset.by) < 0 ? TEMPO.least : TEMPO.most)));
  }
  function paint() {
    const { meter, kind, counted } = state;
    // which note the tempo counts
    const notes = countedNotes(meter);
    $('counted').innerHTML = notes
      .map((length) => {
        const glyph = drawCounted(length, meter.bottom);
        const name = spokenNote(length, meter.bottom);
        return notes.length === 1
          ? `<span class="one"><span class="sr-only">One beat is a ${name}</span>${glyph}</span>`
          : `<label><input type="radio" name="counted" value="${length}"${length === counted ? ' checked' : ''} aria-label="Count ${name}s" /><span>${glyph}</span></label>`;
      })
      .join('');
    paintTempo();
    // time signature
    const sign = `${meter.top}/${meter.bottom}`;
    $('sign-is').textContent = sign;
    let common = false;
    for (const b of document.querySelectorAll<HTMLElement>('#signs [data-sign]')) {
      const on = b.dataset.sign === sign;
      common ||= on;
      b.setAttribute('aria-pressed', String(on));
    }
    $('other').setAttribute('aria-pressed', String(!common));
    $('other-top').textContent = common ? '' : String(meter.top);
    $('other-bottom').textContent = common ? '' : String(meter.bottom);
    if (!common) openOther(true);
    $<HTMLSelectElement>('sign-top').value = String(meter.top);
    $<HTMLSelectElement>('sign-bottom').value = String(meter.bottom);
    const ways = groupings(meter.top, meter.bottom);
    $('grouping').hidden = ways.length < 2 || kind !== 'click';
    $('groups').innerHTML = ways.map((way) => `<option${way.join() === meter.groups.join() ? ' selected' : ''} value="${way.join('+')}">${way.length === 1 ? 'No groups' : way.join(' + ')}</option>`).join('');
    // pattern
    $<HTMLInputElement>(`kind-${kind}`).checked = true;
    for (const list of document.querySelectorAll<HTMLElement>('[data-panel]')) list.hidden = list.dataset.panel !== kind;
    const edited = isEdited(state);
    $('pattern-is').textContent = kind === 'poly' ? `${state.across}:${state.grid.length}` : edited ? 'Custom' : pattern.nameOf(state);
    if (kind === 'click')
      $('list-click').innerHTML = figuresFor(meter)
        .map((f) => `<button type="button" class="figure" data-figure="${f.id}" aria-pressed="${f.id === state.from && !edited}" title="${f.name}">${drawFigure(f)}<span>${f.name}</span></button>`)
        .join('');
    for (const b of document.querySelectorAll<HTMLElement>('[data-groove]')) b.setAttribute('aria-pressed', String(b.dataset.groove === state.from && !edited));
    for (const b of document.querySelectorAll<HTMLElement>('[data-poly]')) b.setAttribute('aria-pressed', String(kind === 'poly' && b.dataset.poly === `${state.across}:${state.grid.length}`));
    $<HTMLSelectElement>('across').value = String(state.across);
    $<HTMLSelectElement>('against').value = String(kind === 'poly' ? state.grid.length : 2);
    $('swinging').hidden = !canSwing(state);
    const swing = $<HTMLInputElement>('swing');
    swing.value = String(state.swing);
    const words = state.swing === SWING.least ? 'Straight' : state.swing === SWING.triplet ? 'Triplet feel' : `${state.swing}%`;
    $('swing-is').textContent = words;
    swing.setAttribute('aria-valuetext', words);
    $<HTMLSelectElement>('sound').value = state.sound;
    $('sounding').hidden = kind === 'drums' || kind === 'clave'; // those bring their own
    for (const [id, other] of [['across', state.grid.length], ['against', state.across]] as const)
      for (const option of $<HTMLSelectElement>(id).options) option.disabled = kind === 'poly' && Number(option.value) === other; // they'd be one rhythm
    const bar = $('bar');
    bar.setAttribute('role', kind === 'poly' ? 'img' : 'group');
    bar.setAttribute('aria-label', kind === 'poly' ? `${state.across} clicks spread over ${state.grid.length} beats` : 'The bar. Each step has a button on every string.');
    view.show(state);
    paintSaved();
  }
  function openOther(open: boolean) {
    $('custom').hidden = !open;
    $('other').setAttribute('aria-expanded', String(open));
  }

  /* Tabs: on a phone the dial is one of them, and with enough room there are none. */

  let tab: Tab = 'tempo';
  function paintTabs() {
    const shown = tab === 'tempo' && !phone.matches ? 'pattern' : tab;
    for (const id of TABS) {
      const b = $(`tab-${id}`);
      b.setAttribute('aria-selected', String(id === shown));
      b.tabIndex = id === shown ? 0 : -1;
      $(`panel-${id}`).hidden = !(id === shown || roomy.matches || (id === 'tempo' && !phone.matches));
    }
    // where the dial is always there, the Tab key goes from a tab to what it opened
    const [tabs, dial] = [$('tabs'), $('panel-tempo')];
    if ((tabs.nextElementSibling === dial) === phone.matches) return;
    const had = tabs.contains(document.activeElement) && (document.activeElement as HTMLElement);
    if (phone.matches) dial.before(tabs);
    else dial.after(tabs);
    if (had) had.focus({ preventScroll: true });
  }
  /** Another layout doesn't close what someone is typing in. */
  function relay() {
    const used = TABS.find((id) => $(`panel-${id}`).contains(document.activeElement));
    if (used && (used !== 'tempo' || phone.matches)) tab = used;
    paintTabs();
  }
  /** On a phone, scrolls just as far as it takes to see all of it, but never the bar away. For the dial, and on its side, the tabs are what stays. */
  function reveal() {
    if (!phone.matches && !onSide.matches) return;
    const end = phone.matches ? $('start').parentElement!.getBoundingClientRect().top : innerHeight;
    const under = $(`panel-${tab}`).getBoundingClientRect().bottom + 10 - end;
    const by = Math.min(under, $(phone.matches && tab !== 'tempo' ? 'bar' : 'tabs').getBoundingClientRect().top - 8);
    if (by > 0) scrollBy({ top: by, behavior: calm.matches ? 'auto' : 'smooth' });
  }
  function openTab(next: Tab) {
    tab = next;
    paintTabs();
    reveal();
  }
  $('tabs').addEventListener('click', (e) => {
    const b = (e.target as Element).closest('button');
    if (b) openTab(b.id.slice(4) as Tab);
  });
  $('tabs').addEventListener('keydown', (e) => {
    const all = TABS.map((id) => $(`tab-${id}`)).filter((b) => b.getClientRects().length);
    const at = all.indexOf(document.activeElement as HTMLElement);
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: -1 }[e.key];
    if (to === undefined || at < 0) return;
    e.preventDefault();
    const b = all.at(to % all.length)!;
    openTab(b.id.slice(4) as Tab);
    b.focus({ preventScroll: true });
  });
  for (const width of [phone, roomy]) width.addEventListener('change', relay);
  low.addEventListener('change', () => view.show(state));

  /* Saved ones */

  const about = (s: State) => {
    const { meter, kind } = s;
    const what = kind === 'poly' ? `${s.across} against ${s.grid.length}` : `${meter.top}/${meter.bottom}`;
    return [what, s.bpm, pattern.nameOf(s) + (isEdited(s) ? ', changed' : '')].filter(Boolean).join(' · ');
  };
  function paintSaved() {
    const list = $('saved');
    const now = toText(state);
    list.replaceChildren(
      ...saved.map(([name, text], i) => {
        const row = document.createElement('li');
        row.innerHTML = `<button type="button" class="load" data-i="${i}" aria-pressed="${text === now}"><b></b><small></small></button><button type="button" class="drop" data-i="${i}"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button>`;
        row.querySelector('b')!.textContent = name;
        const what = about(fromText(text)!);
        row.querySelector('small')!.textContent = name.startsWith(what) ? '' : what;
        row.querySelector('.drop')!.setAttribute('aria-label', `Delete ${name}`);
        return row;
      }),
    );
    list.hidden = !saved.length;
    $('saved-is').textContent = String(saved.length || 'None');
  }
  function keepSaved(next: Saved): boolean {
    const text = JSON.stringify(next);
    if (text.length > MOST_SAVED) return false;
    saved = next;
    kept.set(SAVED, text);
    paintSaved();
    return true;
  }
  $('save').addEventListener('click', () => {
    $('save').hidden = true;
    $('naming').hidden = false;
    const name = $<HTMLInputElement>('name');
    name.value = '';
    name.placeholder = about(state);
    name.focus();
  });
  const doneNaming = () => {
    $('naming').hidden = true;
    $('save').hidden = false;
    $('full').hidden = true;
    $('save').focus();
  };
  $('naming').addEventListener('submit', (e) => {
    e.preventDefault();
    const typed = $<HTMLInputElement>('name').value.trim();
    let name = typed || about(state);
    for (let n = 2; !typed && saved.some(([other]) => other === name); n++) name = `${about(state)} (${n})`;
    // a name that is typed again takes the place of the old one
    const others = saved.filter(([other]) => other !== name);
    if (keepSaved([[name, toText(state)], ...others])) doneNaming();
    else $('full').hidden = false;
  });
  $('naming').addEventListener('keydown', (e) => e.key === 'Escape' && doneNaming());
  $('saved').addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('button');
    if (!b) return;
    const i = Number(b.dataset.i);
    if (b.classList.contains('load')) return set(fromText(saved[i][1])!);
    keepSaved(saved.filter((_, at) => at !== i));
    ($('saved').querySelectorAll<HTMLElement>('.drop')[Math.min(i, saved.length - 1)] ?? $('save')).focus();
  });

  /* Tempo */

  let typing: ReturnType<typeof setTimeout> | undefined;
  /** Takes the number that is being typed. */
  function commit() {
    if (!typing) return;
    clearTimeout(typing);
    typing = undefined;
    setTempo(Number(big.value));
  }
  big.addEventListener('beforeinput', (e) => /\D/.test(e.data ?? '') && e.preventDefault());
  big.addEventListener('input', () => {
    clearTimeout(typing);
    typing = undefined;
    const typed = Number(big.value);
    if (typed < TEMPO.least || typed > TEMPO.most) return;
    typing = setTimeout(commit, 600);
    if (typed * 10 > TEMPO.most) commit(); // 20 may still become 200
  });
  big.addEventListener('focus', () => big.select());
  big.addEventListener('blur', () => {
    commit();
    paintTempo();
  });
  big.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') big.blur();
    if (e.key === ' ') {
      e.preventDefault();
      big.blur();
      toggle();
    }
    if (e.key.toLowerCase() === 't' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      commit();
      if (!e.repeat) tap(e.timeStamp);
    }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      commit();
      setTempo(state.bpm + (e.key === 'ArrowUp' ? 1 : -1));
    }
  });
  turnable($('dial'), ring, () => (commit(), state.bpm), setTempo);
  ring.addEventListener('keydown', (e) => {
    const by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10, Home: -TEMPO.most, End: TEMPO.most }[e.key];
    if (!by) return;
    e.preventDefault();
    e.stopPropagation();
    setTempo(state.bpm + by);
  });
  /** Acts as a button goes down, which is sooner than a click, and on clicks that come from a keyboard or a screen reader. */
  function quick(b: HTMLElement, act: (at: number) => void) {
    let down = false;
    b.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      down = true;
      act(e.timeStamp);
    });
    b.addEventListener('click', (e) => {
      if (!down) act(e.timeStamp);
      down = false;
    });
    // no click follows after these
    b.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && (down = false));
    for (const how of ['pointercancel', 'keydown']) b.addEventListener(how, () => (down = false));
  }
  /** Goes on for as long as it is held, faster after a while. */
  function hold(b: HTMLElement) {
    const by = Number(b.dataset.by);
    const [slow, fast] = Math.abs(by) > 1 ? [200, 120] : [90, 35];
    let again: ReturnType<typeof setTimeout> | undefined;
    let count = 0;
    const end = () => {
      clearTimeout(again);
      count = 0;
    };
    const step = () => {
      setTempo(state.bpm + by);
      count++;
      again = setTimeout(step, count === 1 ? 420 : count < 12 ? slow : fast);
    };
    quick(b, () => {
      end();
      step();
    });
    for (const how of ['pointerup', 'pointercancel', 'pointerleave', 'contextmenu', 'blur', 'click']) b.addEventListener(how, end);
  }
  steps.forEach(hold);
  function tap(at: number) {
    const bpm = tapped.tap(at);
    if (bpm) setTempo(bpm);
    if (!calm.matches) $('tap').animate([{ scale: '0.95' }, { scale: '1' }], { duration: 140 });
  }
  quick($('tap'), tap);
  /** What the tempo was before another note was counted, so that going back is exact. */
  let before: { from: State; to: State } | null = null;
  $('counted').addEventListener('change', (e) => {
    const counted = Number((e.target as HTMLInputElement).value);
    const from = state;
    const back = before && before.from.counted === counted && before.to.meter === from.meter && before.to.counted === from.counted && before.to.bpm === from.bpm;
    const to = back ? { ...from, counted, bpm: before!.from.bpm } : pattern.withCounted(from, counted);
    before = { from, to };
    set(to);
    document.querySelector<HTMLElement>('#counted input:checked')?.focus({ preventScroll: true }); // it was drawn again
  });

  /* Time signature and pattern */

  $('signs').addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('button');
    if (!b) return;
    if (b.id === 'other') return openOther($('custom').hidden !== false);
    const [top, bottom] = b.dataset.sign!.split('/').map(Number);
    openOther(false);
    set(pattern.withMeter(state, meterOf(top, bottom as Bottom)));
  });
  for (const id of ['sign-top', 'sign-bottom'])
    $(id).addEventListener('change', () => set(pattern.withMeter(state, meterOf(Number($<HTMLSelectElement>('sign-top').value), Number($<HTMLSelectElement>('sign-bottom').value) as Bottom))));
  $('groups').addEventListener('change', () => {
    const groups = $<HTMLSelectElement>('groups').value.split('+').map(Number);
    set(pattern.withMeter(state, meterOf(state.meter.top, state.meter.bottom, groups)));
  });
  $('kinds').addEventListener('change', (e) => {
    const kind = (e.target as HTMLInputElement).value as Kind;
    const old = left.get(kind);
    if (old) set(pattern.atTempoOf(old, state));
    else if (kind === 'click') set(pattern.withFigure(state, ''));
    else if (kind === 'poly') set(pattern.withPolyrhythm(state, 3, 2));
    else set(pattern.withGroove(state, GROOVES.find((g) => g.kind === kind)!.id));
  });
  $('patterns').addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('button');
    if (!b) return;
    const { figure, groove, poly } = b.dataset;
    if (figure) {
      set(pattern.withFigure(state, figure));
      // the list was drawn again
      document.querySelector<HTMLElement>(`[data-figure="${figure}"]`)?.focus({ preventScroll: true });
    } else if (groove) set(pattern.withGroove(state, groove));
    else if (poly) set(pattern.withPolyrhythm(state, ...(poly.split(':').map(Number) as [number, number])));
  });
  for (const id of ['across', 'against'])
    $(id).addEventListener('change', () => set(pattern.withPolyrhythm(state, Number($<HTMLSelectElement>('across').value), Number($<HTMLSelectElement>('against').value))));
  let swinging = 0;
  $('swing').addEventListener('input', () => {
    // the bar is drawn again each time, and once for each frame is enough
    cancelAnimationFrame(swinging);
    swinging = requestAnimationFrame(() => set({ ...state, swing: Number($<HTMLInputElement>('swing').value) }));
  });

  /* Sound and practice */

  $('sound').addEventListener('change', () => {
    set({ ...state, sound: $<HTMLSelectElement>('sound').value as ClickSound });
    if (!player.playing) void player.try(0);
  });
  volume.addEventListener('input', () => player.setVolume(loudness()));
  volume.addEventListener('change', () => kept.set(VOLUME, Number(volume.value)));
  $('panel-practice').addEventListener('change', (e) => {
    const input = e.target as HTMLInputElement;
    if (input.type === 'number') input.value = String(number(input.id));
    if (input.id === 'timer' || input.name === 'timer-by') timed = performance.now();
    if (input.id === 'faster' && input.checked && player.playing) setTempo(number('faster-from'));
    // the last tempo is never below the first
    const [from, to] = [$<HTMLInputElement>('faster-from'), $<HTMLInputElement>('faster-to')];
    if ((input === from || input === to) && number('faster-from') > number('faster-to')) (input === from ? to : from).value = input.value;
    player.change(program());
    paintPractice();
    keepPractice();
    if (input.type === 'checkbox') reveal();
  });

  /* Keys: space starts and stops, T taps, up and down change the tempo */

  let byPointer = false;
  document.addEventListener('pointerdown', () => (byPointer = true), true);
  const isTyping = (e: Element) => e.matches('input:not([type="radio"], [type="checkbox"], [type="range"]), textarea, [contenteditable]');
  const takes = (e: KeyboardEvent) => {
    const on = e.target as Element;
    if (e.ctrlKey || e.metaKey || e.altKey || isTyping(on) || !$('metronome').isConnected) return false;
    if (e.key.toLowerCase() === 't') return !on.matches('select');
    // something with the keyboard's focus gets its own keys, but not a button that was only clicked
    const free = !on.matches('a, button, input, select, summary, [role="button"]') || (byPointer && !!on.closest('#inside') && !on.matches('select'));
    if (e.key === ' ') return free;
    return (e.key === 'ArrowUp' || e.key === 'ArrowDown') && free && !on.matches('input, [role="button"]');
  };
  document.addEventListener(
    'keydown',
    (e) => {
      if (!takes(e)) {
        if (e.key === 'Tab' || e.key.startsWith('Arrow')) byPointer = false;
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      if (e.key.startsWith('Arrow')) return setTempo(state.bpm + (e.key === 'ArrowUp' ? 1 : -1));
      if (e.repeat) return;
      if (e.key === ' ') toggle();
      else tap(e.timeStamp);
    },
    true,
  );
  // a button would still be pressed as the key comes up
  document.addEventListener('keyup', (e) => e.key === ' ' && takes(e) && e.preventDefault(), true);
  $('start').addEventListener('click', toggle);
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: 'Metronome', artist: 'Fantastic Fretboard' });
    navigator.mediaSession.setActionHandler('play', () => !player.playing && void go());
    navigator.mediaSession.setActionHandler('pause', () => player.playing && stop());
    navigator.mediaSession.setActionHandler('stop', () => player.playing && stop());
  }

  readPractice();
  paint();
  paintTabs();
  let width = $('bar').clientWidth;
  new ResizeObserver(() => {
    if (Math.abs($('bar').clientWidth - width) < 1) return;
    width = $('bar').clientWidth;
    player.setVolume(loudness());
    view.show(state);
  }).observe($('bar'));
}

export function openMetronome(): void {
  openGate({
    async load(account) {
      const kept = await Preferences.of(account);
      return () => start(kept);
    },
  });
}
