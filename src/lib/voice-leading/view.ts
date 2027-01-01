/**
 * The voice leading of one progression: its chords on a few neighboring strings,
 * as a picture of the notes that stay and move, on the neck, and to hear. A switch
 * turns it off, to compare. The markup is in src/components/VoiceLeading.astro.
 */
import type { Progression } from '../../data/progressions';
import { preload, silence, strum, wakeAudio } from '../audio';
import { homeName } from '../progressions/keys';
import { Player } from '../progressions/player';
import { spansOf } from '../progressions/strip';
import { gripAt, GLIDE, STEP, type Scene } from './draw';
import { mountHand } from './hand';
import { headsHtml } from './heads';
import { levelsOf } from './loudness';
import { barreLoop, changesIn, easiest, loopsOn, middleOf, movement, nearest, placesOf, rangeOf, SETS, stopsIn, stringsFor, type Change, type Grip, type Place, type Stop, type Strings } from './paths';
import { mountPicture } from './picture';
import { mountSlider } from './slider';

const PLACES: Record<Place, string> = { low: 'Low', middle: 'Middle', high: 'High' };
/** Seconds from string to string. Quicker than elsewhere, because the change counts and not the strum. */
const GAP = 0.026;
/** A chord that was pressed by itself lights up for this long, in milliseconds. */
const RINGS = 1600;

/** What the page does when something changes here. */
export interface Around {
  leave(): void;
  rekey(home: number): void;
  tempo(bpm: number): void;
}
export interface Opening {
  progression: Progression;
  /** What screen readers call it. */
  title: string;
  home: number;
  bpm: number;
}

