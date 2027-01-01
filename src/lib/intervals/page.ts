/** The Intervals page: every interval from a root, one at a time in detail, and the name of any two notes. */
import { levelName, mountCards } from './cards';
import { IN_CHORD, LEVELS, levelOf, TUNES } from './facts';
import { drawShape, drawString, drawSwap, drawWave, drawWider, fretsUp, FRETS, pairsOf, SHAPE_FRET, skipsFor, type Drawing } from './figures';
import { hear, hush, lowOf, pairFrom, pairOn } from './hear';
import { either, nameCard, NAMES, topOf, upTo } from './names';
import { mountTwoNotes } from './two';
import { keepInAddress } from '../address';
import { openGate } from '../account/gate';
import { $, choose, chosen } from '../chord-lookup/parts';
import { halfSteps, isEveryday, tintOf, turned, withArticle, type Interval } from '../harmony/intervals';
import { intervalFromHash, intervalHash, mapLink, pairHash } from '../harmony/links';
import { noteAt, pitchOf, rootNames, type NoteName } from '../harmony/notes';
import { isTall } from '../screen';
import { STRING_NAMES } from '../theory';

const PLAY = '<svg viewBox="0 0 12 14" width="11" height="13" aria-hidden="true"><path d="M1 1v12l10-6z" fill="currentColor"/></svg>';
/** Seconds between two notes, and between those of a shape. */
const GAP = 0.55;
const QUICK = 0.4;

