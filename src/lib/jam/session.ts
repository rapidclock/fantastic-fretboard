/**
 * The jam on the page: its chords and how they lie in the chart, which of them
 * is chosen, and what happens to them when someone changes something. It draws
 * nothing and plays nothing.
 */
import type { Chord } from '../harmony/chords';
import { guessKeys } from '../harmony/guess-key';
import type { Key } from '../harmony/keys';
import { pitchOf, type NoteName } from '../harmony/notes';
import type { Shape } from '../harmony/shapes';
import { MOST_BARS, barsIn, chordOf, fill, keyFor, keyOf, piecesOf, sameSlot, slotOf, tilesOf, type Bar, type Jam, type Slot, type Tile } from './jam';
import { canLast, evenLength, evenedOut, fitted, folded, movedTo, pull, stretch, toldApart, unfolded } from './lengths';
import { carry, type Goal, type Load } from './move';
import type { Settings } from './settings';
import { songFor, type Song } from './song';
import { likeIn, type Style } from './styles';
import { keyIn, type Tune } from './text';
import { timeOf, type Signature, type Time } from './times';
import { shapesForLoop } from './voices';

/** A beat of the chart. */
export interface Spot {
  bar: number;
  from: number;
}
/** One end of a chord. */
export type Side = 'start' | 'end';
/** The chord of this box goes on in the next one. */
export function goesOn(tiles: readonly Tile[], i: number): boolean {
  const [now, next] = [tiles[i]?.slot, tiles[i + 1]?.slot];
  return !!now && !!next && sameSlot(now, next);
}
/** The box of the chord that begins or ends at this side of a box: its own, or next to a rest the one over there. -1 if none does. */
export function edgeOf(tiles: readonly Tile[], i: number, side: Side): number {
  const beside = side === 'start' ? i - 1 : i + 1;
  if (tiles[i].slot) return goesOn(tiles, Math.min(i, beside)) ? -1 : i;
  return tiles[beside]?.slot ? beside : -1;
}
/** Where the bars go in a change: so many behind the place that changes move along, or each of them as this says. */
type Way = number | ((bar: number) => number);
/** What is at the side of a box: the end of a chord, whose it is, and what happens to the bars when it moves. */
export interface Edge {
  chord: Chord;
  moves: Side;
  /** All the beats of the chord. */
  start: number;
  end: number;
  move(to: number): { bars: Bar[]; start: number; end: number; full?: boolean };
}
/** One step back, with everything that can be changed in Edit. */
interface Step extends Pick<Settings, 'jam' | 'written' | 'home' | 'each' | 'time' | 'style' | 'bpm'> {
  folds: number;
  chosen: Spot;
  way?: Way;
  /** The chords went into other boxes. */
  divided: boolean;
}
const STEPS = 60;

export class Session {
  key!: Key;
  /** Every box of the chart in order. One without a chord is a rest. */
  tiles: readonly Tile[] = [];
  /** The shape of each chord, by its name. */
  shapes: ReadonlyMap<string, Shape> = new Map();
  song!: Song;
  /** Another number each time the loop is divided into other bars. */
  form = 0;
  private lastForm = 0;
  /** The box on the neck: the one that sounds, or the one that was pressed. */
  at = 0;
  /** The bar that sounds. */
  bar = 0;
  /** The bar that the band goes to after this one. */
  queued: number | null = null;
  editing = false;
  /** What is being changed: the chord that begins here with all its boxes, or only the box that it goes on in. Behind the last bar it is the place for another chord. */
  chosen: Spot = { bar: 0, from: 0 };
  /** The bars while someone drags the end of a chord, and where each bar has gone. Nothing is settled until they let go. */
  draft: { bars: Bar[]; to(bar: number): number } | null = null;
  private steps: Step[] = [];
  /** So many bars went into one box before someone began to change the chords. Then each bar has its own. */
  private folds = 1;
  /** The band that they had in each time signature, as long as the page is open. */
  private readonly had = new Map<Time, Style>();

