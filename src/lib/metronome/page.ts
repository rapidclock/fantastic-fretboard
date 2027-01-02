/** The Metronome page. */
import { showSteady } from '../digits';
import { openGate } from '../account/gate';
import type { Inside } from '../account/leaving';
import { Preferences } from '../account/preferences';
import { BarView } from './bar-view';
import { barsOf, ClimbView, clock, inWords, many, secondsTo, temposOf, type Climb } from './climb';
import { degreesOf, turnable } from './dial';
import { beatsOf, clampTempo, countedNotes, groupings, meterOf, spokenNote, TEMPO, tempoName, type Bottom } from './meter';
import { drawCounted, drawFigure } from './notes';
import * as pattern from './pattern';
import { canSwing, figuresFor, fromText, grooveOf, GROOVES, isEdited, SWING, toText, usual, type Kind, type State } from './pattern';
import { Player } from './player';
import { SavedRhythms } from './saved';
import type { Program } from './sequencer';
import { CLICK_SOUNDS, clickSounds, DRUMS, drumSounds, type ClickSound } from './sounds';
import { Taps } from './tap';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const NOW = 'metronome.now';
const VOLUME = 'metronome.volume';
const PRACTICE = 'metronome.practice';
const KEYS = 'metronome.keys';
const KEEP_AFTER = 1500;
const SAY_AFTER = 500;

const TABS = ['tempo', 'sign', 'pattern', 'speed', 'options', 'saved'] as const;
type Tab = (typeof TABS)[number];

