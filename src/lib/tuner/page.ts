/** The Strobe Tuner page. The microphone is on from Start to Stop, and never while the page is hidden. */
import { IN, InTune } from './in-tune';
import { LOOKS, Meter, type Reading } from './meter';
import { openMicrophone } from './microphone';
import { A4, centsBetween, HIGHEST_A4, hzOf, LOWEST_A4, nameOf, nearestNote, nearestString, octaveOf, TUNINGS } from './notes';
import { Strobe } from './strobe';
import { openGate } from '../account/gate';
import type { Inside } from '../account/leaving';
import { Preferences } from '../account/preferences';
import { $ } from '../chord-lookup/parts';
import { showSteady } from '../digits';
import { spoken } from '../harmony/notes';

/** Milliseconds that a string has to be off before it loses its tick. */
const LEAVES = 1000;
/** Milliseconds that a string may be too faint to measure and still be the same pick. */
const GAP = 400;
/** Milliseconds without a pitch before the strobe goes dim. */
const BLINK = 300;
/** Milliseconds between two numbers: any faster and nobody can read them. */
const NUMBERS = 125;
const SPEAKS = 2500;
/** Milliseconds of perfect silence after which something must be wrong: a room is never that still. */
const DEAF = 4000;
/** Minutes without a note after which the microphone goes off by itself. */
const FORGOTTEN = 5;
/** Safari asks again when the microphone has been off for ten minutes, on a phone or tablet for one, and a page shouldn't open with a question. */
const COMES_BACK = navigator.maxTouchPoints > 1 && 'audioSession' in navigator ? 55_000 : 9 * 60_000;
/** Milliseconds after the last press until a new A is said. */
const SAY_AFTER = 500;