export function mountVoiceLeading(root: HTMLElement, around: Around) {
  const part = <T extends Element = HTMLElement>(name: string) => root.querySelector<T>(`[data-part="${name}"]`)!;
  const [heads, count34, places] = [part('heads'), part('count'), part('places')];
  const play = part<HTMLButtonElement>('play');
  const key = part<HTMLSelectElement>('key');
  const tempo = part<HTMLInputElement>('tempo');
  const on = part<HTMLInputElement>('on');
  const board = part<SVGSVGElement>('board');

  let progression: Progression;
  let changes: Change[] = [];
  let end: number[] = [];
  let home = 0;
  let isLeading = true;
  let picked: Strings | null = null; // by hand, so they stay for the next progression
  let place: Place | null = null; // by hand as well
  let near = 0; // the fret that the hand is around. It stays there in another key and on other strings

  /* What follows from that */
  let stops: Stop[] = [];
  let free: Strings[] = []; // the strings on which every chord can be held
  let strings: Strings = SETS[0];
  let led = new Map<Place, Grip[]>();
  let barred: Grip[] = [];

  let isRinging = false;
  const scene: Scene = { loop: [], isClosed: false, at: 0, get isOn() { return player.playing || isRinging; } };
  const picture = mountPicture({ box: part('scroller'), heads, board }, scene);
  const hand = mountHand(part<SVGSVGElement>('neck'), scene);
  const slider = mountSlider(part('six'), pickStrings);

  /* ---------- the loop ---------- */

  const last = () => changes.length;
  const columnOf = (span: number) => (end.includes(span) ? last() : changes.findIndex(({ spans }) => spans.includes(span)));

  function work(): void {
    stops = stopsIn(changes, homeName(progression, home));
    free = SETS.filter((set) => loopsOn(stops, set).length);
    strings = picked ? nearest(free, picked.low, picked.count) : stringsFor(stops);
    barred = barreLoop(stops, strings);
    led = placesOf(stops, strings, barred);
  }
  const placeNow = (): Place => {
    const far = (loop: Grip[]) => Math.abs(middleOf(loop) - near);
    return place && led.has(place) ? place : [...led].reduce((a, b) => (far(b[1]) < far(a[1]) ? b : a))[0];
  };
  /** Where voice leading moves the fingers no less, there is nothing to compare. */
  const isShorter = () => [...led.values()].some((loop) => movement(loop) < movement(barred));

  /** The most half steps between the lowest and the highest note, in any key and on any strings of as many. */
  const ranges = new Map<string, number>();
  function widest(): number {
    const id = `${progression.id} ${strings.count}`;
    if (!ranges.has(id)) {
      const all = Array.from({ length: 12 }, (_, at) => stopsIn(changes, homeName(progression, at)));
      const sets = SETS.filter(({ count }) => count === strings.count);
      const loops = all.flatMap((chords) => sets.flatMap((set) => {
        const ways = loopsOn(chords, set);
        return ways.length ? [...ways, barreLoop(chords, set)] : [];
      }));
      ranges.set(id, Math.max(...loops.map(rangeOf)));
    }
    return ranges.get(id)!;
  }

  /* ---------- sound ---------- */

  /** From one chord to the next, the notes that move are heard above those that stay. */
  function sound(column: number, before: number | null): Promise<void> {
    const grip = gripAt(scene, column);
    const levels = levelsOf(grip, before === null ? null : gripAt(scene, before));
    wakeAudio();
    return strum(grip.frets.map((fret, i) => ({ string: grip.low + i, fret, level: levels[i] })), GAP);
  }

  let heard: number | null = null; // the column that sounded last, while the loop plays
  let isStarting = false;
  const player = new Player(
    (span) => {
      const column = columnOf(span);
      // a chord that is struck again isn't a change
      const before = heard === null || heard % last() === column % last() ? null : heard;
      heard = column;
      return sound(column, before);
    },
    (span) => {
      play.classList.toggle('is-playing', span !== null);
      play.querySelector('span')!.textContent = span === null ? 'Play' : 'Stop';
      if (span === null) return rest();
      const from = scene.at;
      scene.at = columnOf(span);
      hand.pluck();
      if (from === scene.at && !isStarting) return;
      picture.step(isStarting ? null : from);
      hand.show(STEP);
      isStarting = false;
    },
  );

  /** Nothing sounds any more. */
  function rest(): void {
    isRinging = false;
    picture.rest();
    picture.light();
    hand.show();
  }
  let fading: ReturnType<typeof setTimeout> | undefined;
  function hush(): void {
    clearTimeout(fading);
    isRinging = false;
    player.stop();
    silence();
  }
  function start(): void {
    clearTimeout(fading);
    isRinging = false;
    heard = null;
    isStarting = true;
    player.start(spansOf(progression));
  }
  /** One chord by itself. */
  function press(column: number): void {
    player.stop();
    clearTimeout(fading);
    fading = setTimeout(rest, RINGS);
    const from = scene.at;
    scene.at = column;
    isRinging = true;
    void sound(column, null);
    hand.pluck();
    picture.step(from);
    hand.show(from === column ? 0 : STEP);
  }

  /* ---------- the choices ---------- */

  /** What is chosen lies on a pill, which slides from one choice to the next. */
  function slidePill(box: HTMLElement, glide: boolean): void {
    const chosen = box.querySelector('input:checked')?.closest('label');
    if (!chosen) return;
    const pill = box.querySelector<HTMLElement>('.pill')!;
    box.classList.toggle('at-once', !glide);
    pill.style.width = `${chosen.offsetWidth}px`;
    pill.style.translate = `${chosen.offsetLeft}px 0`;
  }
  function drawChoices(glide: boolean): void {
    key.value = String(home);
    on.checked = isLeading;
    on.closest('label')!.classList.toggle('is-idle', !isShorter());
    for (const input of count34.querySelectorAll('input')) input.checked = Number(input.value) === strings.count;
    slidePill(count34, glide);
    slider.show(strings, free, glide);
    const names = [...led.keys()];
    if ([...places.querySelectorAll('input')].map(({ value }) => value).join() !== names.join())
      places.innerHTML = `<legend class="sr-only">Where on the neck</legend><i class="pill"></i>${names.map((name) => `<label><input type="radio" name="vl-place" value="${name}" /><span>${PLACES[name]}</span></label>`).join('')}`;
    for (const input of places.querySelectorAll('input')) {
      input.checked = input.value === placeNow();
      input.disabled = !isLeading && isShorter(); // without voice leading there is one way, wherever it is
    }
    places.classList.toggle('is-idle', names.length < 2);
    slidePill(places, glide);
  }

  /** Takes the way that is chosen, and writes its chords. */
  function take(): void {
    scene.loop = isLeading || !isShorter() ? led.get(placeNow())! : barred;
    for (const { low, frets } of scene.loop) frets.forEach((fret, i) => void preload(low + i, fret));
    heads.innerHTML = headsHtml(progression, stops, end, scene);
  }
  function draw(glide: boolean): void {
    drawChoices(glide);
    picture.show(Math.max(...[...led.values(), barred].map(rangeOf)), widest(), glide);
    hand.use(glide);
    hand.show(glide ? GLIDE : 0);
  }
  /** Shows another way. Every note glides to its new place. */
  function change(): void {
    take();
    draw(true);
  }
  function rework(): void {
    work();
    change();
  }
  /** Draws everything anew, as wide as the page is now. */
  function fit(): void {
    picture.fit();
    hand.fit();
    draw(false);
  }
  function pickStrings(to: Strings): void {
    picked = to;
    rework();
  }

  key.addEventListener('change', () => {
    home = Number(key.value);
    around.rekey(home);
    rework();
  });
  // where the open list is a grid of four in a row, the arrow keys go where they point
  key.addEventListener('keydown', (event) => {
    const at = [...key.options].indexOf(event.target as HTMLOptionElement);
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -4, ArrowDown: 4 }[event.key];
    if (at < 0 || !step || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    key.options[at + step]?.focus();
  });
  on.addEventListener('change', () => {
    isLeading = on.checked;
    change();
  });
  // from three strings to four, the one below comes in, and from four to three it goes
  count34.addEventListener('change', () => {
    const count = Number(count34.querySelector<HTMLInputElement>('input:checked')!.value);
    pickStrings(nearest(free, strings.low + strings.count - count, count));
  });
  places.addEventListener('change', () => {
    place = places.querySelector<HTMLInputElement>('input:checked')!.value as Place;
    near = middleOf(led.get(place)!);
    change();
  });
  const showTempo = (bpm: number) => {
    player.bpm = bpm;
    tempo.value = String(bpm);
    part('bpm').textContent = `${bpm} bpm`;
  };
  tempo.addEventListener('input', () => {
    showTempo(Number(tempo.value));
    around.tempo(player.bpm);
  });

  root.addEventListener('click', (event) => {
    const target = event.target as Element;
    const cell = target.closest<HTMLElement>('[data-column]');
    if (cell) return press(Number(cell.dataset.column));
    switch (target.closest<HTMLElement>('[data-do]')?.dataset.do) {
      case 'play':
        return player.playing ? hush() : start();
      case 'leave':
        return around.leave();
    }
  });
  const hover = (column: number | null) => heads.querySelectorAll('.cell').forEach((cell, i) => cell.classList.toggle('is-over', i === column));
  board.addEventListener('click', (event) => press(picture.columnAt(event.clientX)));
  board.addEventListener('pointermove', (event) => { if (event.pointerType === 'mouse') hover(picture.columnAt(event.clientX)); });
  board.addEventListener('pointerleave', () => hover(null));
  addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || root.hidden) return;
    // the open list of keys only closes itself
    if (!(CSS.supports('selector(:open)') && key.matches(':open'))) around.leave();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden && player.playing) hush(); });

  let [width, size] = [0, ''];
  new ResizeObserver(() => {
    const now = `${innerWidth} ${innerHeight}`;
    // in a window of the same size it was a scrollbar that went, because the drawing got less tall. It would come back, and go again
    if (root.hidden || root.clientWidth === width || (size === now && root.clientWidth > width)) return;
    [width, size] = [root.clientWidth, now];
    fit();
  }).observe(root);
  // letters of another width move the pills
  document.fonts.addEventListener('loadingdone', () => { if (!root.hidden) drawChoices(false); });

  return {
    open({ progression: next, title, home: at, bpm }: Opening): void {
      hush(); // another one may be playing
      progression = next;
      ({ changes, end } = changesIn(progression));
      home = at;
      isLeading = true;
      place = null;
      scene.at = 0;
      scene.isClosed = !!end.length;
      part('title').textContent = title;
      key.innerHTML = Array.from({ length: 12 }, (_, i) => `<option value="${i}">${homeName(progression, i)}<span> ${progression.mode}</span></option>`).join('');
      showTempo(bpm);
      root.hidden = false;
      work();
      near = middleOf(led.get(easiest(led))!);
      [width, size] = [root.clientWidth, '']; // the device may have been turned since the last visit
      take();
      fit();
    },
    /** Another key from outside, after a step in the browser's history. */
    rekey(to: number): void {
      if (to === home) return;
      home = to;
      rework();
    },
    close(): void {
      hush();
      root.hidden = true;
    },
    /** For the keyboard and screen readers, which go on from here. */
    focus: () => root.querySelector('h1')!.focus({ preventScroll: true }),
  };
}
