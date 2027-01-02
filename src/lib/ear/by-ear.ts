/** One note that can be seen on the neck, and then one or more to find from there. The answer is given on the strings. */
import { drawNeck, geometry, type Mark, type NeckOptions } from '../neck';
import { halfSteps, ofDegree, tintOf, turned, withArticle } from '../harmony/intervals';
import { noteAt, pitchOf, rootNames, semitonesOf, spoken } from '../harmony/notes';
import { scaleOf } from '../harmony/scales';
import type { Spot } from '../intervals/hear';
import { compare, octavesOff } from '../trainer/course';
import type { Heard } from '../trainer/pitch';
import { swing } from '../pluck-motion';
import { midiAt, pitchClassAt, placeName } from '../theory';
import { other, pick, type Drill, type Page, type Part, type Words } from './drill';
import { itemOf, skillOf } from './items';
import { perform, type Beat } from './sound';
import type { Chip, Group } from './strip';

type Mode = 'major' | 'minor';
const FRETS = 5;
/** From the first note to the next one, in milliseconds. */
const FIRST = 1000;
/** The first note, and the fret where the window starts. */
const PLACES: { name: string; first: number }[] = [
  { name: 'C', first: 2 }, { name: 'G', first: 2 }, { name: 'A', first: 4 }, { name: 'D', first: 4 }, { name: 'B', first: 6 }, { name: 'E', first: 6 }, { name: 'C', first: 7 }, { name: 'F', first: 5 },
];
/** Every half step above the first note, as a number of its scale. */
const OCTAVE = ['1', '♭2', '2', '♭3', '3', '4', '♯4', '5', '♭6', '6', '♭7', '7'];
/** How far a note to find is from the first one. So each has one of the twelve names that they know from Intervals. */
const FARTHEST = 12;

/** How far a note is from the first one. */
interface Away {
  /** Half steps, less than 0 when it is lower. */
  semis: number;
  /** "major 6th". The same pitch has none. */
  name: string;
  /** Its color, as classes of intervals.css. */
  tint: string;
}

export class ByEar implements Drill {
  keys = null;
  private page!: Page;
  private svg!: SVGSVGElement;
  private options!: NeckOptions;
  private place = PLACES[0];
  /** The notes come from the major or the minor scale of the first one. */
  private mode: Mode = 'major';
  /** Where the first note is. */
  private from: Spot = [1, 3];
  private marks: Mark[] = [];
  /** The notes to find, and how many of them are found. */
  private line: Spot[] = [];
  private found = 0;
  private misses = 0;
  /** They asked for the answer. */
  private gaveUp = false;
  private doing: 'teach' | 'ask' | 'told' = 'teach';
  private ready = false;
  private taught = '';
  private opened = false;
  /** The place on the neck that the Tab key comes to. */
  private focus = '';
  private watch?: ResizeObserver;
  /** Everything is found, and is looked at for a moment. */
  private over?: ReturnType<typeof setTimeout>;

