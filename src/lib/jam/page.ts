/**
 * The Jam Mode page. Each part of it has a file of its own. This one holds what
 * they work with, and when one of them has changed something, it shows that and
 * lets the band play it.
 */
import { openGate } from '../account/gate';
import type { Inside } from '../account/leaving';
import { Preferences } from '../account/preferences';
import { setLevel } from '../audio';
import { strumFrets } from '../chord-card';
import { spokenChord, type Chord } from '../harmony/chords';
import { pitchOf, type NoteName } from '../harmony/notes';
import { isTall } from '../screen';
import { askedFor } from './asked';
import { Band } from './band';
import { Builder } from './builder';
import { Cards } from './cards';
import { Carrying } from './carrying';
import { placeIn } from './chart';
import { ChartView, spotOf, type Stand } from './chart-view';
import { Choices } from './choices';
import type { Plan } from './clock';
import { $ } from './dom';
import { Editor } from './editor';
import { Ends } from './ends';
import { LEVEL } from './instruments';
import { barsIn, keyOf, tilesOf, type Jam } from './jam';
import { List } from './list';
import { NeckPart } from './neck-part';
import { SavedJams } from './saved';
import { Saving } from './saving';
import { Session, type Side, type Spot } from './session';
import { keepSettings, readSettings, type Settings } from './settings';
import { songFor } from './song';
import { Tempo } from './tempo';
import { keyIn, type Tune } from './text';
import { Transport } from './transport';
import { nameFor, shapesForLoop } from './voices';

const KEEP_AFTER = 1500;

interface Change {
  /** The chords are in other boxes now, so the one that sounds begins again. */
  over?: boolean;
  /** Where the boxes of the chart come from: an end that was dragged, or where each of them was. */
  moving?: Side | Stand[];
}

