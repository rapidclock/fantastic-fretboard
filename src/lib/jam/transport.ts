/** Start and stop, and the picture that follows what is heard. */
import { isShort, scrollGently } from '../screen';
import type { Heard } from './band';
import { dashesIn } from './chart';
import { $, calm } from './dom';
import type { Tile } from './jam';
import type { JamPage } from './page';
import { nameFor } from './voices';

/** So many seconds before the next chord its notes begin to move. */
const GLIDE = 0.17;
/** A connection that takes longer than this can be seen. */
const SLOW = 200;
const nameOf = ({ chord }: Tile) => chord && nameFor(chord);

export class Transport {
  /** Until the first beat of the music. */
  counting = false;
  private readonly start = $<HTMLButtonElement>('start');
  private readonly word = $('start-word');
  private readonly trouble = $('trouble');
  /** The band plays without some of its sounds, and the page has said so. */
  private lacking = false;

  constructor(private readonly page: JamPage) {
    this.start.addEventListener('click', () => this.toggle());
    // whoever has read it can press anywhere
    document.addEventListener('pointerdown', () => (this.trouble.hidden = true));
    document.addEventListener('keydown', (e) => e.key === 'Escape' && (this.trouble.hidden = true));
    this.listen();
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({ title: 'Jam Mode', artist: 'Fantastic Fretboard' });
    navigator.mediaSession.setActionHandler('play', () => !page.band.playing && this.toggle());
    for (const action of ['pause', 'stop'] as const) navigator.mediaSession.setActionHandler(action, () => page.band.playing && this.stop());
  }

  show(): void {
    this.start.disabled = this.page.jam.isEmpty;
  }
  toggle(): void {
    if (this.page.band.playing) this.stop();
    else if (!this.page.jam.isEmpty) void this.begin();
  }

  private async begin(): Promise<void> {
    const { page } = this;
    const { jam, band } = page;
    this.trouble.hidden = true;
    this.lacking = false;
    // while the chords are being changed it begins with the first one
    jam.at = jam.editing ? 0 : jam.boxIn(jam.barOf(jam.at));
    jam.bar = jam.barOf(jam.at);
    this.counting = true;
    this.paint(true);
    this.start.setAttribute('aria-busy', 'true');
    this.tell('1');
    // the sounds are on their way since the page opened, so this is seldom seen
    const slow = setTimeout(() => this.tell('Loading'), SLOW);
    const isReady = await band.start();
    clearTimeout(slow);
    if (!isReady) {
      this.stop();
      return this.complain('The sounds didn’t load. Check your connection and press Start again.');
    }
    if (!band.playing || !this.start.hasAttribute('aria-busy')) return; // stopped in the meantime
    this.start.removeAttribute('aria-busy');
    this.tell('1');
    page.chart.mark();
    page.neck.show();
    requestAnimationFrame(this.frame);
    // a phone on its side has no room for the site's header
    if (isShort()) scrollGently(page.root.getBoundingClientRect().top);
    band.loadAhead();
  }
  stop(): void {
    const { page } = this;
    const { jam, band } = page;
    band.stop();
    jam.at = jam.bar = 0;
    jam.queued = null;
    this.counting = false;
    this.start.removeAttribute('aria-busy');
    this.paint(false);
    page.arrive();
    page.chart.mark();
    page.neck.show();
  }
  /** It has stopped by itself. */
  ended(silent: boolean): void {
    this.stop();
    if (silent) this.complain('The sound didn’t start. Load the page again.');
  }
  /** Some sounds didn't come while it plays, or now they have. */
  lacks(some: boolean): void {
    if (some === this.lacking) return;
    this.lacking = some;
    if (some) this.complain('Some sounds didn’t load. Check your connection.');
    else this.trouble.hidden = true;
  }
  private complain(why: string): void {
    this.trouble.textContent = why;
    this.trouble.hidden = false;
  }
  private paint(on: boolean): void {
    this.start.classList.toggle('is-playing', on);
    this.page.root.classList.toggle('is-playing', on);
    $('start-said').textContent = on ? 'Stop' : 'Start';
    if (!on) this.tell('Start');
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = on ? 'playing' : 'paused';
  }
  private tell(word: string): void {
    if (this.word.textContent !== word) this.word.textContent = word;
  }