  /** Only the very first round starts on C. */
  open(stage: HTMLElement, page: Page): void {
    this.page = page;
    stage.innerHTML = '<div class="window"><svg id="window" class="neck" role="group" aria-label="Five frets of the neck"></svg></div>';
    this.svg = stage.querySelector('svg')!;
    this.svg.addEventListener('click', (e) => this.press((e.target as Element).closest<SVGElement>('.nk-press')));
    this.svg.addEventListener('keydown', (e) => {
      const spot = (e.target as Element).closest<SVGElement>('.nk-press');
      if (!spot || e.altKey || e.ctrlKey || e.metaKey) return; // those are the browser's own
      const isPress = e.key === 'Enter' || e.key === ' ';
      const along = { ArrowRight: 1, ArrowLeft: -1 }[e.key] ?? 0;
      const across = { ArrowUp: 1, ArrowDown: -1 }[e.key] ?? 0;
      if (!isPress && !along && !across) return;
      e.preventDefault();
      e.stopPropagation();
      if (isPress) return this.press(spot);
      const fret = Number(spot.dataset.f) + (this.page.isLefty() ? -along : along);
      this.target(`${Number(spot.dataset.s) + across}-${fret}`)?.focus();
    });
    let size = '';
    this.watch?.disconnect();
    this.watch = new ResizeObserver(() => {
      const now = `${stage.clientWidth} ${stage.clientHeight}`;
      if (!stage.clientWidth || !stage.clientHeight || now === size) return;
      size = now;
      this.draw();
    });
    this.watch.observe(stage);
    this.place = page.known().length || this.opened ? other(PLACES, this.place) : PLACES[0];
    this.opened = true;
    // the notes of a lesson that was stopped belong to another place
    this.taught = '';
    this.start();
    this.marks = [this.first()];
    this.draw();
  }
  /** Makes a place the one that the Tab key comes to. */
  private target(at: string): SVGElement | null {
    const el = this.svg.querySelector<SVGElement>(`.nk-press[data-s="${at.split('-')[0]}"][data-f="${at.split('-')[1]}"]`);
    if (!el) return null;
    this.svg.querySelector('[tabindex="0"]')?.setAttribute('tabindex', '-1');
    el.setAttribute('tabindex', '0');
    this.focus = at;
    return el;
  }
  private degreeOf(pitch: number): string {
    const above = (pitch - pitchOf(this.place.name) + 12) % 12;
    return scaleOf(this.mode).formula.find((d) => semitonesOf(d) === above) ?? OCTAVE[above];
  }
  private degreeAt = (string: number, fret: number): string => this.degreeOf(pitchClassAt(string, fret));
  private all = (): Spot[] => [0, 1, 2, 3, 4, 5].flatMap((s) => Array.from({ length: FRETS }, (_, i): Spot => [s, this.place.first + i]));
  private inScale = (): Spot[] => this.all().filter(([s, f]) => scaleOf(this.mode).formula.includes(this.degreeAt(s, f)));
  /** Puts the first note on one of the middle strings. */
  private start(): void {
    this.from = pick(this.all().filter(([s, f]) => s > 0 && s < 5 && this.degreeAt(s, f) === '1'));
  }
  private first = (): Mark => ({ string: this.from[0], fret: this.from[1], kind: 'root', label: this.place.name, spoken: `${this.place.name}, your reference, ${placeName(...this.from)}` });
  /** A note's letter: spelled as in the scale, or by its most common name. */
  private nameOf(pitch: number): string {
    const degree = this.degreeOf(pitch);
    return scaleOf(this.mode).formula.includes(degree) ? noteAt(this.place.name, degree) : rootNames(pitch)[0];
  }
  private nameAt = (spot: Spot): string => this.nameOf(pitchClassAt(...spot));
  private draw(): void {
    // it fills the stage, with the numbers of the frets below it
    const stage = this.svg.closest('#stage')!;
    const width = Math.round(stage.clientWidth) || 900;
    this.options = { id: 'window', width, across: Math.max(80, (stage.clientHeight || 250) - 28), firstFret: this.place.first, lastFret: this.place.first + FRETS - 1, press: 'spots', lefty: this.page.isLefty(), marks: this.marks, taper: 24, inlays: false };
    const { inner, height } = drawNeck(this.options);
    this.svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    this.svg.style.height = `${height}px`;
    const had = this.svg.contains(document.activeElement);
    this.svg.innerHTML = inner;
    const home = this.target(this.focus) ?? this.target(this.from.join('-'));
    if (had) home?.focus({ preventScroll: true });
  }
  private light(spots: readonly Spot[]): void {
    for (const on of this.svg.querySelectorAll('.is-on')) on.classList.remove('is-on');
    for (const spot of spots) this.svg.querySelector(`[data-at="${spot.join('-')}"]`)?.classList.add('is-on');
  }
  private swing = ([string, fret]: Spot) => swing(this.svg, geometry(this.options), string, fret, this.options.firstFret);
  private put(mark: Mark): void {
    this.marks = [...this.marks.filter(({ string, fret }) => string !== mark.string || fret !== mark.fret), mark];
    this.draw();
  }
  /**
   * The interval from the first note, as it is heard: a G above C is a perfect
   * 5th higher, and a G below it a perfect 4th lower. The color goes with that.
   * On the neck there are only letters, because the numbers on the site's necks
   * always count up: there, the G below C is its 5.
   */
  private away(spot: Spot): Away {
    const semis = midiAt(...spot) - midiAt(...this.from);
    const up = ofDegree(this.degreeAt(...spot));
    const is = semis < 0 || semis === 12 ? turned(up) : up;
    return { semis, name: semis ? is.name : '', tint: tintOf(is) };
  }
  /** "A, a major 6th above C" */
  private inWords(spot: Spot): string {
    const { semis, name } = this.away(spot);
    const first = Math.abs(semis) === 12 ? 'your reference' : this.place.name;
    return `${this.nameAt(spot)}${semis ? `, ${withArticle(name)} ${semis > 0 ? 'above' : 'below'} ${first}` : ' again, your reference'}`;
  }
  /** "major 6th" with an arrow up, in two parts that may stand below each other. In the smallest boxes a perfect 5th is just a 5th. */
  private chipOf(spot: Spot): Chip {
    const { semis, name, tint } = this.away(spot);
    const [kind, ...rest] = semis ? [...name.split(' '), `<i>${semis > 0 ? '↑' : '↓'}</i>`] : ['same', 'note'];
    return { text: this.nameAt(spot), tint, small: `<span${kind === 'perfect' ? ' class="spare"' : ''}>${kind}</span> <span>${rest.join(' ')}</span>` };
  }
  private shownAt = (spot: Spot): Mark => ({ string: spot[0], fret: spot[1], kind: 'interval', label: this.nameAt(spot), tint: this.away(spot).tint, spoken: `${spoken(this.inWords(spot))}, ${placeName(...spot)}` });
  /** One that they pressed and that it isn't. */
  private missAt = (spot: Spot): Mark => ({ string: spot[0], fret: spot[1], kind: 'bad', label: this.nameAt(spot), spoken: `${spoken(this.nameAt(spot))}, not right, ${placeName(...spot)}` });

