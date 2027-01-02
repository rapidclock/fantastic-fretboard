/** The Harmonizer page: the chords of a song, the tune over them, and where it can go from here. */
import { openGate } from '../account/gate';
import { Preferences } from '../account/preferences';
import { keepInAddress } from '../address';
import { preloadAll } from '../audio';
import { $, forBoth } from '../chord-lookup/parts';
import { chordOn, over, spokenChord, symbolOf, type Chord } from '../harmony/chords';
import { chordAt, keyFromHash, keyName, keyNotes, type Key } from '../harmony/keys';
import { noteAt, pitchOf, type NoteName } from '../harmony/notes';
import { isOdd } from '../harmony/suggest';
import { noteMarks, type Mark } from '../neck';
import { mountNeck, type NeckContent } from '../neck-view';
import { pitchClassAt, type PitchClass } from '../theory';
import { to } from '../url';
import { chordsFromHash, chordsHash, MOST_CHORDS } from './address';
import { homesOf } from './homes';
import { nameIn, namesIn } from './names';
import { holding, optionsFor, type Column } from './options';
import { chordsIn, EMPTY, isEmpty, MOST_NOTES, pitchesOf, sameChords, songFrom, songOf, written, type Place, type Song } from './song';
import { hear, hush, pluck } from './sound';
import { bassesHtml, columnsHtml, listed, sameChord, sheetHtml, sizeOf, waysHtml } from './view';
import { startingWay, waysOf, type Turn } from './ways';

const LAST = 'harmonizer.last';
const FRETBOARD = 'harmonizer.fretboard';
/** How long a chord has in the song, and how long one that was pressed stays lit. */
const IN_SONG = 1700;
const ALONE = 1100;
/** What a note is called while the song says nothing about its key. */
const NAMES: readonly NoteName[] = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];

const plain = ({ bass, ...c }: Chord): Chord => c;

/** What the address asks for: chords, or a song that starts in a key. */
function songIn(hash: string): Song | null {
  const asked = chordsFromHash(hash);
  if (asked) return songOf(asked.chords);
  const key = keyFromHash(hash);
  return key && songOf([chordAt(key, '1', key.mode === 'minor' ? 'm' : 'maj')], true);
}

