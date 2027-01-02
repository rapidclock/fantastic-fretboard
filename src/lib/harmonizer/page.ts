/** The Harmonizer page: a key and all its chords, or a few chords and what fits them. */
import { keepInAddress } from '../address';
import { openGate } from '../account/gate';
import { Preferences } from '../account/preferences';
import { silence } from '../audio';
import { mountChordPanel, startingShape } from '../chord-panel';
import { strumFrets } from '../chord-card';
import { $, choose, chosen, forBoth } from '../chord-lookup/parts';
import { CHORD_TYPES, chordOn, spokenChord, symbolOf, type Chord } from '../harmony/chords';
import { guessKeys } from '../harmony/guess-key';
import { keyHash, keyName, keysOn, sameKey, type Key, type Mode } from '../harmony/keys';
import { pitchOf, spoken } from '../harmony/notes';
import type { Entry } from '../harmony/palette';
import { shapesFor } from '../harmony/shapes';
import { spelledIn, usualOn } from '../harmony/suggest';
import { readIn } from '../harmony/why';
import { mark, watchTiles } from '../tiles';
import { to } from '../url';
import { drawLists, type Offer } from './chords-view';
import { drawPalette, tell } from './key-view';
import { chordsHash, keptHash, MOST_CHORDS, stateOf, type State } from './state';

/** The kinds next to a chord, usual ones first. The rest are in a list. */
const KINDS = ['maj', 'm', '7', 'maj7', 'm7', 'sus4', 'dim', '5'];
const BEAT = 1100;
const LAST = 'harmonizer.last';
const same = (a: Chord, b: Chord) => pitchOf(a.root) === pitchOf(b.root) && a.type.id === b.type.id;