  /* What is heard */

  /** In beats from the start of the loop that the page shows. Null while the band plays something else, or counts in. */
  private beatOf(heard: Heard | null): number | null {
    const { jam } = this.page;
    if (!heard || heard.form !== jam.form || heard.bar < 0) return null;
    const bar = Math.min(heard.bar, jam.song.bars.length - 1);
    return (jam.draft ? jam.draft.to(bar) : bar) * jam.time.beats + heard.beat + heard.part;
  }
  /** The box that sounds can be another one after the chart was divided anew. */
  find(): void {
    const { jam, band } = this.page;
    const beat = this.counting ? null : this.beatOf(band.heard());
    if (beat !== null) jam.at = jam.during(beat);
  }

  private readonly frame = (): void => {
    const { page } = this;
    const { band, jam, chart, neck } = page;
    if (!band.playing) return;
    requestAnimationFrame(this.frame);
    const heard = band.heard();
    if (!heard) return;
    page.arriveWith(heard.form);
    if (heard.form !== jam.form || !jam.tiles.length) return;
    const { beats, inside, lead } = jam.time;
    if (heard.bar < 0) {
      // 6/8 is counted in its eighths, and 12/8 in its four beats
      const counted = lead > 1 ? heard.beat * inside + Math.min(inside - 1, Math.floor(heard.part * inside)) : heard.beat;
      return this.tell(String(counted + 1));
    }
    const began = this.counting;
    this.counting = false;
    this.tell('Stop');

    const beat = this.beatOf(heard)!;
    const i = jam.during(beat);
    jam.bar = Math.floor(beat / beats);
    const there = jam.queued !== null && heard.arrived;
    if (there) jam.queued = null;
    if (began || there || i !== jam.at || !chart.isMarked) {
      jam.at = i;
      chart.mark();
      chart.follow(jam.tiles[i]);
      neck.show();
    }

    const t = jam.tiles[i];
    const left = (jam.leaves(i) ? (jam.bar + 1) * beats : t.at + t.beats) - beat;
    chart.fill(t, Math.floor((beat - t.at) * dashesIn(t.beats, jam.time) + 1e-6));
    if (jam.editing) return;
    const next = jam.nextOf(i);
    const isOther = next !== t && nameOf(next) !== nameOf(t);
    // in the second half of a chord, but for a beat at least. A rest shows all along what comes after it
    const near = left <= Math.min(t.chord ? Math.max(1, t.beats / 2) : t.beats, beats);
    if (next !== t) chart.next(jam.tiles.indexOf(next), near);
    neck.stage.ahead(near && isOther);
    neck.stage.glide(isOther && !calm.matches ? Math.min(1, Math.max(0, 1 - (left * heard.long) / GLIDE)) : 0);
  };

  /* The space bar, as on the Metronome's page */

  private listen(): void {
    /** Someone uses a mouse or a finger, and not the keyboard. */
    let byPointer = false;
    document.addEventListener('pointerdown', () => (byPointer = true), true);
    const isTyping = (on: Element) => on.matches('input:not([type="radio"], [type="checkbox"]), textarea, select');
    const takes = (e: KeyboardEvent) => {
      const on = e.target as Element;
      if (e.key !== ' ' || e.ctrlKey || e.metaKey || e.altKey || isTyping(on) || !this.page.root.isConnected) return false;
      // something with the keyboard's focus gets its own keys, but not a button that was only pressed
      return !on.matches('a, button, input, summary, [role="button"]') || (byPointer && !!on.closest('#inside'));
    };
    document.addEventListener('keydown', (e) => {
      if (!takes(e)) {
        if (e.key === 'Tab' || e.key.startsWith('Arrow')) byPointer = false;
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) this.toggle();
    }, true);
    // a button would still be pressed as the key comes up
    document.addEventListener('keyup', (e) => takes(e) && e.preventDefault(), true);
  }
}