function start(kept: Preferences): void {
  let places: readonly Place[] = [EMPTY];
  /** The place that is being worked on, and the chord it had when it was opened. Its card stays on show, also while others are tried. */
  let open = 0;
  let opened: Chord | null = null;
  /** The keys that the song could be in, the likeliest first. */
  let homes: Key[] = [];
  /** The root whose chords all have a button. */
  let root: PitchClass = 0;
  /** The place that sounds. */
  let playing = -1;
  let isPlayingAll = false;
  let showsAll = false;
  let hasNeck = kept.get<boolean>(FRETBOARD, true);
  const past: Song[] = [];
  let columns: Column[] = [];
  let turns: Turn[] = [];
  /** Eight places side by side, and four on a phone. */
  const phone = matchMedia('(max-width: 700px)');

  /* The song */

  const chordOf = (i: number): Chord | null => places[i]?.way?.chord ?? null;
  const shapeOf = (i: number) => places[i]?.way?.shape.frets ?? null;
  const pieces = (all: readonly Place[], without = -1) => all.map((p, i) => ({ chord: i === without ? null : (p.way?.chord ?? null), tune: pitchesOf(p) }));
  const withPlace = (p: Partial<Place>): Place[] => places.map((old, i) => (i === open ? { ...old, ...p } : old));
  /** The notes of the keys, and then the 7 and 6 that a minor key can raise: G♯ and not A♭ where home is Am. */
  const ownNotes = (): NoteName[] => [...homes.flatMap(keyNotes), ...homes.filter((k) => k.mode === 'minor').flatMap((k) => ['7', '6'].map((d) => noteAt(k.tonic, d)).filter((n) => !isOdd(n)))];
  /** The name that the song would write: B♭ and not A♯ where home is F. */
  const nameOf = (pitch: PitchClass, c: Chord | null = null): NoteName => [...(c?.notes ?? []), ...ownNotes()].find((n) => pitchOf(n) === pitch) ?? NAMES[pitch];
  const named = (pitch: PitchClass, type: string): Chord => (homes.length ? nameIn(homes[0], chordOn(pitch, type), chordOf(open + 1)) : chordOn(pitch, type));

  /** Shows a song. Places without anything go away, except for the one that is open. */
  function show(next: Song, isOther = true) {
    homes = homesOf(pieces(next.places));
    const stays = next.places.map((p, i) => i === next.open || !isEmpty(p));
    open = stays.slice(0, next.open).filter(Boolean).length;
    const left = next.places.filter((_, i) => stays[i]);
    const names = homes.length ? namesIn(homes[0], left.map((p) => p.way?.chord ?? null)) : [];
    places = left.map((p, i) => (p.way && names[i] ? { ...p, way: { ...p.way, chord: names[i] } } : p));
    const here = chordOf(open);
    if (isOther) opened = here;
    if (here) root = pitchOf(here.root);
    render();
  }
  const address = () => keepInAddress(() => (chordsIn(places).length ? chordsHash({ chords: chordsIn(places) }) : location.pathname + location.search), () => ({ ...history.state, song: written({ places, open }) }));
  /** Shows a song and keeps it for the next visit. `isOther` if it has another place open than before. */
  function go(next: Song, isOther = true) {
    show(next, isOther);
    address();
    kept.set(LAST, written({ places, open }));
  }
  /** Changes the song in a way that can be undone. */
  function change(next: readonly Place[], at = open, isOther = false) {
    // the same again is nothing to take back
    if (written({ places: next, open: at }) !== written({ places, open })) past.push({ places, open });
    go({ places: next, open: at }, isOther);
  }

  /* What the page makes of it */

  function think() {
    const tune = pitchesOf(places[open]);
    const keys = homesOf(pieces(places, open));
    const chords = (from: number, to: number) => places.slice(from, to).flatMap((p) => (p.way ? [plain(p.way.chord)] : []));
    const others = [...chords(0, open), ...chords(open + 1, places.length)];
    if (!others.length) return tune.length ? holding(tune, keys) : [];
    const gap = places.findIndex((p) => !p.way);
    const lead = gap < 0 || gap >= open ? chords(0, open) : [];
    return optionsFor({ before: chordOf(open - 1), after: chordOf(open + 1), others, lead, isStart: !open, homes: keys, tune });
  }

  function paintHome() {
    const names = homes.map((k) => `<b>${k.tonic}${k.mode === 'minor' ? 'm' : ''}</b>`);
    const words = names.length > 1 ? 'Home could be' : 'Home sounds like';
    const html = names.length ? forBoth(`${words} ${listed(homes.map((k) => keyName(k)), 'or')}`, `${words} ${listed(names, 'or')}`) : '';
    if ($('home').innerHTML !== html) $('home').innerHTML = html;
  }
  function paintAny(isFirst: boolean) {
    const c = chordOf(open);
    const any = $('any');
    any.classList.toggle('is-first', isFirst);
    $('any-title').textContent = !isFirst ? 'Any other chord' : open ? 'Which chord goes here?' : 'Which chord do you start with?';
    $('any-says').innerHTML = c && isFirst ? 'Then press <b>+</b> for the next one.' : 'Choose a root, then press a chord.';
    // the first chord is picked here, so it comes before everything else
    if (isFirst && $('options').firstElementChild !== any) $('options').prepend(any);
    if (!isFirst && $('where').nextElementSibling !== any) $('where').after(any);
    for (const b of $('roots').querySelectorAll('button')) b.setAttribute('aria-pressed', String(Number(b.dataset.root) === root));
    for (const b of $('kinds').querySelectorAll('button')) {
      const o = named(root, b.dataset.kind!);
      const name = symbolOf(o);
      if (b.lastElementChild?.textContent !== name) b.innerHTML = forBoth(spokenChord(o), name);
      b.dataset.size = String(sizeOf(name));
      b.setAttribute('aria-pressed', String(sameChord(o, c)));
    }
    $('bass-name').classList.toggle('is-off', !c);
    $('basses').innerHTML = bassesHtml(c, NAMES);
  }
  function paintWhere(isFirst: boolean) {
    $('where').hidden = !columns.length;
    if (!columns.length) return;
    const tune = pitchesOf(places[open]);
    const mine = listed(tune.map((p) => nameOf(p)));
    const [x, y, z] = [open - 1, open, open + 1].map((i) => chordOf(i)).map((c) => c && symbolOf(c));
    $('where-title').textContent = isFirst ? `Which chord holds your ${mine}?` : x && z ? `Between ${x} and ${z}, where do you want to go?` : x ? `After ${x}, where do you want to go?` : open ? 'Where do you want to go?' : `${z ? `Before ${z}, where` : 'Where'} do you want to start?`;
    const order = !tune.length || isFirst ? '' : tune.length > 3 ? 'Chords that hold more of your notes come first. ' : `Chords that hold your ${mine} come first. `;
    const canGoOn = open === places.length - 1 && places.length < MOST_CHORDS;
    const swap = (name: string) => `${order}Press another to swap ${name}${canGoOn ? ', or <b>+</b> to go on' : ''}.`;
    $('where-says').innerHTML = `<span>${y ? swap(y) : `${order}Press one to hear it.`}</span>`;
    $('where-says').dataset.room = swap('C♯maj7♯11').replace(/<.+?>/g, '');
    const isShown = (o: Column['options'][number], at: number, { options }: Column) => showsAll || at < options.filter((one) => !one.isFar).slice(0, 3).length || sameChord(o.chord, opened);
    const more = $('more');
    more.hidden = !showsAll && columns.every((c) => c.options.every((o, i) => isShown(o, i, c)));
    more.textContent = showsAll ? 'Fewer options' : 'More options';
    more.setAttribute('aria-expanded', String(showsAll));
    $('columns').innerHTML = columnsHtml(columns, isShown, chordOf(open), tune, nameOf);
    $('columns').classList.toggle('has-many', tune.length > 2);
  }
  function paintWays() {
    const way = places[open].way;
    $('play-it').hidden = !way;
    if (!way) return;
    const before = chordOf(open - 1);
    const found = waysOf(way.chord, shapeOf(open - 1));
    turns = found.turns;
    $('ways-title').textContent = `Ways to play ${symbolOf(turns.some((t) => t.isOther) ? way.chord : plain(way.chord))}`;
    const ways = $('ways');
    ways.dataset.turns = String(turns.length);
    ways.style.setProperty('--turns', String(turns.length));
    ways.style.setProperty('--each', String(Math.max(...turns.map((t) => t.ways.length))));
    ways.innerHTML = waysHtml(turns, way, before && { way: found.nearest, to: before });
  }
  function paintTune(isFirst: boolean) {
    const { way, notes } = places[open];
    $('tune-title').textContent = isFirst && !way && !notes.length ? 'Or start from a tune' : 'What do you play here?';
    $('tune-says').textContent = notes.length >= MOST_NOTES ? 'Eight is the most for one chord.' : notes.length ? 'To take one out, press it at the top.' : 'Press the notes.';
    // without the fretboard only its button is left, where it was
    for (const id of ['tune-title', 'tune-says', 'neck-box']) $(id).hidden = !hasNeck;
    $('neck-off').textContent = hasNeck ? 'Hide fretboard' : 'Show fretboard';
    $('neck-off').setAttribute('aria-expanded', String(hasNeck));
    neck.show(onNeck);
  }

  /** An element that can take the focus. */
  const find = (id: string | undefined) => (id ? document.querySelector<HTMLButtonElement>(`#harmonizer [data-id="${id}"]:not(:disabled, [hidden])`) : null);
  function render() {
    const had = document.activeElement?.closest<HTMLElement>('#harmonizer [data-id]')?.dataset.id;
    columns = think();
    const isFirst = places.every((p, i) => i === open || !p.way);
    paintHome();
    $('sheet').innerHTML = sheetHtml({ places, open }, playing, phone.matches, nameOf);
    paintAny(isFirst);
    paintTune(isFirst);
    paintWhere(isFirst);
    paintWays();
    const chords = chordsIn(places);
    $<HTMLButtonElement>('undo').disabled = !past.length;
    $<HTMLButtonElement>('clear').disabled = places.every(isEmpty);
    $<HTMLButtonElement>('play').disabled = !chords.length;
    const jam = $<HTMLAnchorElement>('jam');
    if (chords.length) {
      jam.href = to('/tools/jam-mode/') + chordsHash({ chords, key: homes[0] });
      for (const name of ['role', 'aria-disabled']) jam.removeAttribute(name);
    } else {
      // it stays where it is, and leads nowhere yet
      jam.removeAttribute('href');
      jam.setAttribute('role', 'link');
      jam.setAttribute('aria-disabled', 'true');
    }
    // what was pressed may be gone by now, or have nothing left to do
    if (had) (find(had) ?? find(`chord-${open}`))?.focus({ preventScroll: true });
  }

  /* The fretboard: natural notes are faint, and the others show once the pointer is there. What the tune plays here is gold. */

  const svg = $<SVGSVGElement>('neck');
  function onNeck(): NeckContent {
    const on = new Set(places[open].notes.map(([s, f]) => `${s}-${f}`));
    const marks = noteMarks(true, false).map(({ string, fret, kind }): Mark => {
      const isOn = on.has(`${string}-${fret}`);
      return { string, fret, label: nameOf(pitchClassAt(string, fret)), kind: isOn ? 'hit' : 'ghost', tint: !isOn && kind === 'accidental' ? 'is-sharp' : undefined };
    });
    return { marks, press: 'spots', pressed: [...on], across: 158, taper: 22 };
  }
  const unmark = () => svg.querySelector('.is-near')?.classList.remove('is-near');
  const neck = mountNeck(svg, onNeck, {
    onPress: pressNote,
    onReach(s, f) {
      unmark();
      svg.querySelector(`.is-sharp[data-at="${s}-${f}"]`)?.classList.add('is-near');
    },
    tallLength: () => 430,
  });
  svg.addEventListener('pointerleave', unmark);

  /* The sound */

  function light(i: number) {
    playing = i;
    for (const el of $('sheet').querySelectorAll('.is-playing')) el.classList.remove('is-playing');
    $('sheet').querySelector(`.chord[data-open="${i}"]`)?.closest('.place')?.classList.add('is-playing');
    $('sheet').querySelector(`.off[data-off="${i}"]`)?.classList.add('is-playing');
  }
  function paintPlay(isOn: boolean) {
    isPlayingAll = isOn;
    $('play').classList.toggle('is-playing', isOn);
    $('play-says').textContent = isOn ? 'Stop' : 'Play';
  }
  function rest() {
    paintPlay(false);
    light(-1);
  }
  function stop() {
    hush();
    rest();
  }
  const stepOf = (i: number) => (places[i].way ? [{ at: i, frets: places[i].way!.shape.frets }] : []);
  /** Plays the chord of the open place, and nothing else. */
  async function playHere() {
    paintPlay(false);
    if (await hear(stepOf(open), ALONE, light)) light(-1);
  }
  async function playAll() {
    paintPlay(true);
    if (await hear(places.flatMap((_, i) => stepOf(i)), IN_SONG, light)) rest();
  }
  $('play').addEventListener('click', () => (isPlayingAll ? stop() : void playAll()));
  document.addEventListener('visibilitychange', () => document.hidden && isPlayingAll && stop());

  /* What people do */

  const say = (words: string) => ($('said').textContent = words);

  /** Puts a chord in the open place. Another one takes its place, until someone goes on. */
  function pick(c: Chord) {
    change(withPlace({ way: startingWay(c, shapeOf(open - 1)) }));
    say(`${spokenChord(c)}, chord ${open + 1}`);
    void playHere();
  }
  /** A press on the neck plays that note, and puts it in the tune if it isn't there. Only a press up in the tune takes one out. */
  function pressNote(s: number, f: number) {
    stop();
    pluck(s, f);
    const { notes } = places[open];
    const isNew = !notes.some(([a, b]) => a === s && b === f);
    if (isNew && notes.length < MOST_NOTES) inPlace(() => svg, () => change(withPlace({ notes: [...notes, [s, f]] })));
    neck.swing(s, f);
  }
  /** A new place to fill, before the one at `at`. */
  function insert(at: number) {
    stop();
    go({ places: [...places.slice(0, at), EMPTY, ...places.slice(at)], open: at });
  }
  function remove(at: number) {
    stop();
    const left = places.filter((_, i) => i !== at);
    // what comes after it moves up, and at the end there is a new place to fill
    change(at < left.length ? left : [...left, EMPTY], at, true);
  }
  /** Opens a place. A press on its chord plays it too, and a press on its tune is silent. */
  function openPlace(i: number, isChord: boolean) {
    stop();
    if (i !== open) go({ places, open: i });
    if (isChord) void playHere();
  }
  function undo() {
    const was = past.pop();
    if (!was) return;
    stop();
    go(was);
  }

  /** Keeps what is being pressed where it is on the screen, also when something above it gets higher. */
  function inPlace(what: () => Element | null, act: () => void) {
    const before = what()?.getBoundingClientRect().top;
    act();
    const after = what()?.getBoundingClientRect().top;
    if (before !== undefined && after && after !== before) scrollBy({ top: after - before, behavior: 'instant' });
  }
  function press(el: HTMLElement) {
    const d = el.dataset;
    const two = (pair: string) => pair.split('-').map(Number);
    if (d.card) {
      const [k, i] = two(d.card);
      pick(columns[k].options[i].chord);
    } else if (d.root) {
      root = Number(d.root);
      render();
    } else if (d.kind) pick(named(root, d.kind));
    else if (d.bass) pick(over(chordOf(open)!, Number(d.bass)));
    else if (d.way) {
      const [k, i] = two(d.way);
      change(withPlace({ way: turns[k].ways[i] }));
      void playHere();
    } else if (d.offNote) change(withPlace({ notes: places[open].notes.filter((_, n) => n !== Number(d.offNote)) }));
    else if (d.gap) insert(Number(d.gap));
    else if (d.next !== undefined) insert(places.length);
    else if (d.off) remove(Number(d.off));
    else if (d.open) openPlace(Number(d.open), !el.closest('.is-tune'));
  }
  $('harmonizer').addEventListener('click', (e) => {
    const el = (e.target as Element).closest<HTMLElement>('button, [data-open]');
    if (el) inPlace(() => (el.isConnected ? el : find(el.dataset.id)), () => press(el));
  });
  $('more').addEventListener('click', () => {
    showsAll = !showsAll;
    render();
  });
  $('neck-off').addEventListener('click', () => {
    hasNeck = !hasNeck;
    kept.set(FRETBOARD, hasNeck);
    render();
  });
  $('undo').addEventListener('click', undo);
  $('clear').addEventListener('click', () => {
    stop();
    change([EMPTY], 0, true);
  });
  phone.addEventListener('change', render);

  /* Where it starts: with what the address asks for, or else as it was last time. Nothing is kept before someone changes something */

  const isSame = (a: Song, b: Song) => sameChords(chordsIn(a.places), chordsIn(b.places));
  const keepForUndo = (song: Song) => void (song.places.every(isEmpty) || past.push(song));
  /** What was here before a reload, or before someone left and came back. An address has only the chords, and this has the tune and the shapes too. */
  const wasHere = () => songFrom(String(history.state?.song ?? ''));
  /** An address with a key or chords that don't exist gives way to what the page shows. */
  const unread = () => void (/^#(key|chords)=/.test(location.hash) && address());
  const saved = songFrom(kept.get(LAST, '')) ?? songOf([]);
  const asked = songIn(location.hash);
  const first = [wasHere(), saved].find((song) => song && (!asked || isSame(asked, song))) ?? asked!;
  if (written(first) !== written(saved)) keepForUndo(saved);
  show(first);
  if (!asked) unread();
  addEventListener('hashchange', () => {
    const next = songIn(location.hash);
    if (!next) return unread();
    if (isSame(next, { places, open })) return;
    const before = wasHere();
    stop();
    keepForUndo({ places, open });
    show(before && isSame(next, before) ? before : next);
  });
  void preloadAll();
}

export function openHarmonizer(): void {
  openGate({
    async load(account) {
      const kept = await Preferences.of(account);
      return () => start(kept);
    },
  });
}