  constructor(readonly s: Settings, /** Tells the band that the bars have other numbers. */ private readonly moved: (to: (bar: number) => number) => void) {
    this.work();
  }

  /** Works out everything that follows from the chords and the settings. */
  work(): void {
    const { s } = this;
    this.key = keyIn(s);
    s.jam.bars = toldApart(s.jam.bars);
    this.tiles = tilesOf(this.key, s.jam);
    const loop = this.chords;
    this.shapes = loop.length ? shapesForLoop(loop, s.rhythm) : new Map();
    this.song = songFor(this.tiles, barsIn(s.jam), s.style, this.key);
    this.at = Math.min(this.at, Math.max(0, this.tiles.length - 1));
    if (this.queued !== null && this.queued >= barsIn(s.jam)) this.queued = null;
  }

  get time(): Signature {
    return timeOf(this.s.time);
  }
  /** The chords of the chart, one for each box. */
  get chords(): Chord[] {
    return this.tiles.flatMap((t) => t.chord ?? []);
  }
  get isEmpty(): boolean {
    return !this.chords.length;
  }
  /** With what someone is dragging. */
  get shown(): Jam {
    return this.draft ? { ...this.s.jam, bars: this.draft.bars } : this.s.jam;
  }
  /** The jam as it looks when nobody is changing it. */
  get written(): Jam {
    return (this.folds > 1 ? folded(this.s.jam, this.folds) : null) ?? this.s.jam;
  }
  get canUndo(): boolean {
    return this.steps.length > 0;
  }

  /* Boxes */

  /** The bar of the loop in which a box begins. */
  barOf(i: number): number {
    return Math.floor((this.tiles[i]?.at ?? 0) / this.time.beats);
  }
  /** The first box of a bar of the loop. */
  boxIn(bar: number): number {
    return Math.max(0, this.tiles.findIndex((_, i) => this.barOf(i) === bar));
  }
  tileAt({ bar, from }: Spot): number {
    return this.tiles.findIndex((t) => t.bar === bar && from >= t.from && from < t.from + t.len);
  }
  /** The box that lasts over this beat of the loop. */
  during(beat: number): number {
    return Math.max(0, this.tiles.findLastIndex((t) => t.at <= beat + 1e-6));
  }
  /** A chord or a rest begins here, and it isn't a chord that only goes on. */
  starts(i: number): boolean {
    return !goesOn(this.tiles, i - 1);
  }
  firstOf(i: number): number {
    while (!this.starts(i)) i--;
    return i;
  }
  lastOf(i: number): number {
    while (goesOn(this.tiles, i)) i++;
    return i;
  }
  /** This box and those that its chord goes on in. */
  runFrom(i: number): readonly Tile[] {
    return this.tiles.slice(i, this.lastOf(i) + 1);
  }
  /** The band leaves for the bar that someone pressed at the end of this one, even if the chord would last longer. */
  leaves(i: number): boolean {
    return this.queued !== null && (i + 1 >= this.tiles.length || this.barOf(i + 1) !== this.bar);
  }
  nextOf(i: number): Tile {
    return this.tiles[this.leaves(i) ? this.boxIn(this.queued!) : (i + 1) % this.tiles.length];
  }
  spotOf(beat: number): Spot {
    const { per } = this.s.jam;
    return { bar: Math.floor(beat / per), from: beat % per };
  }

  /* Another jam, time signature or length */

