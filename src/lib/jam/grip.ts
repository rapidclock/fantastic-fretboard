/**
 * The two ends of a chord, to make it longer or shorter. With a mouse they are the edges of
 * any box, with a finger the handles on the chosen one, and with the keyboard the arrows
 * while a handle has the focus. Each step is a beat.
 *
 * Inside the chart the edge is where the pointer is, also in the rows above and below.
 * Beside a row there is little room, and there the beats stand closer together.
 */
import type { Side } from './session';

/** What is said at an edge: a chord and its length, for example. Only the first part is bold. */
export type Words = readonly [name: string, more: string];
export interface Hold {
  /** Where the edge is, in beats from the start of the loop. */
  at: number;
  /** The end of a chord that moves with it. */
  moves: Side;
  /** Puts it there or as close as it can get. */
  to(beat: number): Words;
  /** The pointer has let go. With `stay` the same thing remains chosen, for the next press of a key. */
  done(keep: boolean, stay?: boolean): void;
}
interface Parts {
  handles: Record<Side, HTMLElement>;
  /** Where the words go. */
  note: HTMLElement;
  chart: HTMLElement;
  page: HTMLElement;
}
interface Does {
  /** Beats in a bar and bars in a row. */
  grid(): { per: number; perRow: number };
  /** Takes hold of this side of a box, or of the chosen one. */
  take(box: HTMLElement | null, side: Side): Hold | null;
  /** A press on a handle, without a move. */
  press(side: Side, byKey: boolean): void;
}
export const SIDES: readonly Side[] = ['start', 'end'];

/** So many pixels from the edge still belong to it, for a mouse. */
const [INSIDE, OUTSIDE] = [13, 6];
/** A pointer that moves less than this is a press, and not a drag. */
const STILL = { finger: 6, mouse: 3 };
/** Held at the end of its way to the right, the chord gets a bar more each time this has passed. */
const AGAIN = 480;
/** For so long the click that comes after a drag means nothing. */
const AFTER = 60;

export class Grip {
  /** A pointer has hold of an edge. */
  held = false;
  /** The press that is just over was a drag. */
  moved = false;
  private fading: ReturnType<typeof setTimeout> | undefined;
  private stop: (() => void) | null = null;