export class JamPage {
  readonly root = $('jam');
  readonly saved: SavedJams;
  readonly s: Settings;
  readonly jam: Session;
  readonly band: Band;
  readonly cards: Cards;
  readonly chart: ChartView;
  readonly ends: Ends;
  readonly builder: Builder;
  readonly carrying: Carrying;
  readonly neck: NeckPart;
  readonly transport: Transport;
  readonly tempo: Tempo;
  readonly editor: Editor;
  readonly saving: Saving;
  private readonly choices: Choices;
  private readonly list: List;
  /** A jam that someone picked while the band plays. It comes in at the next bar. */
  private coming: { tune: Tune; written?: Jam; plan: Plan } | null = null;
  private keeping: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly kept: Preferences) {
    this.saved = new SavedJams(kept);
    this.s = readSettings(kept, this.saved);
    this.jam = new Session(this.s, (to) => this.band.moved(to));
    this.band = new Band(() => this.now, (silent) => this.transport.ended(silent), (some) => this.transport.lacks(some));
    this.band.seat(this.s.on);
    setLevel(LEVEL);
    this.cards = new Cards(this);
    this.chart = new ChartView(this);
    this.ends = new Ends(this);
    this.builder = new Builder(this);
    this.carrying = new Carrying(this);
    this.neck = new NeckPart(this);
    this.transport = new Transport(this);
    this.tempo = new Tempo(this);
    this.editor = new Editor(this);
    this.choices = new Choices(this);
    this.saving = new Saving(this);
    this.list = new List(this);
    this.chart.el.addEventListener('click', (e) => {
      const el = (e.target as Element).closest<HTMLElement>('.cell');
      if (el && !this.ends.grip.moved && !this.carrying.carrier.moved) this.press(spotOf(el));
    });

    let tall = isTall();
    const turn = () => {
      // a phone's keyboard can make the page so low that it seems to be turned. What someone types into stays open
      if (isTall() === tall || document.activeElement?.matches('input:not([type="radio"], [type="checkbox"])')) return;
      tall = !tall;
      this.cards.close();
      this.refresh();
    };
    addEventListener('resize', turn);
    document.addEventListener('focusout', () => setTimeout(turn));
    // someone who leaves right after a change still finds it next time. Before Preferences hears of it, which then saves it online
    addEventListener('visibilitychange', () => document.hidden && this.keepAll(), true);
    addEventListener('pagehide', () => this.keepAll(), true);
    this.refresh();
    this.answer();
    addEventListener('hashchange', () => this.answer());
    void this.band.load().catch(() => {}); // it tries again at the first press
  }

  /** Opens what the address asks for, as it is where someone comes from. From then on the page goes its own way, so the address doesn't keep it. */
  private answer(): void {
    const asked = askedFor(location.hash);
    if (!asked) return;
    history.replaceState(history.state, '', location.pathname + location.search);
    const { jam, home, bpm } = asked;
    this.saving.leave(() => {
      if (bpm) this.s.paced = true;
      this.take(jam, home, { time: '4/4', bpm });
    });
  }

  /** What the band has to play, and the bar to begin with. */
  private get now(): [plan: Plan, bar: number] {
    const { coming, jam, s } = this;
    return coming ? [coming.plan, 0] : [{ song: jam.song, bpm: s.bpm, form: jam.form }, jam.barOf(jam.at)];
  }
  /** Another jam comes in at the next bar, in place of the one on the page. */
  get isComing(): boolean {
    return !!this.coming;
  }
  /** Someone has hold of a chord or of one of its ends. */
  get isHeld(): boolean {
    return this.ends.grip.held || this.carrying.carrier.held;
  }

  /* After a change */

  /** Shows everything as it is now. */
  refresh(moving?: Change['moving']): void {
    this.ends.grip.letGo();
    this.carrying.carrier.letGo();
    this.jam.work();
    this.refreshNames();
    this.choices.show();
    this.tempo.show();
    this.transport.show();
    this.editor.show();
    this.chart.draw(moving);
    this.neck.show();
    if (this.jam.editing) this.builder.show();
  }
  /** Only its name, and if it is saved. */
  refreshNames(): void {
    this.list.showName(this.coming?.tune ?? this.s);
    this.saving.show();
    this.keepSoon();
  }
  /** Shows a change, and the band plays it. */
  changed({ over = false, moving }: Change = {}): void {
    this.refresh(moving);
    if (this.jam.isEmpty && this.band.playing) this.transport.stop();
    void this.band.change(over);
  }
  /** While the chords are being changed: this one is chosen. */
  choose(spot: Spot): void {
    this.jam.chosen = spot;
    this.editor.show();
    this.chart.mark();
    this.ends.place();
    this.builder.show();
  }
  /** To those who use a screen reader. The same words twice would not be read again, so then they end in a space. */
  say(text: string): void {
    const said = $('said');
    said.textContent = said.textContent === text ? `${text}\u00a0` : text;
  }
  /** Says what stands there now. */
  sayWhere(spot: Spot): void {
    const { jam } = this;
    const t = jam.tiles[jam.tileAt(spot)];
    if (t) this.say(`${t.chord ? spokenChord(t.chord) : 'Rest'}, ${placeIn(t.at, jam.time.beats)}`);
  }
  /** The chord as it is held, for a press while the band is silent. */
  strum(c: Chord | null): void {
    if (!c) return;
    const shape = this.jam.shapes.get(nameFor(c)) ?? shapesForLoop([c], this.s.rhythm).get(nameFor(c));
    if (shape) void strumFrets(shape.frets);
  }

  /** A press on a box of the chart. */
  press(spot: Spot): void {
    const { jam, band } = this;
    const i = jam.tileAt(spot);
    if (jam.editing) {
      this.choose(spot);
      if (i >= 0 && !band.playing) this.strum(jam.tiles[i].chord);
      if (i < 0 && jam.isFull) this.ends.tellFull();
      return;
    }
    // there is nothing but the place for the first chord
    if (i < 0) return this.editor.open(true);
    if (this.coming) return;
    if (band.playing) {
      // the band can only come in at the start of a bar
      jam.queued = jam.barOf(i);
      band.jump(jam.queued);
    } else {
      jam.at = i;
      this.strum(jam.tiles[i].chord);
    }
    this.chart.mark();
    this.neck.show();
  }

  /* Another jam */

  /** While the band plays, it comes in at the next bar, once its sounds are there. */
  take(jam: Jam, home: NoteName, how: Partial<Tune> = {}): void {
    const { tune, written } = this.jam.tuneFor(jam, home, how);
    this.coming = null;
    if (!this.band.playing || this.transport.counting || this.jam.editing) {
      this.root.classList.remove('is-waiting');
      this.jam.open(tune, written);
      return this.changed({ over: true });
    }
    const key = keyIn(tune);
    const song = songFor(tilesOf(key, tune.jam), barsIn(tune.jam), tune.style, key);
    this.coming = { tune, written, plan: { song, bpm: tune.bpm, form: this.jam.newForm() } };
    this.root.classList.add('is-waiting');
    this.list.showName(tune);
    void this.band.change();
  }
  /** An empty one, to put chords into. */
  takeNew(): void {
    const { jam, s, band, transport } = this;
    if (band.playing) transport.stop();
    const empty: Jam = { mode: jam.key.mode, per: jam.time.beats, bars: [] };
    jam.open({ ...s, jam: empty, home: keyOf(empty, pitchOf(s.home)).tonic });
    this.editor.open(true);
    this.chart.plus?.focus({ preventScroll: true });
  }
  /** What was to come in at the next bar is on the page now, because someone changes something about it. */
  arrive(): void {
    const { coming } = this;
    if (!coming) return;
    this.coming = null;
    this.root.classList.remove('is-waiting');
    this.jam.open(coming.tune, coming.written, coming.plan.form);
    this.refresh();
  }
  /** The band plays this form now. */
  arriveWith(form: number): void {
    if (this.coming?.plan.form === form) this.arrive();
  }

  /* Keeping it all for the next time */

  /** Not at every step, because each time goes to the account. */
  keepSoon(): void {
    clearTimeout(this.keeping);
    this.keeping = setTimeout(() => this.keepAll(), KEEP_AFTER);
  }
  keepAll(): void {
    clearTimeout(this.keeping);
    keepSettings(this.kept, this.s, this.jam.written);
  }
}

export function openJamMode(): void {
  openGate({
    async load(account) {
      const kept = await Preferences.of(account);
      return (): Inside => {
        const page = new JamPage(kept);
        return { leave: async () => page.keepAll() };
      };
    },
  });
}