function start(kept: Preferences): void {
  const asked = stateOf(location.hash);
  const saved = stateOf(kept.get(LAST, ''));
  const first: State = asked ?? saved ?? { view: 'key', key: null, picked: null };
  let view = first.view;
  let key: Key = first.key ?? { tonic: 'C', mode: 'major' };
  /** My chords, and the key that was picked for them by hand. */
  let { chords, key: picked } = first.picked ?? saved?.picked ?? { chords: [], key: null };
  let at = Math.max(0, chords.length - 1);
  const before: { chords: Chord[]; at: number; picked: Key | null }[] = [];
  // an address with other chords shouldn't lose the ones that were kept
  if (asked?.picked && saved?.picked?.chords.length && chordsHash(asked.picked) !== chordsHash(saved.picked)) before.push({ chords: saved.picked.chords, at: 0, picked: saved.picked.key });

  let entries: Entry[] = [];
  /** Which chord of the key is kept in the panel. It stays on the same step when the key changes. */
  let on = 0;
  let offers: Offer[] = [];

  const panel = mountChordPanel($('chord'), chordOn(0, 'maj'), kept);
  const say = (words: string) => ($('said').textContent = words);
  /** The key that the chords are read in. */
  const keyOfChords = () => picked ?? guessKeys(chords)[0] ?? key;
  const chip = (i: number) => $('mine').querySelectorAll<HTMLElement>('.chip')[i];
  const address = () => keepInAddress(() => view === 'key' ? keyHash(key) : chordsHash({ chords, key: picked }));
  function remember() {
    address();
    kept.set(LAST, view === 'key' ? keptHash(key, { chords, key: picked }) : chordsHash({ chords, key: picked }));
  }

  /* Picking a key */

  function showEntry(i: number) {
    const told = tell(key, entries[i]);
    panel.show(told.chord, told);
    paintAdd();
  }
  function keepEntry(i: number) {
    on = i;
    mark($('palette').querySelector<HTMLElement>(`[data-i="${i}"]`));
    showEntry(i);
  }
  watchTiles($('palette'), {
    show: (tile) => showEntry(tile ? Number(tile.dataset.i) : on),
    keep(tile) {
      keepEntry(Number(tile.dataset.i));
      panel.play();
    },
  });
  function paintKey() {
    const { html, entries: list } = drawPalette(key);
    entries = list;
    $('palette').innerHTML = html;
    for (const row of $('palette').querySelectorAll('.steps')) row.querySelector('.tile')?.setAttribute('tabindex', '0');
    choose($('roots'), String(pitchOf(key.tonic)));
    choose($('mode'), key.mode);
    const other = keysOn(pitchOf(key.tonic), key.mode).find((k) => k.tonic !== key.tonic);
    const flip = $('respell');
    flip.hidden = !other;
    if (other) flip.textContent = `Write it as ${keyName(other)}`;
    $('key-name').textContent = keyName(key);
    keepEntry(on);
  }
  function setKey(k: Key) {
    if (k.mode !== key.mode) on = 0;
    key = k;
    paintKey();
    remember();
  }
  for (const id of ['roots', 'mode']) $(id).addEventListener('change', () => setKey(keysOn(Number(chosen($('roots'))), chosen($('mode')) as Mode)[0]));
  $('respell').addEventListener('click', () => setKey(keysOn(pitchOf(key.tonic), key.mode).find((k) => k.tonic !== key.tonic)!));
  // each row is one stop for the Tab key. Left and right go from step to step, up and down within one
  $('palette').addEventListener('keydown', (e) => {
    const tile = (e.target as Element).closest<HTMLElement>('.tile');
    if (!tile || e.altKey || e.ctrlKey || e.metaKey) return;
    const columns = [...tile.closest('.steps')!.children].map((s) => [...s.children] as HTMLElement[]).filter((s) => s.length);
    // where the steps have no columns of their own, every arrow goes to the next chord
    const flat = getComputedStyle(tile.parentElement!).display === 'contents';
    const steps = flat ? columns.flat().map((t) => [t]) : columns;
    const x = steps.findIndex((s) => s.includes(tile));
    const y = steps[x].indexOf(tile);
    const beside = (by: number) => {
      const s = steps[(x + by + steps.length) % steps.length];
      return s[Math.min(y, s.length - 1)];
    };
    const within = (by: number) => flat ? beside(by) : steps[x][(y + by + steps[x].length) % steps[x].length];
    const moves: Record<string, () => HTMLElement> = { ArrowRight: () => beside(1), ArrowLeft: () => beside(-1), ArrowDown: () => within(1), ArrowUp: () => within(-1), Home: () => steps[0][0], End: () => steps[steps.length - 1][0] };
    const next = moves[e.key]?.();
    if (!next) return;
    e.preventDefault();
    tile.tabIndex = -1;
    next.tabIndex = 0;
    next.focus();
    keepEntry(Number(next.dataset.i));
  });

  /** The button that puts the chord in the panel with my chords, or takes it out again. */
  const add = $<HTMLButtonElement>('add');
  function paintAdd() {
    const count = $('count');
    count.hidden = !chords.length;
    count.textContent = String(chords.length);
    const name = spokenChord(panel.chord);
    const has = chords.some((c) => same(c, panel.chord));
    const full = !has && chords.length >= MOST_CHORDS;
    add.disabled = full;
    add.classList.toggle('go', !has);
    add.innerHTML = full
      ? `${MOST_CHORDS} chords at most`
      : has
        ? forBoth(`Remove ${name} from my chords`, 'Remove<span class="long"> from my chords</span>')
        : forBoth(`Add ${name} to my chords`, 'Add<span class="long"> to my chords</span>');
  }
  add.addEventListener('click', () => {
    const name = spokenChord(panel.chord);
    keepForUndo();
    const i = chords.findLastIndex((c) => same(c, panel.chord));
    if (i >= 0) chords = chords.toSpliced(i, 1);
    else {
      if (!chords.length) picked = key;
      chords = [...chords, panel.chord];
    }
    if (!chords.length) picked = null;
    at = Math.max(0, chords.length - 1);
    paintAdd();
    remember();
    say(i >= 0 ? `${name} removed from my chords` : `${name} added to my chords`);
  });

  /* Picking chords */

  const keepForUndo = () => before.push({ chords, at, picked });
  function paintChords() {
    const has = chords.length > 0;
    const now = keyOfChords();
    const shown = chords.map((c) => spelledIn(now, c));
    at = Math.min(at, Math.max(0, chords.length - 1));
    $('mine').innerHTML = shown
      .map((c, i) => `<li${i === at ? ' class="is-at"' : ''}><button type="button" class="chip" data-i="${i}" aria-pressed="${i === at}">${forBoth(spokenChord(c), symbolOf(c))}</button><button type="button" class="off" data-i="${i}" aria-label="Remove ${spokenChord(c)}"><svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button></li>`)
      .join('');
    $('ask').hidden = has;
    $('mine').hidden = !has;
    for (const id of ['mine-doing', 'kinds', 'keys', 'ideas']) $(id).hidden = !has;
    $('chord').hidden = !has;
    $<HTMLButtonElement>('undo').disabled = !before.length;
    $('undo-first').hidden = has || !before.length;
    const full = chords.length >= MOST_CHORDS;
    $('add-one').textContent = full ? `${MOST_CHORDS} chords at most` : 'Add a chord';
    // once there is a key, each note offers the chord that the key has on it
    for (const b of $('more-roots').querySelectorAll<HTMLButtonElement>('button')) {
      const own = has ? usualOn(now, Number(b.dataset.pitch)) : null;
      b.setAttribute('aria-disabled', String(full)); // not disabled: the one that was just pressed keeps the focus
      b.classList.toggle('is-own', !!own);
      const extra = b.querySelector<HTMLElement>('.own')!;
      extra.innerHTML = own ? forBoth(`Add ${spokenChord(own)}`, `<b style="--long:${[...symbolOf(own)].length}">${symbolOf(own)}</b>`) : '';
    }
    paintAdd();
    if (!has) return;
    // in the key that is on show, also when it was only guessed
    $<HTMLAnchorElement>('jam').href = to('/tools/jam-mode/') + chordsHash({ chords: shown, key: now });

    const c = shown[at];
    /** The chord that a button gives: another kind can have another name for the root, C♯m next to D♭. */
    const asKind = (id: string) => spelledIn(now, chordOn(pitchOf(c.root), id));
    $('kinds-of').textContent = `Change ${symbolOf(c)} to`;
    $('kind-buttons').innerHTML = KINDS.map((id) => {
      const other = asKind(id);
      return `<button type="button" data-kind="${id}" aria-pressed="${id === c.type.id}">${forBoth(spokenChord(other), symbolOf(other))}</button>`;
    }).join('');
    const rest = $<HTMLSelectElement>('kind-rest');
    rest.innerHTML = `<option value="">More</option>${CHORD_TYPES.filter((t) => !KINDS.includes(t.id)).map((t) => `<option value="${t.id}"${t.id === c.type.id ? ' selected' : ''}>${symbolOf(asKind(t.id))}</option>`).join('')}`;
    rest.classList.toggle('is-on', !KINDS.includes(c.type.id));

    const likely = guessKeys(chords).slice(0, 4);
    if (!likely.some((k) => sameKey(k, now))) likely.push(now);
    $('likely').innerHTML = likely.map((k) => `<label><input type="radio" name="likely" value="${k.tonic} ${k.mode}"${sameKey(k, now) ? ' checked' : ''} aria-label="${spoken(keyName(k))}" /><span>${keyName(k)}</span></label>`).join('');
    $<HTMLSelectElement>('key-rest').value = '';
    $('guess').hidden = !picked;

    const lists = drawLists(now, shown, at, full);
    offers = lists.offers;
    $('goes').innerHTML = lists.goes;
    $('swaps').innerHTML = lists.swaps;
    $('counted').textContent = lists.counted;
    $('swaps-title').textContent = $('swaps-tab').textContent = `In place of ${symbolOf(c)}`;
    keepOffer(null);
    paintPlaying();
  }
  /** The suggestion that is kept in the panel, or else the chord of mine that is picked. */
  let offered: Offer | null = null;
  function showOffer(o: Offer | null) {
    if (!chords.length) return;
    if (o) return panel.show(o.chord, o);
    const now = keyOfChords();
    const c = spelledIn(now, chords[at]);
    panel.show(c, readIn(now, c));
  }
  function keepOffer(tile: HTMLElement | null) {
    offered = tile && offers[Number(tile.dataset.i)];
    mark(tile);
    showOffer(offered);
  }
  watchTiles($('ideas'), {
    show: (tile) => showOffer(tile ? offers[Number(tile.dataset.i)] : offered),
    keep(tile) {
      stop();
      keepOffer(tile);
      panel.play();
    },
  });
  function change(next: Chord[], where: number) {
    stop();
    keepForUndo();
    if (!next.length) picked = null;
    chords = next;
    at = where;
    paintChords();
    remember();
  }
  /** Adds a chord at the end, if there is room. */
  function put(c: Chord): boolean {
    if (chords.length >= MOST_CHORDS) return false;
    change([...chords, c], chords.length);
    return true;
  }

  $('more-roots').addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('button');
    if (!b) return;
    const pitch = Number(b.dataset.pitch);
    if (put(chords.length ? usualOn(keyOfChords(), pitch) : chordOn(pitch, 'maj'))) panel.play();
  });
  const kindTo = (id: string) => {
    stop();
    if (id && id !== chords[at].type.id) change(chords.with(at, chordOn(pitchOf(chords[at].root), id)), at);
    panel.play();
  };
  $('kind-buttons').addEventListener('click', (e) => {
    const id = (e.target as Element).closest<HTMLElement>('button')?.dataset.kind;
    if (!id) return;
    kindTo(id);
    $('kind-buttons').querySelector<HTMLElement>(`[data-kind="${id}"]`)?.focus();
  });
  $('kind-rest').addEventListener('change', (e) => kindTo((e.target as HTMLSelectElement).value));
  $('mine').addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('button');
    if (!b) return;
    const i = Number(b.dataset.i);
    if (b.classList.contains('off')) {
      change(chords.toSpliced(i, 1), at > i ? at - 1 : at);
      ($('mine').querySelectorAll<HTMLElement>('.off')[Math.min(i, chords.length - 1)] ?? $('more-roots').querySelector('button')).focus();
      return;
    }
    stop();
    at = i;
    paintChords();
    chip(i).focus();
    panel.play();
  });
  $('keys').addEventListener('change', (e) => {
    const [tonic, mode] = (e.target as HTMLInputElement | HTMLSelectElement).value.split(' ');
    if (!tonic) return;
    picked = { tonic, mode: mode as Mode };
    const byKey = (e.target as Element).matches(':focus-visible');
    paintChords();
    remember();
    if (byKey) $('likely').querySelector<HTMLElement>('input:checked')!.focus();
  });
  $('guess').addEventListener('click', () => {
    picked = null;
    paintChords();
    remember();
    $('likely').querySelector<HTMLElement>('input:checked')!.focus();
  });
  $('ideas').addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('.act');
    if (!b) return;
    const { act, chord } = offers[Number(b.dataset.i)];
    if (act === 'swap') change(chords.with(at, chord), at);
    else if (!put(chord)) return;
    panel.play();
    say(`${spokenChord(chord)} ${act === 'swap' ? 'swapped in' : 'added'}`);
    // the button is gone: go on from the chord it made
    chip(at).focus({ preventScroll: true });
  });
  function undo() {
    const last = before.pop();
    if (!last) return;
    stop();
    ({ chords, at, picked } = last);
    paintChords();
    remember();
    // a button that is gone or has nothing left to undo hands the focus on
    if (before.length && chords.length) $('undo').focus();
    else (chords.length ? chip(at) : before.length ? $('undo-first') : $('more-roots').querySelector('button')!).focus({ preventScroll: true });
  }
  $('undo').addEventListener('click', undo);
  $('undo-first').addEventListener('click', undo);
  $('clear').addEventListener('click', () => {
    change([], 0);
    $('undo-first').focus();
  });

  /* Playing them all */

  /** Which of my chords sounds, and the call for the next one. */
  let playing: { at: number; next?: ReturnType<typeof setTimeout> } | undefined;
  function paintPlaying() {
    $('play').classList.toggle('is-playing', !!playing);
    $('play-says').textContent = playing ? 'Stop' : 'Play';
    for (const [n, li] of [...$('mine').children].entries()) li.classList.toggle('is-playing', n === playing?.at);
  }
  /** Calls off the chords that are still to come. */
  function stop() {
    clearTimeout(playing?.next);
    playing = undefined;
    paintPlaying();
  }
  async function playFrom(mine: NonNullable<typeof playing>) {
    if (mine.at >= chords.length) return stop();
    paintPlaying();
    const c = spelledIn(keyOfChords(), chords[mine.at]);
    await strumFrets(shapesFor(c)[startingShape(kept, c)].frets); // the first may have to wait for its sound
    if (playing !== mine) return;
    mine.next = setTimeout(() => {
      mine.at++;
      void playFrom(mine);
    }, BEAT);
  }
  function hush() {
    stop();
    silence();
  }
  $('play').addEventListener('click', () => {
    if (playing) return hush();
    playing = { at: 0 };
    void playFrom(playing);
  });
  document.addEventListener('visibilitychange', () => document.hidden && playing && hush());
  // another chord or shape takes the turn of the ones that play
  $('chord').addEventListener('click', (e) => (e.target as Element).closest('.cp-strum, .cc-box, .cc-step') && stop(), { capture: true });

  /* The two halves */

  function paintView() {
    stop();
    $('by-key').hidden = view !== 'key';
    $('by-chords').hidden = view !== 'chords';
    $('stage').dataset.view = view;
    add.hidden = view !== 'key';
    $('chord').hidden = false;
    if (view === 'key') paintKey();
    else paintChords();
    paintAdd();
  }
  choose($('view'), view);
  $('view').addEventListener('change', () => {
    view = chosen($('view')) as State['view'];
    if (view === 'key' && chords.length) {
      const now = keyOfChords();
      if (now.mode !== key.mode) on = 0;
      key = now;
    }
    paintView();
    remember();
  });
  $('list').addEventListener('change', () => ($('ideas').dataset.list = chosen($('list'))));
  addEventListener('hashchange', () => {
    const s = stateOf(location.hash);
    if (!s) return unread();
    view = s.view;
    if (s.key) {
      if (s.key.mode !== key.mode) on = 0;
      key = s.key;
    }
    if (s.picked) {
      keepForUndo();
      ({ chords, key: picked } = s.picked);
      at = Math.max(0, chords.length - 1);
    }
    choose($('view'), view);
    paintView();
  });
  /** An address with a key or chords that don't exist gives way to what the page shows. */
  const unread = () => void (/^#(key|chords)=/.test(location.hash) && address());
  if (!asked) unread();
  paintView();
}

export function openHarmonizer(): void {
  openGate({
    async load(account) {
      const kept = await Preferences.of(account);
      return () => start(kept);
    },
  });
}