function start(): void {
  const all = $('iv-all');
  const [keys, grid, scale, shapes, strings] = ['iv-keys', 'iv-names', 'iv-scale', 'iv-shapes', 'iv-strings'].map((id) => $(id));
  let root: NoteName = 'C';
  /** What is chosen: within the first octave or past it, and how many half steps, 0 to 12. */
  let wide: 0 | 1 = 0;
  let step = 3;
  /** The strings of the shapes: 1 is the next string. */
  let skip = 1;

  const names = () => NAMES[wide][step];
  const spots = () => pairFrom(root, names()[0].semis, wide === 1);
  const play = () => hear(spots(), GAP);
  /** The everyday names of a sound: two for the tritone, one for the others. */
  const everyday = (two: readonly Interval[]) => either(two.filter(isEveryday).map((n) => n.name));

  function put(svg: SVGSVGElement, draw: (width: number) => Drawing): void {
    const width = Math.round(svg.getBoundingClientRect().width);
    if (!width) return; // hidden: it is drawn once it shows
    const { inner, height } = draw(width);
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.style.height = `${height}px`;
    svg.innerHTML = inner;
  }

  /* Every interval from the root */

  /** Each sound is one column: its fret above, and its two names below. */
  function paintNames(): void {
    grid.style.gridTemplateColumns = FRETS.map((share) => `minmax(0, ${share.toFixed(4)}fr)`).join(' ');
    grid.classList.toggle('past', wide === 1);
    grid.innerHTML = NAMES[wide].map((two, i) => {
      const cells = two.map((n) => `<span aria-hidden="true" class="nm ${tintOf(n)} ${isEveryday(n) ? 'iv' : 'second'}"><b>${n.short}</b><span>${n.name.replace(/ (?=\S+$)/, '<br>')}</span></span>`).join('');
      return `<button type="button" class="col" data-step="${i}"><small class="sr-only">${halfSteps(two[0].semis)}: ${either(two.map((n) => n.name))}</small>${cells}<i aria-hidden="true">${two[0].semis}</i></button>`;
    }).join('');
  }
  /** Every sound in one row, from the smoothest to the roughest. */
  function paintScale(): void {
    scale.innerHTML = LEVELS.map(({ steps }, level) => {
      const buttons = steps.map((i) => {
        const shown = NAMES[wide][i].filter(isEveryday);
        return `<button type="button" class="sound" data-step="${i}"><small class="sr-only">${everyday(shown)}</small>${shown.map((n) => `<b aria-hidden="true" class="iv ${tintOf(n)}">${n.short}</b>`).join('')}</button>`;
      }).join('');
      return `<div class="level" style="--n:${steps.length}"><div>${buttons}</div>${levelName(level, root)}</div>`;
    }).join('');
  }
  function paintAll(): void {
    choose(keys, String(pitchOf(root)));
    choose($('iv-width'), String(wide));
    const other = rootNames(pitchOf(root)).find((n) => n !== root);
    $('iv-respell').textContent = other ? `Write it as ${other}` : '';
    $('iv-respell').classList.toggle('none', !other);
    $('iv-key-root').textContent = root;
    paintNames();
    paintScale();
    paintOne();
  }

  /* The chosen one */

  /** The words, with the two syllables marked and a curve from one to the other. */
  function paintTune(): void {
    const tune = wide ? undefined : TUNES[step];
    $('iv-tune-row').classList.toggle('none', !tune);
    $('iv-tune-row').classList.toggle('never', wide === 1);
    if (!tune) return;
    const isRiff = /\d/.test(tune.words);
    const words = isRiff ? tune.words.replace(/[♭♯]?\d/g, (degree) => noteAt(root, degree)) : tune.words;
    $('iv-tune-name').innerHTML = `<b>${tune.title}</b>${tune.part ? `, ${tune.part}` : ''}`;
    const line = $('iv-words');
    line.className = isRiff ? 'words riff' : 'words';
    line.innerHTML = words.replace(/\[(.+?)\]/g, '<mark>$1</mark>');
    // a long line of words gets smaller letters rather than being cut off
    const room = $('iv-tune-row').clientWidth;
    line.style.fontSize = '';
    if (line.offsetWidth > room) line.style.fontSize = `${Math.floor((parseFloat(getComputedStyle(line).fontSize) * (room - 2) * 10) / line.offsetWidth) / 10}px`;
    const [a, b] = [...line.querySelectorAll('mark')].map((m) => m.offsetLeft + m.offsetWidth / 2);
    const [deep, lean] = [24, (b - a) * 0.04];
    $('iv-curve').setAttribute('d', `M${a} 2C${a + lean} ${deep} ${b - lean} ${deep} ${b} 2`);
  }
  /** The interval that is turned around, without an extra octave. */
  const simple = () => (wide && !step ? 12 : step);
  /** The same two notes with the root an octave higher. */
  function paintSwap(step: number): void {
    const [first, second] = NAMES[0][step];
    const [top, other] = [topOf(root, first), topOf(root, second)];
    const back = turned(first);
    const less = names()[0].semis > 12 ? `Without the extra octave it is ${withArticle(first.name)}. ` : '';
    $('iv-swap-says').textContent = less + (!step ? `Move one ${root} up an octave, and the unison becomes an octave.`
      : step === 12 ? `Move the low ${root} up an octave. Both notes are now the same: a unison.`
      : `Move ${root} up an octave. Now ${top} is the low note, and the interval is ${withArticle(back.name)}.`);
    put($<SVGSVGElement>('iv-swap'), (width) => drawSwap('iv-swap', width, root, step));
    for (const [id, n, words] of [['iv-before', first, upTo(root, first, top)], ['iv-after', back, upTo(top, back, root)]] as const) $(id).innerHTML = `<b class="chip iv ${tintOf(n)}">${n.short}</b><span><b>${n.name}</b>${words}</span>${PLAY}`;
    $('iv-other-way').textContent = `Written as ${other}: ${upTo(root, second, other)} is ${withArticle(second.name)}, ${upTo(other, turned(second), root)} is ${withArticle(turned(second).name)}.`;
    $('iv-nine').textContent = `The two numbers always add up to 9 (${first.number} + ${back.number}), the half steps to 12 (${first.semis} + ${back.semis}). Major and minor trade places, and so do augmented and diminished. Perfect stays perfect.`;
  }
  function paintWider(): void {
    const [small, big] = [NAMES[0][step][0], NAMES[1][step][0]];
    $('iv-wider-says').textContent = !step ? 'What you get when you add an octave to an interval. A unison only becomes an octave, which is not compound yet.'
      : wide ? `This is one: ${withArticle(small.name)} with an octave added.`
      : `What you get when you add an octave to this interval: ${withArticle(small.name)} becomes ${withArticle(big.name)}.`;
    put($<SVGSVGElement>('iv-wider'), (width) => drawWider('iv-wider', width, root, step));
    $('iv-wider-go').textContent = `${wide ? 'Back to' : 'See'} the ${either(NAMES[wide ? 0 : 1][step].map((n) => n.name))}`;
    $('iv-in-chord').innerHTML = IN_CHORD[step];
  }
  function paintShapes(): void {
    const { semis } = names()[0];
    const can = skipsFor(semis);
    if (!can.includes(skip)) skip = can.reduce((a, b) => (Math.abs(fretsUp(semis, 0, b)) < Math.abs(fretsUp(semis, 0, a)) ? b : a));
    for (const label of strings.querySelectorAll('label')) label.hidden = !can.includes(Number(label.querySelector('input')!.value));
    strings.classList.toggle('none', can.length < 2);
    choose(strings, String(skip));
    const usual = fretsUp(semis, 0, skip);
    shapes.innerHTML = pairsOf(skip).map((s) => `<button type="button" class="card" aria-pressed="false" data-s="${s}"><span><b>${STRING_NAMES[s]} to ${STRING_NAMES[s + skip]}</b><i>${fretsUp(semis, s, skip) === usual ? '' : 'one fret higher'}</i></span><svg id="iv-shape-${s}" class="neck" aria-hidden="true"></svg></button>`).join('');
    for (const s of pairsOf(skip)) put($<SVGSVGElement>(`iv-shape-${s}`), (width) => drawShape(`iv-shape-${s}`, width, isTall(), wide, step, s, skip));
  }
  function paintOne(): void {
    for (const b of all.querySelectorAll<HTMLElement>('[data-step]')) b.setAttribute('aria-pressed', String(Number(b.dataset.step) === step));
    for (const [i, level] of [...scale.children].entries()) level.classList.toggle('here', LEVELS[i].steps.includes(step));
    put($<SVGSVGElement>('iv-string'), (width) => drawString('iv-string', width, root, wide));
    const two = names();
    const { semis } = two[0];
    $('iv-steps').textContent = halfSteps(semis);
    $('iv-same').textContent = `${two.map((n) => upTo(root, n, topOf(root, n))).join(', or ')}.`;
    $('iv-feel').textContent = levelOf(semis).name;
    // a unison has no low and no high note
    $('iv-up').textContent = semis ? 'Low to high' : 'One by one';
    $('iv-down').hidden = !semis;
    $('iv-cards').innerHTML = two.map((n) => nameCard(n, root, topOf(root, n))).join('');
    $<HTMLAnchorElement>('iv-map').href = mapLink(root, [...new Set([0, step % 12])]);
    paintTune();
    paintSwap(simple());
    paintWider();
    paintShapes();
    remember();
  }

  /* Any two notes */

  const isTwo = () => chosen($('iv-view')) === 'two';
  const remember = () => keepInAddress(() => isTwo() ? pairHash(two.from(), two.to()) : intervalHash(root, names()[0].semis));
  const two = mountTwoNotes(remember, (from, semis) => {
    root = rootNames(pitchOf(from)).includes(from) ? from : rootNames(pitchOf(from))[0];
    [wide, step] = semis > 12 ? [1, semis - 12] : [0, semis];
    view('all');
    $('iv-view').querySelector<HTMLElement>('input:checked')!.focus();
  });
  function view(which: 'all' | 'two'): void {
    choose($('iv-view'), which);
    all.hidden = $('iv-width').hidden = which === 'two';
    $('iv-two').hidden = which === 'all';
    if (which === 'all') paintAll();
    else remember();
  }
  function follow(): boolean {
    const asked = intervalFromHash(location.hash);
    if (!asked) return false;
    if ('from' in asked) {
      two.show(asked.from, asked.to);
      view('two');
    } else {
      root = rootNames(pitchOf(asked.root)).includes(asked.root) ? asked.root : rootNames(pitchOf(asked.root))[0];
      [wide, step] = asked.semis > 12 ? [1, asked.semis - 12] : [0, asked.semis];
      view('all');
    }
    return true;
  }

  /* What is pressed */

  const pressed = (e: Event, what: string) => (e.target as Element).closest<HTMLElement>(what);
  function pick(next: number): void {
    step = next;
    paintOne();
    play();
  }
  for (const part of [grid, scale])
    part.addEventListener('click', (e) => {
      const button = pressed(e, '[data-step]');
      if (button) pick(Number(button.dataset.step));
    });
  function setRoot(note: NoteName): void {
    hush();
    root = note;
    paintAll();
  }
  function setWidth(next: 0 | 1): void {
    hush();
    wide = next;
    paintAll();
  }
  keys.addEventListener('change', () => setRoot(rootNames(Number(chosen(keys)))[0]));
  $('iv-respell').addEventListener('click', () => setRoot(rootNames(pitchOf(root)).find((n) => n !== root)!));
  $('iv-width').addEventListener('change', () => setWidth(chosen($('iv-width')) === '1' ? 1 : 0));
  $('iv-wider-go').addEventListener('click', () => {
    const top = () => $('iv-wider-go').getBoundingClientRect().top;
    const before = top();
    setWidth(wide ? 0 : 1);
    scrollBy({ top: top() - before, behavior: 'instant' }); // what is above it can have another height, and it stays under the finger
    play();
  });
  $('iv-view').addEventListener('change', () => {
    hush();
    view(isTwo() ? 'two' : 'all');
  });
  $('iv-up').addEventListener('click', play);
  $('iv-down').addEventListener('click', () => hear([...spots()].reverse(), GAP));
  $('iv-both').addEventListener('click', () => hear(spots(), 0));
  $('iv-before').addEventListener('click', () => hear(pairOn(lowOf(root), simple()), GAP));
  $('iv-after').addEventListener('click', () => hear(pairOn(lowOf(root) + simple(), 12 - simple()), GAP));
  strings.addEventListener('change', () => {
    skip = Number(chosen(strings));
    paintShapes();
  });
  shapes.addEventListener('click', (e) => {
    const card = pressed(e, '.card');
    if (!card) return;
    for (const other of shapes.children) other.setAttribute('aria-pressed', String(other === card));
    const s = Number(card.dataset.s);
    hear([[s, SHAPE_FRET], [s + skip, SHAPE_FRET + fretsUp(names()[0].semis, s, skip)]], QUICK);
  });
  mountCards(scale, () => root);
  $('iv-wave').innerHTML = drawWave();

  two.show('E', 'C');
  if (!follow()) view('all');
  addEventListener('hashchange', () => {
    hush();
    follow();
  });
  /** Draws everything again, and leaves the focus on the same button although it is a new one. */
  function redraw(): void {
    const held = document.activeElement as HTMLElement;
    const part = [grid, scale, shapes].find((p) => p.contains(held));
    const what = ['data-step', 'data-s', 'aria-controls'].find((name) => held.hasAttribute(name));
    paintAll();
    if (part && what) part.querySelector<HTMLElement>(`[${what}="${held.getAttribute(what)}"]`)?.focus({ preventScroll: true });
  }
  // only a new width asks for new drawings: a phone's toolbar that hides while scrolling changes the height, and leaves an open card open
  let width = 0;
  new ResizeObserver(([{ contentRect }]) => {
    if (contentRect.width && contentRect.width !== width) {
      if (width) redraw();
      width = contentRect.width;
    }
  }).observe(all);
  document.fonts.ready.then(paintTune);
}

export function openIntervals(): void {
  openGate({ load: async () => start });
}