function start(kept: Preferences): Inside {
  const strobe = new Strobe($<HTMLCanvasElement>('strobe'));
  const deck = $('deck');
  const go = $<HTMLButtonElement>('go');
  const tunings = $<HTMLSelectElement>('tuning');
  const pitch = $<HTMLInputElement>('a4');
  const row = $('strings');

  let tuning = TUNINGS.find((t) => t.id === kept.get('tuner.tuning', 'any')) ?? null;
  let a4 = kept.get<number>('tuner.a4', A4);
  if (!(a4 >= LOWEST_A4 && a4 <= HIGHEST_A4)) a4 = A4;
  /** The string that was picked by hand, or null to follow what is played. */
  let held: number | null = null;

  /** Turns the microphone off, from the moment that Start is pressed; null while it is off. */
  let power: AbortController | null = null;
  let on = false;
  let meter: Meter | null = null;
  let hiddenAt = 0;

  /** The note or string that the sound is measured against. */
  let target: number | null = null;
  let reading: Reading | null = null;
  let age = 0;
  const tuned = new InTune();
  /** When it last was in tune. */
  let goodAt = 0;
  /** Milliseconds of sound so far, and how many it was when a string was last heard. A page may stop for a moment, and the sound goes on. */
  let sound = 0;
  let heardAt = 0;
  /** When a string was last picked or a pitch last changed, and that pitch: a hum that goes on for hours is nobody playing. */
  let playedAt = 0;
  let playedHz = 0;
  let aliveAt = 0;
  let deaf = false;
  let shownAt = 0;
  let spokeAt = 0;
  let said = '';

  const midiOf = (at: number) => (tuning ? tuning.strings[at].midi : at);
  const cells = () => row.querySelectorAll<HTMLElement>('label[data-string]');
  const labelOf = (at: number) => (tuning ? tuning.strings[at].name : nameOf(at));

  /* ---------- what is heard ---------- */
  function hear(next: Reading | null) {
    const now = performance.now();
    sound += 1000 / LOOKS;
    if (!next) {
      // a faint string comes and goes, and shouldn't flicker
      if (sound - heardAt < BLINK) return;
      if (reading) strobe.show(null, tuned.now);
      reading = null;
      if (sound - heardAt > 1200) $('readout').classList.add('is-old');
      return;
    }
    // a new pick may be another string, so it starts from nothing
    const fresh = target === null || next.age < age || sound - heardAt > GAP;
    const last = fresh ? null : target;
    const was = target;
    target = held ?? (tuning ? nearestString(next.steady, a4, tuning, last) : nearestNote(next.steady, a4, last));
    reading = next;
    age = next.age;
    heardAt = sound;
    const goal = hzOf(midiOf(target), a4);
    const off = centsBetween(next.steady, goal);
    if (next.age < 2 || Math.abs(centsBetween(next.steady, playedHz)) > 5) {
      playedAt = now;
      playedHz = next.steady;
    }
    if (target !== was) shownAt = 0;
    if (fresh || tuned.now || target !== was) goodAt = now;
    const good = tuned.hear(off, sound, fresh || target !== was);
    // the phase itself: how far the string runs ahead of its note in a second, on a scale that is the same for every string
    strobe.show((1200 / Math.LN2) * (next.quick / goal - 1), good, off);
    if (now - shownAt > NUMBERS) {
      shownAt = now;
      paint(off, next.steady, good);
    }
  }

  function paint(off: number, hz: number, good: boolean) {
    if (target === null) return;
    const midi = midiOf(target);
    const name = labelOf(target);
    const size = Math.abs(off) < 99.95 ? Math.abs(off).toFixed(1) : Math.abs(off).toFixed(0);
    $('readout').classList.remove('is-old', 'is-empty');
    $('waiting').hidden = true;
    deck.classList.toggle('is-good', good);
    $('note').textContent = name;
    $('octave').textContent = String(octaveOf(midi));
    showSteady($('cents'), `${Number(size) ? (off < 0 ? '−' : '+') : ''}${size}`);
    showSteady($('hertz'), `${hz.toFixed(2)} Hz`);
    // until it has stayed there for a moment, neither way is the right one
    $('advice').textContent = good ? 'In tune' : Math.abs(off) <= IN ? '' : off < 0 ? 'Tune up' : 'Tune down';
    if (tuning) {
      for (const label of cells()) {
        const heard = Number(label.dataset.string) === target;
        label.classList.toggle('is-heard', heard);
        // it keeps its tick while the others are tuned, until it is heard to be off again
        const done = label.classList.contains('is-done');
        if (heard && good !== done && (good || performance.now() - goodAt > LEAVES)) nameString(label, good);
      }
    }
    // a screen reader gets a sentence now and then, not every number
    const whole = Math.round(Math.abs(off));
    const words = `${spoken(name)}, ${good ? 'in tune' : `${whole} ${whole === 1 ? 'cent' : 'cents'} ${off < 0 ? 'flat' : 'sharp'}`}`;
    if (words !== said && (reading?.age ?? 0) > 0.5 && performance.now() - spokeAt > SPEAKS) {
      spokeAt = performance.now();
      $('spoken').textContent = said = words;
    }
  }
  /** What a screen reader calls the button of a string. */
  function nameString(label: HTMLElement, done: boolean) {
    const at = Number(label.dataset.string);
    label.classList.toggle('is-done', done);
    label.querySelector('.sr-only')!.textContent = `String ${6 - at}, ${spoken(tuning!.strings[at].name)}${done ? ', in tune' : ''}`;
  }

  /** Back to waiting for a note. */
  function clear() {
    target = null;
    reading = null;
    tuned.clear();
    $('spoken').textContent = said = '';
    deck.classList.remove('is-good');
    $('readout').classList.add('is-empty');
    $('waiting').hidden = !on;
    $('waiting').textContent = tuning ? 'Play a string' : 'Play a note';
    for (const label of row.querySelectorAll('.is-heard')) label.classList.remove('is-heard');
    strobe.show(null, false);
  }

  /* ---------- the microphone ---------- */
  const say = (words: string) => ($('trouble').textContent = words);
  function paintGo() {
    const busy = !on && !!power;
    deck.classList.toggle('is-on', on);
    document.documentElement.classList.toggle('tuning', on);
    $('go-word').textContent = on ? 'Stop' : 'Start';
    go.classList.toggle('is-playing', on);
    go.classList.toggle('go', !on);
    if (busy) go.setAttribute('aria-busy', 'true');
    else go.removeAttribute('aria-busy');
  }
  async function turnOn() {
    if (!navigator.mediaDevices?.getUserMedia) return void say("This browser can’t use a microphone.");
    const mine = (power = new AbortController());
    say('');
    paintGo();
    meter = null;
    // a phone that lies next to the guitar shouldn't go dark. Safari takes this only right after the press, and the question about the microphone may take longer
    const lock = (navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock?.request('screen').catch(() => null);
    mine.signal.addEventListener('abort', () => void lock?.then((held) => held?.release()).catch(() => {}));
    try {
      await openMicrophone(
        mine.signal,
        (samples, rate) => {
          meter ??= new Meter(rate);
          meter.push(samples, hear);
          const now = performance.now();
          if (samples.some((x) => x)) aliveAt = now;
          if (deaf !== now - aliveAt > DEAF) {
            deaf = !deaf;
            if (deaf) clear(); // the note from before would stand in the way
            say(deaf ? 'No sound is coming from the microphone.' : '');
          }
          if (now - playedAt < FORGOTTEN * 60_000) return;
          turnOff();
          say(`The microphone is off. Nothing was played for ${FORGOTTEN} minutes.`);
        },
        () => {
          turnOff();
          say('The microphone was turned off.');
        },
      );
      if (mine.signal.aborted) return;
      on = true;
      deaf = false;
      heardAt = sound;
      aliveAt = playedAt = performance.now();
      paintGo();
      clear();
    } catch (e) {
      if (mine.signal.aborted) return;
      turnOff();
      const why = e instanceof DOMException ? e.name : '';
      say(why === 'NotAllowedError' ? 'Allow the microphone in your browser, then press Start.' : why === 'NotFoundError' ? 'No microphone was found.' : "The microphone can’t be used right now.");
    }
  }
  function turnOff() {
    power?.abort();
    power = null;
    on = false;
    meter = null;
    paintGo();
    clear();
  }
  go.addEventListener('click', () => {
    hiddenAt = 0;
    if (power) turnOff();
    else {
      for (const label of cells()) nameString(label, false);
      void turnOn();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      // off while nobody sees the page, and on again when they are back
      if (!power) return;
      turnOff();
      hiddenAt = Date.now();
    } else if (hiddenAt) {
      if (Date.now() - hiddenAt < COMES_BACK) void turnOn();
      hiddenAt = 0;
    }
  });
  addEventListener('pagehide', () => {
    hiddenAt = 0;
    turnOff();
  });

  /* ---------- the choices ---------- */
  function paintStrings() {
    row.hidden = !tuning;
    held = null;
    if (!tuning) return void row.replaceChildren(row.firstElementChild!);
    const each = tuning.strings.map(({ name }, i) => {
      const label = document.createElement('label');
      label.dataset.string = String(i);
      label.innerHTML = '<input type="radio" name="string" /><span><b></b><svg viewBox="0 0 16 12" aria-hidden="true"><path d="M2 6.5 6 10.5 14 1.5" /></svg></span>';
      label.querySelector('input')!.value = String(i);
      label.querySelector('b')!.innerHTML = '<span class="sr-only"></span><span aria-hidden="true"></span>';
      label.querySelector('b [aria-hidden]')!.textContent = name;
      nameString(label, false);
      return label;
    });
    const auto = document.createElement('label');
    auto.innerHTML = '<input type="radio" name="string" value="auto" checked /><span><b>Auto</b></span>';
    row.replaceChildren(row.firstElementChild!, auto, ...each);
    auto.querySelector('input')!.checked = true; // Safari forgets it when this takes the place of another one that was chosen
  }
  row.addEventListener('change', (e) => {
    const { value } = e.target as HTMLInputElement;
    held = value === 'auto' ? null : Number(value);
    clear();
  });
  tunings.value = tuning?.id ?? 'any';
  tunings.addEventListener('change', () => {
    tuning = TUNINGS.find((t) => t.id === tunings.value) ?? null;
    kept.set('tuner.tuning', tunings.value);
    paintStrings();
    clear();
  });

  const setPitch = (hz: number, chosen = true) => {
    const before = a4;
    a4 = Math.min(HIGHEST_A4, Math.max(LOWEST_A4, Math.round((Number.isFinite(hz) ? hz : a4) * 10) / 10));
    pitch.value = String(a4);
    // not really disabled, or the one that has the focus would lose it there
    $('a4-down').ariaDisabled = String(a4 <= LOWEST_A4);
    $('a4-up').ariaDisabled = String(a4 >= HIGHEST_A4);
    if (!chosen || a4 === before) return;
    for (const label of cells()) nameString(label, false); // they were in tune with another A
    kept.set('tuner.a4', a4);
  };
  pitch.addEventListener('change', () => setPitch(pitch.value ? Number(pitch.value) : A4));
  let saying: ReturnType<typeof setTimeout> | undefined;
  for (const [id, by] of [['a4-down', -1], ['a4-up', 1]] as const)
    $(id).addEventListener('click', () => {
      setPitch(a4 + by);
      // for a screen reader, which doesn't hear the number from the button
      clearTimeout(saying);
      $('spoken').textContent = said = '';
      saying = setTimeout(() => ($('spoken').textContent = `${a4} Hz`), SAY_AFTER);
    });

  setPitch(a4, false);
  paintStrings();
  paintGo();
  clear();
  return { leave: async () => turnOff(), stop: async () => turnOff() };
}

export function openTuner(): void {
  const load = async (account: Parameters<typeof Preferences.of>[0]) => {
    const kept = await Preferences.of(account);
    return () => start(kept);
  };
  openGate({ load, loadHere: load });
}
