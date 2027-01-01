/** The Circle of Fifths page. Point at a key to see its notes and chords around the circle. Press it to keep it. */
import { chordsOn, ringOf, spokeOf } from './chords';
import { drawSignature, FLATS, pitchAt, placeOf, SHARPS, signs, spokenSigns } from './draw';
import { openGate } from '../account/gate';
import { Preferences } from '../account/preferences';
import { mountChordPanel } from '../chord-panel';
import { $, choose, chosen, forBoth } from '../chord-lookup/parts';
import { spokenChord, symbolOf, type Chord } from '../harmony/chords';
import { keyFromHash, keyHash, keyName, keyNotes, keysOn, parallelOf, relativeOf, sameKey, sharpsOf, type Key, type Mode } from '../harmony/keys';
import { degreeBetween, noteAt, pitchOf, spoken } from '../harmony/notes';
import { entryChord, type Entry } from '../harmony/palette';
import { listed, whyInKey } from '../harmony/why';
import { mark, watchTiles } from '../tiles';
import { to } from '../url';

type Direction = 'fifths' | 'fourths';

function start(kept: Preferences): void {
  const svg = $<SVGSVGElement>('circle');
  const keys = [...svg.querySelectorAll<SVGGElement>('.cf-key')];
  const cell = (place: number, ring: string) => svg.querySelector<SVGGElement>(ring === 'dim' ? `.cf-dim[data-place="${place}"]` : `.cf-key[data-place="${place}"][data-mode="${ring}"]`)!;
  /** The diminished cells and the names that they have outside of any key. */
  const dims = [...svg.querySelectorAll<SVGGElement>('.cf-dim')].map((el) => [el, el.querySelector('.cf-name')!.textContent!] as const);
  let pinned: Key = keyFromHash(location.hash) ?? { tonic: 'C', mode: 'major' };
  let shown = pinned;
  let direction = kept.get<Direction>('circle.direction', 'fifths', ['fifths', 'fourths']);
  /** The chord that is kept in the panel. */
  let on = chordsOn(shown)[0];
  /** Its place among the chords of the key on show: the same chord of that key, or else the one on the same step. */
  function placeOn(): number {
    const list = chordsOn(shown);
    const same = list.findIndex((e) => e.degree === on.degree && e.type === on.type);
    return same >= 0 ? same : list.findIndex((e) => e.step === on.step);
  }
  const panel = mountChordPanel($('chord'), entryChord(shown, on), kept);

  /** The chords of the key on show, by the cell that they are on. */
  const chordIn = new Map<SVGElement, { e: Entry; c: Chord }>();
  const keyAt = (el: SVGElement): Key => {
    const mode = el.dataset.mode as Mode;
    const pitch = pitchAt(Number(el.dataset.place) + (mode === 'minor' ? 3 : 0));
    const names = keysOn(pitch, mode);
    // a chord opens the key that it names, G♭ in D♭ major, and the key that is kept stays as it is written
    return names.find((k) => k.tonic === chordIn.get(el)?.c.root) ?? [pinned, relativeOf(pinned)].find((k) => k.mode === mode && pitchOf(k.tonic) === pitch) ?? names[0];
  };
  const cellOf = (k: Key) => cell(placeOf((pitchOf(k.tonic) + (k.mode === 'minor' ? 3 : 0)) % 12), k.mode);

  /** The circle for a key: which cells are its chords, and which notes are on the rim. */
  function paintCircle() {
    chordIn.clear();
    for (const e of chordsOn(shown)) {
      const c = entryChord(shown, e);
      if (e.type !== '7') chordIn.set(cell(spokeOf(c), ringOf(c)), { e, c });
    }
    for (const el of svg.querySelectorAll<SVGGElement>('.cf-key, .cf-dim')) el.classList.remove('is-home', 'is-in', 'is-extra');
    for (const [el, name] of dims) el.querySelector('.cf-name')!.textContent = name;
    for (const el of keys) {
      const k = keyAt(el);
      el.querySelector('.cf-name')!.textContent = k.tonic + (k.mode === 'minor' ? 'm' : '');
      el.querySelector('.cf-sub')!.textContent = k.mode === 'major' ? signs(sharpsOf(k)) : '';
      const isKept = k.mode === pinned.mode && pitchOf(k.tonic) === pitchOf(pinned.tonic);
      el.setAttribute('aria-checked', String(isKept));
      el.setAttribute('tabindex', isKept ? '0' : '-1');
      el.setAttribute('aria-label', `${spoken(keyName(k))}, ${spokenSigns(sharpsOf(k))}`);
    }
    for (const [el, { e, c }] of chordIn) {
      el.classList.add(e.degree === '1' ? 'is-home' : e.group === 'raised' ? 'is-extra' : 'is-in');
      el.querySelector('.cf-name')!.textContent = symbolOf(c).replace('dim', '°');
      const sub = el.querySelector('.cf-sub');
      if (sub) sub.textContent = e.roman;
    }
    const notes = new Map(keyNotes(shown).map((n) => [placeOf(pitchOf(n)), n]));
    for (const el of svg.querySelectorAll<SVGGElement>('.cf-note')) {
      const note = notes.get(Number(el.dataset.place));
      el.classList.toggle('is-in', !!note);
      if (!note) continue;
      const degree = degreeBetween(shown.tonic, note);
      el.classList.toggle('is-home', degree === '1');
      el.querySelector('.cf-degree')!.textContent = degree;
      el.querySelector('.cf-pitch')!.textContent = note;
    }
    $('hole-key').textContent = shown.tonic + (shown.mode === 'minor' ? 'm' : '');
    $('hole-words').textContent = signs(sharpsOf(shown)) || 'no ♯ or ♭';
  }

  /** Lights the three or four notes of a chord on the rim and its place on the circle, or everything again. */
  function light(c: Chord | null) {
    svg.classList.toggle('is-lit', !!c);
    for (const el of svg.querySelectorAll('.is-lit-now')) el.classList.remove('is-lit-now');
    if (!c) return;
    cell(spokeOf(c), ringOf(c)).classList.add('is-lit-now');
    for (const n of c.notes) svg.querySelector(`.cf-note[data-place="${placeOf(pitchOf(n))}"]`)?.classList.add('is-lit-now');
  }

  function paintWords() {
    $('key-name').textContent = keyName(shown);
    $('key-notes').textContent = `Notes: ${keyNotes(shown).map(spoken).join(', ')}`;
    const other = keysOn(pitchOf(shown.tonic), shown.mode).find((k) => k.tonic !== shown.tonic);
    const flip = $('respell');
    flip.hidden = !other;
    if (other) flip.textContent = `Write it as ${keyName(other)}`;
    const sharps = sharpsOf(shown);
    const list = (sharps > 0 ? SHARPS : FLATS).slice(0, Math.abs(sharps));
    $('signature').innerHTML = drawSignature(sharps);
    $('signs').textContent = sharps ? `${spokenSigns(sharps)}: ${listed(list)}` : 'No sharps or flats';
    $('relative-is').textContent = shown.mode === 'major' ? 'Relative minor' : 'Relative major';
    $('relative').textContent = keyName(relativeOf(shown));
    $('parallel-is').textContent = shown.mode === 'major' ? 'Parallel minor' : 'Parallel major';
    $('parallel').textContent = keyName(parallelOf(shown));
    const harmonize = $<HTMLAnchorElement>('harmonize');
    harmonize.href = to('/theory/harmonizer/') + keyHash(shown);
    harmonize.textContent = `All chords in ${keyName(shown)}`;

    const chords = chordsOn(shown);
    const at = placeOn();
    const raised = noteAt(shown.tonic, '7');
    $('raised').textContent = shown.mode === 'minor' ? `Raised 7: ${raised}` : '';
    const button = (e: Entry, i: number) => {
      const c = entryChord(shown, e);
      const extra = [e.type === '7' ? 'the dominant 7' : '', e.group === 'raised' ? `with ${raised}` : ''].filter(Boolean).join(', ');
      return `<button type="button" class="tile is-${e.degree === '1' ? 'home' : ringOf(c)}${e.group === 'raised' ? ' is-extra' : ''}" style="--long:${[...symbolOf(c)].length}" data-i="${i}" aria-pressed="${i === at}">${forBoth(`${spokenChord(c)}, ${spoken(e.roman)}${extra ? `, ${spoken(extra)}` : ''}`, `<i>${e.roman}</i><b>${symbolOf(c)}</b>`)}</button>`;
    };
    for (const ring of ['major', 'minor', 'dim'] as const)
      $(`chords-${ring}`).innerHTML = chords.map((e, i) => (ringOf(entryChord(shown, e)) === ring ? button(e, i) : '')).join('');
  }
  function showChord(e: Entry) {
    panel.show(entryChord(shown, e), { roman: e.roman, why: whyInKey(shown, e) });
  }
  function show(k: Key) {
    if (sameKey(k, shown) && $('key-name').textContent) return;
    shown = k;
    light(null);
    paintCircle();
    paintWords();
    showChord(chordsOn(k)[placeOn()]);
  }
  let writing: ReturnType<typeof setTimeout> | undefined;
  /** Puts the key in the address. It waits until a held arrow key rests, because Safari takes only a hundred of these in ten seconds. */
  function address() {
    clearTimeout(writing);
    writing = setTimeout(() => history.replaceState(null, '', keyHash(pinned)), 120);
  }
  function keep(k: Key, focus = false) {
    pinned = k;
    show(k);
    light(null);
    paintCircle();
    if (focus) cellOf(k).focus();
    address();
  }

  const keyUnder = (e: Event): SVGElement | null => {
    const el = (e.target as Element).closest<SVGElement>('.cf-key, .cf-dim, .cf-note');
    return el && (el.classList.contains('cf-key') ? el : cell(Number(el.dataset.place), 'major'));
  };
  svg.addEventListener('pointerover', (e) => {
    const el = keyUnder(e);
    if (el && e.pointerType !== 'touch') show(keyAt(el));
  });
  svg.addEventListener('pointerleave', () => show(pinned));
  svg.addEventListener('click', (e) => {
    const el = keyUnder(e);
    if (el) keep(keyAt(el), true);
  });
  svg.addEventListener('keydown', (e) => {
    const el = (e.target as Element).closest<SVGElement>('.cf-key');
    if (!el || e.altKey || e.ctrlKey || e.metaKey) return;
    const place = Number(el.dataset.place);
    const turn = direction === 'fifths' ? 1 : -1;
    const by = { ArrowRight: turn, ArrowLeft: -turn }[e.key];
    let next: SVGElement | null = null;
    if (by) next = cell((place + by + 12) % 12, el.dataset.mode!);
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') next = cell(place, el.dataset.mode === 'major' ? 'minor' : 'major');
    else if (e.key === 'Enter' || e.key === ' ') next = el;
    if (!next) return;
    e.preventDefault();
    keep(keyAt(next), true);
  });

  const chords = $('chords');
  watchTiles(chords, {
    show(tile) {
      showChord(chordsOn(shown)[tile ? Number(tile.dataset.i) : placeOn()]);
      light(tile && panel.chord);
    },
    keep(tile) {
      on = chordsOn(shown)[Number(tile.dataset.i)];
      mark(tile);
      showChord(on);
      light(panel.chord);
      panel.play();
    },
  });
  chords.addEventListener('focusout', () => light(null));

  $('respell').addEventListener('click', () => {
    const other = keysOn(pitchOf(shown.tonic), shown.mode).find((k) => k.tonic !== shown.tonic);
    if (other) keep(other);
  });
  $('relative-go').addEventListener('click', () => keep(relativeOf(shown)));
  $('parallel-go').addEventListener('click', () => keep(parallelOf(shown)));

  function turn() {
    svg.classList.toggle('is-fourths', direction === 'fourths');
    $('title-word').textContent = direction === 'fifths' ? 'Fifths' : 'Fourths';
    $('way-right').textContent = direction === 'fifths' ? 'a fifth up' : 'a fourth up';
    $('way-left').textContent = direction === 'fifths' ? 'a fourth up' : 'a fifth up';
  }
  choose($('direction'), direction);
  $('direction').addEventListener('change', () => {
    direction = chosen($('direction')) as Direction;
    kept.set('circle.direction', direction);
    turn();
  });
  addEventListener('hashchange', () => {
    const k = keyFromHash(location.hash);
    if (k) keep(k);
    else unread();
  });
  /** An address with a key that doesn't exist gives way to the one on show. */
  const unread = () => void (location.hash.startsWith('#key=') && address());
  if (!keyFromHash(location.hash)) unread();
  turn();
  show(pinned);
  // from here on the spokes move to their new place instead of jumping
  requestAnimationFrame(() => svg.classList.add('can-turn'));
}

export function openCircle(): void {
  openGate({
    async load(account) {
      const kept = await Preferences.of(account);
      return () => start(kept);
    },
  });
}