  newForm(): number {
    return ++this.lastForm;
  }
  /** What is on the page from now on. */
  open({ jam, home, time, bpm, style }: Tune, written?: Jam, form = this.newForm()): void {
    Object.assign(this.s, { home, time, bpm, style, written });
    this.put(jam);
    this.at = this.bar = 0;
    this.queued = null;
    this.steps = [];
    this.chosen = { bar: 0, from: 0 };
    this.form = form;
    this.work();
  }
  /** What the jam on the page is from now on: one that is saved, or another name. The same holds for what it was in another time signature, and for every step back. */
  label(about: Pick<Jam, 'from' | 'own' | 'name' | 'edited'>): void {
    for (const { jam, written } of [this.s, ...this.steps]) {
      Object.assign(jam, about);
      if (written) Object.assign(written, about);
    }
  }
  /** While the chords are being changed each bar has a box of its own. */
  private put(jam: Jam): void {
    this.folds = this.editing ? (jam.times ?? 1) : 1;
    this.s.jam = this.folds > 1 ? unfolded(jam) : jam;
  }
  /** The same music in other boxes. The band doesn't notice, and the chord that sounds stays marked. */
  edit(on: boolean): void {
    const jam = this.written;
    const beat = this.tiles[this.at]?.at ?? 0;
    this.editing = on;
    this.put(jam);
    this.work();
    this.at = this.during(beat);
    this.steps = [];
    const t = this.tiles[this.firstOf(this.at)];
    if (on) this.chosen = t ? { bar: t.bar, from: t.from } : { bar: 0, from: 0 };
  }
  setTime(id: Time): void {
    const { s } = this;
    if (this.editing) this.remember({ divided: true });
    this.had.set(s.time, s.style);
    s.time = id;
    s.style = this.had.get(id) ?? likeIn(s.style, id);
    if (!s.paced) s.bpm = this.time.bpm;
    // a bar of 3/4 has less room for chords. Back in 4/4 they are as they were.
    const jam = s.written ?? this.written;
    this.divide(() => this.put(fitted(jam, this.time.beats)));
    s.written = jam.per === s.jam.per ? undefined : jam;
  }
  /** Every chord lasts this many bars. If they differ, all of them last so many times longer than written. */
  setLength(bars: number): void {
    const { s } = this;
    if (this.editing) this.remember({ divided: true });
    const jam = this.written;
    if (evenLength(jam) === null) {
      const times = Math.max(1, bars);
      this.divide(() => this.put({ ...jam, times }));
      if (s.written) s.written = { ...s.written, times };
    } else {
      this.divide(() => this.put(evenedOut(jam, bars)));
      s.each = bars;
      s.written = undefined;
    }
  }
  /** `put` puts the same chords into other boxes: the one on the neck stays there, and the chosen one stays chosen. */
  private divide(put: () => void): void {
    const nth = (i: number) => this.tiles.slice(0, i + 1).filter((_, k) => this.starts(k)).length;
    const i = this.tileAt(this.chosen);
    const [now, then] = [nth(this.at), nth(i)];
    put();
    this.form = this.newForm();
    this.queued = null;
    this.work();
    const find = (n: number) => Math.max(0, this.tiles.findIndex((_, k) => this.starts(k) && nth(k) === n));
    this.at = find(now);
    const t = this.tiles[find(then)];
    this.chosen = i < 0 || !t ? { bar: this.s.jam.bars.length, from: 0 } : { bar: t.bar, from: t.from };
  }

