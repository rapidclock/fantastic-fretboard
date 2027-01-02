/**
 * Picks a chord up and puts it down somewhere else. The mouse takes it as soon as it moves.
 * A finger that moves may want to scroll. Then it takes the chord when it moves to the side,
 * or when it has rested on it for a moment.
 *
 * The chord follows the pointer as a small block. Where it would go is up to the page.
 */
import { capture, release } from './grip';

export interface Carried {
  /** What is on the block, and its color. */
  html: string;
  look: string;
  /** Shows what would happen if it were put down here. */
  over(x: number, y: number): void;
  /** Puts it down there. Or it leaves everything as it was, and gives back false. `block` is where the small block was. */
  done(keep: boolean, block: DOMRect): boolean;
}
interface Does {
  /** Picks up what was pressed here. */
  lift(el: HTMLElement, x: number, y: number): Carried | null;
  /** A finger takes this one as soon as it moves in any direction, or to the side, or not before it has rested on it. */
  free(el: HTMLElement): 'any' | 'side' | null;
  /** It was let go where it had been picked up and never went far from there, so this was only a slow press, or one that has slipped a little. */
  press(el: HTMLElement): void;
}
/** So long a finger rests on a chord before it has it. */
const HOLD = 220;
/** So far it moves before it is on its way. */
const STILL = { finger: 7, mouse: 4 };
/** So far a press can slip. What has been further away was carried. */
const SLIP = 20;
/** So close to the upper or the lower edge of the chart it scrolls, but not when the pointer only passes by. */
const EDGE = 30;
const PASSING = 260;
/** For so long the click that comes after it means nothing. Some browsers wait a moment with it, for a second tap. */
const AFTER = 350;

export class Carrier {
  /** Something is on its way. */
  held = false;
  /** The press that is just over has done all there was to do. */
  moved = false;
  private after: ReturnType<typeof setTimeout> | undefined;
  private stop: (() => void) | null = null;

  /** `from` are the places where chords can be picked up, each with what can be picked up there. */
  constructor(from: readonly (readonly [on: HTMLElement, what: string])[], private readonly sheet: HTMLElement, private readonly block: HTMLElement, private readonly does: Does) {
    for (const [on, what] of from) {
      on.addEventListener('pointerdown', (e) => this.press(e, on, what));
      on.addEventListener('touchmove', (e) => this.held && e.preventDefault(), { passive: false });
      on.addEventListener('contextmenu', (e) => this.stop && e.preventDefault());
    }
  }
  /** Puts it back, because something else has changed the chords. */
  letGo(): void {
    this.stop?.();
  }

  private press(e: PointerEvent, on: HTMLElement, what: string): void {
    if (this.stop) return;
    clearTimeout(this.after);
    this.moved = false;
    const el = (e.target as Element).closest<HTMLElement>(what);
    if (!el || e.button !== 0 || !e.isPrimary || e.defaultPrevented) return;
    const finger = e.pointerType !== 'mouse';
    const free = finger ? this.does.free(el) : 'any';
    const page = document.documentElement;
    const { sheet, block } = this;
    let at = { x: e.clientX, y: e.clientY };
    let load: Carried | null = null;
    let furthest = 0;
    let rolling = 0;

    const show = () => {
      block.style.translate = `${at.x}px ${at.y}px`;
      load?.over(at.x, at.y);
    };
    const lift = () => {
      load = this.does.lift(el, e.clientX, e.clientY);
      if (!load) return end(false);
      this.held = true;
      capture(on, e.pointerId);
      page.classList.add('is-carrying');
      block.className = `carried ${load.look}${finger ? ' by-finger' : ''}`;
      block.innerHTML = load.html;
      block.hidden = false;
      show();
      rolling = requestAnimationFrame(roll);
    };
    let since = 0;
    let last = 0;
    let top = 0;
    /** Scrolls the chart while the chord is at its edge. */
    const roll = (now: number) => {
      rolling = requestAnimationFrame(roll);
      const box = sheet.getBoundingClientRect();
      const [up, down] = [at.y - box.top, box.bottom - at.y];
      const way = sheet.scrollHeight - sheet.clientHeight < 3 ? 0 : Math.abs(up) < EDGE ? -1 : Math.abs(down) < EDGE ? 1 : 0;
      if (!way) {
        since = 0;
        return;
      }
      if (!since) [since, top] = [now, sheet.scrollTop];
      const step = Math.min(50, now - last);
      last = now;
      if (now - since < PASSING) return;
      const near = 1 - Math.max(0, way < 0 ? up : down) / EDGE;
      const before = sheet.scrollTop;
      top = Math.min(sheet.scrollHeight - sheet.clientHeight, Math.max(0, top + (way * (90 + 300 * near) * step) / 1000));
      sheet.scrollTop = top;
      if (sheet.scrollTop !== before) show();
    };
    const move = (m: PointerEvent) => {
      if (m.pointerId !== e.pointerId) return;
      if (!finger && !m.buttons) return end(true); // it was let go where the page couldn't hear it
      at = { x: m.clientX, y: m.clientY };
      const [dx, dy] = [Math.abs(at.x - e.clientX), Math.abs(at.y - e.clientY)];
      const far = Math.hypot(dx, dy);
      furthest = Math.max(furthest, far);
      if (!load) {
        if (far < (finger ? STILL.finger : STILL.mouse)) return;
        if (!free || (free === 'side' && dx <= dy)) return end(false); // it scrolls
        lift();
        if (!load) return;
      }
      if (far >= STILL.mouse) this.moved = true;
      show();
    };
    const end = (keep: boolean) => {
      clearTimeout(wait);
      cancelAnimationFrame(rolling);
      for (const [type, heard] of Object.entries(listeners)) removeEventListener(type, heard as EventListener);
      this.stop = null;
      if (!load) return;
      release(on, e.pointerId);
      const box = block.getBoundingClientRect();
      const { left, right, top, bottom } = el.getBoundingClientRect();
      const isPress = keep && furthest < SLIP && at.x >= left && at.x <= right && at.y >= top && at.y <= bottom;
      this.held = false;
      block.hidden = true;
      page.classList.remove('is-carrying');
      if (!load.done(keep && this.moved, box) && isPress) this.does.press(el);
      this.moved = true;
      this.after = setTimeout(() => (this.moved = false), AFTER);
    };
    const listeners = {
      pointermove: move,
      pointerup: (u: PointerEvent) => u.pointerId === e.pointerId && end(true),
      pointercancel: (c: PointerEvent) => c.pointerId === e.pointerId && end(false),
      keydown: (k: KeyboardEvent) => k.key === 'Escape' && end(false),
    };
    const wait = free === 'any' ? undefined : setTimeout(lift, HOLD);
    this.stop = () => end(false);
    for (const [type, heard] of Object.entries(listeners)) addEventListener(type, heard as EventListener);
  }
}