  constructor(private readonly parts: Parts, private readonly does: Does) {
    const { chart, page, handles } = parts;
    const by = (mouse: boolean) => page.classList.toggle('by-mouse', mouse);
    by(matchMedia('(hover: hover) and (pointer: fine)').matches);
    for (const type of ['pointermove', 'pointerdown'] as const) addEventListener(type, (e) => by(e.pointerType === 'mouse'), true);
    chart.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      const edge = this.edgeAt(e);
      if (edge) this.begin(e, ...edge);
    });
    chart.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse' && !this.held) this.point(e.buttons ? null : this.edgeAt(e));
    });
    chart.addEventListener('pointerleave', () => !this.held && this.point(null));
    for (const side of SIDES) {
      const handle = handles[side];
      handle.addEventListener('pointerdown', (e) => e.button === 0 && this.begin(e, null, side));
      // a finger on it moves the chord, and not the page. At the edge of an iPhone it would even go back a page
      for (const type of ['touchstart', 'touchmove']) handle.addEventListener(type, (e) => e.preventDefault(), { passive: false });
      handle.addEventListener('keydown', (e) => this.key(e, side));
      handle.addEventListener('blur', () => this.hush());
    }
  }

  /** Ends a drag without a change, because something else has changed the chords. */
  letGo(): void {
    this.stop?.();
  }

  /** Says something at a handle for a moment. */
  tell(words: Words, side: Side): void {
    const { handles } = this.parts;
    const handle = SIDES.map((x) => handles[x]).find((x) => x === document.activeElement) ?? handles[side];
    const box = handle.firstElementChild!.getBoundingClientRect();
    this.say(words, box.left + box.width / 2, box.top - 6, 1100);
  }
  /** Says something there for so long, or until `hush`. */
  say([name, more]: Words, x: number, y: number, ms = 0): void {
    const { note, page } = this.parts;
    const box = page.getBoundingClientRect();
    const b = document.createElement('b');
    b.textContent = name;
    note.replaceChildren(b, ` ${more}`);
    note.hidden = false;
    const half = note.offsetWidth / 2;
    note.style.left = `${Math.min(innerWidth - 8 - half, Math.max(8 + half, x)) - box.left}px`;
    note.style.top = `${Math.max(4 + note.offsetHeight, y) - box.top}px`;
    clearTimeout(this.fading);
    if (ms) this.fading = setTimeout(() => this.hush(), ms);
  }
  hush(): void {
    if (!this.held) this.parts.note.hidden = true;
  }

  private key(e: KeyboardEvent, side: Side): void {
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return; // those are the browser's own
    const { per } = this.does.grid();
    if (e.key === 'Enter') {
      e.preventDefault();
      return this.does.press(side, true);
    }
    const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: per, PageDown: -per, Home: -Infinity, End: Infinity }[e.key];
    if (!by) return;
    e.preventDefault();
    const hold = this.does.take(null, side);
    if (!hold) return;
    // Home and End make the chord as short as it can be, and the other way has no end
    const words = hold.to(hold.at + (by === (hold.moves === 'end' ? Infinity : -Infinity) ? 0 : by));
    hold.done(true, true);
    this.tell(words, side);
  }

  /** The edge that is nearest to the mouse, if there is one close by. */
  private edgeAt({ clientX: x, clientY: y }: PointerEvent): [HTMLElement, Side] | null {
    let found: [HTMLElement, Side] | null = null;
    let least = OUTSIDE + INSIDE;
    for (const dx of [0, -OUTSIDE, OUTSIDE]) {
      const box = document.elementFromPoint(x + dx, y)?.closest<HTMLElement>('.cell');
      if (!box || !this.parts.chart.contains(box)) continue;
      const { left, right, width } = box.getBoundingClientRect();
      for (const [side, out] of [['start', left - x], ['end', x - right]] as const) {
        if (!box.classList.contains(`${side}s`) || out >= OUTSIDE || out <= -Math.min(INSIDE, width * 0.3) || Math.abs(out) >= least) continue;
        least = Math.abs(out);
        found = [box, side];
      }
    }
    return found;
  }
  /** Shows the edge that a press would take. */
  private point(edge: [HTMLElement, Side] | null): void {
    const { chart } = this.parts;
    for (const side of SIDES) {
      const look = `near-${side}`;
      const box = edge?.[1] === side ? edge[0] : null;
      const was = chart.querySelector(`.${look}`);
      if (was === box) continue;
      was?.classList.remove(look);
      box?.classList.add(look);
    }
    chart.classList.toggle('has-edge', !!edge);
  }

  private begin(e: PointerEvent, box: HTMLElement | null, side: Side): void {
    if (this.held) return;
    const { per, perRow } = this.does.grid();
    const { chart, handles } = this.parts;
    const on = box ? chart : handles[side];
    const hold = this.does.take(box, side);
    if (!hold) return;
    e.preventDefault(); // no marking of text, and the focus stays where it is
    this.held = true;
    this.moved = false;
    const finger = e.pointerType !== 'mouse';

    const one = chart.querySelector('.one')!.getBoundingClientRect();
    const style = getComputedStyle(chart);
    const wide = one.width + parseFloat(style.columnGap);
    const high = one.height + parseFloat(style.rowGap);
    const first = one.left;
    const end = first + perRow * wide - (wide - one.width);
    // a beat at a bar line is the start of a bar on this side of a box, and the end of one on the other
    const bar = side === 'start' ? Math.floor(hold.at / per) : Math.ceil(hold.at / per) - 1;
    const row = Math.floor(bar / perRow);
    /** Where the edge was when it was taken, and where its row was on the screen. */
    const edge = first + (bar % perRow) * wide + ((hold.at - bar * per) / per) * one.width;
    const top = one.top + row * high;
    // what is left of the screen beside a row holds one more bar
    const step = (room: number) => Math.min(28, Math.max(8, (room - 2) / (per + 0.5)));
    const beside = { left: step(e.clientX - edge + first), right: step(innerWidth - e.clientX + edge - end) };

    let down = 0;
    let beats = hold.at - row * perRow * per;
    let more = 0;
    let timer: ReturnType<typeof setInterval> | undefined;
    let at = { x: e.clientX, y: e.clientY };
    const go = () => {
      const words = hold.to((row + down) * perRow * per + beats + more);
      const line = top + down * high;
      this.say(words, at.x, finger ? Math.min(line - 6, at.y - 46) : line - 6);
    };
    const move = (m: PointerEvent) => {
      if (m.pointerId !== e.pointerId) return;
      if (!finger && !m.buttons) return over(true); // it was let go where the page couldn't hear it
      if (!this.moved && Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < (finger ? STILL.finger : STILL.mouse)) return;
      at = { x: m.clientX, y: m.clientY };
      // not before it moves, so that a press without a move stays a press on the box
      if (!this.moved) {
        this.moved = true;
        capture(on, e.pointerId);
      }
      // a hand seldom moves straight to the side, so another row needs a clear move
      const rows = (m.clientY - e.clientY) / high;
      if (Math.abs(rows - down) > 0.72) down = Math.max(-row, Math.round(rows));
      const x = edge + m.clientX - e.clientX;
      const column = Math.max(0, Math.min(perRow - 1, Math.floor((x - first) / wide)));
      const exact = Math.max(0, column * per + Math.min(per, ((x - first - column * wide) / one.width) * per));
      const past = Math.max(0, Math.min(per, Math.floor((x - end) / beside.right + 0.4)));
      const ahead = Math.max(0, Math.min(per, Math.floor((first - x) / beside.left + 0.4)));
      if (past) beats = perRow * per + past;
      else if (ahead) beats = -ahead;
      // a little more than half a beat, or else it would flicker between two
      else if (Math.abs(exact - beats) > 0.56) beats = Math.round(exact);
      if (past < per || hold.moves === 'start') {
        clearInterval(timer);
        timer = undefined;
        more = 0;
      } else
        timer ??= setInterval(() => {
          more += per;
          go();
        }, AGAIN);
      go();
    };
    const over = (keep: boolean) => {
      clearInterval(timer);
      for (const [type, heard] of Object.entries(listeners)) removeEventListener(type, heard as EventListener);
      release(on, e.pointerId);
      this.held = false;
      this.stop = null;
      this.parts.note.hidden = true;
      this.point(null);
      hold.done(keep && this.moved);
      if (this.moved) setTimeout(() => (this.moved = false), AFTER);
    };
    this.stop = () => over(false);
    const listeners = {
      pointermove: move,
      pointerup: (u: PointerEvent) => {
        if (u.pointerId !== e.pointerId) return;
        over(true);
        if (!this.moved && !box) this.tap(u, side);
      },
      pointercancel: (c: PointerEvent) => c.pointerId === e.pointerId && over(false),
      keydown: (k: KeyboardEvent) => {
        if (k.key !== 'Escape') return;
        this.moved = true;
        over(false);
      },
    };
    for (const [type, heard] of Object.entries(listeners)) addEventListener(type, heard as EventListener);
  }

  /** A handle is easier to take than it looks. A press next to it is meant for the box below. */
  private tap({ clientX: x, clientY: y }: PointerEvent, side: Side): void {
    const { handles, chart } = this.parts;
    const mark = handles[side].firstElementChild!.getBoundingClientRect();
    if (x > mark.left - 6 && x < mark.right + 6) return this.does.press(side, false);
    for (const other of SIDES) handles[other].style.pointerEvents = 'none';
    const box = document.elementFromPoint(x, y)?.closest<HTMLElement>('.cell');
    for (const other of SIDES) handles[other].style.pointerEvents = '';
    if (box && chart.contains(box)) box.click();
  }
}

/** So that the element hears of the pointer wherever it goes. The pointer may be gone already. */
export function capture(on: HTMLElement, pointer: number): void {
  try {
    on.setPointerCapture(pointer);
  } catch {}
}
export function release(on: HTMLElement, pointer: number): void {
  try {
    on.releasePointerCapture(pointer);
  } catch {}
}