  private press(el: SVGElement | null): void {
    if (!el) return;
    const spot: Spot = [Number(el.dataset.s), Number(el.dataset.f)];
    this.target(spot.join('-'));
    const sound = (): Promise<boolean> => perform([{ at: 0, spots: [spot], cut: true, each: () => (this.light([spot]), this.swing(spot)) }], 1200);
    if (this.doing === 'told' && !this.misses && !this.gaveUp) return; // the next one comes by itself
    if (this.doing !== 'ask') return void sound();
    if (!this.ready) return;
    const wanted = midiAt(...this.line[this.found]);
    const is = midiAt(...spot);
    if (is === wanted) this.find(spot);
    void sound();
    // the first note and the ones that are found can be heard again at any time
    if (is === wanted || this.marks.some(({ string, fret, kind }) => string === spot[0] && fret === spot[1] && kind !== 'bad')) return;
    const off = octavesOff(wanted, { midi: is });
    if (off) return this.page.say(`That’s ${this.nameAt(spot)} too, but ${off}.`);
    this.miss(spot);
    this.page.say(wanted > is ? `Too low. ${this.which()} is higher.` : `Too high. ${this.which()} is lower.`);
  }
  private find(spot: Spot): void {
    // what was tried for this one is of no use for the next
    this.marks = this.marks.filter(({ kind }) => kind !== 'bad' || this.line.length === 1);
    this.put(this.shownAt(spot));
    this.page.strip.reveal(this.found + 1, this.chipOf(spot));
    this.found++;
    this.page.strip.next(this.found < this.line.length ? this.found + 1 : null);
    if (this.found < this.line.length) return this.page.say(`Right, that’s ${this.inWords(spot)}. Now note ${this.found + 1}.`);
    this.doing = 'told';
    this.over = setTimeout(() => this.page.done(!this.misses), 420);
  }
  private miss(spot: Spot): void {
    this.misses++;
    this.put(this.missAt(spot));
    this.light([spot]);
  }
  private which = (): string => (this.line.length > 1 ? `Note ${this.found + 1}` : 'The note');

