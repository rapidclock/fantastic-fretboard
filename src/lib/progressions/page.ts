/** The Chord Progressions page: the list on one side, the chosen progression on the other. */
import { GENRES, PARTS, PROGRESSIONS, SONGS, type Progression, type Use } from '../../data/progressions';
import { openGate } from '../account/gate';
import { Preferences } from '../account/preferences';
import { keepInAddress } from '../address';
import { preload, silence } from '../audio';
import { drawBox, spokenBox } from '../chord-box';
import { strumFrets } from '../chord-card';
import { spokenChord, symbolOf } from '../harmony/chords';
import { favoriteOf } from '../harmony/favorites';
import { chordLink, jamLink } from '../harmony/links';
import { rootNames, pitchOf, spoken } from '../harmony/notes';
import { voicesOf } from '../harmony/shapes';
import { tileHtml } from '../voice-leading/tile';
import { mountVoiceLeading } from '../voice-leading/view';
import { bassIn, chordIn, homeName, KEYS } from './keys';
import { Player, TEMPO, tempoFrom } from './player';
import { byId, decadesOf, find, genresOf, partnersOf, placesOf, swapsFor, usesFor, type Found, type Search } from './related';
import { chordKey, plainName, type Numeral } from './roman';
import { rootsHtml } from './roots';
import { escape, romanFace, sayStrip, spokenNumeral, spansOf, stripHtml, type Face } from './strip';
import { voicingsFor, writtenAs, type Position, type Voicing } from './voicings';

const POSITIONS: Record<Position, string> = { low: 'Low', middle: 'Middle', high: 'High' };
const GENERIC = -1;
const SONGS_SHOWN = 8; // a longer list opens with a button

/** The address of a progression is its id, and the one of its voice leading has this in front. */
const LEADING = 'voice-leading=';
function askedFor(hash: string): { asked?: Progression; isLeading: boolean } {
  const isLeading = hash.startsWith(`#${LEADING}`);
  return { asked: byId(hash.slice(isLeading ? LEADING.length + 1 : 1)), isLeading };
}