function start(kept: Preferences): Inside {
  let tab: Tab = 'tempo';
  let state: State = fromText(kept.get(NOW, '')) ?? usual();
  const rhythms = new SavedRhythms(kept);
  const tapped = new Taps();
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  // the layouts, with the same widths and heights as in the styles
  const phone = matchMedia('(max-width: 43.75em) and (min-height: 31.26em), (max-width: 34.99em)');
  const onSide = matchMedia('(min-width: 35em) and (max-height: 31.25em)');
  const roomy = matchMedia('(min-width: 100em) and (min-height: 68em)');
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

  /* Speed up, and the options of everything else */

  /** Whether Speed up is what plays. It has its own start, and the timer and the silent bars have no part in it. */
  let climbing = false;
  /** What each field said last, for when someone leaves it empty. */
  const said = new Map<string, number>();
  const number = (id: string) => {
    const input = $<HTMLInputElement>(id);
    if (!input.value) return said.get(id) ?? Number(input.min);
    return Math.min(Number(input.max), Math.max(Number(input.min), Math.round(Number(input.value))));
  };
  /** Writes out what counts for what was typed. */
  const settle = (id: string) => {
    const value = number(id);
    $<HTMLInputElement>(id).value = String(value);
    said.set(id, value);
  };
  const isOn = (id: string) => $<HTMLInputElement>(id).checked;
  const FIELDS = ['climb-from', 'climb-to', 'climb-add', 'climb-every', 'gap-play', 'gap-rest', 'timer-minutes', 'timer-bars'];
  /** In this order in the account. The first one was a switch for Speed up, and the last two came later, so older texts end before them. */
  const PRACTISED = [null, 'gap', 'timer', ...FIELDS.slice(0, 7), 'by-bars', 'timer-bars'];
  function keepPractice() {
    kept.set(PRACTICE, PRACTISED.map((id) => (!id ? 0 : FIELDS.includes(id) ? number(id) : Number(isOn(id)))).join(' '));
  }
  function readPractice() {
    const values = kept.get(PRACTICE, '').split(' ').map(Number);
    if ([PRACTISED.length - 2, PRACTISED.length].includes(values.length) && values.every(Number.isFinite))
      values.forEach((value, i) => {
        const id = PRACTISED[i];
        if (!id) return;
        const input = $<HTMLInputElement>(id);
        if (!FIELDS.includes(id)) return void (input.checked = !!value);
        input.value = String(value);
      });
    FIELDS.forEach(settle);
    climb = typed();
    paintOptions();
  }
  /** The numbers in the fields. */
  const typed = (): Climb => {
    const from = number('climb-from');
    return { from, to: Math.max(from, number('climb-to')), add: number('climb-add'), every: number('climb-every') };
  };
  /** The same, once nobody is typing in them any more. This is what plays. */
  let climb = typed();
  const nameOf = ({ from, to, add, every }: Climb) => [from, to, add, every].join(' ');
  /** A bar's length in the note that the tempo counts. */
  const long = () => state.meter.top / state.counted;
  const climbView = new ClimbView($('climb'), (now, step) => {
    const from = step * now.every;
    const bars = from === barsOf(now) ? `from bar ${from + 1}` : now.every === 1 ? `bar ${from + 1}` : `bars ${from + 1} to ${from + now.every}`;
    return `${temposOf(now)[step]} · ${bars} · at ${clock(secondsTo(now, long(), from))}`;
  });
  function paintClimb(now = climb) {
    climbView.show(now);
    $('climb-bars').textContent = now.every === 1 ? 'bar' : 'bars';
    const all = barsOf(now);
    $('climb-is').innerHTML = all ? `<b>${many(all, 'bar')} · ${inWords(secondsTo(now, long()))},</b> <span>then stays at ${now.to}</span>` : `<span>Stays at ${now.to}</span>`;
    $('speed-is').textContent = `${now.from}–${now.to}`;
  }
  function paintOptions() {
    const byBars = isOn('by-bars');
    $('timer-minutes').hidden = byBars;
    $('timer-bars').hidden = !byBars;
    const about: Record<string, string> = {
      timer: `Stop after ${byBars ? many(number('timer-bars'), 'bar') : many(number('timer-minutes'), 'minute')}`,
      gap: `Play ${number('gap-play')}, then ${number('gap-rest')} silent`,
    };
    for (const id of ['timer', 'gap']) {
      $(`${id}-how`).hidden = !isOn(id);
      $(`${id}-about`).hidden = isOn(id);
      $(`${id}-about`).textContent = about[id];
    }
    const timer = byBars ? many(number('timer-bars'), 'bar') : `${number('timer-minutes')} min`;
    $('options-is').innerHTML = isOn('timer') && isOn('gap') ? '2 on' : isOn('timer') ? timer : isOn('gap') ? 'Silent' : (ownSound() || CLICK_SOUNDS[state.sound]).replace('block', '<span>$&</span>'); // just "Wood" on a small screen
    paintTaken();
  }
  /** Drums, claves and bells bring their own sound. */
  const ownSound = () => (state.kind === 'drums' ? 'Drum kit' : state.kind === 'clave' ? DRUMS[grooveOf(state.from)!.drums.at(-1)!] : '');
  /** A mark on what has a part in what plays, or will. */
  function paintTaken() {
    $('speed-is').classList.toggle('is-on', climbing);
    $('options-is').classList.toggle('is-on', !climbing && (isOn('timer') || isOn('gap')));
  }

  const program = (): Program => ({
    beats: pattern.beatsToPlay(state),
    ...(climbing
      ? { climb: { tempos: temposOf(climb), every: climb.every, name: nameOf(climb) } }
      : {
          ...(isOn('gap') && { gaps: { play: number('gap-play'), rest: number('gap-rest') } }),
          ...(isOn('timer') && (isOn('by-bars') ? { bars: number('timer-bars') } : { seconds: number('timer-minutes') * 60 })),
        }),
  });

  /* Playing */

  let began = 0;
  let frame = 0;
  /** When the timer was switched on, if that was later. */
  let timed = 0;
  async function go(speedUp = false) {
    commit();
    if (speedUp) (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('#panel-speed input')?.blur(); // takes the number that is being typed
    cancelAnimationFrame(frame); // it may still play something else
    climbing = speedUp;
    if (climbing) {
      state = { ...state, bpm: climb.from };
      paintTempo();
    }
    paintPlaying(true);
    began = timed = 0;
    $('trouble').hidden = true;
    if (!(await player.start(() => [program(), state.bpm]))) {
      climbing = false;
      paintPlaying(false);
      $('trouble').hidden = false;
      return;
    }
    cancelAnimationFrame(frame);
    if (!player.playing) return;
    frame = requestAnimationFrame(tick);
    // on a phone that lies on its side the bar goes away with the page
    if (onSide.matches && !climbing) $('bar').scrollIntoView({ block: 'start', behavior: calm.matches ? 'auto' : 'smooth' });
  }
  /** Whether it was Speed up that stopped. The buttons of a headphone or a keyboard then start it again. */
  let climbed = false;
  function stop() {
    player.stop();
    cancelAnimationFrame(frame);
    view.rest();
    climbed = climbing;
    climbing = false;
    paintPlaying(false);
    keepSoon();
  }
  /** On a phone the big button starts what is in sight. Elsewhere Speed up has its own. */
  const forClimb = () => (phone.matches || onSide.matches) && tab === 'speed';
  const toggle = () => (player.playing ? stop() : void go(forClimb()));
  /** Someone who sets the tempo while it climbs wants to stay there. It plays on, as after Start, at the tempo that is shown. */
  function stay() {
    if (!climbing) return;
    climbing = false;
    timed = performance.now();
    player.change(program());
    player.tempo(state.bpm);
    paintPlaying(true);
  }
  function tick(now: number) {
    if (!player.playing) return;
    frame = requestAnimationFrame(tick);
    const heard = player.heard();
    if (!heard) return;
    const { place, phase, passed: since, held } = heard;
    began ||= now - since * 1000; // a page that was hidden sees it only now
    view.move(place.bar, place.beat, phase, place.silent, now);
    let words: (string | number | false | undefined)[];
    if (climbing) {
      // the tempo that is heard
      if (Math.round(place.bpm) !== state.bpm) {
        state = { ...state, bpm: Math.round(place.bpm) };
        paintTempo(false);
      }
      const beats = beatsOf(state.meter).map((beat) => beat.length);
      const beat = place.beat % beats.length;
      const all = barsOf(climb);
      if (place.climb?.name !== nameOf(climb)) return; // the numbers have just changed, and this is from before
      const { passed, next } = place.climb;
      const at = passed + (beats.slice(0, beat).reduce((a, b) => a + b, 0) + phase * beats[beat]) / state.meter.top;
      climbView.move(next ? passed + 1 : at, !!next);
      words = next
        ? [`${next} from the next bar`]
        : passed < all
          ? [`Bar ${passed + 1} of ${all}`, `${climb.to} in ${clock(secondsTo(climb, long()) - secondsTo(climb, long(), at))}`]
          : [`Bar ${passed + 1}`, `${clock(Math.floor(held))} at ${climb.to}`];
    } else {
      const timer = isOn('timer') && !isOn('by-bars');
      const time = timer ? `${clock(number('timer-minutes') * 60 - (now - Math.max(began, timed)) / 1000)} left` : clock(Math.floor((now - began) / 1000));
      words = [time, `Bar ${place.bar + 1}`, place.left && `${many(place.left, 'bar')} left`, place.silent && 'Silent'];
    }
    const text = words.filter(Boolean).join(' · ');
    showSteady($('passed'), text);
  }
  const paintStart = () => ($('start-word').textContent = $('start').classList.contains('is-playing') ? 'Stop' : forClimb() ? 'Speed up' : 'Start');
  function paintPlaying(on: boolean) {
    $('climb-word').textContent = climbing ? 'Stop' : 'Speed up';
    $('start').classList.toggle('is-playing', on);
    $('climb-start').classList.toggle('is-playing', climbing);
    paintStart();
    paintTempo(false);
    if (!climbing) climbView.move(null);
    paintTaken();
    if (!on) $('passed').textContent = '';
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
  const keepAll = () => {
    if (keeping) keep();
    if (gone === null) return;
    // it is deleted now, so that nothing may offer to bring it back
    const had = $('saved').contains(document.activeElement);
    dropGone();
    paintSaved();
    if (had) $('save').focus({ preventScroll: true });
  };
  addEventListener('visibilitychange', () => document.hidden && keepAll(), true);
  addEventListener('pagehide', keepAll, true);
  /** By hand. */
  function setTempo(bpm: number) {
    const next = clampTempo(bpm);
    stay();
    if (next !== state.bpm) {
      state = { ...state, bpm: next };
      player.tempo(next);
      keepSoon();
    }
    paintTempo();
  }
  let saying: ReturnType<typeof setTimeout> | undefined;
  /** For a screen reader, once the presses stop: the buttons don't say the number themselves. */
  function sayTempo() {
    clearTimeout(saying);
    $('tempo-said').textContent = '';
    saying = setTimeout(() => ($('tempo-said').textContent = `${state.bpm} beats a minute`), SAY_AFTER);
  }
  /** What each kind of pattern looked like when another one was chosen. */
  const left = new Map<Kind, State>();
  function set(next: State) {
    const before = state;
    if (next.kind !== before.kind) left.set(before.kind, before);
    state = next;
    if (next.bpm !== before.bpm) {
      stay();
      player.tempo(next.bpm);
    }
    if (next.kind !== before.kind || next.sound !== before.sound || next.from !== before.from) player.refresh();
    player.change(program());
    paint();
    keepSoon();
  }

  /* Showing it */

  const ring = $('ring');
  const big = $<HTMLInputElement>('bpm');
  const steps = [...document.querySelectorAll<HTMLButtonElement>('#metronome .step')];
  /** A tempo that comes by itself leaves alone what someone is typing. */
  function paintTempo(byHand = true) {
    const { bpm } = state;
    if (document.activeElement !== big || (byHand && Number(big.value) !== bpm)) big.value = String(bpm);
    ring.setAttribute('aria-valuenow', String(bpm));
    ring.setAttribute('aria-valuetext', `${bpm} beats a minute`);
    ring.style.setProperty('--turned', `${degreesOf(bpm)}deg`);
    $('tempo-is').textContent = String(bpm);
    // a beat that lights up more than three times a second lights up less, for people with photosensitive epilepsy
    $('bar').classList.toggle('is-fast', pattern.tempoIn(state, state.meter.top) > 3 * 60);
    // the name goes by the beat, also while smaller notes are counted
    $('tempo-name').textContent = tempoName(pattern.tempoIn(state, countedNotes(state.meter)[0]));
    for (const input of document.querySelectorAll<HTMLInputElement>('#counted input')) {
      const as = pattern.tempoIn(state, Number(input.value));
      input.disabled = !input.checked && (climbing || as < TEMPO.least || as > TEMPO.most); // a climb has its numbers in this note
    }
    for (const way of $<HTMLSelectElement>('groups').options) {
      const { counted } = pattern.withMeter(state, meterOf(state.meter.top, state.meter.bottom, way.value.split('+').map(Number)));
      const as = pattern.tempoIn(state, counted);
      way.disabled = counted !== state.counted && (climbing || as < TEMPO.least || as > TEMPO.most);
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
    // Speed up counts the same one, and says so where there is a choice
    $('climb-note').innerHTML = notes.length > 1 ? `${drawCounted(counted, meter.bottom)}<span class="sr-only">${spokenNote(counted, meter.bottom)}s</span>` : '';
    const ways = groupings(meter.top, meter.bottom);
    $('grouping').hidden = ways.length < 2 || kind !== 'click';
    $('groups').style.setProperty('--parts', String(Math.max(...ways.map((way) => way.length))));
    $('groups').innerHTML = ways.map((way) => `<option${way.join() === meter.groups.join() ? ' selected' : ''} value="${way.join('+')}">${way.length === 1 ? 'No groups' : way.join(' + ')}</option>`).join('');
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
    const words = state.swing === SWING.least ? 'straight' : state.swing === SWING.triplet ? 'triplet feel' : `${state.swing}%`;
    $('swing-is').textContent = words;
    swing.setAttribute('aria-valuetext', words);
    // options
    $<HTMLSelectElement>('sound').value = state.sound;
    $('sound').hidden = !!ownSound();
    $('sound-is').hidden = !ownSound();
    $('sound-is').textContent = ownSound();
    paintOptions();
    for (const [id, other] of [['across', state.grid.length], ['against', state.across]] as const)
      for (const option of $<HTMLSelectElement>(id).options) option.disabled = kind === 'poly' && Number(option.value) === other; // they'd be one rhythm
    const bar = $('bar');
    bar.setAttribute('role', kind === 'poly' ? 'img' : 'group');
    bar.setAttribute('aria-label', kind === 'poly' ? `${state.across} clicks spread over ${state.grid.length} beats` : 'The bar. Each step has a button on every string.');
    view.show(state);
    paintClimb();
    paintSaved();
  }
  /** On a phone, a bar with more rows moves everything below it, but not what was just pressed. */
  function inPlace(what: () => Element | null | undefined, act: () => void) {
    const top = () => what()?.getBoundingClientRect().top ?? 0;
    const before = top();
    act();
    if (phone.matches) scrollBy({ top: top() - before, behavior: 'instant' });
  }
  function openOther(open: boolean) {
    $('custom').hidden = !open;
    $('other').setAttribute('aria-expanded', String(open));
  }

  /* Tabs: on a phone the dial is one of them, and with enough room there are none. */

  function paintTabs() {
    const shown = tab === 'tempo' && !phone.matches ? 'pattern' : tab;
    for (const id of TABS) {
      const b = $(`tab-${id}`);
      b.setAttribute('aria-selected', String(id === shown));
      b.tabIndex = id === shown ? 0 : -1;
      $(`panel-${id}`).hidden = !(id === shown || roomy.matches || (id === 'tempo' && !phone.matches));
    }
    paintStart();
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
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const all = TABS.map((id) => $(`tab-${id}`)).filter((b) => b.getClientRects().length);
    const at = all.indexOf(document.activeElement as HTMLElement);
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: -1 }[e.key];
    if (to === undefined || at < 0) return;
    e.preventDefault();
    const b = all.at(to % all.length)!;
    openTab(b.id.slice(4) as Tab);
    b.focus({ preventScroll: true });
  });
  for (const layout of [phone, onSide, roomy]) layout.addEventListener('change', relay);
  low.addEventListener('change', () => view.show(state));

  /* Saved ones */

  const about = (s: State) => {
    const { meter, kind } = s;
    const what = kind === 'poly' ? `${s.across} against ${s.grid.length}` : `${meter.top}/${meter.bottom}`;
    return [what, s.bpm, pattern.nameOf(s) + (isEdited(s) ? ', changed' : '')].filter(Boolean).join(' · ');
  };
  /** One that is being deleted. Its place offers to bring it back until something else happens in the list, so that nothing moves under a finger. */
  let gone: string | null = null;
  /** When the list last changed by a press. */
  let changedAt = -Infinity;
  function dropGone() {
    if (gone !== null) rhythms.drop(gone);
    gone = null;
  }
  function paintSaved() {
    const list = $('saved');
    const now = toText(state);
    const saved = rhythms.all();
    list.replaceChildren(
      ...saved.map(([name, text]) => {
        const row = document.createElement('li');
        row.dataset.name = name;
        if (name === gone) {
          row.className = 'gone';
          row.innerHTML = '<p>Deleted <b></b></p><button type="button" class="undo">Undo</button>';
          row.querySelector('b')!.textContent = name;
          row.querySelector('.undo')!.setAttribute('aria-label', `Undo: keep ${name}`);
          return row;
        }
        row.innerHTML = `<button type="button" class="load" aria-pressed="${text === now}"><b></b><small></small></button><button type="button" class="drop"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button>`;
        row.querySelector('b')!.textContent = name;
        const what = about(fromText(text)!);
        row.querySelector('small')!.textContent = name.startsWith(what) ? '' : what;
        row.querySelector('.drop')!.setAttribute('aria-label', `Delete ${name}`);
        return row;
      }),
    );
    list.hidden = !saved.length;
    $('saved-is').textContent = String(saved.length - Number(saved.some(([name]) => name === gone)) || 'None');
    paintName();
  }
  const nameField = $<HTMLInputElement>('name');
  function paintName() {
    const typed = nameField.value.trim();
    $('save-name').textContent = typed !== gone && rhythms.all().some(([name]) => name === typed) ? 'Replace' : 'Save';
  }
  $('save').addEventListener('click', () => {
    dropGone();
    paintSaved();
    $('save').hidden = true;
    $('naming').hidden = false;
    nameField.value = '';
    nameField.placeholder = about(state);
    nameField.dispatchEvent(new Event('input'));
    nameField.focus();
  });
  const doneNaming = () => {
    $('naming').hidden = true;
    $('save').hidden = false;
    $('save').focus();
  };
  nameField.addEventListener('input', () => {
    $('full').hidden = true;
    paintName();
  });
  $('naming').addEventListener('submit', (e) => {
    e.preventDefault();
    dropGone();
    const typed = nameField.value.trim();
    const taken = new Set(rhythms.all().map(([name]) => name));
    let name = typed || about(state);
    for (let n = 2; !typed && taken.has(name); n++) name = `${about(state)} (${n})`;
    const fits = rhythms.add(name, toText(state));
    paintSaved();
    if (fits) doneNaming();
    else $('full').hidden = false;
  });
  $('unname').addEventListener('click', doneNaming);
  $('naming').addEventListener('keydown', (e) => e.key === 'Escape' && doneNaming());
  $('saved').addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('button');
    if (!b) return;
    if (e.timeStamp - changedAt < 500) return; // the second half of a double click, on what took the place of the first
    const { name } = b.closest('li')!.dataset;
    if (b.classList.contains('load')) {
      const text = rhythms.all().find(([other]) => other === name)?.[1];
      dropGone();
      stay();
      return text ? set(fromText(text)!) : paintSaved();
    }
    const isBack = name === gone;
    changedAt = e.timeStamp;
    if (isBack) gone = null;
    else {
      dropGone();
      gone = name!;
      $('full').hidden = true;
    }
    paintSaved();
    [...$('saved').children].find((row) => (row as HTMLElement).dataset.name === name)?.querySelector<HTMLElement>(isBack ? '.load' : '.undo')?.focus();
  });

  /* Tempo */

  let typing: ReturnType<typeof setTimeout> | undefined;
  /** Whether the number in the dial is one that someone wrote. */
  let written = false;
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
    written = true;
    const typed = Number(big.value);
    if (typed < TEMPO.least || typed > TEMPO.most) return;
    typing = setTimeout(commit, 600);
    if (typed * 10 > TEMPO.most) commit(); // 20 may still become 200
  });
  big.addEventListener('blur', () => {
    commit();
    // one that is too high or too low becomes the nearest that can be played
    if (written && big.value) setTempo(Number(big.value));
    written = false;
    paintTempo();
  });
  big.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') big.blur();
    if (e.key === ' ' && isOn('keys')) {
      e.preventDefault();
      big.blur();
      toggle();
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return; // the browser's own
    if (e.key.toLowerCase() === 't' && isOn('keys')) {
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
    if (!by || e.ctrlKey || e.metaKey || e.altKey) return;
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
      sayTempo();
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
    if (bpm) {
      setTempo(bpm);
      sayTempo();
    }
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
    if (top === state.meter.top && bottom === state.meter.bottom) return; // it has its pattern already
    inPlace(() => b, () => set(pattern.withMeter(state, meterOf(top, bottom as Bottom))));
  });
  for (const id of ['sign-top', 'sign-bottom'])
    $(id).addEventListener('change', () => set(pattern.withMeter(state, meterOf(Number($<HTMLSelectElement>('sign-top').value), Number($<HTMLSelectElement>('sign-bottom').value) as Bottom))));
  $('groups').addEventListener('change', () => {
    const groups = $<HTMLSelectElement>('groups').value.split('+').map(Number);
    set(pattern.withMeter(state, meterOf(state.meter.top, state.meter.bottom, groups)));
  });
  $('kinds').addEventListener('change', (e) => {
    const input = e.target as HTMLInputElement;
    const kind = input.value as Kind;
    const old = left.get(kind);
    const next = old
      ? pattern.atTempoOf(old, state)
      : kind === 'click'
        ? pattern.withFigure(state, '')
        : kind === 'poly'
          ? pattern.withPolyrhythm(state, 3, 2)
          : pattern.withGroove(state, GROOVES.find((g) => g.kind === kind)!.id);
    inPlace(() => input, () => set(next));
  });
  $('patterns').addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('button');
    if (!b) return;
    const { figure, groove, poly } = b.dataset;
    if (figure) {
      const again = () => document.querySelector<HTMLElement>(`[data-figure="${figure}"]`); // the list is drawn again
      inPlace(again, () => set(pattern.withFigure(state, figure)));
      again()?.focus({ preventScroll: true });
    } else inPlace(() => b, () => set(groove ? pattern.withGroove(state, groove) : pattern.withPolyrhythm(state, ...(poly!.split(':').map(Number) as [number, number]))));
  });
  for (const id of ['across', 'against'])
    $(id).addEventListener('change', () => set(pattern.withPolyrhythm(state, Number($<HTMLSelectElement>('across').value), Number($<HTMLSelectElement>('against').value))));
  let swinging = 0;
  $('swing').addEventListener('input', () => {
    // the bar is drawn again each time, and once for each frame is enough
    cancelAnimationFrame(swinging);
    swinging = requestAnimationFrame(() => set({ ...state, swing: Number($<HTMLInputElement>('swing').value) }));
  });

  /* Sound, speed up and options */

  $('sound').addEventListener('change', () => {
    set({ ...state, sound: $<HTMLSelectElement>('sound').value as ClickSound });
    if (!player.playing) void player.try(0);
  });
  volume.addEventListener('input', () => player.setVolume(loudness()));
  volume.addEventListener('change', () => kept.set(VOLUME, Number(volume.value)));
  // what is typed takes the place of the old number. Some browsers put the cursor somewhere after the focus, so it is done again after the press
  let byPointer = false;
  let entered: EventTarget | null = null;
  $('metronome').addEventListener('focusin', (e) => {
    const input = e.target as HTMLInputElement;
    const takes = input.matches('#bpm, [type="number"]');
    if (takes) input.select();
    entered = takes && byPointer ? input : null;
  });
  $('metronome').addEventListener('click', (e) => {
    if (entered && e.target === entered) (e.target as HTMLInputElement).select();
    entered = null;
  });
  $('climb-start').addEventListener('click', () => (climbing ? stop() : void go(true)));
  // the timeline follows every number that is typed, but what plays waits until it is done
  $('panel-speed').addEventListener('input', () => !climbing && paintClimb(typed()));
  $('panel-speed').addEventListener('change', (e) => {
    const input = e.target as HTMLInputElement;
    settle(input.id);
    // the last tempo is never below the first
    if (number('climb-from') > number('climb-to')) {
      const other = input.id === 'climb-from' ? 'climb-to' : 'climb-from';
      $<HTMLInputElement>(other).value = input.value;
      settle(other);
    }
    climb = typed();
    if (climbing) player.change(program());
    paintClimb();
    keepPractice();
  });
  $('panel-options').addEventListener('change', (e) => {
    const input = e.target as HTMLInputElement;
    if (input.id === 'keys') return;
    if (input.type === 'number') settle(input.id);
    if (input.id === 'timer' || input.name === 'timer-by') timed = performance.now();
    if (!climbing) player.change(program());
    paintOptions();
    keepPractice();
    if (input.type === 'checkbox') reveal();
  });

  /* Keys: space starts and stops, T taps, up and down change the tempo. They can be turned off, for someone whose speech arrives as letters */

  const keys = $<HTMLInputElement>('keys');
  const paintKeys = () => {
    $('metronome').classList.toggle('no-keys', !keys.checked);
    for (const [id, key] of [['tap', 'T'], ['start', 'Space']])
      if (keys.checked) $(id).setAttribute('aria-keyshortcuts', key);
      else $(id).removeAttribute('aria-keyshortcuts');
  };
  keys.checked = kept.get<number>(KEYS, 1) !== 0;
  paintKeys();
  keys.addEventListener('change', () => {
    kept.set(KEYS, Number(keys.checked));
    paintKeys();
  });
  document.addEventListener('pointerdown', () => (byPointer = true), true);
  const isTyping = (e: Element) => e.matches('input:not([type="radio"], [type="checkbox"], [type="range"]), textarea, [contenteditable]');
  /** A list has its own keys. While it is open, they come from one of its entries. */
  const takes = (e: KeyboardEvent) => {
    const on = e.target as Element;
    if (!keys.checked || e.ctrlKey || e.metaKey || e.altKey || isTyping(on) || on.closest('select') || !$('metronome').isConnected) return false;
    if (e.key.toLowerCase() === 't') return true;
    // something with the keyboard's focus gets its own keys, but not a button that was only clicked
    const free = !on.matches('a, button, input, summary, [role="button"]') || (byPointer && !!on.closest('#inside'));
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
      $('metronome').classList.add('by-keys');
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
    navigator.mediaSession.setActionHandler('play', () => !player.playing && void go(climbed));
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
  return { leave: async () => keepAll() };
}

export function openMetronome(): void {
  openGate({
    async load(account) {
      const kept = await Preferences.of(account);
      return () => start(kept);
    },
  });
}