  rings = (): number | null => (this.doing === 'ask' && this.ready ? midiAt(...(this.line[this.found - 1] ?? this.from)) : null);
  /**
   * A note from their guitar. On which string can't be heard, so it counts
   * wherever they play it. The page doesn't play it, as their own guitar is
   * still ringing.
   */
  hear(note: Heard, early: boolean): boolean {
    const want = this.line[this.found];
    const wanted = midiAt(...want);
    const what = compare(wanted, note);
    if (what === 'right') {
      this.find(want);
      this.light([want]);
      this.swing(want);
      return true;
    }
    if (what === 'unsure') return false;
    // the first note and the ones that are found can be played again at any time
    if ([this.from, ...this.line.slice(0, this.found)].some((spot) => midiAt(...spot) === note.midi)) return true;
    if (early) return false;
    const name = this.nameOf(note.midi % 12);
    const off = octavesOff(wanted, note);
    // strings that ring together can sound like one much lower note: so far down it is never a mistake, and it goes on listening for what was played
    const isFarBelow = !off && note.midi <= midiAt(...this.from) - 12;
    if (isFarBelow && !note.alone) return false;
    this.page.say(off ? `You played ${name}. That’s the right letter, but ${off}.` : `You played ${name}. ${this.which()} is ${wanted > note.midi ? 'higher' : 'lower'}.`);
    if (off) return true;
    if (isFarBelow) return false;
    const spot = this.all().find((spot) => midiAt(...spot) === note.midi);
    if (spot) this.miss(spot);
    else this.misses++;
    return true;
  }
  /** Makes up the notes to find. Close by: no step is wider than four half steps. Farther away: at least one of them is. */
  private compose(id: string): void {
    clearTimeout(this.over);
    const [reach, count] = id.split('-');
    this.mode = pick<Mode>(['major', 'minor']);
    const first = midiAt(...this.from);
    const spots = this.inScale().filter((spot) => Math.abs(midiAt(...spot) - first) <= FARTHEST);
    const jump = reach === 'far' ? Math.floor(Math.random() * Number(count)) : -1;
    this.line = [];
    while (this.line.length < Number(count)) {
      const last = midiAt(...(this.line.at(-1) ?? this.from));
      const [least, most] = reach === 'near' ? [1, 4] : this.line.length === jump ? [5, 12] : [1, 7];
      this.line.push(pick(spots.filter((spot) => {
        const gap = Math.abs(midiAt(...spot) - last);
        return gap >= least && gap <= most;
      })));
    }
    this.found = 0;
    this.misses = 0;
    this.gaveUp = false;
  }
  /** The first note, and then the ones to find, which can be seen once they are known. */
  private listen(from: number, step: number, seen: boolean): Promise<boolean> {
    const notes = this.line.map((spot, i): Beat => ({
      at: from + FIRST + i * step,
      spots: [spot],
      cut: true,
      each: () => {
        this.page.strip.light(i + 1);
        this.light([]);
        if (seen) {
          this.light([spot]);
          this.swing(spot);
        } else if (!i) {
          this.ready = true;
          this.page.heard();
        }
      },
    }));
    return this.run([{ at: from, spots: [this.from], cut: true, each: () => (this.light([this.from]), this.swing(this.from), this.page.strip.light(0)) }, ...notes], 1000);
  }
  private async run(beats: readonly Beat[], tail?: number): Promise<boolean> {
    const whole = await perform(beats, tail);
    if (whole) {
      this.page.strip.light(null);
      this.light([]);
    }
    return whole;
  }
  /** The boxes of what is heard: the first note, and the ones to find. */
  private strip(known: boolean): void {
    const many = this.line.length > 1;
    const notes = this.line.map((spot): Chip => (known ? this.chipOf(spot) : { text: '?', unknown: true }));
    const says = this.doing === 'ask' ? (many ? 'Find these,|in this order' : 'Find this|note') : this.doing === 'teach' ? (many ? 'The notes|to find' : 'The note|to find') : this.misses || this.gaveUp ? 'The|answer' : 'Right';
    this.page.strip.show([{ says: 'Your|reference', chips: [{ text: this.place.name, tint: 'i1' }] }, { says, chips: notes, main: true } satisfies Group]);
    if (this.doing === 'ask') this.page.strip.next(1);
  }
  private showLine(): void {
    const own = new Map(this.line.map((spot): [string, Mark] => [spot.join('-'), this.shownAt(spot)]));
    const rest = [this.first(), ...this.marks.filter(({ kind }) => kind === 'bad')].filter(({ string, fret }) => !own.has(`${string}-${fret}`));
    this.marks = [...rest, ...own.values()];
    this.draw();
  }