export function start(page: HTMLElement, kept: Preferences): void {
  const part = <T extends HTMLElement>(name: string) => page.querySelector<T>(`[data-part="${name}"]`)!;
  const keys = part<HTMLFieldSetElement>('keys');
  const filters = part<HTMLFormElement>('filters');
  const list = part('list');
  const detail = part('detail');
  const status = part('status');
  const phone = matchMedia('(max-width: 900px)'); // one pane at a time

  let home = kept.get('progressions.key', GENERIC, [GENERIC, ...KEYS.map((key) => key.home)]);
  let position = kept.get<Position>('progressions.position', 'low', ['low', 'middle', 'high']);
  let chosen: Progression | undefined;
  let open = false;
  let seen = false; // a phone marks a row only once it has been opened
  let left = 0; // how far down the list was when a progression was opened on a phone
  /** Half steps that links to another key have moved the key by, up to this point in the browser's history. */
  let moved = Number(history.state?.moved) || 0;
  /** When the key was last chosen by hand. Back keeps such a key, and otherwise brings the old one back. */
  let hand = Number(history.state?.hand) || 0;
  /** What an entry of the browser's history has to know. */
  const here = () => ({ moved, home, hand });
  /** The same for the entry that is shown, which may know more. */
  const known = () => ({ ...history.state, ...here() });
  const note = () => history.replaceState(known(), '');
  let voicings: Voicing[] = [];
  let allSongs = false;

  /* Names */

  const faceIn = (progression: Progression, at: number): ((chord: Numeral) => Face) => {
    if (at === GENERIC) return romanFace;
    const tonic = homeName(progression, at);
    return (chord) => ({ main: symbolOf(chordIn(tonic, chord)), bass: bassIn(tonic, chord) });
  };
  const sayIn = (progression: Progression, at: number): ((chord: Numeral) => string) => {
    if (at === GENERIC) return spokenNumeral;
    const tonic = homeName(progression, at);
    return (chord) => {
      const bass = bassIn(tonic, chord);
      return spokenChord(chordIn(tonic, chord)) + (bass ? ` over ${spoken(bass)}` : '');
    };
  };
  const keyName = (progression: Progression, at: number) => `${homeName(progression, at)} ${progression.mode}`;
  const strip = (progression: Progression, at: number) => stripHtml(progression, { face: faceIn(progression, at) });
  const linkTo = (progression: Progression, at: number, inside: string, more = '') =>
    `<a href="#${progression.id}" data-home="${at}"${more}>${inside}</a>`;

  /* The list */

  /** Two parts and two genres at most. What is being filtered by comes first, so that it always shows. */
  function badges(progression: Progression, { genre, place }: Search): string {
    const two = <T>(all: T[], first: T | undefined) => [...all].sort((a, b) => Number(b === first) - Number(a === first)).slice(0, 2);
    return [
      ...two(placesOf(progression), place).map((one) => `<span class="badge place">${PARTS[one]}</span>`),
      ...two(genresOf(progression), genre).map((one) => `<span class="badge">${GENRES[one]}</span>`),
      ...[decadesOf(progression)].filter(Boolean).map((decades) => `<span class="badge decade">${decades}</span>`),
    ].join('');
  }

  const examples = (progression: Progression, filter: Search) =>
    usesFor(progression, filter).slice(0, 2).map((use) => `<span>${escape(SONGS[use.song].title)}</span>`).join(' · '); // a title can have a comma of its own

  function row({ progression, home: fits }: Found, filter: Search): string {
    const at = fits ?? home;
    const current = progression === chosen && (seen || !phone.matches) ? ' aria-current="true"' : '';
    return `<li>${linkTo(progression, at, `
      ${strip(progression, at)}
      <span class="about">
        <span class="sr-only">${escape(sayStrip(progression, sayIn(progression, at)))}. </span>
        ${progression.name ? `<span class="name">${escape(progression.name)}</span>` : ''}
        ${fits === undefined ? '' : `<span class="name">In ${keyName(progression, fits)}</span>`}
        <span class="songs">${examples(progression, filter)}</span>
        <span class="badges">${badges(progression, filter)}</span>
      </span>`, current)}</li>`;
  }

  const search = (): Search => {
    const values = new FormData(filters);
    const text = (name: string) => String(values.get(name) ?? '') || undefined;
    return { sound: text('sound'), genre: text('genre'), place: text('place'), words: text('words') } as Search;
  };

  function drawList(): void {
    const filter = search();
    const found = find(filter);
    const typed = found.some((one) => one.home !== undefined);
    const groups = typed
      ? [{ title: '', all: found }]
      : [
          { title: 'Major', all: found.filter(({ progression }) => progression.mode === 'major' && !progression.blues) },
          { title: 'Minor', all: found.filter(({ progression }) => progression.mode === 'minor' && !progression.blues) },
          { title: 'Blues', all: found.filter(({ progression }) => progression.blues) },
        ].filter(({ all }) => all.length);
    status.textContent = found.length === PROGRESSIONS.length ? `${found.length} progressions` : `${found.length} of ${PROGRESSIONS.length}`;
    list.innerHTML = found.length
      ? groups.map(({ title, all }) => `${title ? `<h2>${title}</h2>` : ''}<ul>${all.map((one) => row(one, filter)).join('')}</ul>`).join('')
      : '<p class="none">No progression matches. <button class="btn" type="button" data-do="clear">Show all</button></p>';
  }

  /* The chosen progression */

  /** A note starts with a capital, unless it starts with a numeral, where a capital means another chord. */
  const sentence = (text: string) => (/^[iv]+\d?\b/.test(text) ? text : text[0].toUpperCase() + text.slice(1));
  const songRow = (use: Use) => {
    const { title, artist } = SONGS[use.song];
    return `<li><span class="song"><strong>${escape(title)}</strong> <span class="soft">${escape(artist)}</span></span>
      <span class="where">${use.parts.map((at) => PARTS[at]).join(', ')}</span>${use.note ? `<span class="note">${escape(sentence(use.note))}</span>` : ''}</li>`;
  };

  function songList(progression: Progression): string {
    const uses = usesFor(progression, search());
    const shown = allSongs || uses.length <= SONGS_SHOWN + 2 ? uses.length : SONGS_SHOWN;
    return `<ul class="uses">${uses.slice(0, shown).map(songRow).join('')}</ul>
      ${shown < uses.length ? `<button class="btn" type="button" data-do="songs">Show ${uses.length - shown} more songs</button>` : ''}`;
  }

  /** After a search or a filter, its songs come first here too. */
  function drawSongs(): void {
    const songs = detail.querySelector('[data-part="songs"]');
    if (songs && chosen) songs.innerHTML = songList(chosen);
  }

  const shifted = (shift: number) => (home === GENERIC ? GENERIC : (home + shift) % 12);
  const card = (progression: Progression, shift: number, why: string) => {
    const at = shifted(shift);
    return `<li>${linkTo(progression, at, `<span class="why">${why}</span>${strip(progression, at)}<span class="sr-only">${escape(sayStrip(progression, sayIn(progression, at)))}</span>`)}</li>`;
  };

  /** One card for each progression, however many songs pair it with this one. */
  function partnerCards(progression: Progression): string {
    const partners = partnersOf(progression);
    return partners.filter(({ to }, i) => partners.findIndex((other) => other.to === to) === i)
      .map(({ to, shift, song, mine, its }) => card(to, shift, `<b>${PARTS[its]}</b>, with this as the ${PARTS[mine].toLowerCase()}: “${escape(SONGS[song].title)}”`))
      .join('');
  }

  const section = (title: string, inside: string) =>
    inside ? `<section><h3>${title}</h3>${inside}</section>` : '';
  const cards = (inside: string) => (inside ? `<ul class="cards">${inside}</ul>` : '');

  /** The key that the shapes and the sound are in. In Generic that is C major or A minor. */
  const soundsIn = (progression: Progression) => (home !== GENERIC ? home : progression.mode === 'major' ? 0 : 9);
  const shapesAt = (progression: Progression, at: Position) => voicingsFor(progression, homeName(progression, soundsIn(progression)), at, (chord) => favoriteOf(kept, chord));
  const fretsIn = (all: Voicing[]) => all.map(({ shape }) => shape.frets.join()).join(' ');

  function shapeCard(voicing: Voicing, i: number, say: (chord: Numeral) => string): string {
    const { shape, chord, numeral } = voicing;
    const words = escape(say(numeral));
    // C♭ is the right name in E♭, and B is the one that people know
    const known = /^(C♭|F♭|E♯|B♯)$/.test(chord.root) ? `<small>same as ${rootNames(pitchOf(chord.root))[0]}${chord.type.symbol}</small>` : '';
    return `<li data-voicing="${i}">
      <a href="${chordLink(chord)}"><span aria-hidden="true">${escape(writtenAs(voicing))}</span><span class="sr-only">${words} in Chord Lookup</span></a>
      <button type="button" class="shape"><span class="sr-only">Play ${words}. ${spokenBox(shape.frets)}</span>${drawBox({ ...shape, voices: voicesOf(chord, shape.frets), labels: 'fingers' })}</button>${known}</li>`;
  }

  function shapesHtml(progression: Progression): string {
    const tile = tileHtml(progression, soundsIn(progression));
    if (home === GENERIC) return section('Roots from any fret', `${rootsHtml(progression)}<ul class="shapes">${tile}</ul>`);
    // two places that come out the same are one choice
    const all = (Object.keys(POSITIONS) as Position[]).map((at) => ({ at, frets: fretsIn(shapesAt(progression, at)) }));
    const places = all.filter(({ frets }, i) => all.findIndex((other) => other.frets === frets) === i);
    const now = places.find(({ frets }) => frets === fretsIn(voicings))!.at;
    const choice = places.length > 1
      ? `<fieldset class="modes" data-part="positions"><legend class="sr-only">Where on the neck</legend>${places.map(({ at }) => `<label><input type="radio" name="position" value="${at}"${at === now ? ' checked' : ''} /><span>${POSITIONS[at]}</span></label>`).join('')}</fieldset>`
      : '';
    return `<section><div class="over"><h3>Shapes</h3>${choice}</div><ul class="shapes">${voicings.map((voicing, i) => shapeCard(voicing, i, sayIn(progression, home))).join('')}${tile}</ul></section>`;
  }

  function popularity(progression: Progression): string {
    const decades = decadesOf(progression);
    return decades && `<p class="popular">Especially common in US hits of the <strong>${decades.replace('–', ' and ')}</strong></p>`;
  }

  /** Jam Mode with what is on show, as it sounds here. */
  const jamAddress = () => jamLink(chosen!.id, homeName(chosen!, soundsIn(chosen!)), player.bpm);

  /** What a progression is called: its name, or else its chords. */
  const titleOf = (progression: Progression) => progression.name ?? spansOf(progression).map(({ chord }) => plainName(chord)).join(' ');

  function drawDetail(): void {
    player.stop();
    if (!chosen) return;
    const progression = chosen;
    const say = sayIn(progression, home);
    voicings = shapesAt(progression, position);
    for (const { shape } of voicings) shape.frets.forEach((fret, string) => fret != null && preload(string, fret));
    const inKey = home !== GENERIC;
    detail.innerHTML = `
      <a class="back" href="#" data-do="back"><svg viewBox="0 0 8 12" aria-hidden="true"><path d="M6.5 1.5 2 6l4.5 4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>All progressions</a>
      <h2 tabindex="-1" class="${progression.name ? '' : 'sr-only'}">${escape(titleOf(progression))}</h2>
      ${stripHtml(progression, { face: faceIn(progression, home), under: inKey ? romanFace : undefined, press: say })}
      <div class="controls">
        <button class="btn go" type="button" data-do="play"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path class="play" d="M3 1.5v13l11-6.5z"/><path class="stop" d="M2.5 2.5h11v11h-11z"/></svg><span>Play</span></button>
        <a class="btn" href="${jamAddress()}" data-do="jam">Jam<span class="sr-only"> with a band</span></a>
        <div class="tempo"><input type="range" aria-label="Tempo" min="${TEMPO.least}" max="${TEMPO.most}" step="${TEMPO.step}" value="${player.bpm}" /><output>${player.bpm} bpm</output></div>
        <span class="key soft">${inKey ? keyName(progression, home) : `Plays in ${progression.mode === 'major' ? 'C major' : 'A minor'}`}</span>
      </div>
      ${shapesHtml(progression)}
      ${section(progression.uses.length === 1 ? 'Song' : 'Songs', `${popularity(progression)}<div data-part="songs">${songList(progression)}</div>${progression.blues || progression.uses.length < 2 ? '' : '<p class="timing">Timing differs from song to song.</p>'}`)}
      ${section('Goes well with', cards(partnerCards(progression)))}
      ${section('Try instead', cards(swapsFor(progression, 6).map(({ to, why, shift }) => card(to, shift, escape(why))).join('')))}`;
  }

  /* Playing */

  const hear = (i: number) => strumFrets(voicings[i].shape.frets);
  const player = new Player(
    (span) => hear(voicingOf(span)),
    (span) => {
      const button = detail.querySelector<HTMLButtonElement>('[data-do="play"]');
      if (button) {
        button.classList.toggle('is-playing', span !== null);
        button.querySelector('span')!.textContent = span === null ? 'Play' : 'Stop';
      }
      light(span);
    },
    tempoFrom(kept.get('progressions.tempo', TEMPO.usual)),
  );

  function setTempo(bpm: number): void {
    player.bpm = bpm;
    kept.set('progressions.tempo', bpm);
    detail.querySelector('[data-do="jam"]')?.setAttribute('href', jamAddress());
  }

  const voicingOf = (span: number) => {
    const { chord } = spansOf(chosen!)[span];
    return voicings.findIndex(({ numeral }) => numeral.text === chord.text);
  };
  /** One chord by itself, from its cell or from its shape. */
  function press(span: number): void {
    player.stop();
    hear(voicingOf(span));
    light(span);
  }

  function light(span: number | null): void {
    detail.querySelectorAll('.big .is-on, .shapes .is-on, .roots .is-on').forEach((el) => el.classList.remove('is-on'));
    if (span === null) return;
    detail.querySelector(`.big [data-span="${span}"]`)?.classList.add('is-on');
    detail.querySelector(`[data-voicing="${voicingOf(span)}"]`)?.classList.add('is-on');
    detail.querySelectorAll(`.roots [data-key~="${chordKey(voicings[voicingOf(span)].numeral)}"]`).forEach((el) => el.classList.add('is-on'));
  }

  function hush(): void {
    player.stop();
    silence();
  }

  /** After a change of key or place on the neck. A loop that was playing goes on in the new one. */
  function redraw(): void {
    const { playing } = player;
    drawDetail();
    if (playing) player.start(spansOf(chosen!));
  }

  function drawFound(): void {
    drawList();
    drawSongs();
  }

  /* Moving between progressions */

  const rowOf = (progression?: Progression) => list.querySelector<HTMLElement>(`a[href="#${progression?.id}"]`);

  function show(): void {
    page.dataset.view = open ? 'detail' : 'list';
    list.querySelectorAll('[aria-current]').forEach((el) => el.removeAttribute('aria-current'));
    seen ||= open;
    if (seen || !phone.matches) rowOf(chosen)?.setAttribute('aria-current', 'true');
    drawDetail();
  }

  function setHome(to: number): void {
    if (to !== home) kept.set('progressions.key', to);
    home = to;
    keys.querySelector<HTMLInputElement>(`input[value="${home}"]`)!.checked = true;
    drawList();
  }
  /** A key that was chosen by hand. */
  function rekey(to: number): void {
    hand = Date.now();
    setHome(to);
    keepInAddress(() => location.href, known); // a held arrow key goes through many
  }

  function choose(progression: Progression, at: number, stay: boolean): void {
    if (!open) left = scrollY;
    note();
    allSongs = false;
    chosen = progression;
    open = true;
    if (at !== GENERIC && home !== GENERIC) moved += at - home;
    if (at !== home) setHome(at);
    history.pushState(here(), '', `#${progression.id}`);
    show();
    if (phone.matches) keys.scrollIntoView();
    else detail.scrollTo(0, 0);
    const next = stay && !phone.matches ? rowOf(progression) : detail.querySelector<HTMLElement>('h2');
    next?.focus({ preventScroll: true });
  }

  /* Its voice leading, which takes the place of the whole page */

  /** How far down the page and the chosen progression were when voice leading was opened from there, in which key and how wide. */
  let wasAt: { page: number; detail: number; home: number; width: number } | null = null;
  let isLeaving = false; // going back takes a moment, and a second press must not go back twice

  const voiceLeading = mountVoiceLeading(document.getElementById('voice-leading')!, {
    leave() {
      if (isLeaving) return;
      if (history.state?.isOpened) {
        isLeaving = true;
        history.back();
        return;
      }
      history.pushState(here(), '', `#${chosen!.id}`);
      unlead();
      open = true;
      show();
      settle();
    },
    rekey,
    tempo: setTempo,
  });

  function lead(progression: Progression): void {
    if (page.hidden && progression === chosen) return voiceLeading.rekey(soundsIn(progression)); // it is open
    hush();
    wasAt = progression === chosen && (open || !phone.matches) ? { page: scrollY, detail: detail.scrollTop, home, width: innerWidth } : null;
    chosen = progression;
    page.hidden = true;
    voiceLeading.open({ progression, title: titleOf(progression), home: soundsIn(progression), bpm: player.bpm });
    scrollTo(0, 0);
  }

  function unlead(): void {
    voiceLeading.close();
    page.hidden = false;
  }

  /** After voice leading, the page is where it was. */
  function settle(): void {
    const tile = detail.querySelector<HTMLElement>('[data-do="lead"]')!;
    if (wasAt) {
      scrollTo(0, wasAt.page);
      detail.scrollTop = wasAt.detail;
    } else if (!phone.matches) rowOf(chosen)?.scrollIntoView({ block: 'center' });
    if (wasAt?.home !== home || wasAt.width !== innerWidth) tile.scrollIntoView({ block: 'nearest' }); // it can be elsewhere now
    tile.focus({ preventScroll: true });
  }

  function backToList(): void {
    open = false;
    show();
    scrollTo(0, left);
    rowOf(chosen)?.focus({ preventScroll: true });
  }

  addEventListener('popstate', (event) => {
    isLeaving = false;
    const { asked: next, isLeading } = askedFor(location.hash);
    if (location.hash && !next) return; // a link to a part of the page, such as "Skip to content"
    if (!event.state) note(); // typed in the address bar
    const to = Number(history.state.moved) || 0;
    const before = Number(history.state.home ?? home);
    if ((Number(history.state.hand) || 0) === hand) {
      if (before !== home) setHome(before);
    } else if (to !== moved && home !== GENERIC) setHome((((home + to - moved) % 12) + 12) % 12);
    moved = to;
    note();
    if (next !== chosen) allSongs = false;
    if (next && isLeading) {
      lead(next);
      return voiceLeading.focus();
    }
    const wasLeading = page.hidden;
    if (wasLeading) unlead();
    chosen = next ?? (phone.matches ? chosen : PROGRESSIONS[0]); // what the address shows when it is opened
    if (!next && open && phone.matches) return backToList();
    open = !!next;
    show();
    if (wasLeading) settle();
  });

  page.addEventListener('click', (event) => {
    const target = event.target as Element;
    const link = target.closest<HTMLAnchorElement>('a[data-home]');
    if (link && !event.metaKey && !event.ctrlKey && !event.shiftKey) {
      event.preventDefault();
      // side by side, the list scrolls and Tab goes on from the row that was clicked. The keyboard goes to the other side
      choose(byId(link.hash.slice(1))!, Number(link.dataset.home), list.contains(link) && event.detail > 0);
      return;
    }
    const cell = target.closest<HTMLElement>('.big [data-span]');
    if (cell) return press(Number(cell.dataset.span));
    const shape = target.closest('.shape')?.closest<HTMLElement>('[data-voicing]');
    if (shape) return press(spansOf(chosen!).findIndex((_, span) => voicingOf(span) === Number(shape.dataset.voicing)));
    switch (target.closest<HTMLElement>('[data-do]')?.dataset.do) {
      case 'play':
        if (player.playing) hush();
        else player.start(spansOf(chosen!));
        break;
      case 'back':
        event.preventDefault();
        history.pushState(here(), '', location.pathname + location.search);
        backToList();
        break;
      case 'lead':
        note();
        history.pushState({ ...here(), isOpened: true }, '', `#${LEADING}${chosen!.id}`);
        lead(chosen!);
        voiceLeading.focus();
        break;
      case 'songs': {
        const songs = detail.querySelector('[data-part="songs"]')!;
        const shown = songs.querySelectorAll('li').length;
        allSongs = true;
        drawSongs();
        const next = songs.querySelectorAll<HTMLElement>('li')[shown]; // the button is gone, so go on from here
        next.tabIndex = -1;
        next.focus({ preventScroll: true });
        break;
      }
      case 'clear':
        filters.reset();
        drawFound();
        filters.querySelector<HTMLInputElement>('[name="words"]')!.focus();
        break;
    }
  });

  // the heading has the focus after Enter in the list, so that is where Shift and Tab lead back to
  detail.addEventListener('keydown', (event) => {
    const from = phone.matches ? null : rowOf(chosen);
    if (event.key !== 'Tab' || !event.shiftKey || !from || event.target !== detail.querySelector('h2')) return;
    event.preventDefault();
    from.focus();
  });

  detail.addEventListener('input', (event) => {
    const range = event.target as HTMLInputElement;
    if (range.type !== 'range') return;
    setTempo(Number(range.value));
    detail.querySelector('output')!.textContent = `${player.bpm} bpm`;
  });

  detail.addEventListener('change', (event) => {
    const input = event.target as HTMLInputElement;
    if (input.name !== 'position') return;
    position = input.value as Position;
    kept.set('progressions.position', position);
    redraw();
    detail.querySelector<HTMLInputElement>('[name="position"]:checked')?.focus({ preventScroll: true });
  });
  keys.addEventListener('change', () => {
    rekey(Number(keys.querySelector<HTMLInputElement>('input:checked')!.value));
    redraw();
  });
  filters.addEventListener('input', drawFound);
  filters.addEventListener('submit', (event) => event.preventDefault());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && player.playing) hush();
  });

  setHome(home);
  const { asked, isLeading } = askedFor(location.hash);
  if (asked && isLeading) return lead(asked);
  chosen = asked ?? PROGRESSIONS[0];
  open = !!asked;
  show();
  if (open && !phone.matches) rowOf(chosen)?.scrollIntoView({ block: 'center' });
}

export function openChordProgressions(): void {
  openGate({
    async load(account) {
      const kept = await Preferences.of(account);
      return () => start(document.getElementById('progressions')!, kept);
    },
  });
}