  setKey(pitch: number): void {
    if (this.editing) this.remember();
    this.s.home = keyOf(this.s.jam, pitch).tonic;
  }
  /** Chords that someone put together can be at home in more than one key. These are the likeliest, always in the same order. */
  homes(): Key[] {
    const { key, chords } = this;
    const same = (k: Key) => k.mode === key.mode && pitchOf(k.tonic) === pitchOf(key.tonic);
    const first = guessKeys(chords).slice(0, 3).map((k) => (same(k) ? key : keyFor(k, chords)));
    return first.includes(key) ? first : [...first.slice(0, 2), key];
  }
  /** The same chords, heard from another home chord. */
  setHome(key: Key): void {
    const { s } = this;
    if (this.editing) this.remember();
    const bars = s.jam.bars.map((bar) => piecesOf(bar).flatMap(({ slot, len }) => fill(slot && slotOf(key, chordOf(this.key, slot)), len)));
    s.jam = { ...s.jam, mode: key.mode, bars };
    delete s.jam.blues;
    s.written = undefined;
    s.home = key.tonic;
  }
  /**
   * How another progression is played from here: in the time signature that is on, each
   * chord as long as they picked for the last one, and by the band that goes with it. With
   * a time signature of its own it comes as it is written, such as one of their own, which
   * also brings back the tempo and the band that it was saved with.
   */
  tuneFor(jam: Jam, home: NoteName, how: Partial<Omit<Tune, 'jam' | 'home'>> = {}): { tune: Tune; written?: Jam } {
    const { time = this.s.time, style } = how;
    const { each, styled, paced, style: now } = this.s;
    const { beats, bpm: slow } = timeOf(time);
    const bpm = how.bpm ?? (paced || time === this.s.time ? this.s.bpm : slow);
    const made = fitted(jam, beats);
    const even = !how.time && each && evenLength(made) !== null && canLast(made, each) ? evenedOut(made, each) : null;
    // a blues brings its band, unless they picked one themselves
    const usual: Style = jam.blues ? likeIn('blues', time) : time === '4/4' ? 'rock' : time === '12/8' ? 'ballad12' : likeIn(now, time);
    return { tune: { jam: even ?? made, home, time, bpm, style: style ?? (styled ? likeIn(now, time) : usual) }, ...(even || jam.per === beats ? {} : { written: jam }) };
  }

  /* Changing the chords */

  /** Before a change. A progression from the list is their own from now on, and the one in the list stays as it is. */
  private begin(way?: Way): void {
    this.remember({ way });
    const { jam } = this.s;
    delete jam.from;
    if (!jam.own) delete jam.name;
    jam.edited = true;
    this.s.written = undefined;
  }
  private remember({ way, divided = false }: { way?: Way; divided?: boolean } = {}): void {
    const { jam, written, home, each, time, style, bpm } = this.s;
    this.steps.push({ jam: structuredClone(jam), written: structuredClone(written), home, each, time, style, bpm, folds: this.folds, chosen: this.chosen, way, divided });
    if (this.steps.length > STEPS) this.steps.shift();
  }
  /** Other bars in place of these. The band goes on in the bar that it is in. */
  private setBars(bars: readonly Bar[], way?: Way): void {
    const to = typeof way === 'function' ? way : movedTo(this.s.jam.bars, bars, way);
    this.moved(to);
    if (this.queued !== null) this.queued = to(this.queued);
    this.s.jam.bars = bars;
  }
  /** One step back. True if the chords are in other boxes now. */
  undo(): boolean {
    const last = this.steps.pop();
    if (!last) return false;
    const { s } = this;
    const { jam, written, home, each, time, style, bpm, folds, chosen, way, divided } = last;
    // the time signature brought its band and its tempo
    if (time !== s.time) Object.assign(s, { time, style, bpm: s.paced ? s.bpm : bpm });
    Object.assign(s, { written, home, each });
    const back = () => {
      s.jam = jam;
      this.folds = folds;
    };
    if (divided) this.divide(back);
    else {
      this.setBars(jam.bars, way);
      back();
    }
    this.chosen = chosen;
    return divided;
  }
  /**
   * The boxes that are chosen. A press on a chord takes it with every box it lasts. A
   * press on a box that it only goes on in takes that box alone, to put another chord
   * there. None is the place for the next chord.
   */
  picked(): readonly Tile[] {
    const i = this.tileAt(this.chosen);
    return i < 0 ? [] : this.starts(i) ? this.runFrom(i) : [this.tiles[i]];
  }
  /** Another bar would be one too many. */
  get isFull(): boolean {
    return this.s.jam.bars.length >= MOST_BARS;
  }
  /** Puts a chord or a rest on what is chosen, or behind the last bar. */
  replace(slot: Slot | null): void {
    const boxes = this.picked();
    this.begin();
    const bars = this.s.jam.bars.map((bar) => [...bar]);
    for (const { bar, from, len } of boxes) bars[bar].fill(slot, from, from + len);
    if (!boxes.length) {
      bars.push([...fill(slot, this.s.jam.per)]);
      this.chosen = { bar: bars.length, from: 0 };
    }
    this.setBars(bars);
  }
  remove(): void {
    const boxes = this.picked();
    if (!boxes.length) return;
    this.begin();
    const bars = this.s.jam.bars.map((bar) => [...bar]);
    const [{ bar, from, len, chord }] = boxes;
    // without the rest the chord before it lasts longer, or the one after it comes in sooner
    const beside = chord ? null : (bars[bar][from - 1] ?? bars[bar][from + len]);
    for (const b of boxes) bars[b.bar].fill(beside ?? null, b.from, b.from + b.len);
    // a chord that shared its bar leaves a rest, and a bar with nothing else in it goes
    for (const b of [...boxes].reverse()) if (!bars[b.bar].some(Boolean)) bars.splice(b.bar, 1);
    this.chosen = { bar: Math.min(bar, bars.length), from: bars.length < this.s.jam.bars.length ? 0 : from };
    this.setBars(bars);
  }