  teach(id: string): Promise<boolean> {
    if (this.doing !== 'teach' || this.taught !== id) this.compose(id);
    // the very first one is C and the D two frets above it, on the same string
    if (!this.page.known().length) [this.place, this.from, this.mode, this.line] = [PLACES[0], [1, 3], 'major', [[1, 5]]];
    this.taught = id;
    this.doing = 'teach';
    this.marks = [];
    this.showLine();
    this.strip(true);
    return this.listen(0, 620, true);
  }
  sample(id: string): Promise<boolean> {
    const { place, from, mode, line } = this;
    [this.place, this.from] = [PLACES[0], [1, 3]];
    this.compose(id);
    const all = [this.from, ...this.line];
    Object.assign(this, { place, from, mode, line });
    return perform(all.map((spot, i) => ({ at: i && FIRST + (i - 1) * 520, spots: [spot], cut: true })), 1200);
  }
  ask(id: string): Promise<boolean> {
    this.place = this.doing === 'teach' ? this.place : other(PLACES, this.place);
    this.start();
    this.compose(id);
    this.doing = 'ask';
    this.ready = false;
    this.marks = [this.first()];
    this.draw();
    this.strip(false);
    return this.listen(120, 520, false);
  }
  question = (): Part[] => [{ text: 'Find' }, { text: this.line.length > 1 ? `these ${this.line.length} notes` : 'this note', look: 'key' }, { text: 'on the neck' }];
  how(onGuitar = false): string {
    const many = this.line.length > 1;
    const what = onGuitar ? (many ? 'Play the notes after it on your guitar, one by one.' : 'Play the note after it on your guitar.') : many ? 'Find the notes after it, one by one.' : 'Press frets until one sounds like the note after it.';
    return `${this.place.name} is your reference. ${what}`;
  }
  /** The very first one says how it goes. */
  lesson(id: string): Words {
    const only = `${this.place.name} is your reference.`;
    if (!this.page.known().length) return { tag: 'Example', line: [{ text: 'Find the second note', look: 'name' }], more: `${this.place.name} is your reference, and you see where it is. The note to find comes after it. Here it’s ${this.nameAt(this.line[0])}.`, go: 'Try it' };
    const { label, small } = itemOf(skillOf('play'), id);
    return { tag: 'Example', line: [{ text: 'New level:' }, { text: label, look: 'name' }, { text: small! }], more: this.line.length > 1 ? `${this.place.name} is your reference for each interval. You find the notes one by one.` : `${only} The note to find comes after it.`, go: 'Try it' };
  }
  again = (): Promise<boolean> => this.listen(0, this.doing === 'ask' ? 520 : 620, this.doing !== 'ask');
  /** Only "I don't know" comes from outside. Just after the last note it is too late for that. */
  judge() {
    clearTimeout(this.over);
    if (this.doing === 'told') return { verdict: this.misses ? 'wrong' : 'right', wanted: '' } as const;
    this.gaveUp = true;
    return { verdict: 'wrong', wanted: '' } as const;
  }
  private tell(short = false): Promise<boolean> {
    this.doing = 'told';
    this.strip(true);
    this.showLine();
    if (short) return this.run(this.line.map((spot, i): Beat => ({ at: 650 + i * 420, spots: [spot], cut: true, each: () => (this.page.strip.light(i + 1), this.light([spot]), this.swing(spot)) })), 1000);
    return this.listen(350, 520, true);
  }
  /** One note has just been heard, when they pressed it. Several are played once more, as one line. */
  right(): Promise<boolean> {
    if (this.line.length > 1) return this.tell(true);
    this.doing = 'told';
    this.strip(true);
    return new Promise((done) => setTimeout(done, 1300, true));
  }
  wrong = (): Promise<boolean> => this.tell();
  compare = (): Promise<boolean> => this.again();
  told(): Words {
    const many = this.line.length > 1;
    const line: Part[] = [{ text: many ? 'They’re' : 'It’s' }, ...this.line.map((spot): Part => ({ text: this.nameAt(spot), look: { tint: this.away(spot).tint } })), { text: '.', tight: true }];
    const { semis, name } = this.away(this.line[0]);
    const far = many ? `Each interval is from ${this.place.name}, your reference.` : `${halfSteps(Math.abs(semis))} ${semis > 0 ? 'above' : 'below'} ${this.place.name}, ${withArticle(name)}.`;
    return { stand: this.misses || this.gaveUp ? 'shown' : 'right', tag: this.gaveUp && many ? 'Here they are' : this.misses && !this.gaveUp ? 'Found' : undefined, line, more: far };
  }
}
