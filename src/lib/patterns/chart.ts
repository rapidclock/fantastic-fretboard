/** The Chord Chart: every basic kind of chord by the string that has its root, as moveable shapes or in a key. */
import { ARPEGGIOS } from './arpeggio-kinds';
import { CHART, CHART_IDS } from './chart-kinds';
import { keepInAddress } from '../address';
import { $, choose, chosen } from '../chord-lookup/parts';
import { openGate } from '../account/gate';
import { Preferences } from '../account/preferences';
import { preload } from '../audio';
import { drawBox, spokenBox, spokenPattern, type BoxLabels } from '../chord-box';
import { fretsOf, heard, strumFrets, without } from '../chord-card';
import { chord, chordOn, chordType, nameOf, spokenChord, symbolOf, type Chord, type ChordType } from '../harmony/chords';
import { chordLink, patternFromHash, patternHash, patternLink } from '../harmony/links';
import { noteAt, pitchOf, spoken, type NoteName } from '../harmony/notes';
import { isMoved, moveableShapes, shapesFor, voicesOf, type Fingers, type Frets } from '../harmony/shapes';

const COLUMNS = [['E', 'low E string'], ['A', 'A string'], ['D', 'D string']] as const;
const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

function start(kept: Preferences): void {
  let key: NoteName | null = null;
  let labels = kept.get<BoxLabels>('chart.labels', 'degrees', ['fingers', 'degrees', 'notes']);
  const keys = $('keys');
  const list = $('chart-rows');
  const picks = $('chart-picks');
  const side = picks.parentElement!;
  /** What each box plays. */
  let sounds: Frets[] = [];

  function box(type: ChordType, c: Chord | null, shape: { id: string; frets: Frets; fingers: Fingers; degrees: (string | null)[] }, where: string): string {
    const real = c && shapesFor(c).find((s) => isMoved(s.frets, shape.frets))!;
    const { frets, fingers } = real ?? shape;
    const voices = c && real ? voicesOf(c, frets) : shape.degrees.map((degree) => (degree ? { degree } : null));
    const missing = type.formula.filter((d) => !shape.degrees.includes(d));
    const caption = [real && capital(fretsOf(real)), without(missing)].filter(Boolean).join(', ');
    const words = [c ? spokenChord(c) : spoken(type.name), `root on the ${where}`, spoken(without(missing)), real ? spokenBox(frets) : spokenPattern(frets)].filter(Boolean).join('. ');
    sounds.push(real ? frets : heard(frets));
    return `<button type="button" class="shape" data-i="${sounds.length - 1}"><span class="sr-only">${words}</span>${drawBox({ frets, fingers, voices, labels: !c && labels === 'notes' ? 'degrees' : labels, moveable: !real, large: true })}${caption && `<span class="cap" aria-hidden="true">${caption}</span>`}</button>`;
  }

  function row(id: string, root: NoteName | null): string {
    const type = chordType(id);
    const c = root ? chord(root, type) : null;
    const shapes = moveableShapes(type);
    const cells = type.formula.map((d, i) => `<span${d === '1' ? ' class="root"' : ''}><b>${d}</b>${c ? `<i>${c.notes[i]}</i>` : ''}</span>`).join('');
    const formula = type.formula.map((d) => (c ? `${spoken(d)} is ${spoken(noteAt(c.root, d))}` : spoken(d))).join(', ');
    const also = c ? nameOf(c) : type.symbol;
    const links = [ARPEGGIOS.includes(id) ? `<a href="${patternLink('arpeggio', c && c.root, id)}">Arpeggio<span class="sr-only"> of ${spoken(c ? nameOf(c) : type.name)}</span></a>` : '', c ? `<a href="${chordLink(c)}">All shapes<span class="sr-only"> of ${spoken(nameOf(c))}</span></a>` : ''].join('');
    return `<section class="kind" id="kind-${id}" aria-labelledby="name-${id}">
      <div class="what"><h3 id="name-${id}" tabindex="-1">${c ? symbolOf(c) : capital(type.name)}</h3>${also && `<p class="also">${also}</p>`}<p class="sr-only">Formula: ${formula}</p><div class="cells" aria-hidden="true">${cells}</div>${links && `<p class="links">${links}</p>`}</div>
      ${COLUMNS.map(([group, where]) => `<div class="shapes"><p class="where" aria-hidden="true">${capital(where)}</p>${shapes.filter((s) => s.group === group).map((s) => box(type, c, s, where)).join('')}</div>`).join('')}
    </section>`;
  }

  /** The row below the bars at the top of the screen, or none at the top of the page. */
  function rowAtTop(): HTMLElement | undefined {
    const line = Math.max(0, ...['chart-bar', 'chart-heads'].map((id) => $(id).getBoundingClientRect()).map((r) => (r.bottom < 300 ? r.bottom : 0))) + 40;
    return [...list.querySelectorAll<HTMLElement>('.kind')].filter((r) => r.getBoundingClientRect().top <= line).pop();
  }

  function paint() {
    // rows are taller with a key: what someone looks at stays where it is
    const at = still();
    const top = rowAtTop();
    const from = top?.getBoundingClientRect().top;
    sounds = [];
    choose(keys, key ? String(pitchOf(key)) : '');
    $('chart-notes').hidden = !key;
    choose($('chart-labels'), !key && labels === 'notes' ? 'degrees' : labels);
    // every group by its usual name in this key: D♭ major, but C♯ minor
    list.innerHTML = CHART.map(({ title, ids }) => `<h2>${title}</h2>${ids.map((id) => row(id, key && chordOn(pitchOf(key), ids[0]).root)).join('')}`).join('');
    for (const a of picks.querySelectorAll<HTMLAnchorElement>('a')) a.href = patternHash('chart', key, a.dataset.value!);
    if (top) scrollBy({ top: $(top.id).getBoundingClientRect().top - from!, behavior: 'instant' });
    if (at) went.y = scrollY;
    mark();
  }

  /** The kind of chord that someone went to, and where that left the page. The last ones can't reach the top. */
  let went = { id: '', y: -1 };
  /** That kind of chord, until someone scrolls away from it. */
  const still = () => (Math.abs(scrollY - went.y) < 2 ? went.id : '');
  /** Marks the kind of chord at the top of the screen in the list beside it. */
  function mark() {
    const top = still() ? `kind-${still()}` : rowAtTop()?.id;
    for (const a of picks.querySelectorAll<HTMLAnchorElement>('a')) {
      const now = `kind-${a.dataset.value}` === top;
      if (now === a.hasAttribute('aria-current')) continue;
      if (!now) a.removeAttribute('aria-current');
      else {
        a.setAttribute('aria-current', 'true');
        // the list can be longer than the screen: keep the marked one in view without moving the page
        const [box, item] = [side.getBoundingClientRect(), a.getBoundingClientRect()];
        side.scrollTop += Math.min(0, item.top - box.top - 40) + Math.max(0, item.bottom - box.bottom + 40);
      }
    }
  }
  let waiting = false;
  addEventListener('scroll', () => {
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(() => {
      waiting = false;
      mark();
    });
  }, { passive: true });

  function follow(first = false) {
    const asked = patternFromHash('chart', location.hash, ['', ...CHART_IDS]);
    if (asked && (asked.key !== key || first)) {
      key = asked.key;
      paint();
    } else if (first) paint();
    if (!asked?.id) return;
    $(`kind-${asked.id}`).scrollIntoView();
    went = { id: asked.id, y: scrollY };
    mark();
    if (!first) $(`name-${asked.id}`).focus({ preventScroll: true });
  }

  keys.addEventListener('change', () => {
    const pitch = chosen(keys);
    key = pitch ? chordOn(Number(pitch), 'maj').root : null;
    paint();
    keepInAddress(() => (key || still() ? patternHash('chart', key, still()) : location.pathname));
  });
  $('chart-labels').addEventListener('change', () => {
    labels = chosen($('chart-labels')) as BoxLabels;
    kept.set('chart.labels', labels);
    paint();
  });
  const boxAt = (e: Event) => (e.target as Element).closest<HTMLElement>('.shape');
  list.addEventListener('pointerover', (e) => {
    const b = boxAt(e);
    if (b) sounds[Number(b.dataset.i)].forEach((f, string) => f != null && preload(string, f));
  });
  list.addEventListener('click', (e) => {
    const b = boxAt(e);
    if (b) strumFrets(sounds[Number(b.dataset.i)]);
  });
  const fold = $<HTMLDetailsElement>('chart-fold');
  picks.addEventListener('click', (e) => {
    const a = (e.target as Element).closest('a');
    if (!a) return;
    if (getComputedStyle(fold.querySelector('summary')!).display !== 'none') fold.open = false;
    if (a.hash === location.hash) follow(); // the address stays the same, so nothing else would scroll there again
  });
  addEventListener('hashchange', () => follow());
  follow(true);
}

export function openChordChart(): void {
  openGate({
    async load(account) {
      const kept = await Preferences.of(account);
      return () => start(kept);
    },
  });
}