  /* Longer and shorter */

  /** The box that has the handle at this side: the first or the last one of what is chosen. -1 if no chord begins or ends there. */
  handled(side: Side): number {
    const i = this.editing ? this.tileAt(this.chosen) : -1;
    if (i < 0) return -1;
    const box = side === 'end' && this.tiles[i].chord && this.starts(i) ? this.lastOf(i) : i;
    return edgeOf(this.tiles, box, side) < 0 ? -1 : box;
  }
  edgeAt(i: number, side: Side): Edge | null {
    const whose = i < 0 ? -1 : edgeOf(this.tiles, i, side);
    if (whose < 0) return null;
    // the side of a rest is the other end of the chord next to it
    const moves: Side = this.tiles[i].chord ? side : side === 'start' ? 'end' : 'start';
    const { bars } = this.s.jam;
    const start = this.tiles[this.firstOf(whose)].at;
    const last = this.tiles[this.lastOf(whose)];
    const end = last.at + last.beats;
    return {
      chord: this.tiles[whose].chord!, moves, start, end,
      move: (to) => (moves === 'start' ? { end, ...pull(bars, start, end, to) } : { start, ...stretch(bars, start, end, to) }),
    };
  }
  /** Shows these bars while someone drags. */
  tryOut(bars: Bar[], to: (bar: number) => number): void {
    this.draft = { bars, to };
    this.tiles = tilesOf(this.key, { ...this.s.jam, bars });
  }
  /** They have let go: the chord that began on beat `from` has changed its length. */
  settle(bars: Bar[], from: number, way: number | undefined, chosen: Spot): void {
    this.chosen = this.spotOf(from);
    this.begin(way);
    this.setBars(bars, way);
    this.chosen = chosen;
  }

  /* To another place */

  /** A chord with all the boxes that it lasts, or the one box of it that is chosen. */
  loadAt(i: number): Load {
    const single = !this.starts(i) && i === this.tileAt(this.chosen);
    const last = this.tiles[single ? i : this.lastOf(i)];
    return { slot: this.tiles[i].slot, start: this.tiles[single ? i : this.firstOf(i)].at, end: last.at + last.beats };
  }
  /** Puts it there, and it is chosen. `was` is what was chosen before someone took it. */
  carry(load: Load, goal: Goal, was: Spot): void {
    const made = carry(this.s.jam.bars, this.s.jam.per, load, goal);
    this.chosen = was;
    this.begin(made.back);
    this.setBars(made.bars, made.to);
    this.chosen = this.spotOf(made.start);
  }
}
